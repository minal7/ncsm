/**
 * NHTSA vPIC catalog constraints used by the Spotted picker.
 *
 * vPIC's make/year model endpoints support model years greater than 1995.
 * The picker still offers useful classic years, but selecting one of those
 * years intentionally uses the make's unfiltered model catalog.
 */
export const VPIC_MIN_MODEL_YEAR = 1886;
export const VPIC_YEAR_FILTER_MIN = 1996;

export type VehicleCatalogOption = {
  id: number;
  name: string;
};

export function modelYearOptions(currentYear = new Date().getFullYear()): number[] {
  const end = Math.max(currentYear + 1, VPIC_MIN_MODEL_YEAR);
  return Array.from(
    { length: end - VPIC_MIN_MODEL_YEAR + 1 },
    (_, index) => end - index
  );
}
