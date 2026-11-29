import { NextRequest, NextResponse } from "next/server";
import {
  encryptOAuth,
  readOAuth,
  readSession,
  readValidOAuth,
  signPayload,
  setOAuthCookie,
  type OAuthTokens,
} from "@/lib/session";
import { PLAN_TRACKING_DAYS } from "@/lib/session";
import { readTrackingConfig, saveTrackingConfig } from "@/lib/tracking";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type ConfigBody = {
  universeId?: string;
  universeName?: string;
  days?: number;
  intervalMinutes?: number;
  rangeHours?: number;
};

function cleanId(value: unknown): string {
  return String(value || "").replace(/\D/g, "").slice(0, 20);
}

/** Returns the saved tracking setup for one experience (never tokens). */
export async function GET(request: NextRequest) {
  const universeId = cleanId(request.nextUrl.searchParams.get("universeId"));
  const config = universeId ? await readTrackingConfig(universeId) : undefined;
  return NextResponse.json({
    config: config ?? null,
    cron: { secretConfigured: Boolean(process.env.TRACKING_CRON_SECRET || process.env.CRON_SECRET) },
  }, { headers: { "cache-control": "no-store" } });
}

/**
 * Saves the user's interval tracking preferences plus an encrypted copy of the
 * read-only OAuth tokens so the server tick can run when the browser is closed.
 */
export async function POST(request: NextRequest) {
  let body: ConfigBody;
  try {
    body = (await request.json()) as ConfigBody;
  } catch {
    return NextResponse.json({ error: "Invalid tracking setup payload." }, { status: 400 });
  }

  const universeId = cleanId(body.universeId);
  if (!universeId) {
    return NextResponse.json({ error: "Select an authorized experience first." }, { status: 400 });
  }

  const session = readSession(request);
  const { token, refreshed } = await readValidOAuth(request);
  if (!token) {
    return NextResponse.json({ error: "Sign in with Roblox before configuring tracking." }, { status: 401 });
  }

  const stored = readOAuth(request);
  const tokens: OAuthTokens | null = refreshed
    ?? (stored ? { ...stored, accessToken: token } : null);
  if (!tokens) {
    return NextResponse.json({ error: "Reconnect with Roblox to allow server-side check-ins." }, { status: 401 });
  }

  const maxDays = session?.plan ? PLAN_TRACKING_DAYS[session.plan] : 30;
  const requestedDays = Number(body.days);
  const days = Number.isFinite(requestedDays) && requestedDays > 0
    ? Math.max(1, Math.min(maxDays, Math.round(requestedDays)))
    : Math.min(7, maxDays);

  const config = await saveTrackingConfig({
    universeId,
    userId: session?.id || "demo",
    universeName: body.universeName || session?.universeName || undefined,
    days,
    intervalMinutes: Number(body.intervalMinutes),
    rangeHours: Number(body.rangeHours),
    encryptedTokens: encryptOAuth(signPayload(tokens)),
  });

  const response = NextResponse.json({ ok: true, config }, { headers: { "cache-control": "no-store" } });
  if (refreshed) setOAuthCookie(response, refreshed);
  return response;
}
