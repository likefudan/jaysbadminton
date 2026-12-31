/// <reference types="vite/client" />
import { afterEach, describe, expect, it } from "vitest";
import { checkUsername } from "../src/shared/rules";
import { compilePatterns, matchMessage } from "../src/shared/translate";
import { eventCardText, siteCardText } from "../src/shared/shareCard";
import { STYLES } from "../src/shared/themes";
import { STATUS_ZH } from "../src/shared/types";
import { ADMIN_MESSAGES } from "../src/web/adminMessages";
import { FIGURE_MESSAGES } from "../src/web/figureMessages";
import { GROUP_MESSAGES } from "../src/web/groupMessages";
import { activate, addMessages, fmtDate, t, tm } from "../src/web/lang";
import { MEMBER_MESSAGES } from "../src/web/messages";
import { OWNER_TERMS, PRIVACY, TERMS } from "../src/web/pages/legalText";

const sources = import.meta.glob("../src/web/**/*.{ts,tsx}", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

const CALL = /\b(?:t|tx|tk)\(\s*"((?:[^"\\]|\\.)*)"/g;
// The language names and the 文A icon are the same in every language; the privacy policy and terms
// carry all three languages in legalText.ts; site.ts holds only the default site name, a brand.
const NOT_PAGES =
  /messages\.ts|adminMessages\.ts|groupMessages\.ts|figureMessages\.ts|lang\.ts|site\.ts|LangSwitch|legalText\.ts/;
const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

// As in a browser that reads 繁體 or English (main.tsx fetches them), and then
// as on the 管理页, whose code brings its texts along (pages/adminPages.ts).
addMessages(MEMBER_MESSAGES);
addMessages(ADMIN_MESSAGES);
addMessages(GROUP_MESSAGES); // pages/Groups.tsx, Manage.tsx and RallyLook.tsx bring their own
addMessages(FIGURE_MESSAGES); // 群概况, pages/Figures.tsx, in 设置 and in 管理
/** Every text of every file, as a browser has them once it has opened every page. */
const MESSAGES = { ...MEMBER_MESSAGES, ...ADMIN_MESSAGES, ...GROUP_MESSAGES, ...FIGURE_MESSAGES };
// Only these download with the 管理页; every other file's texts must be in messages.ts.
const ADMIN_ONLY = /\/pages\/Admin[A-Za-z]*\.tsx$|\/pages\/admin\/.*\.tsx$|\/pages\/adminPages\.ts$/;

afterEach(() => {
  activate("zh-CN");
});

