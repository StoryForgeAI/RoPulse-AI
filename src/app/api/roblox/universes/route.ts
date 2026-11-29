import { NextRequest, NextResponse } from "next/server";
import { listUniverses } from "@/lib/roblox";
import { readValidOAuth, setOAuthCookie } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Lists only the experiences the user granted to RoPulse AI during Roblox
 * OAuth v2.0 authorization. There is deliberately no manual Universe ID flow.
 */
export async function GET(request: NextRequest) {
  const { token, refreshed } = await readValidOAuth(request);

  if (!token) {
    return NextResponse.json(
      {
        connected: false,
        games: [],
        message: "Connect with Roblox and approve the experiences you want RoPulse AI to read.",
        source: "oauth-required",
      },
      { status: 200 },
    );
  }

  const result = await listUniverses({
    token,
    clientId: process.env.ROBLOX_CLIENT_ID,
    clientSecret: process.env.ROBLOX_CLIENT_SECRET,
  });
  const response = NextResponse.json(result, { status: 200 });
  if (refreshed) setOAuthCookie(response, refreshed);
  return response;
}
