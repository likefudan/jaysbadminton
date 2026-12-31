import { systemLang } from "../src/shared/rules";
import {
  decodeJwt,
  decodeProtectedHeader,
  exportJWK,
  generateKeyPair,
  importJWK,
  type JWK,
  jwtVerify,
  SignJWT,
} from "jose";
import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { afterEach, describe, expect, it, vi } from "vitest";
import { forget, state } from "../ops/src/github";
import { langOf, MESSAGES, tr } from "../ops/src/i18n";
import ops from "../ops/src/index";
import {
  canMoveTo,
  compareTags,
  type Env,
  type Job,
  nextTag,
  parseNotes,
  pickSites,
  progressOf,
  sign,
  sites,
  sitesFromStepName,
  unsign,
} from "../ops/src/logic";
import { type AppError, appPass, newSignIn, readPass } from "../ops/src/app";
import { forgetHubKey, hubSites, keptHubKey, siteOf, newHubKey } from "../ops/src/hub";
import { APP_JS } from "../ops/src/page";
import { HUB_KEY_OVERLAP_MS, MAX_PENDING, MAX_USERS, roleOf, type Storage, UserBook } from "../ops/src/users";

/** 发布管理网站 badminton.llmat.dev: Ke Li owns it, approves others, and it starts the Release workflow. */

/** Durable Object storage as a Map, for UserBook. */
function memory(): Storage & { map: Map<string, unknown> } {
  const map = new Map<string, unknown>();
  return {
    map,
    get: async <T>(k: string) => map.get(k) as T | undefined,
    put: async (k, v) => void map.set(k, structuredClone(v)),
    delete: async (k) => map.delete(k),
    list: async <T>({ prefix }: { prefix: string }) =>
      new Map([...map].filter(([k]) => k.startsWith(prefix))) as Map<string, T>,
  };
}
// The USERS namespace: every stub is the same UserBook, emptied before each test.
let users = new UserBook(memory());
const USERS = { idFromName: () => "users", get: () => users } as unknown as Env["USERS"];

const ENV: Env = {
  OPS_ORIGIN: "https://badminton.llmat.dev",
  GITHUB_REPO: "likefudan/jaysbadminton",
  MAIN_SITE_DOMAIN: "jaysbadminton.llmat.dev",
  OPS_GITHUB_TOKEN: "gh-token",
  OPS_EMAIL: "owner@example.com",
  GOOGLE_CLIENT_ID: "client",
  GOOGLE_CLIENT_SECRET: "secret",
  OPS_SESSION_KEY: "session-key",
  OWNER_NAME: "Ke Li",
  USERS,
};
async function call(path: string, init: RequestInit = {}, env = ENV) {
  const ctx = createExecutionContext();
  const res = await ops.fetch(new Request(`https://badminton.llmat.dev${path}`, init), env, ctx);
  await waitOnExecutionContext(ctx);
  return res;
}
const signedIn = async (email = "owner@example.com") => `__Host-ops=${await sign(ENV.OPS_SESSION_KEY!, email, 3600)}`;

// The sites these tests are about, not the ones of today: SBBC still with a website of its own, as an
// extra site is released and asked, and two whose groups moved (all four have moved since, sites.json).
vi.mock("../sites.json", () => ({
  default: [
    {
      id: "sbbc",
      domain: "sbbc.llmat.dev",
      name: "SBBC 羽毛球",
      icon: "blue",
      hub: true,
      keepsAddress: true,
    },
    {
      id: "bewithyou",
      domain: "bewithyou.llmat.dev",
      name: "Be With You 羽毛球",
      icon: "green",
      hub: true,
      moved: true,
    },
    {
      id: "coco",
      domain: "coco.llmat.dev",
      name: "Coco 羽毛球",
      icon: "purple",
      hub: true,
      moved: true,
    },
    {
      id: "groups",
      domain: "badminton.llmat.dev",
      name: "Rally约球",
      groups: true,
      hub: true,
    },
  ],
}));

afterEach(() => {
  vi.restoreAllMocks();
  users = new UserBook(memory());
  forgetHubKey();
});

describe("release site logic", () => {
  it("lists Jay's site first, then sites.json, with the Release workflow's ids", () => {
    const all = sites(ENV);
    expect(all[0]).toMatchObject({ id: "jays", domain: "jaysbadminton.llmat.dev" });
    expect(all.map((s) => s.id)).toContain("sbbc");
    // Its group moved to the website of all groups: the old Worker only leads there.
    expect(all.map((s) => s.id)).not.toContain("bewithyou");
    expect(all.map((s) => s.id)).not.toContain("coco");
  });

  it("leaves Jay's site out of releases and of 我的群 once its group moved", () => {
    const moved = { ...ENV, MAIN_SITE_MOVED: "1" };
    expect(sites(moved).map((s) => s.id)).toEqual(["sbbc", "groups"]);
    expect(hubSites(moved, false).map((s) => s.id)).toEqual(["sbbc"]);
    expect(pickSites(["jays"], sites(moved))).toBeNull();
    // An app that knows only the old address is signed in there: the group is still open at it.
    expect(siteOf(moved, "https://jaysbadminton.llmat.dev", false)?.id).toBe("jays");
    expect(siteOf(moved, "https://coco.llmat.dev", false)).toBeUndefined(); // only leads to the new one
  });

  it("releases the website of all groups like a site, and never asks it as a group", () => {
    expect(sites(ENV).find((s) => s.groups)).toMatchObject({ id: "groups", domain: "badminton.llmat.dev" });
    expect(hubSites(ENV, true).map((s) => s.id)).not.toContain("groups");
    expect(hubSites(ENV, true).map((s) => s.id)).toContain("sbbc");
  });

  it("on Rally's test site knows only the test website of all groups, at its own address", () => {
    const test = { ...ENV, STAGING_DOMAIN: undefined, TEST_GROUPS_DOMAIN: "badminton-staging.llmat.dev" };
    expect(sites(test)).toEqual([
      expect.objectContaining({ id: "groups", domain: test.TEST_GROUPS_DOMAIN, groups: true }),
    ]);
    expect(hubSites(test, true)).toEqual([]);
    expect(siteOf(test, "https://badminton-staging.llmat.dev/g/south", false)?.id).toBe("groups");
    // No production group is signed in from there, moved or not.
    expect(siteOf(test, "https://badminton.llmat.dev/g/south", true)).toBeUndefined();
    expect(siteOf(test, "https://jaysbadminton.llmat.dev", true)).toBeUndefined();
    expect(siteOf(test, "https://sbbc.llmat.dev", true)).toBeUndefined();
  });

  it("orders release tags, same-day ones after the first", () => {
    const tags = ["v2026.11.09.2", "v2026.11.10", "v2026.11.09", "v2026.10.30"];
    expect(tags.sort(compareTags)).toEqual(["v2026.10.30", "v2026.11.09", "v2026.11.09.2", "v2026.11.10"]);
  });

  it("names the next release like the workflow does, in Pacific time", () => {
    const now = new Date("2026-11-10T07:00:00Z"); // still Nov 9 in California
    expect(nextTag([], now)).toBe("v2026.11.09");
    expect(nextTag(["v2026.11.09", "v2026.11.09.2"], now)).toBe("v2026.11.09.3");
  });

  it("locks versions older than the migrations the site already has", () => {
    const newest = { "v2026.11.09": "0044_x.sql", "v2026.11.05": "0044_x.sql", "v2026.11.04.3": "0043_y.sql" };
    expect(canMoveTo("v2026.11.09", newest, "v2026.11.05")).toBe(true);
    expect(canMoveTo("v2026.11.09", newest, "v2026.11.04.3")).toBe(false);
    expect(canMoveTo("v2026.11.04.3", newest, "v2026.11.09")).toBe(true);
    expect(canMoveTo(null, newest, "v2026.11.04.3")).toBe(true);
    // Back past a rollback-safe migration: Release sets it aside, no restore needed.
    const two = { "v2026.11.10.7": "0047_likes.sql", "v2026.11.10.6": "0046_avatars.sql" };
    const names = ["0045_q.sql", "0046_avatars.sql", "0047_likes.sql"];
    expect(canMoveTo("v2026.11.10.7", two, "v2026.11.10.6", names)).toBe(false);
    expect(canMoveTo("v2026.11.10.7", two, "v2026.11.10.6", names, { "0047_likes.sql": "" })).toBe(true);
    expect(
      canMoveTo("v2026.11.10.7", newest, "v2026.11.04.3", ["0044_x.sql", "0047_likes.sql"], { "0047_likes.sql": "" }),
    ).toBe(true);
  });

  it("accepts only known sites, in release order", () => {
    expect(pickSites(["sbbc", "jays"], sites(ENV))).toEqual(["jays", "sbbc"]);
    expect(pickSites(["nope"], sites(ENV))).toBeNull();
    expect(pickSites([], sites(ENV))).toBeNull();
    expect(pickSites("jays", sites(ENV))).toBeNull();
  });

  it("refuses altered or expired cookies", async () => {
    const c = await sign("k", "a@b.c", 60, 1_000_000);
    expect(await unsign("k", c, 1_000_000)).toBe("a@b.c");
    expect(await unsign("other", c, 1_000_000)).toBeNull();
    expect(await unsign("k", c.replace("a@b.c", "x@b.c"), 1_000_000)).toBeNull();
    expect(await unsign("k", c, 1_000_000 + 61_000)).toBeNull();
  });
});

