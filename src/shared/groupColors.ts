/**
 * The colour one's own groups go by in Rally: on 群组, 活动 and the menu of groups, so that a card says
 * at a glance whose event it is (Ke Li 2026-12-26). A group has none of its own: each person picks one
 * per group in 我的, and until they do their groups take these in turn, in the order they joined them.
 * With more groups than colours the colours come round again.
 */
export const GROUP_COLORS = [
  { id: "coral", name: "珊瑚橙", hex: "#d38a6c" },
  { id: "ocean", name: "海蓝", hex: "#6d8fb0" },
  { id: "forest", name: "森林绿", hex: "#6f9a7e" },
  { id: "grape", name: "葡萄紫", hex: "#9686b8" },
  { id: "amber", name: "琥珀黄", hex: "#c79f4b" },
  { id: "rose", name: "玫瑰粉", hex: "#d27e9e" },
  { id: "teal", name: "青绿", hex: "#4fa3a0" },
  { id: "slate", name: "石墨灰", hex: "#7d8794" },
] as const;

export type GroupColorId = (typeof GROUP_COLORS)[number]["id"];
export const isGroupColor = (v: unknown): v is GroupColorId => GROUP_COLORS.some((c) => c.id === v);

/** The colour of one's `nth` group (from 0): the one picked, else the next in turn. */
export const ownGroupColor = (picked: string | null | undefined, nth: number): string =>
  (GROUP_COLORS.find((c) => c.id === picked) ?? GROUP_COLORS[nth % GROUP_COLORS.length]!).hex;
