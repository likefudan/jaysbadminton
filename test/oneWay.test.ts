/// <reference types="vite/client" />
import { describe, expect, it } from "vitest";

/**
 * One way of writing each thing (CLAUDE.md): what is still written by hand beside the common parts is
 * counted here, and a count only goes down. More than its number: use the part CLAUDE.md names.
 * Well below it: lower the number, so that it cannot come back. (A few below pass, so that two pull
 * requests that each take one away do not break main together.)
 */
const SLACK = 5;
const load = (files: Record<string, unknown>) => files as Record<string, string>;
const pages = load(
  import.meta.glob(["../src/web/**/*.tsx", "!../src/web/ui/**"], { query: "?raw", import: "default", eager: true }),
);
const styles = load(import.meta.glob("../src/web/**/*.css", { query: "?raw", import: "default", eager: true }));

/** A class name in class="…", or in the texts of class={…}. */
const cls = (name: string) => new RegExp(`class=(?:"|\\{[^}]*?["\`])[^"\`]*(?<![\\w-])${name}(?![\\w-])`, "g");

const routes = load(import.meta.glob("../src/worker/routes/*.ts", { query: "?raw", import: "default", eager: true }));
const scripts = load(import.meta.glob("../src/web/**/*.{ts,tsx}", { query: "?raw", import: "default", eager: true }));

const BY_HAND: [what: string, where: Record<string, string>, found: RegExp, count: number][] = [
  ["switches (ui/Switch.tsx)", pages, /role="switch"/g, 0],
  ["保存 buttons (ui/SaveButton.tsx)", pages, /t\("已保存"\)\s*:\s*t\("保存"\)/g, 0],
  ["checkboxes", pages, /type="checkbox"/g, 4],
  ["error lines (ui/Oops.tsx)", pages, /class="error"/g, 21],
  // Three are the parts' own: SportSheet.tsx (two) and Panel.tsx.
  ["dialogs (SportSheet.tsx, Panel.tsx)", pages, /role="(?:alert)?dialog"/g, 6],
  ["set-row lines (ui/Row.tsx)", pages, cls("set-row"), 3],
  ["menu-row lines (ui/Row.tsx)", pages, cls("menu-row"), 1],
  ["rs-row lines (ui/GroupRow.tsx)", pages, cls("rs-row"), 1],
  ["sp-row lines", pages, cls("sp-row"), 2],
  ["rl-row lines", pages, cls("rl-row"), 2],
  ["pt-row lines", pages, cls("pt-row"), 1],
  ["answers typed on the page alone (a type in shared/types.ts)", pages, /useApi<\{/g, 0],
  ["answers to a save typed where they are read (a type in shared/types.ts)", scripts, /\bapi<\{/g, 2],
  // But `{ ok: true }` and an error: an answer with fields is given its type, c.json<…>({ … }).
  ["answers a route writes with no type (c.json<…>)", routes, /c\.json\(\s*\{(?! ok: true \}\)| error)/g, 20],
  ["text sizes in px (--fs-…)", styles, /font-size:\s*[\d.]+px/g, 380],
];

const web = scripts;
const shared = Object.values(
  load(import.meta.glob("../src/shared/*.ts", { query: "?raw", import: "default", eager: true })),
).join("\n");

/**
 * What a route answers is one type in src/shared, given to the route and to the page that asks. A type
 * written in a page for an answer is a second copy, which goes on saying what the route said before it
 * changed. None is left; the list is for one that has to wait.
 */
const STILL_ON_THE_PAGE: string[] = [];

describe("what a route answers", () => {
  it("is a type of src/shared where a page asks for it", () => {
    const own = Object.entries(web).flatMap(([file, text]) =>
      [...new Set([...text.matchAll(/\b(?:useApi|api)<([A-Z]\w*)/g)].map((m) => m[1]!))]
        // `T` and the like: the caller's own type, passed on.
        .filter(
          (name) =>
            name.length > 1 &&
            !/^(?:Pick|Omit|Partial|Record)$/.test(name) &&
            !new RegExp(`export (?:interface|type) ${name}\\b`).test(shared),
        )
        .map((name) => `${file.replace("../src/web/", "")}: ${name}`),
    );
    expect(Object.keys(web).length).toBeGreaterThan(100);
    expect(
      own.filter((one) => !STILL_ON_THE_PAGE.includes(one)),
      "An answer's type written on the page: move it to src/shared/types.ts (rallyTypes.ts for /api/groups) and give it to the route's c.json<…>() too.",
    ).toEqual([]);
    expect(
      STILL_ON_THE_PAGE.filter((one) => !own.includes(one)),
      "Moved to src/shared: take these off STILL_ON_THE_PAGE in this test.",
    ).toEqual([]);
  });
});

describe("one way of writing each thing", () => {
  it.each(BY_HAND)("%s written by hand: no more than before", (what, where, found, count) => {
    const all = Object.entries(where).flatMap(([file, text]) => {
      const n = text.match(found)?.length ?? 0;
      return n ? [`${file.replace("../", "")}: ${n}`] : [];
    });
    const now = all.reduce((sum, line) => sum + Number(line.split(": ")[1]), 0);
    expect(Object.keys(where).length).toBeGreaterThan(5);
    const list = `\n${all.join("\n")}`;
    expect(
      now,
      `${what}: more by hand than before. Use the common part that CLAUDE.md names.${list}`,
    ).toBeLessThanOrEqual(count);
    expect(now, `${what}: ${now} left. Lower the number in this test to that.`).toBeGreaterThanOrEqual(count - SLACK);
  });
});
