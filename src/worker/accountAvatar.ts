import type { AvatarMode } from "../shared/types";
import { APPLE_PREFIX } from "./appleTokens";
import { AVATAR_MAX_BYTES, type AccountFace, avatarMode, avatarUrl, readAvatar, setAvatarMode } from "./avatars";
import { now } from "./db";
import { directory, groupsOf } from "./directory";
import type { Env } from "./env";
import { groupDb } from "./groupDb";
import { groupEnv } from "./groupEnv";
import { badRequest, jpegBytes } from "./http";
import { accountMember } from "./hub";
import { randomToken } from "./lib/crypto";
import { dropPhotos, hasPhoto, keepPhoto, photoFile } from "./pictures";
import type { MemberRow } from "./members";

/**
 * 头像 is the account's, one for every group on this website (Ke Li 2026-12-24: 「允许上传，全站通用」;
 * 2026-12-28: 「跟着上级的账号走的，不应该说每个群里面存一份」; 2026-12-31: with the photos in file
 * storage, why would a group's database keep one). A new photo, or the choice of the Google picture or
 * of none, is the account's alone, from whichever group (or Rally's 我的) it was made in: no group gets
 * a copy, and the copy a group had of the photo before goes with that photo, as it always did.
 *
 * Photos from before, when each group had its own: nothing is rewritten by itself. An account that has
 * settled none yet shows what its groups hold, and takes the one uploaded last the first time Rally's
 * 我的 looks at it or it joins another group; the groups keep theirs until the person's next change.
 * So no photo is lost. A member no account stands behind, and a website of one group, keep the photo
 * beside the member (avatars.ts).
 */

type There = { env: Env; member: MemberRow; home: string };

/** As a group knows the account (hub.ts accountMember). */
export type Known = { email: string; sub: string | null; apple: string | null };

const knownAs = (m: MemberRow): Known | null =>
  m.google_sub && !m.google_sub.startsWith(APPLE_PREFIX)
    ? { email: m.google_email ?? "", sub: m.google_sub, apple: null }
    : m.apple_sub
      ? { email: "", sub: null, apple: m.apple_sub }
      : null;

/** The account's member in each group it is in, waiting to be let in or not, but the one `but` names. */
export async function membersOf(env: Env, accountId: string, known: Known, but?: string): Promise<There[]> {
  if (!env.DIRECTORY || !env.GROUPS) return [];
  const groups = (await groupsOf(directory(env), accountId)).filter((g) => !g.suspended_at && g.id !== but);
  const out: There[] = [];
  for (const g of groups.slice(0, 30)) {
    const there = await groupEnv(env, g);
    const member = await accountMember(there, known.email, known.sub, known.apple);
    if (member) out.push({ env: there, member, home: `/g/${g.slug}` });
  }
  return out;
}

const accountOf = (env: Env, known: Known) =>
  directory(env)
    .prepare("SELECT id FROM accounts WHERE provider = ? AND sub = ?")
    .bind(known.apple ? "apple" : "google", known.apple ?? known.sub)
    .first<string>("id");

/* What the account keeps in the directory: its choice, and whose photo is which (the photo is a file). */
type Kept = { avatar: string | null; avatar_at: string | null; google_picture: string | null };
const keptOf = (site: Env, accountId: string) =>
  directory(site)
    .prepare("SELECT avatar, avatar_at, google_picture FROM accounts WHERE id = ?")
    .bind(accountId)
    .first<Kept>();

/**
 * A new photo is the account's 头像; the one before is gone. The photo is a file (pictures.ts), written
 * first: without it nothing changes and the upload fails. The row then says whose it is and holds no
 * photo. On a website without the bucket the row holds it, as before.
 */
async function setAccountPhoto(site: Env, accountId: string, bytes: Uint8Array): Promise<void> {
  const db = directory(site);
  const id = randomToken();
  const asFile = await keepPhoto(site, id, bytes);
  const [before] = await db.batch<{ id: string }>([
    db.prepare("DELETE FROM account_avatars WHERE account_id = ? RETURNING id").bind(accountId),
    db
      .prepare("INSERT INTO account_avatars (id, account_id, image, created_at) VALUES (?, ?, ?, ?)")
      .bind(id, accountId, asFile ? new Uint8Array(0) : bytes, now()),
    db.prepare("UPDATE accounts SET avatar = ?, avatar_at = ? WHERE id = ?").bind(id, now(), accountId),
  ]);
  await filed(site, before!.results);
}
/**
 * The files of the photos that just went. One that fails to go changes nothing for anyone: the website's
 * jobs delete a file without a row (matchPhotos).
 */