describe("release site", () => {
  it("shows a Google sign-in to visitors and keeps the API closed", async () => {
    const page = await (await call("/")).text();
    expect(page).toContain('href="/login"');
    expect(page).not.toContain("/app.js");
    expect((await call("/api/state")).status).toBe(401);
  });

  it("sends sign-in to Google with this site's callback", async () => {
    const res = await call("/login");
    const url = new URL(res.headers.get("Location")!);
    expect(url.host).toBe("accounts.google.com");
    expect(url.searchParams.get("redirect_uri")).toBe("https://badminton.llmat.dev/auth/callback");
    // Rally asks for the profile too: without it Google sends no picture, and 头像 stays empty for
    // everyone who signs in here (Ke Li 2026-12-28).
    expect(url.searchParams.get("scope")).toBe("openid email profile");
    // The allowed email is not shown to visitors.
    expect(url.search).not.toContain("example.com");
    expect(url.searchParams.get("login_hint")).toBeNull();
    expect(res.headers.get("Set-Cookie")).toMatch(/__Host-ops-oauth=.*HttpOnly; Secure/);
  });

  it("rejects a callback whose state does not match", async () => {
    const res = await call("/auth/callback?state=forged&code=x");
    expect(res.headers.get("Location")).toBe("/?error=login");
  });

  it("lets nobody in while the allowed email is missing", async () => {
    const res = await call("/", { headers: { Cookie: await signedIn() } }, { ...ENV, OPS_EMAIL: undefined });
    expect(await res.text()).toContain("OPS_EMAIL");
  });

  it("lets another account in only to apply", async () => {
    const res = await call("/api/state", { headers: { Cookie: await signedIn("someone@example.com") } });
    expect(res.status).toBe(403);
  });

  it("starts the Release workflow on main with the chosen sites and version", async () => {
    const asked: { url: string; body: unknown }[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      asked.push({ url: String(input), body: JSON.parse(String(init?.body)) });
      return new Response(null, { status: 204 });
    });
    const post = async (body: unknown) =>
      call("/api/release", {
        method: "POST",
        headers: { Cookie: await signedIn(), Origin: ENV.OPS_ORIGIN, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    expect((await post({ sites: ["sbbc"], tag: "v2026.11.09" })).status).toBe(200);
    expect(asked[0]).toEqual({
      url: "https://api.github.com/repos/likefudan/jaysbadminton/actions/workflows/release.yml/dispatches",
      body: { ref: "main", inputs: { sites: "sbbc", tag: "v2026.11.09" } },
    });
    expect((await post({ sites: ["sbbc"], tag: "main; rm" })).status).toBe(400);
    expect((await post({ sites: ["sbbcx"] })).status).toBe(400);
    // A new version must name the commit the page listed.
    expect((await post({ sites: ["sbbc"], tag: null })).status).toBe(400);
    expect(asked).toHaveLength(1);
  });

  it("releases a new version only while main is the commit the page listed", async () => {
    const sha = "a".repeat(40);
    const dispatched: unknown[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      if (String(input).endsWith("/commits/main")) return Response.json({ sha });
      dispatched.push(JSON.parse(String(init?.body)));
      return new Response(null, { status: 204 });
    });
    const post = async (main: string) =>
      call("/api/release", {
        method: "POST",
        headers: { Cookie: await signedIn(), Origin: ENV.OPS_ORIGIN, "Content-Type": "application/json" },
        body: JSON.stringify({ sites: sites(ENV).map((s) => s.id), tag: null, main }),
      });
    const moved = await post("b".repeat(40));
    expect(moved.status).toBe(409);
    expect(await moved.json()).toMatchObject({ moved: true });
    expect(dispatched).toHaveLength(0);
    expect((await post(sha)).status).toBe(200);
    expect(dispatched).toEqual([{ ref: "main", inputs: { sites: "all", expect: sha } }]);
  });

  it("refuses changes sent from another site", async () => {
    const res = await call("/api/release", {
      method: "POST",
      headers: { Cookie: await signedIn(), Origin: "https://evil.example" },
      body: JSON.stringify({ sites: ["jays"] }),
    });
    expect(res.status).toBe(403);
  });

  it("serves its script with a strict content policy and working tag checks", async () => {
    const res = await call("/app.js");
    const js = await res.clone().text();
    const tagRe = new RegExp(JSON.parse(/new RegExp\((".*?")\)/.exec(js)![1]!));
    expect(tagRe.test("v2026.11.09.2")).toBe(true);
    expect(tagRe.test("vX026.11.09")).toBe(false);
    expect(res.headers.get("Content-Security-Policy")).toContain("script-src 'self'");
    expect(res.headers.get("X-Frame-Options")).toBe("DENY");
    // Not no-referrer: then browsers send "Origin: null" on form posts and /apply, /logout get refused.
    expect(res.headers.get("Referrer-Policy")).toBe("same-origin");
  });

  it("shows each site's version and which versions it may move to", async () => {
    const migrations: Record<string, string[]> = {
      "v2026.11.12": ["0044_a.sql", "0045_b.sql"],
      "v2026.11.11": ["0044_a.sql"],
      "v2026.11.09": ["0044_a.sql"],
    };
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = new URL(String(input));
      const p = url.pathname.replace("/repos/likefudan/jaysbadminton", "");
      const ok = (body: unknown) => Response.json(body);
      if (p === "/api/health") {
        const v = { "jaysbadminton.llmat.dev": "v2026.11.12", "sbbc.llmat.dev": "v2026.11.11" }[url.host];
        return url.host === "badminton.llmat.dev"
          ? new Response("down", { status: 502 })
          : ok({ ok: true, version: v });
      }
      if (p === "/releases")
        return ok(
          Object.keys(migrations).map((t) => ({ tag_name: t, published_at: "2026-11-12T00:00:00Z", draft: false })),
        );
      if (p === "/commits/main") return ok({ sha: "abc" });
      if (p === "/actions/workflows/ci.yml/runs" && url.searchParams.get("branch"))
        return ok({ workflow_runs: [{ head_sha: "abc", status: "completed", conclusion: "success" }] });
      if (p.endsWith("/runs")) return ok({ workflow_runs: [] });
      if (p.startsWith("/compare/"))
        return ok({ ahead_by: 1, commits: [{ commit: { message: "新功能 (#300)\n\nbody" } }] });
      if (p === "/contents/migrations") return ok(migrations[url.searchParams.get("ref")!]!.map((name) => ({ name })));
      if (p === "/contents/.github/workflows/ci.yml") {
        const inputs = url.searchParams.get("ref") === "v2026.11.09" ? "" : "      sites:\n        type: string\n";
        return ok({ content: btoa(`on:\n  workflow_dispatch:\n    inputs:\n${inputs}`) });
      }
      if (p === "/tags") return ok([{ name: "v2026.11.12" }]);
      throw new Error(`unexpected ${url}`);
    });
    forget();
    const s = await state(ENV);
    expect(s.latest).toBe("v2026.11.12");
    expect(s.pending).toEqual(["新功能"]);
    expect(s.mainCi).toBe("success");
    expect(s.main).toBe("abc");
    const [jays, sbbc] = s.sites;
    expect(jays).toMatchObject({ version: "v2026.11.12", behind: 0, ok: true });
    // Jay's has run 0045: v2026.11.11 lacks it; v2026.11.09 predates per-site releases.
    expect(jays?.movable).toEqual(["v2026.11.12"]);
    expect(sbbc).toMatchObject({ behind: 1, movable: ["v2026.11.12", "v2026.11.11"] });
    expect(s.sites.find((x) => x.id === "groups")).toMatchObject({ ok: false, version: null });
    expect(s.versions.find((v) => v.tag === "v2026.11.09")?.perSite).toBe(false);
  });

  it("tells the developers' group when a release is started here", async () => {
    const sent: { url: string; body: { chat_id?: string; text?: string } }[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      sent.push({ url: String(input), body: JSON.parse(String(init?.body)) });
      return new Response(null, { status: 204 });
    });
    const res = await call(
      "/api/release",
      {
        method: "POST",
        headers: { Cookie: await signedIn(), Origin: ENV.OPS_ORIGIN, "Content-Type": "application/json" },
        body: JSON.stringify({ sites: ["sbbc", "jays"], tag: "v2026.11.10" }),
      },
      { ...ENV, TELEGRAM_DEV_BOT_TOKEN: "dev-bot", TELEGRAM_DEV_CHAT_ID: "-100" },
    );
    expect(res.status).toBe(200);
    const notice = sent.find((m) => m.url === "https://api.telegram.org/botdev-bot/sendMessage");
    expect(notice?.body.chat_id).toBe("-100");
    expect(notice?.body.text).toContain("把 v2026.11.10 发到 Jay's 羽毛球、SBBC 羽毛球");
  });
});

