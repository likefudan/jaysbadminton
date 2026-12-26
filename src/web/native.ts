/**
 * Where the page meets the phone (Ke Li 2026-11-15: getting ready for the iPhone and Android apps,
 * which show this same site inside an app). What a phone does differently in an app than in a
 * browser goes through here, so the pages don't ask which one they are in: today the number on the
 * icon and a short buzz; later turning push on, signing in and reading calories.
 */
import { full, herePath, SITE } from "./base";
import { ApiError, api } from "./api";
import { currentLang, tk } from "./i18n";
import { langChoice, listeners as langListeners } from "./lang";
import { siteZone } from "./zone";

type Plugin = Record<string, ((options?: object) => Promise<unknown>) | undefined>;
type Capacitor = { isNativePlatform?: () => boolean; getPlatform?: () => string; Plugins?: Record<string, Plugin> };
const capacitor = () => (window as { Capacitor?: Capacitor }).Capacitor;

const TWA_KEY = "in-android-app";

/**
 * The app this page is shown in, or null in a browser (the site added to the home screen is a
 * browser too). The iPhone app is a Capacitor shell; the Android app shows the site in Chrome
 * without its bars (a Trusted Web Activity), which says so only on the first page: remembered
 * for the visit.
 */
export function appShell(): "ios" | "android" | null {
  const c = capacitor();
  if (c?.isNativePlatform?.()) return c.getPlatform?.() === "android" ? "android" : "ios";
  try {
    if (document.referrer.startsWith("android-app://")) sessionStorage.setItem(TWA_KEY, "1");
    return sessionStorage.getItem(TWA_KEY) ? "android" : null;
  } catch {
    return null;
  }
}

/** The Badminton Rally app (ios-app/, Capacitor) on an iPhone or an Android phone, not the older
 * Android Chrome shell: the app's own plugins answer here. */
export const capApp = () => !!capacitor()?.isNativePlatform?.();
const onIos = () => capApp() && capacitor()?.getPlatform?.() === "ios";

type Badged = Navigator & { setAppBadge?: (n: number) => Promise<void>; clearAppBadge?: () => Promise<void> };

/** The number on the app's icon; none at 0. Nothing where there is no such thing. */
export function setBadge(count: number): void {
  try {
    const badge = capacitor()?.Plugins?.Badge;
    if (capApp() && badge) {
      void (count > 0 ? badge.set?.({ count }) : badge.clear?.())?.catch(() => {});
      return;
    }
    const nav = navigator as Badged;
    void (count > 0 ? nav.setAppBadge?.(count) : nav.clearAppBadge?.())?.catch(() => {});
  } catch {
    // not allowed here: no badge
  }
}

/** A short buzz when something was saved, as apps give. Android only in a browser: the iPhone has none for web pages. */
export function buzz(): void {
  try {
    const haptics = capacitor()?.Plugins?.Haptics;
    if (capApp() && haptics) void haptics.impact?.({ style: "LIGHT" })?.catch(() => {});
    else navigator.vibrate?.(12);
  } catch {
    // no buzz here
  }
}

/* ---- The app (ios-app/, iPhone and Android): signing in, and the groups the app knows (Ke Li 2026-12-08) ---- */

const plugin = (name: string): Plugin | null => (capApp() ? (capacitor()?.Plugins?.[name] ?? null) : null);

async function pref(key: string): Promise<string | null> {
  const p = plugin("Preferences");
  if (!p?.get) return null;
  const r = (await p.get({ key })) as { value: string | null } | undefined;
  return r?.value ?? null;
}
const setPref = async (key: string, value: string) => void (await plugin("Preferences")?.set?.({ key, value }));

/** One group as the app remembers it: its site, the name shown, the colour of its dot. */
export type AppGroup = { origin: string; name: string; color?: string };

