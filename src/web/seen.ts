import { full } from "./base";

/*
 * What the page tells the server so that trouble on one kind of phone shows (Ke Li 2026-12-29): that the
 * app started (管理 › 系统和浏览器, 「没跑起来」), that an event's page opened, and that the event then showed
 * (the event's 「系统」 card). The server keeps a number per kind of system and nothing of who; that each
 * browser counts once is remembered here, in the browser. Never in the way of the page: all of it may fail.
 */
const RAN = "ran-day";
const EVENTS = "seen-events";
const KEPT = 40;

const say = (path: string, body: unknown) =>
  fetch(full(path), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    // Read to its end, so that nothing of the request is left hanging in the browser.
  }).then((res) => res.text().then(() => res.ok));

/** Once a day: the app is up and has drawn. The day is the server's (UTC), as in its cookie. */
export function ranToday(): void {
  try {
    const day = new Date().toISOString().slice(0, 10);
    if (localStorage.getItem(RAN) === day) return;
    void say("/api/public/ran", {})
      .then((ok) => ok && localStorage.setItem(RAN, day))
      .catch(() => {});
  } catch {
    // No storage (a private window of an old browser): not counted.
  }
}

export type SeenStage = "opened" | "shown";

/** Once per event and browser: its page opened; the event showed. */
export function eventSeen(code: string, stage: SeenStage): void {
  try {
    const seen = JSON.parse(localStorage.getItem(EVENTS) ?? "{}") as Record<string, SeenStage[]>;
    if (seen[code]?.includes(stage)) return;
    void say(`/api/public/events/${encodeURIComponent(code)}/seen`, { stage })
      .then((ok) => {
        if (!ok) return;
        // Read again: the other stage may have been written meanwhile.
        const now = JSON.parse(localStorage.getItem(EVENTS) ?? "{}") as Record<string, SeenStage[]>;
        now[code] = [...(now[code] ?? []), stage];
        const codes = Object.keys(now);
        for (const old of codes.slice(0, Math.max(0, codes.length - KEPT))) delete now[old];
        localStorage.setItem(EVENTS, JSON.stringify(now));
      })
      .catch(() => {});
  } catch {
    // As above.
  }
}
