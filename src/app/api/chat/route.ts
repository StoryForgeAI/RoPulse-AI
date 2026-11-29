import { NextRequest } from "next/server";
import { contextToPrompt, loadGameContext } from "@/lib/roblox";
import { PLAN_TRACKING_DAYS, readOAuth, readSession } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Mode = "answer" | "fix-prompt";
type ChatBody = {
  message?: string;
  mode?: Mode;
  context?: { universeId?: string; universeName?: string };
};

const SYSTEM_PROMPT = [
  "You are the diagnosis and prompt-building engine for RoPulse AI, a 100% read-only Roblox analytics product.",
  "Core rules: never suggest bots, fake players, automation, engagement manipulation, or anything that could violate Roblox Terms of Use. RoPulse AI never modifies games, campaigns, thumbnails or account settings.",
  "Tracking is Day 1 up to Day 30 depending on plan, always framed as Before vs. After. Use the server-provided read-only context as the only source of numbers.",
  "If a metric is not present in the context, state that it is unavailable. Never invent, estimate or backfill a value.",
  "Respond in GitHub-flavored markdown: use **bold**, short headings, bullet lists, inline `code` and fenced code blocks. Do not leave raw markdown markers visible.",
  "When the context contains real numeric series, you may include one fenced chart block with the language `chart` and valid JSON of the shape:",
  '```chart\n{"type":"retention","title":"Early retention","unit":"%","points":[{"label":"Day 1","value":0}]}\n```',
  'Supported types: retention, ctr, comparison. For comparison use {"type":"comparison","title":"Before vs After","before":0,"after":0,"unit":"%"}.',
  "Only use numbers from the context. If no real series exists, do not include a chart block; say the chart is unavailable.",
  "When asked for a fix prompt for Claude / Ropilot, output a self-contained, action-first engineering prompt with: 1) exact objective and target metric/leak, 2) a specific Roblox / Luau / UI / onboarding / pacing / thumbnail / discovery hypothesis, 3) step-by-step instructions to inspect the area first, diagnose root cause, implement cleanly, 4) a short Before vs. After verification checklist up to Day 30, and 5) a changelog note. No bots, no ToS-risky mechanics.",
].join("\n");

const encoder = new TextEncoder();
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function unavailableSummary(context: Awaited<ReturnType<typeof loadGameContext>>) {
  const blocks = [
    ["Analytics", context.analytics],
    ["Monetization", context.monetization],
    ["Ad campaigns", context.campaigns],
    ["Thumbnail impressions", context.thumbnails],
    ["Tracking", context.tracking],
  ] as const;
  return blocks
    .filter(([, block]) => !block.available)
    .map(([label, block]) => `${label}: ${block.reason ?? "unavailable"}`)
    .join(" · ");
}

function demoFixPrompt(message: string, contextPrompt: string) {
  return [
    "RoPulse AI fix prompt — Claude / Ropilot ready",
    `Question: ${message}`,
    "",
    "Server-provided read-only context (use only these facts):",
    contextPrompt,
    "",
    "1. Objective & target metric",
    "Name the exact leak or discovery metric that needs to move. If the context marks it unavailable, say so and define how to measure it before changing anything.",
    "",
    "2. Hypothesis",
    "Propose one specific Roblox / Luau / UI / onboarding / pacing / thumbnail / discovery cause. Explicitly rule out bots, fake players and ToS-risky mechanics.",
    "",
    "3. Steps",
    "- Inspect the relevant area first; do not change code until the root cause is named.",
    "- Implement one clean, reversible fix.",
    "- Report the changed files and the expected metric direction.",
    "",
    "4. Verification checklist (Before vs. After, up to Day 30)",
    "- Record the baseline, then check daily impressions, CTR, retention and first-objective completion.",
    "- Treat a metric as unavailable until Roblox returns it; never substitute an estimate.",
    "",
    "5. Changelog note",
    "Add a short entry describing the changed area, expected metric and tracking window.",
  ].join("\n");
}

