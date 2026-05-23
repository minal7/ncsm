import { NextRequest, NextResponse } from "next/server";
import { adminAuth, isAdminConfigured } from "@/lib/firebase-admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function jsonResponse(
  body: Record<string, unknown>,
  init?: { status?: number }
): NextResponse {
  const response = NextResponse.json(body, init);
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("X-Content-Type-Options", "nosniff");
  return response;
}

export async function GET(request: NextRequest) {
  // Require authentication before returning relay credentials. Local/demo
  // development can run without Admin, but production must fail closed.
  if (!isAdminConfigured || !adminAuth) {
    if (process.env.NODE_ENV === "production") {
      return jsonResponse(
        { error: "Authentication is not configured." },
        { status: 503 }
      );
    }
  } else {
    const authHeader = (request.headers.get("authorization") || "").trim();
    const [scheme, token] = authHeader.split(/\s+/, 2);
    if (scheme !== "Bearer" || !token) {
      return jsonResponse({ error: "Authentication required." }, { status: 401 });
    }
    try {
      await adminAuth.verifyIdToken(token);
    } catch {
      return jsonResponse({ error: "Invalid or expired token." }, { status: 401 });
    }
  }

  const turnUrls = (process.env.WEBRTC_TURN_URLS || "").trim();
  const turnUsername = process.env.WEBRTC_TURN_USERNAME || "";
  const turnCredential = process.env.WEBRTC_TURN_CREDENTIAL || "";

  if (!turnUrls) {
    return jsonResponse({ iceServers: [] });
  }

  const urls = turnUrls.split(",").map((s) => s.trim()).filter(Boolean);
  const iceServers: RTCIceServer[] = [];

  if (turnUsername && turnCredential) {
    iceServers.push({ urls, username: turnUsername, credential: turnCredential });
  } else {
    iceServers.push({ urls });
  }

  return jsonResponse({ iceServers });
}
