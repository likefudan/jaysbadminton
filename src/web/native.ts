/**
 * Where the page meets the phone (Ke Li 2026-11-15: getting ready for the iPhone and Android apps,
 * which show this same site inside an app). What a phone does differently in an app than in a
 * browser goes through here, so the pages don't ask which one they are in: today the number on the
 * icon and a short buzz; later turning push on, signing in and reading calories.
 */
import { api } from "./api";
import { tk } from "./i18n";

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
  const here = groups.find((g) => g.origin === location.origin);
  if (!here || !name || here.name === name) return groups;
  const next = groups.map((g) => (g === here ? { ...g, name } : g));
  await setPref("groups", JSON.stringify(next));
  return next;
}

/** Opens another group's site in the app, and remembers it as the one to open next time. */
export async function openAppGroup(origin: string): Promise<void> {
  await setPref("current", origin);
  location.assign(`${origin}/me`);
}

/** The app's own first page, to add a group. */
export const addAppGroup = () => location.assign(onIos() ? "capacitor://localhost/?add=1" : "https://localhost/?add=1");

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
 * The active energy between two Pacific times ("YYYY-MM-DD HH:mm", as the site gives them to the
 * Shortcut), read from Apple Health by the app (ios-app CaloriesPlugin). The first time, iOS asks.
 */
export async function appReadCalories(start: string, end: string): Promise<number> {
  const p = plugin("Calories");
  if (!p?.read) throw new Error("no Health in this app");
  try {
    const r = (await p.read({ start, end, timeZone: "America/Los_Angeles" })) as { kcal?: number };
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
        const url = (e as { notification?: { data?: { url?: unknown } } })?.notification?.data?.url;
        if (typeof url === "string" && /^https:\/\/[\w.-]+\.llmat\.dev\//.test(url)) location.assign(url);
      }),
    ).catch(() => {});
  } catch {}
}
