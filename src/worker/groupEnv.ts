import { directory, type Group, groupBySlug } from "./directory";
import type { Env } from "./env";
import { groupDb, withStore } from "./groupDb";
import { hmac } from "./lib/crypto";
import { movedTo } from "./moved";

/*
 * One website, every group (Ke Li 2026-12-23): a group's pages and API are the usual ones under
 * /g/<slug>/. The Worker takes that prefix off and runs the same code with the group's own environment:
 * its database, its address, and keys nobody else's data opens with. What is shared by all groups is who
 * is signed in on a browser (SESSIONS) and the key browsers subscribe to pushes with.
 */

/** How long an isolate goes by what it knows about a group's address. */
const KNOWN_MS = 60_000;
const known = new Map<string, { group: Group; until: number }>();

/** The path below which a group's pages are: "/g/sv-weekend", or "" on a website of its own. */
export const basePath = (env: Env) => (env.GROUP ? `/g/${env.GROUP.slug}` : "");

/** `env` is the website's own (withStore), not a group's. */
export async function groupEnv(
  env: Env,
  group: Pick<Group, "id" | "slug" | "name"> & { suspended_at?: string | null; icon?: string | null },
): Promise<Env> {
  const key = await hmac(`group:${group.id}`, env.TOKEN_KEY);
  return {
    ...env,
    DB: groupDb(env.GROUPS!, group.id),
    SESSIONS: env.DB,
    GROUP: { id: group.id, slug: group.slug, ...(group.suspended_at && { suspended: true }) },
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
  };
}

/** Which group a request is for, the request as that group's code sees it, and its environment. */
export async function groupRequest(request: Request, env: Env): Promise<{ request: Request; env: Env } | null> {
  if (!env.DIRECTORY || !env.GROUPS) return null;
  const url = new URL(request.url);
  const at = /^\/g\/([a-z0-9-]{1,40})(\/.*)?$/.exec(url.pathname);
  if (!at) return null;
  const slug = at[1]!;
  let hit = known.get(slug);
  if (!hit || hit.until < Date.now()) {
    const group = await groupBySlug(directory(env), slug);
    if (!group) return null;
    hit = { group, until: Date.now() + KNOWN_MS };
    known.set(slug, hit);
  }
  url.pathname = at[2] ?? "/";
  return { request: new Request(url, request), env: await groupEnv(env, hit.group) };
}

/** Whether the 总入口's own pages (ops/) are at this website's address too, as on badminton.llmat.dev. */
export const besideHub = (env: Env) =>
  !!env.HUB_ORIGIN && new URL(env.HUB_ORIGIN).origin === new URL(env.SITE_ORIGIN).origin;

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
