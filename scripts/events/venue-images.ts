import { DomUtils, parseDocument } from "htmlparser2";
import { readFeed, type Harvest, type Reader } from "./feeds";

const strawberry = "https://edens.com/property/strawberry-village/";
const series = (title: string) => /motor social/i.test(title) && /strawberry village/i.test(title);

export async function addVenueImages(harvest: Harvest, read: Reader = readFeed) {
  const listings = harvest.events.filter(e => !e.image && e.city === "Mill Valley" && e.state === "CA" && series(e.title));
  if (!listings.length) return harvest;
  try {
    const doc = parseDocument(await read(new URL(strawberry)));
    const cards = DomUtils.findAll(el => Boolean(el.attribs.class?.split(/\s+/).includes("highlight-item")), doc.children);
    for (const card of cards) {
      const title = DomUtils.findOne(el => el.attribs.class === "title", card.children);
      if (!title || !series(DomUtils.textContent(title))) continue;
      const photo = DomUtils.findOne(el => Boolean(el.attribs.style?.includes("background-image")), card.children);
      const raw = /background-image:\s*url\(\s*['"]?(https:\/\/edens\.com\/wp-content\/uploads\/[^)'"\s]+)['"]?\s*\)/i.exec(photo?.attribs.style || "")?.[1];
      if (raw) for (const listing of listings) {
        listing.image = raw;
        listing.imageSource = { name: "Strawberry Village", url: strawberry };
      }
      break;
    }
  } catch { console.warn("Strawberry Village event art is unavailable."); }
  return harvest;
}