function demoAnswer(message: string, context: Awaited<ReturnType<typeof loadGameContext>>) {
  const name = context.name || "selected experience";
  if (!context.connected) {
    return [
      `### ${context.name || "No experience selected"}`,
      "**No connected Roblox account yet.** RoPulse AI cannot inspect analytics, monetization, campaigns, thumbnails or tracking without a read-only OAuth connection.",
      "",
      "- Connect Roblox Account / Group from the login page, or enter a real Universe ID and sync games in the sidebar.",
      "- No numbers are shown because no Roblox data was returned.",
      "",
      `**Unavailable:** ${unavailableSummary(context)}`,
    ].join("\n");
  }
  if (!context.universeId) {
    return [
      "### No experience selected",
      "**Sync a real Roblox experience first.** Choose one from the connected account or enter its Universe ID in the sidebar.",
      "",
      `**Unavailable:** ${unavailableSummary(context)}`,
    ].join("\n");
  }

  const analytics = context.analytics;
  const aboutHome = /home|recommend|discovery|impression|ctr/i.test(message);
  const headline = aboutHome ? "Home / Discovery diagnosis" : "Early retention diagnosis";
  const lines = [
    `### ${headline} · ${name}`,
    analytics.available
      ? `**Analytics returned ${Object.keys(analytics.metrics).length} field(s)** from Roblox. Only those values are used below; nothing is estimated.`
      : `**Analytics unavailable.** ${analytics.reason ?? "Roblox returned no metrics."} A Home recommendation diagnosis cannot be confirmed without impression and CTR data.`,
    "",
  ];

  if (analytics.available) {
    const values = Object.entries(analytics.metrics).slice(0, 6);
    values.forEach(([key, value]) => lines.push(`- \`${key}\`: ${value}`));
    lines.push("");
  }

  if (analytics.series.length >= 2) {
    const chart = {
      type: aboutHome ? "ctr" : "retention",
      title: aboutHome ? "Discovery trend" : "Early retention trend",
      unit: "",
      points: analytics.series.slice(0, 30).map((point) => ({ label: point.label, value: point.value })),
    };
    lines.push("```chart", JSON.stringify(chart), "```", "");
  } else {
    lines.push("**Chart unavailable** — Roblox returned no numeric daily series for this experience.", "");
  }

  lines.push(`**Unavailable:** ${unavailableSummary(context)}`);
  lines.push("", "Use **Generate Fix Prompt for Claude / Ropilot** to turn these facts into an action-first prompt.");
  return lines.join("\n");
}

async function callOpenAI(message: string, mode: Mode, contextPrompt: string) {
  const instruction =
    mode === "fix-prompt"
      ? `Create the fix prompt for this developer question: ${message}`
      : `Diagnose this question with the read-only context below: ${message}`;

  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { authorization: `Bearer ${process.env.OPENAI_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({
      model: process.env.OPENAI_CHAT_MODEL || "gpt-4o-mini",
      temperature: 0.5,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: `${instruction}\n\n${contextPrompt}` },
      ],
    }),
    cache: "no-store",
  });

  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`AI provider returned ${response.status}: ${detail.slice(0, 180)}`);
  }
  const data = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
  const reply = data.choices?.[0]?.message?.content?.trim();
  if (!reply) throw new Error("AI provider returned an empty response.");
  return reply;
}

/** Streams status steps and answer chunks so the workspace can show live action state. */
export async function POST(request: NextRequest) {
  let body: ChatBody;
  try {
    body = (await request.json()) as ChatBody;
  } catch {
    return new Response("Invalid JSON body.", { status: 400 });
  }

  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (!message) return new Response("A message is required.", { status: 400 });
  const mode: Mode = body.mode === "fix-prompt" ? "fix-prompt" : "answer";

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const send = (event: string, data: unknown) => {
        if (!closed) controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      };
      const finish = () => {
        if (!closed) {
          closed = true;
          controller.close();
        }
      };

      try {
        send("step", { message: "Fetching game analytics..." });
        await pause(120);

        const session = readSession(request);
        const token = readOAuth(request)?.accessToken;
        const universeId = (body.context?.universeId || "").replace(/\D/g, "").slice(0, 20);
        const days = session?.plan ? PLAN_TRACKING_DAYS[session.plan] : 7;
        const context = await loadGameContext({
          universeId,
          token,
          accountType: session?.accountType === "group" ? "group" : "personal",
          days,
        });
        const promptContext = contextToPrompt(context);
        send("context", { universeId, name: context.name, connected: context.connected });

        send("step", { message: "Checking retention & recommendations..." });
        await pause(120);
        send("step", { message: "Reading monetization, campaigns & thumbnail impressions..." });
        await pause(120);

        let reply: string;
        let demo = false;
        if (!process.env.OPENAI_API_KEY) {
          demo = true;
          reply = mode === "fix-prompt" ? demoFixPrompt(message, promptContext) : demoAnswer(message, context);
        } else {
          reply = await callOpenAI(message, mode, promptContext);
        }

        send("step", { message: "Building chart & fix prompt..." });
        await pause(120);

        const words = reply.match(/\S+\s*/g) ?? [reply];
        let buffer = "";
        for (const word of words) {
          buffer += word;
          if (buffer.length >= 72) {
            send("delta", { text: buffer });
            buffer = "";
          }
        }
        if (buffer) send("delta", { text: buffer });
        send("done", { reply, mode, demo, connected: context.connected, universeId });
      } catch (error) {
        send("error", { message: (error as Error).message || "The AI request failed." });
      } finally {
        finish();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no",
    },
  });
}
