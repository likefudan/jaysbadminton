import { venueMaps } from "./venueMap";
import { shareLinksOf } from "./shareLinks";
import { inviteOf } from "./invites";
import { isZone } from "../shared/time";
import { accountAvatarOf } from "./accountAvatar";
import { directory, type Group, groupByOldHost, groupBySlug, groupZoneNow, setGroupZone } from "./directory";
import type { Env } from "./env";
import { groupDb, withStore } from "./groupDb";
import { knownGroup } from "./knownGroups";
import { loginsOf } from "./logins";
import { hmac } from "./lib/crypto";
import { movedTo } from "./moved";
import { groupPrefix, noticeFilesAt } from "./notices";
import { oldAddress } from "./oldAddress";
import { renamesOf } from "./renames";
import { siteSettingsOf } from "./siteSettings";

/*
 * One website, every group (Ke Li 2026-12-23): a group's pages and API are the usual ones under
 * /g/<slug>/. The Worker takes that prefix off and runs the same code with the group's own environment:
 * its database, its address, and keys nobody else's data opens with. What is shared by all groups is who
 * is signed in on a browser (SESSIONS) and the key browsers subscribe to pushes with.
 *
 * A group that had a website of its own before (scripts/move-group.mjs) is open at that address too, for the
 * icons people have on their home screens (Ke Li 2026-12-24): the same group, at the root as it was there.
 * Links it sends out always name its address here.
 */

/** The path a group has on the website of all groups: "/g/sv-weekend", or "" on a website of its own. */
export const groupPath = (env: Env) => (env.GROUP ? `/g/${env.GROUP.slug}` : "");

/** The path below which the pages of this request are: as groupPath, but "" at the address it had before. */
export const basePath = (env: Env) => (env.GROUP?.oldHost ? "" : groupPath(env));

/** The origin this request came to: SITE_ORIGIN's, or the address the group had before. */
export const servedAt = (env: Env) => {
  const old = env.GROUP?.oldHost ?? env.AT;
  return old ? `https://${old}` : new URL(env.SITE_ORIGIN).origin;
};

/** `env` is the website's own (withStore), not a group's. */
export async function groupEnv(
  env: Env,
  group: Pick<Group, "id" | "slug" | "name"> &
    Partial<Pick<Group, "suspended_at" | "suspended_reason" | "icon" | "number" | "time_zone" | "old_host">>,
): Promise<Env> {
  const key = await hmac(`group:${group.id}`, env.TOKEN_KEY);
  return {
    ...env,
    DB: groupDb(env.GROUPS!, group.id),
    SESSIONS: env.DB,
    SITE_SETTINGS: siteSettingsOf(directory(env), group.id),
    RENAMES: renamesOf(env, group),
    ACCOUNT_AVATAR: accountAvatarOf(env, group.id),
    LOGINS: loginsOf(env),
    NOTICE_FILES: env.PICTURES && noticeFilesAt(env.PICTURES, groupPrefix(group.id)),
    SHARE_LINKS: shareLinksOf(directory(env), group.id),
    VENUE_MAP: async (address) => (await venueMaps(directory(env), [address])).get(address),
    // Not imported above: push.ts imports this file.
    ADDRESS_KEYS: async (host) => (await import("./push")).keysAt(env, host),
    INVITES: { today: (days) => inviteOf(directory(env), { id: group.id, time_zone: group.time_zone ?? null }, days) },
    ZONE: {
      now: () => groupZoneNow(directory(env), group.id),
      set: (timeZone) => setGroupZone(directory(env), group, timeZone),
    },
    GROUP: {
      id: group.id,
      slug: group.slug,
      ...(group.number != null && { number: group.number }),
      ...(group.time_zone && isZone(group.time_zone) && { timeZone: group.time_zone }),
      ...(group.suspended_at && { suspended: { at: group.suspended_at, reason: group.suspended_reason ?? null } }),
    },
    SITE_ORIGIN: `${new URL(env.SITE_ORIGIN).origin}/g/${group.slug}`,
    SITE_NAME: group.name,
    SITE_ICON: group.icon ?? undefined,
    TOKEN_KEY: key,
    // Known to nobody: the Owner gets in with their account, and sets a password of their own.
    ADMIN_PASSWORD: await hmac("first-password", key),
    // The website's own, not a group's.
    TELEGRAM_BOT_TOKEN: undefined,
    SHARED_BOT_TOKEN: env.TELEGRAM_BOT_TOKEN,
    GROUPS: undefined,
    DIRECTORY: undefined,
    BACKUPS: undefined,
    PICTURES: undefined,
  };
}

