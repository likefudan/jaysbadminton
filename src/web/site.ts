import { useEffect, useState } from "preact/hooks";
import { BASE, full, ownKey, SITE } from "./base";
import {
  DEFAULT_THEME,
  LEGACY_THEMES,
  isTheme,
  normalizeSiteTheme,
  normalizeTheme,
  themeById,
  type ThemeId,
} from "../shared/themes";
import { DEFAULT_GLASS, type AppNames, appNameFor, type Glass, normalizeGlass } from "../shared/rules";
import { ApiError, api } from "./api";
import { chosenLang, listeners as langListeners } from "./lang";
import { setSiteZone } from "./zone";

// The site title and default appearance are admin settings, fetched once per page load and shared
// by every page. Each visitor may also pick their own appearance and light/dark mode; that choice
// lives only in this browser. index.html applies the cached values before anything renders.
const TITLE_KEY = ownKey("site-title");
const APP_NAME_KEY = ownKey("app-name");
const ZONE_KEY = ownKey("time-zone");
const SITE_THEME_KEY = ownKey("site-theme");
const SITE_GLASS_KEY = ownKey("site-glass");
const SITE_TAG_KEY = ownKey("site-tag");
// One's own look is the same in Rally and in every group (Ke Li 2026-12-24): not kept per group.
const MY_THEME_KEY = "my-theme";
const MY_MODE_KEY = "my-mode";
const MY_GLASS_KEY = "my-glass";
const MY_TODAY_KEY = "my-today";
const ADDRESS_KEY = ownKey("site-address");
const DEFAULT = "Jay's 羽毛球";

/**
 * This group's address to share, in links and QR codes: where a group that moved is still open at the
 * address it had before (jaysbadminton.llmat.dev, sbbc.llmat.dev), the one it has now (Ke Li 2026-12-24:
 * 「分享的二维码改成新链接」). As last answered, so the old one only until the first answer; it opens the
 * same group.
 */
export const shareSite = () => {
  const kept = read(ADDRESS_KEY, "");
  return /^https:\/\/[^/]+\/g\/[a-z0-9-]+$/.test(kept) ? kept : SITE;
};

export type Mode = "auto" | "light" | "dark";

function read(key: string, fallback: string): string {
  try {
    return localStorage.getItem(key) || fallback;
  } catch {
    return fallback;
  }
}
function write(key: string, value: string) {
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch {
    // Private mode or blocked storage: the value still applies for this visit.
  }
}

/** The group's zone was just changed here: this device shows it at once, and keeps it for the next visit. */
export function rememberZone(tz: string) {
  write(ZONE_KEY, setSiteZone(tz) === tz ? tz : "");
}

// The group's time zone as last answered, so that the first page drawn shows its clock (zone.ts).
setSiteZone(read(ZONE_KEY, ""));

let current = read(TITLE_KEY, DEFAULT);
const listeners = new Set<(t: string) => void>();
let loading: Promise<void> | null = null;

let staging = false;
const stagingListeners = new Set<(s: boolean) => void>();

// The site's own icon colour (sites.json "icon"), e.g. "blue"; null on production's coral.
let icon: string | null = null;
const iconListeners = new Set<(i: string | null) => void>();

// Who sponsors the AI, thanked in the footer: null until /api/public/site answers, or when no one does.
export type Sponsor = { name: string; url: string | null };
let sponsor: Sponsor | null = null;
const sponsorListeners = new Set<(s: Sponsor | null) => void>();

// 入群不需要审核: while on, the join pages don't promise a review.
let autoJoin = false;
const autoJoinListeners = new Set<(on: boolean) => void>();

// One website for many groups (/g/<slug>): 我的 then has a way to 「我的群」.
let rally = false;
const rallyListeners = new Set<(on: boolean) => void>();
/** A group open at the address it had before: where it is beside Rally. */
let rallyAt: string | null = null;
export const rallyHome = () => rallyAt;
let manyGroups = false;
const manyListeners = new Set<(on: boolean) => void>();

