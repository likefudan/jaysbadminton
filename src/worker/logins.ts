import type { Way } from "../shared/rallyTypes";
import { APPLE_PREFIX, revokeAppleToken } from "./appleTokens";
import { type Account, directory, groupsOf } from "./directory";
import type { Env } from "./env";
import { groupEnv } from "./groupEnv";
import { HttpError } from "./http";
import { now } from "./db";
import { manageRole } from "./manage";

/*
 * One account, several ways in (Ke Li 2026-12-25: Apple 和 Google 登录共用一个账号). An account keeps
 * the way it was made with (accounts.provider, sub), and every group knows its members by that, as
 * before. A way linked later is a row of account_logins: whoever signs in with it is signed in as the
 * account's first way, so nothing in a group changes hands.
 *
 * Two accounts become one only when one of them holds nothing of its own; two that both hold something
 * are never merged here (the person is told to write to the maintainer). An Apple ID whose real address,
 * verified by Apple, is a Google account's is linked to it without asking (Ke Li 2026-12-25).
 */

export type { Way };
export interface Identity {
  provider: Way;
  sub: string;
}
/** How a browser's sign-in names an identity (member_sessions.google_sub, members.google_sub). */
export const sessionSub = (who: Identity) => (who.provider === "apple" ? APPLE_PREFIX + who.sub : who.sub);

type Primary = Identity & { id: string; email: string };

/** The account a linked way signs in as; null for a way that is an account's own, or nobody's yet. */
export const primaryOf = (db: D1Database, who: Identity) =>
  db
    .prepare(
      `SELECT a.id, a.provider, a.sub, a.email FROM account_logins l JOIN accounts a ON a.id = l.account_id
       WHERE l.provider = ? AND l.sub = ?`,
    )
    .bind(who.provider, who.sub)
    .first<Primary>();

const accountOf = (db: D1Database, who: Identity) =>
  db
    .prepare("SELECT id, provider, sub, email, name, alone_at FROM accounts WHERE provider = ? AND sub = ?")
    .bind(who.provider, who.sub)
    .first<Account & { alone_at: string | null }>();

/** Apple's stand-in address for someone who hides theirs: it says nothing of whose account it is. */
const hidden = (email: string) => /@privaterelay\.appleid\.com$/i.test(email);

/**
 * Whether `a` holds nothing of its own beside `into`, and so can become one of its ways in. An Apple
 * account may be only the copy the directory kept of a member's Apple ID bound inside a group (before
 * this, newGroup.ts noteGroup): its groups are then all `into`'s, and no group knows a member by the
 * Apple ID alone. A Google account must be in no group, and hold no role over the website.
 */
async function holdsNothing(site: Env, db: D1Database, a: Account, into: string): Promise<boolean> {
  const [applied, logins, strange] = await db.batch<{ n: number }>([
    db.prepare("SELECT COUNT(*) AS n FROM applications WHERE account_id = ?").bind(a.id),
    db.prepare("SELECT COUNT(*) AS n FROM account_logins WHERE account_id = ?").bind(a.id),
    // A group it is in, or runs, that `into` isn't in, or doesn't run.
    db
      .prepare(
        `SELECT (SELECT COUNT(*) FROM memberships m WHERE m.account_id = ?1 AND NOT EXISTS
                  (SELECT 1 FROM memberships o WHERE o.account_id = ?2 AND o.group_id = m.group_id))
              + (SELECT COUNT(*) FROM groups g WHERE g.owner_id = ?1 AND NOT EXISTS
                  (SELECT 1 FROM memberships o WHERE o.account_id = ?2 AND o.group_id = g.id AND o.role = 'owner')) AS n`,
      )
      .bind(a.id, into),
  ]);
  if (applied!.results[0]!.n || logins!.results[0]!.n || strange!.results[0]!.n) return false;
  const groups = await groupsOf(db, a.id);
  if (a.provider === "google") return !groups.length && !(await manageRole(site, db, a.email));
  for (const g of groups) {
    const own = await (await groupEnv(site, g)).DB.prepare(
      "SELECT 1 FROM members WHERE google_sub = ? AND deleted_at IS NULL LIMIT 1",
    )
      .bind(sessionSub(a))
      .first();
    if (own) return false;
  }
  return true;
}

