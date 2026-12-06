/** Shared make ordering and year validation for the vehicle catalog. */
export const VPIC_YEAR_FILTER_MIN = 1996;
export const FUEL_ECONOMY_MIN_MODEL_YEAR = 1984;
export const UNKNOWN_MODEL_YEAR = "unknown";

export type VehicleCatalogOption = {
  id: number;
  name: string;
};

/** Keep common makes easy to find without hiding the complete alphabetic list. */
export const POPULAR_MAKES = [
  "Toyota",
  "Ford",
  "Honda",
  "Chevrolet",
  "Jeep",
  "Nissan",
  "Hyundai",
  "Subaru",
  "Kia",
  "GMC",
  "Ram",
  "Mazda",
  "Volkswagen",
  "Dodge",
  "BMW",
  "Mercedes-Benz",
  "Audi",
  "Lexus",
  "Porsche",
  "Tesla",
  "Acura",
  "Cadillac",
  "Buick",
  "MINI",
] as const;

const makeAliases = new Map<string, string>(
  POPULAR_MAKES.map((make) => [make.toLowerCase(), make]),
);
makeAliases.set("mercedes", "Mercedes-Benz");
makeAliases.set("mercedes benz", "Mercedes-Benz");
makeAliases.set("byd", "BYD");
makeAliases.set("mg", "MG");
makeAliases.set("tvr", "TVR");

export function displayMakeName(value: string): string {
  const normalized = value.trim().replace(/\s+/g, " ");
  if (!normalized) return "";
  const alias = makeAliases.get(normalized.toLowerCase());
  if (alias) return alias;
  if (normalized !== normalized.toUpperCase()) return normalized;
  return normalized
    .toLocaleLowerCase()
    .replace(/(^|[\s-])\p{L}/gu, (letter) => letter.toLocaleUpperCase());
}

export function vehicleMakeKey(value: string): string {
  return displayMakeName(value).toLowerCase().replace(/[\s-]+/g, "");
}

export function popularFirst(values: string[]): { results: string[]; popular: string[] } {
  const unique = new Map<string, string>();
  for (const value of values) {
    const normalized = value.trim().replace(/\s+/g, " ");
    if (!normalized) continue;
    const display = displayMakeName(normalized);
    const key = vehicleMakeKey(display);
    if (!unique.has(key)) unique.set(key, display);
  }
  const all = [...unique.values()];
  const popular = POPULAR_MAKES
    .filter((make) => unique.has(vehicleMakeKey(make)))
    .sort((a, b) => a.localeCompare(b, "en"));
  const featured = new Set(popular.map(vehicleMakeKey));
  const rest = all
    .filter((make) => !featured.has(vehicleMakeKey(make)))
    .sort((a, b) => a.localeCompare(b, "en"));
  return { results: [...popular, ...rest], popular };
}

export function sortedNames(values: string[]): string[] {
  const unique = new Map<string, string>();
  for (const value of values) {
    const normalized = value.trim().replace(/\s+/g, " ");
    if (normalized && !unique.has(normalized.toLocaleLowerCase())) {
      unique.set(normalized.toLocaleLowerCase(), normalized);
    }
  }
  return [...unique.values()].sort((a, b) => a.localeCompare(b));
}

export function parseModelYear(value: string | null): number | null {
  if (!value || !/^\d{4}$/.test(value)) return null;
  const year = Number(value);
  return Number.isSafeInteger(year) && year > 0 ? year : null;
}

export function isUnknownModelYear(value: string | null): boolean {
  return value?.trim().toLocaleLowerCase() === UNKNOWN_MODEL_YEAR;
}
