import { now } from "./db";
import { randomToken } from "./lib/crypto";

/**
 * The streets around a venue, drawn as the background of the large card on 今天 (Ke Li 2026-12-30: 「街道线」).
 * One picture an address, from OpenStreetMap, whose licence (ODbL) lets it be drawn from and kept as long as
 * it says where it is from: the picture does. A house it doesn't have is looked up at the US Census Bureau
 * (Ke Li 2026-12-30: 「补上」), whose answers are free of rights; Google's may not go with another's map. The
 * address alone goes out, once and from here, so no member's phone ever asks a map company. The website's cron draws what is new, so no page waits for it; until then, and
 * for an address neither knows, the card keeps its court lines.
 */
export const MAP_PATH = "/api/groups/venue-map/";
/** A map is kept this long after the last event that named its address. */
export const MAP_DAYS = 180;
/** Drawn in one turn of the cron (every 15 minutes): the servers asked are run by volunteers. */
const A_TURN = 2;
const LOOK_UP_MS = 8_000;
const STREETS_MS = 30_000;
/** Tried one after the other, an attempt each: either may be busy. */
const STREET_SERVERS = ["https://overpass-api.de/api/interpreter", "https://overpass.private.coffee/api/interpreter"];
const AGENT = { "User-Agent": "RallyBadminton/1.0 (+https://badminton.llmat.dev)" };
const ADDRESS_MAX = 200;

const DAY = 86_400_000;
const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
/** The same place written with other spacing or capitals is the same address. */
export const addressKey = (address: string) => address.trim().toLowerCase().replace(/\s+/g, " ");

/** The map's path for each address that has one, by the address as given. A new address is put down to be drawn. */
export async function venueMaps(db: D1Database, addresses: string[]): Promise<Map<string, string>> {
  // A street address has a number in it; "TBD" or a gym's name alone can't be looked up.
  const keys = new Map(
    addresses.filter((a) => /\d/.test(a) && a.length <= ADDRESS_MAX).map((a) => [a, addressKey(a)] as const),
  );
  const wanted = [...new Set(keys.values())].slice(0, 50);
  const found = new Map<string, string>();
  if (wanted.length === 0) return found;
  const { results } = await db
    .prepare(
      `SELECT address, id, svg IS NOT NULL AS drawn, asked_on FROM venue_maps WHERE address IN (${wanted.map(() => "?").join()})`,
    )
    .bind(...wanted)
    .all<{ address: string; id: string; drawn: number; asked_on: string }>();
  const had = new Map(results.map((r) => [r.address, r]));
  const today = day(Date.now());
  const writes = wanted.flatMap((key) => {
    const row = had.get(key);
    if (!row)
      return db
        .prepare("INSERT OR IGNORE INTO venue_maps (address, id, next_at, asked_on) VALUES (?, ?, ?, ?)")
        .bind(key, randomToken(), now(), today);
    // Once a week is enough to know that it is still in use.
    return row.asked_on < day(Date.now() - 7 * DAY)
      ? db.prepare("UPDATE venue_maps SET asked_on = ? WHERE address = ?").bind(today, key)
      : [];
  });
  if (writes.length > 0) await db.batch(writes);
  for (const [address, key] of keys) {
    const row = had.get(key);
    if (row?.drawn) found.set(address, `${MAP_PATH}${row.id}.svg`);
  }
  return found;
}

export const venueMapSvg = (db: D1Database, id: string) =>
  db.prepare("SELECT svg FROM venue_maps WHERE id = ?").bind(id).first<string>("svg");

/** From the website's cron: the maps still to be drawn, the longest waiting first. */
export async function drawVenueMaps(db: D1Database): Promise<void> {
  const { results } = await db
    .prepare("SELECT address, tries FROM venue_maps WHERE svg IS NULL AND next_at <= ? ORDER BY next_at LIMIT ?")
    .bind(now(), A_TURN)
    .all<{ address: string; tries: number }>();
  for (const { address, tries } of results) {
    let wait: number;
    try {
      const spot = (await whereIs(address)) ?? (await censusSpot(address));
      const svg = spot && drawStreets(spot, await streetsAround(spot, STREET_SERVERS[tries % STREET_SERVERS.length]!));
      if (svg) {
        await db.prepare("UPDATE venue_maps SET svg = ? WHERE address = ?").bind(svg, address).run();
        continue;
      }
      wait = 30 * DAY; // not on the map: someone may have added it by then
    } catch (err) {
      // Every quarter of an hour while each server is tried, then ever more rarely.
      wait = Math.min(DAY, 2 ** Math.max(0, tries - 5) * 900_000);
      console.error("a venue's map failed:", err instanceof Error ? err.message : err);
    }
    await db
      .prepare("UPDATE venue_maps SET tries = tries + 1, next_at = ? WHERE address = ?")
      .bind(new Date(Date.now() + wait).toISOString(), address)
      .run();
  }
}

