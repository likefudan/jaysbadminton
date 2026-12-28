// 总入口 Rally (badminton.llmat.dev) and the 发布管理网站. Rally (/, /events, /me) is for everyone: it
// lists the groups a Google account belongs to and their coming events (hub.ts, home.ts). 站点管理
// (its own address, else /dev/release) is as before: anyone may sign in with Google and apply; Ke Li (the owner,
// OPS_EMAIL) approves them as viewers or release engineers (users.ts). Viewers see the page; only the
// owner and release engineers may release, roll back or restore. The page (page.ts, app.js) reads
// /api/state and asks /api/release to start the Release workflow, which backs up, migrates and deploys
// the chosen sites exactly as when it is run by hand in GitHub.
import { createRemoteJWKSet, jwtVerify } from "jose";
import { forget, MainMoved, release, releaseList, restore, state } from "./github";
import { homePage, TAB_OF } from "./home";
import { HUB_CSS } from "./hubCss";
import {
  AppError,
  appCors,
  appGroups,
  appPass,
  entryNote,
  newSignIn,
  PASS_MS,
  picture,
  readPass,
  verifyNative,
} from "./app";
import { forgetHubKey, groupsOf, type HubKey, keptHubKey } from "./hub";
import { type Env, pickSites, randomToken, sha256, sha256Hex, sign, sites, TAG, unsign } from "./logic";
import { isLang, LANG_COOKIE, type Lang, langOf, tr } from "./i18n";
import { APP_CSS, APP_JS, page } from "./page";
import { DurableObject } from "cloudflare:workers";
import { canRelease, type Role, roleOf, type Status, type User, UserBook } from "./users";

/** 站点管理 (the Release Service) at the 总入口's address, under 开发者设置. */
const RELEASE = "/dev/release";
/** Its API and its form, which the 总入口's address no longer answers once it has moved. */
const RELEASE_ONLY = ["/apply", "/api/state", "/api/releases", "/api/release", "/api/restore", "/api/users"];

/** Which of the two addresses a request came to: the 总入口's, or 站点管理's own. */
interface Here {
  origin: string;
  /** 站点管理's own address. */
  release: boolean;
  /** Where 站点管理 is at this address. */
  page: string;
}
const whereIs = (url: URL, env: Env): Here =>
  env.RELEASE_ORIGIN && url.origin === env.RELEASE_ORIGIN
    ? { origin: env.RELEASE_ORIGIN, release: true, page: "/" }
    : { origin: env.OPS_ORIGIN, release: false, page: RELEASE };
/** What a session is signed over: one from the 总入口's address doesn't open 站点管理's, nor the reverse. */
const FOR_RELEASE = "release ";
const SESSION = "__Host-ops";
// The Google account's own number beside the session (which only holds the email): the groups' sites
// find the member by it, so an address that changed hands never opens someone else's groups.
const ACCOUNT = "__Host-ops-sub";
const OAUTH = "__Host-ops-oauth";
const DAY = 86400;
/** How long a sign-in on the web lasts. */
const SESSION_DAYS = 7;
const googleKeys = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));

const SECURITY = {
  "Content-Security-Policy":
    "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data:; connect-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  "X-Frame-Options": "DENY",
  "X-Content-Type-Options": "nosniff",
  // same-origin, not no-referrer: with no-referrer browsers send "Origin: null" on form posts (/apply,
  // /logout), which the origin check below would refuse. Nothing leaks to other sites either way.
  "Referrer-Policy": "same-origin",
  "Cache-Control": "no-store",
};

function respond(body: BodyInit | null, init: ResponseInit & { type?: string } = {}): Response {
  const headers = new Headers(init.headers);
  for (const [k, v] of Object.entries(SECURITY)) headers.set(k, v);
  if (init.type) headers.set("Content-Type", init.type);
  return new Response(body, { status: init.status ?? 200, headers });
}
const json = (data: unknown, status = 200) =>
  respond(JSON.stringify(data), { status, type: "application/json; charset=utf-8" });
