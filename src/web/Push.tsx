import { useEffect, useLayoutEffect, useState } from "preact/hooks";
import { api } from "./api";
import { BASE, ownKey, SITE_SW_SCOPE, SW_SCOPE } from "./base";
import { Card, SettingRow, useAction } from "./components";
import { isIos, standalone } from "./Install";
import { t } from "./i18n";
import { appPush, appPushPermission, appPushToken, capApp } from "./native";
import { PUSH_KINDS, type PushKind } from "../shared/pushKinds";

/**
 * 推送通知: a new event opening for sign-up and their own bill, sent to this browser (sw.js shows
 * them). Each browser is turned on separately; nothing is registered until the member asks.
 */
type PushState = "loading" | "unsupported" | "ios-install" | "denied" | "off" | "other" | "on";

const supported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

function keyBytes(b64url: string): Uint8Array<ArrayBuffer> {
  const s = atob(b64url.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}

function sameKey(sub: PushSubscription, publicKey: string): boolean {
  const key = sub.options.applicationServerKey;
  if (!key) return true;
  const a = new Uint8Array(key);
  const b = keyBytes(publicKey);
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

async function current(): Promise<PushSubscription | null> {
  const reg = await navigator.serviceWorker.getRegistration(SW_SCOPE ?? "/");
  return (await reg?.pushManager.getSubscription()) ?? null;
}

const MEMBER = `${BASE}/push-member`;
/** Turned off by hand for this group (also under Rally's 我的 › 推送通知): not joined again quietly. */
const OFF_KEY = `${BASE}:push-off`;
const turnedOff = () => {
  try {
    return localStorage.getItem(OFF_KEY) === "1";
  } catch {
    return true;
  }
};
const setTurnedOff = (off: boolean) => {
  if (!BASE) return;
  try {
    if (off) localStorage.setItem(OFF_KEY, "1");
    else localStorage.removeItem(OFF_KEY);
  } catch {}
};

/**
 * Who turned push on in this browser, and their page: the link page, or /me with Google. sw.js
 * opens the page on a tap. The member id tells one member's page from another's in the same
 * browser (the Owner looking at someone's link, or two people signing in with Google on one
 * computer): only the member who turned it on sees it as on and keeps it in sync.
 */
async function saveOwner(home: string, memberId: string) {
  try {
    const cache = await caches.open("push");
    // One page to open, but a member in each group: a group's pushes name the group's own pages.
    if (!BASE) await cache.put("/push-home", new Response(home));
    await cache.put(MEMBER, new Response(memberId));
  } catch {
    /* private mode: notifications open the event page instead */
  }
}

async function savedMember(): Promise<string | null> {
  try {
    return (await (await caches.open("push")).match(MEMBER))?.text() ?? null;
  } catch {
    return null;
  }
}

/** This group's member here is done with push. True when another group of this website still uses it. */
async function dropOwner(all = false): Promise<boolean> {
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
 * When this browser last checked in, at most hourly (localStorage, as an app on the home screen
 * keeps one session for days); quietly nothing where storage is blocked.
 */
const SYNC_EVERY_MS = 3600_000;
const synced = {
  recently(key: string) {
    try {
      return Date.now() - Number(localStorage.getItem(key) ?? 0) < SYNC_EVERY_MS;
    } catch {
      return false;
    }
  },
  mark(key: string) {
    try {
      localStorage.setItem(key, String(Date.now()));
    } catch {}
  },
};

/**
 * In the iPhone app push goes through the app (an FCM token, the same for every group's site):
 * which member of this site turned it on here, with the token they handed over. Per site, as
 * localStorage is.
 */
const APP_KEY = ownKey("app-push:");
/** In the app: another group of this website has push on here (kept by Rally's 我的 › 推送通知). */
const siteAppPush = () => {
  try {
    return Object.keys(localStorage).some((k) => /^\/g\/[^:]+:app-push:/.test(k) && !k.startsWith(APP_KEY));
  } catch {
    return false;
  }
};
const appSaved = {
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
        const { removed } = await api<{ removed: boolean }>("/api/m/session/push/unsubscribe", { fcmToken });
        if (removed) appSaved.set(memberId, null);
      }
      return;
    }
    if (!supported()) return;
    const sub = await current();
    if (!sub) return;
    const { removed } = await api<{ removed: boolean }>("/api/m/session/push/unsubscribe", {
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

/** What the server answers to 发送测试通知 (src/worker/push.ts pushTest). */
type Tested = { result: "sent" | "none" | "gone" | "refused" | "failed"; status?: number };
/** What the page says of it. */
export type TestNote = { ok: boolean; text: string };

const noteOf = (told: Tested): TestNote =>
  told.result === "sent"
    ? {
        ok: true,
        text: t("已发出，几秒内会收到。没收到的话，请看看手机的通知设置：有没有允许通知，是不是开着专注模式。"),
      }
    : told.result === "gone" || told.result === "none"
      ? { ok: false, text: t("这台设备的推送已经失效，请重新开启。") }
      : {
          ok: false,
          text: t("推送服务没有接受这条通知（代码 {code}）。请关闭推送再重新开启；还不行的话，把这个代码告诉管理员。", {
            code: told.status ?? "—",
          }),
        };

/**
 * While notifications are refused: asks the phone again every other second on screen, and counts up
 * once they no longer are, so the page looks again by itself. Android's Chrome copies an installed
 * app's setting over only when the app starts, some seconds after the page: a single look on
 * opening or coming back would still find the old answer.
 */
function useAllowedAgain(denied: boolean): number {
  const [times, setTimes] = useState(0);
  useEffect(() => {
    if (!denied) return;
    const timer = setInterval(async () => {
      if (document.visibilityState !== "visible") return;
      const now = appPush() ? await appPushPermission(false).catch(() => "denied") : Notification.permission;
      if (now !== "denied") setTimes((n) => n + 1);
    }, 2000);
    return () => clearInterval(timer);
  }, [denied]);
  return times;
}

/** Notifications are refused on this device: where to allow them, for how this page is opened. */
export function PushDenied() {
  const ua = navigator.userAgent;
  const text = isIos()
    ? capApp()
      ? t("你之前关掉了 App 的通知。请在 iPhone 设置 › 通知 › Badminton Rally 里允许通知。")
      : t("通知被关掉了。请在 iPhone 设置 › 通知里找到这个 App，允许通知。")
    : /Android/.test(ua)
      ? standalone()
        ? t("通知被关掉了。长按桌面上的图标 › 应用信息 › 通知，打开后，把这个 App 完全关掉再重新打开。")
        : /SamsungBrowser/.test(ua)
          ? t("通知被关掉了。请在三星浏览器的设置里找到「通知」，允许 {site}。", { site: location.host })
          : t("通知被关掉了。点网址左边的图标 › 权限 › 通知，选「允许」。")
      : t("通知被关掉了。请在浏览器的网站设置里允许通知。");
  return <p class="hint">{text}</p>;
}

/**
 * What was found last time in this visit, by whose page it is ("" for the whole website): a tab gone back to
 * begins with it, and with the offer in its place, while it is looked up again.
 */
const lastState = new Map<string, PushState>();
let lastGroups: PushGroup[] | null = null;
/**
 * Whether the offer to turn push on is known to show or not, for a page that waits for that (Together.tsx):
 * a member's own, which a group of the website never makes, or the whole website's.
 */
export const offerKnown = (who = ""): boolean => (!!who && !!BASE) || lastState.has(who);

/** This browser's state, and turning it on or off for the member whose page this is. */
export function usePush(base: string, home: string, memberId: string) {
  const [state, setState] = useState<PushState>(() => lastState.get(memberId) ?? "loading");
  useEffect(() => {
    if (state !== "loading") lastState.set(memberId, state);
  }, [state, memberId]);
  const action = useAction();
  const again = useAllowedAgain(state === "denied");
  useEffect(() => {
    let alive = true;
    (async (): Promise<PushState> => {
      if (appPush()) {
        const permission = await appPushPermission(false);
        if (permission === "denied") return "denied";
        let saved = appSaved.get(memberId);
        // The website's push is on in this app (Rally's 我的 › 推送通知) and this group, joined
        // since, was not turned off there: it gets them too, as in a browser below.
        if (permission === "granted" && !saved && BASE && base === "/api/m/session" && !turnedOff() && siteAppPush()) {
          try {
            const fcmToken = await appPushToken();
            await api(`${base}/push/subscribe`, { fcmToken });
            appSaved.set(memberId, fcmToken);
            saved = fcmToken;
          } catch {
            /* offline or a hiccup: try again next visit */
          }
        }
        if (permission !== "granted" || !saved) return "off";
        // At most hourly: the token may have changed, or the server dropped it (a link reset).
        const key = ownKey(`push-synced:${memberId}:app`);
        if (!synced.recently(key)) {
          try {
            const fcmToken = await appPushToken();
            await api(`${base}/push/subscribe`, { fcmToken });
            appSaved.set(memberId, fcmToken);
            synced.mark(key);
          } catch {
            /* offline or a hiccup: try again next visit */
          }
        }
        return "on";
      }
      // iPhone and iPad only offer push to the site added to the home screen and opened from there.
      if (isIos() && !standalone()) return "ios-install";
      if (!supported()) return "unsupported";
      if (Notification.permission === "denied") return "denied";
      const sub = await current();
      if (!sub) return "off";
      // The website's push is on in this browser (Rally's 我的 › 推送通知) and this group, joined
      // since, was not turned off there: it gets them too.
      if (BASE && base === "/api/m/session" && (await savedMember()) === null && !turnedOff()) {
        try {
          const { publicKey } = await api<{ publicKey: string }>(`${base}/push`);
          if (sameKey(sub, publicKey)) {
            await api(`${base}/push/subscribe`, sub.toJSON());
            await saveOwner(home, memberId);
            return "on";
          }
        } catch {
          /* offline or a hiccup: the page offers it as before */
        }
      }
      // Turned on by another member in this browser (or we can't tell: storage is blocked).
      if ((await savedMember()) !== memberId) return "other";
      // At most hourly: made for the site's current key (a reset makes a new one), the server still
      // has it (a link reset drops it), and a tap opens this page (their current link).
      // (Keyed by the page too: a new link means the old one's subscription was dropped.)
      const key = ownKey(`push-synced:${memberId}:${home}:${sub.endpoint}`);
      if (!synced.recently(key)) {
        try {
          const { publicKey } = await api<{ publicKey: string }>(`${base}/push`);
          if (!sameKey(sub, publicKey)) {
            await sub.unsubscribe();
            return "off";
          }
          await api(`${base}/push/subscribe`, sub.toJSON());
          await saveOwner(home, memberId);
          synced.mark(key);
        } catch {
          /* offline or a hiccup: try again next visit */
        }
      }
      return "on";
    })()
      .catch((): PushState => "unsupported")
      .then((s) => alive && setState(s));
    return () => {
      alive = false;
    };
  }, [base, home, memberId, again]);

  const enable = () =>
    action.run(async () => {
      if (appPush()) {
        const permission = await appPushPermission(true);
        if (permission !== "granted") {
          setState(permission === "denied" ? "denied" : "off");
          return;
        }
        const fcmToken = await appPushToken();
        await api(`${base}/push/subscribe`, { fcmToken, welcome: true });
        appSaved.set(memberId, fcmToken);
        setState("on");
        return;
      }
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setState(permission === "denied" ? "denied" : "off");
        return;
      }
      const reg = await navigator.serviceWorker.register("/sw.js", { scope: SW_SCOPE ?? "/" });
      await navigator.serviceWorker.ready;
      const { publicKey } = await api<{ publicKey: string }>(`${base}/push`);
      // One already here (改为推送给我) moves over as it is; one made for another key can't be reused.
      let sub = await reg.pushManager.getSubscription();
      if (sub && !sameKey(sub, publicKey)) {
        await sub.unsubscribe();
        sub = null;
      }
      sub ??= await reg.pushManager
        .subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) })
        .catch(() => {
          throw new Error(t("这个浏览器没能开启推送，请换个浏览器再试"));
        });
      try {
        await api(`${base}/push/subscribe`, { ...sub.toJSON(), welcome: true });
      } catch (e) {
        // Not on the server: don't leave the browser looking subscribed.
        await sub.unsubscribe().catch(() => {});
        throw e;
      }
      await saveOwner(home, memberId);
      setTurnedOff(false);
      setState("on");
    });

  const disable = () =>
    action.run(async () => {
      const fcmToken = appPush() ? appSaved.get(memberId) : null;
      if (fcmToken) {
        await api(`${base}/push/unsubscribe`, { fcmToken });
        appSaved.set(memberId, null);
        setState("off");
        return;
      }
      const sub = await current();
      if (sub) {
        await api(`${base}/push/unsubscribe`, { endpoint: sub.endpoint });
        // The browser has one subscription for the website, which its other groups may be using.
        if (!(await dropOwner())) await sub.unsubscribe();
      }
      setTurnedOff(true);
      setState("off");
    });

  /**
   * 发送测试通知: one push to this browser or app. Where the server has lost it (it looked on here), it
   * is handed over again first; where the push service says it is gone, it is dropped here too.
   */
  const [note, setNote] = useState<TestNote | null>(null);
  const test = () =>
    action.run(async () => {
      setNote(null);
      const fcmToken = appPush() ? appSaved.get(memberId) : null;
      const sub = fcmToken ? null : await current();
      const body = fcmToken ? { fcmToken } : sub ? (sub.toJSON() as Record<string, unknown>) : null;
      if (!body) {
        setState("off");
        setNote(noteOf({ result: "none" }));
        return;
      }
      let told = await api<Tested>(`${base}/push/test`, body);
      if (told.result === "none") {
        await api(`${base}/push/subscribe`, body);
        told = await api<Tested>(`${base}/push/test`, body);
      }
      if (told.result === "gone" || told.result === "none") {
        if (fcmToken) appSaved.set(memberId, null);
        else if (sub && !(await dropOwner())) await sub.unsubscribe().catch(() => {});
        setState("off");
      }
      setNote(noteOf(told));
    });

  return { state, enable, disable, test, note, busy: action.busy, error: action.error };
}

