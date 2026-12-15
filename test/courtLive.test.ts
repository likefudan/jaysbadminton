import { describe, expect, it } from "vitest";
import type { QueueCourt } from "../src/shared/courtQueue";
import { liveLines } from "../src/web/courtLive";

const NOW = Date.parse("2026-12-15T04:00:00Z");
const at = (min: number) => new Date(NOW + min * 60_000).toISOString();
const court = (court: number, startsAt: string | null, endsAt: string): QueueCourt => ({
  id: court,
  court,
  position: startsAt ? 1 : 0,
  startsAt,
  endsAt,
  accounts: ["a"],
  createdBy: "Ke",
  createdAt: at(-5),
  updatedBy: "Ke",
  updatedAt: at(-5),
});

describe("the 球场排队 lines on the Lock Screen", () => {
  it("puts the groups waiting first, the soonest on top, then the courts in play", () => {
    const lines = liveLines(
      { courts: [court(3, null, at(20)), court(9, at(30), at(75)), court(6, at(10), at(55)), court(1, null, at(8))] },
      NOW,
    );
    expect(lines.map((l) => `${l.court} ${l.text}`)).toEqual(["6号 上场", "9号 上场", "1号 下场", "3号 下场"]);
    expect(lines[0]).toEqual({ court: "6号", text: "上场", at: at(10), playing: false });
    expect(lines[2]!.at).toBe(at(8));
  });

  it("leaves out a court whose round is over, and keeps to four lines", () => {
    expect(liveLines({ courts: [court(2, null, at(-1))] }, NOW)).toEqual([]);
    const many = [1, 2, 3, 4, 5, 6].map((n) => court(n, null, at(n)));
    expect(liveLines({ courts: many }, NOW)).toHaveLength(4);
  });
});
