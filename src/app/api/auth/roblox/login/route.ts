import { NextRequest, NextResponse } from "next/server";
import { signPayload } from "@/lib/session";

export const dynamic = "force-dynamic";

type OAuthState = { account: "personal" | "group"; groupId?: string; issuedAt: number; nonce: string };

const DEFAULT_SCOPES = "user.userinfo universe.analytics universe.events universe.monetization universe.ads";

/** Starts Roblox OAuth when credentials exist; otherwise starts the local demo flow. */
export async function GET(request: NextRequest) {
  const incoming = new URL(request.url);
  const account: "personal" | "group" = incoming.searchParams.get("account") === "group" ? "group" : "personal";
  const groupId = incoming.searchParams.get("groupId")?.replace(/\D/g, "").slice(0, 20) || undefined;

  const clientId = process.env.ROBLOX_CLIENT_ID;
  const redirectUri = process.env.ROBLOX_REDIRECT_URI;

  if (!clientId || !redirectUri) {
    const mock = new URL("/api/auth/roblox/callback", incoming.origin);
    mock.searchParams.set("code", "mock_code");
    mock.searchParams.set("state", "demo");
    mock.searchParams.set("mock", "1");
    mock.searchParams.set("account", account);
    if (groupId) mock.searchParams.set("groupId", groupId);
    return NextResponse.redirect(mock);
  }

  const state = signPayload({
    account,
    groupId,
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
