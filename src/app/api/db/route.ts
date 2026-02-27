import { NextRequest, NextResponse } from "next/server";
import { adminAuth, adminDb, isAdminConfigured } from "@/lib/firebase-admin";
import { DbApiError, runDbOperation } from "@/lib/server/db-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const rateLimitMap = new Map<string, { count: number; resetAt: number }>();
const RATE_LIMIT_WINDOW_MS = 60_000;
const MAX_READ_REQUESTS_PER_WINDOW = 240;
const MAX_WRITE_REQUESTS_PER_WINDOW = 120;
const MAX_BODY_BYTES = 100_000;
const RATE_LIMIT_PRUNE_INTERVAL_MS = 30_000;
const MAX_RATE_LIMIT_ENTRIES = 20_000;

const READ_OPERATIONS = new Set([
  "listPosts",
  "checkLiked",
  "countLikes",
  "listLikes",
  "listComments",
  "countComments",
  "listCarComments",
  "listCars",
  "getCar",
  "listEvents",
  "checkRsvp",
  "listEventAttendees",
  "getUser",
  "getAllUsers",
  "listUsers",
  "checkFollowing",
  "listFollowers",
  "listFollowing",
  "getFollowCounts",
  "listConversations",
  "listMessages",
  "getConversation",
  "getCall",
  "listIncomingCalls",
  "listCallCandidates",
  "listNotifications",
  "checkBookmarked",
  "listBookmarks",
  "getUserLikedPostIds",
]);

let lastPruneAt = 0;

function getClientIp(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    // In many hosting environments (Vercel, AWS, etc.), the first IP in the list is the client IP.
    // However, if there are multiple proxies, we might want to trust the last one (closest to us) if we knew the trusted proxy list.
    // Without specific trusted proxy configuration, taking the first one is the standard approach for identifying the original client.
    return forwarded.split(",")[0]?.trim() || "unknown";
  }

  // Fallback to other headers if available, or 'unknown'
  const realIp = request.headers.get("x-real-ip");
  if (realIp) {
    return realIp.trim();
  }

  return "unknown";
}

function buildRateLimitKey(request: NextRequest, uid: string, operation: string): string {
  return `${getClientIp(request)}:${uid}:${operation}`;
}

function pruneRateLimitMap(now: number): void {
  if (
    now - lastPruneAt < RATE_LIMIT_PRUNE_INTERVAL_MS &&
    rateLimitMap.size < MAX_RATE_LIMIT_ENTRIES
  ) {
    return;
  }

  for (const [key, entry] of rateLimitMap) {
    if (now > entry.resetAt) {
      rateLimitMap.delete(key);
    }
  }

  if (rateLimitMap.size > MAX_RATE_LIMIT_ENTRIES) {
    const overflow = rateLimitMap.size - MAX_RATE_LIMIT_ENTRIES;
    let removed = 0;
    for (const key of rateLimitMap.keys()) {
      rateLimitMap.delete(key);
      removed += 1;
      if (removed >= overflow) {
        break;
      }
    }
  }

  lastPruneAt = now;
}

function isRateLimited(request: NextRequest, uid: string, operation: string): boolean {
  const key = buildRateLimitKey(request, uid, operation);
  const now = Date.now();
  pruneRateLimitMap(now);
  const maxRequests = READ_OPERATIONS.has(operation)
    ? MAX_READ_REQUESTS_PER_WINDOW
    : MAX_WRITE_REQUESTS_PER_WINDOW;

  const existing = rateLimitMap.get(key);
  if (!existing || now > existing.resetAt) {
    rateLimitMap.set(key, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return false;
  }

  existing.count += 1;
  return existing.count > maxRequests;
}

function jsonResponse(
  body: Record<string, unknown>,
  init?: { status?: number }
): NextResponse {
  const response = NextResponse.json(body, init);
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("X-Content-Type-Options", "nosniff");
  return response;
}

function parseBearerToken(request: NextRequest): string {
  const authHeader = (request.headers.get("authorization") || "").trim();
  const [scheme, token] = authHeader.split(/\s+/, 2);

  if (scheme !== "Bearer" || !token || token.length > 8_192) {
    throw new DbApiError(401, "Missing or invalid Authorization header", "unauthorized");
  }

  return token;
}

export async function POST(request: NextRequest) {
  if (!isAdminConfigured || !adminDb || !adminAuth) {
    return jsonResponse(
      { error: "Firebase Admin is not configured. Add FIREBASE_ADMIN_* environment variables." },
      { status: 500 }
    );
  }

  try {
    const token = parseBearerToken(request);
    const decoded = await adminAuth.verifyIdToken(token);
    const authUid = decoded.uid;

    const contentType = (request.headers.get("content-type") || "").toLowerCase();
    if (!contentType.includes("application/json")) {
      throw new DbApiError(415, "Content-Type must be application/json", "unsupported_media_type");
    }

    const rawBody = await request.text();
    if (Buffer.byteLength(rawBody, "utf8") > MAX_BODY_BYTES) {
      throw new DbApiError(413, "Request body is too large", "payload_too_large");
    }

    let body: unknown = {};
    if (rawBody.trim()) {
      try {
        body = JSON.parse(rawBody);
      } catch {
        throw new DbApiError(400, "Invalid JSON body", "invalid_json");
      }
    }

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      throw new DbApiError(400, "Body must be an object", "invalid_payload");
    }

    const operation =
      typeof (body as { operation?: unknown }).operation === "string"
        ? (body as { operation: string }).operation.trim()
        : "";

    if (!operation) {
      throw new DbApiError(400, "operation is required", "invalid_payload");
    }
    if (operation.length > 120) {
      throw new DbApiError(400, "operation is too long", "invalid_payload");
    }

    if (isRateLimited(request, authUid, operation)) {
      return jsonResponse(
        { error: "Too many requests. Please try again shortly." },
        { status: 429 }
      );
    }

    const payload = (body as { payload?: unknown }).payload || {};

    const data = await runDbOperation({
      db: adminDb,
      operation,
      payload,
      authUid,
    });

    return jsonResponse({ ok: true, data }, { status: 200 });
  } catch (error) {
    if (error instanceof DbApiError) {
      return jsonResponse(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }

    const firebaseCode =
      typeof (error as { code?: unknown })?.code === "number" ||
      typeof (error as { code?: unknown })?.code === "string"
        ? String((error as { code?: number | string }).code)
        : "";
    const firebaseMessage =
      typeof (error as { message?: unknown })?.message === "string"
        ? (error as { message: string }).message
        : "";

    if (
      firebaseCode === "9" ||
      firebaseCode === "failed-precondition" ||
      firebaseMessage.toUpperCase().includes("FAILED_PRECONDITION")
    ) {
      return jsonResponse(
        {
          error:
            "Firestore indexes for this API query are not ready yet. Deploy indexes and wait for index build to complete.",
          code: "firestore_failed_precondition",
        },
        { status: 503 }
      );
    }

    console.error("DB API error:", error);
    return jsonResponse(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
