import { NextRequest, NextResponse } from "next/server";

const rateLimitMap = new Map<string, { count: number; resetTime: number }>();

const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const MAX_REQUESTS_GEMINI = 20;
const MAX_REQUESTS_SEED = 3;
const RATE_LIMIT_PRUNE_INTERVAL_MS = 30 * 1000;
const MAX_RATE_LIMIT_ENTRIES = 5_000;

let lastPruneAt = 0;

function getRateLimitKey(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for");
  const ip = forwarded?.split(",")[0]?.trim() || "unknown";
  return `${ip}:${request.nextUrl.pathname}`;
}

function pruneRateLimitMap(now: number): void {
  if (
    now - lastPruneAt < RATE_LIMIT_PRUNE_INTERVAL_MS &&
    rateLimitMap.size < MAX_RATE_LIMIT_ENTRIES
  ) {
    return;
  }

  for (const [key, value] of rateLimitMap) {
    if (now > value.resetTime) {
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

function isRateLimited(key: string, maxRequests: number): boolean {
  const now = Date.now();
  pruneRateLimitMap(now);
  const entry = rateLimitMap.get(key);

  if (!entry || now > entry.resetTime) {
    rateLimitMap.set(key, { count: 1, resetTime: now + RATE_LIMIT_WINDOW_MS });
    return false;
  }

  entry.count++;
  return entry.count > maxRequests;
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (pathname.startsWith("/api/seed")) {
    if (request.method !== "POST") {
      return NextResponse.json(
        { error: "Method not allowed" },
        { status: 405 }
      );
    }
    if (process.env.NODE_ENV === "production") {
      return NextResponse.json(
        { error: "This endpoint is disabled in production" },
        { status: 403 }
      );
    }
    const key = getRateLimitKey(request);
    if (isRateLimited(key, MAX_REQUESTS_SEED)) {
      return NextResponse.json(
        { error: "Too many requests. Please try again later." },
        { status: 429 }
      );
    }
  }

  if (pathname.startsWith("/api/gemini")) {
    const key = getRateLimitKey(request);
    if (isRateLimited(key, MAX_REQUESTS_GEMINI)) {
      return NextResponse.json(
        { error: "Too many requests. Please slow down." },
        { status: 429 }
      );
    }
  }

  const response = NextResponse.next();
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("X-Frame-Options", "DENY");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  return response;
}

export const config = {
  matcher: ["/api/:path*"],
};