/**
 * Which group a request is for, the request as that group's code sees it, and its environment. With no
 * `request`, `env` is the website's own for a request that is no group's: at a group's old address where
 * the whole website is shown (oldAddress.ts), not the one that came in. `answer`: it leads elsewhere.
 */
export async function groupRequest(
  request: Request,
  env: Env,
): Promise<{ request: Request; env: Env } | { env: Env } | { answer: Response } | null> {
  if (!env.DIRECTORY || !env.GROUPS) return null;
  const url = new URL(request.url);
  let site = env;
  if (url.hostname !== new URL(env.SITE_ORIGIN).hostname) {
    const host = url.hostname;
    const group = await knownGroup(`//${host}`, () => groupByOldHost(directory(env), host));
    if (group) {
      const here = await oldAddress(request, env, group, host);
      if ("answer" in here) return here;
      if ("group" in here) {
        const own = await groupEnv(env, group);
        return { request, env: { ...own, GROUP: { ...own.GROUP!, oldHost: host } } };
      }
      site = here.site;
    }
  }
  const at = /^\/g\/([a-z0-9-]{1,40})(\/.*)?$/.exec(url.pathname);
  const group = at && (await knownGroup(at[1]!, () => groupBySlug(directory(env), at[1]!)));
  if (!at || !group) return site === env ? null : { env: site };
  url.pathname = at[2] ?? "/";
  return { request: new Request(url, request), env: await groupEnv(site, group) };
}

/**
 * Whether Rally is at this address: the 总入口's own pages (ops/) as on badminton.llmat.dev, or the whole
 * website at the address a group had before (oldAddress.ts), where the 总入口 itself is not.
 */
export const besideHub = (env: Env) =>
  !!env.AT || (!!env.HUB_ORIGIN && new URL(env.HUB_ORIGIN).origin === servedAt(env));

/*
 * At the root of the website of all groups there is no group: what a group answers has nothing to answer
 * with there. Only the website's own API is open: who is signed in, 我的群 and 管理, the 总入口's, and what
 * the release and Telegram call.
 */
const SITE_API =
  /^\/api\/(public\/site|auth\/(session|google(\/callback)?|native\/(google|apple)|app|hub|logout)|hub\/.*|groups(\/.*)?|ops\/.*|telegram\/webhook|health|csp-report|release-notice)$/;
/** Whether `path`, asked of the website and not of a group, is a group's to answer and so nobody's. */
export const groupsOnly = (env: Env, path: string) =>
  !!env.DIRECTORY && !!env.GROUPS && besideHub(env) && /^\/(api|export)\//.test(path) && !SITE_API.test(path);

/** The name of a Durable Object that works for this group (deadlines.ts, push.ts). */
export const objectName = (env: Env, name: string) => (env.GROUP ? `${env.GROUP.id}:${name}` : name);

/**
 * The environment such an object works in, from what it stored: the website's own when it stored
 * no group. An object wakes by its alarm, with no request to tell it. Undefined once the group is gone or stopped.
 */
export async function objectEnv(env: Env, groupId: string | undefined): Promise<Env | undefined> {
  if (!groupId) {
    const site = withStore(env);
    return (await movedTo(site)) ? undefined : site; // nor when the website has moved (moved.ts)
  }
  const group = await directory(env).prepare("SELECT * FROM groups WHERE id = ?").bind(groupId).first<Group>();
  return group && !group.suspended_at ? groupEnv(withStore(env), group) : undefined;
}

/**
 * Whose email this is, by the address it was forwarded to: a group's is venmo+<slug>@ the website's
 * host, anything else is the website's own. Null for an address of no group, or of a stopped one.
 */
export async function mailEnv(env: Env, to: string): Promise<Env | null> {
  const slug = /^[^@+]+\+([^@]*)@/.exec(to)?.[1]?.toLowerCase();
  if (slug === undefined || !env.DIRECTORY || !env.GROUPS) return env;
  const group = await groupBySlug(directory(env), slug);
  return group && !group.suspended_at ? groupEnv(env, group) : null;
}
