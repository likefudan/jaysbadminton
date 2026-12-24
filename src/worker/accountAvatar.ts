import type { AvatarMode } from "../shared/types";
import { APPLE_PREFIX } from "./appleTokens";
import { avatarMode, avatarUrl, setAvatarMode, uploadAvatar } from "./avatars";
import { directory, groupsOf } from "./directory";
import type { Env } from "./env";
import { groupEnv } from "./groupEnv";
import { accountMember } from "./hub";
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

/** The account's member in each group it is in and not waiting, but the one `but` names. */
export async function membersOf(env: Env, accountId: string, known: Known, but?: string): Promise<There[]> {
  if (!env.DIRECTORY || !env.GROUPS) return [];
  const groups = (await groupsOf(directory(env), accountId)).filter(
    (g) => !g.suspended_at && !g.pending && g.id !== but,
  );
  const out: There[] = [];
  for (const g of groups.slice(0, 30)) {
    const there = await groupEnv(env, g);
    const member = await accountMember(there, known.email, known.sub, known.apple);
    if (member && member.status !== "pending") out.push({ env: there, member, home: `/g/${g.slug}` });
  }
  return out;
}

/** From a group's own 头像 page: the same change in the account's other groups. A group that fails keeps what it had. */
export async function alsoElsewhere(env: Env, m: MemberRow, change: (env: Env, m: MemberRow) => Promise<unknown>) {
  const known = knownAs(m);
  if (!env.DIRECTORY || !env.GROUPS || !env.GROUP || !known) return;
  const account = await directory(env)
    .prepare("SELECT id FROM accounts WHERE provider = ? AND sub = ?")
    .bind(known.apple ? "apple" : "google", known.apple ?? known.sub)
    .first<string>("id");
  if (!account) return;
  for (const there of await membersOf(env, account, known, env.GROUP.id))
    await change(there.env, there.member).catch((err) => console.error("avatar not carried to a group:", err));
}

/** Rally's 我的: the photo uploaded last in any group, else what the first group shows. */
export async function accountAvatar(
  all: There[],
): Promise<{ avatar: string | null; avatarMode: AvatarMode; googlePicture: boolean }> {
  let newest: { at: string; url: string } | null = null;
  for (const { env, member, home } of all) {
    if (avatarMode(member) !== "own") continue;
    const at = await env.DB.prepare("SELECT created_at FROM member_avatars WHERE id = ?")
      .bind(member.avatar)
      .first<string>("created_at");
    if (at && (!newest || at > newest.at)) newest = { at, url: `${home}${avatarUrl(member)}` };
  }
  const googlePicture = all.some((t) => !!t.member.google_picture);
  if (newest) return { avatar: newest.url, avatarMode: "own", googlePicture };
  const first = all[0]?.member;
  return { avatar: first ? avatarUrl(first) : null, avatarMode: first ? avatarMode(first) : "google", googlePicture };
}

export const everywhere = {
  upload: async (all: There[], image: unknown) => {
    for (const t of all) await uploadAvatar(t.env, t.member, image);
  },
  mode: async (all: There[], mode: unknown) => {
    for (const t of all) await setAvatarMode(t.env, t.member, mode);
  },
};