/** A sign-in left as an identity that is now a way in to another account would make it an account anew. */
const endSessions = (site: Env, who: Identity) =>
  site.DB.prepare("DELETE FROM member_sessions WHERE google_sub = ?").bind(sessionSub(who)).run();

/** `who` becomes a way in to the account `into`; `gone` is the account it had, which held nothing. */
async function attach(site: Env, db: D1Database, into: string, who: Identity & { email: string }, gone?: Account) {
  await db.batch([
    ...(gone
      ? [
          db.prepare("UPDATE groups SET owner_id = ?1 WHERE owner_id = ?2").bind(into, gone.id),
          db.prepare("DELETE FROM accounts WHERE id = ?").bind(gone.id),
        ]
      : []),
    db
      .prepare("INSERT INTO account_logins (provider, sub, account_id, email, added_at) VALUES (?, ?, ?, ?, ?)")
      .bind(who.provider, who.sub, into, who.email.toLowerCase(), now()),
  ]);
  // Also with no account to its name: it may be signed in on a group's page alone.
  await endSessions(site, who);
}

/** An Apple ID seen with its real address: linked to the one Google account of that address, if it can be. */
async function linkByEmail(site: Env, db: D1Database, apple: Identity, email: string): Promise<Primary | null> {
  const { results } = await db
    .prepare(
      `SELECT a.id, a.provider, a.sub, a.email FROM accounts a WHERE a.provider = 'google' AND a.email = ?1
         AND NOT EXISTS (SELECT 1 FROM account_logins l WHERE l.account_id = a.id AND l.provider = 'apple') LIMIT 2`,
    )
    .bind(email.toLowerCase())
    .all<Primary>();
  if (results.length !== 1) return null;
  const google = results[0]!;
  const had = await accountOf(db, apple);
  // Unlinked on purpose stays unlinked; so does an account that holds something of its own.
  if (had && (had.alone_at || !(await holdsNothing(site, db, had, google.id)))) return null;
  try {
    await attach(site, db, google.id, { ...apple, email }, had ?? undefined);
  } catch (err) {
    // Linked this very moment by another request: the next sign-in finds it.
    console.warn("linking an Apple ID by its address failed:", err);
    return null;
  }
  return google;
}

/** What the sign-in routes ask, at the website's own address and in a group (env.LOGINS, groupEnv.ts). */
export interface Logins {
  /**
   * Who signing in with this identity signs in as: the account it was linked to, as a browser's sign-in
   * names it, or null for itself. `email`: the address the provider vouched for with this sign-in.
   */
  signsInAs(who: Identity, email: string | null): Promise<{ sub: string; email: string } | null>;
  /** The same for a question about an identity (hub.ts), where nothing is linked on the way. */
  primary(who: Identity): Promise<Primary | null>;
}

/** `site`: the website's own environment, which has the directory. */
export function loginsOf(site: Env): Logins {
  return {
    async signsInAs(who, email) {
      const db = directory(site);
      const to =
        (await primaryOf(db, who)) ??
        (who.provider === "apple" && email && !hidden(email) ? await linkByEmail(site, db, who, email) : null);
      return to && { sub: sessionSub(to), email: to.email };
    },
    primary: (who) => primaryOf(directory(site), who),
  };
}

/** The directory's word on sign-in ways, wherever the request is: none on a website without one. */
export const logins = (env: Env): Logins | undefined => env.LOGINS ?? (env.DIRECTORY ? loginsOf(env) : undefined);

/** 登录方式: the account's own way first, then what was linked. */
export async function waysOf(db: D1Database, account: Account) {
  const { results } = await db
    .prepare("SELECT provider, email FROM account_logins WHERE account_id = ? ORDER BY added_at")
    .bind(account.id)
    .all<{ provider: Way; email: string }>();
  const shown = (provider: Way, email: string) => ({ provider, email: hidden(email) ? "" : email });
  return [
    { ...shown(account.provider, account.email), first: true },
    ...results.map((l) => ({ ...shown(l.provider, l.email), first: false })),
  ];
}

