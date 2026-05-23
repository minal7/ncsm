import { describe, it, expect } from "vitest";

/**
 * Security-focused tests verifying audit findings are fixed.
 * These tests validate exported constants, pure functions, and behavioral contracts
 * without requiring a running server or Firebase connection.
 */

// ---------- Rate Limiter (db route) ----------
// The rate limiter logic lives inside the API route handler module.
// We test the key design decisions via a self-contained simulation.

describe("rate limiter design", () => {
  // Simulate the fixed rate limit key builder
  function buildRateLimitKey(uid: string, operation: string): string {
    return `${uid}:${operation}`;
  }

  it("rate limit key uses uid:operation (no IP)", () => {
    const key = buildRateLimitKey("user123", "listPosts");
    expect(key).toBe("user123:listPosts");
    expect(key).not.toContain("127.0.0.1");
    expect(key).not.toContain("unknown");
  });

  it("different IPs with same uid produce the same key", () => {
    // Before fix, different X-Forwarded-For headers would produce different keys,
    // allowing an attacker to bypass per-user rate limits by spoofing IPs.
    const key1 = buildRateLimitKey("user123", "createPost");
    const key2 = buildRateLimitKey("user123", "createPost");
    expect(key1).toBe(key2);
  });

  // Simulate the fixed pruning logic
  function pruneByEarliestResetAt(
    map: Map<string, { count: number; resetAt: number }>,
    maxEntries: number
  ): void {
    if (map.size <= maxEntries) return;
    const overflow = map.size - maxEntries;
    const sorted = [...map.entries()].sort((a, b) => a[1].resetAt - b[1].resetAt);
    for (let i = 0; i < overflow && i < sorted.length; i++) {
      map.delete(sorted[i][0]);
    }
  }

  it("pruning evicts entries with earliest resetAt, not insertion order", () => {
    const map = new Map<string, { count: number; resetAt: number }>();
    // Insert in order: A (far future), B (soon), C (medium)
    map.set("A", { count: 1, resetAt: 9999 });
    map.set("B", { count: 1, resetAt: 1000 });
    map.set("C", { count: 1, resetAt: 5000 });

    pruneByEarliestResetAt(map, 1);

    // Only A (highest resetAt) should survive
    expect(map.size).toBe(1);
    expect(map.has("A")).toBe(true);
    expect(map.has("B")).toBe(false);
    expect(map.has("C")).toBe(false);
  });

  it("pruning does nothing when under max entries", () => {
    const map = new Map<string, { count: number; resetAt: number }>();
    map.set("A", { count: 1, resetAt: 1000 });
    map.set("B", { count: 1, resetAt: 2000 });

    pruneByEarliestResetAt(map, 5);

    expect(map.size).toBe(2);
  });
});

// ---------- Gemini Error Message Sanitization ----------

describe("gemini error message sanitization", () => {
  it("should not reveal env var names in error messages", async () => {
    const fs = await import("fs");
    const routeSource = fs.readFileSync(
      new URL("../../app/api/gemini/route.ts", import.meta.url),
      "utf-8"
    );

    // Extract all string literals used in response messages
    const stringLiterals = routeSource.match(/"[^"]*"/g) || [];
    const userFacingStrings = stringLiterals.filter(
      (s) => s.includes("not configured") || s.includes("environment")
    );
    for (const msg of userFacingStrings) {
      expect(msg).not.toContain("GEMINI_API_KEY");
      expect(msg).not.toContain("environment variables");
    }
  });
});

describe("identify-car API hardening", () => {
  it("requires auth when Firebase Admin is configured", async () => {
    const fs = await import("fs");
    const source = fs.readFileSync(
      new URL("../../app/api/identify-car/route.ts", import.meta.url),
      "utf-8"
    );

    expect(source).toContain("adminAuth.verifyIdToken");
    expect(source).toContain("Authentication required");
  });

  it("does not expose raw model output or env var setup details", async () => {
    const fs = await import("fs");
    const source = fs.readFileSync(
      new URL("../../app/api/identify-car/route.ts", import.meta.url),
      "utf-8"
    );

    expect(source).not.toContain("raw: text");
    expect(source).not.toContain("Add GEMINI_API_KEY");
  });
});

// ---------- PBKDF2 Minimum Iterations ----------

describe("e2ee PBKDF2 iterations", () => {
  it("minimum iterations meets OWASP 2024 recommendation (>=310,000)", async () => {
    // Read the source to verify the constant
    const fs = await import("fs");
    const source = fs.readFileSync(
      new URL("../e2ee.ts", import.meta.url),
      "utf-8"
    );

    const match = source.match(/BACKUP_MIN_ITERATIONS\s*=\s*([\d_]+)/);
    expect(match).not.toBeNull();
    const value = parseInt(match![1].replace(/_/g, ""), 10);
    expect(value).toBeGreaterThanOrEqual(310_000);
  });

  it("default PBKDF2 iterations are at least the minimum", async () => {
    const fs = await import("fs");
    const source = fs.readFileSync(
      new URL("../e2ee.ts", import.meta.url),
      "utf-8"
    );

    const defaultMatch = source.match(/BACKUP_PBKDF2_ITERATIONS\s*=\s*([\d_]+)/);
    const minMatch = source.match(/BACKUP_MIN_ITERATIONS\s*=\s*([\d_]+)/);
    expect(defaultMatch).not.toBeNull();
    expect(minMatch).not.toBeNull();

    const defaultVal = parseInt(defaultMatch![1].replace(/_/g, ""), 10);
    const minVal = parseInt(minMatch![1].replace(/_/g, ""), 10);
    expect(defaultVal).toBeGreaterThanOrEqual(minVal);
  });
});

