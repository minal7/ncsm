import { describe, expect, it } from "vitest";
import {
  displayMakeName,
  isUnknownModelYear,
  parseModelYear,
  popularFirst,
  sortedNames,
} from "@/lib/vehicle-catalog";

describe("vehicle catalog helpers", () => {
  it("puts returned popular makes first and exposes exactly those featured names", () => {
    expect(popularFirst(["Volvo", "FORD", "Toyota", "Audi", "Volvo", "Mercedes Benz", "MERCEDES-BENZ"])).toEqual({
      results: ["Audi", "Ford", "Mercedes-Benz", "Toyota", "Volvo"],
      popular: ["Audi", "Ford", "Mercedes-Benz", "Toyota"],
    });
  });

  it("normalizes provider casing and deduplicates model names", () => {
    expect(displayMakeName("MERCEDES-BENZ")).toBe("Mercedes-Benz");
    expect(displayMakeName("GMC")).toBe("GMC");
    expect(displayMakeName("McLaren")).toBe("McLaren");
    expect(sortedNames(["Civic", "accord", "Civic", " Accord "])).toEqual([
      "accord",
      "Civic",
    ]);
  });

  it("accepts explicit unknown years but rejects malformed years", () => {
    expect(isUnknownModelYear(" UNKNOWN ")).toBe(true);
    expect(parseModelYear("2020")).toBe(2020);
    expect(parseModelYear("1983")).toBe(1983);
    expect(parseModelYear("202")).toBeNull();
  });
});
