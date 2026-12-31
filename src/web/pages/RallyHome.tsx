import type { RallyMe } from "../../shared/rallyTypes";
import { SportEvents } from "./rally/sport";
import { Me } from "./rally/me";
import { TodayPage } from "./rally/today";
import { RallyBoards } from "./rally/boards";
import { GROUP_MESSAGES } from "../groupMessages";
import { addMessages } from "../lang";
import type { TabsAt } from "./RallyLook";
import { warm } from "../hooks";
import { at, onFirstGroups } from "./rally/common";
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
 * What the other tabs ask on their first visit is asked for a moment after the first one has drawn, as a
 * group's own tabs do (SportShell.tsx): 排行榜 of the group it opens on, 我的 with its picture and each
 * group's year, and the code of 管理 for who has it. Quietly, and once a visit.
 */
let manages = false;
onFirstGroups((groups) => {
  const board = startWith(groups.filter((g) => !g.member.pending));
  warm([
    ...(board ? [`${at(board, "")}/api/public/home`, `${at(board, "")}/api/m/session/points`] : []),
    "/api/groups/avatar",
    ...yearAsks(groups),
  ]);
  // Not through later(): code that can't be fetched now waits for the tap, which says so.
  if (manages) void import("./Manage").catch(() => {});
});

export function RallyHome(props: { page: "today" | "events" | "boards" | "me"; me: RallyMe; tabs: TabsAt }) {
  manages = !!props.me.role || props.me.manages;
  // 今天, a tab of its own for who turned it on (Ke Li 2026-12-29); 活动 is then the plain list.
  if (props.page === "today") return <TodayPage {...props} />;
  if (props.page === "boards") return <RallyBoards {...props} />;
  if (props.page === "me") return <Me {...props} />;
  return <SportEvents {...props} />;
}
