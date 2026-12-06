/**
 * Shared catalog rules for the Garage and Spotted vehicle pickers.
 *
 * FuelEconomy.gov has confirmed vehicle menus from 1984 onward. NHTSA's
 * product menu has a useful, separate classic range (currently 1949–1968).
 * Years outside those sources must remain explicitly unconfirmed rather than
 * being presented as year-specific vPIC data.
 */
export const VPIC_YEAR_FILTER_MIN = 1996;
export const FUEL_ECONOMY_MIN_MODEL_YEAR = 1984;
export const UNKNOWN_MODEL_YEAR = "unknown";

export type VehicleCatalogOption = {
  id: number;
  name: string;
};

/** Keep common makes easy to find without hiding the complete alphabetic list. */
export const POPULAR_MAKES = [
  "Acura",
  "Audi",
  "BMW",
  "Chevrolet",
  "Buick",
  "Cadillac",
  "Dodge",
  "Ford",
  "GMC",
  "Honda",
  "Hyundai",
  "Jeep",
  "Kia",
  "Lexus",
  "Mazda",
  "Mercedes-Benz",
  "MINI",
  "Nissan",
  "Porsche",
  "Ram",
  "Subaru",
  "Tesla",
  "Toyota",
  "Volkswagen",
] as const;

const makeAliases = new Map<string, string>(
  POPULAR_MAKES.map((make) => [make.toLowerCase(), make]),
);
makeAliases.set("mercedes", "Mercedes-Benz");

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

export function popularFirst(values: string[]): { results: string[]; popular: string[] } {
  const unique = new Map<string, string>();
  for (const value of values) {
    const normalized = value.trim().replace(/\s+/g, " ");
    if (!normalized) continue;
    const display = displayMakeName(normalized);
    const key = display.toLocaleLowerCase();
    if (!unique.has(key)) unique.set(key, display);
  }
  const all = [...unique.values()];
  const popular = POPULAR_MAKES.filter((make) => unique.has(make.toLocaleLowerCase()));
  const featured = new Set(popular.map((make) => make.toLocaleLowerCase()));
  const rest = all
    .filter((make) => !featured.has(make.toLocaleLowerCase()))
    .sort((a, b) => a.localeCompare(b));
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