describe("release progress", () => {
  const ids = ["jays", "sbbc", "coco"];
  const done = (name: string): Job => ({ name, status: "completed", conclusion: "success" });
  const tests = ["check", "unit-2", "e2e", "e2e-2", "e2e-3"].map(done);

  it("reads the chosen sites from the step name", () => {
    expect(sitesFromStepName("Sites: all", ids)).toEqual(ids);
    expect(sitesFromStepName("Sites: ", ids)).toEqual(ids);
    expect(sitesFromStepName("Check the sites: SBBC，coco", ids)).toEqual(["sbbc", "coco"]);
    expect(sitesFromStepName("Run npm ci", ids)).toBeNull();
  });

  it("shows tests, then Jay's first, then each site's step", () => {
    const running: Job[] = [{ name: "check", status: "in_progress", conclusion: null }];
    expect(progressOf(running, ["jays", "sbbc"]).sbbc).toEqual({ done: 0, label: "测试中", failed: false });

    const jays: Job = {
      name: "deploy-production",
      status: "in_progress",
      conclusion: null,
      steps: [
        { name: "Back up the production database", status: "completed", conclusion: "success" },
        { name: "Run npx wrangler d1 migrations apply DB --remote", status: "completed", conclusion: "success" },
        { name: "Run npx wrangler deploy", status: "in_progress", conclusion: null },
      ],
    };
    const p = progressOf([...tests, jays], ["jays", "sbbc"]);
    expect(p.jays).toEqual({ done: 3, label: "部署中", failed: false });
    expect(p.sbbc).toEqual({ done: 1, label: "等 Jay's 先发", failed: false });
    expect(progressOf([...tests], ["sbbc"]).sbbc?.label).toBe("排队中");

    const failed: Job = {
      name: "deploy-sites (sbbc)",
      status: "completed",
      conclusion: "failure",
      steps: [
        { name: "Back up the site's database", status: "completed", conclusion: "success" },
        { name: "Run npx wrangler d1 migrations apply DB --remote", status: "completed", conclusion: "failure" },
      ],
    };
    const q = progressOf([...tests, done("deploy-production"), failed], ["jays", "sbbc"]);
    expect(q.jays).toEqual({ done: 5, label: "完成", failed: false });
    expect(q.sbbc).toEqual({ done: 2, label: "迁移失败", failed: true });

    const red = progressOf([{ name: "e2e", status: "completed", conclusion: "failure" }], ["coco"]);
    expect(red.coco).toEqual({ done: 0, label: "测试没通过", failed: true });
  });

  it("counts the split test jobs, before their gates appear", () => {
    const parts: Job[] = [
      done("lint"),
      done("unit (1/4)"),
      { name: "e2e (3/5)", status: "in_progress", conclusion: null },
    ];
    expect(progressOf(parts, ["coco"]).coco).toEqual({ done: 0, label: "测试中", failed: false });
    const red = progressOf(
      [done("lint"), { name: "unit (2/4 do)", status: "completed", conclusion: "failure" }],
      ["coco"],
    );
    expect(red.coco).toEqual({ done: 0, label: "测试没通过", failed: true });
  });
});

describe("all versions and their notes", () => {
  it("turns GitHub's generated notes into titles with their PR numbers", () => {
    const body =
      "## What's Changed\n* 排行榜拖动排序加动画 by @likefudan in https://github.com/likefudan/jaysbadminton/pull/245\n" +
      "- 手写的一行 **说明**\n\n\n**Full Changelog**: https://github.com/likefudan/jaysbadminton/compare/a...b";
    expect(parseNotes(body)).toEqual([
      { text: "排行榜拖动排序加动画", pr: 245 },
      { text: "手写的一行 说明", pr: null },
    ]);
    expect(parseNotes(null)).toEqual([]);
  });

  it("lists published versions page by page, signed in only", async () => {
    expect((await call("/api/releases")).status).toBe(401);
    const asked: string[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      asked.push(String(input));
      return Response.json([
        {
          tag_name: "v2026.11.10.6",
          published_at: "2026-11-11T04:27:49Z",
          draft: false,
          body: "* A by @x in https://github.com/o/r/pull/9",
          html_url: "https://github.com/o/r/releases/tag/v2026.11.10.6",
        },
        { tag_name: "v2026.11.11", published_at: "2026-11-11T05:00:00Z", draft: true, body: "", html_url: "" },
      ]);
    });
    const res = await call("/api/releases?page=2", { headers: { Cookie: await signedIn() } });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { releases: { tag: string; notes: unknown[] }[]; more: boolean };
    expect(body.releases.map((r) => r.tag)).toEqual(["v2026.11.10.6"]);
    expect(body.releases[0]?.notes).toEqual([{ text: "A", pr: 9 }]);
    expect(body.more).toBe(false);
    expect(asked[0]).toContain("/releases?per_page=20&page=2");
    expect((await call("/api/releases?page=0", { headers: { Cookie: await signedIn() } })).status).toBe(400);
  });
});

