import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

/** Signed session + encrypted server-side OAuth token, both in HttpOnly cookies. */
export const SESSION_COOKIE = "ropulse_session";
export const OAUTH_COOKIE = "ropulse_oauth";
const SESSION_MAX_AGE = 60 * 60 * 24 * 7;

export type Plan = "Free" | "Starter" | "Pro" | "Studio";

export type SessionUser = {
  id: string;
  username: string;
  universeId: string;
  universeName: string;
  plan: Plan;
  demo: boolean;
  issuedAt: number;
};

export type OAuthTokens = {
  accessToken: string;
  refreshToken?: string;
  expiresAt: number;
  scope?: string;
};

export const PLAN_TRACKING_DAYS: Record<Plan, number> = {
  Free: 7,
  Starter: 14,
  Pro: 30,
  Studio: 30,
};

/** Development fallback. Replace SESSION_SECRET in production. */
function sessionSecret(): string {
  return process.env.SESSION_SECRET || "ropulse-local-demo-secret-change-before-production";
}

/** No connected experience is assumed. Games must be synced from Roblox. */
export function demoUser(): SessionUser {
  return {
    id: "",
    username: "Guest developer",
    universeId: "",
    universeName: "",
    plan: "Pro",
    demo: true,
    issuedAt: Date.now(),
  };
}

function signature(payload: string): string {
  return createHmac("sha256", sessionSecret()).update(payload).digest("base64url");
}

function encode(payload: unknown): string {
  return Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
}

export function signPayload(payload: unknown): string {
  const encoded = encode(payload);
  return `${encoded}.${signature(encoded)}`;
}

export function verifyPayload<T>(token?: string | null): T | null {
  if (!token) return null;
  const [payload, mac] = token.split(".");
  if (!payload || !mac) return null;
  const expected = Buffer.from(signature(payload));
  const received = Buffer.from(mac);
  if (expected.length !== received.length || !timingSafeEqual(expected, received)) return null;
  try {
    return JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as T;
  } catch {
    return null;
  }
}

export function createSessionToken(user: SessionUser): string {
  return signPayload(user);
}

export function verifySessionToken(token?: string | null): SessionUser | null {
  const user = verifyPayload<SessionUser>(token);
  if (!user || !user.username || !user.plan) return null;
  return user;
}

function encryptionKey(): Buffer {
  return createHash("sha256").update(sessionSecret()).digest();
}

/** AES-GCM keeps the Roblox token out of JavaScript and out of the client-readable session. */
export function encryptOAuth(value: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]).toString("base64url");
}

export function decryptOAuth(value?: string | null): string | null {
  if (!value) return null;
  try {
    const raw = Buffer.from(value, "base64url");
    const iv = raw.subarray(0, 12);
    const tag = raw.subarray(12, 28);
    const encrypted = raw.subarray(28);
    const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}

export function readSession(request: NextRequest): SessionUser | null {
  return verifySessionToken(request.cookies.get(SESSION_COOKIE)?.value);
}

export function readOAuth(request: NextRequest): OAuthTokens | null {
  const plain = decryptOAuth(request.cookies.get(OAUTH_COOKIE)?.value);
  if (!plain) return null;
  return verifyPayload<OAuthTokens>(plain);
}

export type OAuthResolution = { token?: string; refreshed?: OAuthTokens };

/**
 * Roblox access tokens live about 15 minutes. Refresh before making read-only
 * calls so an active connection does not silently fall back to "not connected".
 * The same helper is used by the server-side cron tick, which has no cookies.
 */
export async function refreshOAuthTokens(stored: OAuthTokens | null): Promise<OAuthResolution> {
  if (!stored?.accessToken) return {};
  if (stored.expiresAt > Date.now() + 30_000 || !stored.refreshToken) return { token: stored.accessToken };

  const clientId = process.env.ROBLOX_CLIENT_ID;
  const clientSecret = process.env.ROBLOX_CLIENT_SECRET;
  if (!clientId || !clientSecret) return { token: stored.accessToken };

  try {
    const response = await fetch("https://apis.roblox.com/oauth/v1/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: stored.refreshToken,
        client_id: clientId,
        client_secret: clientSecret,
      }).toString(),
      cache: "no-store",
    });
    if (!response.ok) return {};
    const data = (await response.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      scope?: string;
    };
    if (!data.access_token) return {};
    return {
      token: data.access_token,
      refreshed: {
        ...stored,
        accessToken: data.access_token,
        refreshToken: data.refresh_token || stored.refreshToken,
        expiresAt: Date.now() + (data.expires_in ?? 899) * 1000,
        scope: data.scope || stored.scope,
      },
    };
  } catch {
    return {};
  }
}

export async function readValidOAuth(request: NextRequest): Promise<OAuthResolution> {
  return refreshOAuthTokens(readOAuth(request));
}

function cookieOptions() {
  const isHttps = (process.env.APP_URL || process.env.NEXT_PUBLIC_SITE_URL || "").startsWith("https://");
  return {
    httpOnly: true,
    secure: isHttps || process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: SESSION_MAX_AGE,
  };
}

export function setSessionCookie(response: NextResponse, user: SessionUser): NextResponse {
  response.cookies.set(SESSION_COOKIE, createSessionToken(user), cookieOptions());
  return response;
}

export function setOAuthCookie(response: NextResponse, tokens: OAuthTokens): NextResponse {
  response.cookies.set(OAUTH_COOKIE, encryptOAuth(signPayload(tokens)), cookieOptions());
  return response;
}

export function clearSessionCookie(response: NextResponse): NextResponse {
  response.cookies.set(SESSION_COOKIE, "", { ...cookieOptions(), maxAge: 0 });
  response.cookies.set(OAUTH_COOKIE, "", { ...cookieOptions(), maxAge: 0 });
  return response;
}

export function appUrl(): string {
  return (process.env.APP_URL || process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "");
}
