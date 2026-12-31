/// <reference types="vite/client" />
import { describe, expect, it } from "vitest";

/**
 * The app's package (ios-app/www) has no pages of its own (Ke Li 2026-12-25: 「iOS App 和 Web App 两者保持
 * 一致… 以后只要改一边」). Every page people see is the website's (src/web), where it is written once
 * for the browser and the app; what only a phone can do (Apple's and Google's sheets, the scanner, push)
 * is reached from those pages through src/web/native.ts. The package keeps what must work before any page
 * of the website is open, and draws one thing: 「连不上网」.
 *
 * These checks fail when the package grows a page again. The way out is not to lengthen the lists below:
 * build the page in src/web, and show it in the app as the website shows it.
 */
const files = import.meta.glob("../ios-app/www/*", { query: "?raw", import: "default", eager: true }) as Record<
  string,
  string
>;
const file = (name: string) => files[`../ios-app/www/${name}`]!;
/** Without its comments: what the code itself holds. */
const code = (source: string) => source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
/** A run of Chinese, with what stands inside it. */
const chinese = (source: string) => source.match(/[\u4e00-\u9fff][\u4e00-\u9fff，。、：！？ ]*/g) ?? [];

import capacitor from "../ios-app/capacitor.config.json";

describe("the app's own bridge", () => {
  it("opens only the website and the groups' earlier addresses inside the app, by name", () => {
    // A page shown inside the app can reach what the app keeps (its pass among it), so no "*": a new
    // address under llmat.dev is not let in by itself. Anything else opens in the phone's browser.
    const hosts = capacitor.server.allowNavigation;
    expect(hosts.filter((h) => h.includes("*"))).toEqual([]);
    expect(hosts).toContain("badminton.llmat.dev");
    for (const from of Object.keys(
      JSON.parse(/moved: (\{[\s\S]*?\n {2}\})/.exec(code(file("config.js")))![1]!.replace(/,(\s*\})/, "$1")),
    ))
      expect(hosts).toContain(new URL(from).hostname);
  });
});

describe("the app's package has no pages of its own", () => {
  it("holds only its first page", () => {
    expect(Object.keys(files).sort()).toEqual(
      ["config.js", "icon.png", "index.html", "launcher.css", "launcher.js"].map((f) => `../ios-app/www/${f}`),
    );
    expect(code(file("index.html")).match(/<(script|link)\b[^>]*>/g)).toEqual([
      '<link rel="stylesheet" href="launcher.css">',
      '<script src="config.js">',
      '<script src="launcher.js">',
    ]);
  });

  it("says nothing but 连不上网", () => {
    const js = code(file("launcher.js"));
    // All the words it has, in the three languages: the offline notice.
    const at = js.indexOf("const OFFLINE = {");
    const table = js.slice(at, js.indexOf("};", at));
    expect(at).toBeGreaterThan(0);
    expect(chinese(table)).toEqual([
      "连不上网",
      "请检查网络，然后再试一次。",
      "再试一次",
      "連不上網路",
      "請檢查網路，然後再試一次。",
      "再試一次",
    ]);
    expect(table).toContain('en: ["Can\'t connect", "Check your connection and try again.", "Try again"]');
    // Nothing else in the package is in Chinese, so nothing else is said to anyone.
    expect(chinese(js.replace(table, ""))).toEqual([]);
    for (const name of ["config.js", "index.html", "launcher.css"]) expect(chinese(code(file(name))), name).toEqual([]);
  });

  it("draws nothing but that notice", () => {
    const js = code(file("launcher.js"));
    // A title, a line and a button; no markup written as text, no forms, no pictures.
    expect(js.match(/createElement\("(\w+)"\)/g)).toEqual([
      'createElement("h1")',
      'createElement("p")',
      'createElement("button")',
    ]);
    expect(js).not.toMatch(/innerHTML|insertAdjacent|document\.write|\.append\(|appendChild/);
    expect(js.match(/replaceChildren\(/g)).toHaveLength(1);
    // It asks the 总入口 only what signs a page in or out; lists of groups and events are pages of the website.
    expect([...new Set(js.match(/"\/api\/[\w/]+"/g))].sort()).toEqual([
      '"/api/app/enter"',
      '"/api/app/groups"',
      '"/api/app/signout"',
    ]);
    // And it stays small: the first page was 776 lines of pages before, and 409 of styles.
    expect(file("launcher.js").split("\n").length).toBeLessThan(360);
    expect(file("launcher.css").split("\n").length).toBeLessThan(90);
  });
});
