import { useEffect, useState } from "preact/hooks";
import { ApiError, api, keepAnswer, keptAnswer, savesSoFar } from "./api";
import { standalone } from "./Install";
import { lastAnswer } from "./offline";

export type Loaded<T> =
  | { state: "loading" }
  /** `path`: what was asked for, so a page can tell a result from before it changed the path. */
  | { state: "error"; message: string; code: string; path?: string }
  | { state: "ok"; data: T; path?: string };

/**
 * Every page's data loads once, so a page left open (above all the app on the home screen, which
 * has no reload and stays open for days) would keep showing old sign-ups. refreshAll() loads it
 * all again in place: on coming back to the page after a while, and on 下拉刷新.
 */
const refreshers = new Set<() => void>();
let inflight = 0;
const watchers = new Set<(busy: boolean) => void>();
function settle(delta: number) {
  inflight += delta;
  for (const f of watchers) f(inflight > 0);
}
export function refreshAll() {
  for (const f of refreshers) f();
}
/** For data a page loads by itself, not through useApi: `f` is called at each refreshAll(). Returns how to stop. */
export function onRefresh(f: () => void) {
  refreshers.add(f);
  return () => {
    refreshers.delete(f);
  };
}
/** Whether a refreshAll() is still loading, for the 下拉刷新 indicator. */
export function onRefreshing(f: (busy: boolean) => void) {
  watchers.add(f);
  return () => {
    watchers.delete(f);
  };
}

const STALE_AFTER_MS = 30_000;
if (typeof document !== "undefined") {
  let hiddenAt = 0;
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) hiddenAt = Date.now();
    else if (hiddenAt && Date.now() - hiddenAt > STALE_AFTER_MS) refreshAll();
  });
  // Back/forward restored from the browser's page cache.
  addEventListener("pageshow", (e) => e.persisted && refreshAll());
  // The network is back: what was shown from before it went (sw.js) gives way to what is true now.
  addEventListener("online", refreshAll);
}

/**
 * A page opened again, above all a tab gone back to, shows what it showed last time at once, as an
 * app does, and puts the fresh answer in its place when it differs (Ke Li 2026-12-15: the tabs
 * felt like a web page loading; first in the new look only, then in both looks, website and app,
 * since the old one is what the groups' own sites still show). Only a member's own pages and the
 * public ones: the 管理页's forms open on what is true now, never on what was kept.
 */
const keeps = (path: string) => !!path && !path.startsWith("/api/admin");
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Asks ahead of time, so the first visit to a tab has its answer too. Quietly: a failure waits for the page. */
export function warm(paths: string[]) {
  for (const path of paths) {
    if (!keeps(path) || keptAnswer(path) !== undefined) continue;
    const since = savesSoFar();
    api(path).then(
      (data) => keepAnswer(path, data, since),
      () => {},
    );
  }
}

/** What the member's tabs show (活动, 排行榜, 我的; 今天 in the new look). */
export const TAB_DATA = ["me", "events", "profile", "stats", "calories", "year"]
  .map((p) => `/api/m/session/${p}`)
  .concat("/api/public/home");

export function useApi<T>(path: string): [Loaded<T>, () => void] {
  const [result, setResult] = useState<Loaded<T>>(() => {
    const data = keeps(path) ? keptAnswer<T>(path) : undefined;
    return data === undefined ? { state: "loading" } : { state: "ok", data, path };
  });
  // quiet: a refreshAll(), which keeps what's shown if it fails or nothing changed.
  const [tick, setTick] = useState({ n: 0, quiet: false });
  useEffect(() => {
    const refresh = () => setTick((t) => ({ n: t.n + 1, quiet: true }));
    refreshers.add(refresh);
    return () => {
      refreshers.delete(refresh);
    };
  }, []);
  useEffect(() => {
    // No path: nothing to load (a page that may not ask, such as an organizer's 出勤统计).
    if (!path) return;
    let alive = true;
    const quiet = tick.quiet;
    if (quiet) settle(1);
    // The app on the home screen shows the last answer at once (as apps do), then the fresh one.
    else if (standalone())
      void lastAnswer<T>(path).then(
        (data) =>
          data !== undefined && alive && setResult((r) => (r.state === "loading" ? { state: "ok", data, path } : r)),
      );
    const since = savesSoFar();
    const kept = keeps(path);
    api<T>(path)
      .then((data) => {
        if (kept) keepAnswer(path, data, since);
        if (alive)
          setResult((r) =>
            (quiet || kept) && r.state === "ok" && r.path === path && same(r.data, data)
              ? r
              : { state: "ok", data, path },
          );
      })
      .catch(
        (e: Error) =>
          alive &&
          setResult((r) =>
            (quiet || kept) && r.state === "ok"
              ? r
              : { state: "error", message: e.message, code: e instanceof ApiError ? e.code : "", path },
          ),
      )
      .finally(() => quiet && settle(-1));
    return () => {
      alive = false;
    };
  }, [path, tick]);
  return [result, () => setTick((t) => ({ n: t.n + 1, quiet: false }))];
}

/** Who this browser is, by its Google session: a member, an applicant waiting for approval, or nobody yet. */
export function useMemberSession(): "loading" | "none" | "pending" | "member" {
  const [session] = useApi<{ signedIn: boolean; hasMember: boolean; pending: boolean }>("/api/auth/session");
  if (session.state === "loading") return "loading";
  if (session.state === "error" || !session.data.signedIn) return "none";
  return session.data.hasMember ? "member" : session.data.pending ? "pending" : "none";
}

/**
 * A screen wide enough for two columns side by side: an unfolded foldable (iPhone Duo's inner
 * screen), a phone turned sideways (Ke Li 2026-11-11: 16 Pro Max sideways too), a tablet or a
 * computer. Keep in step with the same query in styles.css.
 */
export const WIDE_QUERY = "(min-width: 800px)";

export function useWide(): boolean {
  return useMedia(WIDE_QUERY);
}

/**
 * A screen too low for a big heading: a phone on its side (430 high on a 16 Pro Max, less with
 * Safari's bars). Keep in step with the same query in styles.css.
 */
export const SHORT_QUERY = "(max-height: 500px) and (orientation: landscape)";

export function useShort(): boolean {
  return useMedia(SHORT_QUERY);
}

function useMedia(q: string): boolean {
  const [on, setOn] = useState(() => typeof matchMedia === "function" && matchMedia(q).matches);
  useEffect(() => {
    if (typeof matchMedia !== "function") return;
    const query = matchMedia(q);
    const update = () => setOn(query.matches);
    update();
    query.addEventListener("change", update);
    // Also on resize: a home-screen app opened with the phone already sideways may skip "change".
    addEventListener("resize", update);
    return () => {
      query.removeEventListener("change", update);
      removeEventListener("resize", update);
    };
  }, [q]);
  return on;
}