/** 个人信息 → 推送通知: a row saying whether it's on here, opening the switch and what it does. */
export function PushRow(props: { base: string; home: string; memberId: string; label?: string }) {
  const push = usePush(props.base, props.home, props.memberId);
  // The row is there from the start; what it says comes once it is known, so the ones below it stay put.
  const loading = push.state === "loading";
  const value = loading
    ? undefined
    : push.state === "on"
      ? t("已开启")
      : push.state === "denied"
        ? t("已拒绝")
        : push.state === "unsupported"
          ? t("不支持")
          : t("未开启");
  return (
    <SettingRow
      icon={<BellIcon />}
      label={props.label ?? t("推送通知")}
      value={value}
      panel={() => (
        <>
          <p>{t("新活动、报名变动、账单出来时通知你。")}</p>
          {loading && <p class="muted">{t("加载中…")}</p>}
          {push.state === "ios-install" && (
            <p class="hint">
              {t(
                "iPhone / iPad 需要先把网站添加到主屏幕（见上面的「添加到主屏幕」），然后从主屏幕的图标打开，再回到这里开启。",
              )}
            </p>
          )}
          {push.state === "unsupported" && (
            <p class="hint">
              {t("这个浏览器不支持推送通知（比如微信里打开的网页）。请用 Chrome、Safari 或 Edge 打开。")}
            </p>
          )}
          {push.state === "denied" && <PushDenied />}
          {push.state === "other" && (
            <p class="hint">
              {t("这台设备的推送可能是别的成员开启的。改成推送给你以后，对方在这台设备上就收不到了。")}
            </p>
          )}
          {(push.state === "off" || push.state === "other") && (
            <button type="button" class="button block" disabled={push.busy} onClick={push.enable}>
              {push.busy ? t("开启中…") : push.state === "other" ? t("改为推送给我") : t("开启推送")}
            </button>
          )}
          {push.state === "on" && (
            <>
              <button type="button" class="button block" disabled={push.busy} onClick={push.test}>
                {t("发送测试通知")}
              </button>
              <button type="button" class="button secondary block" disabled={push.busy} onClick={push.disable}>
                {t("关闭推送")}
              </button>
              <PushKinds base={props.base} />
            </>
          )}
          {push.note && (
            <p class={push.note.ok ? "hint" : "error"} role="status">
              {push.note.text}
            </p>
          )}
          {push.error && <p class="error">{push.error}</p>}
        </>
      )}
    />
  );
}