async function filed(site: Env, before: { id: string }[]): Promise<void> {
  try {
    await dropPhotos(
      site,
      before.map((r) => r.id),
    );
  } catch (err) {
    console.error("a photo's file was not deleted:", err);
  }
}
/** 用 Google 头像 or 不用头像 for the account: its photo, if any, is deleted. */
async function setAccountMode(site: Env, accountId: string, mode: "google" | "none"): Promise<void> {
  const db = directory(site);
  const [before] = await db.batch<{ id: string }>([
    db.prepare("DELETE FROM account_avatars WHERE account_id = ? RETURNING id").bind(accountId),
    db
      .prepare("UPDATE accounts SET avatar = ?, avatar_at = ? WHERE id = ?")
      .bind(mode === "none" ? "none" : null, now(), accountId),
  ]);
  await filed(site, before!.results);
}
/** The change someone made to their 头像, kept on the account. What isn't a photo or a choice is refused. */
export async function keepOnAccount(
  site: Env,
  accountId: string,
  change: { image: unknown } | { mode: unknown },
): Promise<void> {
  if ("image" in change) return setAccountPhoto(site, accountId, jpegBytes(change.image, AVATAR_MAX_BYTES, false));
  if (change.mode !== "google" && change.mode !== "none") throw badRequest("请选择头像");
  await setAccountMode(site, accountId, change.mode);
}

/** The Google picture of this sign-in, for an account that had none or another. */
export async function keepAccountPicture(site: Env, accountId: string, picture: string | null): Promise<void> {
  if (!picture) return;
  await directory(site)
    .prepare("UPDATE accounts SET google_picture = ?1 WHERE id = ?2 AND google_picture IS NOT ?1")
    .bind(picture, accountId)
    .run();
}

/**
 * An account from before, which has settled none of its own: it takes what its groups hold, by the
 * rule Rally's 我的 showed them with (the photo uploaded last, else what the first group has). Once,
 * the first time its 头像 is looked at; the groups keep theirs.
 */
async function settle(site: Env, accountId: string, all: There[]): Promise<Kept | null> {
  const kept = await keptOf(site, accountId);
  if (!kept || kept.avatar_at || !all.length) return kept;
  const newest = await newestOf(all);
  const image = newest && (await readAvatar(newest.there.env, newest.there.member.avatar!));
  if (image) await setAccountPhoto(site, accountId, new Uint8Array(image));
  else await setAccountMode(site, accountId, avatarMode(all[0]!.member) === "none" ? "none" : "google");
  return keptOf(site, accountId);
}

/** The photo uploaded last among these, with the group that holds it. */
async function newestOf(all: There[]): Promise<{ at: string; there: There } | null> {
  let newest: { at: string; there: There } | null = null;
  for (const there of all) {
    if (avatarMode(there.member) !== "own") continue;
    const at = await there.env.DB.prepare("SELECT created_at FROM member_avatars WHERE id = ?")
      .bind(there.member.avatar)
      .first<string>("created_at");
    if (at && (!newest || at > newest.at)) newest = { at, there };
  }
  return newest;
}

/**
 * What a group is given to reach the account and its other groups with (groupEnv.ts): a group's own
 * code sees neither, so the website does it for it. `site` is the website's own environment.
 *
 * `set`: the change just made on this group's 头像 page is kept on the account, and the copies the
 * account's other groups had of the photo before go; a group that fails keeps what it had, which
 * nobody is shown any more. False for a member no account stands behind: the group keeps the photo
 * itself. `bring`: an account that has settled no 头像 yet takes it from its other groups when it joins
 * this one. Joining never fails over it.
 */