describe("restore a site's database, then change its version", () => {
  it("starts Restore for one site only when its id is typed", async () => {
    const asked: { url: string; body: unknown }[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      asked.push({ url: String(input), body: init?.body ? JSON.parse(String(init.body)) : null });
      return new Response(null, { status: 204 });
    });
    const post = async (body: unknown) =>
      call("/api/restore", {
        method: "POST",
        headers: { Cookie: await signedIn(), Origin: ENV.OPS_ORIGIN, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    expect((await post({ site: "sbbc", tag: "v2026.11.10.4", confirm: "jays" })).status).toBe(400);
    expect((await post({ site: "nope", tag: "v2026.11.10.4", confirm: "nope" })).status).toBe(400);
    expect((await post({ site: "sbbc", tag: "v1; rm", confirm: "sbbc" })).status).toBe(400);
    // Its groups are in Durable Objects, with backups of their own.
    expect((await post({ site: "groups", tag: "v2026.11.10.4", confirm: "groups" })).status).toBe(400);
    expect(asked).toHaveLength(0);
    expect((await post({ site: "sbbc", tag: "v2026.11.10.4", confirm: "sbbc" })).status).toBe(200);
    expect(asked[0]).toEqual({
      url: "https://api.github.com/repos/likefudan/jaysbadminton/actions/workflows/restore.yml/dispatches",
      body: { ref: "main", inputs: { site: "sbbc", tag: "v2026.11.10.4", confirm: "sbbc" } },
    });
  });
});

describe("简 / 繁 / English", () => {
  it("has both translations for every text the page script and the progress labels use", () => {
    const keys = [...APP_JS.matchAll(/\bt\("((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]!);
    keys.push(...["测试", "备份", "迁移", "部署", "检查"].flatMap((s) => [s, `${s}中`, `${s}失败`]));
    keys.push("测试没通过", "等 Jay's 先发", "排队中", "完成", "没有部署", "恢复中", "准备中");
    // The 用户和权限 panel's statuses and buttons, which go through t() as variables.
    const panel = APP_JS.slice(APP_JS.indexOf("const STATUS ="), APP_JS.indexOf("function openUsers"));
    keys.push(...[...panel.matchAll(/"([^"]*[\u4e00-\u9fff][^"]*)"/g)].map((m) => m[1]!));
    expect(keys.length).toBeGreaterThan(60);
    for (const k of keys) expect(MESSAGES[k], k).toBeTruthy();
    for (const [k, m] of Object.entries(MESSAGES)) {
      expect(m.en, k).not.toMatch(/[\u4e00-\u9fff]/);
      expect(m.tw, k).toBeTruthy();
      // The same {placeholders} in every language.
      const holes = (s: string) => [...s.matchAll(/\{\w+\}/g)].map((x) => x[0]).sort();
      expect(holes(m.en), k).toEqual(holes(k));
      expect(holes(m.tw), k).toEqual(holes(k));
    }
    // The script fills in {placeholders} and strips 羽毛球 (backslashes survive the template string).
    expect(APP_JS).toContain(String.raw`.replace(/\{(\w+)\}/g`);
    expect(APP_JS).toContain(String.raw`.replace(/\s*羽毛球$/, " Badminton")`);
    // The script still parses with the texts in it.
    expect(() => new Function(APP_JS)).not.toThrow();
  });

  it("picks the saved language, else follows the browser's own (跟随系统)", () => {
    const req = (h: Record<string, string>) => new Request("https://x/", { headers: h });
    expect(langOf(req({ Cookie: "a=b; ops-lang=en" }))).toBe("en");
    expect(langOf(req({ "Accept-Language": "zh-TW,zh;q=0.9" }))).toBe("zh-TW");
    expect(langOf(req({ "Accept-Language": "en-US,en;q=0.9" }))).toBe("en");
    expect(langOf(req({ "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8" }))).toBe("zh-CN");
    expect(langOf(req({ "Accept-Language": "ja-JP,ja;q=0.9,zh-HK;q=0.8" }))).toBe("zh-TW");
    expect(langOf(req({ "Accept-Language": "fr-FR,fr;q=0.9,*;q=0.5" }))).toBe("en");
    expect(langOf(req({ Cookie: "ops-lang=xx" }))).toBe("zh-CN");
    // The device's languages, most wanted first; a program that names none gets the texts as written.
    expect(systemLang(["zh-Hant-HK", "en"])).toBe("zh-TW");
    expect(systemLang(["zh-Hans-US"])).toBe("zh-CN");
    expect(systemLang(["zh-SG"])).toBe("zh-CN");
    expect(systemLang(["en-GB", "zh-CN"])).toBe("en");
    expect(systemLang(["ko-KR"])).toBe("en");
    expect(systemLang([""])).toBe("zh-CN");
    expect(systemLang([])).toBe("zh-CN");
    expect(tr("en", "落后 {n}", { n: 2 })).toBe("2 behind");
  });

  it("remembers the choice from the 文A menu and draws the page in it", async () => {
    const res = await call("/lang/en");
    expect(res.headers.get("Location")).toBe("/");
    // Back to the page the menu was on, when that is one of this site's own.
    const from = (Referer: string) => call("/lang/en", { headers: { Referer } });
    expect((await from("https://badminton.llmat.dev/dev/release")).headers.get("Location")).toBe("/dev/release");
    expect((await from("https://evil.example/dev/release")).headers.get("Location")).toBe("/");
    expect(res.headers.get("Set-Cookie")).toMatch(/^ops-lang=en; Path=\/; Max-Age=\d+; Secure; SameSite=Lax$/);
    expect((await call("/lang/fr")).headers.get("Set-Cookie")).toBeNull();
    const page = await (await call("/dev/release?error=account", { headers: { Cookie: "ops-lang=en" } })).text();
    expect(page).toContain('<html lang="en">');
    expect(page).toContain("<title>Release Service</title>");
    expect(page).toContain("Sign in with Google");
    expect(page).toContain("This Google account can't be used (its email isn't verified).");
    expect(page).toContain('href="/lang/zh-TW"');
    const zh = await (await call("/dev/release")).text();
    expect(zh).toContain("<title>站点发布管理</title>");
    const res2 = await call("/api/state", { headers: { Cookie: "ops-lang=zh-TW" } });
    expect(await res2.json()).toEqual({ error: "請先登入" });
  });
});

describe("users: apply, approve, release engineers", () => {
  const as = async (email: string, path: string, init: RequestInit = {}, env = ENV) =>
    call(path, { ...init, headers: { Cookie: await signedIn(email), Origin: ENV.OPS_ORIGIN, ...init.headers } }, env);
  const apply = (email: string, fields: Record<string, string>, env = ENV) =>
    as(email, "/apply", { method: "POST", body: new URLSearchParams(fields) }, env);
  const decide = (email: string, action: string, by = "owner@example.com") =>
    as(by, "/api/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, action }),
    });
  const releaseAs = (email: string) =>
    as(email, "/api/release", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sites: ["sbbc"], tag: "v2026.11.10" }),
    });
  const restoreAs = (email: string) =>
    as(email, "/api/restore", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ site: "sbbc", tag: "v2026.11.10", confirm: "sbbc" }),
    });

  it("keeps the list: one application per account, a cap, decisions, removal", async () => {
    const book = new UserBook(memory());
    const first = await book.apply("a@x.com", "  Amy\u0007  ", "hi\nthere", new Date("2026-11-15T00:00:00Z"));
    expect(first).toMatchObject({ ok: true, isNew: true, user: { name: "Amy", note: "hi there", status: "pending" } });
    // Still waiting: the note may change, the first time stays.
    const again = await book.apply("a@x.com", "", "new note");
    expect(again).toMatchObject({ ok: true, isNew: false, user: { name: "Amy", note: "new note" } });
    expect(again.ok && again.user.appliedAt).toBe("2026-11-15T00:00:00.000Z");
    expect((await book.apply("b@x.com", "B".repeat(100), "n".repeat(500))).ok && true).toBe(true);
    expect((await book.get("b@x.com"))?.name).toHaveLength(60);
    expect((await book.get("b@x.com"))?.note).toHaveLength(200);
    await book.decide("a@x.com", "engineer");
    expect(await book.apply("a@x.com", "Amy", "")).toEqual({ ok: false, reason: "decided" });
    expect((await book.list()).map((u) => u.status)).toEqual(["pending", "engineer"]);
    expect(await book.decide("nobody@x.com", "viewer")).toBeNull();
    expect(await book.remove("a@x.com")).toBe(true);
    expect(await book.get("a@x.com")).toBeNull();

    // Waiting applications are capped; decided ones count only toward the overall cap.
    const full = new UserBook(memory());
    for (let i = 0; i < MAX_PENDING; i++) await full.apply(`u${i}@x.com`, "U", "");
    expect(await full.apply("late@x.com", "L", "")).toEqual({ ok: false, reason: "full" });
    await full.decide("u0@x.com", "rejected");
    expect((await full.apply("late@x.com", "L", "")).ok).toBe(true);
    for (let i = MAX_PENDING; i < MAX_USERS + 5; i++) {
      await full.apply(`u${i}@x.com`, "U", "");
      await full.decide(`u${i}@x.com`, "rejected");
    }
    expect(await full.apply("later@x.com", "L", "")).toEqual({ ok: false, reason: "full" });
  });

  it("gives the owner every power and others only what they were approved for", () => {
    const u = (status: "pending" | "viewer" | "engineer" | "rejected") =>
      ({ email: "a@x.com", name: "", note: "", status, appliedAt: "", decidedAt: null }) as const;
    expect(roleOf("owner@example.com", " Owner@example.com ", null)).toBe("owner");
    // A stored entry never changes the owner, and the owner's email in it gives nothing to others.
    expect(roleOf("owner@example.com", "owner@example.com", u("rejected"))).toBe("owner");
    expect(roleOf("a@x.com", "owner@example.com", u("engineer"))).toBe("engineer");
    expect(roleOf("a@x.com", "owner@example.com", u("viewer"))).toBe("viewer");
    expect(roleOf("a@x.com", "owner@example.com", u("pending"))).toBeNull();
    expect(roleOf("a@x.com", "owner@example.com", u("rejected"))).toBeNull();
    expect(roleOf("a@x.com", "owner@example.com", null)).toBeNull();
  });

  it("shows a new account the application form and nothing else", async () => {
    const page = await (await as("new@x.com", "/dev/release")).text();
    expect(page).toContain('action="/apply"');
    expect(page).not.toContain("/app.js");
    expect(page).toContain("Ke Li 批准了你才能查看");
    for (const path of ["/api/state", "/api/releases", "/api/users"])
      expect((await as("new@x.com", path)).status).toBe(403);
    expect((await releaseAs("new@x.com")).status).toBe(403);
  });

  it("takes an application, tells the developers' group once, and shows it waiting", async () => {
    const sent: string[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (_input, init) => {
      sent.push(JSON.parse(String(init?.body)).text);
      return new Response(null, { status: 204 });
    });
    const env = { ...ENV, TELEGRAM_DEV_BOT_TOKEN: "dev-bot", TELEGRAM_DEV_CHAT_ID: "-100" };
    expect((await apply("new@x.com", { name: " " }, env)).headers.get("Location")).toBe("/dev/release?error=name");
    expect(await users.get("new@x.com")).toBeNull();
    const res = await apply("new@x.com", { name: "Nina", note: "我是 SBBC 的组织者" }, env);
    expect(res.headers.get("Location")).toBe("/dev/release");
    await apply("new@x.com", { name: "Nina", note: "改一下说明" }, env);
    expect(sent).toEqual([
      "📝 Nina（new@x.com）申请使用发布管理网站：我是 SBBC 的组织者\n请到 https://badminton.llmat.dev/dev/release 审核",
    ]);
    const page = await (await as("new@x.com", "/dev/release")).text();
    expect(page).toContain("申请已提交");
    expect(page).toContain("改一下说明");
    expect(page).not.toContain('action="/apply"');
    // From another site: refused like every change.
    const forged = await call("/apply", {
      method: "POST",
      headers: { Cookie: await signedIn("other@x.com"), Origin: "https://evil.example" },
      body: new URLSearchParams({ name: "X" }),
    });
    expect(forged.status).toBe(403);
    expect(await users.get("other@x.com")).toBeNull();
  });

  it("lets only the owner see and decide applications", async () => {
    await users.apply("a@x.com", "Amy", "");
    await users.apply("b@x.com", "Bob", "");
    await users.decide("b@x.com", "engineer");
    expect((await as("b@x.com", "/api/users")).status).toBe(403);
    expect((await decide("a@x.com", "engineer", "b@x.com")).status).toBe(403);
    expect((await users.get("a@x.com"))?.status).toBe("pending");

    const list = (await (await as("owner@example.com", "/api/users")).json()) as { users: { email: string }[] };
    expect(list.users.map((u) => u.email)).toEqual(["a@x.com", "b@x.com"]);
    expect((await decide("a@x.com", "viewer")).status).toBe(200);
    expect((await users.get("a@x.com"))?.status).toBe("viewer");
    expect((await decide("a@x.com", "owner")).status).toBe(400);
    expect((await decide("owner@example.com", "rejected")).status).toBe(400);
    expect((await decide("ghost@x.com", "viewer")).status).toBe(404);
    expect((await decide("a@x.com", "remove")).status).toBe(200);
    expect(await users.get("a@x.com")).toBeNull();
  });

  it("lets viewers look but not release, roll back or restore", async () => {
    await users.apply("v@x.com", "Vic", "");
    await users.decide("v@x.com", "viewer");
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json([]));
    expect((await as("v@x.com", "/api/releases")).status).toBe(200);
    expect((await as("v@x.com", "/dev/release")).text()).resolves.toContain("/app.js");
    const refused = await releaseAs("v@x.com");
    expect(refused.status).toBe(403);
    expect(await refused.json()).toEqual({ error: "只有发布工程师可以发布、回滚和恢复" });
    expect((await restoreAs("v@x.com")).status).toBe(403);
    // Only GitHub's release list was read: nothing was dispatched.
    expect(vi.mocked(fetch).mock.calls.every(([u]) => !String(u).includes("dispatches"))).toBe(true);
  });

  it("lets release engineers release and names them in the notice; taking access away is immediate", async () => {
    await users.apply("e@x.com", "Eve", "");
    await users.decide("e@x.com", "engineer");
    const sent: { url: string; text?: string }[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      sent.push({ url: String(input), text: JSON.parse(String(init?.body)).text });
      return new Response(null, { status: 204 });
    });
    const env = { ...ENV, TELEGRAM_DEV_BOT_TOKEN: "dev-bot", TELEGRAM_DEV_CHAT_ID: "-100" };
    const res = await as(
      "e@x.com",
      "/api/release",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sites: ["sbbc"], tag: "v2026.11.10" }),
      },
      env,
    );
    expect(res.status).toBe(200);
    expect(sent.find((m) => m.url.includes("telegram"))?.text).toContain("🚀 Eve 从发布管理网站开始发布");
    expect((await restoreAs("e@x.com")).status).toBe(200);
    await decide("e@x.com", "rejected");
    expect((await releaseAs("e@x.com")).status).toBe(403);
    expect((await as("e@x.com", "/api/releases")).status).toBe(403);
    expect(await (await as("e@x.com", "/dev/release")).text()).toContain("这个账号没有权限");
  });
});

