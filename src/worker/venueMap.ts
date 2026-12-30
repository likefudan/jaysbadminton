import { getSettings, now } from "./db";
import type { Env } from "./env";
import { randomToken } from "./lib/crypto";

/**
 * The town around a venue, drawn as the background of the event's large card (Ke Li 2026-12-30: 「街道线」).
 * One picture an address, from OpenStreetMap, whose licence (ODbL) lets it be drawn from and kept as long as
 * it says where it is from: the picture does. A house it doesn't have is looked up at the US Census Bureau
 * (Ke Li 2026-12-30: 「补上」), whose answers are free of rights; Google's may not go with another's map. The
 * address alone goes out, once and from here, so no member's phone ever asks a map company. The Bay Area's roads
 * are a file of the website's own (scripts/bay-map.py), as the public map servers are often too busy; only for a
 * venue elsewhere is one of them asked. The website's cron draws what is new, so no page waits for it; until
 * then, and for an address neither knows, the card keeps its court lines.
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

/**
 * 活动地图: off until the Owner or an admin turns it on in 设置 (Ke Li 2026-12-30: 「群设置里一个开关」). Off, the
 * cards keep their court lines and the group's addresses are not looked up. Only on the website of all groups.
 */
export const venueMapsOn = async (env: Env): Promise<boolean> =>
  !!env.VENUE_MAP && (await getSettings(env.DB, ["venue_maps_on"])).venue_maps_on === "1";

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
export async function drawVenueMaps(db: D1Database, assets: Pick<Fetcher, "fetch">): Promise<void> {
  const { results } = await db
    .prepare("SELECT address, tries FROM venue_maps WHERE svg IS NULL AND next_at <= ? ORDER BY next_at LIMIT ?")
    .bind(now(), A_TURN)
    .all<{ address: string; tries: number }>();
  let area: AreaMap | undefined;
  for (const { address, tries } of results) {
    let wait: number;
    try {
      const spot = await spotOf(address);
      let sheet: Sheet | null = null;
      if (spot) {
        area ??= await bayArea(assets);
        const server = STREET_SERVERS[tries % STREET_SERVERS.length]!;
        sheet = sheetFrom(area, spot) ?? sheetOf(await waysAround(spot, server), spot);
      }
      const svg = sheet && drawMap(sheet);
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

/** Any host does: the binding looks at the path alone. */
async function bayArea(assets: Pick<Fetcher, "fetch">): Promise<AreaMap> {
  const res = await assets.fetch(new Request(`https://assets.local${AREA}`));
  if (!res.ok) throw new Error(`the Bay Area's map answered ${res.status}`);
  return res.json();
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

/** By either; one that doesn't answer is no matter when the other knows the house. */
export async function spotOf(address: string): Promise<Spot | null> {
  let failed: unknown;
  const osm = await whereIs(address).catch((err) => {
    failed = err;
    return null;
  });
  const spot = osm ?? (await censusSpot(address));
  if (!spot && failed) throw failed;
  return spot;
}

// The picture, in the card's own pixels from its top right corner: the pin stands where the card has room, about
// eight kilometres of the town around it, so that the freeways and the bay tell where it is (Ke Li 2026-12-30:
// 「3 远」).
const W = 420;
const H = 300;
const PIN = { x: W - 84, y: 78 };
const PX_PER_M = 0.027;
const M_PER_LAT = 110_574;
const mPerLon = (lat: number) => 111_320 * Math.cos((lat * Math.PI) / 180);
/** What shows: the rest of the card is its words. The masks below fade out towards its edges. */
const SHOWN = { left: 205, top: 0, right: W, bottom: 145 };

type Xy = [x: number, y: number];
/** What a map is drawn from, in the picture's pixels. */
export interface Sheet {
  /** Freeways with their number, "" for none. */
  freeways: { ref: string; line: Xy[] }[];
  main: Xy[][];
  smaller: Xy[][];
  ramps: Xy[][];
  rivers: Xy[][];
  water: Xy[][];
  parks: Xy[][];
  towns: { name: string; at: Xy }[];
}

/** scripts/bay-map.py: lines and outlines as whole steps from the south-west corner, each point from the last. */
export interface AreaMap {
  south: number;
  west: number;
  north: number;
  east: number;
  cell: number;
  step: number;
  cells: Record<
    string,
    Partial<Record<"p" | "t" | "l" | "s" | "w" | "k", number[][]>> & {
      m?: [ref: string, line: number[]][];
      c?: [name: string, x: number, y: number][];
    }
  >;
}
const AREA = "/map/bay-area.json";

const project = (at: Spot, { lat, lon }: Spot): Xy => [
  PIN.x + (lon - at.lon) * mPerLon(at.lat) * PX_PER_M,
  PIN.y - (lat - at.lat) * M_PER_LAT * PX_PER_M,
];
/** The corners of what shows, as places. */
function shown(at: Spot) {
  const lat = (y: number) => at.lat - (y - PIN.y) / PX_PER_M / M_PER_LAT;
  const lon = (x: number) => at.lon + (x - PIN.x) / PX_PER_M / mPerLon(at.lat);
  return { south: lat(SHOWN.bottom), west: lon(SHOWN.left), north: lat(SHOWN.top), east: lon(SHOWN.right) };
}

/** From the website's own file; null where the map would reach past its edge. */
export function sheetFrom(area: AreaMap, at: Spot): Sheet | null {
  const box = shown(at);
  if (box.south < area.south || box.west < area.west || box.north > area.north || box.east > area.east) return null;
  const spot = (x: number, y: number) =>
    project(at, { lat: area.south + y * area.step, lon: area.west + x * area.step });
  const line = (steps: number[]): Xy[] => {
    const points: Xy[] = [];
    let [x, y] = [0, 0];
    for (let i = 0; i + 1 < steps.length; i += 2) {
      x += steps[i]!;
      y += steps[i + 1]!;
      points.push(spot(x, y));
    }
    return points;
  };
  const sheet: Sheet = { freeways: [], main: [], smaller: [], ramps: [], rivers: [], water: [], parks: [], towns: [] };
  const cell = (deg: number, from: number) => Math.floor((deg - from) / area.cell);
  for (let r = cell(box.south, area.south); r <= cell(box.north, area.south); r++)
    for (let c = cell(box.west, area.west); c <= cell(box.east, area.west); c++) {
      const of = area.cells[`${r},${c}`];
      if (!of) continue;
      for (const [ref, steps] of of.m ?? []) sheet.freeways.push({ ref, line: line(steps) });
      for (const [name, x, y] of of.c ?? []) sheet.towns.push({ name, at: spot(x, y) });
      sheet.main.push(...(of.p ?? []).map(line));
      sheet.smaller.push(...(of.t ?? []).map(line));
      sheet.ramps.push(...(of.l ?? []).map(line));
      sheet.rivers.push(...(of.s ?? []).map(line));
      sheet.water.push(...(of.w ?? []).map(line));
      sheet.parks.push(...(of.k ?? []).map(line));
    }
  return sheet;
}

type Geometry = (Spot | null)[];
export interface Way {
  type: string;
  tags?: Record<string, string>;
  geometry?: Geometry;
  members?: { role?: string; geometry?: Geometry }[];
}

async function waysAround(at: Spot, server: string): Promise<Way[]> {
  const { south, west, north, east } = shown(at);
  const box = [south, west, north, east].map((n) => n.toFixed(4)).join();
  const query = `[out:json][timeout:25][maxsize:33554432];(
way[highway~"^(motorway|trunk|primary|secondary|tertiary|motorway_link|trunk_link)$"](${box});
way[waterway~"^(river|canal)$"](${box});wr[natural=water](${box});wr[leisure~"^(park|golf_course|nature_reserve)$"](${box}););out geom;`;
  const json = (await answerOf(server, STREETS_MS, {
    method: "POST",
    body: new URLSearchParams({ data: query }),
  })) as { elements?: Way[]; remark?: string };
  // Out of time or memory on its side, it still answers 200, with a part of the streets.
  if (json.remark || !json.elements) throw new Error(`${new URL(server).host} gave no whole answer`);
  return json.elements;
}

/** The whole outlines a relation's pieces make; a shore with a piece missing would cover the land. */
function outlines(pieces: Spot[][]): Spot[][] {
  const key = (p: Spot) => `${p.lat},${p.lon}`;
  const left = pieces.filter((p) => p.length > 1);
  const whole: Spot[][] = [];
  for (let line = left.pop(); line; line = left.pop()) {
    for (;;) {
      const end = key(line.at(-1)!);
      if (end === key(line[0]!)) break;
      const i = left.findIndex((p) => key(p[0]!) === end || key(p.at(-1)!) === end);
      if (i < 0) break;
      const [next] = left.splice(i, 1);
      line = [...line, ...(key(next![0]!) === end ? next! : [...next!].reverse()).slice(1)];
    }
    if (line.length > 3 && key(line[0]!) === key(line.at(-1)!)) whole.push(line);
  }
  return whole;
}

/** From a map server's answer, elsewhere in the world. */
export function sheetOf(ways: Way[], at: Spot): Sheet {
  const sheet: Sheet = { freeways: [], main: [], smaller: [], ramps: [], rivers: [], water: [], parks: [], towns: [] };
  const real = (g: Geometry | undefined) =>
    (g ?? []).filter((p): p is Spot => !!p && Number.isFinite(p.lat) && Number.isFinite(p.lon));
  for (const way of ways) {
    const t = way.tags ?? {};
    const line = real(way.geometry).map((p) => project(at, p));
    const road = t.highway;
    if (road === "motorway" || road === "trunk")
      sheet.freeways.push({ ref: /^(?:[A-Z]{1,3}[ -])?(\d{1,4})$/.exec(t.ref?.split(";")[0] ?? "")?.[1] ?? "", line });
    else if (road === "primary" || road === "secondary") sheet.main.push(line);
    else if (road === "tertiary") sheet.smaller.push(line);
    else if (road) sheet.ramps.push(line);
    else if (t.waterway) sheet.rivers.push(line);
    else if (t.natural === "water" || t.leisure) {
      const pieces =
        way.type === "relation"
          ? (way.members ?? []).filter((m) => m.role !== "inner").map((m) => real(m.geometry))
          : [real(way.geometry)];
      for (const ring of outlines(pieces)) sheet[t.leisure ? "parks" : "water"].push(ring.map((p) => project(at, p)));
    }
  }
  return sheet;
}

/** Whether what lies between two points may show. */
const shows = (a: Xy, b: Xy) =>
  Math.max(a[0], b[0]) > SHOWN.left &&
  Math.min(a[0], b[0]) < SHOWN.right &&
  Math.max(a[1], b[1]) > SHOWN.top &&
  Math.min(a[1], b[1]) < SHOWN.bottom;

/** A path in tenths of a pixel, by steps from point to point: a third of the size of whole coordinates. */
function pathOf(points: Xy[], end = ""): string {
  let path = "";
  let [x, y] = [0, 0];
  points.forEach((p, i) => {
    const [nx, ny] = [Math.round(p[0] * 10), Math.round(p[1] * 10)];
    // Closer than half a pixel to the last one, it says nothing; the end of a line stays where it meets the next.
    if (path && Math.hypot(nx - x, ny - y) < 5 && (i < points.length - 1 || (nx === x && ny === y))) return;
    path += path ? `l${nx - x} ${ny - y}` : `M${nx} ${ny}`;
    [x, y] = [nx, ny];
  });
  return path.includes("l") ? path + end : "";
}

const lines = (all: Xy[][]) =>
  all
    .map((points) => {
      let path = "";
      let run: Xy[] = [];
      for (const [i, p] of points.entries()) {
        if (i > 0 && !shows(points[i - 1]!, p)) {
          path += pathOf(run);
          run = [];
        }
        run.push(p);
      }
      return path + pathOf(run);
    })
    .join("");

const areas = (all: Xy[][]) =>
  all
    .filter((ring) => {
      const [xs, ys] = [ring.map((p) => p[0]), ring.map((p) => p[1])];
      const [a, b]: Xy[] = [
        [Math.min(...xs), Math.min(...ys)],
        [Math.max(...xs), Math.max(...ys)],
      ];
      // A pond of three pixels is a speck.
      return shows(a!, b!) && (b![0] - a![0]) * (b![1] - a![1]) > 14;
    })
    .map((ring) => pathOf(ring, "z"))
    .join("");

/** Above it are the card's status, deadline and icons. */
const LABELS_FROM = 42;

/** The freeways' numbers and the towns' names, where none covers another, the pin or the card's words. */
function labels({ freeways, towns }: Sheet): string {
  const taken: [x: number, y: number, r: number][] = [[PIN.x, PIN.y - 12, 26]];
  const free = (x: number, y: number, r: number) =>
    taken.every(([tx, ty, tr]) => Math.hypot(x - tx, (y - ty) * 1.4) > r + tr);
  const near = ([x, y]: Xy) => Math.hypot(x - PIN.x, y - PIN.y);
  const byRef = new Map<string, Xy[]>();
  for (const { ref, line } of freeways) {
    if (!/^\d{1,4}$/.test(ref)) continue;
    const points = byRef.get(ref) ?? [];
    byRef.set(ref, points);
    // Every few pixels along it: a straight stretch has points at its ends alone.
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [line[i - 1]!, line[i]!];
      if (!shows(a, b)) continue;
      const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4) || 1;
      for (let j = 0; j < n; j++) points.push([a[0] + ((b[0] - a[0]) * j) / n, a[1] + ((b[1] - a[1]) * j) / n]);
    }
  }
  let drawn = "";
  const px = (n: number) => Math.round(n * 10);
  for (const [ref, points] of [...byRef].sort((a, b) => b[1].length - a[1].length)) {
    const spots = points.filter(
      ([x, y]) => x > (y > 84 ? 292 : 240) && x < 402 && y > LABELS_FROM && y < 110 && free(x, y, 14),
    );
    // On the narrowest phones the day's name reaches to 292.
    const clear = spots.filter(([x]) => x > 292);
    const best = clear.length > 0 ? clear : spots;
    const at = best.sort((a, b) => near(a) - near(b))[Math.floor(best.length * 0.35)];
    if (!at) continue;
    const width = ref.length * 5.6 + 8;
    taken.push([at[0], at[1], 16]);
    drawn += `<rect x="${px(at[0] - width / 2)}" y="${px(at[1] - 6.5)}" width="${px(width)}" height="130" rx="40" fill="#ffc86b" stroke="#1a1d24" stroke-width="16"/><text x="${px(at[0])}" y="${px(at[1] + 3.3)}" fill="#1a1d24" font-size="92" font-weight="700">${ref}</text>`;
  }
  for (const { name, at } of towns) {
    const [x, y] = at;
    const half = name.length * 2.5;
    if (!/^[\p{L} .'’-]{2,24}$/u.test(name)) continue;
    if (x - half < (y > 84 ? 285 : 225) || x + half > 410 || y < LABELS_FROM || y > 110 || !free(x, y, half * 0.75 + 4))
      continue;
    taken.push([x, y, half * 0.75]);
    drawn += `<text x="${px(x)}" y="${px(y + 3)}" fill="#fff" stroke="#14171d" stroke-opacity=".7" stroke-width="24" paint-order="stroke" font-size="90" font-weight="600" opacity=".88">${name}</text>`;
  }
  return drawn;
}

/**
 * The town by night around the venue (Ke Li 2026-12-30: 「A好看一些，但是zoom out一些」): freeways lit up with
 * their numbers, water, parks and the larger streets, see-through, to lie on a card of any look's colour. Null
 * when there is no street to draw.
 */
export function drawMap(sheet: Sheet): string | null {
  const [freeways, main, smaller] = [lines(sheet.freeways.map((f) => f.line)), lines(sheet.main), lines(sheet.smaller)];
  if (!freeways && !main && !smaller) return null;
  const line = (path: string, width: number, colour: string, opacity: number) =>
    path && `<path d="${path}" stroke="${colour}" stroke-width="${width}" opacity="${opacity}"/>`;
  const area = (path: string, colour: string, opacity: number) =>
    path && `<path d="${path}" fill="${colour}" stroke="none" opacity="${opacity}"/>`;
  const all = `<path d="M0 0h${W * 10}v${H * 10}H0z"`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W * 10} ${H * 10}" width="${W}" height="${H}" fill="none" stroke-linecap="round" stroke-linejoin="round" font-family="system-ui,-apple-system,sans-serif"><defs><linearGradient id="x"><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset=".72" stop-color="#fff"/></linearGradient><linearGradient id="y" x2="0" y2="1"><stop offset=".32" stop-color="#fff"/><stop offset=".47" stop-color="#fff" stop-opacity="0"/></linearGradient><mask id="a">${all} fill="url(#x)"/></mask><mask id="b">${all} fill="url(#y)"/></mask></defs><g mask="url(#a)"><g mask="url(#b)">${area(areas(sheet.parks), "#4fae78", 0.4)}${area(areas(sheet.water), "#4a9be0", 0.5)}${line(lines(sheet.rivers), 14, "#4a9be0", 0.55)}${line(smaller, 11, "#fff", 0.26)}${line(main, 17, "#fff", 0.46)}${line(lines(sheet.ramps), 8, "#ffbf5e", 0.6)}${line(freeways, 24, "#ffbf5e", 1)}</g></g><g text-anchor="middle">${labels(sheet)}</g><g transform="translate(${PIN.x * 10} ${PIN.y * 10}) scale(9.5)" stroke="none"><ellipse rx="6" ry="2.4" fill="#000" opacity=".35"/><path d="M0 0c-9-11-12-15-12-21a12 12 0 0 1 24 0c0 6-3 10-12 21z" fill="#ff4d3d" stroke="#fff" stroke-width="1.6"/><circle cy="-21" r="4.4" fill="#fff"/></g><text x="${W * 10 - 140}" y="110" text-anchor="end" fill="#fff" font-size="70" opacity=".6">© OpenStreetMap</text></svg>`;
}