/**
 * 接收哪些通知 (Ke Li 2026-12-29): one switch per kind of push this member's role gets in this group
 * (src/shared/pushKinds.ts), all on until they turn one off. Kept with the member, so every device
 * of theirs follows.
 */
function PushKinds(props: { base: string }) {
  const [kinds, setKinds] = useState<{ id: PushKind; on: boolean }[] | null>(null);
  const action = useAction();
  useEffect(() => {
    let alive = true;
    api<{ kinds?: { id: PushKind; on: boolean }[] }>(`${props.base}/push`)
      .then((a) => alive && setKinds(a.kinds ?? []))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [props.base]);
  if (!kinds?.length) return null;
  const set = (kind: PushKind, on: boolean) =>
    action.run(async () => {
      const told = await api<{ kinds?: { id: PushKind; on: boolean }[] }>(`${props.base}/push/kinds`, { kind, on });
      if (told.kinds) setKinds(told.kinds);
    });
  return (
    <div class="push-kinds">
      <h3>{t("接收哪些通知")}</h3>
      <PushKindList kinds={kinds} busy={action.busy} onSet={set} />
      {action.error && <p class="error">{action.error}</p>}
    </div>
  );
}

export type KindChoice = { id: PushKind; on: boolean };

/** The switches themselves, one per kind, as a group's own row and Rally's 推送通知 both show them. */
export function PushKindList(props: {
  kinds: KindChoice[];
  busy: boolean;
  onSet: (kind: PushKind, on: boolean) => void;
}) {
  return (
    <>
      {props.kinds.map((k) => {
        const kind = PUSH_KINDS.find((x) => x.id === k.id);
        if (!kind) return null;
        return (
          <label class="switch-card plain" key={k.id}>
            <span>
              <strong>{t(kind.label)}</strong>
              <small>{t(kind.sub)}</small>
            </span>
            <input
              type="checkbox"
              role="switch"
              aria-checked={k.on}
              checked={k.on}
              disabled={props.busy}
              onChange={() => props.onSet(k.id, !k.on)}
            />
          </label>
        );
      })}
    </>
  );
}

const BellIcon = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
    <path d="M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20a2 2 0 0 0 4 0" />
  </svg>
);

