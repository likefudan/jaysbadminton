import {
  DEFAULT_GLASS,
  SITE_LANGS,
  normalizeGlass,
  normalizeGreeting,
  type AppNames,
  type Glass,
  type Greeting,
  type SiteLang,
} from "../shared/rules";
import { getSettings } from "./db";
import type { Env } from "./env";
import { DEFAULT_THEME, normalizeSiteTheme, type ThemeId } from "../shared/themes";

export const DEFAULT_SITE_TITLE = "Jay's 羽毛球";
export const SITE_TITLE_MAX = 30;

export async function siteTitle(env: Env): Promise<string> {
  return titleFrom(await getSettings(env.DB, ["site_title"]), env);
}

const titleFrom = (s: Record<string, string>, env: Env) => s.site_title || env.SITE_NAME || DEFAULT_SITE_TITLE;

/** Where each language's 桌面图标名称 is kept: Simplified under the plain key. */
export const appNameKey = (lang: SiteLang) => (lang === "zh-CN" ? "app_name" : `app_name_${lang}`);

/**
 * The 桌面图标名称 as set ("" for a language not set) and the site title, in one read. Android won't
 * let anyone rename the icon, so the Owner or an admin sets short names in 设置 (Ke Li 2026-11-04).
 */
export async function appNames(env: Env): Promise<{ names: AppNames; title: string }> {
  const s = await getSettings(env.DB, ["site_title", ...SITE_LANGS.map(appNameKey)]);
  const names = Object.fromEntries(SITE_LANGS.map((l) => [l, s[appNameKey(l)] ?? ""])) as AppNames;
  return { names, title: titleFrom(s, env) };
}

/**
 * The look of whoever never picked one. A group of the website of all groups has none of its own (Ke Li
 * 2026-12-28: 「这个外观它应该是用户整个 app 选的」): it is the app's, 夜场. At the address it had as a
 * website of its own the people there keep the colour they know: Jay's 珊瑚, SBBC 紫青. A website that
 * is one group alone still has its Owner's (设置 › 外观和公共页面).
 */
const OLD_ADDRESS_LOOKS: Record<string, ThemeId> = {
  "jaysbadminton.llmat.dev": "court-coral",
  "sbbc.llmat.dev": "court-violet",
};
export async function siteTheme(env: Env): Promise<ThemeId> {
  // Also where the whole website is shown at such an address (oldAddress.ts): Rally's pages there too.
  const old = OLD_ADDRESS_LOOKS[env.GROUP?.oldHost ?? env.AT ?? ""];
  if (old) return old;
  if (env.GROUP) return DEFAULT_THEME;
  const s = await getSettings(env.DB, ["theme"]);
  return normalizeSiteTheme(s.theme); // an older look maps to its nearest scheme, the old default to today's
}

/**
 * How see-through the app's floating tab bar is, for whoever never picked: each person's own choice
 * under 我的 › 外观 in a group of the website of all groups (Ke Li 2026-12-28: 「导航栏透明度，这个都应该是
 * app 层面的」), the Owner's (设置 › 外观和公共页面) on a website that is one group alone.
 */
export async function siteGlass(env: Env): Promise<Glass> {
  if (env.GROUP) return DEFAULT_GLASS;
  return normalizeGlass((await getSettings(env.DB, ["tab_glass"])).tab_glass);
}

/** 我的活动's 「你好，名字」: big unless set (设置 › 外观和公共页面). */
export async function siteGreeting(env: Env): Promise<Greeting> {
  return normalizeGreeting((await getSettings(env.DB, ["greeting"])).greeting);
}

/** What this site's links start with: the address it was opened at, or the group's on the website of all groups. */
export const linkBase = (env: Env, requestUrl: string) => (env.GROUP ? env.SITE_ORIGIN : new URL(requestUrl).origin);

/** And a member's 专属链接: at the address the group had before, as /g/… opens for no one signed out (gate.ts). */
export const memberLinkBase = (env: Env, requestUrl?: string) =>
  env.GROUP?.linksAt ? `https://${env.GROUP.linksAt}` : requestUrl ? linkBase(env, requestUrl) : env.SITE_ORIGIN;

/** The test site (staging.…) shows a banner, is hidden from search engines and expects no real mail. */
export const isStaging = (env: Env) => env.ENVIRONMENT === "staging";
