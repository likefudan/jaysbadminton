import { SportEvents } from "./rally/sport";
import { Me } from "./rally/me";
import { TodayPage } from "./rally/today";
import { RallyBoards } from "./rally/boards";
import type { HomeMe } from "./rally/common";
import { Events } from "./rally/plain";
import { GROUP_MESSAGES } from "../groupMessages";
import { addMessages } from "../lang";
import { sportUi } from "../sport";
import type { TabsAt } from "./RallyLook";

/**
 * Rally's own tabs, 活动 · 排行榜 · 我的: /groups/events (and /groups itself), /groups/boards, /groups/me.
 * They are pages of the groups' web app, in its top bar, cards and tab bar (Ke Li 2026-12-24:
 * 「尽量复用代码保证一致」), and one answer serves them, so a tap switches at once. There is no page of
 * one's groups among them (Ke Li 2026-12-26): the groups are under 我的, and nothing is "entered".
 */

addMessages(GROUP_MESSAGES);

export function RallyHome(props: { page: "today" | "events" | "boards" | "me"; me: HomeMe; tabs: TabsAt }) {
  // 今天, a tab of its own for who turned it on (Ke Li 2026-12-29); 活动 is then the plain list.
  if (props.page === "today") return <TodayPage {...props} />;
  if (props.page === "boards") return <RallyBoards {...props} />;
  if (props.page === "me") return <Me {...props} />;
  return sportUi() ? <SportEvents {...props} /> : <Events {...props} />;
}
