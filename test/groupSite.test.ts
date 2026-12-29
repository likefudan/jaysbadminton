import { runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { accountFor, apply, createGroup, decide, directory, suspendGroup } from "../src/worker/directory";
import { knownCount, knownGroup } from "../src/worker/knownGroups";
import { withStore } from "../src/worker/groupDb";
import { groupEnv, groupRequest, objectEnv, objectName } from "../src/worker/groupEnv";
import type { Env } from "../src/worker/env";
import worker from "../src/worker/index";
import { sha256 } from "../src/worker/lib/crypto";
import { createMember } from "../src/worker/members";
import { vapidKeys } from "../src/worker/push";
import { setPassword } from "../src/worker/auth";
import { setSetting } from "../src/worker/db";
import { syncDeadline } from "../src/worker/deadlines";
import { createEvent } from "../src/worker/events";
import { futureDate } from "./helpers";
// The manifest as it is shipped, for what Android asks of it.
import shipped from "../src/web/public/manifest.webmanifest?raw";

/** The environment groupRequest finds for a request, if any. */
const envFor = async (request: Request, site: Env) => {
  const found = await groupRequest(request, site);
  return found && "env" in found ? found.env : undefined;
};

/** Several groups under one website: /g/<slug>/ (src/worker/groupEnv.ts). */
const ORIGIN = "https://jaysbadminton.test";
const root = withStore({ ...env, SITE_ORIGIN: ORIGIN, GOOGLE_CLIENT_ID: "id", GOOGLE_CLIENT_SECRET: "secret" } as Env);
const groups: Record<string, { id: string; env: Env }> = {};

// The web app isn't built where the unit tests run: a page like its own.
const ASSETS = {
  fetch: async (req: Request) =>
    new URL(req.url).pathname === "/manifest.webmanifest"
      ? Response.json({ id: "/", scope: "/", icons: [{ src: "/icon-192.png" }], shortcuts: [{ url: "/me" }] })
      : new Response("<html><head><title>x</title></head><body></body></html>", {
          headers: { "Content-Type": "text/html" },
        }),
} as unknown as Env["ASSETS"];

const get = (path: string, init: RequestInit = {}) =>
  worker.fetch(
    new Request(ORIGIN + path, { redirect: "manual", ...init }),
    { ...env, ASSETS, SITE_ORIGIN: ORIGIN, GOOGLE_CLIENT_ID: "id", GOOGLE_CLIENT_SECRET: "secret" } as Env,
    { waitUntil: () => {} } as unknown as ExecutionContext,
  );

beforeAll(async () => {
  const db = directory(env);
  for (const slug of ["north", "south"]) {
    const a = await accountFor(db, { provider: "google", sub: `owner-${slug}`, email: `${slug}@x.co`, name: slug });
    const form = { groupName: slug, place: "x", size: "10-30", intro: "x" };
    await decide(db, (await apply(db, a.id, form)).id, true, "boss@x.co");
    const g = await createGroup(db, a.id, { name: `群 ${slug}`, slug, theme: "court-coral" });
    groups[slug] = { id: g.id, env: await groupEnv(root, g) };
  }
});

/** Signed in as someone of that group: a group answers nobody else (gate.ts). */
const inside = (slug: string) => ({ Cookie: `jb_member=in-${slug}` });
// The website's own database, where the sign-ins are, starts empty for every test (test/setup.ts).
beforeEach(async () => {
  for (const slug of ["north", "south"]) {
    const { DB } = groups[slug]!.env;
    if (!(await DB.prepare("SELECT 1 FROM members WHERE google_sub = ?").bind(`in-${slug}`).first()))
      await createMember(groups[slug]!.env, {
        username: `in-${slug}`,
        wechatNickname: "x",
        status: "active",
        googleSub: `in-${slug}`,
      });
    await root.DB.prepare(
      "INSERT INTO member_sessions (id_hash, google_sub, email, expires_at) VALUES (?, ?, ?, '2099')",
    )
      .bind(await sha256(`in-${slug}`), `in-${slug}`, `in-${slug}@x.co`)
      .run();
  }
});

describe("groups on one website", () => {
  it("gives Rally's pages the groups' own stylesheet at an address that stays", async () => {
    const built = {
      fetch: async (req: Request) => {
        const { pathname } = new URL(req.url);
        if (pathname === "/assets/index-Ab_1.css")
          return new Response(".card{}", { headers: { "Content-Type": "text/css" } });
        if (pathname === "/")
          return new Response('<link rel="stylesheet" crossorigin href="/assets/index-Ab_1.css"><script src="/x.js">');
        return new Response("", { status: 404 });
      },
    } as unknown as Env["ASSETS"];
    const ask = (assets: Env["ASSETS"]) =>
      worker.fetch(
        new Request(`${ORIGIN}/api/groups/look.css`),
        { ...env, ASSETS: assets, SITE_ORIGIN: ORIGIN } as Env,
        {
          waitUntil: () => {},
        } as unknown as ExecutionContext,
      );
    const css = await ask(built);
    expect(css.headers.get("Content-Type")).toContain("text/css");
    expect(css.headers.get("Cache-Control")).toBe("public, max-age=300");
    expect(await css.text()).toBe(".card{}");
    // A page that names none: not the page itself as a stylesheet.
    expect((await ask(ASSETS)).status).toBe(404);
  });

  it("each have their own name, data and address", async () => {
    await setSetting(groups.north!.env.DB, "site_title", "北群").run();
    const title = async (path: string, headers: HeadersInit = {}) =>
      (await (await get(`${path}/api/public/site`, { headers })).json<{ title: string }>()).title;
    expect(await title("/g/north", inside("north"))).toBe("北群");
    expect(await title("/g/south", inside("south"))).toBe("群 south");
    expect(await title("")).toBe("Jay's 羽毛球");

    const page = await get("/g/north/", { headers: { "X-Plain-Page": "1", ...inside("north") } });
    expect(page.status).toBe(200);
    expect(await page.text()).toContain(`content="${ORIGIN}/g/north/"`);
    expect((await get("/g/north", { headers: inside("north") })).status).toBe(200);
    // Nobody's address: the app's own not-found page, and an error for its API.
    expect((await get("/g/nobody/api/public/site")).status).toBe(404);
    expect((await get("/g/nobody/me")).headers.get("content-type")).toContain("text/html");
  });

  it("are an app of their own on the home screen", async () => {
    const manifest = async (path: string) =>
      (await get(`${path}/manifest.webmanifest`, { headers: path ? inside("south") : {} })).json();
    expect(await manifest("/g/south")).toMatchObject({
      name: "群 south",
      id: "/g/south/",
      scope: "/g/south/",
      start_url: "/g/south/",
      icons: [{ src: "/g/south/icon-192.png" }],
      shortcuts: [{ url: "/g/south/me" }],
    });
    // Beside the 总入口 the way back to it stays inside the app.
    const beside = { ...root, ASSETS, HUB_ORIGIN: ORIGIN };
    const at = (path: string) =>
      worker.fetch(
        new Request(`${ORIGIN}${path}`, { headers: inside("south") }),
        beside as Env,
        {} as ExecutionContext,
      );
    expect(await (await at("/g/south/manifest.webmanifest")).json()).toMatchObject({ id: "/g/south/", scope: "/" });
    expect(await (await at("/g/south/api/public/site")).json()).toMatchObject({ rally: true });
    // The website itself is the one app, Rally (Ke Li 2026-12-24), named in the visitor's language.
    expect(await manifest("")).toMatchObject({ id: "/", scope: "/", icons: [{ src: "/icon-192.png" }] });
    expect(await (await at("/manifest.webmanifest")).json()).toMatchObject({
      name: "Rally约球",
      short_name: "Rally约球",
      id: "/",
      scope: "/",
      start_url: "/",
      icons: [{ src: "/icon-192.png" }],
      shortcuts: [
        { name: "群组", url: "/groups" },
        { name: "活动", url: "/groups/events" },
      ],
    });
    expect(await (await at("/manifest.webmanifest?lang=en")).json()).toMatchObject({
      name: "Badminton Rally",
      lang: "en",
    });
    // What Chrome on Android asks of a manifest before it offers 安装: a name, a page to start on inside
    // the scope, standalone, and PNG icons of 192 and 512, in every language the pages ask it in.
    const real = {
      fetch: async (req: Request) =>
        new URL(req.url).pathname === "/manifest.webmanifest" ? Response.json(JSON.parse(shipped)) : ASSETS.fetch(req),
    } as unknown as Env["ASSETS"];
    for (const lang of ["zh-CN", "zh-TW", "en"]) {
      const res = await worker.fetch(
        new Request(`${ORIGIN}/manifest.webmanifest?lang=${lang}`),
        { ...beside, ASSETS: real } as Env,
        {} as ExecutionContext,
      );
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toContain("application/manifest+json");
      const m = await res.json<{
        name: string;
        short_name: string;
        start_url: string;
        scope: string;
        display: string;
        icons: { src: string; sizes: string; type: string; purpose?: string }[];
      }>();
      expect(m.name && m.short_name).toBeTruthy();
      expect(m.start_url.startsWith(m.scope)).toBe(true);
      expect(m.display).toBe("standalone");
      const plain = m.icons.filter((i) => i.type === "image/png" && !i.purpose).map((i) => i.sizes);
      expect(plain).toEqual(expect.arrayContaining(["192x192", "512x512"]));
    }
  });

  it("share who is signed in, but not who is a member", async () => {
    await createMember(groups.north!.env, { username: "小明", wechatNickname: "x", status: "active" });
    await groups.north!.env.DB.prepare("UPDATE members SET google_sub = 'g-ming' WHERE username = '小明'").run();
    await root.DB.prepare(
      "INSERT INTO member_sessions (id_hash, google_sub, email, expires_at) VALUES (?, 'g-ming', 'm@x.co', '2099')",
    )
      .bind(await sha256("raw"))
      .run();
    const session = async (path: string) =>
      (await get(`${path}/api/auth/session`, { headers: { Cookie: "jb_member=raw" } })).json();
    expect(await session("/g/north")).toMatchObject({ signedIn: true, hasMember: true });
    // The other group is not there for them at all (gate.ts).
    expect(await session("/g/south")).toMatchObject({ error: { code: "not_found" } });
    expect(await session("")).toMatchObject({ signedIn: true, hasMember: false });

    const out = await get("/g/north/api/auth/logout", {
      method: "POST",
      headers: { Cookie: "jb_member=raw", Origin: ORIGIN },
    });
    expect(out.status).toBe(200);
    expect(await session("")).toMatchObject({ signedIn: false });
    expect(await session("/g/north")).toMatchObject({ error: { code: "not_found" } });
  });

  it("sign in at the website's own address, and come back to the group", async () => {
    // From a group's page, which only someone of the group has; anyone else signs in at the website's own
    // address (pages/NoGroup.tsx).
    expect((await get("/g/north/api/auth/google?next=/admin/google")).status).toBe(404);
    const asked = await get("/g/north/api/auth/google?next=/admin/google", { headers: inside("north") });
    const to = asked.headers.get("Location")!;
    expect(to).toBe(`/api/auth/google?next=${encodeURIComponent("/g/north/admin/google")}`);
    const start = await get(to);
    expect(new URL(start.headers.get("Location")!).searchParams.get("redirect_uri")).toBe(
      `${ORIGIN}/api/auth/google/callback`,
    );
    expect(start.headers.get("Set-Cookie")).toContain(encodeURIComponent("/g/north/admin/google"));
    const evil = await get(`/api/auth/google?next=${encodeURIComponent("/g/north//evil.test")}`);
    expect(evil.headers.get("Set-Cookie")).not.toContain("evil");
  });

  it("keep their secrets apart, and the website's to itself", async () => {
    const [north, south] = [groups.north!.env, groups.south!.env];
    expect(new Set([env.TOKEN_KEY, north.TOKEN_KEY, south.TOKEN_KEY]).size).toBe(3);
    expect(north.ADMIN_PASSWORD).not.toBe(south.ADMIN_PASSWORD);
    for (const k of ["TELEGRAM_BOT_TOKEN", "GROUPS", "DIRECTORY", "BACKUPS"] as const)
      expect(north[k], k).toBeUndefined();
    // The website's password opens no group; the group's own does, with a cookie for its admin pages only.
    const login = (slug: string, password: string) =>
      get(`/g/${slug}/api/public/admin-setup`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...inside(slug) },
        body: JSON.stringify({ password, username: "Owner", wechatNickname: "w" }),
      });
    expect((await login("south", env.ADMIN_PASSWORD)).status).toBe(401);
    await setPassword(south, "south-password");
    const res = await login("south", "south-password");
    expect(res.status).toBe(200);
    expect(res.headers.get("Set-Cookie")).toContain("Path=/g/south/api/admin");
    expect((await res.json<{ adminLink: string }>()).adminLink).toContain(`${ORIGIN}/g/south/admin/`);
    // One subscription per browser, so one key for all groups.
    expect((await vapidKeys(north)).publicKey).toBe((await vapidKeys(root)).publicKey);
  });

  it("have alarms of their own that know their group", async () => {
    expect(objectName(root, "7")).toBe("7");
    const name = objectName(groups.north!.env, "7");
    expect(name).toBe(`${groups.north!.id}:7`);
    await syncDeadline(groups.north!.env, 7);
    const stub = env.DEADLINES.get(env.DEADLINES.idFromName(name));
    const kept = await runInDurableObject(stub, async (_, ctx) => Object.fromEntries(await ctx.storage.list()));
    expect(kept).toEqual({ eventId: 7, group: groups.north!.id });
    expect((await objectEnv(env, groups.north!.id))!.SITE_ORIGIN).toMatch(/\/g\/north$/);
    expect(await objectEnv(env, "gone")).toBeUndefined();
  });

  it("take a sign-up from the website's own pages for members only, each group checking for itself", async () => {
    // 报名 on Rally's cards (pages/rally/signup.tsx): one signed-in browser asks each group's own server.
    const north = groups.north!.env;
    await createMember(north, { username: "阿卡", wechatNickname: "x", status: "active", googleSub: "g-card" });
    await root.DB.prepare(
      "INSERT INTO member_sessions (id_hash, google_sub, email, expires_at) VALUES (?, 'g-card', 'c@x.co', '2099')",
    )
      .bind(await sha256("card"))
      .run();
    const input = { date: futureDate(3), startTime: "19:00", endTime: "21:00", location: "馆", address: "" };
    const made = { ...input, deadlineDays: 0, deadlineHours: 2 };
    const here = (await createEvent(north, made)).event;
    const there = (await createEvent(groups.south!.env, made)).event;
    const signup = (slug: string, id: number, friends: string[] = []) =>
      get(`/g/${slug}/api/m/session/events/${id}/signup`, {
        method: "POST",
        headers: { Cookie: "jb_member=card", Origin: ORIGIN, "Content-Type": "application/json" },
        body: JSON.stringify({ friends }),
      });
    const code = async (res: Response) => ((await res.json()) as { error?: { code: string } }).error?.code;
    expect((await signup("north", here.id)).status).toBe(200);
    // The group's own limit on friends holds from there too.
    await setSetting(north.DB, "friend_cap", "1").run();
    expect((await signup("north", here.id, ["a", "b"])).status).toBe(400);
    // Not in the other group: it is not there for them, nor its events to see or join (gate.ts).
    const refused = await signup("south", there.id);
    expect([refused.status, await code(refused)]).toEqual([404, "not_found"]);
    const look = await get(`/g/south/api/m/session/events/${there.id}`, { headers: { Cookie: "jb_member=card" } });
    expect(look.status).toBe(404);
    // Still waiting to be let in: the same.
    await createMember(groups.south!.env, {
      username: "阿卡",
      wechatNickname: "x",
      status: "pending",
      googleSub: "g-card",
    });
    const waiting = await signup("south", there.id);
    expect([waiting.status, await code(waiting)]).toEqual([403, "pending_approval"]);
    // A group that was stopped takes nothing.
    await suspendGroup(directory(env), "north", true, "boss@x.co", "x");
    const stopped = await signup("north", here.id);
    expect([stopped.status, await code(stopped)]).toEqual([403, "group_stopped"]);
    await suspendGroup(directory(env), "north", false);
  });

  it("leave the website's own address to the website: beside Rally it answers for no group", async () => {
    const beside = { ...root, ASSETS, HUB_ORIGIN: ORIGIN, SUPER_ADMIN_EMAIL: "boss@x.co" } as Env;
    const at = (path: string, init: RequestInit = {}) =>
      worker.fetch(new Request(`${ORIGIN}${path}`, { redirect: "manual", ...init }), beside, {
        waitUntil: () => {},
      } as unknown as ExecutionContext);
    // What a group answers has no group there: asking sets nothing up and finds nothing.
    for (const path of [
      "/api/public/home",
      "/api/public/admin-setup",
      "/api/public/events/26-0101",
      "/api/auth/register",
      "/api/auth/link",
      "/api/m/session",
      "/api/admin/google/members",
      "/api/developer/session",
      "/export/k/all.json",
    ]) {
      const res = await at(path, path.startsWith("/api/auth/") ? { method: "POST", body: "{}" } : {});
      expect([path, res.status]).toEqual([path, 404]);
      expect(((await res.json()) as { error: { code: string } }).error.code).toBe("not_found");
    }
    // The website's own goes on: who is signed in, 我的群, signing in, and what looks after it.
    expect((await at("/api/public/site")).status).toBe(200);
    expect((await at("/api/auth/session")).status).toBe(200);
    expect((await at("/api/health")).status).toBe(200);
    expect((await at("/api/groups")).status).toBe(401);
    expect((await at("/api/auth/google")).status).toBe(302);
    // Each group under it answers as before, and so does a website that is one group.
    expect((await at("/g/north/api/public/home", { headers: inside("north") })).status).toBe(200);
    expect((await at("/g/north/api/public/home")).status).toBe(404);
    expect((await get("/api/public/home")).status).toBe(200);
    // Crawlers are kept out of the groups there.
    const robots = await (await at("/robots.txt")).text();
    expect(robots).toContain("Disallow: /g/\n");
    expect(robots).toContain("Disallow: /groups");
    expect(robots).not.toContain("Disallow: /\n");
    expect(await (await get("/robots.txt")).text()).not.toContain("/g/");
  });

  it("are remembered for a while, not for ever, and looked up again once made or stopped", async () => {
    const db = directory(env);
    const before = knownCount();
    // An address that is no group is remembered, so the directory isn't asked each time...
    expect(await groupRequest(new Request(`${ORIGIN}/g/east/me`), root)).toBeNull();
    expect(knownCount()).toBe(before + 1);
    // ...and found the moment the group is made, here.
    const a = await accountFor(db, { provider: "google", sub: "owner-east", email: "east@x.co", name: "east" });
    await decide(
      db,
      (await apply(db, a.id, { groupName: "east", place: "x", size: "10-30", intro: "x" })).id,
      true,
      "b",
    );
    await createGroup(db, a.id, { name: "群 east", slug: "east", theme: "court-coral" });
    expect((await envFor(new Request(`${ORIGIN}/g/east/me`), root))?.GROUP).toMatchObject({ slug: "east" });
    // Stopped, it is stopped at once.
    await suspendGroup(db, "east", true, "boss@x.co", "x");
    expect((await envFor(new Request(`${ORIGIN}/g/east/me`), root))?.GROUP?.suspended).toBeTruthy();
    await suspendGroup(db, "east", false);
    expect((await envFor(new Request(`${ORIGIN}/g/east/me`), root))?.GROUP?.suspended).toBeFalsy();
    // However many addresses are tried, only so many are kept.
    for (let i = 0; i < 5100; i++) await knownGroup(`nobody-${i}`, async () => null);
    expect(knownCount()).toBeLessThanOrEqual(5000);
    expect((await envFor(new Request(`${ORIGIN}/g/north/me`), root))?.GROUP).toMatchObject({ slug: "north" });
  });

  it("are not looked for on a website without them", async () => {
    const plain = { ...root, DIRECTORY: undefined };
    expect(await groupRequest(new Request(`${ORIGIN}/g/north/me`), plain)).toBeNull();
  });
});