/** Two accounts that both hold something: `groups` names what the other one is in, for the page to say. */
export class AccountsClash extends Error {
  constructor(public groups: string[]) {
    super("accounts clash");
  }
}

/**
 * Links the identity just proven (a token from the phone's own sheet) to the account signed in. Where
 * that identity has an account of its own, the one of the two that holds nothing becomes a way in to the
 * other, Google's staying where both could. Returns the account to go on as when it is no longer `me`.
 */
export async function link(
  site: Env,
  db: D1Database,
  me: Account,
  who: Identity & { email: string },
): Promise<{ switched: Primary | null }> {
  if (who.provider === me.provider) {
    if (who.sub === me.sub) return { switched: null };
    throw new HttpError(409, "login_same_kind", "一个账号只能有一个 Google 和一个 Apple 登录方式");
  }
  const linked = await primaryOf(db, who);
  if (linked?.id === me.id) return { switched: null };
  if (linked) throw new HttpError(409, "login_taken", "这个登录方式已经绑定在另一个账号上");
  const mine = await db
    .prepare("SELECT 1 FROM account_logins WHERE account_id = ? AND provider = ?")
    .bind(me.id, who.provider)
    .first();
  if (mine) throw new HttpError(409, "login_same_kind", "一个账号只能有一个 Google 和一个 Apple 登录方式");
  const other = await accountOf(db, who);
  if (!other) {
    await attach(site, db, me.id, who);
    return { switched: null };
  }
  const [theirs, ours] = [await holdsNothing(site, db, other, me.id), await holdsNothing(site, db, me, other.id)];
  // Google's account stays where either could go: the website's roles and the web sign-in go by it.
  if (theirs && !(ours && other.provider === "google")) {
    await attach(site, db, me.id, who, other);
    return { switched: null };
  }
  if (ours) {
    await attach(site, db, other.id, me, me);
    return { switched: other };
  }
  throw new AccountsClash((await groupsOf(db, other.id)).map((g) => g.name).slice(0, 3));
}

/**
 * Takes a linked way off the account; the way it was made with stays, so one always remains. What was
 * taken off is an account of its own again, empty, and the next sign-in with it opens that. An Apple
 * ID is also let go of in each group where it was bound to the member (members.apple_sub), or the
 * group's next word to the directory would link it again, and the website's access to it is given back.
 */
export async function unlink(site: Env, db: D1Database, me: Account, provider: Way): Promise<void> {
  if (provider === me.provider) throw new HttpError(409, "login_first", "这是注册账号时用的登录方式，不能解绑");
  const gone = await db
    .prepare("DELETE FROM account_logins WHERE account_id = ? AND provider = ? RETURNING sub, email")
    .bind(me.id, provider)
    .first<{ sub: string; email: string }>();
  if (!gone) return;
  // An account of its own from now on, marked so that its address doesn't link it straight back.
  await db
    .prepare(
      `INSERT INTO accounts (id, provider, sub, email, name, created_at, alone_at) VALUES (?1, ?2, ?3, ?4, '', ?5, ?5)
       ON CONFLICT (provider, sub) DO NOTHING`,
    )
    .bind(crypto.randomUUID(), provider, gone.sub, gone.email, now())
    .run();
  if (provider !== "apple") return;
  for (const g of await groupsOf(db, me.id)) {
    try {
      const there = await groupEnv(site, g);
      await there.DB.prepare("UPDATE members SET apple_sub = NULL WHERE apple_sub = ?").bind(gone.sub).run();
      await revokeAppleToken(there, gone.sub);
    } catch (err) {
      console.error("letting go of an Apple ID in a group failed:", err);
    }
  }
  await revokeAppleToken(site, gone.sub);
}

/** The Apple IDs of an account, its own or linked: what deleting the account gives back to Apple. */
export async function appleOf(db: D1Database, account: Account): Promise<string | null> {
  if (account.provider === "apple") return account.sub;
  return db
    .prepare("SELECT sub FROM account_logins WHERE account_id = ? AND provider = 'apple'")
    .bind(account.id)
    .first<string>("sub");
}
