import { NextRequest, NextResponse } from "next/server";
import { classicVehicleModels } from "@/lib/classic-vehicle-catalog";
import ukVehicleCatalog from "@/lib/data/uk-vehicle-models.json";
import { manufacturerVehicleMakes, manufacturerVehicleModels } from "@/lib/manufacturer-vehicle-catalog";
import {
  FUEL_ECONOMY_MIN_MODEL_YEAR,
  VPIC_YEAR_FILTER_MIN,
  isUnknownModelYear,
  parseModelYear,
  popularFirst,
  sortedNames,
  vehicleMakeKey,
  type VehicleCatalogOption,
} from "@/lib/vehicle-catalog";

export const runtime = "nodejs";

const VPIC_BASE = "https://vpic.nhtsa.dot.gov/api/vehicles";
const FUEL_ECONOMY_BASE = "https://www.fueleconomy.gov/ws/rest/vehicle/menu";
const NHTSA_PRODUCTS_BASE = "https://api.nhtsa.gov/products/vehicle";
const MIN_MODEL_YEAR = 1886;
const AUTOMOTIVE_TYPES = [
  { id: 2, name: "car" },
  { id: 3, name: "truck" },
  { id: 7, name: "multipurpose passenger vehicle (mpv)" },
] as const;

type VpicMake = { MakeId?: number; Make_ID?: number; MakeName?: string; Make_Name?: string };
type VpicModel = { Make_Name: string; Model_ID: number; Model_Name: string; VehicleTypeId?: number };
type FuelMenuItem = { text?: string; value?: string };
type RecallModel = { model?: string };

