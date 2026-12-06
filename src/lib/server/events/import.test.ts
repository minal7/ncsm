import { describe, expect, it } from "vitest";
import { readIcal, readRyvve, readTribe, type Club } from "../../../../scripts/events/feeds";
import { readAuthorizedPage, readMeta } from "../../../../scripts/events/meta";
import { readPeninsula } from "../../../../scripts/events/peninsula";
import { interpretFlyer, type FlyerInput } from "./flyers";
import { canonicalTipUrl } from "./tips";
import { inRegion } from "../../event-region";
import { matchKey, type Listing } from "./model";

const window = { from: new Date("2027-03-01"), to: new Date("2027-04-01") };
const club: Club = { name: "Test club", id: "test", kind: "ical", calendar: "https://club.example/events", url: "https://club.example/feed", timeZone: "America/Los_Angeles" };
const input: FlyerInput = { id: "sample", url: "", notes: "", sourceName: "Community flyer", postedAt: window.from, images: [] };
const fields = { publicCarEvent: true, title: "Cars & Coffee", city: "San José", state: "CA", day: "2027-03-15", time: "09:00", address: "10 Park Avenue", category: "cars-and-coffee" };

describe("flyer review drafts", () => {
  it("retains local date and venue through the change to daylight time", () => {
    const result = interpretFlyer(fields, input, window.from);
    expect(result.state).toBe("ready");
    expect(result.listing?.date).toBe("2027-03-15T16:00:00.000Z");
    expect(result.listing?.source.url).toBe("");
    expect(interpretFlyer({ ...fields, time: "" }, input, window.from).listing?.timePrecision).toBe("day");
  });
  it("holds missing or impossible dates and excludes expired and out-of-area announcements", () => {
    expect(interpretFlyer({ ...fields, day: "" }, input, window.from).state).toBe("incomplete");
    expect(interpretFlyer({ ...fields, day: "2027-02-31" }, input, window.from).state).toBe("incomplete");
    expect(interpretFlyer({ ...fields, city: "Los Angeles" }, input, window.from).state).toBe("excluded");
    expect(interpretFlyer(fields, input, new Date("2027-03-15T23:00:00Z")).state).toBe("ready");
    expect(interpretFlyer(fields, input, new Date("2027-03-16T08:00:00Z")).state).toBe("excluded");
    expect(interpretFlyer(fields, input, window.to).state).toBe("excluded");
    expect(interpretFlyer({ ...fields, publicCarEvent: false }, input, window.from).state).toBe("excluded");
  });
  it("keeps post identity while stripping share tracking", () => {
    expect(canonicalTipUrl("https://m.facebook.com/events/123/?utm_source=test#details")).toBe("https://www.facebook.com/events/123");
    expect(canonicalTipUrl("https://instagram.com/p/abc/?igsh=XX")).toBe("https://www.instagram.com/p/abc");
    expect(canonicalTipUrl("https://www.facebook.com/permalink.php?story_fbid=2&id=1")).toContain("story_fbid=2");
    expect(() => canonicalTipUrl("javascript:void(0)")).toThrow();
  });
  it("matches equivalent venues but keeps separate weekly occurrences or different venues", () => {
    const listing = interpretFlyer(fields, input, window.from).listing as Listing;
    expect(matchKey(listing)).toEqual(matchKey({ ...listing, address: "10 Park Ave, San Jose, CA 95110, USA" }));
    expect(matchKey(listing)).not.toEqual(matchKey({ ...listing, address: "11 Park Ave" }));
    expect(matchKey(listing)).not.toEqual(matchKey({ ...listing, date: "2027-03-22T16:00:00.000Z" }));
    expect(inRegion("bay-area", "Oakland", "OR")).toBe(false);
    expect(inRegion("west-coast", "Portland", "OR")).toBe(true);
  });
});

