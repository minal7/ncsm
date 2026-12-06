import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GET } from "./route";

const types = new Map([
  ["car", { id: 2, models: ["Civic"], makes: ["Honda", "Toyota"] }],
  ["truck", { id: 3, models: ["Ridgeline"], makes: ["Ford", "Honda"] }],
  ["multipurpose passenger vehicle (mpv)", { id: 7, models: ["CR-V"], makes: ["Honda", "Chevrolet"] }],
]);

function call(query: string) {
  return GET(new NextRequest(`https://ncsm.test/api/vehicles?${query}`));
}

function stubCatalog() {
  const lookup = vi.fn(async (input: string) => {
    const url = new URL(input);
    const path = decodeURIComponent(url.pathname);
    if (url.hostname === "www.fueleconomy.gov") {
      return Response.json({ menuItem: url.searchParams.get("make") === "Honda" ? [{ text: "Civic" }] : [] });
    }
    if (url.hostname === "api.nhtsa.gov") {
      return Response.json({ results: [{ model: "Gold Wing" }, { model: "Civic" }] });
    }

    const category = types.get(path.split("/").at(-1) ?? "");
    if (!category) throw new Error(`Missing automotive type filter: ${path}`);
    if (path.includes("/GetMakesForVehicleType/")) {
      return Response.json({ Results: category.makes.map((name, index) => ({ MakeId: index + 1, MakeName: name })) });
    }
    if (!path.includes("/make/Honda/") && !path.includes("/makeId/474/")) {
      return Response.json({ Results: [] });
    }
    const names = path.includes("/modelyear/") && category.id !== 2 ? [] : category.models;
    return Response.json({
      Results: [
        ...names.map((name, index) => ({
          Make_Name: "HONDA", Model_ID: category.id * 100 + index, Model_Name: name, VehicleTypeId: category.id,
        })),
        { Make_Name: "HONDA", Model_ID: 90, Model_Name: "Gold Wing", VehicleTypeId: 1 },
      ],
    });
  });
  vi.stubGlobal("fetch", lookup);
  return lookup;
}

afterEach(() => vi.unstubAllGlobals());

describe("automotive vehicle catalog", () => {
  it("offers the broad automotive make list with popular makes in alphabetical order", async () => {
    stubCatalog();
    const response = await call("kind=makes&year=1967");

    expect(response.status).toBe(200);
    const { results, popular } = await response.json() as { results: string[]; popular: string[] };
    expect(popular).toEqual([...popular].sort((a, b) => a.localeCompare(b, "en")));
    expect(popular).toEqual(expect.arrayContaining(["Chevrolet", "Ford", "Honda", "Toyota"]));
    expect(results.slice(0, popular.length)).toEqual(popular);
    expect(results).toEqual(expect.arrayContaining(["Autozam", "Pagani", "TVR", "Vauxhall"]));
    expect(results).not.toContain("Harley-Davidson");
    expect(results).not.toContain("Yamaha");
  });

  it("keeps the wider model list and identifies confirmed model-year matches", async () => {
    stubCatalog();
    const response = await call("kind=models&make=Honda&year=2022");

    expect(response.status).toBe(200);
    const { results, yearMatches } = await response.json();
    expect(yearMatches).toEqual(["Civic"]);
    expect(results[0]).toBe("Civic");
    expect(results).toEqual(expect.arrayContaining(["CR-V", "Ridgeline"]));
  });

  it("excludes motorcycles from the unknown-year, classic, and legacy make ID lists", async () => {
    stubCatalog();
    const [unknown, classic, legacy] = await Promise.all([
      call("kind=models&make=Honda&year=unknown"),
      call("kind=models&make=Honda&year=1976"),
      call("kind=models&makeId=474&year=2022"),
    ]);

    for (const response of [unknown, classic]) {
      const { results, yearMatches } = await response.json() as { results: string[]; yearMatches?: string[] };
      expect(results).toEqual(expect.arrayContaining(["Civic", "CR-V", "Ridgeline"]));
      expect(results.filter((name) => /^(Gold Wing|C50|ATC185S|RS125R|TLM240R)$/i.test(name))).toEqual([]);
      if (response === classic) expect(yearMatches).toEqual(["Civic"]);
    }
    expect(await legacy.json()).toMatchObject({ results: [{ id: 200, name: "Civic" }] });
  });

  it("includes Pagani Zonda and places verified 1999 models first", async () => {
    stubCatalog();
    const [dated, unknown] = await Promise.all([
      call("kind=models&make=Pagani&year=1999"),
      call("kind=models&make=Pagani&year=unknown"),
    ]);

    expect(await dated.json()).toMatchObject({ yearMatches: ["Zonda", "Zonda C12"] });
    expect(await unknown.json()).toMatchObject({
      results: expect.arrayContaining(["Zonda", "Zonda Cinque", "Huayra", "Utopia"]),
    });
  });

  it("offers cars from UK registrations without inferring model years when upstream is unavailable", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("Catalog request failed")));
    const response = await call("kind=models&make=TVR&year=2001");

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      results: expect.arrayContaining(["Cerbera", "Chimaera", "Tuscan"]),
      yearMatches: [],
    });
  });
});
