import { ek } from "./translate";
// Validation rules shared by the Worker and the front end so both show the same messages.

export const USERNAME_MAX = 20;
export const NICKNAME_MAX = 30;
export const MESSAGE_MAX = 200;
export const PASSWORD_MIN = 8;

export function checkUsername(raw: string): string | null {
  const name = raw.trim();
  if (!name) return ek("请填写用户名");
  if ([...name].length > USERNAME_MAX) return ek(`用户名最多 ${USERNAME_MAX} 个字`);
  if (/\s/.test(name)) return ek("用户名不能包含空格");
  return checkNameChars(name);
}

/**
 * What a name may be made of (Ke Li 2026-11-18): 中文, English letters, digits, spaces and
 * . - _ ( ), starting with 中文, a letter or a digit, so no emoji, fancy letters or a name of only
 * dots. （） typed by a Chinese keyboard count as ( ). Names saved before this stay as they are;
 * it is checked only when a name is typed in new or changed. `name` comes trimmed, and not empty.
 */
export function checkNameChars(name: string): string | null {
  if (!/^[\p{Script=Han}A-Za-z0-9 ._\-()（）]*$/u.test(name)) return NAME_CHARS_ERROR;
  if (!/^[\p{Script=Han}A-Za-z0-9]/u.test(name)) return ek("名字要以中文、英文或数字开头");
  return null;
}
export const NAME_CHARS_ERROR = ek("名字只能用中文、英文、数字和 . - _ ( )");

/** A friend's name on a sign-up: may be blank (shown as "<member>的朋友<n>"). */
export function checkFriendName(raw: string): string | null {
  const name = raw.trim();
  return name ? checkNameChars(name) : null;
}

export function checkNickname(raw: string): string | null {
  const name = raw.trim();
  if (!name) return ek("请填写昵称");
  if ([...name].length > NICKNAME_MAX) return ek(`昵称最多 ${NICKNAME_MAX} 个字`);
  return null;
}

export const EMAIL_MAX = 100;
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/;

/** An email address someone types in (registering, 找回链接, 个人信息). */
export function checkEmail(raw: string): string | null {
  const email = raw.trim();
  if (!email) return ek("请填写邮箱");
  if (email.length > EMAIL_MAX || !EMAIL_RE.test(email)) return ek("邮箱格式不对");
  return null;
}

/** 给群主的留言: optional. */
export function checkMessage(raw: string): string | null {
  return [...raw.trim()].length > MESSAGE_MAX ? ek(`留言最多 ${MESSAGE_MAX} 个字`) : null;
}

export function checkPassword(raw: string): string | null {
  if (raw.length < PASSWORD_MIN) return ek(`密码至少 ${PASSWORD_MIN} 位`);
  return null;
}

/**
 * The 安全 PIN of a group on the website of all groups (Ke Li 2026-12-24): six digits, asked only to
 * confirm what is dangerous. Guessing stops after five wrong ones (src/worker/auth.ts).
 */
export const PIN_DIGITS = 6;
export function checkPin(raw: string): string | null {
  return new RegExp(`^\\d{${PIN_DIGITS}}$`).test(raw) ? null : ek("安全 PIN 是 6 位数字");
}

/** The languages the site speaks (the page's switch, and 桌面图标名称). */
export const SITE_LANGS = ["zh-CN", "zh-TW", "en"] as const;
export type SiteLang = (typeof SITE_LANGS)[number];
export const isSiteLang = (s: string | null | undefined): s is SiteLang =>
  (SITE_LANGS as readonly string[]).includes(s ?? "");

/** 桌面图标名称: about what a launcher fits under an icon (Android shows ~12 letters or ~6 汉字). */
export const APP_NAME_MAX = 12;
/**
 * 跟随系统: the language for a device set to these, most wanted first (navigator.languages, or
 * Accept-Language's tags). The first Chinese or English one decides: Traditional for Taiwan, Hong Kong
 * and Macau, Simplified for other Chinese. A device with neither reads English; one that names no
 * language at all (a program, not a phone) gets the Simplified the texts are written in.
 */
export function systemLang(tags: readonly string[]): SiteLang {
  let any = false;
  for (const tag of tags) {
    const s = tag.trim().toLowerCase();
    if (/^zh\b/.test(s)) return /^zh-(hant|tw|hk|mo)\b/.test(s) ? "zh-TW" : "zh-CN";
    if (/^en\b/.test(s)) return "en";
    any ||= s !== "" && s !== "*";
  }
  return any ? "en" : "zh-CN";
}

/** 桌面图标名称 in each language, "" where not set. */
export type AppNames = Record<SiteLang, string>;

/**
 * The name the icon gets in `lang` (Ke Li 2026-11-04): that language's 桌面图标名称, else
 * Simplified's, else the site title.
 */
export const appNameFor = (names: AppNames | null, lang: SiteLang, siteTitle: string): string =>
  names?.[lang] || names?.["zh-CN"] || siteTitle;

/**
 * 入群不需要审核: a bot could otherwise fill the member list, so after this many automatic joins in a
 * day, newcomers wait in 待审核 again until the day has passed. The Owner and admins set the number
 * in 设置 (Ke Li 2026-11-04), 1–999.
 */
export const DEFAULT_AUTO_JOINS_PER_DAY = 20;
export const MAX_AUTO_JOINS_PER_DAY = 999;