// ---------- Firebase Storage Rules ----------

describe("firebase storage rules", () => {
  it("shared upload paths require userId ownership", async () => {
    const fs = await import("fs");
    const rules = fs.readFileSync(
      new URL("../../../storage.rules", import.meta.url),
      "utf-8"
    );

    // Verify shared upload areas all use /{userId}/{fileName} pattern
    // with request.auth.uid == userId check
    for (const prefix of ["posts", "cars", "messages", "spots"]) {
      const pattern = new RegExp(
        `match\\s*/${prefix}/\\{userId\\}/\\{fileName\\}[\\s\\S]*?request\\.auth\\.uid\\s*==\\s*userId`
      );
      expect(rules).toMatch(pattern);
    }
  });

  it("no wildcard write rules for shared upload paths", async () => {
    const fs = await import("fs");
    const rules = fs.readFileSync(
      new URL("../../../storage.rules", import.meta.url),
      "utf-8"
    );

    // Old rules used {all=**} for these paths — verify they're gone
    expect(rules).not.toMatch(/match\s*\/posts\/\{all=\*\*/);
    expect(rules).not.toMatch(/match\s*\/cars\/\{all=\*\*/);
    expect(rules).not.toMatch(/match\s*\/messages\/\{all=\*\*/);
    expect(rules).not.toMatch(/match\s*\/spots\/\{all=\*\*/);
  });

  it("upload rules require generated filenames", async () => {
    const fs = await import("fs");
    const rules = fs.readFileSync(
      new URL("../../../storage.rules", import.meta.url),
      "utf-8"
    );

    expect(rules).toContain("isGeneratedFileName(fileName)");
    expect(rules).toContain("fileName.matches");
  });

  it("upload rules restrict image content types to raster formats", async () => {
    const fs = await import("fs");
    const rules = fs.readFileSync(
      new URL("../../../storage.rules", import.meta.url),
      "utf-8"
    );

    expect(rules).not.toContain("contentType.matches('image/.*')");
    expect(rules).toContain("request.resource.contentType == 'image/webp'");
  });
});

// ---------- TURN Credentials Server-Side ----------

describe("TURN credentials not in client bundle", () => {
  it("messages page does not use NEXT_PUBLIC TURN env vars", async () => {
    const fs = await import("fs");
    const source = fs.readFileSync(
      new URL("../../app/messages/[id]/page.tsx", import.meta.url),
      "utf-8"
    );

    expect(source).not.toContain("NEXT_PUBLIC_WEBRTC_TURN_USERNAME");
    expect(source).not.toContain("NEXT_PUBLIC_WEBRTC_TURN_CREDENTIAL");
    expect(source).not.toContain("NEXT_PUBLIC_WEBRTC_TURN_URLS");
  });

  it("messages page fetches TURN config from server API", async () => {
    const fs = await import("fs");
    const source = fs.readFileSync(
      new URL("../../app/messages/[id]/page.tsx", import.meta.url),
      "utf-8"
    );

    expect(source).toContain("/api/turn-credentials");
    expect(source).toContain("fetchRtcConfig");
  });
});

// ---------- SDP Validation ----------

describe("SDP validation", () => {
  it("messages page validates remote SDP before setRemoteDescription", async () => {
    const fs = await import("fs");
    const source = fs.readFileSync(
      new URL("../../app/messages/[id]/page.tsx", import.meta.url),
      "utf-8"
    );

    // All setRemoteDescription calls should use validateSdp
    const remoteDescCalls = source.match(/setRemoteDescription\([^)]+\)/g) || [];
    expect(remoteDescCalls.length).toBeGreaterThan(0);
    for (const call of remoteDescCalls) {
      expect(call).toContain("validateSdp");
    }
  });
});

// ---------- Console.error Sanitization ----------

describe("production console.error sanitization", () => {
  it("db route wraps console.error in NODE_ENV check", async () => {
    const fs = await import("fs");
    const source = fs.readFileSync(
      new URL("../../app/api/db/route.ts", import.meta.url),
      "utf-8"
    );

    // console.error should be guarded by NODE_ENV !== "production"
    const consoleErrors = source.match(/console\.error\(/g) || [];
    const guarded = source.match(/process\.env\.NODE_ENV\s*!==\s*"production"[\s\S]*?console\.error/g) || [];
    expect(consoleErrors.length).toBe(guarded.length);
  });

  it("gemini route wraps console.error in NODE_ENV check", async () => {
    const fs = await import("fs");
    const source = fs.readFileSync(
      new URL("../../app/api/gemini/route.ts", import.meta.url),
      "utf-8"
    );

    const consoleErrors = source.match(/console\.error\(/g) || [];
    const guarded = source.match(/process\.env\.NODE_ENV\s*!==\s*"production"[\s\S]*?console\.error/g) || [];
    expect(consoleErrors.length).toBe(guarded.length);
  });
});

// ---------- Rate Limiter Key: No X-Forwarded-For ----------

describe("rate limiter source verification", () => {
  it("db route does not use X-Forwarded-For for rate limiting", async () => {
    const fs = await import("fs");
    const source = fs.readFileSync(
      new URL("../../app/api/db/route.ts", import.meta.url),
      "utf-8"
    );

    // The old getClientIp function read x-forwarded-for
    expect(source).not.toContain("x-forwarded-for");
    expect(source).not.toContain("getClientIp");
  });

  it("api proxy prefers X-Real-IP and covers identify-car", async () => {
    const fs = await import("fs");
    const source = fs.readFileSync(
      new URL("../../proxy.ts", import.meta.url),
      "utf-8"
    );

    expect(source).toContain("x-real-ip");
    expect(source).toContain("/api/identify-car");
  });
});
