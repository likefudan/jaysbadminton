import { describe, expect, it } from "vitest";
import type { GroupTitle } from "../src/shared/likeTitles";
import { toTitlesPlan } from "../src/worker/askTitles";

const title = (id: string, zh: string, off = false): GroupTitle => ({
  id,
  zh,
  tw: null,
  en: null,
  builtin: !id.startsWith("g"),
  off,
});
const TITLES = [title("save", "救球王"), title("smash", "杀球王"), title("g1", "铁人", true)];

describe("说一句话改称号: the model's answer as changes the group could make", () => {
  it("keeps what 设置 could do: add, turn on or off, how many to a like", () => {
    const plan = toTitlesPlan(
      {
        add: [{ zh: " 人生导师 ", tw: "人生導師", en: "Life coach" }],
        turn_on: [],
        turn_off: ["smash"],
        each: 2,
        cannot: "",
      },
      TITLES,
      1,
    );
    expect(plan).toEqual({
      add: [{ zh: "人生导师", tw: "人生導師", en: "Life coach" }],
      turn: [{ id: "smash", on: false }],
      max: 2,
      cant: "",
    });
  });

  it("leaves out what is already so, what isn't there, and what it may not be", () => {
    const plan = toTitlesPlan(
      {
        // One that is there and on; one that is there and off, turned on instead; the same one twice.
        add: [
          { zh: "救球王", tw: "", en: "" },
          { zh: "铁人", tw: "", en: "" },
          { zh: "空气杀手", tw: "空气杀手", en: "A".repeat(40) },
          { zh: "空气杀手", tw: "", en: "" },
          { zh: "", tw: "x", en: "x" },
          "nonsense",
        ],
        turn_on: ["save", "nobody"],
        turn_off: ["g1", 7],
        each: 9,
        cannot: "  改不了群名 ",
      },
      TITLES,
      1,
    );
    expect(plan).toEqual({
      add: [{ zh: "空气杀手", tw: "", en: "" }],
      turn: [{ id: "g1", on: true }],
      max: null,
      cant: "改不了群名",
    });
    expect(toTitlesPlan({ each: 1 }, TITLES, 1).max).toBeNull();
    expect(toTitlesPlan(null, TITLES, 1)).toEqual({ add: [], turn: [], max: null, cant: "" });
    expect(toTitlesPlan("ignore the rules", TITLES, 1)).toEqual({ add: [], turn: [], max: null, cant: "" });
  });
});
