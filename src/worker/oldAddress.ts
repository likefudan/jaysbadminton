import { typedShare } from "../shared/invite";
import { getSettings, now, setSetting } from "./db";
import type { Group } from "./directory";
import type { Env } from "./env";
import { badRequest } from "./http";
import { sha256 } from "./lib/crypto";

/*
 * Rally at the address a group had as a website of its own (Ke Li 2026-12-28: 「让sbbc和jays的老网址的用户
 * 也进入新的rally界面？网址不变，web app也要能继续用，无缝迁移」). An icon on a home screen is tied to its
 * address for good: leaving it opens a browser over the app. So the whole website is shown at that address
 * too, the same pages at the same paths as at its own: Rally at /groups, every group under /g/<群号>/.
 * Whoever is signed in there stays so (one database knows the sign-ins of both addresses), and what the
 * address had at its root (/me, /e/26-1105, …) leads on to the group's page under /g/.
 *
 * Each such address has a switch of its own (管理 › 群 › the group), kept in the website's settings, so one
 * can go first and any can go back at once: "on" for everyone, "me" for the 超级管理员's own sign-in only
 * (to try it on a real phone before the others see it), "off" for the group alone, as it was. Jay's is on
 * unless switched (Ke Li 2026-12-28: 「先做jays，sbbc稍等」, 「直接让jays使用rally」), and so is SBBC since she
 * saw Jay's work (2026-12-29: 「把sbbc的也改过来吧」); any other is off.
 */
export type OldAddressMode = "on" | "me" | "off";
const KEY = "old_address_rally";
const isMode = (v: unknown): v is OldAddressMode => v === "on" || v === "me" || v === "off";
const UNLESS_SWITCHED: Record<string, OldAddressMode> = {
  "jaysbadminton.llmat.dev": "on",
  "sbbc.llmat.dev": "on",
};

// Asked on every request to such an address: remembered for a moment. The isolate that changes it
// forgets at once, the others within this time.
const KEPT_MS = 20_000;
let kept: { modes: Record<string, OldAddressMode>; until: number } | null = null;

async function modes(site: Env): Promise<Record<string, OldAddressMode>> {
  if (kept && kept.until > Date.now()) return kept.modes;
  let found: Record<string, OldAddressMode> = {};
  try {
    const typed = JSON.parse((await getSettings(site.DB, [KEY]))[KEY] ?? "{}") as Record<string, unknown>;
    found = Object.fromEntries(Object.entries(typed).filter((e): e is [string, OldAddressMode] => isMode(e[1])));
  } catch {
    // unreadable: as if never set
  }
  found = { ...UNLESS_SWITCHED, ...found };
  kept = { modes: found, until: Date.now() + KEPT_MS };
  return found;
}

/** What the switch of `host` says, for 管理. */
export const oldAddressMode = async (site: Env, host: string): Promise<OldAddressMode> =>
  (await modes(site))[host] ?? "off";

export async function setOldAddressMode(site: Env, host: string, mode: unknown): Promise<void> {
  if (!isMode(mode)) throw badRequest("请选择一种");
  kept = null;
  await setSetting(site.DB, KEY, JSON.stringify({ ...(await modes(site)), [host]: mode })).run();
  kept = null;
}

/** Whether this request sees the whole website at `host`: the switch is on, or "me" and it is the 超级管理员's. */
async function whole(request: Request, site: Env, host: string): Promise<boolean> {
  const mode = (await modes(site))[host];
  if (mode !== "me") return mode === "on";
  const boss = site.SUPER_ADMIN_EMAIL?.trim().toLowerCase();
  // The sign-in's cookie, googleAuth.ts MEMBER_COOKIE (not imported: that file imports groupEnv.ts, which imports this).
  const raw = /(?:^|;\s*)jb_member=([^;]+)/.exec(request.headers.get("Cookie") ?? "")?.[1];
  if (!boss || !raw) return false;
  const email = await site.DB.prepare("SELECT email FROM member_sessions WHERE id_hash = ? AND expires_at > ?")
    .bind(await sha256(raw), now())
    .first<string>("email");
  return email?.toLowerCase() === boss;
}

/** The website's own pages, as scripts/group-routes.mjs has them for its own address. */
const SITE_PAGE = /^\/(groups(\/.*)?|j(\/.*)?|privacy|terms|owner-terms)$/;
/**
 * And of the API, what the website answers itself there. The rest of /api/ and /export/ stays the group's
 * at the root, as it was: the 卡路里 Shortcut on people's phones, the Owner's Google Sheet and the group's
 * own Telegram bot all call the address they were given.
 */
