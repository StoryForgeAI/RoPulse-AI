import { NextRequest, NextResponse } from "next/server";
import { listUniverses } from "@/lib/roblox";
import { readOAuth, readSession, type AccountType } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Lists real experiences owned by the connected account/group, or syncs one Universe ID. */
export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const session = readSession(request);
  const token = readOAuth(request)?.accessToken;

  if (!token) {
    return NextResponse.json(
      {
        connected: false,
        games: [],
        message: "Connect your Roblox account or group to load the experiences you actually own.",
        source: "oauth-required",
      },
      { status: 200 },
    );
  }

  const accountType: AccountType = session?.accountType === "group" ? "group" : "personal";
  const groupId = url.searchParams.get("groupId") || session?.groupId;
  const userId = session && !session.demo ? session.id : undefined;
  const universeId = url.searchParams.get("universeId") || undefined;

  const result = await listUniverses({ token, accountType, userId, groupId, universeId });
  return NextResponse.json(result, { status: 200 });
}
