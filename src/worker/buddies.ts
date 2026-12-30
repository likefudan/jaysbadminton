import { BUDDY_DAYS, BUDDY_MAX, BUDDY_TIMES } from "../shared/rules";
import type { Buddy } from "../shared/types";
import { avatarUrls, FACE_COLUMNS, type FaceFields } from "./avatars";
import type { Env } from "./env";
import { PLAYED } from "./likes";

/**
 * 球友也来 (Ke Li 2026-12-30: 「都按图做,没报名也能看到」): of those signed up for a coming event, the few the
 * member played with most of late, for the event's card. Told before they sign up too, which is the
 * point of it; the whole list is still only for who is on it. Played with: both came to the same event
 * at least BUDDY_TIMES times in the last BUDDY_DAYS days. A friend brought by name is nobody's 球友.
 */
export async function buddiesAt(env: Env, memberId: string, eventIds: number[]): Promise<Map<number, Buddy[]>> {
  const found = new Map<number, Buddy[]>();
  if (eventIds.length === 0) return found;
  const at = new Date();
  const { results } = await env.DB.prepare(
    `WITH often AS (
       SELECT o.member_id AS id, COUNT(*) AS times
       FROM registrations r JOIN events p ON p.id = r.event_id
         JOIN registrations o ON o.event_id = r.event_id AND o.member_id != r.member_id
         JOIN members om ON om.id = o.member_id AND ${PLAYED("o", "om")}
       WHERE r.member_id = ?1 AND r.friend_index = 0 AND r.attended = 1
         AND p.status != 'cancelled' AND p.end_at <= ?2 AND p.end_at > ?3
       GROUP BY o.member_id HAVING COUNT(*) >= ${BUDDY_TIMES}
     )
     SELECT c.event_id, m.username AS name, ${FACE_COLUMNS("m")}
     FROM often JOIN registrations c ON c.member_id = often.id AND c.friend_index = 0
       JOIN members m ON m.id = often.id
     WHERE c.event_id IN (${eventIds.map((_, i) => `?${i + 4}`).join(",")})
     ORDER BY often.times DESC, m.username`,
  )
    .bind(memberId, at.toISOString(), new Date(at.getTime() - BUDDY_DAYS * 86_400_000).toISOString(), ...eventIds)
    .all<FaceFields & { event_id: number; name: string }>();
  const faces = await avatarUrls(env, results);
  results.forEach((r, i) => {
    const list = found.get(r.event_id) ?? [];
    if (list.length < BUDDY_MAX) found.set(r.event_id, [...list, { name: r.name, avatar: faces[i]! }]);
  });
  return found;
}
