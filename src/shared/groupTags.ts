import type { ShareColours } from "./themes";
/**
 * The colours a group's mark can have on its events' cards: the edge down the left and the tag with its
 * name (src/web/groupMark.tsx). A set of their own, apart from the eight looks of 外观 (themes.ts), so
 * that a group's mark never is the colour of the card it sits on whichever look one picked (Ke Li
 * 2026-12-28: 「app 的外观是我们这几套配色，然后群的标签颜色应该是另一套颜色」 … 「那就方案二吧」). All
 * light, with the name in dark letters: lighter than every look's colour, and at least 19 (CIE76) from
 * each. The last four are old colours of ours made light (琥珀黄, 玫瑰粉, 青绿, 森林绿), as she asked.
 *
 * Its Owner picks one in the group's 设置; until then a group has the one its number gives it in turn,
 * so that groups nobody set anything for can still be told apart. Never asked for when applying
 * (Ke Li 2026-12-26).
 */
export const GROUP_TAGS = [
  { id: "peach", name: "蜜桃", hex: "#ffc9a8" },
  { id: "lemon", name: "柠檬", hex: "#ffe08a" },
  { id: "lime", name: "青柠", hex: "#cdeb8b" },
  { id: "mint", name: "薄荷", hex: "#a8e6c4" },
  { id: "sky", name: "天空", hex: "#a9d8f5" },
  { id: "periwinkle", name: "长春花", hex: "#b9c2f7" },
  { id: "lilac", name: "丁香", hex: "#dcb8f2" },
  { id: "sakura", name: "樱花", hex: "#f9b6cf" },
  { id: "amber", name: "琥珀", hex: "#e8b266" },
  { id: "rose", name: "玫瑰", hex: "#e88aac" },
  { id: "celadon", name: "青瓷", hex: "#8fd0cf" },
  { id: "sage", name: "鼠尾草", hex: "#b4c9a6" },
] as const;

export type GroupTagId = (typeof GROUP_TAGS)[number]["id"];

export const isGroupTag = (v: unknown): v is GroupTagId => GROUP_TAGS.some((c) => c.id === v);

// In turn by a group's number, far apart first: groups made one after the other don't look alike.
const TURN: GroupTagId[] = [
  "sky",
  "peach",
  "mint",
  "lilac",
  "lemon",
  "rose",
  "celadon",
  "lime",
  "sakura",
  "periwinkle",
  "amber",
  "sage",
];

/** The one a group has until its Owner picks: by its number. */
export const tagInTurn = (number: number): GroupTagId => TURN[Math.abs(Math.trunc(number) || 0) % TURN.length]!;

/** A group's mark colour: the one its Owner picked, else the one in turn. */
export const groupTagOf = (g: { tag: string | null; number: number }): string => {
  const id = isGroupTag(g.tag) ? g.tag : tagInTurn(g.number);
  return GROUP_TAGS.find((c) => c.id === id)!.hex;
};

/** A tag colour made darker: `part` of it, the rest black. The shade of the letters on it is 0.33. */
export function shadeOf(hex: string, part: number): string {
  const n = Number.parseInt(hex.slice(1), 16);
  const one = (v: number) =>
    Math.round(v * part)
      .toString(16)
      .padStart(2, "0");
  return `#${one((n >> 16) & 255)}${one((n >> 8) & 255)}${one(n & 255)}`;
}

const HEX = /^#[0-9a-f]{6}$/i;
/**
 * A group's share pictures in its tag colour (Ke Li 2026-12-28, picked on the drawing): the light
 * colour as ground, a little deeper at the bottom, with the words and the QR code in its dark shade.
 * Nothing for what is not a colour.
 */
export function tagShareColours(hex: unknown): ShareColours | undefined {
  if (typeof hex !== "string" || !HEX.test(hex)) return undefined;
  const dark = shadeOf(hex, 0.26);
  return {
    from: hex,
    to: shadeOf(hex, 0.86),
    link: dark,
    ink: [shadeOf(hex, 0.18), dark, shadeOf(hex, 0.34)],
    text: dark,
  };
}
