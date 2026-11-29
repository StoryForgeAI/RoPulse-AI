import { NextRequest, NextResponse } from "next/server";
import { loadGameThumbnail } from "@/lib/roblox";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Read-only, public thumbnail lookup. Kept separate from private Analytics so
 * the Thumbnail tab can always show the selected game's live image and retry.
 */
export async function GET(request: NextRequest) {
  const universeId = (request.nextUrl.searchParams.get("universeId") || "").replace(/\D/g, "").slice(0, 20);
  if (!universeId) {
    return NextResponse.json({ error: "Select an authorized Roblox experience first." }, { status: 400 });
  }

  const thumbnail = await loadGameThumbnail(universeId);
  return NextResponse.json(thumbnail, { headers: { "cache-control": "no-store" } });
}