/** The 每天最多自动通过 number as typed: an error, or null when it is a whole number 1–999. */
export function checkAutoJoinCap(n: number): string | null {
  return Number.isInteger(n) && n >= 1 && n <= MAX_AUTO_JOINS_PER_DAY
    ? null
    : ek(`每天最多自动通过的人数请填 1–${MAX_AUTO_JOINS_PER_DAY}`);
}

/** 退群 (Ke Li 2026-12-26): someone who left owing nothing is deleted after this many days, as 设置 says. */
export const DEFAULT_LEAVE_DAYS = 30;
export const MAX_LEAVE_DAYS = 365;

/** The 退群后几天自动归档 number as typed: an error, or null when it is a whole number 1–365. */
export function checkLeaveDays(n: number): string | null {
  return Number.isInteger(n) && n >= 1 && n <= MAX_LEAVE_DAYS
    ? null
    : ek(`退群后自动归档的天数请填 1–${MAX_LEAVE_DAYS}`);
}

/** 点赞 (Ke Li 2026-11-11): from the end of the event for this many hours, as 设置 says. */
export const DEFAULT_LIKE_HOURS = 24;
export const LIKE_HOURS_MAX = 720;
/** …each member may like this share of the people who played (in %), as 设置 says. */
export const DEFAULT_LIKE_PCT = 15;
/**
 * How many likes each may give where `players` played (them included): pct of them rounded up
 * (Ke Li), at least 1, never more than the others there (nobody likes themselves).
 */
export const likeCap = (players: number, pct: number) =>
  Math.max(1, Math.min(Math.ceil((players * pct) / 100), players - 1));

/**
 * How see-through the app's floating tab bar is, set for the whole group in 设置 › 外观和公共页面
 * (Ke Li 2026-11-19): 1 is the clearest glass, 4 is frosted.
 */
export type Glass = 1 | 2 | 3 | 4;
export const GLASSES: readonly Glass[] = [1, 2, 3, 4];
export const DEFAULT_GLASS: Glass = 1;
export const normalizeGlass = (v: unknown): Glass =>
  GLASSES.includes(Number(v) as Glass) ? (Number(v) as Glass) : DEFAULT_GLASS;
export const GLASS_NAME: Record<Glass, string> = { 1: "最透明", 2: "透明", 3: "半透明", 4: "磨砂" };

/**
 * 我的活动 page's 「你好，名字」 (Ke Li 2026-11-12, an admin setting): the big title as before, a
 * small line beside 我的活动 / 个人信息, or none.
 */
export type Greeting = "big" | "small" | "none";
export const GREETINGS: readonly Greeting[] = ["big", "small", "none"];
export const normalizeGreeting = (v: string | null | undefined): Greeting =>
  GREETINGS.includes(v as Greeting) ? (v as Greeting) : "big";
export const GREETING_NAME: Record<Greeting, string> = { big: "大标题", small: "小字", none: "不显示" };

/**
 * 比分 (Ke Li 2026-11-21): matches may be recorded from an event's start until this many days after
 * its end, and one not confirmed by everyone on court within this many days of being recorded lapses.
 */
export const SCORE_DAYS = 3;
/** Games in one match (best of three at most). */
export const MATCH_GAMES_MAX = 3;
/** Points in one game: badminton plays to 21 (30 at most); 11 and 15 are common too. */
export const GAME_POINTS_MAX = 99;
/** A 路人's name, optional. */
export const GUEST_NAME_MAX = 20;

/** AI 记比分: how long the sentence may be. */
export const SCORE_TEXT_MAX = 500;

/** The games as entered, or why not: 1 to 3, whole numbers 0–99, never a draw. */
export function checkGames(games: unknown): [number, number][] | string {
  if (!Array.isArray(games) || games.length < 1 || games.length > MATCH_GAMES_MAX) return ek("请填 1 到 3 局比分");
  const out: [number, number][] = [];
  for (const g of games) {
    if (!Array.isArray(g) || g.length !== 2) return ek("请填 1 到 3 局比分");
    const [a, b] = g as unknown[];
    const ok = (n: unknown): n is number =>
      Number.isInteger(n) && (n as number) >= 0 && (n as number) <= GAME_POINTS_MAX;
    if (!ok(a) || !ok(b)) return ek("比分要是 0 到 99 的整数");
    if (a === b) return ek("一局比分不能打平");
    out.push([a, b]);
  }
  return out;
}

/**
 * 称号 a like may carry (Ke Li 2026-12-30), kept by id: one or none each, and who got it sees how many of
 * each, never from whom.
 */
export const LIKE_TITLES = [
  { id: "save", label: "救球王" },
  { id: "partner", label: "最佳搭档" },
  { id: "mood", label: "气氛担当" },
  { id: "smash", label: "杀球王" },
  { id: "progress", label: "进步最大" },
] as const;
export type LikeTitle = (typeof LIKE_TITLES)[number]["id"];
export const isLikeTitle = (id: unknown): id is LikeTitle => LIKE_TITLES.some((x) => x.id === id);

/** 球友也来 (Ke Li 2026-12-30): both came to the same event this many times in this many days; a card names this many. */
export const BUDDY_TIMES = 3;
export const BUDDY_DAYS = 90;
export const BUDDY_MAX = 3;
