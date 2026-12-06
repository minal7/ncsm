import { adminDb } from "@/lib/firebase-admin";
import { publicEventImage } from "@/lib/server/events/public-image";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!adminDb) return new Response(null, { status: 503 });
  const image = await publicEventImage(adminDb, (await params).id);
  if (!image) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(image.bytes), { headers: {
    "Content-Type": "image/jpeg", "Content-Length": String(image.bytes.length),
    "X-NCSM-Image": image.kind, "Cache-Control": "public, max-age=60, s-maxage=300",
  } });
}
