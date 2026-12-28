/**
 * Appearance = one of seven colour schemes (Ke Li 2026-12-26; eight until 荧光 went), each shown as the app's icon in its
 * colours. The Owner picks the group's default in settings; each visitor can override it (and
 * light/dark) on their own phone. The palettes live in styles/themes.css, keyed by data-accent on
 * <html>; `icon` is what the picker and the top bar's mark draw (shared/courtMark.ts).
 */
export const STYLES = [
  {
    id: "court",
    name: "配色",
    accents: [
      { id: "night", name: "夜场", swatch: ["#23262e", "#0b0c10"], line: "#ffffff", ball: "#c9f227" },
      { id: "flame", name: "烈焰橙", swatch: ["#ff7a3d", "#f0401f"], line: "#ffffff", ball: "#ffffff" },
      { id: "coral", name: "珊瑚", swatch: ["#e8a588", "#c9785a"], line: "#ffffff", ball: "#ffffff" },
      { id: "green", name: "球场绿", swatch: ["#1cc47a", "#06875a"], line: "#ffffff", ball: "#ffffff" },
      { id: "teal", name: "青绿", swatch: ["#19c2b8", "#0a7f86"], line: "#ffffff", ball: "#ffffff" },
      { id: "blue", name: "电光蓝", swatch: ["#3d7dff", "#1b3fd6"], line: "#ffffff", ball: "#ffffff" },
      { id: "violet", name: "紫青", swatch: ["#9680d6", "#60acc4"], line: "#ffffff", ball: "#ffffff" },
    ],
  },
] as const;

type Style = (typeof STYLES)[number];
export type StyleId = Style["id"];
export type ThemeId = { [S in Style as S["id"]]: `${S["id"]}-${S["accents"][number]["id"]}` }[StyleId];

export interface Theme {
  id: ThemeId;
  style: StyleId;
  accent: string;
  name: string;
  /** The icon's background, top left to bottom right. */
  swatch: readonly [string, string];
  /** The icon's court lines and its shuttle. */
  line: string;
  ball: string;
}

export const THEMES: Theme[] = STYLES.flatMap((s) =>
  s.accents.map((a) => ({
    id: `${s.id}-${a.id}` as ThemeId,
    style: s.id,
    accent: a.id,
    name: a.name,
    swatch: a.swatch,
    line: a.line,
    ball: a.ball,
  })),
);

export const DEFAULT_THEME: ThemeId = "court-night";
export const isTheme = (v: unknown): v is ThemeId => THEMES.some((t) => t.id === v);

/**
 * Looks from before these schemes, mapped to the nearest one: the 简约 / 极光 pairs of 2026, and
 * the seven palette names before those. 紫青 is 极光's old first accent, brought back.
 */
export const LEGACY_THEMES: Record<string, ThemeId> = {
  "minimal-coral": "court-coral",
  "minimal-ocean": "court-blue",
  "minimal-forest": "court-green",
  "minimal-grape": "court-violet",
  "aurora-violet": "court-violet",
  "aurora-sunset": "court-flame",
  "aurora-sea": "court-blue",
  "aurora-mint": "court-teal",
  lagoon: "court-coral",
  ocean: "court-blue",
  grape: "court-violet",
  sunset: "court-coral",
  sakura: "court-flame",
  forest: "court-green",
  graphite: "court-blue",
  // 莓红 was one of the eight for two days (Ke Li 2026-12-28: 紫青 back in its place).
  "court-berry": "court-flame",
  // 荧光 was 夜场 with yellow-green letters on its buttons and lines in its mark, the same on a dark
  // page: one of the two is enough (Ke Li 2026-12-28).
  "court-volt": "court-night",
};

/** Any stored value, old or new, to a valid theme: a look somebody picked for themselves. */
export function normalizeTheme(v: unknown): ThemeId {
  if (isTheme(v)) return v;
  if (typeof v === "string" && v in LEGACY_THEMES) return LEGACY_THEMES[v]!;
  return DEFAULT_THEME;
}

/**
 * A group's stored default look. Coral was what every group got without anyone picking it, so an old
 * coral is read as "no pick" and becomes today's default; any other old look was the Owner's choice.
 */
export function normalizeSiteTheme(v: unknown): ThemeId {
  if (v === "minimal-coral" || v === "lagoon" || v === "sunset") return DEFAULT_THEME;
  return normalizeTheme(v);
}

export const themeById = (id: ThemeId): Theme => THEMES.find((t) => t.id === id)!;

/** A site's own icon colour (sites.json "icon") as the 总入口 shows it, also for a group that moved from such a site. */
export const ICON_COLORS: Record<string, string> = { blue: "#3d7bd9", green: "#3aa564", purple: "#9b7fa8" };

/**
 * Colours of the share images, by accent. 活动/网站 cards follow the Owner's default look so the
 * images all match (a group of the website of all groups has its tag colour instead, groupTags.ts);
 * the personal 年度回顾 image follows the member's own look (Ke Li 2026-11-11).
 * `from`/`to` is the background, dark enough at the bottom for white words; `link` is the address
 * under the QR code; `ink` shades the QR code from its centre outward, all dark enough on white
 * for phone cameras.
 */
export interface ShareColours {
  from: string;
  to: string;
  link: string;
  ink: readonly [string, string, string];
  /** The words over the background; white where none is given. */
  text?: string;
}
export const SHARE_COLOURS: Record<string, ShareColours> = {
  night: { from: "#2c303a", to: "#0b0c10", link: "#23262e", ink: ["#0b0c10", "#23262e", "#3a3f4b"] },
  flame: { from: "#ff7a3d", to: "#d2330f", link: "#c93a0c", ink: ["#5e1703", "#8a2607", "#b0340c"] },
  coral: { from: "#e29a7b", to: "#b5634a", link: "#bf6f52", ink: ["#5a2214", "#7e3a24", "#9c4a2c"] },
  green: { from: "#1cc47a", to: "#06754e", link: "#087a50", ink: ["#04321f", "#064d31", "#086843"] },
  teal: { from: "#19c2b8", to: "#086d74", link: "#0b7a80", ink: ["#043437", "#064f54", "#086a70"] },
  blue: { from: "#3d7dff", to: "#1735b8", link: "#2448c8", ink: ["#0b1a5c", "#132a8a", "#1c3cb4"] },
  violet: { from: "#9680d6", to: "#4f8fb0", link: "#5b4bb0", ink: ["#2a2060", "#40338a", "#5646ac"] },
};
export const shareColours = (id: ThemeId): ShareColours => SHARE_COLOURS[themeById(id).accent] ?? SHARE_COLOURS.night!;
