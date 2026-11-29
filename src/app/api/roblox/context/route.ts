import { NextRequest, NextResponse } from "next/server";
import { loadGameContext } from "@/lib/roblox";
import { PLAN_TRACKING_DAYS, readOAuth, readSession } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Returns read-only context for one real, synced Roblox experience. */
export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const universeId = (url.searchParams.get("universeId") || "").replace(/\D/g, "").slice(0, 20);
  const session = readSession(request);
  const token = readOAuth(request)?.accessToken;

  if (!universeId) {
    return NextResponse.json({ error: "Select a synced Roblox experience first." }, { status: 400 });
  }

  const days = session?.plan ? PLAN_TRACKING_DAYS[session.plan] : 7;
  const context = await loadGameContext({
    universeId,
    token,
    accountType: session?.accountType === "group" ? "group" : "personal",
    days,
  });

  return NextResponse.json(context, { status: 200 });
}
