import type { Health } from "../shared/types";
import { hubRoutes } from "./hub";
import { countDevice, deviceRan, isRanCall } from "./devices";
import { appleAppSiteAssociation, assetLinks } from "../shared/apps";
import { developerRoutes } from "./developer";
import { type Context, Hono } from "hono";
import type { Env } from "./env";
export { DeadlineAlarm } from "./deadlines";
export { DirectoryStore, GroupStore } from "./groupDb";
export { PushSender } from "./push";
export { QueryScratch } from "./queryScratch";
import { errorText, requestLang } from "./errorText";
import { HttpError, readJson } from "./http";
import { MAX_EMAIL_BYTES, receiveEmail, recordEmailOutcome } from "./inbound";
import { exportAll } from "./export";
import { emailProblemAlert } from "./health";
import { eventMeta, homeMeta, sharedMeta, sharePage } from "./share";
import { typedShare } from "../shared/invite";
import { appNames, isStaging } from "./site";
import { appNameFor, isSiteLang } from "../shared/rules";
import { SECURITY_HEADERS } from "../shared/security";
import { checkExportKey } from "./sheets";
import { handleSharedUpdate, handleUpdate, watchBot, webhookSecret } from "./telegram";
import { adminRoutes } from "./routes/admin";
import { groupRoutes } from "./routes/groups";
import { memberRoutes } from "./routes/member";
import { publicRoutes } from "./routes/public";
import { gated } from "./gate";
import { googleRoutes, googleSessionMember, hubOfNoGroup } from "./googleAuth";
import { diagnoseOversizedEmail } from "./paymentDiagnostics";
import { sendReleaseNotices } from "./releaseNotice";
import { saveUpload } from "./calories";
import { PLAIN_PAGE_HEADER, withBoot } from "./boot";
import { opsRoutes } from "./groupBackup";
import { withStore } from "./groupDb";
import { basePath, besideHub, groupRequest, groupsOnly, mailEnv } from "./groupEnv";
import { runJobs, startGroupJobs } from "./jobs";
import { remindOwners } from "./groupEnd";
import { directory, forgetIdleAccounts } from "./directory";
import { siteJobFailed, tellRunners, tellStopped } from "./siteAlerts";
import { gatherCopies } from "./accountAvatar";
import { matchPhotos } from "./pictures";
import { tidyDirectory } from "./tidy";
import { drawVenueMaps, MAP_PATH } from "./venueMap";
import { getSettings } from "./db";
import { timingSafeEqual } from "./lib/crypto";
import { mailMovedTo, movedAnswer, movedTo, relayEmail } from "./moved";
import { noteGroup } from "./newGroup";

// A site with its own icon colour (sites.json "icon") gets its icons from public/site-icons/<colour>/,
// under the usual names, so the home-screen app, tab, share card and link previews all match.
// site-config.mjs routes the files in that folder through the Worker, and only on such a site.
const SITE_ICON_FILES = [
  "/favicon.svg",
  "/icon.svg",
  "/icon-192.png",
  "/icon-512.png",
  "/icon-maskable-512.png",
  "/apple-touch-icon.png",
  "/og-image.jpg",
];

const NOTICE_PICTURE = /^\/api\/m\/session\/notices\/\d+\/pictures\/\d$/;

const app = new Hono<{ Bindings: Env }>();

app.use("*", async (c, next) => {
  await next();
  // Member and admin links carry secret tokens in the path; keep them out of caches. The icons have none,
  // and a 头像 photo's address changes with every upload, so it is kept for good.
  c.header(
    "Cache-Control",
    SITE_ICON_FILES.includes(c.req.path)
      ? "public, max-age=3600"
      : (c.req.path.startsWith("/api/public/avatars/") || c.req.path.startsWith(MAP_PATH)) && c.res.ok
        ? "public, max-age=31536000, immutable"
        : // The stylesheet Rally's pages are drawn with (routes/groups.ts): asked for by every page of it.
          c.req.path === "/api/groups/look.css" && c.res.ok
          ? "public, max-age=300"
          : // A 群通知's picture (notices.ts) never changes: the member's own browser may keep it for the day.
            NOTICE_PICTURE.test(c.req.path) && c.res.ok
            ? "private, max-age=86400"
            : "no-store",
  );
  // Same as public/_headers, now that the Worker also serves the home and event pages.
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) c.header(name, value);
  if (isStaging(c.env)) c.header("X-Robots-Tag", "noindex, nofollow");
});