const redirect = (to: string, cookies: string[] = []) => {
  const headers = new Headers({ Location: to });
  for (const c of cookies) headers.append("Set-Cookie", c);
  return respond(null, { status: 302, headers });
};
const cookie = (name: string, value: string, maxAge: number) =>
  `${name}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;

/** One message to the developers' Telegram group; never fails the request. */
async function notifyDev(env: Env, text: string): Promise<void> {
  if (!env.TELEGRAM_DEV_BOT_TOKEN || !env.TELEGRAM_DEV_CHAT_ID) return;
  try {
    const res = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_DEV_BOT_TOKEN}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: env.TELEGRAM_DEV_CHAT_ID,
        text,
        link_preview_options: { is_disabled: true },
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) console.error("ops: Telegram said", res.status);
  } catch (err) {
    console.error("ops: Telegram failed:", err);
  }
}

/** Where a request came from, for the sign-in notice: country and a short browser name. */
function from(req: Request): string {
  const country = (req as { cf?: { country?: string } }).cf?.country;
  const ua = req.headers.get("User-Agent") ?? "";
  const device = /iPhone|iPad/.test(ua)
    ? "iPhone/iPad"
    : /Android/.test(ua)
      ? "Android"
      : /Mac OS X/.test(ua)
        ? "Mac"
        : /Windows/.test(ua)
          ? "Windows"
          : "未知设备";
  return [device, country].filter(Boolean).join("，");
}

function readCookie(req: Request, name: string): string | undefined {
  for (const part of (req.headers.get("Cookie") ?? "").split(/;\s*/)) {
    const i = part.indexOf("=");
    if (part.slice(0, i) === name) return part.slice(i + 1);
  }
  return undefined;
}

const owner = (env: Env) => env.OPS_EMAIL!.trim().toLowerCase();
const book = (env: Env) => env.USERS.get(env.USERS.idFromName("users"));
// Emails go into the signed cookie as they are, so only plain ones (Google's always are).
const EMAIL = /^[a-z0-9._%+-]+@[a-z0-9.-]+$/;

interface Me {
  email: string;
  role: Role | null;
  user: User | null;
}

/** Who is signed in and what they may do now (read afresh every time, so a change is immediate). */
async function who(req: Request, env: Env, here: Here): Promise<Me | null> {
  if (!env.OPS_SESSION_KEY || !env.OPS_EMAIL) return null;
  const raw = readCookie(req, SESSION);
  let email = await unsign(env.OPS_SESSION_KEY, raw);
  if (here.release) email = email?.startsWith(FOR_RELEASE) ? email.slice(FOR_RELEASE.length) : null;
  if (!email || !EMAIL.test(email)) return null;
  // Signed out since (here, or on every device): the cookie is still whole, and no longer taken.
  const { mark, until } = await cookieMark(raw!);
  const seen = await book(env).visitor(email, mark, until - SESSION_DAYS * DAY * 1000);
  if (seen.out) return null;
  const user = email === owner(env) ? null : seen.user;
  return { email, role: roleOf(email, env.OPS_EMAIL, user), user };
}

/** What names one sign-in's cookie in the list of those signed out, and when it runs out by itself. */
async function cookieMark(raw: string): Promise<{ mark: string; until: number }> {
  const [, exp, mac] = raw.split("~") as [string, string, string];
  return { mark: await sha256(mac), until: Number(exp) * 1000 };
}

/** How a signed-in person is named in notices and logs. */
const label = (env: Env, me: Me) => (me.role === "owner" ? env.OWNER_NAME : me.user?.name || me.email);
const ROLE_NAME: Record<Role, string> = { owner: "超级管理员", engineer: "发布工程师", viewer: "只读" };

// The 总入口's signing key: made once in the Durable Object, and kept in this isolate for a minute at a time.
const signingKey = (env: Env): Promise<HubKey> => keptHubKey(() => book(env).hubKey());

/** The groups of 我的群 and 活动 as Rally's pages draw them. */
const homeGroups = (groups: Awaited<ReturnType<typeof groupsOf>>["groups"]) =>
  groups.map((g) => ({
    name: g.name,
    color: g.site.color,
    home: `https://${g.site.domain}`,
    member: g.member,
    events: g.events,
  }));

