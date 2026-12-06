import { expect, it } from "vitest";
import type { Listing } from "../../src/lib/server/events/model";
import { publicationGroups } from "./publish";

it("publishes ready imported occurrences together and preserves review decisions, scope and expiry", () => {
  const listing: Listing = { feed: "reviewed", externalId: "post-1", source: { name: "Local club", url: "https://example.com/meet" },
    title: "Sunday meet", city: "Oakland", state: "CA", address: "120 Lake Avenue", date: "2027-01-10T17:00:00.000Z",
    endDate: "2027-01-10T19:00:00.000Z", timePrecision: "time", timeZone: "America/Los_Angeles", organizer: "Local club",
    priority: 30, category: "meetup", description: "", status: "scheduled" };
  const draft = { id: "flyer", kind: "flyer", revision: "r1", submittedBy: "feed:public-facebook", status: "pending", parseState: "ready", listing };
  const matches = publicationGroups([draft, { ...draft, id: "calendar", kind: "calendar", submittedBy: undefined },
    { ...draft, id: "private", submittedBy: "member" }, { ...draft, id: "dismissed", status: "dismissed" },
    { ...draft, id: "incomplete", parseState: "incomplete" }, { ...draft, id: "outside", listing: { ...listing, city: "Los Angeles" } },
    { ...draft, id: "unlinked", listing: { ...listing, source: { name: "Unlinked", url: "" } } },
    { ...draft, id: "prior", eventId: "already-public" }], "bay-area", new Date("2027-01-10T12:00Z"));
  expect(matches.map(group => group.map(r => r.id))).toEqual([["calendar", "flyer"], ["prior"]]);
  expect(publicationGroups([draft], "bay-area", new Date("2027-01-11T12:00Z"))).toEqual([]);
});