/** The groups this phone added in the app, the current one first. Empty outside the iPhone app. */
export async function appGroups(): Promise<AppGroup[]> {
  try {
    const groups = JSON.parse((await pref("groups")) ?? "[]") as AppGroup[];
    return Array.isArray(groups)
      ? groups.filter((g) => typeof g?.origin === "string" && typeof g.name === "string")
      : [];
  } catch {
    return [];
  }
}

/** Keeps the name the app shows for this site up to date: a group added by its QR code starts with
 * its address as the name, and a group can be renamed. */
export async function rememberAppGroupName(groups: AppGroup[], name: string): Promise<AppGroup[]> {
  const here = groups.find((g) => g.origin === SITE);
  if (!here || !name || here.name === name) return groups;
  const next = groups.map((g) => (g === here ? { ...g, name } : g));
  await setPref("groups", JSON.stringify(next));
  return next;
}

/** The app's own first page (ios-app/www/launcher.js): it shows nothing itself, and opens Rally's pages or
 * a group signed in as the app's account. */
const launcher = () => (onIos() ? "capacitor://localhost/" : "https://localhost/");
export const openAppGroups = (page = "") =>
  location.assign(`${launcher()}?groups=1${page ? `&page=${encodeURIComponent(page)}` : ""}`);
/** Straight to one of the app's groups, signed in there as the same account (the launcher's `enter`). */
export const enterAppGroup = (origin: string, path = "/me") =>
  location.assign(`${launcher()}?enter=${encodeURIComponent(origin)}&path=${encodeURIComponent(path)}`);

/**
 * 扫二维码 in the app: the phone's own scanner, in place of the camera in the page (ScanGroup.tsx). The
 * text of the code read; null when the scanner was closed without one. Throws where there is no scanner.
 */
export async function appScan(instructions: string): Promise<string | null> {
  const scanner = plugin("CapacitorBarcodeScanner");
  if (!scanner?.scanBarcode) throw new Error(tk("这台设备不能扫码，请直接填邀请码。"));
  try {
    const r = (await scanner.scanBarcode({
      hint: 0, // QR code
      scanInstructions: instructions,
      scanButton: false,
      scanText: " ",
      cameraDirection: 1,
      scanOrientation: 3,
    })) as { ScanResult?: string } | undefined;
    return r?.ScanResult || null;
  } catch {
    return null; // closed, or the camera was not allowed
  }
}

/* ---- One sign-in for every group (Ke Li 2026-12-09). The app signs in once (its first page keeps a
   pass from the 总入口) and opens each group's site with a two-minute note that signs the page in
   as the same account (POST /api/auth/app). Signing in by hand on a group's page stays possible. ---- */

/** The account the app itself is signed in with, if it is. */
export async function appAccount(): Promise<{ provider: "apple" | "google"; email: string } | null> {
  try {
    if (!(await pref("app-pass"))) return null;
    const a = JSON.parse((await pref("app-account")) ?? "null") as { provider?: string; email?: string } | null;
    return a && (a.provider === "apple" || a.provider === "google") && typeof a.email === "string"
      ? { provider: a.provider, email: a.email }
      : null;
  } catch {
    return null;
  }
}

const SSO_TRIED = "app-sso-tried";
const origins = async (key: string): Promise<string[]> => {
  try {
    const list = JSON.parse((await pref(key)) ?? "[]") as unknown;
    return Array.isArray(list) ? list.filter((o): o is string => typeof o === "string") : [];
  } catch {
    return [];
  }
};

/**
 * Before the page is drawn, in the app: signs in with the note the app's first page came here with
 * (#sso=…), or signs out when the app was signed out since this group was last open. True when the
 * page is being loaded afresh, so nothing should be drawn.
 */
/**
 * The app's own pages draw each group in its colours and take the look of the group open last
 * (Ke Li 2026-12-16, 「我的群」 方案 C): this group's colours as this visitor sees them, kept in
 * the app's preferences (app-looks, by site).
 */