describe("总入口: the groups and events of whoever signs in", () => {
  const as = async (email: string, path: string, headers: Record<string, string> = {}, env = ENV) =>
    call(path, { headers: { Cookie: await signedIn(email), ...headers } }, env);
  const answer = {
    site: { name: "SBBC 羽毛球" },
    member: { name: "小明", pending: false, role: "organizer", unpaidCents: 2392 },
    events: [
      {
        code: "26-1120",
        date: "2026-11-20",
        startTime: "19:00",
        endTime: "21:00",
        location: "<b>Bay</b> Badminton",
        title: "",
        status: "open",
        headcount: 7,
        signedUp: true,
        startAt: "2026-11-21T03:00:00.000Z",
        timeZone: "America/Los_Angeles",
        more: "left out",
      },
      { code: "bad code!", date: "2026-11-21", startTime: "19:00", endTime: "21:00" },
    ],
  };
  /** The sites: sbbc knows the account, Jay's doesn't, the rest are not taking part or down. */
  function sites(asked: { url: string; token: string }[] = []) {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input instanceof Request ? input.url : input);
      asked.push({ url, token: new Headers(init?.headers).get("Authorization")?.replace("Bearer ", "") ?? "" });
      if (url === "https://sbbc.llmat.dev/api/hub/me") return Response.json(answer);
      if (url === "https://jaysbadminton.llmat.dev/api/hub/me")
        return Response.json({ site: { name: "Jay's 羽毛球" }, member: null, events: [] });
      if (url === "https://coco.llmat.dev/api/hub/me") throw new Error("down");
      return Response.json({ error: "x" }, { status: 404 });
    });
    return asked;
  }

  it("asks visitors to sign in and asks no site anything", async () => {
    const asked = sites();
    const page = await (await call("/")).text();
    expect(page).toContain('href="/login"');
    // What Rally is, the four things it does, and the two links Google's review looks for (Ke Li 2026-12-31).
    expect(page).toContain("约球、报名、算账");
    for (const point of ["点一下就报名", "打完自动算账", "付了就自动记上", "现场排场地"]) expect(page).toContain(point);
    expect(page).toMatch(/href="https:\/\/[^"]+\/privacy"/);
    expect(page).toMatch(/href="https:\/\/[^"]+\/terms"/);
    expect(page).not.toContain("/dev");
    expect(asked).toEqual([]);
  });

  it("sends anyone signed in to the tabs in the groups' web app, and tells it their groups", async () => {
    sites();
    // 我的群, 活动 and 我的 are pages there (Ke Li 2026-12-24): opened signed in, whichever was asked for.
    for (const [path, to] of [
      ["/", "%2Fgroups"],
      ["/events", "%2Fgroups%2Fevents"],
      ["/me", "%2Fgroups%2Fme"],
    ]) {
      const res = await as("member@x.com", path!);
      expect(res.status).toBe(302);
      expect(res.headers.get("Location")).toBe(`/enter?to=${to}`);
    }
    expect((await call("/enter?to=/groups/events")).headers.get("Location")).toBe("/groups/events");
    // A browser the groups' pages are signed in on already goes straight there, signed in here or not:
    // no note and no new sign-in at every opening. One that came back with an error sees it.
    for (const [path, to] of [
      ["/", "/groups"],
      ["/events", "/groups/events"],
    ]) {
      const res = await call(path!, { headers: { Cookie: "jb_member=abc" }, redirect: "manual" });
      expect(res.status).toBe(302);
      expect(res.headers.get("Location")).toBe(to);
    }
    const failed = await call("/?error=login", { headers: { Cookie: "jb_member=abc" }, redirect: "manual" });
    expect(failed.status).toBe(200);
    // What those pages show: each group with its events, what is owed and the role, and where it is.
    const home = (await (await as("member@x.com", "/home.json")).json()) as {
      groups: Record<string, unknown>[];
      partial?: boolean;
    };
    // Every site answered, some with "not here" (404): nothing is missing.
    expect(home).not.toHaveProperty("partial");
    expect(home.groups).toEqual([
      {
        name: "SBBC 羽毛球",
        color: expect.stringMatching(/^#[0-9a-f]{6}$/),
        home: "https://sbbc.llmat.dev",
        member: { name: "小明", pending: false, role: "organizer", unpaidCents: 2392 },
        // An event a site describes badly is left out.
        events: [
          expect.objectContaining({
            code: "26-1120",
            signedUp: true,
            headcount: 7,
            // The moment and the group's zone, so that the page can say whose clock a time is on.
            startAt: "2026-11-21T03:00:00.000Z",
            timeZone: "America/Los_Angeles",
          }),
        ],
      },
    ]);
    // Only for whoever is signed in to Rally.
    expect((await call("/home.json")).status).toBe(401);
  });

  it("says so when a site didn't answer, instead of showing fewer groups as if that were all", async () => {
    for (const fail of [() => Promise.reject(new Error("timed out")), async () => new Response("x", { status: 503 })]) {
      vi.spyOn(globalThis, "fetch").mockImplementation(async (input) =>
        String(input) === "https://sbbc.llmat.dev/api/hub/me" ? fail() : Response.json({ error: "x" }, { status: 404 }),
      );
      expect(await (await as("member@x.com", "/home.json")).json()).toEqual({ groups: [], partial: true });
      vi.restoreAllMocks();
    }
  });

  it("keeps the way in, the language and the health check its own", async () => {
    sites();
    const page = await (await call("/")).text();
    // Drawn with the groups' own stylesheet, in the look chosen there (Ke Li 2026-12-24).
    expect(page).toContain('<link rel="stylesheet" href="/api/groups/look.css">');
    expect(page).toContain('<script src="/theme-init.js"></script>');
    expect(page).toContain('href="/lang/en"');
    expect(page.match(/<script/g)).toHaveLength(1);
    expect((await call("/mode/dark")).headers.get("Set-Cookie")).toBeNull();
    const back = await call("/lang/en", { headers: { Referer: "https://badminton.llmat.dev/me" } });
    expect(back.headers.get("Location")).toBe("/me");
    expect((await call("/hub.css")).headers.get("Content-Type")).toContain("text/css");
    // Rally deployed by a release says which (the release smoke test reads it).
    expect(await (await call("/health")).json()).toEqual({ ok: true });
    expect(await (await call("/health", {}, { ...ENV, APP_VERSION: "v2026.12.24" })).json()).toEqual({
      ok: true,
      version: "v2026.12.24",
    });
  });

  it("signs each question for one site only, with a key the sites can check", async () => {
    const asked = sites();
    await as("member@x.com", "/home.json");
    const { keys } = (await (await call("/.well-known/jwks.json")).json()) as { keys: JWK[] };
    expect(keys).toHaveLength(1);
    expect(keys[0]).not.toHaveProperty("d");
    const sbbc = asked.find((a) => a.url.startsWith("https://sbbc.llmat.dev/"))!;
    const { payload } = await jwtVerify(sbbc.token, await importJWK(keys[0]!, "ES256"), {
      issuer: "https://badminton.llmat.dev",
      audience: "https://sbbc.llmat.dev",
      maxTokenAge: 120,
    });
    expect(payload.email).toBe("member@x.com");
    // The same key every time, and the test site's groups are never listed beside the real ones, not for
    // those who work on the sites either (Ke Li 2026-12-24).
    expect(((await (await call("/.well-known/jwks.json")).json()) as { keys: JWK[] }).keys[0]!.kid).toBe(keys[0]!.kid);
    const env = { ...ENV, STAGING_DOMAIN: "staging.jaysbadminton.llmat.dev" };
    asked.length = 0;
    await as("member@x.com", "/home.json", {}, env);
    expect(asked.some((a) => a.url.includes("staging."))).toBe(false);
    await as("owner@example.com", "/home.json", {}, env);
    expect(asked.some((a) => a.url.includes("staging."))).toBe(false);
    expect(asked.some((a) => a.url.includes("sbbc."))).toBe(true);
  });

  it("replaces its signing key when the owner says so: the old one is vouched for a few minutes, then gone", async () => {
    const asked = sites();
    const kidOf = (token: string) => decodeProtectedHeader(token).kid;
    const replace = async (email: string, body: unknown = { confirm: "rotate" }) =>
      call("/api/hub-key", {
        method: "POST",
        headers: { Cookie: await signedIn(email), Origin: ENV.OPS_ORIGIN, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    await as("member@x.com", "/home.json");
    const before = kidOf(asked.at(-1)!.token);
    const kept = await users.hubKey();
    const pass = await appPass(ENV, kept, newSignIn({ provider: "google", sub: "g1", email: "member@x.com" }));
    expect((await readPass(ENV, kept, `Bearer ${pass}`, users)).email).toBe("member@x.com");

    // Only the owner, and only when it is plainly meant.
    await users.apply("eng@x.com", "Eng", "");
    await users.decide("eng@x.com", "engineer");
    expect((await replace("eng@x.com")).status).toBe(403);
    expect((await replace("owner@example.com", {})).status).toBe(400);
    expect((await users.hubKey()).kid).toBe(kept.kid);

    const done = await replace("owner@example.com");
    expect(done.status).toBe(200);
    const now = await users.hubKey();
    expect(now.kid).not.toBe(kept.kid);
    expect(await done.json()).toEqual({ ok: true, kid: now.kid.slice(0, 8) });
    // The next question is signed with the new one, which the sites find in the published set; the one
    // before is still there, its public half only, for what was signed a moment ago.
    asked.length = 0;
    await as("member@x.com", "/home.json");
    expect(kidOf(asked.at(-1)!.token)).toBe(now.kid);
    expect(before).toBe(kept.kid);
    // Another Worker goes on with the key it read for at most a minute.
    forgetHubKey();
    const read = vi.fn(async () => now);
    expect((await keptHubKey(async () => kept, 1000)).kid).toBe(kept.kid);
    expect((await keptHubKey(read, 60_000)).kid).toBe(kept.kid);
    expect((await keptHubKey(read, 61_001)).kid).toBe(now.kid);
    expect(read).toHaveBeenCalledTimes(1);
    forgetHubKey();
    const { keys } = (await (await call("/.well-known/jwks.json")).json()) as { keys: JWK[] };
    expect(keys.map((k) => k.kid)).toEqual([now.kid, kept.kid]);
    expect(JSON.stringify(keys)).not.toContain('"d"');
    await jwtVerify(asked.at(-1)!.token, await importJWK(keys[0]!, "ES256"), { issuer: ENV.OPS_ORIGIN });
    // A few minutes on it is no longer vouched for; and the app's passes it signed ended at once.
    const later = Date.now() + HUB_KEY_OVERLAP_MS + 1;
    expect((await users.hubPublicKeys(undefined, later)).map((k) => k.kid)).toEqual([now.kid]);
    expect((await users.hubPublicKeys()).map((k) => k.kid)).toEqual([now.kid]);
    await expect(readPass(ENV, now, `Bearer ${pass}`, users)).rejects.toMatchObject({ status: 401 });
  });

  it("lists the groups on the website of all groups below its address", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      if (String(input) !== "https://badminton.llmat.dev/api/hub/groups") return Response.json({}, { status: 404 });
      return Response.json({
        enter: true,
        groups: [
          { ...answer, slug: "sv-weekend", color: "#6d8fb0", site: { name: "SV 周末" } },
          { ...answer, slug: "../evil", site: { name: "Evil" } },
        ],
      });
    });
    const home = (await (await as("member@x.com", "/home.json")).json()) as { groups: Record<string, unknown>[] };
    expect(home.groups).toEqual([
      expect.objectContaining({ name: "SV 周末", color: "#6d8fb0", home: "https://badminton.llmat.dev/g/sv-weekend" }),
    ]);
    // Every other site said no (404), which is an answer: nothing is missing.
    expect(home).not.toHaveProperty("partial");
    expect(home).not.toHaveProperty("more");
    // Someone in more groups than one answer holds: how many are left out is passed on, if it is a count.
    for (const [more, said] of [
      [2, 2],
      [0, undefined],
      ["many", undefined],
      [1e9, 9999],
    ] as const) {
      vi.spyOn(globalThis, "fetch").mockImplementation(async (input) =>
        String(input) === "https://badminton.llmat.dev/api/hub/groups"
          ? Response.json({ groups: [{ ...answer, slug: "sv-weekend", site: { name: "SV 周末" } }], more })
          : Response.json({}, { status: 404 }),
      );
      expect(((await (await as("member@x.com", "/home.json")).json()) as { more?: number }).more).toBe(said);
    }
    // In no group: nothing, and the page says how to get one listed.
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({}, { status: 404 }));
    expect(await (await as("nobody@x.com", "/home.json")).json()).toEqual({ groups: [] });
  });

  it("leads no one from Rally to 站点管理, not even the developer", async () => {
    sites();
    const home = await (await as("owner@example.com", "/")).text();
    expect(home).not.toContain('href="/dev');
    expect(home).not.toContain("开发者设置");
    // An old link to 开发者设置 goes to 站点管理 itself.
    expect((await as("owner@example.com", "/dev")).headers.get("Location")).toBe("/dev/release");
    const release = await (await as("owner@example.com", "/dev/release")).text();
    expect(release).toContain("/app.js");
    // Signed out: the Release Service's own sign-in, which comes back to it.
    expect((await call("/dev")).headers.get("Location")).toBe("/dev/release");
    expect(await (await call("/dev/release")).text()).toContain('href="/login?next=dev"');
  });
});

