import { describe, expect, it } from "vitest";
import { weekOf, weekStreak } from "../src/shared/streak";

describe("连续出勤 by the week", () => {
  it("puts Monday to Sunday in one week", () => {
    // 2026-12-14 is a Monday.
    expect(weekOf("2026-12-14")).toBe(weekOf("2026-12-20"));
    expect(weekOf("2026-12-13")).toBe(weekOf("2026-12-14") - 1);
    expect(weekOf("2026-12-21")).toBe(weekOf("2026-12-14") + 1);
  });
  it("counts weeks in a row up to this week", () => {
    expect(weekStreak(["2026-12-01", "2026-12-08", "2026-12-12", "2026-12-15"], "2026-12-15")).toBe(3);
  });
  it("keeps the run while this week has only begun", () => {
    expect(weekStreak(["2026-12-01", "2026-12-08"], "2026-12-15")).toBe(2);
  });
  it("ends the run at a week missed", () => {
    expect(weekStreak(["2026-11-24", "2026-12-08", "2026-12-15"], "2026-12-16")).toBe(2);
    expect(weekStreak(["2026-12-01"], "2026-12-15")).toBe(0);
    expect(weekStreak([], "2026-12-15")).toBe(0);
  });
  it("leaves out days still ahead", () => {
    expect(weekStreak(["2026-12-08", "2026-12-22"], "2026-12-15")).toBe(1);
  });
});
