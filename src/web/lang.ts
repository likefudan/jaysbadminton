import { type SiteLang, isSiteLang, systemLang } from "../shared/rules";
import { formatDateZh, toLocal } from "../shared/time";
import { compilePatterns, fill, matchMessage, type Pattern } from "../shared/translate";
import { siteZone } from "./zone";

/**
 * 简体 / 繁體 / English for every page, the admin pages included (Ke Li 2026-11-04). The text in the code stays Simplified
 * Chinese and is its own key: t("我的活动") looks it up in messages.ts and falls back to the key.
 * The choice is kept in this browser only.
 *
 * Nothing here needs preact or the DOM types (tests type-check it with the Worker's); the hooks
 * and tx() are in i18n.ts, which is what the pages import.
 */
export type Lang = SiteLang;

export const LANGS: { id: Lang; name: string }[] = [
  { id: "zh-CN", name: "简体中文" },
  { id: "zh-TW", name: "繁體中文" },
  { id: "en", name: "English" },
];

export const LANG_KEY = "lang";

// The browser globals this uses, typed loosely: they are absent in the Worker's types.
const g = globalThis as {
  localStorage?: {
    getItem(k: string): string | null;
    setItem(k: string, v: string): void;
    removeItem(k: string): void;
  };
  navigator?: { languages?: readonly string[]; language?: string };
  document?: { documentElement: { lang: string }; cookie: string };
};
export const isLang = isSiteLang;

/** 跟随系统: the language the phone or browser is set to, and what a first visit gets (Ke Li 2026-12-24). */
export const SYSTEM = "system";
export type LangChoice = Lang | typeof SYSTEM;

/** What the device is set to, as the browser tells it now. */
const detect = (): Lang =>
  systemLang(g.navigator?.languages?.length ? g.navigator.languages : [g.navigator?.language ?? ""]);

function saved(): Lang | null {
  try {
    const s = g.localStorage?.getItem(LANG_KEY) ?? null;
    return isLang(s) ? s : null;
  } catch {
    return null;
  }
}

/** The two languages that are not the code's own. */
export type OtherLang = Exclude<Lang, "zh-CN">;

/**
 * Every text loaded so far, by language. None at the start: the code holds the Simplified, and 繁體 or
 * English arrive for someone who reads one of them, that language alone (texts.ts): the member and
 * public pages' at the start, Rally's and the admin pages' with their code.
 */
const TEXTS: Record<OtherLang, Record<string, string>> = { "zh-TW": {}, en: {} };
const patterns: Partial<Record<OtherLang, Pattern[]>> = {};

/** `under`: for texts that arrive after others did, as if they had been there first (a text in both keeps the other's). */
export function addTexts(lang: OtherLang, more: Record<string, string>, under = false) {
  Object.assign(TEXTS[lang], under ? { ...more, ...TEXTS[lang] } : more);
  delete patterns[lang];
}

/** Both languages at once, as the files of texts hold them (the tests). */
export function addMessages(more: Record<string, { tw: string; en: string }>) {
  const one = (lang: "tw" | "en") => Object.fromEntries(Object.entries(more).map(([k, v]) => [k, v[lang]]));
  addTexts("zh-TW", one("tw"));
  addTexts("en", one("en"));
}

/** What was picked; nothing kept in this browser is 跟随系统. */
let choice: LangChoice = saved() ?? SYSTEM;
/** The language a choice comes to: itself, or the device's. */
export const langOf = (to: LangChoice): Lang => (to === SYSTEM ? detect() : to);
let chosen: Lang = langOf(choice);

/** The Owner's, admins' and organizers' pages. */
export const isAdminPath = (path: string) => path === "/admin" || path.startsWith("/admin/");
/** What this render is in: the visitor's choice. */
let active: Lang = chosen;
export const listeners = new Set<(l: Lang) => void>();
/** The language the pages are in: the one picked, or the device's when following it. */
export const chosenLang = () => chosen;
/** What the switch shows as picked: a language, or 跟随系统. */
export const langChoice = () => choice;

/** The visitor picks a language or 跟随系统; save = false for a choice already saved by another tab. */
export function setLang(to: LangChoice, save = true) {
  choice = to;
  chosen = to === SYSTEM ? detect() : to;
  if (save)
    try {
      if (to === SYSTEM) {
        g.localStorage?.removeItem(LANG_KEY);
        // Rally's own note of a language (its sign-in page, RallyLook.tsx) would bring that one back.
        if (g.document) g.document.cookie = "ops-lang=; Path=/; Max-Age=0; Secure; SameSite=Lax";
      } else g.localStorage?.setItem(LANG_KEY, to);
    } catch {
      // Private mode: the choice holds for this visit.
    }
  listeners.forEach((l) => l(chosen));
}

/** The device's language changed while the page was open: someone following it reads the new one. */
export function systemChanged() {
  if (choice === SYSTEM && detect() !== chosen) setLang(SYSTEM, false);
}

/** Renders from now on in this language (useActiveLang in i18n.ts, and tests). */
export function activate(lang: Lang): Lang {
  active = lang;
  if (g.document) g.document.documentElement.lang = lang;
  return lang;
}

