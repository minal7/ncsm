import { randomUUID } from "node:crypto";
import { Firestore } from "firebase-admin/firestore";
import { expect, it } from "vitest";
import { digest, matchKey } from "../../src/lib/server/events/model";
import { stageListing } from "../../src/lib/server/events/stage";
import { checkNorCalVenues, norCalFeed, readNorCal } from "./norcal-car-culture";
import { publishReadyEvents } from "./publish";

const window = { from: new Date("2026-12-07T16:00:00Z"), to: new Date("2027-01-28T00:00:00Z") };
const month = (html: string, slug = "december-2026") => JSON.stringify([{
  slug, link: "https://norcalcarculture.com/" + slug + "/", content: { rendered: html, protected: false },
}]);
const grinds = "December 13 – Brentwood: The Grinds N Gearz is every second Sunday from 9am to 11am at 1155 2nd Street.";
const venue = "December 12 – San Jose: Ronnie’s Morning Get-Together is the second Saturday from 7am to 10am at Heart Beat Cafe, 14392 Union Avenue.";

it("reads published months in one request, credits the source and preserves local times and corrected occurrences", async () => {
  let requests = 0;
  const data = await readNorCal(window, async url => {
    requests++;
    expect(url.origin + url.pathname).toBe("https://norcalcarculture.com/wp-json/wp/v2/pages");
    expect(url.searchParams.get("slug")).toContain("january-2027");
    return month("<p><strong>" + grinds.replace(" – ", " â€“ ").replace(": ", ":Â&nbsp;") + "</strong></p>" +
      "<p>December 9 – Concord: The Club Meeting is every second Wednesday at Fuddruckers, 1975 Diamond Boulevard.</p>" +
      "<p>December 5 – Concord: The Earlier Show is Saturday at noon at 100 Main Street.</p>");
  });
  expect(requests).toBe(1);
  expect(data.events).toHaveLength(2);
  expect(data.events[0]).toMatchObject({ feed: norCalFeed, title: "Grinds N Gearz", date: "2026-12-13T17:00:00.000Z",
    endDate: "2026-12-13T19:00:00.000Z", address: "1155 2nd Street", source: { url: "https://norcalcarculture.com/december-2026/" } });
  expect(data.events[1]).toMatchObject({ timePrecision: "day", date: "2026-12-09T08:00:00.000Z", endDate: "2026-12-10T08:00:00.000Z" });
  expect(data.coverage).toEqual([{ from: window.from, to: new Date("2027-01-01T07:59:59.999Z") }]);
  const changed = await readNorCal(window, async () => month("<p>" + grinds.replace("9am", "10am") + "</p>"));
  expect(changed.events[0].externalId).toBe(data.events[0].externalId);
  expect(matchKey(data.events[0])).toBe(matchKey({ ...data.events[0], address: "1155 2nd St" }));
});

it("holds contradictory dates, reads overnight hours and limits artwork to an individual announcement", async () => {
  const image = "https://norcalcarculture.com/wp-content/uploads/2026/12/meet.jpg";
  const data = await readNorCal(window, async () => month(
    "<p>December 21 – Petaluma: The Sonoma Club Meeting is every fourth Tuesday at 7pm at Hall, 12 Main St.</p>" +
    "<p>December 18 – Oakland: The Night Cruise is Friday from 10pm to midnight at 10 Bay St.<img src='" + image + "'></p>" +
    "<p>December 19-20 – Oakland: The Weekend Show is Saturday and Sunday from noon to 4pm at 34 Bay St.</p>" +
    "<p>December 20 – Albany: The Bay Meet is Sunday at 8am at 2 Lake St.<br>December 20 – Dublin: The Winter Show is Sunday at noon at 12 Main St.<img src='" + image + "'></p>" +
    "<p>December 99 – Danville: The Bad Date is Sunday at 4pm at Main St.</p>"));
  expect(data.holds.get(data.events[0].externalId)).toMatch(/weekday/);
  expect(data.events[1]).toMatchObject({ date: "2026-12-19T06:00:00.000Z", endDate: "2026-12-19T08:00:00.000Z", image });
  expect(data.events[2]).toMatchObject({ date: "2026-12-19T20:00:00.000Z", endDate: "2026-12-21T00:00:00.000Z" });
  expect(data.events.slice(3).map(e => e.image)).toEqual([undefined, undefined]);
  expect(data.coverage).toEqual([]);
  await expect(readNorCal(window, async () => month("<h1>Unrecognized month layout</h1>"))).rejects.toThrow(/recognizable dates/);
  expect((await readNorCal(window, async () => "[]")).coverage).toEqual([]);
});

it.skipIf(!process.env.FIRESTORE_EMULATOR_HOST)("holds an old venue when the dated flyer differs and credits the same street occurrence once", async () => {
  const db = new Firestore({ projectId: "demo-ncc-" + randomUUID().slice(0, 8) });
  const now = new Date(), year = new Date().getUTCFullYear() + 2;
  const range = { from: new Date(year + "-12-01T08:00:00Z"), to: new Date(year + "-12-31T23:00:00Z") };
  const page = month("<p>" + venue.replace("the second Saturday ", "") + "</p><p>" + grinds.replace("every second Sunday ", "") + "</p>", "december-" + year);
  const data = await readNorCal(range, async () => page);
  const [club, published] = data.events;
  const tips = db.collection("eventTips");
  const other = { ...club, feed: "reviewed", externalId: "dated", title: "Ronnie's Morning Get Together - Annual Toy Drive",
    address: "1711 Winchester Blvd", city: "Campbell", priority: 30 };
  try {
    await tips.doc("dated").set({ kind: "flyer", submittedBy: "feed:public-instagram", status: "pending", parseState: "ready", listing: other });
    await checkNorCalVenues(data, db, "bay-area");
    expect(data.holds.size).toBe(1);
    await stageListing(db, club, now, data.holds.get(club.externalId));
    const held = tips.doc(digest(norCalFeed, club.externalId));
    expect((await held.get()).get("parseState")).toBe("incomplete");
    await tips.doc("dated").update({ status: "published" });
    const earlier = { ...published, feed: "local-club", externalId: "december", priority: 20, address: "1155 2nd St",
      source: { name: "Host", url: "https://example.org/club" } };
    await stageListing(db, earlier, now);
    expect((await publishReadyEvents(db, "bay-area")).events).toBe(1);
    await stageListing(db, published, new Date());
    await stageListing(db, { ...earlier, externalId: "other", title: "Another club", address: "100 Lake Ave" }, new Date());
    expect((await publishReadyEvents(db, "bay-area", norCalFeed)).reports).toBe(1);
    const live = await db.collection("events").get();
    expect(live.size).toBe(1);
    expect(live.docs[0].get("sources").map((s: {name: string}) => s.name)).toEqual(["Host", "NorCal Car Culture"]);
    await stageListing(db, club, new Date());
    expect((await held.get()).get("parseState")).toBe("ready");
  } finally { await db.terminate(); }
});
