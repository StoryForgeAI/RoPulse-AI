import { NextRequest, NextResponse } from "next/server";
import { demoUser, setOAuthCookie, setSessionCookie, verifyPayload, type AccountType } from "@/lib/session";

export const dynamic = "force-dynamic";

type OAuthState = { account: AccountType; groupId?: string; issuedAt: number; nonce: string };
type RobloxUserInfo = { id?: number | string; name?: string; preferred_username?: string; nickname?: string };

function dashboardRedirect(origin: string, auth: string, reason?: string) {
  const target = new URL("/dashboard", origin);
  target.searchParams.set("auth", auth);
  if (reason) target.searchParams.set("reason", reason);
  return target;
}

/** Exchanges a real Roblox code for a session, or starts a read-only demo session. */
export async function GET(request: NextRequest) {
  const incoming = new URL(request.url);
  const code = incoming.searchParams.get("code") ?? "";
  const stateParam = incoming.searchParams.get("state") ?? "";
  const error = incoming.searchParams.get("error") ?? "";
  const mock = incoming.searchParams.get("mock") === "1";
  const accountParam: AccountType = incoming.searchParams.get("account") === "group" ? "group" : "personal";
  const groupIdParam = incoming.searchParams.get("groupId")?.replace(/\D/g, "").slice(0, 20);

  if (error) {
    const response = NextResponse.redirect(dashboardRedirect(incoming.origin, "error", error.slice(0, 120)));
    return setSessionCookie(response, { ...demoUser(), accountType: accountParam, groupId: groupIdParam });
  }

  const clientId = process.env.ROBLOX_CLIENT_ID;
  const clientSecret = process.env.ROBLOX_CLIENT_SECRET;
  const redirectUri = process.env.ROBLOX_REDIRECT_URI;

  if (mock || !clientId || !clientSecret || !redirectUri || !code || !stateParam) {
    const response = NextResponse.redirect(dashboardRedirect(incoming.origin, code || mock ? "demo" : "ready"));
    return setSessionCookie(response, { ...demoUser(), accountType: accountParam, groupId: groupIdParam });
  }

  const state = verifyPayload<OAuthState>(stateParam);
  if (!state || Date.now() - state.issuedAt > 10 * 60 * 1000) {
    const response = NextResponse.redirect(dashboardRedirect(incoming.origin, "error", "invalid_state"));
    return setSessionCookie(response, demoUser());
  }

  try {
    const tokenResponse = await fetch("https://apis.roblox.com/oauth/v1/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code,
        redirect_uri: redirectUri,
        client_id: clientId,
        client_secret: clientSecret,
      }).toString(),
      cache: "no-store",
    });

    if (!tokenResponse.ok) {
      const response = NextResponse.redirect(dashboardRedirect(incoming.origin, "error", "token_exchange_failed"));
      return setSessionCookie(response, demoUser());
    }

    const tokens = (await tokenResponse.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      scope?: string;
    };
    if (!tokens.access_token) throw new Error("Missing access token");

    const userResponse = await fetch("https://apis.roblox.com/oauth/v1/userinfo", {
      headers: { Authorization: `Bearer ${tokens.access_token}`, accept: "application/json" },
      cache: "no-store",
    });

    if (!userResponse.ok) throw new Error("User info request failed");
    const info = (await userResponse.json()) as RobloxUserInfo;
    const username = info.preferred_username || info.name || info.nickname || `Roblox_${info.id ?? "User"}`;

    const response = NextResponse.redirect(dashboardRedirect(incoming.origin, "live"));
    setSessionCookie(response, {
      ...demoUser(),
      id: String(info.id ?? "roblox-user"),
      username,
      accountType: state.account,
      groupId: state.account === "group" ? state.groupId : undefined,
      universeId: "",
      universeName: "",
      plan: "Free",
      demo: false,
      issuedAt: Date.now(),
    });
    return setOAuthCookie(response, {
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token,
      expiresAt: Date.now() + (tokens.expires_in ?? 3600) * 1000,
      accountType: state.account,
      scope: tokens.scope,
    });
  } catch {
    const response = NextResponse.redirect(dashboardRedirect(incoming.origin, "error", "oauth_failed"));
    return setSessionCookie(response, demoUser());
  }
}
