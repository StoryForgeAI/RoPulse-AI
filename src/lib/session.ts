import { createHmac, timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

/** Lightweight, dependency-free signed session stored in an HttpOnly cookie. */
export const SESSION_COOKIE = "ropulse_session";
const SESSION_MAX_AGE = 60 * 60 * 24 * 7;

export type Plan = "Free" | "Starter" | "Pro" | "Studio";
export type AccountType = "personal" | "group";

export type SessionUser = {
  id: string;
  username: string;
  accountType: AccountType;
  groupId?: string;
  universeId: string;
  universeName: string;
  plan: Plan;
  demo: boolean;
  issuedAt: number;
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

export function demoUser(): SessionUser {
  return {
    id: "demo-user",
    username: "Robloxian_Dev",
    accountType: "personal",
    universeId: "123456789",
    universeName: "Adventure Arena",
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

export function readSession(request: NextRequest): SessionUser | null {
  return verifySessionToken(request.cookies.get(SESSION_COOKIE)?.value);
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

export function clearSessionCookie(response: NextResponse): NextResponse {
  response.cookies.set(SESSION_COOKIE, "", { ...cookieOptions(), maxAge: 0 });
  return response;
}

export function appUrl(): string {
  return (process.env.APP_URL || process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "");
}
