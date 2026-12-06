/**
 * Manufacturer-published model names that are useful supplements to vPIC.
 *
 * These entries intentionally do not infer production ranges. A model without
 * `years` is available for an all-years lookup, but is not claimed as a match
 * for any particular year.
 *
 * Sources:
 * - Pagani history and model index: https://www.pagani.com/history/
 *   https://www.pagani.com/huayra/mobile/
 * - Pagani press/model references: https://www.pagani.com/press/
 *   https://www.pagani.com/press/mauto-2023/
 *   https://www.pagani.com/app/uploads/2023/06/Pagani-25th-Anniversary_Event_Insight_ENG.pdf
 * - Nissan Heritage Collection (Skyline/Pulsar):
 *   https://www.nissan-global.com/EN/HERITAGE_COLLECTION/skyline.html
 *   https://www.nissan-global.com/EN/HERITAGE_COLLECTION/Pulsar_GTI-R.html
 * - Nissan corporate history (Stagea):
 *   https://www.nissan-global.com/EN/COMPANY/PROFILE/HERITAGE/1990/
 * - Toyota official model releases/gallery:
 *   https://global.toyota/en/detail/7594783
 *   https://global.toyota/en/mobility/toyota-brand/gallery/century.html
 * - Mazda 100th anniversary archive (Autozam AZ-1):
 *   https://www2.mazda.com/en/100th/cars/detail_030_az1.html
 */

type ManufacturerModel = {
  name: string;
  /** Exact model years explicitly shown by the cited manufacturer source. */
  years?: readonly number[];
};

const catalog: Readonly<Record<string, readonly ManufacturerModel[]>> = {
  Autozam: [
    { name: "AZ-1", years: [1992] },
  ],
  Mazda: [
    { name: "Autozam AZ-1", years: [1992] },
  ],
  Nissan: [
    { name: "Skyline" },
    { name: "Skyline GT-R" },
    { name: "Skyline 2000GT-R" },
    { name: "Stagea" },
    { name: "Pulsar" },
    { name: "Pulsar GTI-R", years: [1990, 1991, 1992] },
  ],
  Pagani: [
    // Pagani states that the Zonda C12 debuted at Geneva on March 9, 1999.
    { name: "Zonda", years: [1999, 2002, 2003, 2005, 2006, 2009, 2010] },
    { name: "Zonda C12", years: [1999] },
    { name: "Zonda S", years: [2002] },
    // Pagani history says the first Zonda Roadster was completed for Geneva 2003.
    { name: "Zonda Roadster", years: [2003] },
    { name: "Zonda F", years: [2005] },
    { name: "Zonda F Roadster", years: [2006] },
    { name: "Zonda Cinque", years: [2009] },
    { name: "Zonda Cinque Roadster" },
    { name: "Zonda Tricolore", years: [2010] },
    { name: "Zonda R" },
    { name: "Zonda Revolución" },
    { name: "Zonda HP Barchetta" },
    { name: "Zonda C12S 7.0L" },
    { name: "Zonda Roadster S", years: [2003] },
    { name: "Zonda Cervino" },
    { name: "Huayra" },
    // Pagani history identifies the Huayra BC dedication in 2016.
    { name: "Huayra BC", years: [2016] },
    { name: "Huayra Roadster", years: [2017] },
    { name: "Huayra Roadster BC" },
    { name: "Huayra R", years: [2021] },
    { name: "Huayra R Evo Roadster" },
    { name: "Huayra Tricolore" },
    { name: "Huayra Codalunga" },
    { name: "Huayra Codalunga Speedster" },
    { name: "Huayra 70" },
    { name: "Huayra 70 Anima" },
    { name: "Huayra 70 Derecho" },
    { name: "Utopia" },
    { name: "Utopia Roadster" },
    { name: "Imola" },
    { name: "Imola Roadster" },
  ],
  Toyota: [
    { name: "Century", years: [1967, 1997, 2018, 2023] },
    { name: "Chaser", years: [1977] },
    { name: "Crown", years: [1955] },
  ],
};

function canonicalMake(make: string): string | undefined {
  const key = make.trim().toLocaleLowerCase();
  return Object.keys(catalog).find((candidate) => candidate.toLocaleLowerCase() === key);
}

/** Returns supplemental makes in stable, curated order. */
export function manufacturerVehicleMakes(): string[] {
  return Object.keys(catalog);
}

/**
 * Returns all manufacturer model names, or only names with an exact verified
 * year when `year` is supplied.
 */
export function manufacturerVehicleModels(make: string, year?: number): string[] {
  const canonical = canonicalMake(make);
  if (!canonical) return [];

  const models = catalog[canonical];
  if (year === undefined) return models.map(({ name }) => name);
  if (!Number.isSafeInteger(year)) return [];
  return models
    .filter((model) => model.years?.includes(year))
    .map(({ name }) => name);
}