const DISMISSED = "push-prompt-dismissed";

/** 我的活动: a one-time offer to turn push on, until they do or say no. */
export function PushPrompt(props: { base: string; home: string; memberId: string; onKnown?: () => void }) {
  const push = usePush(props.base, props.home, props.memberId);
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem(DISMISSED) === "1";
    } catch {
      return false;
    }
  });
  // The iPhone app's web view has no Notification at all: there the app asks for permission itself.
  const decided = typeof Notification !== "undefined" && Notification.permission !== "default";
  const known = !!BASE || dismissed || decided || push.state !== "loading";
  useLayoutEffect(() => {
    if (known) props.onKnown?.();
  }, [known]);
  // A group of the website: asked once on Rally's 群组 page for every group (SitePushPrompt), not
  // again in each group (Ke Li 2026-12-25). The hook above still joins this group to push that is on.
  if (BASE || dismissed || push.state !== "off" || decided) return null;
  function dismiss() {
    try {
      localStorage.setItem(DISMISSED, "1");
    } catch {
      /* private mode: just hidden for now */
    }
    setDismissed(true);
  }
  return (
    <Card>
      <p>{t("开启推送，新活动开始报名、账单出来时第一时间知道。")}</p>
      <div class="push-actions">
        <button type="button" class="button" disabled={push.busy} onClick={push.enable}>
          {push.busy ? t("开启中…") : t("开启推送")}
        </button>
        <button type="button" class="button secondary" onClick={dismiss}>
          {t("不用了")}
        </button>
      </div>
      {push.error && <p class="error">{push.error}</p>}
    </Card>
  );
}

