import type { Figures } from "../../src/shared/figures";
import { DEFAULT_TZ, toLocal } from "../../src/shared/time";

/** 群概况 of a group that has run for a while, with this month's AI use. */
export const FIGURES: Figures = {
  members: 86,
  came: 52,
  events: 11,
  average: 18,
  weeks: [2, 3, 2, 3, 3, 0, 3, 3, 2, 3, 3, 1],
  last: "2026-12-21",
  next: null,
  venues: [
    { name: "Smash Center", city: "Milpitas", n: 21 },
    { name: "City Gym", city: "", n: 7 },
  ],
  going: 1,
  unpaid: 2,
  ai: [
    {
      month: toLocal(new Date(), DEFAULT_TZ).date.slice(0, 7),
      photos: 40,
      used: [
        { use: "photo", model: "claude-opus-5", input: 1_000_000, output: 0 },
        { use: "photo", model: "gpt-x", input: 300_000, output: 0 },
      ],
    },
  ],
  cap: 200,
};
