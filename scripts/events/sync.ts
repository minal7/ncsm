import { parseArgs } from "node:util";
import { Firestore } from "firebase-admin/firestore";
import { states } from "../../src/lib/event-directory";
import { digest } from "../../src/lib/server/events/model";
import { withdrawMissing, stageListing } from "../../src/lib/server/events/stage";
import { expireTips, processTip, submitTip } from "../../src/lib/server/events/tips";
import { eventRegion, eventRegions, inRegion } from "../../src/lib/event-region";
import { findFlyers, flyerPages, readOrganizerPdf } from "./flyer-pages";
import clubs from "./clubs.json";
import { readIcal, readRyvve, readSquarespace, readTribe, type Harvest } from "./feeds";
import { metaAccounts, metaSourceId, readMeta, readSourceImage } from "./meta";
import { peninsulaFeed, readPeninsula } from "./peninsula";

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
  let metaSources = 0;
  function add(name: string, fetchSource: () => Promise<Harvest>, fullSnapshot: boolean) {
    jobs.push({ name, run: async () => {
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
        const result = await stageListing(store, listing, now);
        if (result === "queued") queued++;
        else if (result === "inactive") inactive++;
        else unchanged++;
      }
      if (store && fullSnapshot && !state) {
        withdrawn += await withdrawMissing(store, name, seen, window.from, window.to, now, region);
      }
      console.log(name + ": " + events.length + " occurrences, " + harvest.skipped + " excluded" +
        (events.length ? " · " + events[0].title + " (" + events[0].city + ", " + events[0].state + ")" : ""));
    } });
  }
  // Ryvve publishes a statewide feed for each state and DC.
  if (!group || group === "ryvve") {
    for (const code of Object.keys(states).filter(s => !["AS", "GU", "MP", "PR", "VI"].includes(s) && (!state || s === state) && (region === "us" || (region === "west-coast" ? ["CA", "OR", "WA"].includes(s) : s === "CA")))) {
      add("ryvve-" + code.toLowerCase(), () => readRyvve(code, window), false);
    }
  }
  for (const club of clubs) {
    if (eventRegions.indexOf(eventRegion(club.region)) > eventRegions.indexOf(region)) continue;
    if (!group || group === club.id || group === "clubs") {
      add(club.id, () => club.kind === "ical" ? readIcal(club, window) : club.kind === "squarespace" ? readSquarespace(club, window) : readTribe(club, window), true);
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
    add(peninsulaFeed, () => readPeninsula(window), true);
  }
  if ((!group || group === "meta") && !state) {
    let accounts: Awaited<ReturnType<typeof metaAccounts>> = [];
    try {
      accounts = await metaAccounts(process.env.EVENT_META_ACCOUNTS);
      metaSources = accounts.length;
      if (!metaSources) console.log("Meta imports are waiting for an authorized account.");
    }
    catch (error) { jobs.push({ name: "meta-configuration", run: async () => { throw error; } }); }
    for (const account of accounts) {
      jobs.push({ name: metaSourceId(account), run: async () => {
        const leads = await readMeta(account, now);
        let unavailable = 0;
        for (const lead of leads) {
          if (!store) { tips++; continue; }
          const prior = await store.collection("eventTips").doc(digest(lead.url)).get();
          const sourceVersion = digest(lead.notes, ...lead.imageUrls.map(raw => new URL(raw).pathname));
          if (prior.get("sourceVersion") === sourceVersion) continue;
          let images: Buffer[];
          try { images = await Promise.all(lead.imageUrls.map(raw => readSourceImage(raw))); }
          catch { unavailable++; continue; }
          if ((await submitTip(store, { ...lead, images, sourceVersion })).created) tips++;
        }
        console.log(account.name + ": " + leads.length + " recent posts checked");
        if (unavailable) throw new Error(unavailable + " posts had unavailable media and will be retried");
      } });
    }
  }
  if (!jobs.length) throw new Error("No matching source. Check the source name, state filter or Meta account configuration.");
  const queue = jobs.values();
  const results: Record<string, { status: string; error?: string }> = {};
  async function worker() {
    for (const job of queue) {
      try {
        await job.run();
        results[job.name] = { status: "ok" };
      } catch (error) {
        failed++;
        const message = error instanceof Error ? error.message : "Source failed";
        results[job.name] = { status: "failed", error: message.slice(0, 300) };
        console.error(job.name + ": " + message);
      }
    }
  }
  await Promise.all(Array.from({ length: 3 }, () => worker()));
  let parsed = 0, parserRetries = 0;
  if (store) {
    // Bound each run. Oldest due work comes first, including expired leases from interrupted jobs.
    const due = await store.collection("eventTips").where("parseDue", ">", new Date(0)).where("parseDue", "<=", new Date()).orderBy("parseDue").limit(100).get();
    for (const doc of due.docs) {
      const result = await processTip(store, doc.id);
      if (result === "retry") parserRetries++;
      else if (result) parsed++;
    }
  }
  const expired = store ? await expireTips(store, now) : 0;
  const summary = { parsed, parserRetries, expired, region, sources: jobs.length, metaSources, failed, occurrences: fetched, states: [...places].sort(), queued, inactive,
    unchanged, withdrawn, tips, skipped };
  console.log(JSON.stringify(summary, null, 2));
  if (store) await store.collection("eventSyncRuns").doc(now.toISOString()).set({ startedAt: now, completedAt: new Date(), ...summary, results });
  if (failed || parserRetries) process.exitCode = 1;
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