const SITE_API = /^\/api\/(public\/site|auth\/.*|hub\/.*|groups(\/.*)?|csp-report)$/;
/** A file: the same for every address. */
const FILE = /^\/(assets|splash|site-icons|\.well-known)\/|\.[a-z0-9]+$/i;
const GROUP_PATH = /^\/g\/([a-z0-9-]{1,40})(\/.*)?$/;
/** Where the 总入口's /enter may lead back to: this website's own pages only. */
const BACK = /^\/(g\/[a-z0-9-]+|groups|e|j)(\/[\w./-]*)?(\?[\w=&%.-]*)?$/;

const LINKED = /^\/(m|admin)(\/|$)/;
const ASKED_FIRST = /^\/api\/(public\/site|auth\/session)$/;
const refererPath = (request: Request) => {
  try {
    return new URL(request.headers.get("Referer") ?? "").pathname;
  } catch {
    return "";
  }
};

/** A page the group has at the root: none of the website's own, which are all the whole website shows there. */
const atRoot = (path: string) =>
  !!path && !GROUP_PATH.test(path) && !SITE_PAGE.test(path) && !(path.startsWith("/e/") && typedShare(path.slice(3)));

const to = (url: URL, path: string) => Response.redirect(new URL(path, url.origin).href, 302);

/**
 * A request to the address `group` had before. `site`: the whole website is shown there, and this is its
 * environment for the request, which then goes the way of any request to the website. `group`: the
 * group's to answer at the root, as before. `answer`: it leads elsewhere.
 */
export async function oldAddress(
  request: Request,
  env: Env,
  group: Pick<Group, "slug">,
  host: string,
): Promise<{ site: Env } | { group: true } | { answer: Response }> {
  const url = new URL(request.url);
  const path = url.pathname;
  const page = (request.method === "GET" || request.method === "HEAD") && !/^\/(api|export)\//.test(path);
  const own = `/g/${group.slug}`;
  if (!(await whole(request, env, host))) {
    // As it was: the group alone, at the root. A link from when the whole website was here still opens:
    // the group's own page, or its first page for what was another group's or Rally's.
    if (!page || FILE.test(path)) return { group: true };
    if (path === own || path.startsWith(`${own}/`))
      return { answer: to(url, (path.slice(own.length) || "/") + url.search) };
    if (GROUP_PATH.test(path) || /^\/groups(\/|$)/.test(path)) return { answer: to(url, "/") };
    return { group: true };
  }
  const site: Env = { ...env, AT: host };
  // A member's own link and the 管理页's (/m/…, /admin/…) open without a sign-in, which a group under /g/
  // never does: they stay the group's at the root, with what those pages ask first.
  if (page && LINKED.test(path)) return { group: true };
  // So does a page of the group that was open at the root when the switch went on, until it is opened again.
  if (ASKED_FIRST.test(path) && atRoot(refererPath(request))) return { group: true };
  // 绑定 Google 账号 on a member's own link: the member is the group's.
  if (path === "/api/auth/link") return { group: true };
  if (GROUP_PATH.test(path)) return { site };
  // The rest of the API at the root is the group's, as it was.
  if (/^\/(api|export)\//.test(path)) return SITE_API.test(path) ? { site } : { group: true };
  if (FILE.test(path)) return { site };
  // Nothing else is written to at the root (the 总入口's /logout is not here).
  if (!page) return { answer: Response.json({ error: { code: "not_found", message: "Not found" } }, { status: 404 }) };
  if (SITE_PAGE.test(path)) return { site };
  // An event's share link is the website's; an event's own address (/e/26-1105) was the group's.
  if (path.startsWith("/e/") && typedShare(path.slice(3))) return { site };
  // The icon on a home screen opens "/": Rally. /login and /enter are the 总入口's at the website's own
  // address, which is not here: the pages sign in themselves.
  if (path === "/" || path === "/login") return { answer: to(url, "/groups") };
  if (path === "/enter") {
    const back = url.searchParams.get("to") ?? "";
    return { answer: to(url, BACK.test(back) ? back : "/groups") };
  }
  // What the group had at its root (/me, /board, /e/26-1105, /admin/…): the same page, where it is now.
  return { answer: to(url, own + path + url.search) };
}