export const accountAvatarOf = (site: Env, groupId: string): NonNullable<Env["ACCOUNT_AVATAR"]> => {
  const accountAnd = async (m: MemberRow) => {
    const known = knownAs(m);
    const account = known && (await accountOf(site, known));
    return account ? { account, others: await membersOf(site, account, known, groupId) } : null;
  };
  return {
    set: async (m, change) => {
      const mine = await accountAnd(m);
      if (!mine) return false;
      await keepOnAccount(site, mine.account, change);
      await everywhere.clear(mine.others, change);
      return true;
    },
    bring: async (m) => {
      try {
        const mine = await accountAnd(m);
        if (mine) await settle(site, mine.account, mine.others);
      } catch (err) {
        console.error("the account's avatar was not settled from its groups:", err);
      }
    },
    faces: async (keys) => {
      const { results } = await directory(site)
        .prepare(
          `SELECT j.key AS i, a.avatar, a.avatar_at, a.google_picture FROM json_each(?1) j
           JOIN accounts a ON a.provider = j.value ->> 'provider' AND a.sub = j.value ->> 'sub'`,
        )
        .bind(JSON.stringify(keys))
        .all<Kept & { i: number }>();
      const out: (AccountFace | null)[] = keys.map(() => null);
      for (const r of results) out[r.i] = { avatar: r.avatar, settled: !!r.avatar_at, googlePicture: r.google_picture };
      return out;
    },
    // The file (pictures.ts); the directory's row where it still holds the photo and there is no file.
    photo: async (id) => {
      const file = await photoFile(site, id).catch((err) => {
        console.error("a photo's file could not be read:", err);
        return null;
      });
      if (file) return file;
      const row = await directory(site)
        .prepare("SELECT image FROM account_avatars WHERE id = ?")
        .bind(id)
        .first<{ image: ArrayBuffer | number[] }>();
      const image = row && new Uint8Array(row.image);
      return image?.length ? image.buffer : null;
    },
  };
};

/**
 * Rally's 我的: the account's own 头像, which an account from before takes from its groups the first
 * time (settle). Its photo is read at the address of a group of theirs, as every group serves it.
 */
export async function accountAvatar(
  site: Env,
  accountId: string,
  all: There[],
): Promise<{ avatar: string | null; avatarMode: AvatarMode; googlePicture: boolean }> {
  const kept = await settle(site, accountId, all);
  const picture = kept?.google_picture ?? all.find((t) => t.member.google_picture)?.member.google_picture ?? null;
  const googlePicture = !!picture;
  if (!kept?.avatar_at) {
    // Nothing to settle it from: someone in no group yet.
    const first = all[0]?.member;
    return { avatar: first ? avatarUrl(first) : null, avatarMode: first ? avatarMode(first) : "google", googlePicture };
  }
  if (kept.avatar === "none") return { avatar: null, avatarMode: "none", googlePicture };
  if (!kept.avatar) return { avatar: picture, avatarMode: "google", googlePicture };
  const home = all[0]?.home;
  return { avatar: home ? `${home}/api/public/avatars/${kept.avatar}` : null, avatarMode: "own", googlePicture };
}

/**
 * Once the account has the change: each of these groups lets go of the copy it had of the photo before,
 * and notes 不用头像 where that was the choice. One that fails keeps what it had, which nobody is shown.
 */
export const everywhere = {
  clear: async (all: There[], change: { image: unknown } | { mode: unknown }) => {
    const mode = "mode" in change && change.mode === "none" ? "none" : "google";
    for (const t of all)
      await setAvatarMode(t.env, t.member, mode).catch((err) =>
        console.error("a group's copy of a photo stayed:", err),
      );
  },
};

/** What the last look at the groups' own copies found (管理 › 健康). */
export interface CopiesFound {
  at: string;
  groups: number;
  /** Photos kept in groups' databases, beside their members. */
  copies: number;
  /** Of those: the member's account has settled no 头像 of its own yet, so the copy is what is shown. */
  waiting: number;
  /** Of those: no account stands behind the member (never signed in with Google or Apple here). */
  alone: number;
  /** Accounts that took their groups' photo this turn. */
  taken: number;
  /** Copies deleted this turn: their account has its own 头像, so nobody was shown them. Not among `copies`. */
  removed?: number;
}
const COPIES = "photo_copies";
/** Accounts settled in one turn: each is looked up in every group of its own. */
const SETTLE_A_TURN = 20;
const LOOK_EVERY_MS = 6 * 3600_000;
/** Groups looked at in one turn, a question each. */
const GROUPS_A_TURN = 500;

