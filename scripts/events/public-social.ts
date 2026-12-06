import { DomUtils, parseDocument } from "htmlparser2";
import { canonicalTipUrl } from "../../src/lib/server/events/tips";
import { inRegion, type EventRegion } from "../../src/lib/event-region";
import { readFeed, type Harvest, type Reader } from "./feeds";
import type { Reference } from "../../src/lib/server/events/organizer-profiles";

export type FlyerPost = {
  url: string; notes: string; sourceName: string; submittedBy: string; imageUrls: string[];
  postedAt?: Date; imageHost?: string; creditUrl?: string; organizerReferences?: Reference[];
};

const day = 86_400_000;
const daveFeed = "https://gram.social/users/dave.carmeets.atom";
export const atomSource = "dave-carmeets-flyers";

export function socialPermalink(raw: unknown): string | undefined {
  if (typeof raw !== "string" || !URL.canParse(raw)) return;
  const url = new URL(raw);
  if (url.protocol !== "https:" || url.username || url.password || url.port) return;
  if (/^(www\.)?instagram\.com$/.test(url.hostname)) {
    const post = /^\/(?:[\w.]+\/)?(p|reel)\/([\w-]+)\/?$/.exec(url.pathname);
    if (post) return "https://www.instagram.com/" + post[1] + "/" + post[2];
  }
  if (!/^(?:www\.|m\.)?facebook\.com$/.test(url.hostname)) return;
  const event = /^\/events\/(?:[^/]+\/){0,2}(\d+)\/?$/.exec(url.pathname);
  if (event) {
    const occurrence = url.searchParams.get("event_time_id");
    return "https://www.facebook.com/events/" + event[1] + (occurrence && /^\d+$/.test(occurrence) ? "?event_time_id=" + occurrence : "");
  }
  if (/^\/[\w.\-]+\/(?:posts|videos)\/[\w-]+\/?$|^\/reel\/\d+\/?$/.test(url.pathname)) {
    return canonicalTipUrl("https://www.facebook.com" + url.pathname);
  }
  const postId = url.searchParams.get("story_fbid"), pageId = url.searchParams.get("id");
  if (/^\/(?:permalink|story)\.php$/.test(url.pathname) && postId && /^[\w-]+$/.test(postId) && pageId && /^\d+$/.test(pageId)) {
    return canonicalTipUrl("https://www.facebook.com/" + pageId + "/posts/" + postId);
  }
}

