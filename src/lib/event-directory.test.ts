import { expect, it } from "vitest";
import { directoryFields, eventMapLocation } from "./event-directory";

const venue = { address: "120 Lake Avenue", location: "Oakland, CA" };

it("uses the saved pin, including a zero latitude or longitude", () => {
  expect(eventMapLocation({ ...venue, coordinates: { lat: 0, lng: -78.45 } })).toEqual({
    query: "0,-78.45", label: "120 Lake Avenue, Oakland, CA", areaOnly: false,
  });
});

it("falls back to the announced address when a stored coordinate pair is incomplete or invalid", () => {
  for (const point of [{ lng: -122.27 }, { lat: "37.8", lng: -122.27 }, { lat: 91, lng: 0 }, { lat: 0, lng: NaN }]) {
    const { coordinates } = directoryFields({ coordinates: point });
    expect(coordinates).toBeUndefined();
    expect(eventMapLocation({ ...venue, coordinates }).query).toBe("120 Lake Avenue, Oakland, CA");
  }
});

it("keeps a venue's full address when the listing names a nearby city", () => {
  const address = "1021 Monterey-Salinas Hwy, Salinas, CA 93908";
  expect(eventMapLocation({ address, location: "Monterey, CA" })).toEqual({
    query: address, label: address, areaOnly: false,
  });
  expect(eventMapLocation({ address: "", location: address }).areaOnly).toBe(false);
  expect(eventMapLocation({ address: "120 Lake Avenue, Oakland", location: "Oakland, CA" }).query)
    .toBe("120 Lake Avenue, Oakland, CA");
});

it("distinguishes the announced area from an exact venue", () => {
  for (const address of ["", "TBD", "Oakland", "Oakland, CA"]) {
    expect(eventMapLocation({ address, location: "Oakland, CA" })).toEqual({
      query: "Oakland, CA", label: "Oakland, CA", areaOnly: true,
    });
  }
  expect(eventMapLocation({ address: "Oakland, California, USA", location: "" }).areaOnly).toBe(true);
  expect(eventMapLocation({ address: " ", location: "To be announced" }).query).toBe("");
  expect(eventMapLocation({ address: "Online", location: "Oakland, CA" }).query).toBe("");
});
