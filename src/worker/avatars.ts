import type { AvatarMode } from "../shared/types";
import { APPLE_PREFIX } from "./appleTokens";
import { now } from "./db";
import type { Env } from "./env";
import { badRequest, jpegBytes } from "./http";
import { randomToken } from "./lib/crypto";
import type { MemberRow } from "./members";

/**
 * 头像 (Ke Li 2026-11-10): shown on the 排行榜, in 年度回顾's 最常一起打球 and on 个人信息. A member's
 * own photo if they uploaded one, else the picture of the Google account they sign in with, else
 * none (the page draws an empty one). They can also choose none on purpose.
 *
 * The phone crops the photo square and shrinks it to AVATAR_SIDE before sending (src/web/Avatar.tsx),
 * so one is about 10-20 KB; it lives in D1 like the queue photos, under a random id that changes on
 * every upload, so its URL is cached for good.
 */
export const AVATAR_MAX_BYTES = 150_000;

type AvatarFields = Pick<MemberRow, "avatar" | "google_picture">;

/** Where the page loads a member's avatar from, or null for the empty one. */
export function avatarUrl(m: AvatarFields): string | null {
  if (m.avatar === "none") return null;
  if (m.avatar) return `/api/public/avatars/${m.avatar}`;
  return m.google_picture;
}

export function avatarMode(m: AvatarFields): AvatarMode {
  return m.avatar === "none" ? "none" : m.avatar ? "own" : "google";
}

/** What a list of people reads beside each name to show their 头像: `FACE_COLUMNS("m")` in its SELECT. */
export type FaceFields = AvatarFields & { google_sub: string | null; apple_sub?: string | null };
export const FACE_COLUMNS = (m: string) => `${m}.avatar, ${m}.google_picture, ${m}.google_sub, ${m}.apple_sub`;

/** The account a member is, as the website knows accounts: the way in it was made with. */
export const accountKey = (m: Pick<FaceFields, "google_sub" | "apple_sub">): AccountKey | null =>
  m.google_sub && !m.google_sub.startsWith(APPLE_PREFIX)
    ? { provider: "google", sub: m.google_sub }
    : m.apple_sub
      ? { provider: "apple", sub: m.apple_sub }
      : null;
export type AccountKey = { provider: "google" | "apple"; sub: string };
/** What an account keeps of its 头像 (accountAvatar.ts); `settled` false until it has one of its own. */
export type AccountFace = { avatar: string | null; settled: boolean; googlePicture: string | null };

/** One member's 头像 with what their account keeps, if anything. */
export function faceUrl(m: AvatarFields, account: AccountFace | null | undefined): string | null {
  // The account's own word, once it has one: a photo, none, or the Google picture.
  if (account?.settled)
    return account.avatar === "none"
      ? null
      : account.avatar
        ? `/api/public/avatars/${account.avatar}`
        : (account.googlePicture ?? m.google_picture);
  // Until then what this group has, as before; only a Google picture it never heard of is filled in.
  return avatarUrl(m) ?? (m.avatar ? null : (account?.googlePicture ?? null));
}

/**
 * The 头像 of each of these people, in their order. 头像 is the account's (Ke Li 2026-12-28): where the
 * group is on the website of all groups and the member has an account there, the account's holds, and
 * the group's own copy only until the account has settled one. Elsewhere it is the group's, as before.
 * One question to the website for the whole list.
 */
export async function avatarUrls(env: Env, rows: FaceFields[]): Promise<(string | null)[]> {
  const keys = rows.map(accountKey);
  const asked = keys.filter((k): k is AccountKey => !!k);
  let faces: (AccountFace | null)[] = [];
  if (env.ACCOUNT_AVATAR && asked.length)
    faces = await env.ACCOUNT_AVATAR.faces(asked).catch((err) => {
      console.error("account avatars not read:", err);
      return [];
    });
  let next = 0;
  return rows.map((m, i) => faceUrl(m, keys[i] ? faces[next++] : null));
}
export const avatarOf = async (env: Env, m: FaceFields) => (await avatarUrls(env, [m]))[0]!;