/**
 * The copies of photos that groups still keep from before the account kept the photo (above): an
 * account that has settled no 头像 yet takes its groups' now, by the rule Rally's 我的 does it with, so
 * that it no longer hangs on someone opening a page. A copy whose account has its own 头像 is shown to
 * nobody and is deleted (Ke Li 2026-12-31); the others stay: those of an account that could not take
 * its own, and those of a member no account stands behind, where the copy is all there is. From the
 * website's cron.
 */
export async function gatherCopies(site: Env, at = Date.now(), always = false): Promise<CopiesFound | null> {
  if (!site.DIRECTORY || !site.GROUPS) return null;
  const db = directory(site);
  // Looking wakes every group: a few times a day, and again at once only while accounts are left to settle.
  const last = always ? null : await copiesFound(site);
  if (last && last.taken < SETTLE_A_TURN && at - Date.parse(last.at) < LOOK_EVERY_MS) return last;
  const { results: groups } = await db
    .prepare(`SELECT id, slug, suspended_at FROM groups ORDER BY id LIMIT ${GROUPS_A_TURN}`)
    .all<{ id: string; slug: string; suspended_at: string | null }>();
  const found: CopiesFound = {
    at: new Date(at).toISOString(),
    groups: 0,
    copies: 0,
    waiting: 0,
    alone: 0,
    taken: 0,
    removed: 0,
  };
  /** Each account once, however many of its groups hold a copy: true once it has its own. */
  const settled = new Map<string, boolean>();
  for (const g of groups) {
    let holders: MemberRow[];
    const there = groupDb(site.GROUPS, g.id);
    try {
      holders = (
        await there.prepare("SELECT m.* FROM member_avatars a JOIN members m ON m.id = a.member_id").all<MemberRow>()
      ).results;
    } catch (err) {
      console.error(`the photo copies of ${g.slug} were not read:`, err);
      continue;
    }
    found.groups++;
    for (const m of holders) {
      found.copies++;
      const known = knownAs(m);
      const account = known && (await accountOf(site, known));
      if (!known || !account) {
        found.alone++;
        continue;
      }
      if (!settled.has(account)) {
        let kept = await keptOf(site, account);
        let has = !!kept?.avatar_at;
        if (!has && found.taken < SETTLE_A_TURN)
          try {
            kept = await settle(site, account, await membersOf(site, account, known));
            has = !!kept?.avatar_at;
            if (has) found.taken++;
          } catch (err) {
            console.error("an account did not take its groups' photo:", err);
          }
        // An account whose own photo cannot be found has not got it: its groups' copies are kept.
        if (has && kept?.avatar && kept.avatar !== "none") has = await hasPhoto(site, kept.avatar).catch(() => false);
        settled.set(account, has);
      }
      if (!settled.get(account)) {
        found.waiting++;
        continue;
      }
      // The account has its own: this copy stands for nothing. What the member says of 不用头像 stays.
      try {
        await there.batch([
          there
            .prepare(
              "UPDATE members SET avatar = NULL WHERE id = ?1 AND avatar IN (SELECT id FROM member_avatars WHERE member_id = ?1)",
            )
            .bind(m.id),
          there.prepare("DELETE FROM member_avatars WHERE member_id = ?").bind(m.id),
        ]);
        found.copies--;
        found.removed = (found.removed ?? 0) + 1;
      } catch (err) {
        console.error(`a copy of a photo in ${g.slug} was not deleted:`, err);
      }
    }
  }
  await db
    .prepare("INSERT INTO site_settings (key, value) VALUES (?1, ?2) ON CONFLICT (key) DO UPDATE SET value = ?2")
    .bind(COPIES, JSON.stringify(found))
    .run();
  return found;
}

export async function copiesFound(site: Env): Promise<CopiesFound | null> {
  if (!site.DIRECTORY) return null;
  const value = await directory(site)
    .prepare("SELECT value FROM site_settings WHERE key = ?")
    .bind(COPIES)
    .first<string>("value");
  try {
    return value ? (JSON.parse(value) as CopiesFound) : null;
  } catch {
    return null;
  }
}