// The 超级管理员 has stopped this group.
let joinAt: string | null = null;
/** Where this group is joined, with an invite code: null on a website of one group, which has its own form. */
export const joinPage = () => joinAt;
const joinListeners = new Set<(at: string | null) => void>();
/** As joinPage, for what is drawn: afresh once the site has said. */
export function useJoinPage(): string | null {
  const [at, setAt] = useState(joinAt);
  useEffect(() => {
    joinListeners.add(setAt);
    load();
    setAt(joinAt);
    return () => void joinListeners.delete(setAt);
  }, []);
  return at;
}
let noGroup = false;
const noGroupListeners = new Set<(on: boolean) => void>();
let stopped = false;
let stoppedAt: string | null = null;
const stoppedListeners = new Set<(on: boolean) => void>();

function load() {
  if (!loading)
    loading = api<{
      title: string;
      appNames?: AppNames;
      theme: string;
      tag?: string;
      glass?: number;
      staging?: boolean;
      icon?: string | null;
      sponsor?: Sponsor | null;
      autoJoin?: boolean;
      groups?: boolean;
      rally?: boolean;
      rallyAt?: string;
      stopped?: boolean;
      stoppedAt?: string;
      timeZone?: string;
      address?: string;
      joinAt?: string;
      nogroup?: boolean;
    }>("/api/public/site")
      .then((r) => {
        if (r.nogroup) return none();
        joinAt = r.joinAt ?? null;
        joinListeners.forEach((l) => l(joinAt));
        setSiteTitle(r.title);
        write(ADDRESS_KEY, r.address ?? "");
        // Kept only where it is not Pacific time.
        write(
          ZONE_KEY,
          r.timeZone && setSiteZone(r.timeZone) === r.timeZone ? r.timeZone : (setSiteZone(undefined), ""),
        );
        setAppNames(r.appNames ?? null);
        setSiteTheme(r.theme);
        siteTag = r.tag;
        write(SITE_TAG_KEY, r.tag ?? "");
        setSiteGlass(r.glass);
        staging = !!r.staging;
        if (staging)
          document.querySelectorAll<HTMLLinkElement>('link[rel="icon"]').forEach((icon) => {
            icon.href = "/favicon-staging.svg";
            icon.type = "image/svg+xml";
            icon.removeAttribute("sizes");
          });
        stagingListeners.forEach((l) => l(staging));
        icon = r.icon ?? null;
        iconListeners.forEach((l) => l(icon));
        sponsor = r.sponsor ?? null;
        sponsorListeners.forEach((l) => l(sponsor));
        autoJoin = !!r.autoJoin;
        autoJoinListeners.forEach((l) => l(autoJoin));
        manyGroups = !!r.groups;
        manyListeners.forEach((l) => l(manyGroups));
        rally = !!r.rally;
        rallyListeners.forEach((l) => l(rally));
        rallyAt = r.rallyAt ?? null;
        applyAppName();
        stoppedAt = r.stoppedAt ?? null;
        stopped = !!r.stopped;
        stoppedListeners.forEach((l) => l(stopped));
      })
      .catch((e) => {
        // Under /g/ and nothing there for this visitor: no such group, or not one of theirs (NoGroup.tsx).
        if (BASE && e instanceof ApiError && e.code === "not_found") none();
        // Else the defaults stand: the site's name and theme just stay as they were.
      });
}
function none() {
  noGroup = true;
  noGroupListeners.forEach((l) => l(true));
}

/** Whether there is no group at this address for this visitor: every page then only says so (NoGroup.tsx). */
export function useNoGroup(): boolean {
  const [on, setOn] = useState(noGroup);
  useEffect(() => {
    noGroupListeners.add(setOn);
    load();
    setOn(noGroup);
    return () => void noGroupListeners.delete(setOn);
  }, []);
  return on;
}

/** True on the test site (staging.…), which shows a banner so its links are never mistaken for real ones. */
export function useStaging(): boolean {
  const [s, setS] = useState(staging);
  useEffect(() => {
    stagingListeners.add(setS);
    load();
    setS(staging);
    return () => void stagingListeners.delete(setS);
  }, []);
  return s;
}

