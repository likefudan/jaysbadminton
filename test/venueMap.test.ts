import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { directory } from "../src/worker/directory";
import { tidyDirectory } from "../src/worker/tidy";
import {
  censusSpot,
  drawStreets,
  drawVenueMaps,
  MAP_DAYS,
  venueMapSvg,
  venueMaps,
  whereIs,
} from "../src/worker/venueMap";

const ADDRESS = "48900 Milmont Dr, Fremont, CA 94538";
const SPOT = { lat: 37.46, lon: -121.92 };
const place = (over: Record<string, string> = {}) => ({
  geometry: { coordinates: [SPOT.lon, SPOT.lat] },
  properties: { housenumber: "48900", street: "Milmont Drive", city: "Fremont", postcode: "94538", ...over },
});
const road = (highway: string, dLat = 0) => ({
  type: "way",
  tags: { highway, name: "<script>" },
  geometry: [
    { lat: SPOT.lat + dLat, lon: SPOT.lon - 0.003 },
    { lat: SPOT.lat + dLat, lon: SPOT.lon + 0.003 },
  ],
});

let calls: { url: string; body: string }[] = [];
let places: unknown[];
let streets: () => Response;
let census: unknown[];
beforeEach(async () => {
  calls = [];
  places = [place()];
  census = [];
  streets = () => Response.json({ elements: [road("primary"), road("residential", 0.001)] });
  await directory(env).prepare("DELETE FROM venue_maps").run();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input instanceof Request ? input.url : input);
    calls.push({ url, body: String(init?.body ?? "") });
    if (url.includes("census")) return Response.json({ result: { addressMatches: census } });
    return url.includes("photon") ? Response.json({ features: places }) : streets();
  });
});
afterEach(() => vi.restoreAllMocks());

const row = (address: string) =>
  directory(env)
    .prepare("SELECT * FROM venue_maps WHERE address = ?")
    .bind(address)
    .first<{ svg: string | null; tries: number; next_at: string; asked_on: string }>();

