import { NextRequest, NextResponse } from "next/server";
import { intervalTrackingSource, listUniverses, loadGameContext } from "@/lib/roblox";
import {
  PLAN_TRACKING_DAYS,
  readSession,
  readValidOAuth,
  setOAuthCookie,
} from "@/lib/session";
import { readTrackingConfig, recordTrackingPoint, updateTrackingTick } from "@/lib/tracking";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type CheckNowBody = { universeId?: string };
type CheckNowResult = {
  ok: boolean;
  point?: Awaited<ReturnType<typeof recordTrackingPoint>>;
  error?: string;
  at: string;
  reason?: string;
};

function cleanId(value: unknown): string {
  return String(value || "").replace(/\D/g, "").slice(0, 20);
}

/**
 * Browser-initiated, read-only check-in. The server refreshes the user's OAuth
 * token and reads Roblox directly; clients cannot submit Roblox metric values.
 * This is manual — continuous offline tracking still needs /api/tracking/tick.
 */
export async function POST(request: NextRequest) {
  const at = new Date().toISOString();
  let body: CheckNowBody;
  try {
    body = (await request.json()) as CheckNowBody;
  } catch {
    body = {};
  }

  const universeId = cleanId(body.universeId || request.nextUrl.searchParams.get("universeId"));
  if (!universeId) {
    return NextResponse.json({ ok: false, error: "Select an authorized Roblox experience first.", at }, { status: 400 });
  }

  const session = readSession(request);
  const { token, refreshed } = await readValidOAuth(request);
  if (!token) {
    return NextResponse.json({ ok: false, error: "Sign in with Roblox to record a read-only check-in.", at }, { status: 401 });
  }

  const authorized = await listUniverses({
    token,
    clientId: process.env.ROBLOX_CLIENT_ID,
    clientSecret: process.env.ROBLOX_CLIENT_SECRET,
  });
  if (!authorized.connected || !authorized.games.some((game) => game.universeId === universeId)) {
    const result: CheckNowResult = {
      ok: false,
      error: "That experience is not in the games you approved for RoPulse AI.",
      at,
      reason: authorized.message,
    };
    const response = NextResponse.json(result, { status: 403, headers: { "cache-control": "no-store" } });
    if (refreshed) setOAuthCookie(response, refreshed);
    return response;
  }

  try {
    const config = await readTrackingConfig(universeId);
    const maxDays = session?.plan ? PLAN_TRACKING_DAYS[session.plan] : 30;
    const days = Math.max(1, Math.min(maxDays, config?.days ?? maxDays));
    const intervalMinutes = config?.intervalMinutes === 10 || config?.intervalMinutes === 30 || config?.intervalMinutes === 60
      ? config.intervalMinutes
      : 10;

    const context = await loadGameContext({ universeId, token, days, force: true });
    const source = intervalTrackingSource(context);
    if (!source) {
      const result: CheckNowResult = {
        ok: false,
        error: "Roblox returned no real value to record in this check-in window.",
        at,
        reason: context.metadata.reason || context.analytics.reason || "No usable metric was returned.",
      };
      const response = NextResponse.json(result, { status: 422, headers: { "cache-control": "no-store" } });
      if (refreshed) setOAuthCookie(response, refreshed);
      return response;
    }

    const nextTickAt = new Date(Date.now() + intervalMinutes * 60_000).toISOString();
    const slotStart = new Date(Math.floor(Date.now() / (intervalMinutes * 60_000)) * intervalMinutes * 60_000).toISOString();
    const metrics: Record<string, string | number | boolean> = {
      gameName: context.name,
      checkMetric: source.key,
      checkSource: source.source,
      trackingDays: days,
      intervalMinutes,
      analyticsStatus: context.analytics.status,
      metadataStatus: context.metadata.status,
      checkType: "manual",
    };
    const addNumber = (key: string, value: unknown) => {
      if (typeof value === "number" && Number.isFinite(value)) metrics[key] = value;
    };
    addNumber("publicVisits", context.metadata.metrics.publicVisits);
    addNumber("playingNow", context.metadata.metrics.currentlyPlaying);
    addNumber("dailyActiveUsers", context.analytics.metrics.dailyActiveUsers);
    addNumber("analyticsVisits", context.analytics.metrics.visits);

    const note = [
      context.name,
      `Analytics: ${context.analytics.status}`,
      context.analytics.reason || "no analytics exception reported",
      `Metadata: ${context.metadata.status}`,
      "Manual read-only check-in",
    ].join(" · ");

    const point = await recordTrackingPoint({
      universeId,
      slotStart,
      at,
      value: source.value,
      metricKey: source.key,
      metricLabel: source.label,
      source: source.source,
      metrics,
      context: note,
    });
    if (!point) {
      const result: CheckNowResult = { ok: false, error: "The check-in could not be persisted.", at };
      const response = NextResponse.json(result, { status: 500, headers: { "cache-control": "no-store" } });
      if (refreshed) setOAuthCookie(response, refreshed);
      return response;
    }

    if (config) await updateTrackingTick(universeId, { at, nextTickAt });
    const response = NextResponse.json({ ok: true, point, at }, { headers: { "cache-control": "no-store" } });
    if (refreshed) setOAuthCookie(response, refreshed);
    return response;
  } catch (error) {
    const result: CheckNowResult = {
      ok: false,
      error: (error as Error).message || "Tracking check-in failed.",
      at,
    };
    const response = NextResponse.json(result, { status: 500, headers: { "cache-control": "no-store" } });
    if (refreshed) setOAuthCookie(response, refreshed);
    return response;
  }
}