// ---- Rally's 我的 › 推送通知: one switch for the website, and one per group (Ke Li 2026-12-24) ----

/** A group this account is a member of, and whether this browser or app gets its pushes. */
export interface PushGroup {
  slug: string;
  name: string;
  memberId: string;
  on: boolean;
  /** The kinds of push their role gets there, and which they want (pushKinds.ts). */
  kinds?: KindChoice[];
}
type SiteAnswer = { publicKey: string; groups: PushGroup[] };
/** All groups share one address for pushes (base.ts). */
const SITE_SCOPE = SITE_SW_SCOPE;
/** A group whose pushes were turned off here by hand stays off when the others are joined (usePush). */
const offKey = (slug: string) => `/g/${slug}:push-off`;
const flag = (key: string, on: boolean) => {
  try {
    if (on) localStorage.setItem(key, "1");
    else localStorage.removeItem(key);
  } catch {}
};

/** What each group's own page reads (usePush): who has push on here, or the app's token. */
async function remember(groups: PushGroup[], fcmToken: string | null) {
  for (const g of groups) {
    flag(offKey(g.slug), !g.on);
    if (fcmToken !== null) {
      flag(`/g/${g.slug}:app-push:${g.memberId}`, false);
      if (g.on)
        try {
          localStorage.setItem(`/g/${g.slug}:app-push:${g.memberId}`, fcmToken);
        } catch {}
      continue;
    }
    try {
      const cache = await caches.open("push");
      if (g.on) await cache.put(`/g/${g.slug}/push-member`, new Response(g.memberId));
      else await cache.delete(`/g/${g.slug}/push-member`);
    } catch {
      /* private mode: the group's page asks again */
    }
  }
}

