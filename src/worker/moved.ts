import type { Env } from "./env";
import { getSettings } from "./db";
import { errorText, requestLang } from "./errorText";

/*
 * A website that ran one group and moves to /g/<slug> on the website of all groups (scripts/move-group.mjs,
 * which writes these settings into its database):
 * - moved_to = "closing": while its data is copied nothing may be changed here any more.
 * - moved_to = "https://…/g/<slug>": it lives there. Every page leads to the same page there, and a
 *   payment email still sent to this website is handed on, with relay_key to show who hands it on.
 * Taking the setting away opens the website again, as it was when it was closed.
 */

const KNOWN_MS = 15_000;
const known = new WeakMap<D1Database, { to: string | null; until: number }>();
const NEW_HOME = /^https:\/\/[a-z0-9.-]+\/g\/[a-z0-9-]{1,40}$/;

/** "closing", its new address, or null. */
export async function movedTo(env: Env, fresh = false): Promise<string | null> {
  if (env.GROUP || env.DIRECTORY) return null;
  const hit = known.get(env.DB);
  if (!fresh && hit && hit.until > Date.now()) return hit.to;
  let v: string | undefined;
  try {
    v = (await getSettings(env.DB, ["moved_to"])).moved_to;
  } catch (err) {
    // The database doesn't answer: the website's own code says so better than this.
    console.error("asking whether this website moved failed:", err);
    return null;
  }
  const to = v && (v === "closing" || NEW_HOME.test(v)) ? v : null;
  known.set(env.DB, { to, until: Date.now() + KNOWN_MS });
  return to;
}

/** Still answered here after the move: what proves this Worker runs, and what lets apps open its links. */
const STAYS = /^\/(api\/health$|\.well-known\/|robots\.txt$)/;

/** What a website that is moving or has moved answers instead of its app, or null to go on as usual. */
export function movedAnswer(request: Request, to: string): Response | null {
  const url = new URL(request.url);
  const say = (status: number, code: string, message: string) =>
    Response.json(
      { error: { code, message: errorText(requestLang(request.headers.get("X-Lang") ?? undefined), message) } },
      { status, headers: { "Cache-Control": "no-store" } },
    );
  const read = request.method === "GET" || request.method === "HEAD";
  if (STAYS.test(url.pathname)) return null;
  if (to === "closing") return read ? null : say(503, "moving", "正在搬到新网址，请几分钟后再试");
  // Not kept by browsers: the move can still be undone.
  if (read && !url.pathname.startsWith("/api/"))
    return new Response(null, {
      status: 302,
      headers: { Location: to + url.pathname + url.search, "Cache-Control": "no-store" },
    });
  return say(410, "moved", "这个群已经搬到新网址，请重新打开页面");
}

const WAIT_MS = 10_000;
const WAITS = 60;

/** Where an email that came to this website goes: null for here. One that comes during the move waits for it. */
export async function mailMovedTo(env: Env, wait = WAIT_MS): Promise<string | null> {
  let to = await movedTo(env, true);
  for (let i = 0; to === "closing" && i < WAITS; i++) {
    await new Promise((resolve) => setTimeout(resolve, wait));
    to = await movedTo(env, true);
  }
  return to === "closing" ? null : to;
}

export async function relayEmail(env: Env, to: string, raw: Uint8Array): Promise<void> {
  const { relay_key: key } = await getSettings(env.DB, ["relay_key"]);
  const res = await fetch(`${to}/api/relayed-email`, {
    method: "POST",
    headers: { "X-Relay-Key": key ?? "", "Content-Type": "message/rfc822" },
    body: raw,
  });
  await res.body?.cancel();
  if (!res.ok) throw new Error(`handing an email on to the group's new address failed: HTTP ${res.status}`);
}
