import { NextRequest, NextResponse } from "next/server";
import {
  FUEL_ECONOMY_MIN_MODEL_YEAR,
  VPIC_YEAR_FILTER_MIN,
  type VehicleCatalogOption,
  isUnknownModelYear,
  parseModelYear,
  popularFirst,
  sortedNames,
} from "@/lib/vehicle-catalog";
import {
  classicVehicleMakes,
  classicVehicleModels,
  classicVehicleYears,
} from "@/lib/classic-vehicle-catalog";

export const runtime = "nodejs";

const VPIC_BASE = "https://vpic.nhtsa.dot.gov/api/vehicles";
const NHTSA_PRODUCTS_BASE = "https://api.nhtsa.gov/products/vehicle";
const FUEL_ECONOMY_BASE = "https://www.fueleconomy.gov/ws/rest/vehicle/menu";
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

type FuelMenuItem = { text?: string; value?: string };
type NhtsaProductRow = { modelYear?: string; make?: string; model?: string };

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

async function fetchJson(url: URL, init: RequestInit = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const result = await fetch(url, {
      ...init,
      headers: { Accept: "application/json", ...(init.headers ?? {}) },
      signal: controller.signal,
      next: { revalidate: 86_400 },
    });
    if (!result.ok) throw new Error(`Catalog returned ${result.status}.`);
    return await result.json();
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchVpic(path: string): Promise<VpicRow[]> {
  const url = new URL(`${VPIC_BASE}/${path}`);
  url.searchParams.set("format", "json");
  const data = (await fetchJson(url)) as { Results?: unknown };
  if (!Array.isArray(data.Results)) throw new Error("vPIC returned an invalid catalog.");
  return data.Results.filter((row): row is VpicRow => Boolean(row && typeof row === "object"));
}

async function fetchFuelMenu(path: string): Promise<FuelMenuItem[]> {
  const url = new URL(`${FUEL_ECONOMY_BASE}/${path}`);
  const data = (await fetchJson(url)) as { menuItem?: unknown } | null;
  if (!data || !Array.isArray(data.menuItem)) return [];
  return data.menuItem.filter(
    (item): item is FuelMenuItem => Boolean(item && typeof item === "object")
  );
}

async function fetchNhtsaProducts(
  path: string,
  params: Record<string, string>
): Promise<NhtsaProductRow[]> {
  const url = new URL(`${NHTSA_PRODUCTS_BASE}/${path}`);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  const data = (await fetchJson(url)) as { results?: unknown };
  if (!Array.isArray(data.results)) throw new Error("NHTSA returned an invalid catalog.");
  return data.results.filter(
    (row): row is NhtsaProductRow => Boolean(row && typeof row === "object")
  );
}

function uniqueOptions(rows: VpicRow[], kind: "make" | "model") {
  const options = new Map<string, VehicleCatalogOption>();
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

function yearError(maxModelYear: number) {
  return response(
    { error: `Year must be a four-digit year through ${maxModelYear}, or "unknown".` },
    400
  );
}

async function yearScopedMakes(yearValue: string | null, maxModelYear: number) {
  if (isUnknownModelYear(yearValue)) {
    const rows = (
      await Promise.all(
        VEHICLE_TYPES.map((vehicleType) => fetchVpic(`GetMakesForVehicleType/${vehicleType}`))
      )
    ).flat();
    return popularFirst(rows.map((row) => row.MakeName ?? row.Make_Name ?? ""));
  }

  const year = parseModelYear(yearValue);
  if (!year || year > maxModelYear) return yearError(maxModelYear);
  if (year >= FUEL_ECONOMY_MIN_MODEL_YEAR) {
    const items = await fetchFuelMenu(`make?year=${year}`);
    return popularFirst(items.map((item) => item.text ?? item.value ?? ""));
  }

  const classicMakes = classicVehicleMakes(year);
  const [nhtsa] = await Promise.allSettled([
    fetchNhtsaProducts("makes", { modelYear: String(year), issueType: "r" }),
  ]);
  if (nhtsa.status === "rejected" && classicMakes.length === 0) throw nhtsa.reason;
  return popularFirst([
    ...(nhtsa.status === "fulfilled" ? nhtsa.value.map((row) => row.make ?? "") : []),
    ...classicMakes,
  ]);
}

async function yearScopedModels(
  yearValue: string | null,
  make: string | null,
  maxModelYear: number
) {
  if (!make?.trim()) return response({ error: "A make is required for year-scoped models." }, 400);
  if (isUnknownModelYear(yearValue)) {
    const rows = await fetchVpic(`GetModelsForMake/${encodeURIComponent(make.trim())}`);
    const requestedMake = make.trim().toLocaleLowerCase();
    return {
      results: sortedNames(
        rows
          .filter(
            (row) =>
              !row.Make_Name || row.Make_Name.trim().toLocaleLowerCase() === requestedMake
          )
          .map((row) => row.Model_Name ?? "")
      ),
    };
  }

  const year = parseModelYear(yearValue);
  if (!year || year > maxModelYear) return yearError(maxModelYear);
  if (year >= FUEL_ECONOMY_MIN_MODEL_YEAR) {
    const [fuel, vpic] = await Promise.allSettled([
      fetchFuelMenu(`model?year=${year}&make=${encodeURIComponent(make.trim())}`),
      year >= VPIC_YEAR_FILTER_MIN
        ? fetchVpic(
            `GetModelsForMakeYear/make/${encodeURIComponent(make.trim())}/modelyear/${year}`
          )
        : Promise.resolve([] as VpicRow[]),
    ]);
    if (fuel.status === "rejected" && (year < VPIC_YEAR_FILTER_MIN || vpic.status === "rejected")) {
      throw fuel.reason;
    }
    const requestedMake = make.trim().toLocaleLowerCase();
    return {
      results: sortedNames([
        ...(fuel.status === "fulfilled"
          ? fuel.value.map((item) => item.text ?? item.value ?? "")
          : []),
        ...(vpic.status === "fulfilled"
          ? vpic.value
              .filter(
                (row) =>
                  !row.Make_Name || row.Make_Name.trim().toLocaleLowerCase() === requestedMake
              )
              .map((row) => row.Model_Name ?? "")
          : []),
      ]),
    };
  }

  const classicModels = classicVehicleModels(year, make);
  const [nhtsa] = await Promise.allSettled([
    fetchNhtsaProducts("models", {
      modelYear: String(year),
      make: make.trim(),
      issueType: "r",
    }),
  ]);
  if (nhtsa.status === "rejected" && classicModels.length === 0) throw nhtsa.reason;
  const providerModels = nhtsa.status === "fulfilled" ? nhtsa.value.map((row) => row.model ?? "") : [];
  const providerHasSpecificModel = providerModels.some(
    (model) => model.trim().toLocaleLowerCase() !== make.trim().toLocaleLowerCase()
  );
  return {
    results: sortedNames([
      ...classicModels,
      ...providerModels.filter(
        (model) =>
          !providerHasSpecificModel ||
          model.trim().toLocaleLowerCase() !== make.trim().toLocaleLowerCase()
      ),
    ]),
  };
}

export async function GET(request: NextRequest) {
  const kind = request.nextUrl.searchParams.get("kind");
  const yearValue = request.nextUrl.searchParams.get("year");
  const maxModelYear = new Date().getFullYear() + 1;
  try {
    if (kind === "years") {
      const [fuelYears, classicYears] = await Promise.allSettled([
        fetchFuelMenu("year"),
        fetchNhtsaProducts("modelYears", { issueType: "r" }),
      ]);
      const years = [
        ...(fuelYears.status === "fulfilled"
          ? fuelYears.value.map((item) => Number(item.value ?? item.text))
          : []),
        ...(classicYears.status === "fulfilled"
          ? classicYears.value.map((item) => Number(item.modelYear))
          : []),
        ...classicVehicleYears(),
      ].filter(
        (year): year is number =>
          Number.isSafeInteger(year) && year >= 1900 && year <= maxModelYear
      );
      if (fuelYears.status === "rejected" && classicYears.status === "rejected") {
        throw fuelYears.reason;
      }
      return response({ results: [...new Set(years)].sort((a, b) => b - a) });
    }

    if (kind === "makes") {
      if (yearValue !== null) {
        const result = await yearScopedMakes(yearValue, maxModelYear);
        if (result instanceof NextResponse) return result;
        return response(result);
      }
      const rows = (
        await Promise.all(
          VEHICLE_TYPES.map((vehicleType) => fetchVpic(`GetMakesForVehicleType/${vehicleType}`))
        )
      ).flat();
      return response({
        source: "NHTSA vPIC",
        coverage: "Car, truck, and multipurpose passenger vehicle makes reported to NHTSA vPIC",
        results: uniqueOptions(rows, "make"),
      });
    }

    if (kind === "models") {
      const make = request.nextUrl.searchParams.get("make");
      if (make !== null && !request.nextUrl.searchParams.has("makeId")) {
        const result = await yearScopedModels(yearValue, make, maxModelYear);
        if (result instanceof NextResponse) return result;
        return response(result);
      }

      const makeId = asPositiveInt(request.nextUrl.searchParams.get("makeId"));
      if (!makeId) return response({ error: "A valid makeId is required." }, 400);
      const year = yearValue ? asPositiveInt(yearValue) : null;
      if (yearValue && !year && !isUnknownModelYear(yearValue)) return yearError(maxModelYear);
      if (year && year > maxModelYear) return yearError(maxModelYear);
      const path =
        year && year >= VPIC_YEAR_FILTER_MIN && year <= maxModelYear
          ? `GetModelsForMakeIdYear/makeId/${makeId}/modelyear/${year}`
          : `GetModelsForMakeId/${makeId}`;
      const rows = await fetchVpic(path);
      return response({
        source: "NHTSA vPIC",
        coverage:
          year && year >= VPIC_YEAR_FILTER_MIN && year <= maxModelYear
            ? `Models reported for this make in model year ${year}`
            : "Models reported for this make; year-specific vPIC matching starts at 1996",
        results: uniqueOptions(rows, "model"),
      });
    }

    return response({ error: "Use kind=years, kind=makes, or kind=models." }, 400);
  } catch (error) {
    const message =
      error instanceof Error && error.name === "AbortError"
        ? "The vehicle catalog took too long to respond."
        : "The vehicle catalog is temporarily unavailable.";
    return response({ error: message }, 503);
  }
}