export interface Spot {
  lat: number;
  lon: number;
}

async function answerOf(url: string, ms: number, init: RequestInit = {}): Promise<unknown> {
  const res = await fetch(url, { ...init, headers: { ...AGENT }, signal: AbortSignal.timeout(ms) });
  if (!res.ok) throw new Error(`${new URL(url).host} answered ${res.status}`);
  return res.json();
}

const STREET_WORDS = new Set(
  "north south east west n s e w street avenue boulevard drive road lane court place parkway expressway highway way circle terrace".split(
    " ",
  ),
);

interface House {
  /** One building may have several numbers: "48860;48890". */
  numbers: string;
  street: string;
  town: (string | undefined)[];
}

/** Whether a server's answer is the very house asked for: a map of the wrong place is worse than none. */
function isThatHouse(address: string, { numbers, street, town }: House): boolean {
  const key = addressKey(address);
  // Fremont Boulevard isn't in "48900 Milmont Dr, Fremont": the street is looked for before the town.
  const line = /^\d/.test(key) ? key.split(",")[0]! : key;
  const written = new Set(line.split(/[\s,.#]+/));
  const has = (w: string) => (/^[\x20-\x7e]+$/.test(w) ? written.has(w) : line.includes(w));
  // "746 S Main St, Suite 5": the house is 746. Where the number isn't first (Taiwan), any of them may be it.
  const asked = new Set(/^\d+/.exec(key) ?? key.match(/\d+/g));
  const house = numbers.split(/[;,]/).some((n) => asked.has(n.match(/\d+/)?.[0] ?? ""));
  // The street's own words, as "S" and "South", "Dr" and "Drive" are written either way; and the same town.
  const words = street.toLowerCase().split(/\s+/).filter(Boolean);
  const own = words.filter((w) => !STREET_WORDS.has(w));
  const named = words.length > 0 && (own.length > 0 ? own : words).every(has);
  const towns = town.filter((s) => !!s) as string[];
  return house && named && (towns.length === 0 || towns.some((s) => key.includes(s.toLowerCase())));
}

/** Where a street address is, or null when OpenStreetMap doesn't have that very house. */
export async function whereIs(address: string): Promise<Spot | null> {
  const json = (await answerOf(
    `https://photon.komoot.io/api/?q=${encodeURIComponent(address)}&limit=5&lang=en`,
    LOOK_UP_MS,
  )) as {
    features?: {
      geometry?: { coordinates?: [number, number] };
      properties?: { housenumber?: string; street?: string; city?: string; postcode?: string };
    }[];
  };
  for (const { geometry, properties: p } of json.features ?? []) {
    const [lon, lat] = geometry?.coordinates ?? [];
    if (typeof lat !== "number" || typeof lon !== "number" || !p?.housenumber || !p.street) continue;
    if (isThatHouse(address, { numbers: p.housenumber, street: p.street, town: [p.city, p.postcode] }))
      return { lat, lon };
  }
  return null;
}

/** "…, Fremont, CA 94538, USA": it ends in a state, as only an address in the US does. */
const IN_THE_US = /\b[a-z]{2}(\s+\d{5}(-\d{4})?)?([,\s]+(usa|us|united states))?$/;

/**
 * Where a US address is by the Census Bureau, which knows what numbers each block of a street has and puts the
 * house in between: up to some 100 m off (tried on known houses), good enough for the streets around it.
 */
export async function censusSpot(address: string): Promise<Spot | null> {
  if (!IN_THE_US.test(addressKey(address))) return null;
  const json = (await answerOf(
    `https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?address=${encodeURIComponent(address)}&benchmark=Public_AR_Current&format=json`,
    LOOK_UP_MS,
  )) as {
    result?: {
      addressMatches?: {
        matchedAddress?: string;
        coordinates?: { x?: number; y?: number };
        addressComponents?: { preQualifier?: string; streetName?: string; city?: string; zip?: string };
      }[];
    };
  };
  for (const { matchedAddress, coordinates: at, addressComponents: c } of json.result?.addressMatches ?? []) {
    if (typeof at?.y !== "number" || typeof at.x !== "number" || !matchedAddress || !c?.streetName) continue;
    const street = `${c.preQualifier ?? ""} ${c.streetName}`;
    if (isThatHouse(address, { numbers: matchedAddress.split(" ")[0]!, street, town: [c.city, c.zip] }))
      return { lat: at.y, lon: at.x };
  }
  return null;
}

type Point = { lat: number; lon: number };
const isRing = (g: (Point | null)[] | undefined) => {
  const [a, b] = [g?.[0], g?.at(-1)];
  return !!a && !!b && g!.length > 3 && a.lat === b.lat && a.lon === b.lon;
};
export interface Way {
  type: string;
  tags?: Record<string, string>;
  geometry?: (Point | null)[];
  members?: { role?: string; geometry?: (Point | null)[] }[];
}

// The picture, in the card's own pixels from its top right corner: the pin stands where the card has room.
const W = 420;
const H = 300;
const PIN = { x: W - 80, y: 74 };
const PX_PER_M = 0.2;
const M_PER_LAT = 110_574;
const mPerLon = (lat: number) => 111_320 * Math.cos((lat * Math.PI) / 180);
/** Around the pin, where houses and water show too; beyond it streets alone, ever fainter. */
const NEAR = { left: 225, top: 0, right: W, bottom: 160 };
const WHOLE = { left: 0, top: 0, right: W, bottom: H };
type Box = typeof NEAR;

const MOTORWAYS = "motorway|trunk";
const MAIN = "primary|secondary|tertiary|motorway_link|trunk_link";
const SMALL = "residential|unclassified|living_street";

async function streetsAround(at: Spot, server: string): Promise<Way[]> {
  const box = (b: Box) =>
    [
      at.lat - (b.bottom - PIN.y) / PX_PER_M / M_PER_LAT,
      at.lon + (b.left - PIN.x) / PX_PER_M / mPerLon(at.lat),
      at.lat - (b.top - PIN.y) / PX_PER_M / M_PER_LAT,
      at.lon + (b.right - PIN.x) / PX_PER_M / mPerLon(at.lat),
    ]
      .map((n) => n.toFixed(5))
      .join();
  const near = box(NEAR);
  const query = `[out:json][timeout:25][maxsize:33554432];(
way[highway~"^(${MOTORWAYS}|${MAIN}|${SMALL})$"](${box(WHOLE)});
way[highway=service](${near});way[building](${near});way[waterway](${near});way[railway=rail](${near});
wr[natural=water](${near});wr[leisure~"^(park|pitch|garden|golf_course)$"](${near}););out tags geom;`;
  const json = (await answerOf(server, STREETS_MS, {
    method: "POST",
    body: new URLSearchParams({ data: query }),
  })) as { elements?: Way[]; remark?: string };
  // Out of time or memory on its side, it still answers 200, with a part of the streets.
  if (json.remark || !json.elements) throw new Error(`${new URL(server).host} gave no whole answer`);
  return json.elements;
}

/**
 * The streets as an SVG in white, see-through, to lie on a card of any look's colour. Null when there is no
 * street to draw. Only numbers of the answer get into it, never a text.
 */
export function drawStreets(at: Spot, ways: Way[]): string | null {
  const d = { motorway: "", main: "", small: "", service: "", building: "", water: "", stream: "", park: "", rail: "" };
  const add = (to: keyof typeof d, points: (Point | null)[] | undefined, box: Box, closed = false) => {
    const xy = (points ?? [])
      .filter((p): p is Point => !!p && Number.isFinite(p.lat) && Number.isFinite(p.lon))
      .map((p) => ({
        x: PIN.x + (p.lon - at.lon) * mPerLon(at.lat) * PX_PER_M,
        y: PIN.y - (p.lat - at.lat) * M_PER_LAT * PX_PER_M,
      }));
    if (xy.length < 2) return;
    const [xs, ys] = [xy.map((p) => p.x), xy.map((p) => p.y)];
    if (Math.max(...xs) < box.left || Math.min(...xs) > box.right) return;
    if (Math.max(...ys) < box.top || Math.min(...ys) > box.bottom) return;
    // Steps from point to point, in tenths of a pixel: a third of the size of whole coordinates.
    let [x, y] = [0, 0];
    let path = "";
    for (const p of xy) {
      const [nx, ny] = [Math.round(p.x * 10), Math.round(p.y * 10)];
      if (path && nx === x && ny === y) continue;
      path += path ? `l${nx - x} ${ny - y}` : `M${nx} ${ny}`;
      [x, y] = [nx, ny];
    }
    d[to] += closed ? `${path}z` : path;
  };
  const is = (kinds: string, kind: string | undefined) => !!kind && kinds.split("|").includes(kind);
  for (const way of ways) {
    const t = way.tags ?? {};
    const outlines =
      way.type === "relation"
        ? // Whole outlines only: a shore in pieces, filled piece by piece, would cover the land.
          (way.members ?? []).filter((m) => m.role !== "inner" && isRing(m.geometry)).map((m) => m.geometry)
        : [way.geometry];
    for (const g of outlines) {
      if (is(MOTORWAYS, t.highway)) add("motorway", g, WHOLE);
      else if (is(MAIN, t.highway)) add("main", g, WHOLE);
      else if (is(SMALL, t.highway)) add("small", g, WHOLE);
      else if (t.highway === "service") add("service", g, NEAR);
      else if (t.building) add("building", g, NEAR, true);
      else if (t.natural === "water") add("water", g, NEAR, true);
      else if (t.waterway) add("stream", g, NEAR);
      else if (t.railway) add("rail", g, NEAR);
      else if (t.leisure) add("park", g, NEAR, true);
    }
  }
  if (!d.motorway && !d.main && !d.small) return null;
  const line = (path: string, width: number, colour = "#fff", opacity = 1) =>
    path && `<path d="${path}" stroke="${colour}" stroke-width="${width * 10}" opacity="${opacity}"/>`;
  const area = (path: string, colour: string, opacity: number) =>
    path && `<path d="${path}" fill="${colour}" stroke="none" opacity="${opacity}"/>`;
  // Drawn once and used twice: faint over the whole card, clear around the pin.
  const streets = `<g id="s">${line(d.small, 1.8)}${line(d.main, 3.4)}</g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W * 10} ${H * 10}" width="${W}" height="${H}" fill="none" stroke-linecap="round" stroke-linejoin="round"><defs><linearGradient id="l"><stop stop-color="#fff" stop-opacity="0"/><stop offset=".3" stop-color="#fff" stop-opacity=".25"/><stop offset=".62" stop-color="#fff"/></linearGradient><radialGradient id="r" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="1" gradientTransform="translate(3480 580) scale(1160 980)"><stop offset=".5" stop-color="#fff"/><stop offset=".72" stop-color="#fff" stop-opacity=".6"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient><mask id="a"><path d="M0 0h${W * 10}v${H * 10}H0z" fill="url(#l)"/></mask><mask id="b"><path d="M0 0h${W * 10}v${H * 10}H0z" fill="url(#r)"/></mask>${streets}</defs><g mask="url(#a)"><g opacity=".22"><use href="#s"/>${line(d.motorway, 5)}</g></g><g mask="url(#b)"><path d="M0 0h${W * 10}v${H * 10}H0z" fill="#fff" opacity=".1"/>${area(d.park, "#c9f2c0", 0.35)}${area(d.water, "#bfe3ff", 0.4)}${area(d.building, "#fff", 0.17)}${line(d.stream, 2, "#bfe3ff", 0.6)}${line(d.rail, 1, "#fff", 0.35)}${line(d.service, 1, "#fff", 0.7)}<use href="#s"/>${line(d.motorway, 5, "#ffe3a0")}</g><g transform="translate(${PIN.x * 10} ${PIN.y * 10}) scale(10.5)" stroke="none"><ellipse rx="5" ry="2" fill="#000" opacity=".27"/><path d="M0 0c-9-11-12-15-12-21a12 12 0 0 1 24 0c0 6-3 10-12 21z" fill="#e5432d" stroke="#fff" stroke-width="1.4"/><circle cy="-21" r="4.4" fill="#fff"/></g><text x="${W * 10 - 180}" y="1200" text-anchor="end" fill="#fff" font-family="system-ui,sans-serif" font-size="80" font-weight="500" opacity=".85">© OpenStreetMap</text></svg>`;
}
