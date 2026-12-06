import { describe, expect, it } from "vitest";
import { accountPost, accountResults } from "./account-posts";
import { verifiedVenueCity } from "./venue-conflicts";
import { discoverSocialSources, instagramGalleries, readDaveFlyers, readInstagramGallery, readPostPreview, socialPermalink } from "./public-social";
import type { Listing } from "../../src/lib/server/events/model";

const now = new Date("2026-12-05T20:00:00Z");
const image = "https://scontent.example.fbcdn.net/image.jpg";

describe("public organizer intake", () => {
  it("accepts post identities and preserves distinct Facebook event occurrences", () => {
    expect(socialPermalink("https://instagram.com/club/p/abc123/?igsh=token")).toBe("https://www.instagram.com/p/abc123");
    expect(socialPermalink("https://m.facebook.com/events/venue/title/321/?event_time_id=654")).toBe("https://www.facebook.com/events/321?event_time_id=654");
    expect(socialPermalink("https://www.facebook.com/permalink.php?story_fbid=pfbidAbc&id=42")).toBe("https://www.facebook.com/42/posts/pfbidAbc");
    for (const url of ["https://instagram.com/club/", "https://www.facebook.com/groups/private", "https://instagram.com.other.example/p/123",
      "https://www.facebook.com:4433/events/123", "https://example:password@instagram.com/p/test"]) expect(socialPermalink(url)).toBeUndefined();
  });

  it("collects captionless Atom flyers and rejects stale posts, foreign media and foreign post URLs", async () => {
    const entry = (id: string, day: string) => '<entry><updated>' + day + '</updated><link rel="alternate" href="https://gram.social/p/' + id + '"/>' +
      '<media:content medium="image" url="https://gram.social/storage/m/flyer.jpg"/><media:content medium="image" url="https://media.example/f.jpg"/></entry>';
    const feed = '<feed xmlns="http://www.w3.org/2005/Atom" xmlns:media="http://search.yahoo.com/mrss/">' +
      entry("dave.carmeets/42","2026-12-04") + entry("dave.carmeets/41","2025-12-04") + entry("other/42","2026-12-04") + '</feed>';
    const posts = await readDaveFlyers(now, async () => feed);
    expect(posts).toHaveLength(1);
    expect(posts[0]).toMatchObject({ url:"https://gram.social/p/dave.carmeets/42", notes:"", imageUrls:["https://gram.social/storage/m/flyer.jpg"] });
    await expect(readDaveFlyers(now, async () => "<html/>")).rejects.toThrow("Atom feed");
  });

  it("extracts the club's own Instagram caption and image, bypassing old gallery copies", async () => {
    const gallery = instagramGalleries[0];
    const html = (stamp: number) => '<a href="https://instagram.com/p/ABC"><img alt="December 6 flyer" data-image="https://images.squarespace-cdn.com/content/v1/aa/' + stamp + '-ABC/flyer.jpg"></a>';
    const recent = await readInstagramGallery(gallery, now, async () => html(now.getTime()));
    expect(recent[0]).toMatchObject({ url:"https://www.instagram.com/p/ABC", notes:"December 6 flyer" });
    expect(recent[0].postedAt).toBeUndefined();
    expect(await readInstagramGallery(gallery, now, async () => html(Date.parse("2025-12-05")))).toEqual([]);
  });

  it("uses the original social permalink from a local listing and ignores footer profiles", async () => {
    const event = { city:"San Jose", state:"CA", source:{url:"https://www.ryvve.app/events/local"} } as Listing;
    const read = async (url: URL) => url.hostname === "www.ryvve.app" ?
      '<a href="https://www.facebook.com/events/123">Original</a><a href="https://www.instagram.com/publisher/">Follow</a>' : "";
    const photo = "https://firebasestorage.googleapis.com/v0/b/calendar/o/toy-drive";
    const found = await discoverSocialSources({ events: [{ ...event, image: photo }, { ...event, city: "Los Angeles" }], skipped: 0 }, "bay-area", read);
    expect(found.urls).toEqual(["https://www.facebook.com/events/123"]);
    expect(found.flyers).toMatchObject([{ url: found.urls[0], creditUrl: event.source.url, imageUrls: [photo], notes: "" }]);
  });

  it("rejects generic previews and links redirected to a different organizer post", async () => {
    const url = "https://www.facebook.com/events/123";
    const read = (data: object) => async () => JSON.stringify({ status:"success", data });
    expect(await readPostPreview(url, read({url,title:"Facebook",description:"Log in to continue"}))).toBeNull();
    expect(await readPostPreview(url, read({url:"https://www.facebook.com/events/333",title:"Car show"}))).toBeNull();
    const post = await readPostPreview(url, read({url,title:"Cars and Coffee",description:"Meeting on December 6, 2026",image:{url:image}}));
    expect(post?.imageUrls).toEqual([image]);
    expect(post?.postedAt).toBeUndefined();
  });

  it("retains public account carousels and Facebook flyer photos while dropping tracking, stale posts, and external media", () => {
    const ig = accountPost("instagram",{url:"https://www.instagram.com/p/xyz/",shortCode:"xyz",ownerUsername:"club",
      caption:"",images:[image,"https://other.example/1"],childPosts:[{displayUrl:image}],timestamp:"2026-12-04T00:00:00Z"},now);
    expect(ig).toMatchObject({url:"https://www.instagram.com/p/xyz",notes:"",imageUrls:[image],sourceName:"Instagram @club"});
    const fb = {url:"https://www.facebook.com/club/posts/pfbid123?fbclid=old",pageName:"Club",time:"2026-12-01",media:[{photo_image:{uri:image}}]};
    expect(accountPost("facebook",fb,now)).toMatchObject({url:"https://www.facebook.com/club/posts/pfbid123",imageUrls:[image]});
    expect(accountPost("facebook",{...fb,time:"2025-12-01"},now)).toBeNull();
  });

  it("records quiet or private profiles without failing successful scans and preserves genuine errors", () => {
    const empty = { error: "no_items", errorDescription: "Empty or private data for provided input", inputUrl: "https://www.facebook.com/carssanmateo/" };
    const post = { url: "https://www.facebook.com/peninsulamustangs/posts/pfbid123", time: "2026-12-04", text: "Meet on Sunday" };
    const facebook = accountResults("facebook", [empty, post], now);
    expect(facebook).toMatchObject({ emptyResults: 1, failedResults: 0, accountsWithoutPublicPosts: ["carssanmateo"] });
    expect(facebook.posts.map(item => item.url)).toEqual([post.url]);
    const unavailable = { error: "not_available", url: "https://www.facebook.com/carssanmateo/" };
    expect(accountResults("facebook", [unavailable], now)).toMatchObject({ emptyResults: 0, failedResults: 0 });
    expect(accountResults("facebook", [{ ...unavailable, url: "https://www.instagram.com/carssanmateo/" }], now).failedResults).toBe(1);
    const instagram = accountResults("instagram", [
      { ...empty, inputUrl: "https://www.instagram.com/SFRSCCA" },
      { ...empty, inputUrl: "https://example.org/sfrscca" }, { error: "upstream_failure" },
    ], now);
    expect(instagram).toEqual({ posts: [], emptyResults: 2, failedResults: 1, accountsWithoutPublicPosts: ["sfrscca"] });
  });

  it("resolves two mailing cities only when Census maps both addresses to the same street position and municipality", async () => {
    const venues = ["Foster City", "San Mateo"].map(city => ({ city, state: "CA", address: "2260 Bridgepointe Pkwy" }));
    const census = (samePoint: boolean): typeof fetch => async input => {
      const city = new URL(String(input)).searchParams.get("city");
      return Response.json({ result: { addressMatches: [{
        matchedAddress: "2260 BRIDGEPOINTE PKWY", addressComponents: { state: "CA", city, streetName: "BRIDGEPOINTE" },
        tigerLine: { tigerLineId: "192406281", side: "R" }, coordinates: { x: -122.28, y: samePoint || city === "San Mateo" ? 37.56 : 37.57 },
        geographies: { "Incorporated Places": [{ BASENAME: "San Mateo", GEOID: "0668252" }] },
      }] } });
    };
    expect(await verifiedVenueCity(venues, census(true))).toBe("San Mateo");
    expect(await verifiedVenueCity(venues, census(false))).toBeUndefined();
    expect(await verifiedVenueCity(venues, async () => Response.json({ result: { addressMatches: [] } }))).toBeUndefined();
    expect(await verifiedVenueCity([venues[0]], async () => { throw new Error("Unexpected lookup"); })).toBeUndefined();
  });
});
