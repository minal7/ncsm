import { describe, expect, it } from "vitest";
import { linkedProfile, printedProfiles } from "../../src/lib/server/events/organizer-profiles";
import type { Listing } from "../../src/lib/server/events/model";
import { providerReferences, scanPlan } from "./account-posts";
import { captionReferences, eventEvidence, officialProfiles, qualifiedAccounts, rotateAccounts, rotatingHashtags, seedAccounts } from "./organizer-discovery";

const now = new Date("2026-12-06T07:00:00Z");
const source = { url: "https://www.instagram.com/p/flyer1", sourceName: "Instagram @localclub", sourceRank: 3,
  postedAt: { toMillis: () => now.getTime() }, parseState: "ready", status: "published",
  listing: { title: "Sunday meet", city: "Moraga", state: "CA", date: "2026-12-06T18:00:00Z", organizer: "Le Pit Club" } as Listing };

describe("automatic Bay Area organizer discovery", () => {
  it("recognizes explicit host credits, cross-platform profile links and reposts without converting hashtags or email into accounts", () => {
    const refs = captionReferences("Hosted by @lepitclub\n#Repost @carcrew\nFacebook: https://www.facebook.com/EastBayClassic/posts/abc\nPhoto credit @camera\nclub@person.com #bayareacarmeets", "instagram", "Le Pit Club");
    expect(refs).toEqual([{ platform: "instagram", handle: "lepitclub", role: "host" }, { platform: "instagram", handle: "carcrew", role: "repost" },
      { platform: "facebook", handle: "eastbayclassic", role: "tag" }]);
    expect(captionReferences(" by: Peninsulamustangs and BayAreaSaturdayKnights  ", "facebook", "Peninsulamustangs and bayareasaturdayknights"))
      .toContainEqual({ platform: "facebook", handle: "bayareasaturdayknights", role: "host" });
    expect(linkedProfile("https://www.facebook.com/groups/123")).toBeUndefined();
    expect(linkedProfile("https://www.facebook.com/l.php?u=https%3A%2F%2Fexample.org")).toBeUndefined();
    expect(linkedProfile("https://www.facebook.com/profile.php?id=12345")).toEqual({ platform: "facebook", handle: "12345" });
    expect(linkedProfile("https://instagram.com.evil.example/somebody")).toBeUndefined();
    expect(linkedProfile("https://www.instagram.com/p/shortcode", true)).toBeUndefined();
    expect(printedProfiles([{ platform: "instagram", handle: "@crew.sf" }, { platform: "facebook", handle: "Name with spaces" }]))
      .toEqual([{ platform: "instagram", handle: "crew.sf" }]);
  });
  it("reads account tags, collaborators, and native shared-post authors from each provider", () => {
    expect(providerReferences("instagram", { ownerUsername: "source", coauthorProducers: [{ username: "cohost" }], childPosts: [{ taggedUsers: [{ username: "phototag" }] }] }))
      .toEqual([{ platform: "instagram", handle: "source", role: "author" }, { platform: "instagram", handle: "cohost", role: "collaborator" },
        { platform: "instagram", handle: "phototag", role: "tag" }]);
    const fb = providerReferences("facebook", { facebookUrl: "https://www.facebook.com/host", sharedPost: { url: "https://www.facebook.com/original/posts/123" },
      textReferences: [{ profile_url: "https://www.facebook.com/taggedclub" }, { __typename: "User", url: "https://www.facebook.com/unrelated" }] });
    expect(fb).toEqual([{ platform: "facebook", handle: "host", role: "author" }, { platform: "facebook", handle: "taggedclub", role: "tag" },
      { platform: "facebook", handle: "original", role: "repost" }]);
  });
  it("qualifies local-event hosts once and requires two independent occurrences and publishers for weak tags", () => {
    const tip = { ...source, notes: "Hosted by @lepitclub\n@othercrew #bayareacarmeets #losangelescars" };
    const found = eventEvidence(tip, now);
    expect(found.tags).toEqual(["bayareacarmeets"]);
    const repeated = eventEvidence({ ...tip, notes: "", sourceName: "Another page", url: "https://www.facebook.com/another/posts/456",
      organizerReferences: [{ platform: "instagram", handle: "othercrew", role: "tag" }] }, now);
    expect(qualifiedAccounts([...found.sightings, ...repeated.sightings]).map(c => c.handle)).toEqual(["lepitclub"]);
    expect(qualifiedAccounts([...found.sightings, ...repeated.sightings.map(s => ({ ...s, occurrence: "another-event" }))]).map(c => c.handle))
      .toContain("othercrew");
    for (const blocked of [{ ...tip, status: "dismissed" }, { ...tip, parseState: "incomplete" },
      { ...tip, listing: { ...tip.listing, city: "Los Angeles" } }, { ...tip, sourceRank: 0 }])
      expect(eventEvidence(blocked, now).sightings).toEqual([]);
  });
  it("rotates new accounts and regional hashtags within the daily cost limits", () => {
    const accounts = ["busy", "unseen", "old"].map((handle, i) => ({ platform: "instagram" as const, handle, reason: "host", occurrences: 1,
      lastAttemptAt: i === 1 ? undefined : { toMillis: () => i === 0 ? 90 : 30 } }));
    expect(rotateAccounts(accounts, 2)).toEqual(["unseen", "old"]);
    expect(rotateAccounts(accounts, 2, ["unseen"])).toEqual(["old", "busy"]);
    const tags = rotatingHashtags(now, ["sanjosecarshow", "unrelated"]);
    expect(tags).toHaveLength(2);
    expect(rotatingHashtags(new Date(now.getTime() + 86_400_000), ["sanjosecarshow"])).not.toEqual(tags);
    const main = scanPlan("instagram", [...seedAccounts("instagram"), "newhost"], [], now);
    const discovery = scanPlan("instagram-discovery", ["cohost"], tags, now);
    const facebook = scanPlan("facebook", ["newpage", ...seedAccounts("facebook")], [], now);
    expect(main.input.resultsLimit).toBe(2);
    expect(facebook.input).not.toHaveProperty("onlyPostsNewerThan");
    expect(scanPlan("facebook", seedAccounts("facebook"), [], now, true).input).toHaveProperty("onlyPostsNewerThan");
    expect(discovery.input.directUrls).toContain("https://www.instagram.com/explore/tags/" + tags[0] + "/");
    expect(main.maxChargeUsd + facebook.maxChargeUsd + discovery.maxChargeUsd).toBeCloseTo(0.14);
  });
  it("recognizes the unambiguous official social profile linked by a local club", () => {
    expect(officialProfiles('<a aria-label="Facebook" href="https://facebook.com/localclub"></a><a class="social" href="https://facebook.com/groups/fans"></a>'))
      .toEqual([{ platform: "facebook", handle: "localclub" }]);
  });
  it("admits Fresno flyers and rotates regional accounts and hashtags when California is enabled", () => {
    const flyer = { ...source, listing: { ...source.listing, city: "Fresno" }, notes: "Hosted by @fresnocrew #fresnocarmeets" };
    expect(eventEvidence(flyer, now, "bay-area").sightings).toEqual([]);
    expect(eventEvidence(flyer, now, "california")).toMatchObject({ tags: ["fresnocarmeets"], sightings: [{ handle: "fresnocrew", outsideBay: true }] });
    const root = { platform: "instagram" as const, reason: "club", occurrences: 1 };
    expect(rotateAccounts([{ ...root, handle: "a" }, { ...root, handle: "b" }, { ...root, handle: "fresnocrew", outsideBay: true }], 2, [], "california")).toContain("fresnocrew");
    const tags = new Set(Array.from({ length: 6 }, (_, n) => rotatingHashtags(new Date(+now + n * 86400_000), [], "california")).flat());
    expect(tags).toContain("sacramentocarmeets");
    expect(tags).toContain("sandiegocarmeets");
  });
});