// A group the 超级管理员 has stopped answers only what a page needs to say so, and signing out. Its
// Owner can still take the group's data along: the export itself lets nobody else (adminEvents.ts).
const STOPPED_TOO = ["/api/public/site", "/api/auth/session", "/api/auth/logout"];
const STOPPED_EXPORT = /^\/api\/admin\/google\/export\/[a-z]+\.csv$/;
for (const path of ["/api/*", "/export/*"])
  app.use(path, async (c, next) => {
    const open = STOPPED_TOO.includes(c.req.path) || (c.req.method === "GET" && STOPPED_EXPORT.test(c.req.path));
    if (c.env.GROUP?.suspended && !open)
      throw new HttpError(403, "group_stopped", "这个群已经停用，有问题请联系网站维护者");
    await next();
  });

// The icons in this site's colour, when it has its own.
for (const file of SITE_ICON_FILES)
  app.get(file, async (c) => {
    const icon = c.env.SITE_ICON;
    const path = icon && /^[a-z0-9-]+$/.test(icon) ? `/site-icons/${icon}${file}` : file;
    const res = await c.env.ASSETS.fetch(new Request(new URL(path, c.req.url)));
    return new Response(res.body, res);
  });

// Proves the Worker can reach the migrated database; says nothing about the group itself. Also says
// which release is running, so each site's version can be checked from outside.
app.get("/api/health", async (c) => {
  await c.env.DB.prepare("SELECT 1 FROM members LIMIT 1").first();
  return c.json<Health>(c.env.APP_VERSION ? { ok: true, version: c.env.APP_VERSION } : { ok: true });
});

// Browsers report what the content policy would have blocked; read them in the Worker logs.
app.post("/api/csp-report", async (c) => {
  // Only the start is logged, so only the start is read: anyone can post here. Bytes, not text():
  // the body is application/csp-report, which text() warns about.
  const reader = c.req.raw.body?.getReader();
  const bytes = new Uint8Array(2000);
  let n = 0;
  try {
    while (reader && n < bytes.length) {
      const { done, value } = await reader.read();
      if (done) break;
      const part = value.subarray(0, bytes.length - n);
      bytes.set(part, n);
      n += part.length;
    }
    await reader?.cancel();
  } catch {
    // The sender went away mid-report: log what arrived.
  }
  const report = new TextDecoder().decode(bytes.subarray(0, n));
  console.warn("csp report:", report);
  return c.body(null, 204);
});

// Telegram delivers bot messages here; only the binding code in "/start <code>" is acted on.
app.post("/api/telegram/webhook", async (c) => {
  if (!timingSafeEqual(c.req.header("X-Telegram-Bot-Api-Secret-Token") ?? "", await webhookSecret(c.env)))
    return c.json({ ok: false }, 403);
  try {
    await (c.env.DIRECTORY ? handleSharedUpdate : handleUpdate)(c.env, await c.req.json());
  } catch (err) {
    console.error("telegram update failed:", err);
  }
  return c.json({ ok: true });
});

// CI calls this after a production release has deployed (scripts/release-notice.mjs). It takes
// nothing: it only sends the notices CI recorded in the database, each once, so anyone may call it.
app.post("/api/release-notice", async (c) => c.json({ sent: await sendReleaseNotices(c.env) }));

// The 卡路里 Shortcut posts the number here with the one-time code from 读取; no cookie, no origin.
app.post("/api/calories/:code", async (c) => {
  const body = await readJson(c.req.raw);
  return c.json({ ok: true, kcal: await saveUpload(c.env, c.req.param("code"), body.kcal, body.v) });
});

// A payment email sent to the address a group had before it moved here (moved.ts), handed on by that
// website. Only one that moved has a relay_key.
app.post("/api/relayed-email", async (c) => {
  const { relay_key: key } = await getSettings(c.env.DB, ["relay_key"]);
  if (!key || !c.env.GROUP || !timingSafeEqual(c.req.header("X-Relay-Key") ?? "", key))
    return c.json({ ok: false }, 403);
  if (Number(c.req.header("Content-Length") ?? Infinity) > MAX_EMAIL_BYTES) return c.json({ ok: false }, 413);
  await takeEmail(c.env, new Uint8Array(await c.req.arrayBuffer()));
  return c.json({ ok: true });
});

