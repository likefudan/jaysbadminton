import { APPLE_PREFIX, revokeAppleToken } from "./appleTokens";
import { appleOf } from "./logins";
import { groupAudit } from "./audit";
import { type Account, forgetAccount, groupsOf } from "./directory";
import type { Env } from "./env";
import { assertMayEraseSelf, erasedName, eraseMember } from "./erase";
import { forgetSessions } from "./googleAuth";
import { groupEnv } from "./groupEnv";
import { HttpError } from "./http";
import { accountMember } from "./hub";
import type { MemberRow } from "./members";

/**
 * 删除账号 under Rally's 我的 (Ke Li 2026-12-26, for the App Store's rule that an account made in the
 * app can be deleted in the app): the whole account, in one step. In every group it is a member of, what
 * 删除账号 in that group does (erase.ts), stopped groups too; then the account's own record with its
 * applications and memberships, its sign-ins on every phone and computer, and the app's access to the
 * Apple ID.
 *
 * Nothing goes unless everything can: a group that still needs them as a person (its Owner, money owed,
 * a list not settled) refuses first, and is named.
 */

/** A group that won't let them go yet: its name, and why in the words of that group's own 删除账号. */
export class GroupRefuses extends Error {
  constructor(
    public group: string,
    public reason: string,
  ) {
    super(reason);
  }
}

type Known = { email: string; sub: string | null; apple: string | null };

/** The account's member in a group as hub.ts accountMember finds them, and one the group has stopped (已停用) too. */
const memberThere = async (env: Env, known: Known): Promise<MemberRow | null> =>
  (await accountMember(env, known.email, known.sub, known.apple)) ??
  (await env.DB.prepare(
    `SELECT * FROM members WHERE deleted_at IS NULL AND status = 'inactive' AND ${
      known.apple ? "(apple_sub = ?1 OR google_sub = ?2)" : "google_sub = ?1"
    } LIMIT 1`,
  )
    .bind(...(known.apple ? [known.apple, APPLE_PREFIX + known.apple] : [known.sub]))
    .first<MemberRow>());

export async function deleteAccount(site: Env, db: D1Database, account: Account, known: Known): Promise<void> {
  const there: { env: Env; member: MemberRow }[] = [];
  for (const g of await groupsOf(db, account.id)) {
    const env = await groupEnv(site, g);
    const member = await memberThere(env, known);
    if (!member) continue;
    try {
      await assertMayEraseSelf(env, member);
    } catch (e) {
      if (e instanceof HttpError) throw new GroupRefuses(g.name, e.message);
      throw e;
    }
    there.push({ env, member });
  }
  // The directory's own word on it, should a group's list of members say otherwise.
  const owned = await db.prepare("SELECT name FROM groups WHERE owner_id = ?").bind(account.id).first<string>("name");
  if (owned) throw new GroupRefuses(owned, "群主不能删除自己的账号，请先把群主转交给别人");
  // The account's Apple ID, its own or linked as a second way in (logins.ts).
  const apple = await appleOf(db, account);
  for (const { env, member } of there) {
    if (await eraseMember(env, member))
      await groupAudit(env, { memberId: member.id }, "delete", member.id, `${erasedName(member)} 自己删除了账号`);
    // A linked Apple ID that signed in on this group's pages left its token here.
    await revokeAppleToken(env, apple);
  }
  // Signed in to Rally with an Apple ID before joining any group: the token is kept here.
  await revokeAppleToken(site, apple);
  await forgetAccount(db, account.id);
  // Last: a sign-in left on another phone would make the account's record anew on its next visit.
  await forgetSessions(site, known.apple ? APPLE_PREFIX + known.apple : known.sub);
}