export const currentLang = () => active;

/**
 * One Chinese word can need two English ones (撤销: "Remove" a role, "Undo" a payment). The second
 * use adds a tag the page never shows (撤销@undo) and so gets a translation of its own.
 */
const untagged = (zh: string) => zh.replace(/@[a-z]+$/, "");

export function lookup(zh: string): string {
  if (active === "zh-CN") return untagged(zh);
  return TEXTS[active][zh] ?? untagged(zh);
}

/** Marks text kept as data and translated where it is shown, with t(). */
export const tk = (zh: string) => zh;

/**
 * English counts one of a thing in the singular: "1 event", not "1 events". The nouns our texts count,
 * right after the number; what follows a noun ("{n} groups have…") is left as written.
 */
const COUNTED =
  /\{(\w+)\} (events|groups|members|days|hours|minutes|weeks|months|photos|courts|accounts|times|likes|friends|winners|tokens|characters|bills)\b/g;
const oneOf = (en: string, vars: Record<string, string | number>) =>
  en.replace(COUNTED, (m, k: string, noun: string) => (vars[k] === 1 ? `{${k}} ${noun.slice(0, -1)}` : m));

/** The text in the current language, with {name} placeholders filled in. */
export function t(zh: string, vars?: Record<string, string | number>): string {
  const text = lookup(zh);
  return fill(vars && active === "en" ? oneOf(text, vars) : text, vars);
}

/**
 * A message made elsewhere (the server, a shared form check), translated when it is one we know.
 * Messages with numbers or names in them match a key with placeholders ("用户名最多 {n} 个字").
 */
export function tm(message: string): string {
  if (active === "zh-CN" || !message) return message;
  const known = TEXTS[active];
  const made = patterns[active] ?? compilePatterns(known);
  patterns[active] = made;
  const m = matchMessage(known, made, message);
  return m ? t(m.key, m.vars) : message;
}

const WEEK_ZH = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
const WEEK_TW = ["週日", "週一", "週二", "週三", "週四", "週五", "週六"];
const WEEK_EN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** 周六 / 週六 / Sat for a YYYY-MM-DD date. */
export function weekdayOf(date: string): string {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return weekday(new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay());
}

/** 周六 / 週六 / Sat for 0 = Sunday. */
export function weekday(n: number): string {
  return (active === "en" ? WEEK_EN : active === "zh-TW" ? WEEK_TW : WEEK_ZH)[n]!;
}

/** "2026年10月6日 周二", or "Tue, Oct 6, 2026"; without the year when withYear is false. */
export function fmtDate(date: string, withYear = true): string {
  if (active === "zh-CN") return formatDateZh(date, withYear);
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const w = weekdayOf(date);
  if (active === "en") return `${w}, ${MONTH_EN[m - 1]} ${d}${withYear ? `, ${y}` : ""}`;
  return `${withYear ? `${y}年` : ""}${m}月${d}日 ${w}`;
}

/** "2026年10月6日", or "Oct 6, 2026": a date without its weekday; without the year when withYear is false. */
export function fmtDay(date: string, withYear = true): string {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  if (active === "en") return `${MONTH_EN[m - 1]} ${d}${withYear ? `, ${y}` : ""}`;
  return `${withYear ? `${y}年` : ""}${m}月${d}日`;
}

/** Of an event ahead or its deadline: the date, with its year only when that isn't today's (Ke Li 2026-12-30). */
export function dayAhead(date: string, today: string): string {
  return fmtDay(date, date.slice(0, 4) !== today.slice(0, 4));
}

/** "10月5日 周一 20:00" for a UTC instant, in the group's time zone. */
export function fmtInstant(iso: string): string {
  const p = toLocal(iso, siteZone());
  return `${fmtDate(p.date, false)} ${p.time}`;
}

/** "10月5日 周一" of an event ahead, with its year when that isn't this one. */
export function fmtAhead(date: string, zone = siteZone()): string {
  return fmtDate(date, date.slice(0, 4) !== toLocal(new Date(), zone).date.slice(0, 4));
}

/** "10月5日 周一 20:00" of a sign-up deadline, with its year when that isn't this one. */
export function fmtDeadline(iso: string, zone = siteZone()): string {
  const p = toLocal(iso, zone);
  return `${fmtAhead(p.date, zone)} ${p.time}`;
}

/** "9月", or "Sep" in English. */
export function month(n: number): string {
  return active === "en" ? MONTH_EN[n - 1]! : `${n}月`;
}

/** Month and year labels made in Chinese by shared code ("9月", "2026年9月", "2026年"). */
export function dateText(zh: string): string {
  if (active !== "en") return zh;
  let m = /^(\d+)月$/.exec(zh);
  if (m) return MONTH_EN[Number(m[1]) - 1]!;
  m = /^(\d{4})年(\d+)月$/.exec(zh);
  if (m) return `${MONTH_EN[Number(m[2]) - 1]} ${m[1]}`;
  m = /^(\d{4})年$/.exec(zh);
  if (m) return m[1]!;
  return zh;
}
