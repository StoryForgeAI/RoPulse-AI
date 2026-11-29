import { NextRequest, NextResponse } from "next/server";
import { contextToPrompt, loadGameContext } from "@/lib/roblox";
import { PLAN_TRACKING_DAYS, readSession, readValidOAuth, setOAuthCookie } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type ImageBody = { idea?: string; universeId?: string };

type Concept = { title: string; direction: string; prompt: string };

function demoConcepts(idea: string): Concept[] {
  const subject = idea.trim() || "a fast-paced Roblox adventure";
  return [
    {
      title: "Hero moment",
      direction: "One readable character, one clear action, high contrast.",
      prompt: `Roblox game thumbnail concept for ${subject}: close-up hero, dynamic pose, blue-to-cyan rim light, clean dark background, no text, 1:1 icon-friendly composition.`,
    },
    {
      title: "Progress hook",
      direction: "Shows the reward loop without clutter.",
      prompt: `Roblox game icon concept for ${subject}: bold silhouette, simple reward object, clean shapes, strong contrast at small sizes, no text.`,
    },
    {
      title: "Discovery hook",
      direction: "Built to earn the impression click.",
      prompt: `High-CTR Roblox thumbnail concept for ${subject}: clear focal point, surprising element, limited palette, readable at feed size, no words.`,
    },
  ];
}

/** Generates high-CTR thumbnail / icon concepts. Live images require OPENAI_API_KEY. */
export async function POST(request: NextRequest) {
  let body: ImageBody;
  try {
    body = (await request.json()) as ImageBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const idea = typeof body.idea === "string" ? body.idea.trim() : "";
  if (!idea) return NextResponse.json({ error: "Describe the thumbnail or icon concept first." }, { status: 400 });

  const session = readSession(request);
  const { token, refreshed } = await readValidOAuth(request);
  const withRefresh = (response: NextResponse) => (refreshed ? setOAuthCookie(response, refreshed) : response);
  const universeId = (body.universeId || "").replace(/\D/g, "").slice(0, 20);
  const gameContext = universeId
    ? await loadGameContext({
        universeId,
        token,
        days: session?.plan ? PLAN_TRACKING_DAYS[session.plan] : 7,
      })
    : null;
  const gameFacts = gameContext ? `\n\nRead-only game context:\n${contextToPrompt(gameContext)}` : "";
  const contextForClient = gameContext ? {
    universeId: gameContext.universeId,
    name: gameContext.name,
    connected: gameContext.connected,
    thumbnails: gameContext.thumbnails,
    thumbnailImpressions: gameContext.thumbnailImpressions,
    diagnostics: [
      ...gameContext.metadata.diagnostics,
      ...gameContext.thumbnails.diagnostics,
      ...gameContext.thumbnailImpressions.diagnostics,
      ...gameContext.analytics.diagnostics,
      ...gameContext.monetization.diagnostics,
      ...gameContext.campaigns.diagnostics,
    ],
  } : null;

  if (!process.env.OPENAI_API_KEY) {
    return withRefresh(NextResponse.json({
      images: [],
      concepts: demoConcepts(idea),
      demo: true,
      context: contextForClient,
      note: "Beta demo preview — add OPENAI_API_KEY and OPENAI_IMAGE_MODEL to generate real images.",
    }));
  }

  const prompt = `Create a Roblox game thumbnail / app icon concept for: ${idea}. Requirements: high-CTR composition, one clear focal point, clean dark tech palette with blue-to-cyan accents, strong contrast at small sizes, no text, no logos, no bots or ToS-risky content, polished game-art quality, square composition. Base any game-specific decisions only on this context; if a metric is unavailable, do not imply it.${gameFacts}`;

  try {
    const response = await fetch("https://api.openai.com/v1/images/generations", {
      method: "POST",
      headers: {
        authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: process.env.OPENAI_IMAGE_MODEL || "gpt-image-1",
        prompt,
        n: 1,
        size: "1024x1024",
      }),
      cache: "no-store",
    });

    if (!response.ok) {
      const detail = await response.text();
      return withRefresh(NextResponse.json(
        { error: "Image generation failed.", detail: detail.slice(0, 240) },
        { status: 502 },
      ));
    }

    const data = (await response.json()) as {
      data?: Array<{ b64_json?: string; url?: string }>;
    };
    const images = (data.data ?? []).map((item) =>
      item.b64_json ? `data:image/png;base64,${item.b64_json}` : item.url ?? "",
    ).filter(Boolean);

    if (!images.length) {
      return withRefresh(NextResponse.json({ error: "Image generation returned no image." }, { status: 502 }));
    }

    return withRefresh(NextResponse.json({ images, concepts: [], demo: false, context: contextForClient }));
  } catch {
    return withRefresh(NextResponse.json(
      { error: "Could not reach the image provider. Check OPENAI_API_KEY and OPENAI_IMAGE_MODEL." },
      { status: 502 },
    ));
  }
}
