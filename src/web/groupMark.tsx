import { useEffect, useState } from "preact/hooks";
import { BASE } from "./base";
import { chosenLang } from "./lang";
import { useAppearance } from "./site";
import { sportUi } from "./sport";

/**
 * Whose event a card is, under one's own 外观 (Ke Li 2026-12-28: 「它应该统一在我自己选的玫红这个主题下面」, then
 * 「按 B + C 做」): every card and an event's page are in the look one picked, and the group shows as an edge
 * of its colour down the card's left side and its name in a tag of that colour. The colour is the group's
 * own, the one its Owner set as its 默认外观 and the same for everyone (Ke Li 2026-12-28: 「让群主自己来设
 * 颜色。然后每个人呢只能设自己的主题色」), given as `--g` on the card.
 */
export type GroupMark = { name: string; color: string };

/** Group names end in 羽毛球, which English shows as Badminton. */
export const named = (name: string) =>
  chosenLang() === "en" ? name.replace(/\s*\u7fbd\u6bdb\u7403$/, " Badminton") : name;

/** The edge: the first thing in a card that has `--g`. */
export const GroupEdge = () => <i class="g-edge" aria-hidden="true" />;
export const GroupTag = ({ name }: { name: string }) => <span class="g-tag">{named(name)}</span>;

// How far apart two colours look (CIE76 over Lab): under about 18 they read as the same colour side by side.
const lab = (hex: string): [number, number, number] | null => {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex.trim());
  if (!m) return null;
  const [r, g, b] = m.slice(1).map((v) => {
    const x = Number.parseInt(v, 16) / 255;
    return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  const f = (v: number) => (v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116);
  const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047);
  const y = f(0.2126 * r + 0.7152 * g + 0.0722 * b);
  const z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
};
const SAME = 18;
/** Lab lightness under which a colour, or a page, counts as dark. */
const DARK = 30;
const NIGHT_ON_DARK = "#9aa1b2";
export function sameColour(a: string, b: string): boolean {
  const [p, q] = [lab(a), lab(b)];
  return !!p && !!q && Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < SAME;
}

/**
 * What a card is given for its group: `--g`, and `g-same` when the group's colour is the look's own
 * (the look one picked is also the group's 默认外观). On a card filled with the look's
 * colour the edge and the tag would then be colour on the same colour, so they turn white there, the
 * name in dark letters (Ke Li 2026-12-28: 「按你的建议做」).
 */
export function useGroupLook(color: string | null | undefined): { style?: { "--g": string }; same: string } {
  // Asked again whenever the look changes, the phone's own light and dark included.
  useAppearance();
  if (!color) return { same: "" };
  const root = typeof document === "undefined" ? null : getComputedStyle(document.documentElement);
  const fills = root ? [root.getPropertyValue("--fill-1"), root.getPropertyValue("--fill-2")] : [];
  const same = fills.some((f) => sameColour(color, f)) ? " g-same" : "";
  // A group left on 夜场 is charcoal, which a dark page would swallow: there its mark is a lighter grey.
  const [ink, page] = [lab(color), root ? lab(root.getPropertyValue("--surface")) : null];
  const lost = !!ink && !!page && ink[0] < DARK && page[0] < DARK;
  return { style: { "--g": lost ? NIGHT_ON_DARK : color }, same };
}

const KEY = "group-marks";
const kept = (): Record<string, GroupMark> => {
  try {
    const all: unknown = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return all && typeof all === "object" ? (all as Record<string, GroupMark>) : {};
  } catch {
    return {};
  }
};
const keep = (all: Record<string, GroupMark>) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    /* no storage: asked again on the next page */
  }
};
const slugOf = (home: string) => /\/g\/([a-z0-9-]+)\/?$/.exec(home)?.[1] ?? "";

/** The list of one's groups just came: an event's page opened from it has its group's mark at once. */
export function rememberMarks(groups: { name: string; color: string; home: string }[]) {
  const all: Record<string, GroupMark> = {};
  for (const g of groups) if (slugOf(g.home)) all[slugOf(g.home)] = { name: g.name, color: g.color };
  keep(all);
}

/**
 * On a group's own page in the new look: the group's mark, from what the list
 * left here and then from the account, whose answer holds. Null where there is none to show: the old
 * look, a group at an address of its own, nobody signed in.
 */
export function useOwnMark(): GroupMark | null {
  const slug = sportUi() ? BASE.slice(3) : "";
  const [mark, setMark] = useState<GroupMark | null>(() => (slug && kept()[slug]) || null);
  useEffect(() => {
    if (!slug) return;
    let alive = true;
    fetch(`/api/groups/color?group=${slug}`)
      .then(async (res) => {
        const found = res.ok ? ((await res.json()) as GroupMark) : null;
        const all = kept();
        // Signed out, or no longer in the group: what an earlier visit left here is not shown.
        if (found && typeof found.color === "string" && typeof found.name === "string")
          all[slug] = { name: found.name, color: found.color };
        else delete all[slug];
        keep(all);
        if (alive) setMark(all[slug] ?? null);
      })
      .catch(() => {
        /* offline: what was kept stays */
      });
    return () => {
      alive = false;
    };
  }, [slug]);
  return mark;
}