/** The site's own icon colour for the top-bar logo, e.g. "blue"; null for the usual one. */
export function useSiteIcon(): string | null {
  const [i, setI] = useState(icon);
  useEffect(() => {
    iconListeners.add(setI);
    load();
    setI(icon);
    return () => void iconListeners.delete(setI);
  }, []);
  return i;
}

/** Whether 入群不需要审核 is on: 申请加入 then makes a member at once. */
export function useAutoJoin(): boolean {
  const [on, setOn] = useState(autoJoin);
  useEffect(() => {
    autoJoinListeners.add(setOn);
    load();
    setOn(autoJoin);
    return () => void autoJoinListeners.delete(setOn);
  }, []);
  return on;
}

/** Whether this website holds many groups, with 「我的群」 at /groups. */
export function useManyGroups(): boolean {
  const [on, setOn] = useState(manyGroups);
  useEffect(() => {
    manyListeners.add(setOn);
    load();
    setOn(manyGroups);
    return () => void manyListeners.delete(setOn);
  }, []);
  return on;
}

/** As useRally, for what is not drawn: as far as the site has said so far. */
export const besideRally = (): boolean => rally;

/** Whether the 总入口, with all of one's groups, is at this website's own address ("/"). */
export function useRally(): boolean {
  const [on, setOn] = useState(rally);
  useEffect(() => {
    rallyListeners.add(setOn);
    load();
    setOn(rally);
    return () => void rallyListeners.delete(setOn);
  }, []);
  return on;
}

/** Since when it has been stopped, where the site said. */
export const stoppedSince = () => stoppedAt;

/** Whether this group has been stopped: every page then only says so (Stopped.tsx). */
export function useStopped(): boolean {
  const [on, setOn] = useState(stopped);
  useEffect(() => {
    stoppedListeners.add(setOn);
    load();
    setOn(stopped);
    return () => void stoppedListeners.delete(setOn);
  }, []);
  return on;
}

/** The AI sponsor to thank in the footer, or null. */
export function useSponsor(): Sponsor | null {
  const [s, setS] = useState(sponsor);
  useEffect(() => {
    sponsorListeners.add(setS);
    load();
    setS(sponsor);
    return () => void sponsorListeners.delete(setS);
  }, []);
  return s;
}

/**
 * 桌面图标名称, in the language the visitor reads the site in. iPhone's 添加到主屏幕 offers the
 * apple-mobile-web-app-title tag's name (renamable only then); Android labels the icon with the
 * manifest's short_name, which the Worker picks by ?lang=. Remembered, so it is right before the site answers.
 */
let appNames: AppNames | null = null;
try {
  appNames = JSON.parse(read(APP_NAME_KEY, "null")) as AppNames | null;
} catch {
  // An old or broken value: the site's answer replaces it.
}

const RALLY_APP_NAME = { "zh-CN": "Rally约球", "zh-TW": "Rally約球", en: "Badminton Rally" } as const;

function applyAppName() {
  if (typeof document === "undefined") return;
  const lang = chosenLang();
  // Beside Rally the app on the home screen is Rally, whichever of its pages it is added from
  // (Ke Li 2026-12-24); a website of its own is its own app, with its 桌面图标名称.
  const name = rally ? RALLY_APP_NAME[lang] : appNameFor(appNames, lang, current);
  document.querySelector('meta[name="apple-mobile-web-app-title"]')?.setAttribute("content", name);
  const manifest = `/manifest.webmanifest?lang=${lang}`;
  document
    .querySelector('link[rel="manifest"]')
    ?.setAttribute("href", rally ? location.origin + manifest : full(manifest));
}

/** The names as set ("" for a language not set), as the site answers them. */
export function setAppNames(names: AppNames | null) {
  appNames = names;
  write(APP_NAME_KEY, names ? JSON.stringify(names) : "");
  applyAppName();
}
applyAppName();
langListeners.add(applyAppName);

