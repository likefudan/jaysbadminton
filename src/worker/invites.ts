import { addDays } from "../shared/spending";
import { INVITE_ALPHABET, INVITE_LENGTH, INVITE_TRIES_PER_HOUR } from "../shared/invite";
import { DEFAULT_TZ, toLocal } from "../shared/time";
import type { Group } from "./directory";
import { HttpError } from "./http";

/*
 * 邀请码 (Ke Li 2026-12-26, src/shared/invite.ts): kept in the directory, as a code has to find its
 * group before anyone is in it. A group has one code a day, made the first time someone in it opens
 * 邀请 that day, so a group nobody invites to has none to guess.
 */

export interface Invite {
  code: string;
  /** Its last day, a date in the group's zone. */
  endsOn: string;
}

const today = (g: Pick<Group, "time_zone">, at: Date) => toLocal(at, g.time_zone || DEFAULT_TZ).date;

export function randomCode(length = INVITE_LENGTH): string {
  const out: string[] = [];
  // Bytes past the last whole run of the alphabet are thrown away, so every letter is as likely.
  const fair = 256 - (256 % INVITE_ALPHABET.length);
  while (out.length < length)
    for (const b of crypto.getRandomValues(new Uint8Array(length * 2)))
      if (b < fair && out.length < length) out.push(INVITE_ALPHABET[b % INVITE_ALPHABET.length]!);
  return out.join("");
}

/**
 * The group's code of today, made now if there is none yet. `fresh`: a new one whatever there is
 * (现在换一个新码); the earlier ones go on working until their own last day.
 */
export async function inviteOf(
  db: D1Database,
  g: Pick<Group, "id" | "time_zone">,
  days: number,
  fresh = false,
  at = new Date(),
): Promise<Invite> {
  const day = today(g, at);
  if (!fresh) {
    const is = await db
      .prepare(
        `SELECT code, ends_on AS endsOn FROM invite_codes
         WHERE group_id = ? AND made_on = ? AND revoked_at IS NULL ORDER BY made_at DESC, rowid DESC LIMIT 1`,
      )
      .bind(g.id, day)
      .first<Invite>();
    if (is) return is;
  }
  const endsOn = addDays(day, days);
  for (let tries = 0; ; tries++) {
    const code = randomCode();
    const made = await db
      .prepare(
        `INSERT INTO invite_codes (code, group_id, made_on, ends_on, made_at) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (code) DO NOTHING`,
      )
      .bind(code, g.id, day, endsOn, at.toISOString())
      .run();
    if (made.meta.changes) return { code, endsOn };
    if (tries > 4) throw new Error("no free invite code");
  }
}

/** 让所有旧码立刻失效: none of the group's codes works any more. Who is in the group, or waits, stays. */
export async function revokeInvites(db: D1Database, groupId: string, at = new Date()): Promise<void> {
  await db
    .prepare("UPDATE invite_codes SET revoked_at = ? WHERE group_id = ? AND revoked_at IS NULL")
    .bind(at.toISOString(), groupId)
    .run();
}

const tooMany = () => new HttpError(429, "invite_tries", "试的次数太多了，请一小时后再试");

/**
 * The group a code leads to, for one account. A wrong code is counted, and after ten in an hour
 * even a right one is refused until the hour is over, so trying codes finds nothing. A code past its
 * day says so: whoever has one was given it.
 */
export async function groupByInvite(db: D1Database, accountId: string, code: string, at = new Date()): Promise<Group> {
  const since = new Date(at.getTime() - 3600_000).toISOString();
  const [tried, found] = await db.batch<Record<string, unknown>>([
    db.prepare("SELECT COUNT(*) AS n FROM invite_tries WHERE account_id = ? AND at > ?").bind(accountId, since),
    db
      .prepare(
        `SELECT g.*, i.ends_on AS invite_ends, i.revoked_at AS invite_revoked
         FROM invite_codes i JOIN groups g ON g.id = i.group_id WHERE i.code = ?`,
      )
      .bind(code),
  ]);
  const n = Number(tried!.results[0]?.n ?? 0);
  if (n >= INVITE_TRIES_PER_HOUR) throw tooMany();
  const g = found!.results[0] as (Group & { invite_ends: string; invite_revoked: string | null }) | undefined;
  // A stopped group is joined by nobody, and says nothing of itself.
  if (!g || g.suspended_at) {
    await db.batch([
      db.prepare("INSERT INTO invite_tries (account_id, at) VALUES (?, ?)").bind(accountId, at.toISOString()),
      db.prepare("DELETE FROM invite_tries WHERE at < ?").bind(new Date(at.getTime() - 86400_000).toISOString()),
    ]);
    throw new HttpError(404, "invite_wrong", "邀请码不对，请核对后再试");
  }
  if (g.invite_revoked || today(g, at) > g.invite_ends)
    throw new HttpError(410, "invite_expired", "这个邀请码已经过期，请向邀请你的人要一个新的");
  return g;
}
