import type { Env } from "./env";
import { requestMember } from "./googleAuth";

/*
 * A group has no address of its own that tells anything (Ke Li 2026-12-26: 「我们不给每一个群设定一个固定的
 * 一个网址」, 「你必须要加了群，你才能看到活动」). /g/<群号>/… answers only those of the group, signed in:
 * its members and whoever waits for its review. Everyone else gets, for every address under it, exactly
 * what a 群号 that is no group's gets, so that guessing 群号 finds neither groups nor their events.
 * People come in by an invite code (/j/<code>) or an event's share link (/e/<token>), both at the
 * website's root.
 *
 * At the address a group had as a website of its own (jays, sbbc) the address itself names the group:
 * there is nothing to hide of that, and no gate. Its events are still for its members only (routes/public.ts).
 */

/**
 * What is asked with a secret of its own and no sign-in: the 卡路里 Shortcut's upload, a payment email
 * handed on, the Owner's Google Sheet, and the app signing its page in. Answered by the group only when it
 * accepts the secret; refused, the answer is the one of no group.
 */
const KEYED = /^\/(api\/(calories\/[^/]+|relayed-email|auth\/app)|export\/[^/]+\/all\.json)$/;
/** 总入口 → a group: always goes on to the group's page, for a 群号 of no group too (hubOfNoGroup). */
const HUB = "/api/auth/hub";

/**
 * The answer to a request for a group under /g/: the group's own (`serve`) for those inside it, else
 * `unknown`, the answer of an address with no group.
 */
export async function gated(
  group: { request: Request; env: Env },
  serve: () => Promise<Response>,
  unknown: () => Promise<Response>,
): Promise<Response> {
  if (group.env.GROUP?.oldHost) return serve();
  const path = new URL(group.request.url).pathname;
  if (path === HUB && group.request.method === "GET") return serve();
  if (await requestMember(group.request, group.env)) return serve();
  if (!KEYED.test(path)) return unknown();
  const res = await serve();
  if (!res.ok) return unknown();
  if (path !== "/api/auth/app") return res;
  // Signed in now, as an account that is nobody of this group: the sign-in stands, the group stays unknown.
  const body = await res
    .clone()
    .json<{ member?: boolean }>()
    .catch(() => null);
  if (body?.member) return res;
  const none = await unknown();
  const answer = new Response(none.body, none);
  for (const cookie of res.headers.getSetCookie()) answer.headers.append("Set-Cookie", cookie);
  return answer;
}