// Pulled once a day by the Apps Script in the Owner's Google Sheet; the key is the only credential.
app.get("/export/:key/all.json", async (c) => {
  if (!(await checkExportKey(c.env, c.req.param("key"))))
    return c.json({ error: { code: "invalid_key", message: "同步密钥无效" } }, 403);
  return c.json(await exportAll(c.env));
});

// Which phone apps may open this site's links (src/shared/apps.ts); nothing while there is none.
app.get("/.well-known/assetlinks.json", (c) => {
  const links = assetLinks(isStaging(c.env));
  return links ? c.json(links) : c.text("Not found", 404);
});
app.get("/.well-known/apple-app-site-association", (c) => {
  const association = appleAppSiteAssociation();
  return association ? c.json(association) : c.text("Not found", 404);
});

// Search engines may index the real site, never the test site. The website of all groups says the same
// of each group under it, and keeps them out of 我的群 and 管理.
app.get("/robots.txt", (c) =>
  c.text(
    isStaging(c.env)
      ? "User-agent: *\nDisallow: /\n"
      : c.env.DIRECTORY && besideHub(c.env)
        ? "User-agent: *\nDisallow: /api/\nDisallow: /groups\nDisallow: /j/\nDisallow: /e/\nDisallow: /g/\n"
        : "User-agent: *\nDisallow: /admin\nDisallow: /api/\n",
  ),
);

const SHORTCUT_NAMES: Record<string, string[]> = {
  "zh-CN": ["我的活动", "排行榜"],
  "zh-TW": ["我的活動", "排行榜"],
  en: ["My events", "Leaderboard"],
};

/** Rally as the app on the home screen: its name, and the two places a long press on the icon offers. */
const RALLY_APP: Record<string, [name: string, groups: string, events: string]> = {
  "zh-CN": ["Rally约球", "群组", "活动"],
  "zh-TW": ["Rally約球", "群組", "活動"],
  en: ["Badminton Rally", "My groups", "Events"],
};

// The home-screen app is named after this site, as every site deployed from this code has its own name.
app.get("/manifest.webmanifest", async (c) => {
  const res = await c.env.ASSETS.fetch(new Request(new URL("/manifest.webmanifest", c.req.url)));
  if (!res.ok) return res;
  const manifest = await res.json<Record<string, unknown>>();
  const lang = c.req.query("lang");
  // The website of all groups itself: Rally, the one app for every group (Ke Li 2026-12-24: 「都改成添加
  // Rally约球这个app而不是具体的某一个群」). Its pages and its groups' pages beside it all name this one.
  if (besideHub(c.env) && !c.env.GROUP) {
    const l = isSiteLang(lang) ? lang : "zh-CN";
    const [name, groups, events] = RALLY_APP[l]!;
    Object.assign(manifest, {
      name,
      short_name: name,
      lang: l,
      id: "/",
      scope: "/",
      // Rally's first page: signed in it is 我的群.
      start_url: "/",
      shortcuts: [
        { name: groups, url: "/groups" },
        { name: events, url: "/groups/events" },
      ],
    });
    return c.body(JSON.stringify(manifest), 200, { "Content-Type": "application/manifest+json" });
  }
  const { names, title } = await appNames(c.env);
  manifest.name = title;
  // The label under the icon, which Android won't let anyone rename: each site's own 桌面图标名称, in
  // the language the visitor reads the site in (the page asks with ?lang=).
  manifest.short_name = appNameFor(names, isSiteLang(lang) ? lang : "zh-CN", title);
  if (isSiteLang(lang)) manifest.lang = lang;
  // Long-pressing the icon (Android): the same two places, named in that language.
  const shortcuts = SHORTCUT_NAMES[isSiteLang(lang) ? lang : "zh-CN"];
  if (Array.isArray(manifest.shortcuts) && shortcuts)
    manifest.shortcuts = (manifest.shortcuts as { url: string }[]).map((s, i) => ({
      ...s,
      name: shortcuts[i] ?? s.url,
    }));
  // A group on the website of all groups: an icon added before Rally was the app (2026-12-24) is this
  // group's and goes on opening it. Its pages no longer name this manifest beside Rally (src/web/site.ts).
  const base = basePath(c.env);
  if (base) {
    manifest.id = manifest.scope = manifest.start_url = `${base}/`;
    // The way back to the 总入口 stays in the app: outside its scope a phone opens a browser over it.
    if (besideHub(c.env)) manifest.scope = "/";
    manifest.shortcuts = (manifest.shortcuts as { url: string }[]).map((s) => ({ ...s, url: base + s.url }));
    manifest.icons = (manifest.icons as { src: string }[]).map((i) => ({ ...i, src: base + i.src }));
  }
  return c.body(JSON.stringify(manifest), 200, { "Content-Type": "application/manifest+json" });
});

