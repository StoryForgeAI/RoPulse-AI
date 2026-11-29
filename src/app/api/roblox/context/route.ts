import { NextRequest, NextResponse } from "next/server";
import { loadGameContext } from "@/lib/roblox";
import { PLAN_TRACKING_DAYS, readSession, readValidOAuth, setOAuthCookie } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Returns read-only context for one authorized Roblox experience. */
export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const universeId = (url.searchParams.get("universeId") || "").replace(/\D/g, "").slice(0, 20);
  const session = readSession(request);
  const { token, refreshed } = await readValidOAuth(request);

  if (!universeId) {
    return NextResponse.json({ error: "Select an authorized Roblox experience first." }, { status: 400 });
  }

  const maxDays = session?.plan ? PLAN_TRACKING_DAYS[session.plan] : 30;
  const requestedDays = Number(url.searchParams.get("days"));
  const days = Number.isFinite(requestedDays) && requestedDays > 0
    ? Math.max(1, Math.min(maxDays, Math.round(requestedDays)))
    : maxDays;
  const force = url.searchParams.get("refresh") === "1";
  const context = await loadGameContext({ universeId, token, days, force });
  const response = NextResponse.json(context, { status: 200 });
  if (refreshed) setOAuthCookie(response, refreshed);
  return response;
}
