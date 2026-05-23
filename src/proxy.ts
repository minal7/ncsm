import { NextRequest, NextResponse } from "next/server";

const rateLimitMap = new Map<string, { count: number; resetTime: number }>();

const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const MAX_REQUESTS_GEMINI = 20;
const MAX_REQUESTS_IDENTIFY_CAR = 12;
const MAX_REQUESTS_SEED = 3;
const RATE_LIMIT_PRUNE_INTERVAL_MS = 30 * 1000;
const MAX_RATE_LIMIT_ENTRIES = 5_000;

let lastPruneAt = 0;

function firstHeaderValue(value: string | null): string {
  return (value || "").split(",")[0]?.trim() || "";
}

function isPlausibleIp(value: string): boolean {
  if (!value || value.length > 45 || /\s/.test(value)) return false;
  return (
    /^(?:\d{1,3}\.){3}\d{1,3}$/.test(value) ||
    /^[0-9a-fA-F:]{2,45}$/.test(value)
  );
}

function getClientIp(request: NextRequest): string {
  const realIp = firstHeaderValue(request.headers.get("x-real-ip"));
  if (isPlausibleIp(realIp)) return realIp;

  const forwarded = firstHeaderValue(request.headers.get("x-forwarded-for"));
  if (isPlausibleIp(forwarded)) return forwarded;

  return "unknown";
}

function getRateLimitKey(request: NextRequest): string {
  return `${getClientIp(request)}:${request.nextUrl.pathname}`;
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

  if (pathname.startsWith("/api/identify-car")) {
    const key = getRateLimitKey(request);
    if (isRateLimited(key, MAX_REQUESTS_IDENTIFY_CAR)) {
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
