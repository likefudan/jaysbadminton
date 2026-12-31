import { full } from "./base";
import { currentLang, tk } from "./i18n";
import { keepBoot, noteAnswer } from "./offline";

export class ApiError extends Error {
  constructor(
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

// Several parts of a page ask for the same thing as it opens (who is signed in, above all): one
// request answers them all. Only while it is on its way, so a reload still asks afresh; and never
// one that set off before a change was saved, which may answer with how things were.
const loading = new Map<string, Promise<unknown>>();

// The first answers arrive inside the page itself (src/worker/boot.ts), so the page draws without
// waiting to ask: good for the first few seconds, and until anything is saved.
const primed = new Map<string, unknown>();
try {
  const boot = typeof document === "undefined" ? null : document.getElementById("boot");
  if (boot?.textContent) {
    const answers = JSON.parse(boot.textContent) as Record<string, unknown>;
    for (const [path, data] of Object.entries(answers)) primed.set(path, data);
    keepBoot(answers);
  }
  setTimeout(() => primed.clear(), 5000);
  // A page brought back whole from the browser's page cache had its clock stopped: ask afresh.
  addEventListener("pageshow", (e) => e.persisted && primed.clear());
} catch {
  // A page without them asks as usual.
}

/**
 * The last answer to each question since the page loaded, for a page opened again to show at once
 * while it asks afresh (hooks.ts). Everything is forgotten when anything is
 * saved: what was kept may no longer be true, and a form must never open on it. It is then asked for
 * again (askAgainSoon).
 */
const kept = new Map<string, unknown>();
let saves = 0;

// Asked for before the page that shows it is there (ahead): that page's first question is answered by
// this request, on its way or back already, and only the first, so 再试一次 a moment later asks afresh.
const early = new Map<string, Promise<unknown>>();
const EARLY_FOR_MS = 10_000;
export const keptAnswer = <T>(path: string) => kept.get(path) as T | undefined;
/** Keeps an answer, unless something was saved since it was asked for (`since`: savesSoFar() then). */
export function keepAnswer(path: string, data: unknown, since: number) {
  if (since === saves) kept.set(path, data);
}
export const savesSoFar = () => saves;

/**
 * What was kept when something was saved is asked for again right after, quietly: the other tabs then
 * open at once on what is true now, instead of loading afresh after every 报名 or 点赞. A moment later
 * and once for a run of saves (several 点赞 in a row); a page that asks in the meantime is answered first.
 */
const again = new Set<string>();
let askingAgain: ReturnType<typeof setTimeout> | undefined;
function askAgainSoon() {
  clearTimeout(askingAgain);
  askingAgain = setTimeout(() => {
    const paths = [...again];
    again.clear();
    for (const path of paths) {
      if (kept.has(path)) continue;
      const since = saves;
      api(path).then(
        (data) => keepAnswer(path, data, since),
        () => {},
      );
    }
  }, 600);
}

/**
 * What a page does when the server wants more before it does what was asked (管理's PIN,
 * pages/ManagePin.tsx): given the error's code, true once that is settled, and the call is made again.
 */
let confirmer: ((code: string) => Promise<boolean>) | null = null;
export const setConfirmer = (f: typeof confirmer) => {
  confirmer = f;
};

export function api<T>(path: string, body?: unknown): Promise<T> {
  if (body !== undefined) {
    for (const had of kept.keys()) again.add(had);
    primed.clear();
    loading.clear();
    early.clear();
    kept.clear();
    saves++;
    return request<T>(path, body)
      .catch(async (e) => {
        // Once: what is still refused after that is told as it is.
        if (!confirmer || !(e instanceof ApiError) || !(await confirmer(e.code))) throw e;
        return request<T>(path, body);
      })
      .finally(() => {
        loading.clear();
        askAgainSoon();
      });
  }
  if (primed.has(path)) return Promise.resolve(primed.get(path) as T);
  const asked = early.get(path) as Promise<T> | undefined;
  if (asked) {
    // Every part of the page that asks as it opens, in this same turn; the next turn asks afresh.
    setTimeout(() => early.get(path) === asked && early.delete(path), 0);
    return asked;
  }
  let p = loading.get(path) as Promise<T> | undefined;
  if (!p) {
    const mine: Promise<T> = request<T>(path).finally(() => loading.get(path) === mine && loading.delete(path));
    p = mine;
    loading.set(path, p);
  }
  return p;
}

/**
 * Asks now for what a page not yet drawn will ask first, so its answer is on its way while the page
 * before it waits for its own (Rally: who is signed in, and their groups' events, side by side).
 * Quietly: a failure is the page's to show.
 */
export function ahead(path: string) {
  if (early.has(path) || primed.has(path)) return;
  const p = api(path);
  p.catch(() => {});
  early.set(path, p);
  setTimeout(() => early.get(path) === p && early.delete(path), EARLY_FOR_MS);
}

async function request<T>(path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(full(path), {
      method: body === undefined ? "GET" : "POST",
      // The language this page reads in, so errors come back in it (src/worker/errorText.ts).
      headers:
        body === undefined
          ? { "X-Lang": currentLang() }
          : { "Content-Type": "application/json", "X-Lang": currentLang() },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError("network", tk("网络连接失败，请检查网络后重试"));
  }
  if (body === undefined) noteAnswer(res);
  const data = (await res.json().catch(() => null)) as { error?: { code: string; message: string } } | null;
  // Cut off half-way (the page being left, a phone losing its network): no answer, not an empty one, which
  // the pages would read as theirs and break on.
  if (body === undefined && res.ok && data === null) {
    throw new ApiError("network", tk("网络连接失败，请检查网络后重试"));
  }
  if (!res.ok || data?.error) {
    throw new ApiError(
      data?.error?.code ?? "http",
      data?.error?.message ?? tk("请求失败（{status}）").replace("{status}", String(res.status)),
    );
  }
  return data as T;
}
