import { LIKE_TITLES } from "./rules";

/**
 * A group's own 称号 (Ke Li 2026-12-31: 「群主可以自己干，说我要增加一个人生导师的标签，或者是我要去掉一个…的标签…
 * 或者他说我要给每个人可以贴两个标签」). Every group starts with the ones of LIKE_TITLES; its Owner and admins
 * stop any of them, add their own, and say how many a like may carry.
 *
 * Nothing is ever deleted: a 称号 that was given stays with the likes that carry it, so one that is no
 * longer wanted is stopped (`off`): it can't be picked any more, and shows as before where it was given.
 * An added one has an id of its own (g1, g2 …) that is never used again. What they write is theirs to
 * decide (Ke Li 2026-12-31: 「可以给群主一些信任…不用专门做审查了」); 举报不当内容 and 问题反馈 are for the rest.
 */
export interface TitleName {
  id: string;
  /** Its name: a key of the texts for one of ours, as typed for a group's own. */
  zh: string;
  /** A group's own in 繁體 and English, where they gave them. */
  tw: string | null;
  en: string | null;
  /** One of ours (LIKE_TITLES): its 繁體 and English are the website's. */
  builtin: boolean;
}
export type GroupTitle = TitleName & { off: boolean };

/** What a group keeps of it (setting `like_titles`): only what differs from ours. */
export interface TitlesKept {
  /** Ours that are stopped. */
  off: string[];
  own: { id: string; zh: string; tw?: string; en?: string; off?: boolean }[];
  /** The number of the next one added. */
  next: number;
}

/** How many 称号 a like may carry. */
export const TITLES_EACH = [1, 2, 3] as const;
export const DEFAULT_TITLES_EACH = 1;
/** How many may be on at once: more would not fit under the faces of the 点赞 panel. */
export const TITLES_ON_MAX = 12;
/** A name's length, in letters: ours have four (Chinese) to fifteen (English). */
export const TITLE_ZH_MAX = 8;
/** The sentence that asks for changes (说一句话改称号). */
export const TITLE_ASK_MAX = 200;
export const TITLE_EN_MAX = 24;

export const NO_TITLES: TitlesKept = { off: [], own: [], next: 1 };

/** As kept, whatever was written there. */
export function readTitlesKept(kept: string | null | undefined): TitlesKept {
  try {
    const v = JSON.parse(kept || "null") as Partial<TitlesKept> | null;
    if (!v || typeof v !== "object") return NO_TITLES;
    const own = (Array.isArray(v.own) ? v.own : []).filter((x) => x && typeof x.id === "string" && !!x.zh);
    return {
      off: (Array.isArray(v.off) ? v.off : []).filter((x) => typeof x === "string"),
      own,
      next: Math.max(Number.isInteger(v.next) ? v.next! : 1, own.length + 1),
    };
  } catch {
    return NO_TITLES;
  }
}

/** Every 称号 of a group, ours first and then its own in the order they were added; the stopped ones too. */
export const titlesOf = (k: TitlesKept): GroupTitle[] => [
  ...LIKE_TITLES.map((x) => ({
    id: x.id as string,
    zh: x.label as string,
    tw: null,
    en: null,
    builtin: true,
    off: k.off.includes(x.id),
  })),
  ...k.own.map((x) => ({ id: x.id, zh: x.zh, tw: x.tw || null, en: x.en || null, builtin: false, off: !!x.off })),
];

/** The 称号 a like carries, as kept in like_titles.title: their ids with commas between. */
export const splitTitles = (kept: string | null | undefined) => (kept ? kept.split(",").filter(Boolean) : []);