async function appApi(req: Request, env: Env, path: string): Promise<Response> {
  const cors = appCors(req);
  const answer = (data: unknown, status = 200) => {
    const res = json(data, status);
    for (const [k, v] of Object.entries(cors)) res.headers.set(k, v);
    return res;
  };
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return answer({ error: "not_found" }, 404);
  try {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const key = await signingKey(env);
    if (path === "/api/app/signin") {
      const account = await verifyNative(env, body.provider, body.token);
      return answer({
        pass: await appPass(env, key, newSignIn(account)),
        account: { provider: account.provider, email: account.email },
      });
    }
    // Signing the app out: its pass is refused from now on, here and on every phone it was copied to.
    if (path === "/api/app/signout") {
      const pass = await readPass(env, key, req.headers.get("Authorization"), book(env)).catch(() => null);
      if (pass) await book(env).revokeApp(pass.sid, Date.now() + PASS_MS);
      return answer({ ok: true });
    }
    const account = await readPass(env, key, req.headers.get("Authorization"), book(env));
    // Those who work on the sites also get the test site, as on the home page.
    const staff =
      account.provider === "google" &&
      !!env.OPS_EMAIL &&
      roleOf(account.email, env.OPS_EMAIL, account.email === owner(env) ? null : await book(env).get(account.email)) !==
        null;
    if (path === "/api/app/groups")
      return answer({
        account: { provider: account.provider, email: account.email },
        // Never the test site's groups (Ke Li 2026-12-24): see /home.json below.
        groups: await appGroups(env, key, account, false),
        // Renewed each time, so an app that is opened now and then stays signed in.
        pass: await appPass(env, key, account),
      });
    // Rally's own pages in the app (src/web/pages/RallyHome.tsx): what /home.json answers a browser signed
    // in here, for the app's account, with its pass renewed as above.
    if (path === "/api/app/home") {
      const found = await groupsOf(
        env,
        key,
        account.email,
        false,
        account.provider === "google" ? account.sub : null,
        account.provider === "apple" ? account.sub : null,
      );
      return answer({
        account: { provider: account.provider, email: account.email },
        groups: homeGroups(found.groups),
        ...(found.partial && { partial: true }),
        ...(found.more && { more: found.more }),
        pass: await appPass(env, key, account),
      });
    }
    if (path === "/api/app/enter") {
      const note = await entryNote(env, key, account, body.origin, staff);
      return note ? answer({ note }) : answer({ error: "unknown_group" }, 404);
    }
    return answer({ error: "not_found" }, 404);
  } catch (err) {
    if (err instanceof AppError) return answer({ error: err.code }, err.status);
    console.error("ops: app api failed:", err instanceof Error ? err.message : "error");
    return answer({ error: "failed" }, 500);
  }
}

function ready(env: Env, lang: Lang): string | null {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET)
    return tr(lang, "还没有 Google 登录的设置（GOOGLE_CLIENT_ID）");
  if (!env.OPS_EMAIL) return tr(lang, "还没有设置超级管理员的邮箱（GitHub secret OPS_EMAIL）");
  if (!env.OPS_SESSION_KEY) return tr(lang, "还没有登录密钥（下次部署时自动生成）");
  return null;
}

async function startLogin(env: Env, here: Here, dev: boolean): Promise<Response> {
  const state = randomToken();
  const nonce = randomToken();
  const verifier = randomToken() + randomToken();
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID!,
    redirect_uri: `${here.origin}/auth/callback`,
    response_type: "code",
    // Rally also takes the account's picture, which is its 头像 until someone picks another (Ke Li
    // 2026-12-28); the release site asks for the address alone.
    scope: here.release ? "openid email" : "openid email profile",
    state,
    nonce,
    code_challenge: await sha256(verifier),
    code_challenge_method: "S256",
    prompt: "select_account",
  }).toString();
  // Where to land afterwards: 站点管理 for whoever signed in from there, else the home page.
  const saved = await sign(env.OPS_SESSION_KEY!, `${state}.${nonce}.${verifier}.${dev ? "d" : "h"}`, 600);
  return redirect(url.toString(), [cookie(OAUTH, saved, 600)]);
}