function response(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: {
      "Cache-Control": status >= 400 ? "no-store" : "public, max-age=3600, stale-while-revalidate=86400",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

function yearError(maxModelYear: number) {
  return response({ error: `Choose a model year from ${MIN_MODEL_YEAR} through ${maxModelYear}.` }, 400);
}

function optionKey(value: string) {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

const ukMakes = Object.keys(ukVehicleCatalog.models);
const ukModelsByMake = new Map<string, string[]>();
for (const [make, models] of Object.entries(ukVehicleCatalog.models)) {
  const key = vehicleMakeKey(make);
  const formatted = models.map((model) => model.replace(/\b[A-Z]{4,}\b/g, (word) =>
    word[0] + word.slice(1).toLowerCase(),
  ));
  const previousModels = ukModelsByMake.get(key) ?? [];
  ukModelsByMake.set(key, [...previousModels, ...formatted]);
}

async function getRows<T>(url: string, key: string, allowEmptyBody = false): Promise<T[]> {
  const result = await fetch(url, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(12_000),
    next: { revalidate: 86_400 },
  });
  if (!result.ok) throw new Error("The vehicle catalog is unavailable.");
  const body = (await result.json()) as Record<string, unknown> | null;
  if (allowEmptyBody && body?.[key] == null) return [];
  const rows = body?.[key];
  if (!Array.isArray(rows)) throw new Error("The vehicle catalog returned an invalid list.");
  return rows.filter((row): row is T => Boolean(row && typeof row === "object"));
}

function getVpicRows<T>(path: string) {
  return getRows<T>(`${VPIC_BASE}/${path}?format=json`, "Results");
}

async function combineAvailable<T>(sources: Promise<T[]>[]): Promise<T[]> {
  const settled = await Promise.allSettled(sources);
  const available = settled.filter((source) => source.status === "fulfilled");
  if (!available.length) {
    const rejected = settled.find((source) => source.status === "rejected");
    throw rejected?.reason ?? new Error("The vehicle catalog is unavailable.");
  }
  return available.flatMap((source) => source.value);
}

function uniqueOptions(values: VehicleCatalogOption[]) {
  const options = new Map<string, VehicleCatalogOption>();
  for (const value of values) {
    if (!Number.isSafeInteger(value.id) || !value.name) continue;
    const key = optionKey(value.name);
    if (!options.has(key)) options.set(key, value);
  }
  return [...options.values()].sort((a, b) => a.name.localeCompare(b.name));
}

async function getMakes() {
  const rows = await combineAvailable(
    AUTOMOTIVE_TYPES.map(({ name }) => getVpicRows<VpicMake>(`GetMakesForVehicleType/${encodeURIComponent(name)}`)),
  );
  return uniqueOptions(rows.map((row) => ({
    id: row.MakeId ?? row.Make_ID ?? 0,
    name: (row.MakeName ?? row.Make_Name ?? "").trim(),
  })));
}

function getAutomotiveModels(make: { name: string } | { id: number }, year?: number) {
  const makePath = "id" in make
    ? `GetModelsForMakeIdYear/makeId/${make.id}`
    : `GetModelsForMakeYear/make/${encodeURIComponent(make.name)}`;
  const yearPath = year === undefined ? "" : `/modelyear/${year}`;
  const makeKey = "name" in make ? vehicleMakeKey(make.name) : undefined;

  // Both vPIC year endpoints accept a vehicle type without a model year.
  // Keeping the type filter on all-years lookups excludes motorcycles from
  // mixed brands such as Honda and BMW.
  return combineAvailable(
    AUTOMOTIVE_TYPES.map(({ id, name }) =>
      getVpicRows<VpicModel>(`${makePath}${yearPath}/vehicletype/${encodeURIComponent(name)}`)
        .then((rows) => rows.filter((row) =>
          (row.VehicleTypeId === undefined || row.VehicleTypeId === id) &&
          (makeKey === undefined || vehicleMakeKey(row.Make_Name || "") === makeKey),
        )),
    ),
  );
}

async function getFuelEconomyModels(year: number, make: string) {
  const query = new URLSearchParams({ year: String(year), make });
  const rows = await getRows<FuelMenuItem>(`${FUEL_ECONOMY_BASE}/model?${query}`, "menuItem", true);
  return rows.map((row) => row.text ?? row.value ?? "");
}

async function getRecallModels(year: number, make: string) {
  const query = new URLSearchParams({ modelYear: String(year), make, issueType: "r" });
  const rows = await getRows<RecallModel>(`${NHTSA_PRODUCTS_BASE}/models?${query}`, "results");
  return rows.map((row) => row.model ?? "");
}

function modelNames(rows: VpicModel[]) {
  return rows.map((row) => row.Model_Name ?? "");
}

async function catalogModels(make: string, year: number | undefined) {
  const verifiedModels = manufacturerVehicleModels(make);
  const ukModels = ukModelsByMake.get(vehicleMakeKey(make)) ?? [];
  const allModels = getAutomotiveModels({ name: make }).then(modelNames);
  if (year === undefined) {
    const fromVpic = verifiedModels.length || ukModels.length ? await allModels.catch(() => []) : await allModels;
    return { results: sortedNames([...verifiedModels, ...fromVpic, ...ukModels]) };
  }

  const knownModels = year >= FUEL_ECONOMY_MIN_MODEL_YEAR
    ? getFuelEconomyModels(year, make)
    : getRecallModels(year, make);
  const modelsByYear = year >= VPIC_YEAR_FILTER_MIN
    ? getAutomotiveModels({ name: make }, year).then(modelNames)
    : Promise.resolve<string[]>([]);
  const [broad, dated, typed] = await Promise.allSettled([allModels, knownModels, modelsByYear]);
  const fromVpic = broad.status === "fulfilled" ? broad.value : [];
  const catalogKeys = new Set(fromVpic.map(optionKey));

  // Older recall data has no vehicle type. Use it only to establish the
  // year of a model already confirmed to be automotive by vPIC.
  const providerMatches = dated.status === "fulfilled"
    ? dated.value.filter((name) => year >= FUEL_ECONOMY_MIN_MODEL_YEAR || catalogKeys.has(optionKey(name)))
    : [];
  const verifiedClassics = classicVehicleModels(year, make);
  const yearMatches = sortedNames([
    ...manufacturerVehicleModels(make, year),
    ...verifiedClassics,
    ...(typed.status === "fulfilled" ? typed.value : []),
    ...providerMatches,
  ]);
  const all = sortedNames([...verifiedModels, ...fromVpic, ...ukModels]);
  if (broad.status === "rejected" && !yearMatches.length && !all.length) throw broad.reason;

  const confirmedKeys = new Set(yearMatches.map(optionKey));
  return {
    results: [...yearMatches, ...all.filter((name) => !confirmedKeys.has(optionKey(name)))],
    yearMatches,
  };
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const kind = params.get("kind");
  const rawYear = params.get("year");
  const max = new Date().getFullYear() + 1;
  const year = parseModelYear(rawYear) ?? undefined;
  if (rawYear !== null && !isUnknownModelYear(rawYear) &&
    (year === undefined || year < MIN_MODEL_YEAR || year > max)) {
    return yearError(max);
  }

  try {
    if (kind === "years") {
      return response({ results: Array.from({ length: max - MIN_MODEL_YEAR + 1 }, (_, index) => max - index) });
    }

    if (kind === "makes") {
      if (rawYear === null) return response({ source: "NHTSA vPIC", results: await getMakes() });

      const vpicMakes = await getMakes().catch(() => []);
      return response(popularFirst([
        ...manufacturerVehicleMakes(),
        ...vpicMakes.map(({ name }) => name),
        ...ukMakes,
      ]));
    }

    if (kind === "models") {
      const make = params.get("make")?.trim();
      const rawId = params.get("makeId");
      if (rawId === null && make) {
        if (make.length > 80 || /[*×]/.test(make) || rawYear === null) {
          return response({ error: "Choose a vehicle make and model year." }, 400);
        }
        return response(await catalogModels(make, year));
      }

      const makeId = rawId && /^\d+$/.test(rawId) ? Number(rawId) : 0;
      if (!Number.isSafeInteger(makeId) || makeId <= 0) {
        return response({ error: "A valid makeId is required." }, 400);
      }
      const lookupYear = year !== undefined && year >= VPIC_YEAR_FILTER_MIN ? year : undefined;
      const rows = await getAutomotiveModels({ id: makeId }, lookupYear);
      const results = uniqueOptions(rows.map((row) => ({
        id: row.Model_ID,
        name: (row.Model_Name ?? "").trim(),
      })));
      return response({ source: "NHTSA vPIC", results });
    }

    return response({ error: "Use kind=years, kind=makes, or kind=models." }, 400);
  } catch (error) {
    const message = error instanceof Error && error.name === "TimeoutError"
      ? "The vehicle catalog took too long to respond."
      : "The vehicle catalog is temporarily unavailable.";
    return response({ error: message }, 503);
  }
}
