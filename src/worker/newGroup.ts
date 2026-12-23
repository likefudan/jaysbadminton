import { checkPassword as checkPasswordRule } from "../shared/rules";
import { isTheme, normalizeTheme } from "../shared/themes";
import { setPassword, syncEnvPassword, issueAdminToken } from "./auth";
import { APPLE_PREFIX } from "./appleTokens";
import { getSettings, setSetting } from "./db";
import {
  type Account,
  createGroup,
  directory,
  type Group,
  type GroupMember,
  mayCreate,
  noteMembers,
} from "./directory";
import type { Env } from "./env";
import { groupEnv } from "./groupEnv";
import { badRequest, str } from "./http";
import { sha256 } from "./lib/crypto";
import { createMember, validateNames } from "./members";

/*
 * Making a group (the 建群 page, routes/groups.ts), and keeping the directory's copy of who is in it.
 */

/**
 * Makes the group an approval allows: its database first, with its Owner, and then its place in the
 * directory, which is what gives it an address. When that fails (the address was just taken) the
 * database nobody can reach is removed again.
 */
export async function makeGroup(site: Env, account: Account, body: Record<string, unknown>): Promise<Group> {
  const db = directory(site);
  const username = str(body.username).trim();
  const password = str(body.password);
  const weak = checkPasswordRule(password);
  await mayCreate(db, account.id, body);
  validateNames(username, username);
  if (weak) throw badRequest(weak);

  const id = crypto.randomUUID();
  const store = site.GROUPS!.get(site.GROUPS!.idFromName(id), { locationHint: "wnam" });
  try {
    const env = await groupEnv(site, { id, slug: str(body.slug).trim(), name: "" });
    await env.DB.batch([
      setSetting(env.DB, "site_title", str(body.name).replace(/\s+/g, " ").trim()),
      setSetting(env.DB, "theme", isTheme(body.theme) ? body.theme : ""),
      setSetting(env.DB, "auto_join", body.approval === false ? "1" : "0"),
    ]);
    await createMember(env, {
      username,
      wechatNickname: username,
      status: "active",
      isOwner: true,
      googleSub: account.provider === "apple" ? APPLE_PREFIX + account.sub : account.sub,
      googleEmail: account.email,
    });
    await syncEnvPassword(env); // first, or it would put its own over the Owner's later
    await setPassword(env, password);
    await issueAdminToken(env); // the first-time setup page is not for this group
    await store.nameIt(id);
    return await createGroup(db, account.id, body, id);
  } catch (err) {
    await store.wipe().catch((e) => console.error("removing a half-made group failed:", e));
    throw err;
  }
}

/**
 * Tells the directory who is in the group now, and its name and colours, when that has changed since
 * the last time. Run after every change made in a group (index.ts), so nothing that changes a member
 * has to think of it, and one that failed is made up for by the next.
 */
export async function noteGroup(site: Env, env: Env): Promise<void> {
  const { results } = await env.DB.prepare(
    `SELECT google_sub AS sub, apple_sub AS apple, google_email AS email, username AS name, status,
       CASE WHEN is_owner = 1 THEN 'owner' ELSE role END AS role
     FROM members WHERE google_sub IS NOT NULL AND deleted_at IS NULL AND status IN ('active', 'pending') ORDER BY id`,
  ).all<{
    sub: string;
    apple: string | null;
    email: string | null;
    name: string;
    status: string;
    role: GroupMember["role"];
  }>();
  const s = await getSettings(env.DB, ["site_title", "theme", "directory_noted"]);
  const now = { name: s.site_title || env.SITE_NAME || "", theme: normalizeTheme(s.theme), members: results };
  const digest = await sha256(JSON.stringify(now));
  if (digest === s.directory_noted) return;
  await noteMembers(directory(site), env.GROUP!.id, {
    ...now,
    members: results.flatMap((m) => {
      const is = {
        email: (m.email ?? "").toLowerCase(),
        name: m.name,
        role: m.role,
        pending: m.status === "pending" ? 1 : 0,
      };
      if (m.sub.startsWith(APPLE_PREFIX))
        return [{ ...is, provider: "apple" as const, sub: m.sub.slice(APPLE_PREFIX.length) }];
      const google = { ...is, provider: "google" as const, sub: m.sub };
      // Signed in to the app with the Apple ID they bound here: the same groups.
      return m.apple ? [google, { ...is, provider: "apple" as const, sub: m.apple }] : [google];
    }),
  });
  await setSetting(env.DB, "directory_noted", digest).run();
}
