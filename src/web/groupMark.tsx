import { useEffect, useState } from "preact/hooks";
import { BASE } from "./base";
import { chosenLang } from "./lang";
import { sportUi } from "./sport";

/**
 * Whose event a card is, under one's own 外观 (Ke Li 2026-12-28: 「它应该统一在我自己选的玫红这个主题下面」, then
 * 「按 B + C 做」): every card and an event's page are in the look one picked, and the group shows as an edge
 * of its colour down the card's left side and its name in a tag of that colour. The colour is the one this
 * person has for the group (我的 › 设置 › 群的颜色), given as `--g` on the card.
 */
export type GroupMark = { name: string; color: string };

/** Group names end in 羽毛球, which English shows as Badminton. */
export const named = (name: string) =>
  chosenLang() === "en" ? name.replace(/\s*\u7fbd\u6bdb\u7403$/, " Badminton") : name;

/** The edge: the first thing in a card that has `--g`. */
export const GroupEdge = () => <i class="g-edge" aria-hidden="true" />;
export const GroupTag = ({ name }: { name: string }) => <span class="g-tag">{named(name)}</span>;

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
 * On a group's own page in the new look: the mark this person has for the group, from what the list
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
