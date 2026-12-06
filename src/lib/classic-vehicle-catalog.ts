type ModelYears = readonly [model: string, firstYear: number, lastYear: number];

// Verified older model years that may be missing from current federal catalogs.
const classicModels: Record<string, readonly ModelYears[]> = {
  Ford: [
    // https://corporate.ford.com/articles/history/the-model-t/
    ["Model T", 1908, 1927],
    // https://media.ford.com/content/dam/fordmedia/North%20America/US/2013/12/05/Mustang_Milestones.pdf
    ["Mustang", 1965, 1973],
    ["Mustang II", 1974, 1978],
    ["Mustang", 1979, 1983],
    // https://www.fromtheroad.ford.com/content/dam/fordmediasite/eur/en/library/2025/2025-bronco-off-road-experience/factsheets-en/2025_BRONCO_release_EU.pdf
    ["Bronco", 1966, 1983],
  ],
  Chevrolet: [
    // https://members.corvettemuseum.org/museum-collection
    ["Corvette", 1953, 1982],
    // https://media.chevrolet.com/Pages/galleries/us/en/history/chevrolet_historical.html
    ["Bel Air", 1955, 1955],
    ["Impala", 1964, 1964],
    // https://media.chevrolet.com/content/Pages/news/jp/ja/2023/Oct/1005_Camaro.html
    ["Camaro", 1967, 1983],
  ],
  Porsche: [
    // https://files.porsche.com/filestore/download/usa/none/porscheclassic-garage-reference-imagebrochure/default/96202465-e78b-11e6-8503-0019999cd470/Image-brochure-Porsche-Classic.pdf
    ["356", 1950, 1965],
    ["911", 1965, 1983],
    ["914", 1970, 1976],
    ["924", 1976, 1983],
    ["928", 1978, 1983],
    ["944", 1982, 1983],
  ],
  Toyota: [
    // https://pressroom.toyota.com/album/toyota-corolla-50th-anniversary-1966-2016/
    ["Corolla", 1969, 1983],
    // https://pressroom.toyota.com/historic-vehicles/celica/
    ["Celica", 1971, 1983],
    // https://pressroom.toyota.com/toyota-supra-icon-half-century-in-making/
    ["Celica Supra", 1979, 1983],
  ],
};

function modelsForYear(models: readonly ModelYears[], year: number): string[] {
  return models.filter(([, firstYear, lastYear]) => year >= firstYear && year <= lastYear)
    .map(([model]) => model);
}

export function classicVehicleYears(): number[] {
  const years = new Set<number>();
  for (const models of Object.values(classicModels)) {
    for (const [, firstYear, lastYear] of models) {
      for (let year = firstYear; year <= lastYear; year++) years.add(year);
    }
  }
  return [...years].sort((a, b) => b - a);
}

export function classicVehicleMakes(year: number): string[] {
  return Object.entries(classicModels)
    .filter(([, models]) => modelsForYear(models, year).length > 0)
    .map(([make]) => make);
}

export function classicVehicleModels(year: number, make: string): string[] {
  const makeKey = Object.keys(classicModels).find((key) => key.toLowerCase() === make.trim().toLowerCase());
  return makeKey ? modelsForYear(classicModels[makeKey], year) : [];
}
