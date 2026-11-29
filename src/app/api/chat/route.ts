import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Mode = "answer" | "fix-prompt";
type ChatBody = {
  message?: string;
  mode?: Mode;
  context?: { account?: string; universe?: string };
};

const SYSTEM_PROMPT = `You are the diagnosis and prompt-building engine for RoPulse AI, a read-only Roblox analytics product.

Core rules:
- Roblox access is 100% read-only. Never suggest bots, fake players, automated playtesting, engagement manipulation, or anything that could violate Roblox Terms of Use.
- RoPulse AI never modifies games, campaigns, thumbnails, or account settings. Your job is diagnosis and ready-to-copy guidance only.
- Tracking runs from Day 1 up to Day 30 depending on the plan, always framed as Before vs. After comparisons.
- Be concise, plain-English, and scannable. Lead with the leak, then the likely cause, then the fix direction.

When the user asks for a fix prompt for an external coding/builder AI (Claude, Ropilot, etc.), output ONLY a self-contained, action-first engineering/design prompt containing, in this order:
1. Exact objective and the target metric or leak found in the read-only data.
2. A specific Roblox / Luau / UI / onboarding / pacing / thumbnail / discovery hypothesis. Never mention bots or ToS violations except to rule them out.
3. Step-by-step instructions: inspect the relevant area first, diagnose the root cause, implement the fix cleanly, then report back.
4. A short verification checklist tied to Before vs. After tracking (up to Day 30).
5. A short changelog note the developer can paste into their project log.
Make the prompt copy-paste ready with no meta commentary about yourself.`;

function demoAnswer(message: string, universe: string): string {
  const aboutHome = /home|recommend|discovery|impression|ctr/i.test(message);
  const leak = aboutHome
    ? "Home/Discovery impressions are coming in, but the thumbnail CTR is too low to earn meaningful placement."
    : "Early retention drops sharply before players reach the first objective.";
  return `Diagnosis · ${universe}\n\n${leak}\n\nMost likely cause: the first 60 seconds do not communicate a clear reason to stay, so the discovery signal never compounds. This is a read-only finding — no bots, no manipulation.\n\nNext step: generate a focused fix prompt you can paste into Claude or Ropilot, then track Before vs. After daily (up to Day 30).`;
}

function demoFixPrompt(message: string, universe: string, account: string): string {
  const aboutHome = /home|recommend|discovery|impression|ctr/i.test(message);
  return `RoPulse AI fix prompt — Claude / Ropilot ready\nContext: ${account} · ${universe} · read-only analytics\n\n1. Objective & target metric\n${aboutHome ? "Raise Home/Discovery thumbnail CTR from the current weak baseline without spending on artificial traffic." : "Improve Day 1–7 early retention by removing the drop before the first objective."}\n\n2. Hypothesis\n${aboutHome ? "The artwork and first-session pacing do not promise the same experience, so impressions fail to convert." : "The tutorial asks for too much before the first payoff, so players leave before the core loop is understood."}\n\n3. Steps\n- Inspect the current thumbnail, first 60 seconds, and onboarding path first. Do not change anything until you can name the exact drop.\n- Diagnose the root cause, then implement one clean, minimal fix in Luau / UI / onboarding / discovery metadata.\n- Keep the change scoped and reversible. Add no bots, fake players, or ToS-risky mechanics.\n\n4. Verification checklist (Before vs. After, up to Day 30)\n- Record the baseline, then check daily: impressions, CTR, retention, and first-objective completion.\n- Confirm the change improved the target metric for at least 7 days before scaling.\n\n5. Changelog note\nAdd a short entry describing the changed area, the expected metric, and the tracking window.`;
}

export async function POST(request: Request) {
  let body: ChatBody;
  try {
    body = (await request.json()) as ChatBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (!message) return NextResponse.json({ error: "A message is required." }, { status: 400 });

  const mode: Mode = body.mode === "fix-prompt" ? "fix-prompt" : "answer";
  const universe = body.context?.universe?.trim() || "selected experience";
  const account = body.context?.account?.trim() || "Personal Roblox Account";

  if (!process.env.OPENAI_API_KEY) {
    return NextResponse.json({
      reply: mode === "fix-prompt" ? demoFixPrompt(message, universe, account) : demoAnswer(message, universe),
      mode,
      demo: true,
      note: "Demo preview — add OPENAI_API_KEY to enable live AI answers.",
    });
  }

  const instruction =
    mode === "fix-prompt"
      ? `The user wants a ready-to-copy fix prompt for Claude / Ropilot. Use their question and context:\n\n${message}`
      : `Answer this game growth / analytics question with a short, verdict-driven diagnosis and offer to generate a dedicated fix prompt:\n\n${message}`;

  try {
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: process.env.OPENAI_CHAT_MODEL || "gpt-4o-mini",
        temperature: 0.6,
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          {
            role: "user",
            content: `${instruction}\n\nContext: ${account} · ${universe}. Tracking window: up to Day 30 with Before vs. After comparisons.`,
          },
        ],
      }),
      cache: "no-store",
    });

    if (!response.ok) {
      const detail = await response.text();
      return NextResponse.json(
        { error: "The AI provider rejected the request.", detail: detail.slice(0, 240) },
        { status: 502 },
      );
    }

    const data = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const reply = data.choices?.[0]?.message?.content?.trim();
    if (!reply) return NextResponse.json({ error: "The AI provider returned an empty response." }, { status: 502 });

    return NextResponse.json({ reply, mode, demo: false });
  } catch {
    return NextResponse.json({ error: "Could not reach the AI provider. Check OPENAI_API_KEY and model settings." }, { status: 502 });
  }
}