function rememberLook() {
  const root = document.documentElement;
  let last = "";
  const keep = async () => {
    const css = getComputedStyle(root);
    const v = (name: string) => css.getPropertyValue(name).trim();
    let mode = "auto";
    try {
      mode = localStorage.getItem("my-mode") || "auto";
    } catch {
      // private mode: follow the phone
    }
    const look = { a: v("--fill-1"), b: v("--fill-2"), acc: v("--acc"), mode };
    const text = JSON.stringify(look);
    if (!look.a || text === last) return;
    last = text;
    let all: Record<string, unknown> = {};
    try {
      all = JSON.parse((await pref("app-looks")) || "{}") as Record<string, unknown>;
    } catch {
      all = {};
    }
    all[SITE] = look;
    await setPref("app-looks", JSON.stringify(all));
  };
  const soon = () => void keep().catch(() => {});
  soon();
  new MutationObserver(soon).observe(root, {
    attributes: true,
    attributeFilter: ["data-style", "data-accent", "data-mode"],
  });
}

export function appStart(): Promise<boolean> {
  if (!capApp()) return Promise.resolve(false);
  // The app's own pages (「我的群」, its login) speak the language last picked in a group; "system"
  // (跟随系统) leaves them to the phone's own language (launcher.js).
  setPref("app-lang", langChoice()).catch(() => {});
  langListeners.add(() => void setPref("app-lang", langChoice()).catch(() => {}));
  rememberLook();
  // Never a blank page: if signing in hangs, the page is drawn as it is.
  return Promise.race([appStarting(), new Promise<boolean>((r) => setTimeout(() => r(false), 10_000))]);
}
async function appStarting(): Promise<boolean> {
  try {
    const here = SITE;
    const out = await origins("app-out");
    const forget = () =>
      out.includes(here) ? setPref("app-out", JSON.stringify(out.filter((o) => o !== here))) : null;
    const signOutHere = async () => {
      await api("/api/auth/logout", {}).catch(() => {});
      await forget();
      location.replace(full("/login"));
      return true;
    };
    const m = location.hash.match(/^#sso=([\w.-]+)&n=(\w+)(?:&code=([\w.%-]+))?$/);
    if (m) {
      const page = location.pathname + location.search;
      history.replaceState(null, "", page);
      // Only a note the app's first page came here with just now: it left this number beside it.
      const expected = await pref("sso-nonce");
      await plugin("Preferences")?.remove?.({ key: "sso-nonce" });
      let kept = false;
      // The app was signed out since: whoever was signed in here goes first, whatever comes next.
      const stale = out.includes(here);
      if (stale) await api("/api/auth/logout", {}).catch(() => {});
      await forget();
      try {
        if (!expected || expected !== m[2]) throw new Error("not the app's note");
        const r = await api<{ kept?: boolean }>("/api/auth/app", {
          note: m[1],
          ...(m[3] ? { authorizationCode: decodeURIComponent(m[3]) } : {}),
        });
        kept = r.kept === true;
      } catch {
        // The note was refused or the site doesn't take part: the page offers signing in by hand.
        sessionStorage.setItem(SSO_TRIED, "1");
        if (stale) location.replace(full("/login"));
        return stale;
      }
      sessionStorage.removeItem(SSO_TRIED);
      // Already signed in here by hand as a member, with an account that isn't the app's: left so.
      if (kept) await keepOwnSignIn((await appGroups()).find((g) => g.origin === here)?.name ?? location.hostname);
      location.replace(page);
      return true;
    }
    if (out.includes(here)) return signOutHere();
  } catch {
    // No storage or no bridge: the page works as it does without the app's account.
  }
  return false;
}

/**
 * A signed-out page in the app: goes through the app's first page once, which comes back with a
 * note that signs it in. False when there is nothing to try (no app account, tried already, or this
 * group is signed in by itself with another account).
 */
export async function appSsoBounce(): Promise<boolean> {
  if (!capApp() || sessionStorage.getItem(SSO_TRIED)) return false;
  if (!(await appAccount())) return false;
  if ((await appGroups()).some((g) => g.origin === SITE && (g as { own?: boolean }).own)) return false;
  sessionStorage.setItem(SSO_TRIED, "1");
  const path = /^\/e\/[\w-]+$/.test(herePath()) ? herePath() : "/me";
  location.assign(`${launcher()}?enter=${encodeURIComponent(SITE)}&path=${encodeURIComponent(path)}`);
  return true;
}

/** This group is signed in with an account of its own (another Google account than the app's):
 * the app opens it as it is and never signs it in again by itself. */
export async function keepOwnSignIn(siteName: string): Promise<void> {
  const groups = (await appGroups()).filter((g) => g.origin !== SITE);
  await setPref("groups", JSON.stringify([...groups, { origin: SITE, name: siteName, own: true }]));
}

/** Signs the app out: every group's page signs itself out when next opened (appStart). */
export async function appSignOut(): Promise<void> {
  const known = [...(await appGroups()).map((g) => g.origin), ...(await origins("app-entered"))];
  const out = new Set([...(await origins("app-out")), ...known]);
  out.delete(SITE);
  await setPref("app-out", JSON.stringify([...out]));
  // The app's first page tells the 总入口, which refuses this sign-in's pass from then on.
  const pass = await pref("app-pass");
  if (pass) await setPref("app-pass-revoke", pass);
  for (const key of ["app-pass", "app-account", "app-entered", "app-groups-cache", "groups", "current", "apple-code"])
    await plugin("Preferences")?.remove?.({ key });
  // The widgets show nobody's events once the app is signed out.
  await plugin("Widget")
    ?.clear?.()
    .catch(() => {});
  location.assign(launcher());
}

/**
 * Rally's own pages in the app (我的群, 活动) and the menu under a group's name: the account's groups as
 * Rally knows them, asked with the app's pass, which is renewed with each answer. Only on Rally's own
 * address (the question is refused from any other website). A pass that is refused signs the app out.
 */
export async function appHome<T>(): Promise<T> {
  const pass = await pref("app-pass");
  if (!pass) throw new Error("signed_out");
  const res = await fetch("/api/app/home", {
    method: "POST",
    headers: { Authorization: `Bearer ${pass}`, "Content-Type": "application/json" },
    body: "{}",
  });
  if (res.status === 401) {
    await appSignOut();
    throw new Error("signed_out");
  }
  if (!res.ok) throw new Error("failed");
  const data = (await res.json()) as T & { pass?: unknown };
  if (typeof data.pass === "string" && data.pass) await setPref("app-pass", data.pass).catch(() => {});
  return data;
}

/**
 * Rally's pages signed out in the app: once through the app's first page, which comes back with a note
 * that signs them in (as appSsoBounce does for a group). False when there is nothing to try.
 */
export async function appRallyBounce(): Promise<boolean> {
  if (!capApp() || sessionStorage.getItem(SSO_TRIED)) return false;
  if (!(await appAccount())) return false;
  sessionStorage.setItem(SSO_TRIED, "1");
  openAppGroups();
  return true;
}

/** What the last application to a group said, to fill in the next one: the same person, another group. */
export async function appProfile(): Promise<{ name?: string; wechat?: string }> {
  try {
    const p = JSON.parse((await pref("app-profile")) ?? "{}") as { name?: unknown; wechat?: unknown };
    return {
      ...(typeof p.name === "string" ? { name: p.name } : {}),
      ...(typeof p.wechat === "string" ? { wechat: p.wechat } : {}),
    };
  } catch {
    return {};
  }
}
export async function rememberAppProfile(name: string, wechat: string): Promise<void> {
  if (capApp()) await setPref("app-profile", JSON.stringify({ name, wechat })).catch(() => {});
}

type AppConfig = { googleIosClientId?: string; googleWebClientId?: string };
async function appConfig(): Promise<AppConfig> {
  try {
    return JSON.parse((await pref("app-config")) ?? "{}") as AppConfig;
  } catch {
    return {};
  }
}

/** Which ways in the app can sign in: Apple on the iPhone; Google once the app's client ID is set
 * (the iOS client on the iPhone; on Android the web client, which Google's Android sheet signs for). */
export async function appSignInWays(): Promise<{ apple: boolean; google: boolean }> {
  if (!plugin("SocialLogin")) return { apple: false, google: false };
  const c = await appConfig();
  return onIos() ? { apple: true, google: !!c.googleIosClientId } : { apple: false, google: !!c.googleWebClientId };
}

let initialized: Promise<unknown> | null = null;
function socialLogin(): Plugin {
  const p = plugin("SocialLogin");
  if (!p?.initialize || !p.login) throw new Error("no sign-in in this app");
  initialized ??= appConfig().then((c) =>
    p.initialize!(
      onIos()
        ? {
            apple: {},
            ...(c.googleIosClientId
              ? {
                  google: {
                    iOSClientId: c.googleIosClientId,
                    ...(c.googleWebClientId ? { iOSServerClientId: c.googleWebClientId } : {}),
                    mode: "online",
                  },
                }
              : {}),
          }
        : // Android: Google's own sheet (Credential Manager), signed for the web client.
          { ...(c.googleWebClientId ? { google: { webClientId: c.googleWebClientId, mode: "online" } } : {}) },
    ),
  );
  return p;
}

/** The ID token from Apple's or Google's own sheet, and Apple's one-time code (the site trades it for
 * the token that deleting the account revokes); a plain message when it didn't finish (cancelled). */
async function nativeToken(
  p: Plugin,
  provider: "apple" | "google",
  scopes: string[],
): Promise<{ token: string; code?: string }> {
  type Out = {
    result?: { idToken?: string | null; authorizationCode?: string; accessToken?: { token?: string } | null };
  };
  let out: Out | undefined;
  try {
    // Google: always the account list (Ke Li 2026-12-09: a different account for each group is fine),
    // not silently the account the last group used.
    const options = provider === "google" ? { scopes, forcePrompt: true } : { scopes };
    out = (await p.login!({ provider, options })) as Out;
  } catch {
    // Cancelled, or the phone has no account: nothing to log.
  }
  const token = out?.result?.idToken;
  if (!token) throw new Error(tk("登录没有完成，可以再试一次。"));
  // Apple's code comes as the "access token" unless the plugin's token exchange is on.
  const code = provider === "apple" ? (out?.result?.authorizationCode ?? out?.result?.accessToken?.token) : undefined;
  return { token, ...(code ? { code } : {}) };
}

/**
 * Signs this site in with the phone's Apple ID or Google account: the app shows Apple's or Google's
 * own sheet, and the site checks the token it got (POST /api/auth/native/apple|google). Throws when
 * the person cancels. `linkApple` (Google only): also bind the Apple ID this site was just signed in
 * with to the Google account's member (「我已经是群成员」).
 */
export async function appSignIn(
  provider: "apple" | "google",
  options: { linkApple?: boolean } = {},
): Promise<{ member?: boolean; appleLinked?: boolean }> {
  const p = socialLogin();
  await initialized;
  const { token, code } = await nativeToken(
    p,
    provider,
    provider === "apple" ? ["email", "name"] : ["email", "profile"],
  );
  return provider === "apple"
    ? api("/api/auth/native/apple", { identityToken: token, authorizationCode: code })
    : api("/api/auth/native/google", { idToken: token, ...(options.linkApple ? { linkApple: true } : {}) });
}

const APP_SIGN_IN_ERRORS: Record<string, string> = {
  apple_email_required: tk("请在 Apple 登录时选择分享或隐藏邮箱，不要取消邮箱。"),
  not_enabled: tk("这个 App 版本还不能这样登录。"),
};

/**
 * Signs the app itself in, on Rally's page for it (Groups.tsx): Apple's or Google's own sheet, then the
 * 总入口 trades the token for the app's pass (POST /api/app/signin, ops/src/app.ts), which the app's first
 * page opens Rally's pages and every group with. Only on Rally's own address. Throws when it didn't finish.
 */
export async function appAccountSignIn(provider: "apple" | "google"): Promise<void> {
  const p = socialLogin();
  await initialized;
  const { token, code } = await nativeToken(
    p,
    provider,
    provider === "apple" ? ["email", "name"] : ["email", "profile"],
  );
  const failed = tk("登录没有成功，请检查网络后再试一次。");
  const res = await fetch("/api/app/signin", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ provider, token }),
  }).catch(() => null);
  const data = ((await res?.json().catch(() => null)) ?? {}) as { pass?: unknown; account?: unknown; error?: unknown };
  if (!res?.ok || typeof data.pass !== "string" || !data.pass)
    throw new Error(APP_SIGN_IN_ERRORS[String(data.error)] ?? failed);
  await setPref("app-pass", data.pass);
  await setPref("app-account", JSON.stringify(data.account ?? {}));
  await setPref("app-entered", "[]");
  // Apple's one-time code: the first page opened trades it for the token that deleting the account revokes.
  if (code) await setPref("apple-code", JSON.stringify({ code, at: Date.now() }));
  else await plugin("Preferences")?.remove?.({ key: "apple-code" });
  sessionStorage.removeItem(SSO_TRIED);
  // The app's first page goes on from here: the group open last, or Rally's 群组, signed in.
  location.assign(launcher());
}