/** One's own 头像 and which kind it is (the 头像 page): the account's word once it has one, else the group's. */
export async function faceOf(env: Env, m: FaceFields): Promise<{ avatar: string | null; avatarMode: AvatarMode }> {
  const key = accountKey(m);
  const account =
    key && env.ACCOUNT_AVATAR
      ? ((
          await env.ACCOUNT_AVATAR.faces([key]).catch((err) => {
            console.error("account avatar not read:", err);
            return [];
          })
        )[0] ?? null)
      : null;
  const mode: AvatarMode = account?.settled
    ? account.avatar === "none"
      ? "none"
      : account.avatar
        ? "own"
        : "google"
    : avatarMode(m);
  return { avatar: faceUrl(m, account), avatarMode: mode };
}

/** Every active member's avatar URL by member id, for lists of names (排行榜, 谁会来). */
export async function avatarsById(env: Env): Promise<Map<string, string | null>> {
  const { results } = await env.DB.prepare(
    `SELECT m.id, ${FACE_COLUMNS("m")} FROM members m WHERE m.status = 'active'`,
  ).all<FaceFields & { id: string }>();
  const urls = await avatarUrls(env, results);
  return new Map(results.map((m, i) => [m.id, urls[i]!]));
}

/** A new photo replaces the old one (whose URL stops working). */
export async function uploadAvatar(env: Env, m: MemberRow, image: unknown): Promise<string> {
  return keepAvatar(env, m, jpegBytes(image, AVATAR_MAX_BYTES, false));
}

/** The photo's bytes as they are, already checked: an upload, or the account's photo from another group. */
export async function keepAvatar(env: Env, m: Pick<MemberRow, "id">, bytes: Uint8Array): Promise<string> {
  const id = randomToken();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM member_avatars WHERE member_id = ?").bind(m.id),
    env.DB.prepare("INSERT INTO member_avatars (id, member_id, image, created_at) VALUES (?, ?, ?, ?)").bind(
      id,
      m.id,
      bytes,
      now(),
    ),
    env.DB.prepare("UPDATE members SET avatar = ? WHERE id = ?").bind(id, m.id),
  ]);
  return avatarUrl({ avatar: id, google_picture: null })!;
}

/** 用 Google 头像 or 不用头像: their own photo, if any, is deleted. */
export async function setAvatarMode(env: Env, m: MemberRow, mode: unknown): Promise<void> {
  if (mode !== "google" && mode !== "none") throw badRequest("请选择头像");
  await env.DB.batch([
    env.DB.prepare("DELETE FROM member_avatars WHERE member_id = ?").bind(m.id),
    env.DB.prepare("UPDATE members SET avatar = ? WHERE id = ?").bind(mode === "none" ? "none" : null, m.id),
  ]);
}

/** The photo itself; anyone with its (random) id may load it, like an image link. */
export async function readAvatar(env: Env, id: string): Promise<ArrayBuffer | null> {
  const row = await env.DB.prepare("SELECT image FROM member_avatars WHERE id = ?")
    .bind(id)
    .first<{ image: ArrayBuffer | number[] }>();
  return row ? new Uint8Array(row.image).buffer : null;
}

/** Each Google sign-in brings the account's current picture (or none, if it has none). */
export const syncGooglePicture = (db: D1Database, googleSub: string, picture: string | null) =>
  db
    .prepare("UPDATE members SET google_picture = ? WHERE google_sub = ? AND deleted_at IS NULL")
    .bind(picture, googleSub);

/**
 * On the website of all groups a sign-in is the website's, not a group's, so the line above reaches no
 * group: the Owner of a new group, and whoever's picture changed since they joined, had none here
 * (Ke Li 2026-12-28, 谁会来 showed letters). So the picture of the sign-in this request came with is
 * kept beside its own member when it differs. Nothing is taken away: a sign-in without a picture
 * (Apple, or an account reached through another) leaves what is there.
 */
export async function keepGooglePicture<M extends Pick<MemberRow, "id" | "google_sub" | "google_picture">>(
  env: Env,
  m: M,
  session: { google_sub: string; picture: string | null },
): Promise<M> {
  if (!session.picture || m.google_sub !== session.google_sub || m.google_picture === session.picture) return m;
  await env.DB.prepare("UPDATE members SET google_picture = ? WHERE id = ? AND google_sub = ?")
    .bind(session.picture, m.id, session.google_sub)
    .run();
  return { ...m, google_picture: session.picture };
}