export async function readDaveFlyers(now: Date, read: Reader = readFeed): Promise<FlyerPost[]> {
  const doc = parseDocument(await read(new URL(daveFeed)), { xmlMode: true });
  const feed = DomUtils.getElementsByTagName("feed", doc.children)[0];
  if (!feed || feed.attribs.xmlns !== "http://www.w3.org/2005/Atom") throw new Error("Invalid Bay Area Car Meets Atom feed");
  const posts: FlyerPost[] = [];
  for (const entry of DomUtils.getElementsByTagName("entry", feed.children)) {
    const elements = (name: string) => DomUtils.getElementsByTagName(name, entry.children);
    const url = elements("link").find(link => link.attribs.rel === "alternate")?.attribs.href || "";
    if (!/^https:\/\/gram\.social\/p\/dave\.carmeets\/\d+\/?$/.test(url)) continue;
    const stamp = elements("published")[0] || elements("updated")[0];
    const postedAt = new Date(stamp ? DomUtils.textContent(stamp) : "");
    if (!Number.isFinite(postedAt.getTime()) || postedAt.getTime() < now.getTime() - 30 * day || postedAt > now) continue;
    const notes = DomUtils.textContent(elements("title")[0] || []).trim().slice(0, 4000);
    const imageUrls = elements("media:content").filter(node => node.attribs.medium === "image")
      .map(node => node.attribs.url).filter(url => /^https:\/\/gram\.social\/storage\/m\//.test(url)).slice(0, 4);
    if (notes || imageUrls.length) posts.push({ url: canonicalTipUrl(url), notes, imageUrls, imageHost: "gram.social",
      postedAt, sourceName: "Bay Area Car Meets (@dave.carmeets on Pixelfed)", submittedBy: "feed:" + atomSource });
  }
  return posts;
}

// These club sites publish their own Instagram galleries. Read the image and caption supplied by the club.
export const instagramGalleries = [
  { id: "instagram-speedsf", name: "SpeedSF", url: "https://www.speedsf.com/", imageHost: "images.squarespace-cdn.com" },
  { id: "instagram-silicon-valley-motor-club", name: "Silicon Valley Motor Club", url: "https://www.siliconvalleymotorclub.com/", imageHost: "images.squarespace-cdn.com" },
];

export async function readInstagramGallery(source: typeof instagramGalleries[number], now: Date, read: Reader = readFeed): Promise<FlyerPost[]> {
  const doc = parseDocument(await read(new URL(source.url)));
  const posts = new Map<string, FlyerPost>();
  let linkedPhotos = 0;
  for (const anchor of DomUtils.getElementsByTagName("a", doc.children)) {
    const url = socialPermalink(anchor.attribs.href);
    if (!url?.startsWith("https://www.instagram.com/")) continue;
    const imgs = DomUtils.getElementsByTagName("img", anchor.children);
    if (!imgs.length) continue;
    linkedPhotos++;
    const imageUrls = new Set<string>();
    let notes = "";
    for (const img of imgs) {
      if (!notes) notes = img.attribs.alt?.trim().slice(0, 4000) || "";
      const src = img.attribs["data-image"] || img.attribs["data-src"] || img.attribs.src;
      if (!src || !URL.canParse(src)) continue;
      const media = new URL(src);
      if (media.origin !== "https://" + source.imageHost || !media.pathname.startsWith("/content/")) continue;
      imageUrls.add(media.origin + media.pathname);
    }
    // This is the gallery copy's upload time, not the Instagram post date. An old gallery
    // must not make previous seasons' undated flyers look new.
    const photos = [...imageUrls];
    if (photos.length && photos.every(raw => {
      const upload = /\/([0-9]{13})-[\w-]+\//.exec(new URL(raw).pathname);
      return upload && Number(upload[1]) < now.getTime() - 60 * day;
    })) continue;
    if (notes || photos.length) posts.set(url, { url, notes, imageUrls: photos.slice(0, 4), imageHost: source.imageHost,
      sourceName: source.name + " on Instagram", submittedBy: "feed:" + source.id });
  }
  if (!linkedPhotos) throw new Error("The organizer's Instagram gallery did not expose any public posts");
  return [...posts.values()];
}

// The weekend feed links to the publisher's event pages, which credit original organizer announcements.
export async function discoverSocialSources(weekend: Harvest, region: EventRegion, read: Reader = readFeed) {
  const pages = new Map<string, Set<string>>();
  for (const listing of weekend.events) {
    if (!inRegion(region, listing.city, listing.state)) continue;
    const url = new URL(listing.source.url);
    if (url.origin !== "https://www.ryvve.app" || !url.pathname.startsWith("/events/")) continue;
    const images = pages.get(url.href) || new Set<string>();
    if (listing.image?.startsWith("https://firebasestorage.googleapis.com/")) images.add(listing.image);
    pages.set(url.href, images);
  }
  pages.set("https://cruisinnorth.com/", new Set());
  const links = new Set<string>();
  const flyers = new Map<string, FlyerPost | null>();
  for (const [page, images] of pages) {
    const doc = parseDocument(await read(new URL(page)));
    const events = new Set<string>();
    for (const anchor of DomUtils.getElementsByTagName("a", doc.children)) {
      const url = socialPermalink(anchor.attribs.href);
      if (url) links.add(url);
      if (url?.startsWith("https://www.facebook.com/events/")) events.add(url);
    }
    if (events.size === 1 && images.size === 1) {
      const [url] = events, [image] = images;
      const old = flyers.get(url);
      if (old === undefined) flyers.set(url, { url, notes: "", sourceName: "Ryvve", creditUrl: page,
        submittedBy: "feed:organizer-social-links", imageHost: "firebasestorage.googleapis.com", imageUrls: [image] });
      else if (old && old.imageUrls[0] !== image) flyers.set(url, null);
    }
  }
  return { urls: [...links], flyers: [...flyers.values()].filter((p): p is FlyerPost => p !== null) };
}

export async function readPostPreview(url: string, read: Reader = readFeed): Promise<FlyerPost | null> {
  const canonical = socialPermalink(url);
  if (!canonical) throw new Error("Expected a public Instagram post or Facebook announcement");
  const request = new URL("https://api.microlink.io/");
  request.searchParams.set("url", canonical);
  const body = JSON.parse(await read(request));
  if (body.status !== "success" || !body.data) throw new Error("Public post preview is unavailable");
  const meta = body.data;
  if (socialPermalink(meta.url) !== canonical) return null;
  const title = typeof meta.title === "string" ? meta.title.trim() : "";
  const description = typeof meta.description === "string" ? meta.description.trim().replace(/^[\d,.KkMm]+ likes?, [\d,.KkMm]+ comments?\s*[-–]\s*/, "") : "";
  if (!title || /^(?:facebook|instagram|log in|login|page not found|content (?:unavailable|not found))(?:\s*[|•–-].*)?$/i.test(title)
    || /^(?:log in|sign up|join facebook|create an account)\b/i.test(description)) return null;
  const date = new Date(typeof meta.date === "string" ? meta.date : "");
  const image = meta.image?.url;
  const imageUrls = typeof image === "string" && URL.canParse(image) && /(^|\.)(?:fbcdn\.net|cdninstagram\.com)$/.test(new URL(image).hostname) ? [image] : [];
  return { url: canonical, notes: [title, description].filter(Boolean).join("\n").slice(0, 4000), imageUrls,
    postedAt: Number.isFinite(date.getTime()) ? date : undefined,
    sourceName: canonical.includes("instagram.com/") ? "Instagram organizer post" : "Facebook organizer announcement", submittedBy: "feed:organizer-social-links" };
}
