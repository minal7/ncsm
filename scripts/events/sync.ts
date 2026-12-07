import { parseArgs } from "node:util";
import { Firestore } from "firebase-admin/firestore";
import { states } from "../../src/lib/event-directory";
import { digest } from "../../src/lib/server/events/model";
import { withdrawMissing, stageListing } from "../../src/lib/server/events/stage";
import { expireTips, processTip, revisitOutsideRegion, submitTip } from "../../src/lib/server/events/tips";
import { eventRegion, eventRegions, inRegion } from "../../src/lib/event-region";
import { findFlyers, flyerPages, readOrganizerPdf } from "./flyer-pages";
import clubs from "./clubs.json";
import { FeedHttpError, readIcal, readRyvve, readSquarespace, readTribe, type Harvest } from "./feeds";
import { metaAccounts, metaSourceId, readMeta, readSourceImage } from "./meta";
import { peninsulaFeed, readPeninsula } from "./peninsula";
import { checkNorCalVenues, norCalFeed, readNorCal } from "./norcal-car-culture";
import { atomSource, discoverSocialSources, instagramGalleries, readDaveFlyers, readInstagramGallery, readPostPreview, type FlyerPost } from "./public-social";
import { importPublicAccounts, type Platform } from "./account-posts";
import { reconcilePublicVenues } from "./venue-conflicts";
import { publishReadyEvents } from "./publish";
import { refreshOrganizers } from "./organizer-discovery";
import { addVenueImages } from "./venue-images";
import type { Reference } from "../../src/lib/server/events/organizer-profiles";

class PreviewDeferred extends Error {}