/**
 * 登录方式 in the app (pages/rally/SignIns.tsx): proves the phone's Apple ID or Google account with its
 * own sheet and links it to the account signed in, for Rally and every group (POST
 * /api/groups/logins/link, at the website's own address also from a group's page). `switched`: the
 * account signed in held nothing and became a way in to the other one, which this page now is.
 * Throws an ApiError: "accounts_clash" when both hold something, its message the other one's groups.
 */
export async function appLinkWay(provider: "apple" | "google"): Promise<{ switched: boolean }> {
  const p = socialLogin();
  await initialized;
  const { token, code } = await nativeToken(p, provider, provider === "apple" ? ["email"] : ["email", "profile"]);
  const res = await fetch("/api/groups/logins/link", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Lang": currentLang() },
    body: JSON.stringify({ provider, token, code }),
  }).catch(() => null);
  const data = ((await res?.json().catch(() => null)) ?? {}) as {
    switched?: boolean;
    error?: { code: string; message: string };
  };
  if (!res?.ok || data.error)
    throw new ApiError(data.error?.code ?? "http", data.error?.message ?? tk("登录没有成功，请检查网络后再试一次。"));
  return { switched: !!data.switched };
}

/** 个人信息 in the app: binds the phone's Apple ID to the member signed in with Google. */
export async function appLinkApple(): Promise<void> {
  const p = socialLogin();
  await initialized;
  const { token, code } = await nativeToken(p, "apple", ["email"]);
  await api("/api/auth/apple/link", { identityToken: token, authorizationCode: code });
}

