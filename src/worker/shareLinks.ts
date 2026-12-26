import { SHARE_LENGTH } from "../shared/invite";
import { now } from "./db";
import { randomCode } from "./invites";

/*
 * The share links of one group's events, as the directory keeps them (migrations-directory/
 * 0025_event_shares.sql). A group's own code reaches only its own links, through this (groupEnv.ts):
 * the directory itself is the website's.
 */
export interface ShareLinks {
  /** The event's token, made now if there is none; null where whoever runs it ended the link. */
  token(eventId: number, endsAt: string): Promise<string | null>;
  /** Whether the event's link was ended. */
  ended(eventId: number): Promise<boolean>;
  /** 让分享链接失效, or sharing allowed again: the old link stays dead and the next asked for is new. */
  setEnded(eventId: number, endsAt: string, ended: boolean): Promise<void>;
}

export const shareLinksOf = (db: D1Database, groupId: string): ShareLinks => ({
  async token(eventId, endsAt) {
    for (let tries = 0; ; tries++) {
      const row = await db
        .prepare("SELECT token, ended_at, ends_at FROM event_shares WHERE group_id = ? AND event_id = ?")
        .bind(groupId, eventId)
        .first<{ token: string; ended_at: string | null; ends_at: string }>();
      if (row?.ended_at) return null;
      if (row) {
        // The event was moved: the row is tidied by when it ends now.
        if (row.ends_at !== endsAt)
          await db.prepare("UPDATE event_shares SET ends_at = ? WHERE token = ?").bind(endsAt, row.token).run();
        return row.token;
      }
      if (tries > 4) throw new Error("no free share token");
      await db
        .prepare(
          `INSERT INTO event_shares (token, group_id, event_id, ends_at, made_at) VALUES (?, ?, ?, ?, ?)
           ON CONFLICT DO NOTHING`,
        )
        .bind(randomCode(SHARE_LENGTH), groupId, eventId, endsAt, now())
        .run();
    }
  },
  async ended(eventId) {
    const at = await db
      .prepare("SELECT ended_at FROM event_shares WHERE group_id = ? AND event_id = ?")
      .bind(groupId, eventId)
      .first<string | null>("ended_at");
    return !!at;
  },
  async setEnded(eventId, endsAt, ended) {
    if (!ended) {
      await db
        .prepare("DELETE FROM event_shares WHERE group_id = ? AND event_id = ? AND ended_at IS NOT NULL")
        .bind(groupId, eventId)
        .run();
      return;
    }
    await db
      .prepare(
        `INSERT INTO event_shares (token, group_id, event_id, ends_at, made_at, ended_at) VALUES (?1, ?2, ?3, ?4, ?5, ?5)
         ON CONFLICT (group_id, event_id) DO UPDATE SET ended_at = COALESCE(event_shares.ended_at, excluded.ended_at)`,
      )
      .bind(randomCode(SHARE_LENGTH), groupId, eventId, endsAt, now())
      .run();
  },
});