describe("站点管理 at an address of its own", () => {
  const NEW = "https://badminton-release.llmat.dev";
  const BOTH = { ...ENV, RELEASE_ORIGIN: NEW };
  const MOVED = { ...BOTH, RELEASE_MOVED: "1" };
  const at = async (path: string, init: RequestInit = {}, env: Env = BOTH) => {
    const ctx = createExecutionContext();
    const res = await ops.fetch(new Request(`${NEW}${path}`, init), env, ctx);
    await waitOnExecutionContext(ctx);
    return res;
  };
  const session = async () => `__Host-ops=${await sign(ENV.OPS_SESSION_KEY!, "release owner@example.com", 3600)}`;

  it("signs in there, with its own callback and session", async () => {
    const page = await (await at("/")).text();
    expect(page).toContain('href="/login"');
    // It stands alone: no way into Rally (Ke Li 2026-12-24).
    expect(page).not.toContain('href="https://badminton.llmat.dev/"');
    const google = new URL((await at("/login")).headers.get("Location")!);
    expect(google.searchParams.get("redirect_uri")).toBe(`${NEW}/auth/callback`);
    // The release site needs the address alone.
    expect(google.searchParams.get("scope")).toBe("openid email");
    expect(await (await at("/", { headers: { Cookie: await session() } })).text()).toContain("/app.js");
    // A session of one address is none at the other.
    expect((await at("/api/users", { headers: { Cookie: await signedIn() } })).status).toBe(401);
    expect((await call("/api/users", { headers: { Cookie: await session() } }, BOTH)).status).toBe(401);
    expect((await at("/api/users", { headers: { Cookie: await session() } })).status).toBe(200);
  });

  it("takes changes only from its own page, and has none of the 总入口", async () => {
    const post = async (Origin: string) =>
      at("/api/release", {
        method: "POST",
        headers: { Cookie: await session(), Origin, "Content-Type": "application/json" },
        body: "{}",
      });
    expect((await post(ENV.OPS_ORIGIN)).status).toBe(403);
    expect((await post(NEW)).status).toBe(400); // past the check: no sites chosen
    expect((await at("/dev/release")).headers.get("Location")).toBe("/");
    expect((await at("/.well-known/jwks.json")).status).toBe(401);
    expect((await at("/api/app/groups", { method: "POST" })).status).toBe(403);
  });

  it("leaves the old address as it was until it has moved, then forwards from there", async () => {
    const owner = { headers: { Cookie: await signedIn(), Origin: ENV.OPS_ORIGIN } };
    expect(await (await call("/dev/release", owner, BOTH)).text()).toContain("/app.js");
    for (const path of ["/dev", "/dev/release", "/login?next=dev"])
      expect((await call(path, owner, MOVED)).headers.get("Location")).toBe(`${NEW}/`);
    for (const path of ["/apply", "/api/state", "/api/releases", "/api/release", "/api/restore", "/api/users"]) {
      expect((await call(path, owner, MOVED)).status).toBe(404);
      expect((await call(path, { ...owner, method: "POST", body: "{}" }, MOVED)).status).toBe(404);
    }
    // The 总入口 itself stays.
    expect((await call("/login", {}, MOVED)).headers.get("Location")).toContain("accounts.google.com");
    expect((await at("/", {}, MOVED)).status).toBe(200);
  });
});