describe("a venue's street map", () => {
  it("is drawn once for an address, by the cron, and is then the same picture for everyone", async () => {
    const db = directory(env);
    // A new address: no map yet, and nobody's page waits for a server.
    expect((await venueMaps(db, [ADDRESS, "", "TBD"])).size).toBe(0);
    expect(calls).toEqual([]);
    await drawVenueMaps(db);
    expect(calls).toHaveLength(2);
    const map = (await venueMaps(db, [ADDRESS, ` ${ADDRESS.toUpperCase()} `])).get(ADDRESS)!;
    expect(map).toMatch(/^\/api\/groups\/venue-map\/[\w-]{20,}\.svg$/);
    expect((await venueMaps(db, [ADDRESS.toLowerCase()])).get(ADDRESS.toLowerCase())).toBe(map);
    const svg = (await venueMapSvg(db, map.match(/([\w-]+)\.svg$/)![1]!))!;
    expect(svg).toContain("© OpenStreetMap");
    expect(svg).not.toContain("script");
    await drawVenueMaps(db);
    expect(calls).toHaveLength(2);
    expect(await db.prepare("SELECT COUNT(*) AS n FROM venue_maps").first("n")).toBe(1);
  });

  it("tries again later, on another server, when one fails or gives only a part", async () => {
    const db = directory(env);
    await venueMaps(db, [ADDRESS]);
    streets = () => new Response("busy", { status: 429 });
    await drawVenueMaps(db);
    const first = calls.at(-1)!.url;
    expect(await row(ADDRESS.toLowerCase())).toMatchObject({ svg: null, tries: 1 });
    // Not due yet.
    await drawVenueMaps(db);
    expect(calls).toHaveLength(2);
    await db.prepare("UPDATE venue_maps SET next_at = '2026-01-01T00:00:00.000Z'").run();
    streets = () => Response.json({ elements: [road("primary")], remark: "runtime error: Query timed out" });
    await drawVenueMaps(db);
    expect(calls.at(-1)!.url).not.toBe(first);
    expect(await row(ADDRESS.toLowerCase())).toMatchObject({ svg: null, tries: 2 });
  });

  it("is of that very house or not at all", async () => {
    expect(await whereIs(ADDRESS)).toEqual(SPOT);
    // One building with several numbers, and the street written the other way.
    places = [place({ housenumber: "48860;48900" })];
    expect(await whereIs(ADDRESS)).toEqual(SPOT);
    places = [place({ housenumber: "746", street: "South Milpitas Boulevard", city: "Milpitas", postcode: "95035" })];
    expect(await whereIs("746 S Milpitas Blvd, Milpitas, CA")).toEqual(SPOT);
    // Another house, another street, another town, or the street alone.
    for (const wrong of <Record<string, string>[]>[
      { housenumber: "48901" },
      { street: "Fremont Boulevard" },
      { city: "Reno", postcode: "89501" },
      { housenumber: "" },
    ]) {
      places = [place(wrong)];
      expect(await whereIs(ADDRESS)).toBeNull();
    }
    // The suite's number is not the house's.
    places = [place({ housenumber: "5" })];
    expect(await whereIs(`${ADDRESS}, Suite 5`)).toBeNull();
    const db = directory(env);
    await venueMaps(db, [ADDRESS]);
    places = [];
    await drawVenueMaps(db);
    const kept = (await row(ADDRESS.toLowerCase()))!;
    expect(kept.svg).toBeNull();
    expect(Date.parse(kept.next_at) - Date.now()).toBeGreaterThan(29 * 86_400_000);
  });

  it("is looked up at the Census Bureau when OpenStreetMap doesn't have a US house", async () => {
    const db = directory(env);
    const old = "44380 Old Warm Springs Blvd, Fremont, CA 94538";
    const match = (matchedAddress: string, over: Record<string, string> = {}) => ({
      matchedAddress,
      coordinates: { x: SPOT.lon, y: SPOT.lat },
      addressComponents: { preQualifier: "OLD", streetName: "WARM SPRINGS", city: "FREMONT", zip: "94538", ...over },
    });
    const right = match("44380 OLD WARM SPRINGS BLVD, FREMONT, CA, 94538");
    places = [];
    census = [right];
    await venueMaps(db, [old]);
    await drawVenueMaps(db);
    expect((await venueMaps(db, [old])).get(old)).toBeTruthy();
    expect(calls.map((c) => new URL(c.url).host.split(".").at(-2))).toEqual(["komoot", "census", "overpass-api"]);
    for (const wrong of [
      match("44381 OLD WARM SPRINGS BLVD, FREMONT, CA, 94538"),
      match("44380 OSGOOD RD, FREMONT, CA, 94538", { preQualifier: "", streetName: "OSGOOD" }),
      match("44380 OLD WARM SPRINGS BLVD, RENO, NV, 89501", { city: "RENO", zip: "89501" }),
    ]) {
      census = [wrong];
      expect(await censusSpot(old)).toBeNull();
    }
    census = [right];
    for (const us of ["Fremont, CA", "Fremont, CA 94538-1234", "Fremont, CA 94538, USA"])
      expect(await censusSpot(`44380 Old Warm Springs Blvd, ${us}`)).toEqual(SPOT);
    // An address elsewhere isn't sent there.
    calls = [];
    expect(await censusSpot("44380 Old Warm Springs Blvd, Fremont, Taipei 105")).toBeNull();
    expect(calls).toEqual([]);
  });

  it("is nothing where there is no street to draw", () => {
    expect(drawStreets(SPOT, [])).toBeNull();
    expect(drawStreets(SPOT, [road("primary", 1)] as never)).toBeNull();
  });

  it("is forgotten when no event has named the address for half a year", async () => {
    const db = directory(env);
    await venueMaps(db, [ADDRESS, "1 Main St, Fremont"]);
    const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
    await db
      .prepare("UPDATE venue_maps SET asked_on = ? WHERE address LIKE '1 %'")
      .bind(ago(MAP_DAYS + 1))
      .run();
    await db
      .prepare("UPDATE venue_maps SET asked_on = ? WHERE address LIKE '48900%'")
      .bind(ago(MAP_DAYS - 1))
      .run();
    await tidyDirectory(db);
    expect(await row("1 main st, fremont")).toBeNull();
    // Named again: kept from today on.
    await venueMaps(db, [ADDRESS]);
    expect((await row(ADDRESS.toLowerCase()))!.asked_on).toBe(ago(0));
  });
});
