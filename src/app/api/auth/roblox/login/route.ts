import { NextRequest, NextResponse } from "next/server";
import { signPayload } from "@/lib/session";

export const dynamic = "force-dynamic";

type OAuthState = { issuedAt: number; nonce: string };

/**
 * Read-only Roblox OAuth scopes. Roblox shows the user which personal or group
 * experiences these scopes may access during authorization; RoPulse AI never
 * requests a write scope and never chooses an account on the user's behalf.
 */
const DEFAULT_SCOPES = [
  "openid",
  "profile",
  "universe:read",
  "universe.analytics:read",
  "universe.event:read",
  "ad.campaign:read",
  "developer-product:read",
  "game-pass:read",
  "thumbnail:read",
].join(" ");

/** Starts Roblox OAuth v2.0 when credentials exist; otherwise starts the local demo flow. */
export async function GET(request: NextRequest) {
  const incoming = new URL(request.url);
  const clientId = process.env.ROBLOX_CLIENT_ID;
  const redirectUri = process.env.ROBLOX_REDIRECT_URI;

  if (!clientId || !redirectUri) {
    const mock = new URL("/api/auth/roblox/callback", incoming.origin);
    mock.searchParams.set("code", "mock_code");
    mock.searchParams.set("state", "demo");
    mock.searchParams.set("mock", "1");
    return NextResponse.redirect(mock);
  }

  const state = signPayload({
    issuedAt: Date.now(),
    nonce: globalThis.crypto.randomUUID(),
  } satisfies OAuthState);

  const authorize = new URL("https://apis.roblox.com/oauth/v1/authorize");
  authorize.searchParams.set("client_id", clientId);
  authorize.searchParams.set("redirect_uri", redirectUri);
  authorize.searchParams.set("response_type", "code");
  authorize.searchParams.set("scope", process.env.ROBLOX_SCOPES || DEFAULT_SCOPES);
  authorize.searchParams.set("state", state);

  return NextResponse.redirect(authorize);
}