async function finishLogin(req: Request, env: Env, ctx: ExecutionContext, here: Here): Promise<Response> {
  const q = new URL(req.url).searchParams;
  const saved = await unsign(env.OPS_SESSION_KEY!, readCookie(req, OAUTH));
  const clear = cookie(OAUTH, "", 0);
  const [state, nonce, verifier, next] = saved?.split(".") ?? [];
  if (!state || !nonce || !verifier || q.get("state") !== state || !q.get("code"))
    return redirect("/?error=login", [clear]);
  try {
    const res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code: q.get("code")!,
        client_id: env.GOOGLE_CLIENT_ID!,
        client_secret: env.GOOGLE_CLIENT_SECRET!,
        redirect_uri: `${here.origin}/auth/callback`,
        grant_type: "authorization_code",
        code_verifier: verifier,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    const { id_token } = (await res.json()) as { id_token?: string };
    if (!res.ok || !id_token) throw new Error("token exchange failed");
    const { payload } = await jwtVerify(id_token, googleKeys, {
      issuer: ["https://accounts.google.com", "accounts.google.com"],
      audience: env.GOOGLE_CLIENT_ID!,
      algorithms: ["RS256"],
    });
    const email = typeof payload.email === "string" ? payload.email.toLowerCase() : "";
    if (payload.nonce !== nonce) return redirect("/?error=login", [clear]);
    if (payload.email_verified !== true || !EMAIL.test(email)) return redirect("/?error=account", [clear]);
    // Anyone may sign in; only approved accounts see more than the application form. The developers'
    // group hears of approved sign-ins here and of applications when they are sent.
    const user = email === owner(env) ? null : await book(env).get(email);
    const role = roleOf(email, env.OPS_EMAIL, user);
    if (role)
      ctx.waitUntil(
        notifyDev(
          env,
          `🔑 ${label(env, { email, role, user })}（${ROLE_NAME[role]}）登录了发布管理网站（${from(req)}）`,
        ),
      );
    const session = (here.release ? FOR_RELEASE : "") + email;
    // Signed in to Rally: on into the groups' pages as this account, whoever was signed in there before.
    return redirect(next === "d" ? here.page : here.release ? "/" : `/enter?to=${encodeURIComponent(TAB_OF["/"]!)}`, [
      clear,
      cookie(SESSION, await sign(env.OPS_SESSION_KEY!, session, SESSION_DAYS * DAY), SESSION_DAYS * DAY),
      ...(!here.release && typeof payload.sub === "string" && payload.sub
        ? [
            // With the account's Google picture, so the groups' site hears of it on the way in (/enter):
            // 头像 is that picture until someone picks another (Ke Li 2026-12-28).
            cookie(
              ACCOUNT,
              await sign(
                env.OPS_SESSION_KEY!,
                [payload.sub, email, picture(payload.picture)].filter(Boolean).join(" "),
                7 * DAY,
              ),
              7 * DAY,
            ),
          ]
        : []),
    ]);
  } catch (err) {
    console.error("ops login failed:", err);
    return redirect("/?error=login", [clear]);
  }
}

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);
    const path = url.pathname;
    const here = whereIs(url, env);
    if (path === "/app.js") return respond(APP_JS, { type: "text/javascript; charset=utf-8" });
    if (path === "/app.css") return respond(APP_CSS, { type: "text/css; charset=utf-8" });
    if (path === "/hub.css") return respond(HUB_CSS, { type: "text/css; charset=utf-8" });
    if (path === "/health") return json(env.APP_VERSION ? { ok: true, version: env.APP_VERSION } : { ok: true });
    const lang = langOf(req);
    if (here.release) {
      if (path === RELEASE || path === "/dev") return redirect("/");
    } else if (env.RELEASE_ORIGIN && env.RELEASE_MOVED === "1") {
      if (path === RELEASE || path === "/dev" || (path === "/login" && url.searchParams.get("next") === "dev"))
        return redirect(`${env.RELEASE_ORIGIN}/`);
      if (RELEASE_ONLY.includes(path)) return json({ error: tr(lang, "找不到这个地址") }, 404);
    }
    // The 文A menu's links: remember the language for a year and go back to the page.
    const to = path.match(/^\/lang\/([\w-]+)$/)?.[1];
    if (to && req.method === "GET") {
      // Back to the page the menu was on (only this site's own pages).
      const ref = req.headers.get("Referer");
      const back = ref?.startsWith(`${here.origin}/`) ? new URL(ref).pathname : "/";
      return redirect(
        !here.release && [RELEASE, ...Object.keys(TAB_OF)].includes(back) ? back : "/",
        isLang(to)
          ? [`${LANG_COOKIE}=${to}; Path=/; Max-Age=${365 * DAY}; Secure; SameSite=Lax`]
          : to === "system" // 跟随系统: nothing kept, so the browser's language decides again
            ? [`${LANG_COOKIE}=; Path=/; Max-Age=0; Secure; SameSite=Lax`]
            : [],
      );
    }
    // The public half of the key the 总入口 signs its questions to the groups' sites with.
    if (!here.release && path === "/.well-known/jwks.json" && req.method === "GET") {
      try {
        // The one this Worker signs with (it may not have heard of a new one yet), the one kept, and for a
        // few minutes after a replacement the one before.
        const keys = [(await signingKey(env)).publicJwk, ...(await book(env).hubPublicKeys())];
        return json({ keys: keys.filter((k, i) => keys.findIndex((x) => x.kid === k.kid) === i) });
      } catch (err) {
        console.error("ops: no signing key:", err);
        return json({ keys: [] }, 503);
      }
    }

    // The phone app's account (app.ts): asked by the app's own page, which says who it is with the
    // pass it was given at sign-in, never with this site's cookies.
    if (!here.release && path.startsWith("/api/app/")) return appApi(req, env, path);

    // Changes come only from this site's own page.
    if (req.method !== "GET" && req.method !== "HEAD" && req.headers.get("Origin") !== here.origin)
      return json({ error: tr(lang, "来源不对") }, 403);

    const problem = ready(env, lang);
    if (path === "/login")
      return problem ? redirect("/") : startLogin(env, here, url.searchParams.get("next") === "dev");
    if (path === "/auth/callback") return problem ? redirect("/") : finishLogin(req, env, ctx, here);
    if (path === "/logout" && req.method === "POST") {
      // The sign-in itself ends: the cookie is not taken any more, wherever it is; with ?all,
      // every sign-in of this address so far: 退出所有设备.
      const raw = readCookie(req, SESSION);
      const session = env.OPS_SESSION_KEY ? await unsign(env.OPS_SESSION_KEY, raw) : null;
      if (session) {
        const { mark, until } = await cookieMark(raw!);
        const email = session.startsWith(FOR_RELEASE) ? session.slice(FOR_RELEASE.length) : session;
        await book(env).signOutWeb(mark, until, url.searchParams.has("all") ? email : null);
      }
      // The groups' pages at this address end their own sign-in after this one (?own, src/web): then
      // the cookie they go by stays for them to end. Otherwise it goes with ours: one sign-in, one sign-out.
      const own = url.searchParams.has("own");
      const gone = [SESSION, ACCOUNT, ...(here.release || own ? [] : ["jb_member"])].map((name) => cookie(name, "", 0));
      if (!own) return redirect("/", gone);
      const headers = new Headers();
      for (const c of gone) headers.append("Set-Cookie", c);
      return respond(JSON.stringify({ ok: true }), { headers, type: "application/json; charset=utf-8" });
    }

    // Rally's tabs are the groups' pages at this address, which go by their own sign-in (jb_member, 30
    // days). A browser that has one goes straight there: no question here, no note, no new sign-in on
    // every opening of the app. If it has run out, that page comes back through /enter once.
    const tab = Object.hasOwn(TAB_OF, path) ? TAB_OF[path] : undefined;
    if (tab && !here.release && !problem && req.method === "GET" && !url.searchParams.has("error"))
      if (readCookie(req, "jb_member")) return redirect(tab);

    const me = problem ? null : await who(req, env, here);
    const html = (body: string) => respond(body, { type: "text/html; charset=utf-8" });
    // From the home page into a group at this same address, signed in there as the same account.
    if (path === "/enter" && !here.release) {
      const to =
        /^(\/g\/[a-z0-9-]{1,40})?(\/(?:me|groups(?:\/(?:apply|create|manage|join|looks|push|events|me))?|admin\/google|e\/[\w-]+))$/.exec(
          url.searchParams.get("to") ?? "",
        );
      if (!to) return redirect("/");
      const [, group = "", next] = to;
      const [sub, email, pic] = ((await unsign(env.OPS_SESSION_KEY ?? "", readCookie(req, ACCOUNT))) ?? "").split(" ");
      if (!me || !sub || email !== me.email) return redirect(group + next);
      try {
        const number = randomToken();
        const account = { provider: "google" as const, sub, email, ...(picture(pic) && { picture: picture(pic) }) };
        // A note for the website all these groups are on, 我的群 (/groups) included.
        const site = here.origin + (group || "/g/any");
        const note = await entryNote(env, await signingKey(env), account, site, false, await sha256Hex(number));
        if (note)
          return redirect(`${group}/api/auth/hub?${new URLSearchParams({ note, next: next! })}`, [
            cookie("__Host-enter", number, 120),
          ]);
      } catch (err) {
        console.error("ops: entering a group failed:", err);
      }
      return redirect(group + next);
    }
    // Rally's tabs are pages of the groups' web app (src/web/pages/RallyHome.tsx), which a tap switches
    // without loading a page (Ke Li 2026-12-24); it asks here for the groups, as the sites of their own
    // (SBBC until it moves) are known only here.
    if (path === "/home.json" && !here.release) {
      if (!me) return json({ error: "login_required" }, 401);
      const [sub, mail] = ((await unsign(env.OPS_SESSION_KEY!, readCookie(req, ACCOUNT))) ?? "").split(" ");
      const found = await groupsOf(
        env,
        await signingKey(env),
        me.email,
        // Never the test site's groups, not for those who work on the sites either (Ke Li 2026-12-24:
        // they stood in 我的群 and 活动 beside the real ones, a rehearsed copy of a group under the
        // group's own name). The test site is reached at its own address.
        false,
        sub && mail === me.email ? sub : null,
      );
      return json({
        groups: homeGroups(found.groups),
        // A site that didn't answer: the page says the list may not be whole.
        ...(found.partial && { partial: true }),
        ...(found.more && { more: found.more }),
      });
    }
    if (tab && me && !problem && !here.release) return redirect(`/enter?to=${encodeURIComponent(tab)}`);
    // Before signing in: what Rally is, and one way in.
    if (tab && !here.release)
      return html(
        homePage({
          lang,
          email: me?.email ?? null,
          problem,
          error: url.searchParams.get("error"),
          legal: url.host,
          test: !!env.TEST_GROUPS_DOMAIN,
        }),
      );
    // 开发者设置 is gone from Rally (Ke Li 2026-12-24): the Release Service is a site of its own.
    if (path === "/dev") return redirect(env.RELEASE_ORIGIN ? `${env.RELEASE_ORIGIN}/` : RELEASE);
    if (path === here.page)
      return html(
        page({
          email: me?.email ?? null,
          role: me?.role ?? null,
          user: me?.user ?? null,
          owner: env.OWNER_NAME,
          problem,
          error: url.searchParams.get("error"),
          lang,
          hub: here.release ? env.OPS_ORIGIN : undefined,
        }),
      );
    if (!me) return path === "/apply" ? redirect(here.page) : json({ error: tr(lang, "请先登录") }, 401);
    const email = me.email;

    // The application form (server-drawn, no script): a new account, or a waiting one changing its note.
    if (path === "/apply" && req.method === "POST") {
      if (me.role) return redirect(here.page);
      const form = await req.formData().catch(() => null);
      const name = form?.get("name");
      if (typeof name !== "string" || !name.trim()) return redirect(`${here.page}?error=name`);
      const done = await book(env).apply(email, name, typeof form?.get("note") === "string" ? form.get("note") : "");
      if (!done.ok) return redirect(`${here.page}?error=${done.reason}`);
      if (done.isNew) {
        console.log(`ops: ${email} applied`);
        const u = done.user;
        ctx.waitUntil(
          notifyDev(
            env,
            `📝 ${u.name}（${u.email}）申请使用发布管理网站${u.note ? `：${u.note}` : ""}\n请到 ${here.origin}${here.page} 审核`,
          ),
        );
      }
      return redirect(here.page);
    }
    if (!me.role) return json({ error: tr(lang, "还没有批准") }, 403);

    // The owner's list of accounts and her decisions on them.
    if (path === "/api/users") {
      if (me.role !== "owner")
        return json({ error: tr(lang, "只有 {name} 可以管理用户", { name: env.OWNER_NAME }) }, 403);
      if (req.method === "GET") return json({ users: await book(env).list() });
      if (req.method === "POST") {
        const body = (await req.json().catch(() => null)) as { email?: unknown; action?: unknown } | null;
        const target = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
        const action = body?.action;
        if (!EMAIL.test(target) || target === owner(env)) return json({ error: tr(lang, "找不到这个用户") }, 400);
        if (action === "remove") await book(env).remove(target);
        else if (action === "viewer" || action === "engineer" || action === "rejected") {
          if (!(await book(env).decide(target, action))) return json({ error: tr(lang, "找不到这个用户") }, 404);
        } else return json({ error: tr(lang, "操作不对") }, 400);
        console.log(`ops: ${email} set ${target} to ${action}`);
        return json({ users: await book(env).list() });
      }
    }
    // A new signing key for Rally, for when the one there is may have leaked (docs/release-site.zh.md).
    if (path === "/api/hub-key" && req.method === "POST") {
      if (me.role !== "owner")
        return json({ error: tr(lang, "只有 {name} 可以更换签名钥匙", { name: env.OWNER_NAME }) }, 403);
      const body = (await req.json().catch(() => null)) as { confirm?: unknown } | null;
      if (body?.confirm !== "rotate") return json({ error: tr(lang, "操作不对") }, 400);
      const { kid, was } = await book(env).rotateHubKey();
      forgetHubKey();
      console.log(`ops: ${email} replaced the signing key ${was.slice(0, 8)} with ${kid.slice(0, 8)}`);
      return json({ ok: true, kid: kid.slice(0, 8) });
    }
    if (!env.OPS_GITHUB_TOKEN)
      return json({ error: tr(lang, "还没有设置 GitHub 令牌（GitHub secret OPS_GITHUB_TOKEN）") }, 503);

    if (path === "/api/state" && req.method === "GET") {
      try {
        const waiting = me.role === "owner" ? (await book(env).list()).filter((u) => u.status === "pending").length : 0;
        return json({ ...(await state(env)), me: { email, role: me.role, name: label(env, me) }, waiting });
      } catch (err) {
        console.error("ops state failed:", err);
        return json({ error: tr(lang, "读取失败：{msg}", { msg: (err as Error).message }) }, 502);
      }
    }
    if (path === "/api/releases" && req.method === "GET") {
      const n = Number(url.searchParams.get("page") ?? "1");
      if (!Number.isInteger(n) || n < 1 || n > 50) return json({ error: tr(lang, "页码不对") }, 400);
      try {
        return json(await releaseList(env, n));
      } catch (err) {
        console.error("ops releases failed:", err);
        return json({ error: tr(lang, "读取失败：{msg}", { msg: (err as Error).message }) }, 502);
      }
    }
    // Only the owner and release engineers change what the sites run.
    if ((path === "/api/restore" || path === "/api/release") && !canRelease(me.role))
      return json({ error: tr(lang, "只有发布工程师可以发布、回滚和恢复") }, 403);
    if (path === "/api/restore" && req.method === "POST") {
      const body = (await req.json().catch(() => null)) as { site?: unknown; tag?: unknown; confirm?: unknown } | null;
      const site = sites(env).find((x) => x.id === body?.site);
      const tag = body?.tag;
      if (!site) return json({ error: tr(lang, "请选择站点") }, 400);
      // Restore turns back a D1 database, and this site's groups are not in one.
      if (site.groups) return json({ error: tr(lang, "这个站点的数据按群分开备份，不能在这里恢复") }, 400);
      if (typeof tag !== "string" || !TAG.test(tag)) return json({ error: tr(lang, "版本不对") }, 400);
      if (body?.confirm !== site.id) return json({ error: tr(lang, "请输入 {id} 确认", { id: site.id }) }, 400);
      try {
        await restore(env, site.id, tag);
        forget();
        console.log(`ops: ${email} restored ${site.id} for ${tag}`);
        ctx.waitUntil(
          notifyDev(
            env,
            `⏪ ${label(env, me)} 从发布管理网站开始恢复备份：${site.name} 的数据库回到迁移之前，再换到 ${tag}\n${here.origin}${here.page}`,
          ),
        );
        return json({ ok: true });
      } catch (err) {
        console.error("ops restore failed:", err);
        return json({ error: tr(lang, "没能开始恢复：{msg}", { msg: (err as Error).message }) }, 502);
      }
    }
    if (path === "/api/release" && req.method === "POST") {
      const body = (await req.json().catch(() => null)) as { sites?: unknown; tag?: unknown; main?: unknown } | null;
      const chosen = pickSites(body?.sites, sites(env));
      const tag = body?.tag ?? null;
      const main = body?.main;
      if (!chosen) return json({ error: tr(lang, "请选择站点") }, 400);
      if (tag !== null && (typeof tag !== "string" || !TAG.test(tag)))
        return json({ error: tr(lang, "版本不对") }, 400);
      // A new version names the commit the page listed the changes of.
      if (tag === null && (typeof main !== "string" || !/^[0-9a-f]{40}$/.test(main)))
        return json({ error: tr(lang, "请刷新页面再试") }, 400);
      try {
        await release(env, chosen, tag === null ? { expect: main as string } : { tag });
        forget();
        console.log(`ops: ${email} released ${tag ?? "a new version"} to ${chosen.join(",")}`);
        const names =
          chosen.length === sites(env).length
            ? "全部站点"
            : chosen.map((id) => sites(env).find((x) => x.id === id)?.name ?? id).join("、");
        ctx.waitUntil(
          notifyDev(
            env,
            `🚀 ${label(env, me)} 从发布管理网站开始发布：${tag ? `把 ${tag} ` : "从 main 打新版本并"}发到 ${names}\n${here.origin}${here.page}`,
          ),
        );
        return json({ ok: true });
      } catch (err) {
        if (err instanceof MainMoved) {
          forget();
          return json({ error: tr(lang, "main 上有了新的改动，页面已经刷新，请看过再发布"), moved: true }, 409);
        }
        console.error("ops release failed:", err);
        return json({ error: tr(lang, "没能开始发布：{msg}", { msg: (err as Error).message }) }, 502);
      }
    }
    return json({ error: tr(lang, "找不到这个地址") }, 404);
  },
} satisfies ExportedHandler<Env>;

/** The one Durable Object holding the list (its built-in storage, nothing to set up). */
export class OpsUsers extends DurableObject {
  private book = new UserBook(this.ctx.storage);
  get(email: string) {
    return this.book.get(email);
  }
  list() {
    return this.book.list();
  }
  apply(email: string, name: unknown, note: unknown) {
    return this.book.apply(email, name, note);
  }
  decide(email: string, status: Exclude<Status, "pending">) {
    return this.book.decide(email, status);
  }
  remove(email: string) {
    return this.book.remove(email);
  }
  hubKey() {
    return this.book.hubKey();
  }
  rotateHubKey() {
    return this.book.rotateHubKey();
  }
  hubPublicKeys() {
    return this.book.hubPublicKeys();
  }
  revokeApp(sid: string, until: number) {
    return this.book.revokeApp(sid, until);
  }
  appRevoked(sid: string, email?: string, at?: number) {
    return this.book.appRevoked(sid, email, at);
  }
  signOutWeb(mark: string, until: number, everywhere: string | null) {
    return this.book.signOutWeb(mark, until, everywhere);
  }
  visitor(email: string, mark: string, since: number) {
    return this.book.visitor(email, mark, since);
  }
}