describe("the phone app's account: one sign-in for every group", () => {
  const APP = "capacitor://localhost";
  const env: Env = { ...ENV, GOOGLE_NATIVE_CLIENT_IDS: "ios-client", APPLE_NATIVE_CLIENT_IDS: "dev.llmat.badminton" };
  let googleKey: CryptoKey, appleKey: CryptoKey, googleJwk: JWK, appleJwk: JWK;
  const asked: { url: string; token: string }[] = [];
  async function providers() {
    if (!googleKey) {
      const g = await generateKeyPair("RS256", { extractable: true });
      const a = await generateKeyPair("RS256", { extractable: true });
      googleKey = g.privateKey;
      appleKey = a.privateKey;
      googleJwk = { ...(await exportJWK(g.publicKey)), kid: "g", alg: "RS256", use: "sig" };
      appleJwk = { ...(await exportJWK(a.publicKey)), kid: "a", alg: "RS256", use: "sig" };
    }
    asked.length = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input instanceof Request ? input.url : input);
      if (url === "https://www.googleapis.com/oauth2/v3/certs") return Response.json({ keys: [googleJwk] });
      if (url === "https://appleid.apple.com/auth/keys") return Response.json({ keys: [appleJwk] });
      asked.push({ url, token: new Headers(init?.headers).get("Authorization")?.replace("Bearer ", "") ?? "" });
      if (url === "https://sbbc.llmat.dev/api/hub/me")
        return Response.json({
          site: { name: "SBBC 羽毛球" },
          member: { name: "小明", pending: false, role: "member", unpaidCents: 2392 },
          events: [
            {
              code: "26-1211",
              date: "2026-12-11",
              startTime: "19:00",
              endTime: "21:00",
              status: "open",
              signedUp: true,
            },
          ],
        });
      return Response.json({ site: { name: "x" }, member: null, events: [] });
    });
  }
  const token = (who: "google" | "apple", o: { aud?: string; iat?: number; claims?: Record<string, unknown> } = {}) =>
    new SignJWT(
      who === "google"
        ? { email: "Member@x.com", email_verified: true, ...o.claims }
        : { email: "r@privaterelay.appleid.com", email_verified: "true", ...o.claims },
    )
      .setProtectedHeader({ alg: "RS256", kid: who === "google" ? "g" : "a" })
      .setSubject(who === "google" ? "1234567890" : "001234.apple.0001")
      .setIssuer(who === "google" ? "https://accounts.google.com" : "https://appleid.apple.com")
      .setAudience(o.aud ?? (who === "google" ? "ios-client" : "dev.llmat.badminton"))
      .setIssuedAt(o.iat)
      .setExpirationTime("1h")
      .sign(who === "google" ? googleKey : appleKey);
  const app = (path: string, body: unknown, pass?: string, e = env, origin = APP) =>
    call(
      path,
      {
        method: "POST",
        headers: {
          Origin: origin,
          "Content-Type": "application/json",
          ...(pass ? { Authorization: `Bearer ${pass}` } : {}),
        },
        body: JSON.stringify(body),
      },
      e,
    );
  const signIn = async (who: "google" | "apple") =>
    (await (await app("/api/app/signin", { provider: who, token: await token(who) })).json()) as {
      pass: string;
      account: { provider: string; email: string };
    };

  it("answers the app's own page, and no website's", async () => {
    await providers();
    const pre = await call("/api/app/signin", { method: "OPTIONS", headers: { Origin: APP } }, env);
    expect(pre.status).toBe(204);
    expect(pre.headers.get("Access-Control-Allow-Origin")).toBe(APP);
    const res = await app("/api/app/signin", { provider: "google", token: await token("google") });
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe(APP);
    // A page elsewhere gets an answer its browser won't let it read, and has no pass to send anyway.
    const web = await app("/api/app/groups", {}, undefined, env, "https://evil.example");
    expect(web.headers.get("Access-Control-Allow-Origin")).toBeNull();
    expect(web.status).toBe(401);
  });

  it("signs the app in with the phone's Google account or Apple ID, and nothing else", async () => {
    await providers();
    expect((await signIn("google")).account).toEqual({ provider: "google", email: "member@x.com" });
    expect((await signIn("apple")).account).toEqual({ provider: "apple", email: "r@privaterelay.appleid.com" });
    const refused = async (body: unknown, status = 401, e = env) =>
      expect((await app("/api/app/signin", body, undefined, e)).status).toBe(status);
    await refused({ provider: "google", token: "nonsense" });
    await refused({ provider: "google", token: await token("google", { aud: "another-app" }) });
    await refused({ provider: "google", token: await token("google", { iat: Math.floor(Date.now() / 1000) - 900 }) });
    await refused({ provider: "google", token: await token("google", { claims: { email_verified: false } }) });
    await refused({ provider: "google", token: await token("apple") });
    await refused({ provider: "apple", token: await token("apple", { aud: "another.app" }) });
    await refused({ provider: "apple", token: await token("apple", { claims: { email: undefined } }) }, 400);
    await refused({ provider: "facebook", token: await token("google") });
    // Off until the app's IDs are set.
    await refused({ provider: "google", token: await token("google") }, 404, ENV);
    await refused({ provider: "apple", token: await token("apple") }, 404, ENV);
  });

  it("lists the account's groups and renews the pass", async () => {
    await providers();
    const { pass } = await signIn("google");
    const res = await app("/api/app/groups", {}, pass);
    const data = (await res.json()) as { pass: string; groups: unknown[]; account: unknown };
    expect(data.account).toEqual({ provider: "google", email: "member@x.com" });
    expect(data.groups).toEqual([
      {
        origin: "https://sbbc.llmat.dev",
        name: "SBBC 羽毛球",
        color: "#3d7bd9",
        member: { name: "小明", pending: false, role: "member", unpaidCents: 2392 },
        next: { date: "2026-12-11", startTime: "19:00", signedUp: true },
      },
    ]);
    expect((await app("/api/app/groups", {}, data.pass)).status).toBe(200);
    // Rally's own pages in the app ask as the same account: the groups as /home.json gives them, from the
    // page's own address (no Origin of the app's), and a renewed pass.
    const home = await call(
      "/api/app/home",
      { method: "POST", headers: { Authorization: `Bearer ${pass}`, "Content-Type": "application/json" }, body: "{}" },
      env,
    );
    const drawn = (await home.json()) as { pass: string; groups: Record<string, unknown>[] };
    expect(drawn.groups).toEqual([
      expect.objectContaining({
        name: "SBBC 羽毛球",
        home: "https://sbbc.llmat.dev",
        member: expect.objectContaining({ name: "小明", unpaidCents: 2392 }),
        events: [expect.objectContaining({ date: "2026-12-11", signedUp: true })],
      }),
    ]);
    expect((await app("/api/app/groups", {}, drawn.pass)).status).toBe(200);
    expect((await app("/api/app/home", {})).status).toBe(401);
    // The sites were asked about the Google account by its number; an Apple ID by itself.
    const { keys } = (await (await call("/.well-known/jwks.json")).json()) as { keys: JWK[] };
    const claims = async (t: string) => (await jwtVerify(t, await importJWK(keys[0]!, "ES256"))).payload;
    expect(await claims(asked.find((a) => a.url.includes("sbbc"))!.token)).toMatchObject({
      email: "member@x.com",
      sub: "1234567890",
    });
    asked.length = 0;
    await app("/api/app/groups", {}, (await signIn("apple")).pass);
    const q = await claims(asked.find((a) => a.url.includes("sbbc"))!.token);
    expect(q).toMatchObject({ apple: "001234.apple.0001" });
    expect(q.sub).toBeUndefined();
    expect(q.email).toBeUndefined();
    // Nothing without a pass, with a forged one, or with a note meant for a site.
    expect((await app("/api/app/groups", {})).status).toBe(401);
    expect((await app("/api/app/groups", {}, "a.b.c")).status).toBe(401);
    const note = (
      (await (await app("/api/app/enter", { origin: "https://sbbc.llmat.dev" }, pass)).json()) as { note: string }
    ).note;
    expect((await app("/api/app/groups", {}, note)).status).toBe(401);
  });

  it("refuses a pass once its sign-in is signed out, on every copy and renewal, and after a year", async () => {
    await providers();
    const { pass } = await signIn("google");
    const renewed = ((await (await app("/api/app/groups", {}, pass)).json()) as { pass: string }).pass;
    const other = (await signIn("google")).pass;
    const out = await app("/api/app/signout", {}, pass);
    expect(out.status).toBe(200);
    expect(out.headers.get("Access-Control-Allow-Origin")).toBe(APP);
    for (const p of [pass, renewed]) {
      expect((await app("/api/app/groups", {}, p)).status).toBe(401);
      expect((await app("/api/app/enter", { origin: "https://sbbc.llmat.dev" }, p)).status).toBe(401);
    }
    // Another sign-in of the same account (another phone) is not signed out.
    expect((await app("/api/app/groups", {}, other)).status).toBe(200);
    // Signing out again, or with nonsense, is fine and changes nothing.
    expect((await app("/api/app/signout", {}, pass)).status).toBe(200);
    expect((await app("/api/app/signout", {}, "a.b.c")).status).toBe(200);
    expect((await app("/api/app/groups", {}, other)).status).toBe(200);
    // A pass from a sign-in over a year old, however often renewed, and one with no sign-in number.
    const key = await newHubKey();
    const signer = await importJWK(key.privateJwk, "ES256");
    const forge = (claims: Record<string, unknown>) =>
      new SignJWT({ p: "google", email: "member@x.com", ...claims })
        .setProtectedHeader({ alg: "ES256", kid: key.kid })
        .setSubject("1234567890")
        .setIssuer("https://badminton.llmat.dev")
        .setAudience("https://badminton.llmat.dev/app")
        .setIssuedAt()
        .setExpirationTime("90d")
        .sign(signer);
    const read = async (claims: Record<string, unknown>) =>
      readPass(env, key, `Bearer ${await forge(claims)}`, users).then(
        (a) => a.sid,
        (e: AppError) => e.status,
      );
    const now = Math.floor(Date.now() / 1000);
    expect(await read({ sid: "s1", at: now - 366 * 86400 })).toBe(401);
    expect(await read({ sid: "s1", at: now - 300 * 86400 })).toBe("s1");
    expect(await read({ at: now })).toBe(401);
    await users.revokeApp("s1", Date.now() + 1000);
    expect(await read({ sid: "s1", at: now })).toBe(401);
  });

  it("forgets signed-out sign-ins once their passes have run out", async () => {
    const store = memory();
    const book = new UserBook(store);
    await book.revokeApp("old", 1000, 0);
    await book.revokeApp("new", 5000, 2000);
    expect(await book.appRevoked("old")).toBe(false);
    expect(await book.appRevoked("new")).toBe(true);
    expect([...store.map.keys()]).toEqual(["appout:new"]);
    // The same for the web's: gone once the cookie would have run out by itself.
    await book.signOutWeb("old", 1000, null, 0);
    await book.signOutWeb("new", 9000, null, 2000);
    expect((await book.visitor("a@x.com", "old", 0)).out).toBe(false);
    expect((await book.visitor("a@x.com", "new", 0)).out).toBe(true);
    expect([...store.map.keys()]).toEqual(["appout:new", "webout:new"]);
  });

  it("gives a note that signs one group's site in, for that site only", async () => {
    await providers();
    const { pass } = await signIn("google");
    const res = await app("/api/app/enter", { origin: "https://sbbc.llmat.dev" }, pass);
    const { note } = (await res.json()) as { note: string };
    const { keys } = (await (await call("/.well-known/jwks.json")).json()) as { keys: JWK[] };
    const { payload } = await jwtVerify(note, await importJWK(keys[0]!, "ES256"), {
      issuer: "https://badminton.llmat.dev",
      audience: "https://sbbc.llmat.dev",
      maxTokenAge: 120,
    });
    expect(payload).toMatchObject({ use: "signin", google: { sub: "1234567890", email: "member@x.com" } });
    expect(payload.jti).toBeTruthy();
    expect(payload.exp! - payload.iat!).toBe(120);
    const apple = await app("/api/app/enter", { origin: "https://sbbc.llmat.dev" }, (await signIn("apple")).pass);
    const a = (await jwtVerify(((await apple.json()) as { note: string }).note, await importJWK(keys[0]!, "ES256")))
      .payload;
    expect(a).toMatchObject({ use: "signin", apple: { sub: "001234.apple.0001" } });
    expect(a.google).toBeUndefined();
    // Only the groups' sites, and the test site only for those who work on them.
    expect((await app("/api/app/enter", { origin: "https://evil.example" }, pass)).status).toBe(404);
    expect((await app("/api/app/enter", { origin: "https://badminton.llmat.dev" }, pass)).status).toBe(404);
    expect((await app("/api/app/enter", { origin: "https://sbbc.llmat.dev/g/x" }, pass)).status).toBe(404);
    // A group on the website of all groups: a note for that website, where its groups share who is signed in.
    const g = await app("/api/app/enter", { origin: "https://badminton.llmat.dev/g/sv-weekend" }, pass);
    const forGroup = await jwtVerify(((await g.json()) as { note: string }).note, await importJWK(keys[0]!, "ES256"));
    expect(forGroup.payload.aud).toBe("https://badminton.llmat.dev");
    const staging = { ...env, STAGING_DOMAIN: "staging.jaysbadminton.llmat.dev" };
    const test = { origin: "https://staging.jaysbadminton.llmat.dev" };
    expect((await app("/api/app/enter", test, pass, staging)).status).toBe(404);
    const owner = (await (
      await app("/api/app/signin", {
        provider: "google",
        token: await token("google", { claims: { email: "owner@example.com" } }),
      })
    ).json()) as { pass: string };
    expect((await app("/api/app/enter", test, owner.pass, staging)).status).toBe(200);
    expect((await app("/api/app/enter", { origin: "https://sbbc.llmat.dev" })).status).toBe(401);
  });
});