export function setSiteTitle(title: string) {
  current = title;
  write(TITLE_KEY, title);
  applyAppName();
  listeners.forEach((l) => l(title));
}

export function useSiteTitle(): string {
  const [title, setTitle] = useState(current);
  useEffect(() => {
    listeners.add(setTitle);
    load();
    setTitle(current); // it may have come in before this was listening
    return () => void listeners.delete(setTitle);
  }, []);
  return title;
}

// ---- Appearance ----

export interface Appearance {
  site: ThemeId; // the Owner's default
  mine: ThemeId | null; // this visitor's override
  mode: Mode;
  /** 导航栏透明度 as this visitor picked it under 我的 › 外观; null is the default. */
  glass: Glass | null;
  /** 显示今天 (Ke Li 2026-12-29, a trial each person turns on): 今天 as a tab of its own, 管理 as a round button. */
  today: boolean;
}

/** One's own pick as stored, here or with the account: a look of today, an older one as its nearest, else none. */
const ownTheme = (v: unknown): ThemeId | null =>
  isTheme(v) || (typeof v === "string" && v in LEGACY_THEMES) ? normalizeTheme(v) : null;

let look: Appearance = {
  site: normalizeSiteTheme(read(SITE_THEME_KEY, DEFAULT_THEME)),
  mine: ownTheme(read(MY_THEME_KEY, "")),
  mode: (["light", "dark"].includes(read(MY_MODE_KEY, "")) ? read(MY_MODE_KEY, "") : "auto") as Mode,
  glass: read(MY_GLASS_KEY, "") ? normalizeGlass(read(MY_GLASS_KEY, "")) : null,
  today: read(MY_TODAY_KEY, "") === "1",
};
// What holds for whoever never picked: the app's default, or the Owner's on a website that is one group alone.
let siteGlass: Glass = DEFAULT_GLASS;
const lookListeners = new Set<(a: Appearance) => void>();
const darkQuery = typeof matchMedia === "function" ? matchMedia("(prefers-color-scheme: dark)") : null;

/** Puts the effective style, accent and light/dark on <html>, and tints the browser bar to match. */
function apply() {
  const t = themeById(look.mine ?? look.site);
  const dark = look.mode === "dark" || (look.mode === "auto" && !!darkQuery?.matches);
  const root = document.documentElement;
  root.dataset.style = t.style;
  root.dataset.accent = t.accent;
  root.dataset.mode = dark ? "dark" : "light";
  root.dataset.glass = String(look.glass ?? siteGlass);
  const bg = getComputedStyle(root).getPropertyValue("--bg").trim();
  if (bg) document.querySelector('meta[name="theme-color"]')?.setAttribute("content", bg);
  lookListeners.forEach((l) => l(look));
}
// Follow the phone switching between light and dark while the page is open.
// Older iOS WebViews only have the deprecated addListener.
const onSchemeChange = () => look.mode === "auto" && apply();
if (darkQuery?.addEventListener) darkQuery.addEventListener("change", onSchemeChange);
else darkQuery?.addListener?.(onSchemeChange);

function update(next: Partial<Appearance>) {
  look = { ...look, ...next };
  write(SITE_THEME_KEY, look.site);
  write(MY_THEME_KEY, look.mine ?? "");
  write(MY_MODE_KEY, look.mode === "auto" ? "" : look.mode);
  write(MY_GLASS_KEY, look.glass ? String(look.glass) : "");
  write(MY_TODAY_KEY, look.today ? "1" : "");
  apply();
}