/**
 * Who is signed in is in another database than the page's title and the event: asked for at once, so
 * the two questions are on their way together. The page's answer (boot.ts) takes what this found.
 */
const askWhoEarly = (c: Context<{ Bindings: Env }>) => {
  if (!c.req.header(PLAIN_PAGE_HEADER)) void googleSessionMember(c).catch(() => {});
};

// Link previews for WeChat and friends: the app shell with this page's title and summary.
app.get("/", async (c) => {
  askWhoEarly(c);
  return withBoot(c, await sharePage(c.env, c.req.raw, await homeMeta(c.env)));
});
app.get("/e/:code", async (c) => {
  // Beside the groups, at the website's root: an event's share link (eventShares.ts), kept out of
  // search engines.
  const token = !c.env.GROUP && c.env.DIRECTORY ? typedShare(c.req.param("code")) : null;
  if (token) {
    const page = await sharePage(c.env, c.req.raw, await sharedMeta(c.env, token));
    const res = new Response(page.body, page);
    res.headers.set("X-Robots-Tag", "noindex, nofollow");
    return withBoot(c, res);
  }
  askWhoEarly(c);
  return withBoot(
    c,
    // A group's event tells nothing to who isn't signed in, as a link preview never is: what goes
    // outside the group is the event's share link (above).
    await sharePage(c.env, c.req.raw, c.env.GROUP ? null : await eventMeta(c.env, c.req.param("code"))),
  );
});

// 总入口 → a group, under a 群号 that is no group's (a group's own is googleAuth.ts's /hub).
app.get("/g/:slug{[a-z0-9-]{1,40}}/api/auth/hub", (c) =>
  c.env.GROUP || !c.env.DIRECTORY ? c.notFound() : hubOfNoGroup(c, c.req.param("slug")),
);

app.route("/api/developer", developerRoutes);
app.route("/api/public", publicRoutes);
app.route("/api/auth", googleRoutes);
app.route("/api/hub", hubRoutes);
app.route("/api/m", memberRoutes);
app.route("/api/admin", adminRoutes);
app.route("/api/ops", opsRoutes);
app.route("/api/groups", groupRoutes);

// Every other page of the app (/me, /admin/…, /board, an address nobody knows): the same app, which
// finds the page itself. Not for a file that is gone (an old /assets/ script after a release), nor the API.
const NOT_A_PAGE = /^(\/g\/[^/]*)?\/(api|export|assets)\/|\.[a-z0-9]+$/i;
app.notFound(async (c) => {
  if ((c.req.method === "GET" || c.req.method === "HEAD") && !NOT_A_PAGE.test(c.req.path)) {
    const page = await c.env.ASSETS.fetch(new Request(new URL("/", c.req.url)));
    return withBoot(c, new Response(page.body, page));
  }
  const message = errorText(requestLang(c.req.header("X-Lang")), "找不到这个地址");
  return c.json({ error: { code: "not_found", message } }, 404);
});

// Every error the API answers with, in the language the page reads in (errorText.ts).
app.onError((err, c) => {
  const lang = requestLang(c.req.header("X-Lang"));
  if (err instanceof HttpError)
    return c.json({ error: { code: err.code, message: errorText(lang, err.message) } }, err.status);
  console.error(err);
  return c.json({ error: { code: "internal", message: errorText(lang, "服务器出错了，请稍后再试") } }, 500);
});

async function takeEmail(env: Env, raw: Uint8Array): Promise<void> {
  const { outcome, organizer } = await receiveEmail(env, raw);
  console.log("email:", outcome);
  await recordEmailOutcome(env, outcome, organizer);
  await emailProblemAlert(env, outcome, new Date(), organizer);
}

