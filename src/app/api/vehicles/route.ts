import { NextRequest, NextResponse } from "next/server";
import { VPIC_YEAR_FILTER_MIN } from "@/lib/vehicle-catalog";

export const runtime = "nodejs";

const VPIC_BASE = "https://vpic.nhtsa.dot.gov/api/vehicles";
const REQUEST_TIMEOUT_MS = 12_000;
const VEHICLE_TYPES = [
  "car",
  "truck",
  "multipurpose%20passenger%20vehicle%20%28mpv%29",
] as const;

type VpicRow = {
  MakeId?: number;
  Make_ID?: number;
  MakeName?: string;
  Make_Name?: string;
  Model_ID?: number;
  Model_Name?: string;
};

function response(body: Record<string, unknown>, status = 200) {
  const result = NextResponse.json(body, { status });
  result.headers.set(
    "Cache-Control",
    status >= 400 ? "no-store" : "public, max-age=3600, stale-while-revalidate=86400"
  );
  result.headers.set("X-Content-Type-Options", "nosniff");
  return result;
}

function asPositiveInt(value: string | null): number | null {
  if (!value || !/^\d+$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

async function fetchVpic(path: string): Promise<VpicRow[]> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const result = await fetch(`${VPIC_BASE}/${path}?format=json`, {
      headers: { Accept: "application/json" },
      signal: controller.signal,
      next: { revalidate: 86_400 },
    });
    if (!result.ok) throw new Error(`vPIC returned ${result.status}.`);
    const data = (await result.json()) as { Results?: unknown };
    if (!Array.isArray(data.Results)) throw new Error("vPIC returned an invalid catalog.");
    return data.Results.filter((row): row is VpicRow => Boolean(row && typeof row === "object"));
  } finally {
    clearTimeout(timeout);
  }
}

function uniqueOptions(rows: VpicRow[], kind: "make" | "model") {
  const options = new Map<string, { id: number; name: string }>();
  for (const row of rows) {
    const id = kind === "make" ? row.MakeId ?? row.Make_ID : row.Model_ID;
    const name = kind === "make" ? row.MakeName ?? row.Make_Name : row.Model_Name;
    if (!Number.isSafeInteger(id) || !name || !name.trim()) continue;
    const normalized = name.trim();
    const key = normalized.toLocaleLowerCase();
    if (!options.has(key)) options.set(key, { id: id as number, name: normalized });
  }
  return [...options.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export async function GET(request: NextRequest) {
  const kind = request.nextUrl.searchParams.get("kind");
  try {
    if (kind === "makes") {
      const rows = (await Promise.all(
        VEHICLE_TYPES.map((vehicleType) => fetchVpic(`GetMakesForVehicleType/${vehicleType}`))
      )).flat();
      return response({
        source: "NHTSA vPIC",
        coverage: "Car, truck, and multipurpose passenger vehicle makes reported to NHTSA vPIC",
        results: uniqueOptions(rows, "make"),
      });
    }

    if (kind === "models") {
      const makeId = asPositiveInt(request.nextUrl.searchParams.get("makeId"));
      if (!makeId) return response({ error: "A valid makeId is required." }, 400);
      const yearValue = request.nextUrl.searchParams.get("year");
      const year = yearValue ? asPositiveInt(yearValue) : null;
      const maxModelYear = new Date().getFullYear() + 1;
      if (year && year > maxModelYear) {
        return response({ error: `Year must be ${VPIC_YEAR_FILTER_MIN}–${maxModelYear}, or omitted for the full model catalog.` }, 400);
      }
      const path = year && year >= VPIC_YEAR_FILTER_MIN && year <= maxModelYear
        ? `GetModelsForMakeIdYear/makeId/${makeId}/modelyear/${year}`
        : `GetModelsForMakeId/${makeId}`;
      const rows = await fetchVpic(path);
      return response({
        source: "NHTSA vPIC",
        coverage: year && year >= VPIC_YEAR_FILTER_MIN && year <= maxModelYear
          ? `Models reported for this make in model year ${year}`
          : "Models reported for this make; year-specific vPIC matching starts at 1996",
        results: uniqueOptions(rows, "model"),
      });
    }

    return response({ error: "Use kind=makes or kind=models." }, 400);
  } catch (error) {
    const message = error instanceof Error && error.name === "AbortError"
      ? "The vehicle catalog took too long to respond."
      : "The vehicle catalog is temporarily unavailable.";
    return response({ error: message }, 503);
  }
}