describe("translations", () => {
  it("has 繁體 and English for every text the pages look up", () => {
    const missing: string[] = [];
    for (const src of Object.values(sources))
      for (const m of src.matchAll(CALL)) {
        const key = JSON.parse(`"${m[1]}"`) as string;
        if (!MESSAGES[key]) missing.push(key);
      }
    expect(missing).toEqual([]);
  });

  it("never translates one text two ways (the admin pages' file would win once loaded)", () => {
    // 入群编号 「{n} 号」 came out as "Court {n}" after an admin page loaded (2026-11-17).
    const files = [MEMBER_MESSAGES, ADMIN_MESSAGES, GROUP_MESSAGES, FIGURE_MESSAGES];
    const clash = files.flatMap((a, i) =>
      files
        .slice(i + 1)
        .flatMap((b) => Object.keys(b).filter((k) => a[k] && JSON.stringify(a[k]) !== JSON.stringify(b[k]))),
    );
    expect(clash).toEqual([]);
  });

  it("keeps every text a member's page shows out of the admin pages' file", () => {
    const missing = new Set<string>();
    for (const [file, src] of Object.entries(sources)) {
      if (
        ADMIN_ONLY.test(file) ||
        /\/pages\/(Groups|Manage|manage\/\w+|ManageHealth|ManagePin|ManageSettings|Figures|RallyLook|RallyHome|rally\/\w+|ScanGroup)\.tsx$/.test(
          file,
        )
      )
        continue;
      for (const m of src.matchAll(CALL)) {
        const key = JSON.parse(`"${m[1]}"`) as string;
        if (!MEMBER_MESSAGES[key]) missing.add(key);
      }
    }
    expect([...missing]).toEqual([]);
  });

  it("brings every text of 我的群 and 管理 along with those pages", () => {
    const missing = new Set<string>();
    for (const [file, src] of Object.entries(sources))
      if (
        /\/pages\/(Groups|Manage|manage\/\w+|ManageHealth|ManagePin|ManageSettings|Figures|RallyLook|RallyHome|rally\/\w+|ScanGroup)\.tsx$/.test(
          file,
        )
      )
        for (const m of src.matchAll(CALL)) {
          const key = JSON.parse(`"${m[1]}"`) as string;
          if (!MEMBER_MESSAGES[key] && !GROUP_MESSAGES[key] && !FIGURE_MESSAGES[key]) missing.add(key);
        }
    expect([...missing]).toEqual([]);
  });

  it("leaves no Chinese outside t() on any page, the admin pages included", () => {
    const left: string[] = [];
    for (const [file, src] of Object.entries(sources)) {
      if (NOT_PAGES.test(file)) continue;
      const code = src
        .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/(^|[^:"'`])\/\/.*$/gm, "$1")
        .replace(CALL, "");
      for (const line of code.split("\n")) if (/[一-鿿]/.test(line)) left.push(`${file}: ${line.trim()}`);
    }
    expect(left).toEqual([]);
  });

  it("keeps every placeholder in both translations", () => {
    for (const [key, m] of Object.entries(MESSAGES)) {
      expect(placeholders(m.tw), key).toEqual(placeholders(key));
      if (m.en) expect(placeholders(m.en), key).toEqual(placeholders(key));
    }
  });

  it("covers the words shared code hands to the pages", () => {
    const shared = [
      ...Object.values(STATUS_ZH),
      ...STYLES.flatMap((s) => s.accents.map((a) => a.name)),
      ...siteCardText("").lines,
      siteCardText("").hint,
    ];
    for (const status of ["open", "closed"] as const)
      shared.push(eventCardText("", { status, date: "2026-10-06" } as never).hint);
    shared.push(eventCardText("", { status: "cancelled", date: "2026-10-06" } as never).lines[0]!); // 本场已取消
    expect(shared.filter((s) => s && !MESSAGES[s])).toEqual([]);
  });
});

describe("privacy policy and terms", () => {
  it("say the same things in every language", () => {
    // Same sections, same paragraphs and list lengths: a sentence added in one language only fails here.
    const shape = (doc: (typeof PRIVACY)["en"]) =>
      doc.sections.map((s) => s.body.map((b) => (typeof b === "string" ? "p" : b.length)));
    for (const doc of [PRIVACY, TERMS, OWNER_TERMS]) {
      expect(shape(doc["zh-TW"])).toEqual(shape(doc["zh-CN"]));
      expect(shape(doc.en)).toEqual(shape(doc["zh-CN"]));
    }
  });
});

describe("t / tm", () => {
  it("falls back to the Chinese and fills placeholders", () => {
    expect(t("最多 {n} 个朋友", { n: 3 })).toBe("最多 3 个朋友");
    activate("en");
    expect(t("最多 {n} 个朋友", { n: 3 })).toBe("Up to 3 friends");
    // One of a thing is in the singular.
    expect(t("最多 {n} 个朋友", { n: 1 })).toBe("Up to 1 friend");
    expect(t("没有这条")).toBe("没有这条");
    expect(t("撤销@undo")).toBe("Undo");
    expect(t("撤销")).toBe("Remove");
    activate("zh-CN");
    expect(t("撤销@undo")).toBe("撤销");
    expect(t("不用加 @")).toBe("不用加 @");
    activate("zh-TW");
    expect(t("我的活动")).toBe("我的活動");
  });

  it("translates server and form-check messages, numbers included", () => {
    activate("en");
    expect(tm(checkUsername("a".repeat(30))!)).toBe("Usernames can be at most 20 characters");
    expect(tm("找不到这个活动")).toBe("Event not found");
    expect(tm("服务器说了别的")).toBe("服务器说了别的");
    expect(tm("请填写邮箱 或 昵称")).toBe("请填写邮箱 或 昵称");
  });

  it("translates what a member's own pages check from the members' texts alone", () => {
    // Members no longer download the admin pages' texts (main.tsx): the names they type are checked on
    // the page (ApplicationFields, Profile, FriendsEditor), and those messages must be in messages.ts.
    const patterns = compilePatterns(MEMBER_MESSAGES);
    const said = ["", "a".repeat(30), "a b", "a😀", ".a"].map((name) => checkUsername(name)!);
    expect(said.filter((s) => !matchMessage(MEMBER_MESSAGES, patterns, s))).toEqual([]);
  });

  it("writes dates the way each language does", () => {
    expect(fmtDate("2026-10-06")).toBe("2026年10月6日 周二");
    activate("zh-TW");
    expect(fmtDate("2026-10-06", false)).toBe("10月6日 週二");
    activate("en");
    expect(fmtDate("2026-10-06")).toBe("Tue, Oct 6, 2026");
  });
});
