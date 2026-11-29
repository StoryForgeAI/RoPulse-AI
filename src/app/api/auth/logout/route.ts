import { NextRequest, NextResponse } from "next/server";
import { clearSessionCookie } from "@/lib/session";

export const dynamic = "force-dynamic";

/** Clears the signed HttpOnly session cookie and returns to the login screen. */
function logout(request: NextRequest) {
  const target = new URL("/login", request.url);
  target.searchParams.set("logged_out", "1");
  return clearSessionCookie(NextResponse.redirect(target));
}

export async function GET(request: NextRequest) {
  return logout(request);
}

export async function POST(request: NextRequest) {
  return logout(request);
}