describe("source connectors", () => {
  it("imports the authorized Page and linked professional account without choosing between unrelated Pages", async () => {
    const first = { id: "1", name: "Other page", access_token: "fixture-one" };
    const second = { id: "2", name: "NCSM", access_token: "fixture-two", instagram_business_account: { id: "3" } };
    const read = async (url: URL) => {
      expect(url.hostname).toBe("graph.facebook.com");
      return JSON.stringify(url.searchParams.has("after") ? { data: [second] } : { data: [first], paging: { next: "more", cursors: { after: "next-page" } } });
    };
    expect(await readAuthorizedPage("fixture", "2", read)).toEqual(second);
    await expect(readAuthorizedPage("fixture", undefined, read)).rejects.toThrow("Select the NCSM Facebook Page");
    await expect(readAuthorizedPage("fixture", "4", read)).rejects.toThrow("Authorize the NCSM Facebook Page");
    await readMeta({ platform: "instagram", id: "3", name: "NCSM", token: "fixture", facebookLogin: true }, window.from, async url => {
      expect(url.hostname).toBe("graph.facebook.com");
      expect(url.pathname).toMatch(/\/3\/media$/);
      return JSON.stringify({ data: [] });
    });
  });
  it("uses only dates printed by the Peninsula host for the matching calendar year", async () => {
    const html = '<script type="application/ld+json">{"@type":"CafeOrCoffeeShop","name":"Breakers Cafe","address":{"addressCountry":"US","addressLocality":"Redwood City","addressRegion":"CA","streetAddress":"270 Woodside Rd"}}</script>' +
      "<h1>Cars &amp; Coffee Peninsula</h1><p>Every 2nd Sunday · 7:00 AM – 10:00 AM</p><div>November 8</div><div>December 13</div>";
    const dates = { from: new Date("2026-12-01"), to: new Date("2027-04-01") };
    const { events } = await readPeninsula(dates, async () => html);
    expect(events.map(e => e.date)).toEqual(["2026-12-13T15:00:00.000Z"]);
    expect(events[0].endDate).toBe("2026-12-13T18:00:00.000Z");
    await expect(readPeninsula(dates, async () => html.replace("Every 2nd Sunday", "Contact us"))).rejects.toThrow("format");
  });
  it("excludes cycling socials on a car club's calendar", async () => {
    const calendar = ["BEGIN:VCALENDAR", "VERSION:2.0", "BEGIN:VEVENT", "UID:bike", "DTSTART:20270315T120000Z",
      "SUMMARY:Post-Ride Refreshments", "DESCRIPTION:For cyclists after the ride", "LOCATION:Oakland\\, CA", "END:VEVENT", "END:VCALENDAR"].join("\r\n");
    expect((await readIcal(club, window, async () => calendar)).events).toHaveLength(0);
  });
  it("expands weekly meets in venue time, respecting DST, exceptions and stable moved-instance identity", async () => {
    const text = [
      "BEGIN:VCALENDAR", "VERSION:2.0", "BEGIN:VEVENT", "UID:meet", "DTSTART;TZID=America/Los_Angeles:20270307T090000",
      "DTEND;TZID=America/Los_Angeles:20270307T110000", "RRULE:FREQ=WEEKLY;COUNT=4", "EXDATE;TZID=America/Los_Angeles:20270321T090000",
      "SUMMARY:Club meet", "LOCATION:123 Main St\\, Oakland\\, CA 94612\\, USA", "END:VEVENT", "BEGIN:VEVENT", "UID:meet",
      "RECURRENCE-ID;TZID=America/Los_Angeles:20270328T090000", "DTSTART;TZID=America/Los_Angeles:20270328T100000",
      "DTEND;TZID=America/Los_Angeles:20270328T120000", "SUMMARY:Moved meet", "END:VEVENT", "END:VCALENDAR",
    ].join("\r\n");
    const { events } = await readIcal(club, window, async () => text);
    expect(events.map(e => e.date)).toEqual(["2027-03-07T17:00:00.000Z", "2027-03-14T16:00:00.000Z", "2027-03-28T17:00:00.000Z"]);
    expect(events[2].externalId).toBe("meet/2027-03-28T16:00:00.000Z");
  });
  it("paginates club calendars and excludes foreign venues", async () => {
    const pages: string[] = [];
    const { events } = await readTribe(club, window, async url => {
      const page = url.searchParams.get("page") || ""; pages.push(page);
      return JSON.stringify({ total_pages: 2, events: [{ id: page, url: "https://club.example/" + page, title: "Club Meet",
        utc_start_date: "2027-03-15 16:00:00", timezone: club.timeZone, venue: { city: "Oakland", state: "CA", country: page === "1" ? "US" : "Canada" } }] });
    });
    expect(pages).toEqual(["1", "2"]); expect(events).toHaveLength(1);
  });
  it("keeps both weekends for a recurring provider ID and carries the required attribution", async () => {
    const { events } = await readRyvve("CA", window, async url => {
      const day = url.searchParams.get("when") === "this-weekend" ? "07" : "14";
      return JSON.stringify({ place: { slug: "california" }, credit: { url: "https://www.ryvve.app/events/state/california" },
        events: [{ id: "abc", title: "Monthly Meet", city: "Fremont", state: "California", timezone: club.timeZone,
          url: "https://www.ryvve.app/events/meet", recurring: "Weekly", startAt: "2027-03-" + day + "T19:00:00Z", timeListed: true }] });
    });
    expect(events).toHaveLength(2); expect(events[0].externalId).not.toBe(events[1].externalId);
    expect(events[0].source.creditUrl).toContain("state/california");
  });
  it("collects image-only Instagram carousels and never forwards a token to a provider-supplied next URL", async () => {
    const queried: string[] = [];
    const leads = await readMeta({ platform: "instagram", id: "123", name: "Bay club", token: "fixture" }, window.from, async (url, headers) => {
      queried.push(url.href); expect(headers?.Authorization).toBe("Bearer fixture");
      return JSON.stringify(queried.length === 1 ? { data: [{ timestamp: "2027-02-26T09:00:00Z", permalink: "https://www.instagram.com/p/meet/",
        children: { data: [{ media_type: "IMAGE", media_url: "https://example.cdninstagram.com/flyer.jpg" }] } }], paging: { next: "https://example.invalid", cursors: { after: "next" } } } : { data: [] });
    });
    expect(queried).toHaveLength(2); expect(queried.every(u => u.startsWith("https://graph.instagram.com/"))).toBe(true);
    expect(leads[0].notes).toBe(""); expect(leads[0].imageUrls).toHaveLength(1);
  });
  it("discovers unlisted hosts through a local hashtag and handles Meta's reused hashtag cursor", async () => {
    let page = 0;
    const leads = await readMeta({ platform: "instagram", id: "123", token: "fixture", name: "Local hashtag", hashtag: "bayareacarmeets" }, window.from, async url => {
      expect(url.hostname).toBe("graph.facebook.com");
      expect(url.searchParams.get("user_id")).toBe("123");
      if (url.pathname.endsWith("ig_hashtag_search")) return JSON.stringify({ data: [{ id: "678" }] });
      expect(url.pathname).toMatch(/\/678\/recent_media$/);
      page++;
      return JSON.stringify({ data: [{ timestamp: window.from.getTime() / 1000, permalink: "https://www.instagram.com/p/" + page,
        media_type: "IMAGE", media_url: "https://example.cdninstagram.com/flyer.jpg" }], paging: page < 3 ? { next: "more", cursors: { after: "same" } } : {} });
    });
    expect(leads).toHaveLength(3);
    expect(leads[0].imageUrls).toHaveLength(1);
  });
  it("reads flyers photo-tagging the NCSM account through cursor-only pages", async () => {
    const leads = await readMeta({ platform: "instagram", id: "123", token: "fixture", name: "NCSM tags", tagged: true }, window.from, async url => {
      expect(url.pathname).toMatch(/\/123\/tags$/);
      return JSON.stringify(url.searchParams.has("after") ? { data: [{ timestamp: window.from.toISOString(), username: "localclub",
        permalink: "https://www.instagram.com/p/local", media_type: "IMAGE", media_url: "https://example.cdninstagram.com/local.jpg" }] } :
        { data: [], paging: { cursors: { after: "second" } } });
    });
    expect(leads[0].sourceName).toBe("Instagram @localclub");
  });
});
