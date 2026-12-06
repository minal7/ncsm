import { randomUUID } from "node:crypto";
import { Firestore } from "firebase-admin/firestore";
import { expect, it, vi } from "vitest";
import type { Listing } from "../../src/lib/server/events/model";
import { importPublicAccounts } from "./account-posts";
import { refreshOrganizers } from "./organizer-discovery";
import { publishReadyEvents } from "./publish";
import clubs from "./clubs.json";

it.skipIf(!process.env.FIRESTORE_EMULATOR_HOST)("discovers local hosts, resumes a paid discovery scan, and publishes the same occurrence once", async () => {
  const db = new Firestore({ projectId: "demo-ncsm-" + randomUUID().slice(0, 8) });
  const now = new Date(), date = now.toISOString().slice(0, 10);
  const listing: Listing = { feed: "reviewed", externalId: "social-source", source: { name: "Bay Area club", url: "https://www.instagram.com/p/testFlyer" },
    title: "New Year's Car Meet", city: "Oakland", state: "CA", address: "12 Lake Ave", date: "2098-01-01T19:00:00.000Z",
    endDate: "2098-01-01T21:00:00.000Z", timePrecision: "time", timeZone: "America/Los_Angeles", organizer: "East Bay Meet Club",
    priority: 30, category: "meetup", description: "", status: "scheduled" };
  const run = db.collection("eventSocialRuns").doc(date + "-instagram");
  const discovery = db.collection("eventSocialRuns").doc(date + "-instagram-discovery");
  const tip = db.collection("eventTips").doc("a".repeat(64));
  try {
    await Promise.all(clubs.filter(c => c.region === "bay-area").map(c => db.collection("eventOrganizerClubLinks").doc(c.id).set({ checkedAt: now, profiles: [] })));
    await tip.set({ listing, url: listing.source.url, revision: "r1", postedAt: now, kind: "flyer", sourceRank: 3, parseState: "ready", status: "pending", notes: "Hosted by @eastbaymeetclub" });
    expect(await refreshOrganizers(db, now)).toMatchObject({ added: 1, instagram: 1 });
    expect(await refreshOrganizers(db, now)).toMatchObject({ added: 0 });
    await run.set({ complete: true, platform: "instagram", reservedAt: now, runId: "legacyRun001" });
    let starts = 0;
    vi.stubGlobal("fetch", async (input: string, init?: RequestInit) => {
      const url = new URL(input);
      if (init?.method === "POST") {
        starts++;
        expect(Number(url.searchParams.get("maxTotalChargeUsd"))).toBe(0.02);
        expect(JSON.parse(String(init.body)).directUrls).toContain("https://www.instagram.com/eastbaymeetclub/");
        return Response.json({ data: { id: "newDiscoveryRun01" } });
      }
      if (url.pathname.includes("/actor-runs/")) return Response.json({ data: { status: "SUCCEEDED", defaultDatasetId: "datasetExample01", usageTotalUsd: 0.03 } });
      if (url.pathname.includes("/datasets/")) return Response.json([]);
      throw new Error("Unexpected provider call");
    });
    await importPublicAccounts(db, "instagram-discovery", "test", now, async () => {});
    expect(starts).toBe(0);
    await importPublicAccounts(db, "instagram", "test", now, async () => {});
    expect((await run.get()).get("actualChargeUsd")).toBe(0.03);
    await expect(importPublicAccounts(db, "instagram-discovery", "test", now, async () => { throw new Error("interrupted"); })).rejects.toThrow("interrupted");
    await importPublicAccounts(db, "instagram-discovery", "test", now, async () => {});
    await importPublicAccounts(db, "instagram-discovery", "test", now, async () => {});
    expect(starts).toBe(1);
    expect((await discovery.get()).get("plan.accounts")).toEqual(["eastbaymeetclub"]);
    expect(await publishReadyEvents(db, "bay-area")).toMatchObject({ events: 1, reports: 1, failures: 0 });
    expect(await publishReadyEvents(db, "bay-area")).toMatchObject({ events: 0, reports: 0 });
    const live = await db.collection("events").where("directoryPublished", "==", true).get();
    expect(live.docs.map(doc => doc.get("title"))).toEqual([listing.title]);
  } finally { vi.unstubAllGlobals(); await db.terminate(); }
}, 30_000);