/** Whether this is the app, which reads 「健康」 (iPhone) or Health Connect (Android) itself (no Shortcut). */
export const appReadsHealth = () => !!plugin("Calories")?.read;

/**
 * The active energy between two times in the group's zone ("YYYY-MM-DD HH:mm", as the site gives them to the
 * Shortcut), read from Apple Health by the app (ios-app CaloriesPlugin). The first time, iOS asks.
 */
export async function appReadCalories(start: string, end: string): Promise<number> {
  const p = plugin("Calories");
  if (!p?.read) throw new Error("no Health in this app");
  try {
    const r = (await p.read({ start, end, timeZone: siteZone() })) as { kcal?: number };
    if (typeof r?.kcal === "number") return r.kcal;
  } catch {
    // Health not available or not allowed: said below.
  }
  throw new Error(
    onIos()
      ? tk("没能从「健康」读取，请在 iPhone 设置 › 健康 › 数据访问与设备里允许 Badminton Rally 读取。")
      : tk("没能从 Health Connect 读取，请在 Health Connect › 应用权限里允许 Badminton Rally 读取活动卡路里。"),
  );
}

/* ---- Push in the iPhone app: Firebase Cloud Messaging (@capacitor-firebase/messaging) ---- */

/** Whether push here goes through the app (an FCM token) rather than the browser's Web Push. */
export const appPush = () => !!plugin("FirebaseMessaging")?.getToken;