/**
 * This browser's or app's pushes for the whole website: on or off at once, and group by group. The
 * browser has one subscription for all groups; each group keeps who gets its pushes, as before.
 */
export function useSitePush(skip = false) {
  const [state, setState] = useState(() => (lastState.get("") ?? "loading") as Exclude<PushState, "other">);
  /** Null until the server has told: not the same as being in no group. */
  const [groups, setGroups] = useState<PushGroup[] | null>(() => lastGroups);
  useEffect(() => {
    if (state === "loading") return;
    lastState.set("", state);
    lastGroups = groups;
  }, [state, groups]);
  const action = useAction();
  const again = useAllowedAgain(state === "denied");
  const subscription = async () =>
    (await (await navigator.serviceWorker.getRegistration(SITE_SCOPE))?.pushManager.getSubscription()) ?? null;
  /** What the server is told of this browser or app: its subscription, or the app's token. */
  const mine = async (): Promise<Record<string, unknown> | null> => {
    if (appPush()) return (await appPushPermission(false)) === "granted" ? { fcmToken: await appPushToken() } : null;
    return ((await subscription())?.toJSON() as Record<string, unknown> | undefined) ?? null;
  };
  const ask = async (body: Record<string, unknown>) => {
    const answer = await api<SiteAnswer>("/api/groups/push", body);
    await remember(answer.groups, typeof body.fcmToken === "string" ? body.fcmToken : null);
    setGroups(answer.groups);
    return answer;
  };

  useEffect(() => {
    if (skip) return;
    let alive = true;
    /** Refused on this phone; whether they are in a group at all is still worth telling. */
    const refused = () => {
      api<SiteAnswer>("/api/groups/push", {})
        .then((answer) => alive && setGroups(answer.groups))
        .catch(() => {});
      return "denied" as const;
    };
    (async (): Promise<Exclude<PushState, "other">> => {
      if (appPush()) {
        if ((await appPushPermission(false)) === "denied") return refused();
      } else {
        if (isIos() && !standalone()) return "ios-install";
        if (!supported()) return "unsupported";
        if (Notification.permission === "denied") return refused();
      }
      const body = await mine();
      const answer = await api<SiteAnswer>("/api/groups/push", body ?? {});
      if (alive) setGroups(answer.groups);
      // On while any group has it: a subscription no group uses gets nothing.
      return body && answer.groups.some((g) => g.on) ? "on" : "off";
    })()
      // Not "unsupported": the phone may be fine and only this once the question failed. The switch
      // stays, and says why (Ke Li 2026-12-24: 「貌似推送不成功」, with nothing on the page to tell why).
      .catch((e): Exclude<PushState, "other"> => {
        if (alive) action.setError((e as Error).message || t("没能读到推送的状态，请稍后再试"));
        return "off";
      })
      .then((s) => alive && setState(s));
    return () => {
      alive = false;
    };
  }, [again, skip]);

  /** Asks for permission and the subscription if there is none yet. Null when the person said no. */
  const obtain = async (): Promise<Record<string, unknown> | null> => {
    if (appPush()) {
      const permission = await appPushPermission(true);
      if (permission !== "granted") {
        setState(permission === "denied" ? "denied" : "off");
        return null;
      }
      return { fcmToken: await appPushToken() };
    }
    const permission = await Notification.requestPermission();
    if (permission !== "granted") {
      setState(permission === "denied" ? "denied" : "off");
      return null;
    }
    const reg = await navigator.serviceWorker.register("/sw.js", { scope: SITE_SCOPE });
    // Not navigator.serviceWorker.ready: this page is not one the groups' service worker looks after.
    await new Promise<void>((done) => {
      const worker = reg.active ?? reg.installing ?? reg.waiting;
      if (!worker || worker.state === "activated") return done();
      worker.addEventListener("statechange", () => worker.state === "activated" && done());
    });
    const { publicKey } = await api<SiteAnswer>("/api/groups/push", {});
    let sub = await reg.pushManager.getSubscription();
    if (sub && !sameKey(sub, publicKey)) {
      await sub.unsubscribe();
      sub = null;
    }
    sub ??= await reg.pushManager
      .subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) })
      .catch(() => {
        throw new Error(t("这个浏览器没能开启推送，请换个浏览器再试"));
      });
    return sub.toJSON() as Record<string, unknown>;
  };

  /** Every group at once. */
  const setAll = (on: boolean) =>
    action.run(async () => {
      if (on) {
        const body = await obtain();
        if (!body) return;
        await ask({ ...body, set: { on: true }, welcome: true });
        setState("on");
        return;
      }
      const body = await mine();
      if (body) await ask({ ...body, set: { on: false } });
      if (!appPush()) await (await subscription())?.unsubscribe();
      // Turned off by hand: the offer on 群组 does not come back (in the app nothing else tells).
      flag(DISMISSED, true);
      setState("off");
    });

  /** One group, while the website's is on. */
  const setOne = (slug: string, on: boolean) =>
    action.run(async () => {
      const body = await mine();
      if (!body) return;
      await ask({ ...body, set: { slug, on } });
    });

  /** One kind of push in one group: kept with the member there, so for all their devices. */
  const setKind = (slug: string, kind: PushKind, on: boolean) =>
    action.run(async () => {
      await ask({ ...((await mine()) ?? {}), kind: { slug, kind, on } });
    });

  /** 发送测试通知, as on a group's own page (usePush). */
  const [note, setNote] = useState<TestNote | null>(null);
  const test = () =>
    action.run(async () => {
      setNote(null);
      const body = await mine();
      let told: Tested = body ? await api<Tested>("/api/groups/push/test", body) : { result: "none" };
      // It looked on here and the server has lost it: handed over again to the groups that had it.
      if (body && told.result === "none") {
        for (const g of (groups ?? []).filter((x) => x.on)) await ask({ ...body, set: { slug: g.slug, on: true } });
        told = await api<Tested>("/api/groups/push/test", body);
      }
      if (told.result === "gone" || told.result === "none") {
        if (body) await ask({ ...body, set: { on: false } }).catch(() => {});
        if (!appPush()) await (await subscription())?.unsubscribe().catch(() => {});
        setState("off");
      }
      setNote(noteOf(told));
    });

  return { state, groups, setAll, setOne, setKind, test, note, busy: action.busy, error: action.error };
}

