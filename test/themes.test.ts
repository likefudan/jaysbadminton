import { describe, expect, it } from "vitest";
import { appIconSvg } from "../src/shared/courtMark";
import {
  DEFAULT_THEME,
  LEGACY_THEMES,
  normalizeSiteTheme,
  normalizeTheme,
  SHARE_COLOURS,
  THEMES,
  themeById,
} from "../src/shared/themes";
import favicon from "../src/web/public/favicon.svg?raw";
import iconFile from "../src/web/public/icon.svg?raw";
import init from "../src/web/public/theme-init.js?raw";

describe("the schemes", () => {
  it("has seven, 夜场 first and the default", () => {
    expect(THEMES).toHaveLength(7);
    expect(THEMES[0]!.id).toBe(DEFAULT_THEME);
    expect(themeById(DEFAULT_THEME).name).toBe("夜场");
  });

  it("gives each its share picture colours", () => {
    for (const t of THEMES) expect(SHARE_COLOURS[t.accent], t.id).toBeDefined();
  });

  it("keeps a look picked before them as its nearest", () => {
    for (const to of Object.values(LEGACY_THEMES)) expect(THEMES.map((t) => t.id)).toContain(to);
    expect(normalizeTheme("minimal-coral")).toBe("court-coral");
    expect(normalizeTheme("aurora-mint")).toBe("court-teal");
    // 莓红 left the eight (Ke Li 2026-12-28); 紫青 came back for the looks it was mapped away from.
    expect(normalizeTheme("court-berry")).toBe("court-flame");
    expect(normalizeTheme("aurora-violet")).toBe("court-violet");
    // 荧光 was 夜场 but for the letters on its buttons: whoever had it has 夜场 (Ke Li 2026-12-28).
    expect(normalizeTheme("court-volt")).toBe("court-night");
    expect(normalizeTheme("nonsense")).toBe(DEFAULT_THEME);
  });

  it("takes a group's old default coral, which nobody picked, as today's default", () => {
    expect(normalizeSiteTheme("minimal-coral")).toBe(DEFAULT_THEME);
    expect(normalizeSiteTheme("minimal-forest")).toBe("court-green");
    expect(normalizeSiteTheme("court-coral")).toBe("court-coral");
  });

  it("maps the same old looks before the first paint", () => {
    for (const [from, to] of Object.entries(LEGACY_THEMES))
      expect(init, from).toMatch(new RegExp(`"?${from}"?: "${to}"`));
    expect(init).toContain(`"${DEFAULT_THEME}"`);
  });
});

describe("the app's icon files", () => {
  // scripts/app-icons.mjs draws them; a change to the mark or the default scheme must be drawn again.
  it("are the mark in the default scheme", () => {
    const icon = appIconSvg(themeById(DEFAULT_THEME), 112);
    expect(iconFile).toBe(icon);
    expect(favicon).toBe(icon);
  });
});