async function main() {
  const { values } = parseArgs({ options: {
    write: { type: "boolean", default: false }, source: { type: "string" }, region: { type: "string" }, state: { type: "string" },
  } });
  const region = eventRegion(values.region ?? process.env.NCSM_EVENT_REGION);
  process.env.NCSM_EVENT_REGION = region;
  const state = values.state?.toUpperCase();
  if (state && !Object.hasOwn(states, state)) throw new Error("Use a two-letter US state code.");
  const now = new Date();
  const window = { from: now, to: new Date(now.getTime() + 180 * 86400_000) };
  const group = values.source;
  console.log("Collection area: " + region);
  let db;
  if (values.write) {
    const projectId = process.env.FIREBASE_ADMIN_PROJECT_ID || process.env.GOOGLE_CLOUD_PROJECT ||
      (process.env.FIRESTORE_EMULATOR_HOST ? "ncsm-dev" : "");
    if (!projectId) throw new Error("Set GOOGLE_CLOUD_PROJECT or FIRESTORE_EMULATOR_HOST before writing.");
    // The Firestore client accepts the external-account credentials issued to GitHub Actions.
    db = new Firestore({ projectId });
  }
  const store = db;
  console.log(values.write ? "Writing to " + (process.env.FIRESTORE_EMULATOR_HOST || "Firestore") : "Preview only. No database writes.");
  let queued = 0, inactive = 0, unchanged = 0, withdrawn = 0, tips = 0, skipped = 0, failed = 0, fetched = 0;
  const places = new Set<string>();
  const jobs: { name: string; run: () => Promise<void> }[] = [];
  const socialPosts: Record<string, { checked: number; created: number }> = {};
  let caWeekend: Promise<Harvest> | undefined;
  const california = () => caWeekend ??= readRyvve("CA", window).then(harvest => addVenueImages(harvest));
  let metaSources = 0;
  async function savePosts(name: string, leads: FlyerPost[], sourceRank: number) {
    const counts = socialPosts[name] ??= { checked: 0, created: 0 };
    let failedMedia = 0;
    counts.checked += leads.length;
    for (const lead of leads) {
      if (!store) { tips++; continue; }
      const ref = store.collection("eventTips").doc(digest(lead.url));
      const prior = await ref.get();
      const version = digest(lead.notes, ...lead.imageUrls.map(raw => new URL(raw).pathname));
      if (prior.get("sourceRank") > sourceRank) continue;
      const same = prior.get("sourceVersion") === version;
      async function saveReferences() {
        if (!lead.organizerReferences) return;
        const old = (prior.get("organizerReferences") || []) as Reference[];
        const refs = new Map<string, Reference>();
        for (const r of [...lead.organizerReferences, ...(same ? old : [])]) refs.set([r.platform, r.handle, r.role].join("/"), r);
        const merged = [...refs.entries()].sort(([a], [b]) => a.localeCompare(b)).slice(0, 64).map(([, r]) => r);
        if (JSON.stringify(old) !== JSON.stringify(merged)) await ref.update({ organizerReferences: merged });
      }
      if (same && (prior.get("sourceRank") || 0) >= sourceRank) { await saveReferences(); continue; }
      let images: Buffer[] = [];
      let sourceVersion = version;
      try { images = await Promise.all(lead.imageUrls.map(raw => readSourceImage(raw, lead.imageHost))); }
      catch {
        failedMedia++;
        if (prior.exists || !lead.notes) continue;
        sourceVersion = "caption-" + version;
      }
      const result = await submitTip(store, { ...lead, images, sourceVersion, sourceRank, unknownPostDate: !lead.postedAt });
      await saveReferences();
      if (result.created) { tips++; counts.created++; }
    }
    console.log(name + ": " + leads.length + " public posts checked, " + counts.created + " new submissions");
    if (failedMedia) throw new Error(failedMedia + " posts had unavailable media and will be retried");
  }
  function calendarJob(name: string, fetchSource: () => Promise<Harvest>, fullSnapshot: boolean) {
    return { name, run: async () => {
      const harvest = await fetchSource();
      const byId = new Map(harvest.events.map(event => [event.externalId, event]));
      const events = [...byId.values()].filter(e => (!state || e.state === state) && inRegion(region, e.city, e.state));
      skipped += harvest.skipped;
      fetched += events.length;
      const seen = new Set<string>();
      for (const listing of events) {
        places.add(listing.state);
        seen.add(digest(name, listing.externalId));
        if (!store) continue;
        const result = await stageListing(store, listing, now, harvest.holds?.get(listing.externalId));
        if (result === "queued") queued++;
        else if (result === "inactive") inactive++;
        else unchanged++;
      }
      if (store && fullSnapshot && !state) {
        for (const covered of harvest.coverage ?? [window]) {
          withdrawn += await withdrawMissing(store, name, seen, covered.from, covered.to, now, region);
        }
      }
      console.log(name + ": " + events.length + " occurrences, " + harvest.skipped + " excluded" +
        (events.length ? " · " + events[0].title + " (" + events[0].city + ", " + events[0].state + ")" : ""));
    } };
  }
  // Ryvve publishes a statewide feed for each state and DC.
  if (!group || group === "ryvve") {
    for (const code of Object.keys(states).filter(s => !["AS", "GU", "MP", "PR", "VI"].includes(s) && (!state || s === state) && (region === "us" || (region === "west-coast" ? ["CA", "OR", "WA"].includes(s) : s === "CA")))) {
      jobs.push(calendarJob("ryvve-" + code.toLowerCase(), code === "CA" ? california : () => readRyvve(code, window), false));
    }
  }
  for (const club of clubs) {
    if (eventRegions.indexOf(eventRegion(club.region)) > eventRegions.indexOf(region)) continue;
    if (!group || group === club.id || group === "clubs") {
      jobs.push(calendarJob(club.id, () => club.kind === "ical" ? readIcal(club, window) : club.kind === "squarespace" ? readSquarespace(club, window) : readTribe(club, window), true));
    }
  }
  for (const source of flyerPages) {
    if (group && group !== "flyers" && group !== source.id) continue;
    if (state && state !== "CA") continue;
    jobs.push({ name: source.id, run: async () => {
      const urls = await findFlyers(source);
      for (const mediaUrl of urls) {
        if (!store) { tips++; continue; }
        const image = await readOrganizerPdf(mediaUrl);
        const result = await submitTip(store, { url: mediaUrl, sourceName: source.name, images: [image],
          originKey: source.id + "/" + digest(image.toString("base64")), submittedBy: "feed:" + source.id });
        if (result.created) tips++;
      }
      console.log(source.name + ": " + urls.length + " organizer flyers checked");
    } });
  }
  if ((!state || state === "CA") && (!group || group === "clubs" || group === peninsulaFeed)) {
    jobs.push(calendarJob(peninsulaFeed, () => readPeninsula(window), true));
  }
  if (!state || state === "CA") {
    const selected = (id: string) => !group || group === "social" || group === id;
    if (selected(atomSource)) jobs.push({ name: atomSource, run: async () => savePosts(atomSource, await readDaveFlyers(now), 2) });
    for (const gallery of instagramGalleries) {
      if (selected(gallery.id)) jobs.push({ name: gallery.id, run: async () => savePosts(gallery.id, await readInstagramGallery(gallery, now), 2) });
    }
    const name = "organizer-social-links";
    if (selected(name)) jobs.push({ name, run: async () => {
      const { urls, flyers } = await discoverSocialSources(await california(), region);
      if (flyers.length) await savePosts(name, flyers, 2);
      const withFlyer = new Set(flyers.map(f => f.url));
      const cache = store?.collection("eventSocialPreviews");
      const provider = cache?.doc("microlink");
      const retryAt = (await provider?.get())?.get("tryAfter")?.toDate() as Date | undefined;
      if (retryAt && retryAt > now) throw new PreviewDeferred("Public link previews resume at " + retryAt.toISOString());
      const refs = cache && urls.map(url => cache.doc(digest(url)));
      const cached = store && refs?.length ? await store.getAll(...refs) : [];
      const due = urls.map((url, i) => ({ url, checked: cached[i]?.get("checkedAt")?.toMillis() || 0,
        next: cached[i]?.get("tryAfter")?.toMillis() || 0 }))
        .filter(item => !withFlyer.has(item.url) && item.next <= now.getTime())
        .sort((a, b) => a.checked - b.checked).slice(0, 4);
      const errors: string[] = [];
      for (const { url } of due) {
        try {
          const post = await readPostPreview(url);
          if (post) await savePosts(name, [post], 1);
          if (cache) await cache.doc(digest(url)).set({ checkedAt: now, available: Boolean(post),
            tryAfter: new Date(now.getTime() + (post ? 1 : 7) * 86400_000) });
        } catch (error) {
          const message = error instanceof Error ? error.message : "Preview unavailable";
          errors.push(message);
          if (cache) await cache.doc(digest(url)).set({ checkedAt: now, available: false, tryAfter: new Date(now.getTime() + 3 * 3600_000) });
          if (error instanceof FeedHttpError && error.status === 429) {
            const tryAfter = new Date(now.getTime() + Math.max(3 * 3600_000, error.retryAfterMs));
            if (provider) await provider.set({ checkedAt: now, tryAfter });
            throw new PreviewDeferred("Public link previews reached their limit and resume at " + tryAfter.toISOString());
          }
        }
      }
      console.log(name + ": " + urls.length + " organizer permalinks discovered, " + due.length + " due for preview");
      if (errors.length) throw new Error("Public post previews will retry: " + errors.join(", ").slice(0,220));
    } });
    for (const platform of ["instagram", "facebook"] as Platform[]) {
      const name = "public-" + platform, token = process.env.EVENT_SOCIAL_APIFY_TOKEN;
      if (!selected(name) || !token) continue;
      jobs.push({ name, run: async () => {
        if (!store) { console.log(name + ": provider runs start only in write mode"); return; }
        await importPublicAccounts(store, platform, token, now, posts => savePosts(name, posts, 3));
      } });
    }
  }
  if ((!group || group === "meta") && !state) {
    let accounts: Awaited<ReturnType<typeof metaAccounts>> = [];
    try {
      accounts = await metaAccounts(process.env.EVENT_META_ACCOUNTS);
      metaSources = accounts.length;
      if (!metaSources) console.log("Optional Meta Graph connection is unconfigured.");
    }
    catch (error) { jobs.push({ name: "meta-configuration", run: async () => { throw error; } }); }
    for (const account of accounts) {
      jobs.push({ name: metaSourceId(account), run: async () => {
        await savePosts(metaSourceId(account), await readMeta(account, now), 4);
      } });
    }
  }
  const discover = (!state || state === "CA") && (!group || group === "social" || group === "public-instagram-discovery");
  const norCal = (!state || state === "CA") && (!group || group === norCalFeed);
  const norCalOnly = group === norCalFeed;
  if (!jobs.length && !discover && !norCal) throw new Error("No matching source. Check the source name or state filter.");
  const queue = jobs.values();
  const results: Record<string, { status: string; error?: string }> = {};
  async function runJob(job: typeof jobs[number]) {
    try {
      await job.run();
      results[job.name] = { status: "ok" };
    } catch (error) {
      if (error instanceof PreviewDeferred) {
        results[job.name] = { status: "deferred", error: error.message };
        console.warn(job.name + ": " + error.message);
        return;
      }
      failed++;
      const message = error instanceof Error ? error.message : "Source failed";
      results[job.name] = { status: "failed", error: message.slice(0, 300) };
      console.error(job.name + ": " + message);
    }
  }
  async function worker() {
    for (const job of queue) await runJob(job);
  }
  await Promise.all(Array.from({ length: 3 }, () => worker()));
  let discovery = store && discover ? await refreshOrganizers(store, now) : null;
  const socialToken = process.env.EVENT_SOCIAL_APIFY_TOKEN;
  if (store && discovery && socialToken) {
    const tags = discovery.tags;
    const name = "public-instagram-discovery";
    await runJob({ name, run: () => importPublicAccounts(store, "instagram-discovery", socialToken, now, posts => savePosts(name, posts, 3), tags) });
    const fb = "public-facebook-discovery";
    await runJob({ name: fb, run: () => importPublicAccounts(store, "facebook-discovery", socialToken, now, posts => savePosts(fb, posts, 3)) });
  }
  let parsed = 0, parserRetries = 0;
  const reconsidered = store ? await revisitOutsideRegion(store, region, now) : 0;
  if (store && !norCalOnly) {
    // Bound each run. Oldest due work comes first, including expired leases from interrupted jobs.
    const due = await store.collection("eventTips").where("parseDue", ">", new Date(0)).where("parseDue", "<=", new Date()).orderBy("parseDue").limit(100).get();
    for (const doc of due.docs) {
      const result = await processTip(store, doc.id);
      if (result === "retry") parserRetries++;
      else if (result) parsed++;
    }
  }
  if (norCal) await runJob(calendarJob(norCalFeed, async () => {
    const harvest = await readNorCal(window);
    if (store) await checkNorCalVenues(harvest, store, region);
    return harvest;
  }, true));
  const expired = store ? await expireTips(store, now) : 0;
  const reconciledVenueReports = store && (!group || group === "social" || group.startsWith("public-")) ? await reconcilePublicVenues(store) : 0;
  if (store && discovery && parsed) {
    const addedBeforeParsing = discovery.added;
    discovery = await refreshOrganizers(store, now);
    discovery.added += addedBeforeParsing;
  }
  const slot = new Date(now.getTime() - (15 * 60 + 17) * 60_000).toISOString().slice(0, 10);
  const scheduled = store && !norCalOnly && process.env.EVENT_PUBLISH_READY === "due" ? store.collection("eventPublicationDays").doc(slot) : null;
  const dueToPublish = scheduled && !(await scheduled.get()).exists;
  const publication = store && (process.env.EVENT_PUBLISH_READY === "true" || dueToPublish) ? await publishReadyEvents(store, region, norCalOnly ? norCalFeed : undefined) : null;
  failed += publication?.failures || 0;
  if (dueToPublish && scheduled && publication && !failed && !parserRetries) await scheduled.set({ completedAt: new Date(), publication, region });
  const summary = { buildId: process.env.EVENT_BUILD_ID || null, scheduledDay: scheduled ? slot : null, parsed, parserRetries, reconsidered, expired, reconciledVenueReports, publication, discovery, region, sources: Object.keys(results).length, metaSources, failed, occurrences: fetched, states: [...places].sort(), queued, inactive,
    unchanged, withdrawn, tips, skipped, socialPosts };
  console.log(JSON.stringify(summary, null, 2));
  if (store) await store.collection("eventSyncRuns").doc(now.toISOString()).set({ startedAt: now, completedAt: new Date(), ...summary, results });
  if (failed || parserRetries) process.exitCode = 1;
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
