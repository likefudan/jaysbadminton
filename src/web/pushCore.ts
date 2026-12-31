import type { PushRemoved } from "../shared/types";
import { api } from "./api";
import { BASE, ownKey, SW_SCOPE } from "./base";
import { appPush } from "./native";

/** The browser's or app's push state, shared with Push.tsx so callers only load Push.tsx when needed. */
export type PushState = "loading" | "unsupported" | "ios-install" | "denied" | "off" | "other" | "on";

export const supported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

export async function current(): Promise<PushSubscription | null> {
  const reg = await navigator.serviceWorker.getRegistration(SW_SCOPE ?? "/");
  return (await reg?.pushManager.getSubscription()) ?? null;
}

const MEMBER = `${BASE}/push-member`;
/** Turned off by hand for this group (also under Rally's 我的 › 推送通知): not joined again quietly. */
const OFF_KEY = `${BASE}:push-off`;
export const turnedOff = () => {
  try {
    return localStorage.getItem(OFF_KEY) === "1";
  } catch {
    return true;
  }
};
export const setTurnedOff = (off: boolean) => {
  if (!BASE) return;
  try {
    if (off) localStorage.setItem(OFF_KEY, "1");
    else localStorage.removeItem(OFF_KEY);
  } catch {}
};

/**
 * Who turned push on in this browser. It tells one member's page from another's in the same browser (two
 * people signing in with Google on one computer): only the member who turned it on sees it as on and
 * keeps it in sync.
 */
export async function saveOwner(memberId: string) {
  try {
    await (await caches.open("push")).put(MEMBER, new Response(memberId));
  } catch {
    /* private mode: it can't be told who turned it on */
  }
}

export async function savedMember(): Promise<string | null> {
  try {
    return (await (await caches.open("push")).match(MEMBER))?.text() ?? null;
  } catch {
    return null;
  }
}

/** This group's member here is done with push. True when another group of this website still uses it. */
export async function dropOwner(all = false): Promise<boolean> {
  try {
    const cache = await caches.open("push");
    await cache.delete(MEMBER);
    const others = (await cache.keys()).filter((r) => r.url.endsWith("/push-member"));
    if (all) for (const r of others) await cache.delete(r);
    return others.length > 0;
  } catch {
    return false;
  }
}

/**
 * In the iPhone app push goes through the app (an FCM token, the same for every group's site):
 * which member of this site turned it on here, with the token they handed over. Per site, as
 * localStorage is.
 */
const APP_KEY = ownKey("app-push:");
/** In the app: another group of this website has push on here (kept by Rally's 我的 › 推送通知). */
export const siteAppPush = () => {
  try {
    return Object.keys(localStorage).some((k) => /^\/g\/[^:]+:app-push:/.test(k) && !k.startsWith(APP_KEY));
  } catch {
    return false;
  }
};
export const appSaved = {
  get(memberId: string): string | null {
    try {
      return localStorage.getItem(APP_KEY + memberId);
    } catch {
      return null;
    }
  },
  set(memberId: string, token: string | null) {
    try {
      if (token) localStorage.setItem(APP_KEY + memberId, token);
      else localStorage.removeItem(APP_KEY + memberId);
    } catch {}
  },
  all(): [string, string][] {
    try {
      return Object.keys(localStorage)
        .filter((k) => k.startsWith(APP_KEY))
        .map((k) => [k.slice(APP_KEY.length), localStorage.getItem(k) ?? ""]);
    } catch {
      return [];
    }
  },
};

/**
 * 退出 Google 登录: this browser stops getting the signed-in member's pushes. The browser's own
 * subscription is only dropped when it was theirs (not someone else's link page in this browser).
 */
export async function stopPush() {
  try {
    if (appPush()) {
      for (const [memberId, fcmToken] of appSaved.all()) {
        const { removed } = await api<PushRemoved>("/api/m/session/push/unsubscribe", { fcmToken });
        if (removed) appSaved.set(memberId, null);
      }
      return;
    }
    if (!supported()) return;
    const sub = await current();
    if (!sub) return;
    const { removed } = await api<PushRemoved>("/api/m/session/push/unsubscribe", {
      endpoint: sub.endpoint,
    }).catch((e) => {
      // Not a member of this group: another one may have turned it on.
      if (BASE) return { removed: false };
      throw e;
    });
    // Signing out is for every group of the website, whichever of them it is done in.
    const elsewhere = (await savedMember()) === null && (await dropOwner());
    if (!removed && !elsewhere) return;
    await dropOwner(true);
    await sub.unsubscribe();
  } catch {
    /* signing out still goes ahead */
  }
}

/**
 * What was found last time in this visit, by whose page it is ("" for the whole website): a tab gone back to
 * begins with it, and with the offer in its place, while it is looked up again.
 */
export const lastState = new Map<string, PushState>();

/**
 * Whether the offer to turn push on is known to show or not, for a page that waits for that (Together.tsx):
 * a member's own, which a group of the website never makes, or the whole website's.
 */
export const offerKnown = (who = ""): boolean => (!!who && !!BASE) || lastState.has(who);