// One's own look goes with the account on the website of all groups (routes/groups.ts): picked on one
// phone, it is the look on the next. The newer pick holds, here or there; a site without that website,
// or nobody signed in, answers nothing and all stays as this browser has it.
const LOOK_AT_KEY = "my-look-at";
const lookAt = () => Number(read(LOOK_AT_KEY, "0")) || 0;
async function sendLook(at: number) {
  try {
    await fetch("/api/groups/look", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ theme: look.mine, mode: look.mode, glass: look.glass, today: look.today, at }),
    });
  } catch {
    /* offline: sent with the next page */
  }
}
/** A pick of one's own: kept here with its time, and told to the account. */
function pick(next: Partial<Appearance>) {
  update(next);
  const at = Date.now();
  write(LOOK_AT_KEY, String(at));
  void sendLook(at);
}
/** Once a page: the account's look if it is newer than this browser's, else this browser's goes there. */
export async function syncLook() {
  try {
    const res = await fetch("/api/groups/look");
    if (!res.ok) return;
    const { look: theirs } = (await res.json()) as {
      look: { theme: unknown; mode: unknown; glass?: unknown; today?: unknown; at: number } | null;
    };
    const mine = lookAt();
    if (theirs && theirs.at > mine) {
      update({
        mine: ownTheme(theirs.theme),
        mode: theirs.mode === "light" || theirs.mode === "dark" ? theirs.mode : "auto",
        glass: theirs.glass ? normalizeGlass(theirs.glass) : null,
        today: theirs.today === true,
      });
      write(LOOK_AT_KEY, String(theirs.at));
    } else if (mine && (!theirs || mine > theirs.at)) await sendLook(mine);
    // Picked here before picks went with the account: the account's first, older than any later one.
    else if (!theirs && (look.mine || look.mode !== "auto" || look.glass || look.today)) await sendLook(1);
  } catch {
    /* offline, or not the website of all groups */
  }
}

/** The Owner's default look: the group's share cards use it whatever this visitor picked. */
export const siteThemeId = (): ThemeId => look.site;
/** The tag colour of the group this page is in, which its share pictures are drawn in; none outside a group. */
let siteTag: string | undefined = read(SITE_TAG_KEY, "") || undefined;
export const siteTagColour = (): string | undefined => siteTag;
/** The look this visitor sees: their own pick, else the Owner's default. Personal images use it. */
export const myThemeId = (): ThemeId => look.mine ?? look.site;

/**
 * How see-through the app's bottom tabs are, kept on <html data-glass>; the CSS picks the glass for it.
 * One's own pick under 我的 › 外观 holds (Ke Li 2026-12-28: 「导航栏透明度，这个都应该是 app 层面的」);
 * without one it is what the website says: the app's default, or the Owner's on a website that is one
 * group alone. Remembered so the next visit starts right.
 */
export function setSiteGlass(glass: unknown) {
  siteGlass = normalizeGlass(glass);
  write(SITE_GLASS_KEY, siteGlass === DEFAULT_GLASS ? "" : String(siteGlass));
  document.documentElement.dataset.glass = String(look.glass ?? siteGlass);
}
setSiteGlass(read(SITE_GLASS_KEY, ""));
/** This visitor's own 导航栏透明度, for Rally and every group. */
export function setMyGlass(glass: Glass) {
  pick({ glass });
}

/**
 * 显示今天, for Rally and every group: off unless they turn it on under 我的 › 外观 (Ke Li 2026-12-29:
 * 「默认是不开的，我可以手动开，然后试用一段时间」). With it the bar is 今天 · 活动 · 排行榜 · 我的 and 管理 is a
 * round button beside it; without it everything is as it was.
 */
export function setMyToday(today: boolean) {
  pick({ today });
}
export const showsToday = (): boolean => look.today;

/** The Owner's default, from the server or from a change in settings. */
export function setSiteTheme(theme: string) {
  update({ site: normalizeSiteTheme(theme) });
}
/** This visitor's own look; null goes back to the site default. */
export function setMyTheme(theme: ThemeId | null) {
  pick({ mine: theme });
}
export function setMyMode(mode: Mode) {
  pick({ mode });
}
/** 恢复网站默认: no scheme and no glass of one's own; light or dark stays as picked. */
export function resetMyLook() {
  pick({ mine: null, glass: null });
}

export function useAppearance(): Appearance {
  const [a, setA] = useState(look);
  useEffect(() => {
    lookListeners.add(setA);
    return () => void lookListeners.delete(setA);
  }, []);
  return a;
}

apply();
