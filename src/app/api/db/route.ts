import { inboxOperation } from "@/lib/server/events/inbox";
import { TipError } from "@/lib/server/events/tips";
import { NextRequest, NextResponse } from "next/server";
import { adminAuth, adminDb, isAdminConfigured } from "@/lib/firebase-admin";
import { DbApiError, runDbOperation } from "@/lib/server/db-service";
import {
  enrollMessagePin,
  getMessagePinStatus,
  MessagePinError,
  unlockMessagePin,
} from "@/lib/server/message-pin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Use globalThis to persist rate limit state across hot module reloads
// and across requests within the same serverless instance.
const globalRateLimit = globalThis as unknown as {
  __rateLimitMap?: Map<string, { count: number; resetAt: number }>;
  __lastPruneAt?: number;
};
if (!globalRateLimit.__rateLimitMap) {
  globalRateLimit.__rateLimitMap = new Map();
}
const rateLimitMap = globalRateLimit.__rateLimitMap;

const RATE_LIMIT_WINDOW_MS = 60_000;
const MAX_READ_REQUESTS_PER_WINDOW = 240;
const MAX_WRITE_REQUESTS_PER_WINDOW = 120;
const MAX_BODY_BYTES = 100_000;
const RATE_LIMIT_PRUNE_INTERVAL_MS = 30_000;
const MAX_RATE_LIMIT_ENTRIES = 20_000;

const READ_OPERATIONS = new Set([
  "listPosts",
  "getPost",
  "checkLiked",
  "countLikes",
  "listLikes",
  "listComments",
  "countComments",
  "listCarComments",
  "listCars",
  "getCar",
  "listEvents",
  "listEventTips",
  "getEventFlyers",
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
  "getMessagePinStatus",
  "listSpots",
  "getSpot",
]);

if (!globalRateLimit.__lastPruneAt) {
  globalRateLimit.__lastPruneAt = 0;
}

function buildRateLimitKey(_request: NextRequest, uid: string, operation: string): string {
  // Use authenticated UID as the primary rate-limit key.
  // X-Forwarded-For is trivially spoofable and must not be trusted for security decisions.
  return `${uid}:${operation}`;
}

function pruneRateLimitMap(now: number): void {
  if (
    now - (globalRateLimit.__lastPruneAt || 0) < RATE_LIMIT_PRUNE_INTERVAL_MS &&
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
    // Evict entries with the earliest resetAt to prevent attacker-controlled eviction
    const overflow = rateLimitMap.size - MAX_RATE_LIMIT_ENTRIES;
    const sorted = [...rateLimitMap.entries()].sort((a, b) => a[1].resetAt - b[1].resetAt);
    for (let i = 0; i < overflow && i < sorted.length; i++) {
      rateLimitMap.delete(sorted[i][0]);
    }
  }

  globalRateLimit.__lastPruneAt = now;
}

function isRateLimited(request: NextRequest, uid: string, operation: string): boolean {
  const key = buildRateLimitKey(request, uid, operation);
  const now = Date.now();
  pruneRateLimitMap(now);
  const maxRequests = operation === "submitEventTip" ? 12 : READ_OPERATIONS.has(operation)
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
    const bodyBytes = Buffer.byteLength(rawBody, "utf8");
    if (bodyBytes > 760_000) {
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

    if (operation !== "submitEventTip" && bodyBytes > MAX_BODY_BYTES) throw new DbApiError(413, "Request body is too large", "payload_too_large");
    if (isRateLimited(request, authUid, operation)) {
      return jsonResponse(
        { error: "Too many requests. Please try again shortly." },
        { status: 429 }
      );
    }

    const payload = (body as { payload?: unknown }).payload || {};

    if (operation === "getMessagePinStatus") {
      const data = await getMessagePinStatus(adminDb, authUid);
      return jsonResponse({ ok: true, data }, { status: 200 });
    }
    if (operation === "enrollMessagePin") {
      const data = await enrollMessagePin(adminDb, authUid, payload);
      return jsonResponse({ ok: true, data }, { status: 200 });
    }
    if (operation === "unlockMessagePin") {
      const data = await unlockMessagePin(adminDb, authUid, payload);
      return jsonResponse({ ok: true, data }, { status: 200 });
    }

    if (["submitEventTip", "listEventTips", "getEventFlyers", "reviewEventTip"].includes(operation)) {
      if (!payload || typeof payload !== "object" || Array.isArray(payload)) throw new TipError("Invalid submission.");
      const data = await inboxOperation(adminDb, operation, authUid, decoded.admin === true || decoded.eventAdmin === true, payload as Record<string, unknown>);
      return jsonResponse({ ok: true, data });
    }
    const data = await runDbOperation({
      db: adminDb,
      operation,
      payload,
      authUid,
    });

    return jsonResponse({ ok: true, data }, { status: 200 });
  } catch (error) {
    if (error instanceof TipError) return jsonResponse({ error: error.message }, { status: error.status });
    if (error instanceof MessagePinError) {
      return jsonResponse({ error: error.message, code: error.code }, { status: error.status });
    }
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

    if (process.env.NODE_ENV !== "production") {
      console.error("DB API error:", error);
    }
    return jsonResponse(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