export default {
  async fetch(request: Request, siteEnv: Env, ctx: ExecutionContext) {
    const env = withStore(siteEnv);
    // 「我跑起来了」 from the app, wherever on the website it runs: the website's own to count (devices.ts).
    if (isRanCall(request)) return deviceRan(request, env);
    const found = await groupRequest(request, env);
    if (found && "answer" in found) return found.answer;
    // The website's own for this request: at a group's old address where the whole website is shown, with that address.
    const site = found && !("request" in found) ? found.env : env;
    const group = found && "request" in found ? found : null;
    if (!group) {
      const moved = await movedTo(env);
      if (moved) {
        const answer = movedAnswer(request, moved);
        if (answer) return answer;
      }
      if (groupsOnly(site, new URL(request.url).pathname))
        return Response.json({ error: { code: "not_found", message: "Not found" } }, { status: 404 });
      return countDevice(request, await app.fetch(request, site, ctx), env, ctx);
    }
    // Only for those inside the group; to anyone else the address is one of no group (gate.ts). Asked
    // again without its body, which the group's code may have read: an address of no group reads none.
    const res = await gated(
      group,
      async () => app.fetch(group.request, group.env, ctx),
      async () => app.fetch(new Request(request.url, { method: request.method, headers: request.headers }), site, ctx),
    );
    if (request.method !== "GET" && request.method !== "HEAD" && res.ok)
      ctx.waitUntil(noteGroup(env, group.env).catch((err) => console.error("noting a group's members failed:", err)));
    return countDevice(request, res, env, ctx);
  },
  async scheduled(_controller, siteEnv, _ctx) {
    const env = withStore(siteEnv);
    if (await movedTo(env)) return;
    await runJobs(env);
    if (env.DIRECTORY) {
      try {
        await startGroupJobs(env); // the same for the groups under /g/, each in an object of its own
      } catch (err) {
        console.error("starting the groups' jobs failed:", err);
      }
    }
    if (env.DIRECTORY) {
      try {
        await remindOwners(env); // of groups stopped for so long that they will be deleted
      } catch (err) {
        console.error("reminding the Owners of stopped groups failed:", err);
        await siteJobFailed(env, "reminding the Owners of stopped groups", err);
      }
      try {
        await tellRunners(env); // a group's AI cost shot up, or the month's budget is nearly spent
      } catch (err) {
        console.error("telling those who run the website failed:", err);
      }
      try {
        await watchBot(env, directory(env)); // the bot all groups share: is Telegram still reaching the website
      } catch (err) {
        console.error("asking Telegram after the bot failed:", err);
      }
      try {
        await tellStopped(env); // the daily check of all groups no longer runs
      } catch (err) {
        console.error("telling that the check stopped failed:", err);
      }
      try {
        await gatherCopies(env); // 头像 photos groups still keep: the account takes them (accountAvatar.ts)
      } catch (err) {
        console.error("looking at the groups' copies of photos failed:", err);
        await siteJobFailed(env, "looking at the groups' copies of photos", err);
      }
      try {
        await matchPhotos(env); // 头像 photos as files: the same as the directory's rows (pictures.ts)
      } catch (err) {
        console.error("matching the photos' files failed:", err);
      }
      try {
        await tidyDirectory(directory(env)); // refused applications and old records, kept only for a while
      } catch (err) {
        console.error("tidying the directory failed:", err);
        await siteJobFailed(env, "tidying the directory", err);
      }
      try {
        // Signed in once, never in a group, never applied: gone after 90 days.
        await forgetIdleAccounts(directory(env), env.SUPER_ADMIN_EMAIL ?? null);
      } catch (err) {
        console.error("forgetting idle accounts failed:", err);
        await siteJobFailed(env, "forgetting idle accounts", err);
      }
    }
    // Last: they may wait on Claude and on the map's servers, and the jobs above are on the clock.
    try {
      await sendReleaseNotices(env); // in case CI's call after a release didn't get through
    } catch (err) {
      console.error("release notice failed:", err);
    }
    if (env.DIRECTORY) {
      try {
        await drawVenueMaps(directory(env), env.ASSETS); // the streets around a venue new to the website
      } catch (err) {
        console.error("drawing the venues' maps failed:", err);
      }
    }
  },
  async email(message, siteEnv, _ctx) {
    // Never bounce or throw: a bounce would land in the Owner's Gmail for every non-receipt.
    try {
      const env = await mailEnv(withStore(siteEnv), message.to);
      if (!env) return console.warn("email for no group");
      if (message.rawSize > MAX_EMAIL_BYTES) {
        await diagnoseOversizedEmail(env, message.headers.get("From") ?? message.from);
        console.warn("email too large:", message.rawSize);
        return;
      }
      const raw = new Uint8Array(await new Response(message.raw).arrayBuffer());
      const moved = await mailMovedTo(env);
      if (moved) return await relayEmail(env, moved, raw);
      await takeEmail(env, raw);
    } catch (err) {
      console.error("email handler failed:", err);
    }
  },
} satisfies ExportedHandler<Env>;
