import { NextRequest, NextResponse } from "next/server";
import { readSession } from "@/lib/session";
import { parseTrackingRangeHours, readTrackingStatus, recordTrackingEvents, type TrackingEventInput } from "@/lib/tracking";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type TrackingBody = {
  universeId?: string;
  clientId?: string;
  event?: TrackingEventInput;
  events?: TrackingEventInput[];
};

/** Returns the persisted snapshot timeline and recent product events. */
export async function GET(request: NextRequest) {
  const universeId = (request.nextUrl.searchParams.get("universeId") || "").replace(/\D/g, "").slice(0, 20);
  const sinceHours = parseTrackingRangeHours(
    request.nextUrl.searchParams.get("hours") || request.nextUrl.searchParams.get("range"),
    720,
  );
  const status = await readTrackingStatus(universeId, { sinceHours, pointLimit: 2_000 });
  return NextResponse.json({
    ...status,
    cron: {
      secretConfigured: Boolean(process.env.TRACKING_CRON_SECRET || process.env.CRON_SECRET),
      configured: Boolean(status.config),
    },
  }, { headers: { "cache-control": "no-store" } });
}

/**
 * Records local product events only. Roblox values are written server-side by
 * the read-only context pipeline; clients cannot submit fabricated metrics.
 */
export async function POST(request: NextRequest) {
  let body: TrackingBody;
  try {
    body = (await request.json()) as TrackingBody;
  } catch {
    return NextResponse.json({ error: "Invalid tracking payload." }, { status: 400 });
  }

  const session = readSession(request);
  const inputs = [
    ...(Array.isArray(body.events) ? body.events : []),
    ...(body.event ? [body.event] : []),
  ].slice(0, 50);
  if (!inputs.length) return NextResponse.json({ error: "No tracking events supplied." }, { status: 400 });

  const events = await recordTrackingEvents(inputs, {
    universeId: typeof body.universeId === "string" ? body.universeId : undefined,
    clientId: typeof body.clientId === "string" ? body.clientId : session?.id || undefined,
  });
  return NextResponse.json({ ok: true, events }, { headers: { "cache-control": "no-store" } });
}