/**
 * Rally's 群组 page: the one-time offer for the whole website, in place of each group's own
 * (Ke Li 2026-12-25). Gone once they turn it on, say no, or have turned it off under 我的. `onKnown`: whether
 * it is offered is known now, so that the page under it can wait for that rather than be pushed down.
 */
export function SitePushPrompt(props: { onKnown: () => void }) {
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem(DISMISSED) === "1";
    } catch {
      return false;
    }
  });
  const decided = typeof Notification !== "undefined" && Notification.permission !== "default";
  // Nothing to offer: the server is not asked either.
  const over = dismissed || decided;
  const push = useSitePush(over);
  const known = over || push.state !== "loading";
  useLayoutEffect(() => {
    if (known) props.onKnown();
  }, [known]);
  if (over || push.state !== "off" || !push.groups?.length) return null;
  function dismiss() {
    try {
      localStorage.setItem(DISMISSED, "1");
    } catch {
      /* private mode: just hidden for now */
    }
    setDismissed(true);
  }
  return (
    <Card>
      <p>{t("开启推送，新活动开始报名、账单出来时第一时间知道。")}</p>
      <p class="muted small">{t("打开一次，所有群通用；想关掉某个群的，在「我的 › 推送通知」里。")}</p>
      <div class="push-actions">
        <button type="button" class="button" disabled={push.busy} onClick={() => push.setAll(true)}>
          {push.busy ? t("开启中…") : t("开启推送")}
        </button>
        <button type="button" class="button secondary" onClick={dismiss}>
          {t("不用了")}
        </button>
      </div>
      {push.error && <p class="error">{push.error}</p>}
    </Card>
  );
}
