import type { RallyMe } from "../../shared/rallyTypes";
import { SportEvents } from "./rally/sport";
import { Me } from "./rally/me";
import { TodayPage } from "./rally/today";
import { RallyBoards } from "./rally/boards";
import { GROUP_MESSAGES } from "../groupMessages";
import { addMessages } from "../lang";
import type { TabsAt } from "./RallyLook";
import { useEffect } from "preact/hooks";
import { warm } from "../hooks";
import { at, useGroups } from "./rally/common";
import { yearAsks } from "./rally/mine";
import { startWith } from "./rally/boards";

/**
 * Rally's own tabs, 活动 · 排行榜 · 我的: /groups/events (and /groups itself), /groups/boards, /groups/me.
 * They are pages of the groups' web app, in its top bar, cards and tab bar (Ke Li 2026-12-24:
 * 「尽量复用代码保证一致」), and one answer serves them, so a tap switches at once. There is no page of
 * one's groups among them (Ke Li 2026-12-26): the groups are under 我的, and nothing is "entered".
 */

addMessages(GROUP_MESSAGES);

/**
 * What the other tabs ask on their first visit is asked for a moment after this one has drawn, as a
 * group's own tabs do (SportShell.tsx): 排行榜 of the group it opens on, 我的 with its picture and each
 * group's year, and the code of 管理 for who has it. Quietly, and once a visit.
 */
let warmed = false;
function useTabsAhead(me: RallyMe) {
  const found = useGroups(me.rally);
  const groups = found.state === "ok" ? found.data.groups : null;
  useEffect(() => {
    if (!groups || warmed) return;
    const id = setTimeout(() => {
      warmed = true;
      const board = startWith(groups.filter((g) => !g.member.pending));
      warm([
        ...(board ? [`${at(board, "")}/api/public/home`, `${at(board, "")}/api/m/session/points`] : []),
        "/api/groups/avatar",
        ...yearAsks(groups),
      ]);
      // Not through later(): code that can't be fetched now waits for the tap, which says so.
      if (me.role || me.manages) void import("./Manage").catch(() => {});
    }, 400);
    return () => clearTimeout(id);
  }, [groups, me.role, me.manages]);
}

export function RallyHome(props: { page: "today" | "events" | "boards" | "me"; me: RallyMe; tabs: TabsAt }) {
  useTabsAhead(props.me);
  // 今天, a tab of its own for who turned it on (Ke Li 2026-12-29); 活动 is then the plain list.
  if (props.page === "today") return <TodayPage {...props} />;
  if (props.page === "boards") return <RallyBoards {...props} />;
  if (props.page === "me") return <Me {...props} />;
  return <SportEvents {...props} />;
}
