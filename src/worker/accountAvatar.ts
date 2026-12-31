import type { AvatarMode } from "../shared/types";
import { APPLE_PREFIX } from "./appleTokens";
import {
  AVATAR_MAX_BYTES,
  type AccountFace,
  avatarMode,
  avatarUrl,
  keepAvatar,
  readAvatar,
  setAvatarMode,
  uploadAvatar,
} from "./avatars";
import { now } from "./db";
import { directory, groupsOf } from "./directory";
import type { Env } from "./env";
import { groupEnv } from "./groupEnv";
import { badRequest, jpegBytes } from "./http";
import { accountMember } from "./hub";
import { randomToken } from "./lib/crypto";
import { dropPhotos, keepPhoto, photoFile } from "./pictures";
import type { MemberRow } from "./members";

/**
 * 头像 is the account's, one for every group on this website (Ke Li 2026-12-24: 「允许上传，全站通用」).
 * Each group still keeps its own copy beside its member, so nothing changes in how a group shows it;
 * what changes is that a new photo, or the choice of the Google picture or of none, is written to every
 * group the account is a member of, from whichever of them (or Rally's 我的) it was made in.
 *
 * Photos from before, when each group had its own: nothing is rewritten by itself. Rally's 我的 shows
 * the one uploaded last, and each group keeps what it has until the next change, which replaces them
 * all as the person's own act. So no photo is lost by the move.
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

/*
 * The account's own (Ke Li 2026-12-28: 头像 goes with the account, not a copy in each group). First step:
 * the account keeps its choice and its photo in the directory, and a group shows that (avatars.ts
 * avatarUrls). Each group still gets its copy as above, so nothing is lost and a release from before
 * this goes on working; an account that has not settled one yet shows what its groups have.
 */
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
 * What a group is given to reach the account's other groups with (groupEnv.ts): a group's own code sees
 * no other group, so the website does it for it. `site` is the website's own environment.
 *
 * `also`: the change just made on this group's 头像 page, in the account's other groups; a group that
 * fails keeps what it had. `bring`: someone who just joined this group starts with the account's 头像,
 * the photo uploaded last in their other groups, or none where they chose none in all of them. Joining
 * never fails over it.
 */
export const accountAvatarOf = (site: Env, groupId: string): NonNullable<Env["ACCOUNT_AVATAR"]> => {
  const others = async (m: MemberRow) => {
    const known = knownAs(m);
    const account = known && (await accountOf(site, known));
    return account ? membersOf(site, account, known, groupId) : [];
  };
  return {
    also: async (m, change) => {
      const known = knownAs(m);
      const account = known && (await accountOf(site, known));
      if (account)
        await keepOnAccount(site, account, change).catch((err) =>
          console.error("avatar not kept on the account:", err),
        );
      for (const there of await others(m))
        await ("image" in change
          ? uploadAvatar(there.env, there.member, change.image)
          : setAvatarMode(there.env, there.member, change.mode)
        ).catch((err) => console.error("avatar not carried to a group:", err));
    },
    bring: async (here, m) => {
      try {
        const all = await others(m);
        const newest = await newestOf(all);
        if (newest) {
          const image = await readAvatar(newest.there.env, newest.there.member.avatar!);
          if (image) await keepAvatar(here, m, new Uint8Array(image));
        } else if (all.length && all.every((t) => t.member.avatar === "none")) await setAvatarMode(here, m, "none");
      } catch (err) {
        console.error("avatar not brought to the new group:", err);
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

export const everywhere = {
  upload: async (all: There[], image: unknown) => {
    for (const t of all) await uploadAvatar(t.env, t.member, image);
  },
  mode: async (all: There[], mode: unknown) => {
    for (const t of all) await setAvatarMode(t.env, t.member, mode);
  },
};
