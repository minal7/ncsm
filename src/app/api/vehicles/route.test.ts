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
      return Response.json({ menuItem: [{ text: "Civic" }] });
    }
    if (url.hostname === "api.nhtsa.gov") {
      return Response.json({ results: [{ model: "Gold Wing" }, { model: "Civic" }] });
    }

    const category = types.get(path.split("/").at(-1) ?? "");
    if (!category) throw new Error(`Missing automotive type filter: ${path}`);
    if (path.includes("/GetMakesForVehicleType/")) {
      return Response.json({ Results: category.makes.map((name, index) => ({ MakeId: index + 1, MakeName: name })) });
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
  it("keeps the broad automotive make list even with a model year", async () => {
    stubCatalog();
    const response = await call("kind=makes&year=1967");

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      results: ["Toyota", "Ford", "Honda", "Chevrolet"],
      popular: ["Toyota", "Ford", "Honda", "Chevrolet"],
    });
  });

  it("keeps the wider model list and identifies confirmed model-year matches", async () => {
    stubCatalog();
    const response = await call("kind=models&make=Honda&year=2022");

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      results: ["Civic", "CR-V", "Ridgeline"],
      yearMatches: ["Civic"],
    });
  });

  it("excludes motorcycles from the unknown-year, classic, and legacy make ID lists", async () => {
    stubCatalog();
    const [unknown, classic, legacy] = await Promise.all([
      call("kind=models&make=Honda&year=unknown"),
      call("kind=models&make=Honda&year=1976"),
      call("kind=models&makeId=474&year=2022"),
    ]);

    expect(await unknown.json()).toEqual({ results: ["Civic", "CR-V", "Ridgeline"] });
    expect(await classic.json()).toMatchObject({ results: ["Civic", "CR-V", "Ridgeline"], yearMatches: ["Civic"] });
    expect(await legacy.json()).toMatchObject({ results: [{ id: 200, name: "Civic" }] });
  });
});
