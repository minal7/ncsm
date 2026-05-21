import { NextRequest, NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 8_000_000;
const DEFAULT_GEMINI_MODEL = "gemini-3.0-flash";
const MODEL_FALLBACKS = [
  "gemini-3-flash",
  "gemini-2.5-flash",
  "gemini-2.0-flash",
  "gemini-1.5-flash",
] as const;

function jsonResponse(
  body: Record<string, unknown>,
  init?: { status?: number }
): NextResponse {
  const response = NextResponse.json(body, init);
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("X-Content-Type-Options", "nosniff");
  return response;
}

function getCandidateModels(): string[] {
  const configured = (process.env.GEMINI_MODEL || "").trim();
  return Array.from(
    new Set(
      [configured, DEFAULT_GEMINI_MODEL, ...MODEL_FALLBACKS].filter(
        (value): value is string => Boolean(value)
      )
    )
  );
}

function isModelNotSupportedError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error || "");
  return (
    message.includes("[404 Not Found]") ||
    message.includes("is not found for API version") ||
    message.includes("is not supported for generateContent")
  );
}

type IdentifyResult = {
  make: string;
  model: string;
  year?: number;
  color?: string;
  notes?: string;
  confidence?: number;
};

function extractJson(text: string): IdentifyResult | null {
  // Strip code fences if present.
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = (fenced ? fenced[1] : text).trim();
  // Find the first { ... } block.
  const braceStart = candidate.indexOf("{");
  const braceEnd = candidate.lastIndexOf("}");
  if (braceStart < 0 || braceEnd <= braceStart) return null;
  const jsonStr = candidate.slice(braceStart, braceEnd + 1);

  try {
    const parsed = JSON.parse(jsonStr) as Record<string, unknown>;
    const make = typeof parsed.make === "string" ? parsed.make.trim() : "";
    const model = typeof parsed.model === "string" ? parsed.model.trim() : "";
    if (!make || !model) return null;
    const result: IdentifyResult = { make, model };
    if (typeof parsed.year === "number" && parsed.year > 1880 && parsed.year < 3000) {
      result.year = Math.trunc(parsed.year);
    }
    if (typeof parsed.color === "string" && parsed.color.trim()) {
      result.color = parsed.color.trim().slice(0, 80);
    }
    if (typeof parsed.notes === "string" && parsed.notes.trim()) {
      result.notes = parsed.notes.trim().slice(0, 500);
    }
    if (typeof parsed.confidence === "number" && parsed.confidence >= 0 && parsed.confidence <= 1) {
      result.confidence = parsed.confidence;
    }
    return result;
  } catch {
    return null;
  }
}

async function identifyWithFallback(
  genAI: GoogleGenerativeAI,
  imageBase64: string,
  mimeType: string
): Promise<string> {
  const prompt = `You are a car identification expert. Identify the car in this image.
Respond ONLY with a single JSON object on one line, no prose, no markdown fences:
{"make":"<make>","model":"<model>","year":<year or null>,"color":"<color>","notes":"<short notes about trim/generation>","confidence":<0-1>}
If you cannot identify a vehicle, use {"make":"Unknown","model":"Unknown","confidence":0}.`;

  const candidates = getCandidateModels();
  let lastError: unknown = null;

  for (const modelName of candidates) {
    try {
      const model = genAI.getGenerativeModel({ model: modelName });
      const result = await model.generateContent([
        { inlineData: { data: imageBase64, mimeType } },
        { text: prompt },
      ]);
      return result.response.text();
    } catch (error) {
      lastError = error;
      if (isModelNotSupportedError(error)) {
        continue;
      }
      throw error;
    }
  }

  throw lastError || new Error("No Gemini model available for car identification.");
}

export async function POST(request: NextRequest) {
  try {
    const contentType = (request.headers.get("content-type") || "").toLowerCase();
    if (!contentType.includes("application/json")) {
      return jsonResponse(
        { error: "Content-Type must be application/json." },
        { status: 415 }
      );
    }

    const rawBody = await request.text();
    if (Buffer.byteLength(rawBody, "utf8") > MAX_BODY_BYTES) {
      return jsonResponse({ error: "Image is too large." }, { status: 413 });
    }

    let body: unknown = {};
    try {
      body = rawBody.trim() ? JSON.parse(rawBody) : {};
    } catch {
      return jsonResponse({ error: "Invalid JSON body." }, { status: 400 });
    }

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return jsonResponse({ error: "Invalid payload." }, { status: 400 });
    }

    const { imageBase64, mimeType } = body as {
      imageBase64?: unknown;
      mimeType?: unknown;
    };

    if (typeof imageBase64 !== "string" || !imageBase64) {
      return jsonResponse({ error: "imageBase64 is required." }, { status: 400 });
    }
    const inferredMime =
      typeof mimeType === "string" && mimeType.startsWith("image/")
        ? mimeType
        : "image/jpeg";

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return jsonResponse(
        {
          error:
            "Car identification is not configured. Add GEMINI_API_KEY to your environment.",
        },
        { status: 503 }
      );
    }

    const genAI = new GoogleGenerativeAI(apiKey);
    const text = await identifyWithFallback(genAI, imageBase64, inferredMime);
    const result = extractJson(text);

    if (!result) {
      return jsonResponse(
        { error: "Could not parse identification result.", raw: text },
        { status: 502 }
      );
    }

    return jsonResponse({ result });
  } catch (error) {
    console.error("identify-car error:", error);
    return jsonResponse(
      { error: "Car identification failed. Please try again." },
      { status: 500 }
    );
  }
}
