export const eventRegions = ["bay-area", "california", "west-coast", "us"] as const;
export type EventRegion = typeof eventRegions[number];

export function eventRegion(value?: string): EventRegion {
  if (!value) return "bay-area";
  if (eventRegions.includes(value as EventRegion)) return value as EventRegion;
  throw new Error("Choose bay-area, california, west-coast or us.");
}

// MTC's nine-county region. Include common unincorporated communities used on meet flyers.
const localities = [
  "Alameda|Albany|Berkeley|Dublin|Emeryville|Fremont|Hayward|Livermore|Newark|Oakland|Piedmont|Pleasanton|San Leandro|Union City|Castro Valley|San Lorenzo|Ashland|Cherryland|Sunol",
  "Antioch|Brentwood|Clayton|Concord|Danville|El Cerrito|Hercules|Lafayette|Martinez|Moraga|Oakley|Orinda|Pinole|Pittsburg|Pleasant Hill|Richmond|San Pablo|San Ramon|Walnut Creek|Alamo|Bay Point|Blackhawk|Crockett|El Sobrante|Kensington|Pacheco|Rodeo",
  "Belvedere|Corte Madera|Fairfax|Larkspur|Mill Valley|Novato|Ross|San Anselmo|San Rafael|Sausalito|Tiburon|Bolinas|Kentfield|Marin City|Point Reyes Station|Stinson Beach|Greenbrae",
  "American Canyon|Calistoga|Napa|St. Helena|Yountville|Angwin|Rutherford|Oakville",
  "San Francisco|SF|Treasure Island",
  "Atherton|Belmont|Brisbane|Burlingame|Colma|Daly City|East Palo Alto|Foster City|Half Moon Bay|Hillsborough|Menlo Park|Millbrae|Pacifica|Portola Valley|Redwood City|San Bruno|San Carlos|San Mateo|South San Francisco|Woodside|El Granada|Moss Beach|Pescadero|Princeton-by-the-Sea",
  "Campbell|Cupertino|Gilroy|Los Altos|Los Altos Hills|Los Gatos|Milpitas|Monte Sereno|Morgan Hill|Mountain View|Palo Alto|San Jose|Santa Clara|Saratoga|Sunnyvale|Alum Rock|San Martin|Stanford",
  "Benicia|Dixon|Fairfield|Rio Vista|Suisun City|Vacaville|Vallejo|Travis Air Force Base",
  "Cloverdale|Cotati|Healdsburg|Petaluma|Rohnert Park|Santa Rosa|Sebastopol|Sonoma|Windsor|Bodega|Bodega Bay|Boyes Hot Springs|Geyserville|Glen Ellen|Guerneville|Kenwood|Penngrove|Sonoma Raceway",
];
export const bayCounties = ["Alameda", "Contra Costa", "Marin", "Napa", "San Francisco", "San Mateo", "Santa Clara", "Solano", "Sonoma"];
function placeName(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
}
const bayPlaces = new Set(localities.join("|").split("|").map(placeName));

export function inRegion(region: EventRegion, city: string, state: string, county?: string) {
  if (region === "us") return true;
  if (region === "west-coast") return ["CA", "OR", "WA"].includes(state);
  if (state !== "CA") return false;
  if (region === "california") return true;
  return bayPlaces.has(placeName(city)) || (county && bayCounties.includes(county)) || false;
}