describe("from the 总入口 into a group at the same address", () => {
  const account = async (email: string) =>
    `__Host-ops-sub=${await sign(ENV.OPS_SESSION_KEY!, "1234567890 member@x.com", 3600)}; ${await signedIn(email)}`;
  const go = async (to: string, Cookie = "") =>
    call(`/enter?to=${encodeURIComponent(to)}`, { headers: { Cookie }, redirect: "manual" });

  it("sends the signed-in visitor on with a note for this browser only", async () => {
    const res = await go("/g/sv-weekend/e/26-1105", await account("member@x.com"));
    expect(res.status).toBe(302);
    const to = new URL(res.headers.get("location")!, ENV.OPS_ORIGIN);
    expect(to.origin + to.pathname).toBe("https://badminton.llmat.dev/g/sv-weekend/api/auth/hub");
    expect(to.searchParams.get("next")).toBe("/e/26-1105");
    const { keys } = (await (await call("/.well-known/jwks.json")).json()) as { keys: JWK[] };
    const { payload } = await jwtVerify(to.searchParams.get("note")!, await importJWK(keys[0]!, "ES256"), {
      issuer: ENV.OPS_ORIGIN,
      audience: "https://badminton.llmat.dev",
    });
    expect(payload).toMatchObject({ use: "signin", google: { sub: "1234567890", email: "member@x.com" } });
    const cookie = res.headers.get("set-cookie")!;
    expect(cookie).toMatch(/HttpOnly/i);
    const number = cookie.match(/__Host-enter=([^;]+)/)![1]!;
    const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(number));
    expect(payload.browser).toBe([...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join(""));
    const manage = await go("/groups/manage", await account("member@x.com"));
    expect(manage.headers.get("location")).toContain("next=%2Fgroups%2Fmanage");
    const groups = await go("/groups", await account("member@x.com"));
    expect(groups.headers.get("location")).toMatch(/^\/api\/auth\/hub\?/);
  });

  it("passes the Google picture its sign-in came with on in the note (Ke Li 2026-12-28)", async () => {
    const PIC = "https://lh3.googleusercontent.com/a/member=s96-c";
    const noted = async (kept: string) => {
      const res = await go(
        "/groups/me",
        `__Host-ops-sub=${await sign(ENV.OPS_SESSION_KEY!, kept, 3600)}; ${await signedIn("member@x.com")}`,
      );
      const note = new URL(res.headers.get("location")!, ENV.OPS_ORIGIN).searchParams.get("note")!;
      return (decodeJwt(note) as { google: object }).google;
    };
    expect(await noted(`1234567890 member@x.com ${PIC}`)).toEqual({
      sub: "1234567890",
      email: "member@x.com",
      picture: PIC,
    });
    // Only an address of Google's picture hosts, and a sign-in from before has none.
    expect(await noted("1234567890 member@x.com https://evil.example/a.png")).not.toHaveProperty("picture");
    expect(await noted("1234567890 member@x.com")).not.toHaveProperty("picture");
  });

  it("opens the page as it is for others, and nothing but the groups' pages", async () => {
    expect((await go("/g/sv-weekend/me")).headers.get("location")).toBe("/g/sv-weekend/me");
    // The two cookies are not the same account's.
    expect((await go("/g/sv-weekend/me", await account("owner@example.com"))).headers.get("location")).toBe(
      "/g/sv-weekend/me",
    );
    for (const to of ["https://evil.example/me", "//evil.example/me", "/g/x/api/auth/logout", "/dev", ""])
      expect((await go(to, await account("member@x.com"))).headers.get("location")).toBe("/");
  });

  it("signs out of those groups as well", async () => {
    const res = await call("/logout", { method: "POST", headers: { Origin: ENV.OPS_ORIGIN }, redirect: "manual" });
    expect(res.headers.get("set-cookie")).toMatch(/__Host-ops=;.*__Host-ops-sub=;.*jb_member=;/);
  });

  it("ends the sign-in itself at sign-out, so a copy of the cookie is refused", async () => {
    const cookie = await signedIn("member@x.com");
    const other = `__Host-ops=${await sign(ENV.OPS_SESSION_KEY!, "member@x.com", 7200)}`;
    const home = (c: string) => call("/home.json", { headers: { Cookie: c } }).then((r) => r.status);
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({}, { status: 404 }));
    expect(await home(cookie)).toBe(200);
    // The groups' pages sign out here first and end their own sign-in after it: their cookie stays for that.
    const out = await call("/logout?own=1", { method: "POST", headers: { Cookie: cookie, Origin: ENV.OPS_ORIGIN } });
    expect(out.status).toBe(200);
    expect(out.headers.get("set-cookie")).toMatch(/__Host-ops=;.*__Host-ops-sub=;/);
    expect(out.headers.get("set-cookie")).not.toContain("jb_member");
    expect(await home(cookie)).toBe(401);
    // Another sign-in of the same account (another browser) is not signed out.
    expect(await home(other)).toBe(200);
    // Signing out with no sign-in, or a made-up one, is fine and ends nobody's.
    await call("/logout", { method: "POST", headers: { Cookie: "__Host-ops=a~1~b", Origin: ENV.OPS_ORIGIN } });
    expect(await home(other)).toBe(200);
  });

  it("signs out on every device when asked: each sign-in so far, on the web and in the app", async () => {
    const mine = await signedIn("member@x.com");
    const elsewhere = `__Host-ops=${await sign(ENV.OPS_SESSION_KEY!, "member@x.com", 7200)}`;
    const someone = await signedIn("other@x.com");
    const home = (c: string) => call("/home.json", { headers: { Cookie: c } }).then((r) => r.status);
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({}, { status: 404 }));
    const now = Date.now();
    expect(await users.appRevoked("phone", "member@x.com", now - 5000)).toBe(false);
    await call("/logout?own=1&all=1", { method: "POST", headers: { Cookie: mine, Origin: ENV.OPS_ORIGIN } });
    expect(await home(mine)).toBe(401);
    expect(await home(elsewhere)).toBe(401);
    expect(await home(someone)).toBe(200);
    // The app's passes from before, too; one signed in after it is taken.
    expect(await users.appRevoked("phone", "member@x.com", now - 5000)).toBe(true);
    expect(await users.appRevoked("phone", "member@x.com", Date.now() + 5000)).toBe(false);
    expect(await users.appRevoked("phone", "other@x.com", now - 5000)).toBe(false);
    // Signing in again works: a cookie made after it, good for the usual week.
    const again = `__Host-ops=${await sign(ENV.OPS_SESSION_KEY!, "member@x.com", 7 * 86400, Date.now() + 2000)}`;
    expect(await home(again)).toBe(200);
  });
});
