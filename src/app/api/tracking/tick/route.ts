import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { intervalTrackingSource, loadGameContext } from "@/lib/roblox";
import {
  decryptOAuth,
  encryptOAuth,
  refreshOAuthTokens,
  signPayload,
  verifyPayload,
  type OAuthTokens,
} from "@/lib/session";
import {
  readAllTrackingConfigs,
  readStoredOAuth,
  readTrackingConfig,
  recordTrackingPoint,
  updateStoredOAuth,
  updateTrackingTick,
  type TrackingConfig,
  type TrackingPoint,
} from "@/lib/tracking";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type TickBody = { universeId?: string; all?: boolean };
type TickResult = {
  universeId: string;
  ok: boolean;
  error?: string;
  point?: TrackingPoint;
  config?: TrackingConfig;
};

function cronSecret(): string {
  return process.env.TRACKING_CRON_SECRET || process.env.CRON_SECRET || "";
}

function isAuthorized(request: NextRequest): boolean {
  const expected = cronSecret();
  if (!expected) return false;
  const header = request.headers.get("authorization") || "";
  const bearer = header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
  const candidate = bearer || request.headers.get("x-cron-secret") || "";
  const left = Buffer.from(candidate);
  const right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
}

function cleanId(value: unknown): string {
  return String(value || "").replace(/\D/g, "").slice(0, 20);
}

async function readBody(request: NextRequest): Promise<TickBody> {
  try {
    return (await request.json()) as TickBody;
  } catch {
    return {};
  }
}

/**
 * One read-only check-in. The browser is never involved: tokens are decrypted
 * on the server, refreshed if needed, and only real Roblox values are recorded.
 */
async function tickOne(config: TrackingConfig): Promise<TickResult> {
  const now = new Date();
  const at = now.toISOString();
  const intervalMs = config.intervalMinutes * 60_000;
  const nextTickAt = new Date(now.getTime() + intervalMs).toISOString();

  const finishError = async (error: string): Promise<TickResult> => {
    await updateTrackingTick(config.universeId, { at, nextTickAt, error });
    return { universeId: config.universeId, ok: false, error };
  };

  try {
    const stored = await readStoredOAuth(config.universeId);
    const tokens = verifyPayload<OAuthTokens>(decryptOAuth(stored));
    if (!tokens?.accessToken) {
      return finishError("No saved read-only Roblox connection. Open Tracking and apply the setup again.");
    }

    const resolved = await refreshOAuthTokens(tokens);
    if (!resolved.token) {
      return finishError("The saved Roblox token could not be refreshed. Reconnect with Roblox.");
    }
    if (resolved.refreshed) {
      await updateStoredOAuth(config.universeId, encryptOAuth(signPayload(resolved.refreshed)));
    }

    const context = await loadGameContext({
      universeId: config.universeId,
      token: resolved.token,
      days: config.days,
      force: true,
    });
    const source = intervalTrackingSource(context);
    if (!source) {
      return finishError("Roblox returned no real value to record in this check-in window.");
    }

    const metrics: Record<string, string | number | boolean> = {
      gameName: context.name,
      checkMetric: source.key,
      checkSource: source.source,
      trackingDays: config.days,
      intervalMinutes: config.intervalMinutes,
      analyticsStatus: context.analytics.status,
      metadataStatus: context.metadata.status,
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
    ].join(" · ");

    const slotStart = new Date(Math.floor(now.getTime() / intervalMs) * intervalMs).toISOString();
    const point = await recordTrackingPoint({
      universeId: config.universeId,
      slotStart,
      at,
      value: source.value,
      metricKey: source.key,
      metricLabel: source.label,
      source: source.source,
      metrics,
      context: note,
    });
    if (!point) return finishError("The check-in could not be persisted.");

    const updated = await updateTrackingTick(config.universeId, { at, nextTickAt });
    return {
      universeId: config.universeId,
      ok: true,
      point,
      config: updated ?? config,
    };
  } catch (error) {
    return finishError((error as Error).message || "Tracking tick failed.");
  }
}

async function runTick(request: NextRequest, body: TickBody) {
  if (!cronSecret()) {
    return NextResponse.json(
      { error: "TRACKING_CRON_SECRET (or CRON_SECRET) is not configured on the server." },
      { status: 503 },
    );
  }
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: "Invalid tracking cron secret." }, { status: 401 });
  }

  const requestedId = cleanId(body.universeId || request.nextUrl.searchParams.get("universeId"));
  const all = body.all === true || request.nextUrl.searchParams.get("all") === "1";
  if (!requestedId && !all) {
    return NextResponse.json(
      { error: "Provide universeId, or pass all=1 to tick every configured experience." },
      { status: 400 },
    );
  }

  let targets: TrackingConfig[];
  if (requestedId) {
    const config = await readTrackingConfig(requestedId);
    if (!config) {
      return NextResponse.json({ error: "No tracking setup exists for that experience." }, { status: 404 });
    }
    targets = [config];
  } else {
    targets = (await readAllTrackingConfigs()).filter((config) => config.tokenStored);
  }

  if (!targets.length) {
    return NextResponse.json({ ok: true, processed: 0, results: [], at: new Date().toISOString() });
  }

  const results: TickResult[] = [];
  for (const config of targets) {
    results.push(await tickOne(config));
  }
  const ok = results.every((result) => result.ok);
  return NextResponse.json(
    { ok, processed: results.length, results, at: new Date().toISOString() },
    { status: ok ? 200 : 207, headers: { "cache-control": "no-store" } },
  );
}

/** GET works with Vercel Cron and simple schedulers. */
export async function GET(request: NextRequest) {
  return runTick(request, {});
}

/** POST is available for schedulers that send a JSON body. */
export async function POST(request: NextRequest) {
  return runTick(request, await readBody(request));
}
