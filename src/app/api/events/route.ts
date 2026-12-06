import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/lib/firebase-admin";
import { DbApiError, readEventPage } from "@/lib/server/db-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  if (!adminDb) return NextResponse.json({ error: "Directory unavailable" }, { status: 503 });
  try {
    const params = request.nextUrl.searchParams;
    const result = await readEventPage(adminDb, { eventId: params.get("id"), cursor: params.get("cursor") }, true);
    return NextResponse.json(result, { headers: { "Cache-Control": "public, max-age=30, s-maxage=60" } });
  } catch (error) {
    return NextResponse.json({ error: "Could not read the directory" }, { status: error instanceof DbApiError ? error.status : 503 });
  }
}