/** granted / denied / prompt, as iOS has it for this app. */
export async function appPushPermission(ask: boolean): Promise<string> {
  const p = plugin("FirebaseMessaging");
  const r = (await (ask ? p?.requestPermissions?.() : p?.checkPermissions?.())) as { receive?: string } | undefined;
  return r?.receive ?? "denied";
}

/** This phone's FCM token: the same for every group's site, each site keeps its own copy. */
export async function appPushToken(): Promise<string> {
  const r = (await plugin("FirebaseMessaging")?.getToken?.()) as { token?: string } | undefined;
  if (!r?.token) throw new Error(tk("App 没能开启推送，请稍后再试"));
  return r.token;
}

/** The 报名 button on a new event's notification (AppDelegate.swift names it; fcm.ts asks for it). */
export const SIGNUP_ACTION = "SIGNUP";
/** On an event's address: open the sign-up sheet at once (Member.tsx). */
export const SIGNUP_HASH = "#signup";

let tapListening = false;
/**
 * A tap on a notification opens its page: a whole address (fcm.ts), as the push may be from
 * another group than the site on screen.
 */
export function listenForAppNotificationTaps(): void {
  const p = plugin("FirebaseMessaging") as
    | (Plugin & { addListener?: (event: string, cb: (e: unknown) => void) => Promise<unknown> })
    | null;
  if (!p?.addListener || tapListening) return;
  tapListening = true;
  // addListener may return the handle itself or a promise of it.
  try {
    void Promise.resolve(
      p.addListener("notificationActionPerformed", (e) => {
        const tap = e as { actionId?: unknown; notification?: { data?: { url?: unknown } } };
        const url = tap?.notification?.data?.url;
        if (typeof url !== "string" || !/^https:\/\/[\w.-]+\.llmat\.dev\//.test(url)) return;
        // The notification's own 报名 button: the event's page with the sign-up sheet open.
        const page = tap.actionId === SIGNUP_ACTION ? `${url.split("#")[0]}${SIGNUP_HASH}` : url;
        // The same page with only the mark added would not load anything: say so to the page.
        if (page.split("#")[0] === location.href.split("#")[0]) {
          location.hash = page.split("#")[1] ?? "";
        } else location.assign(page);
      }),
    ).catch(() => {});
  } catch {}
}

/* ---- 球场排队 on the Lock Screen and in the Dynamic Island (ios-app CourtLivePlugin; courtLive.ts) ---- */

/** Whether this app can show a Live Activity (the iPhone app from the build that added it). */
export const appLive = () => !!plugin("CourtLive")?.set;

/**
 * Shows or updates the 球场排队 Live Activity; `null` takes it down. False when the phone would
 * not show it (Live Activities turned off for the app, or an iPhone older than iOS 16.2).
 */
export async function setCourtLive(state: { title: string; url: string; lines: object[] } | null): Promise<boolean> {
  try {
    if (!state) {
      await plugin("CourtLive")?.end?.();
      return true;
    }
    const r = (await plugin("CourtLive")?.set?.(state)) as { shown?: boolean } | undefined;
    return r?.shown === true;
  } catch {
    return false;
  }
}

/* ---- Home Screen widgets in the iPhone app (ios-app WidgetPlugin; widget.ts) ---- */

/** Whether this app has widgets to feed (the iPhone app from the build that added them). */
export const appWidgets = () => !!plugin("Widget")?.set;

/** What this group's widgets draw from now on; `null` takes the group off them (signed out). */
export async function setAppWidget(origin: string, snapshot: object | null): Promise<void> {
  try {
    await plugin("Widget")?.set?.({ origin, json: snapshot ? JSON.stringify(snapshot) : "" });
  } catch {
    // An app without the widgets, or one that can't write: the widgets keep what they had.
  }
}
