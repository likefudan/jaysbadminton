import { SportEvents, SportGroups } from "./rally/sport";
import { Me } from "./rally/me";
import { RallyBoards } from "./rally/boards";
import type { HomeMe } from "./rally/common";
import { Events, MyGroups } from "./rally/plain";
import { GROUP_MESSAGES } from "../groupMessages";
import { addMessages } from "../lang";
import { sportUi } from "../sport";
import type { TabsAt } from "./RallyLook";

/**
 * Rally's own tabs, 我的群 · 活动 · 排行榜 · 我的: /groups, /groups/events, /groups/boards, /groups/me. They were pages
 * Rally drew itself (ops/src/home.ts), a page load and a round of questions to every group a tap; here
 * they are pages of the groups' web app, in its top bar, cards and tab bar (Ke Li 2026-12-24:
 * 「尽量复用代码保证一致」), and one answer serves 我的群 and 活动, so a tap switches at once.
 */

addMessages(GROUP_MESSAGES);

export function RallyHome(props: { page: "groups" | "events" | "boards" | "me"; me: HomeMe; tabs: TabsAt }) {
  const sport = sportUi();
  if (props.page === "events") return sport ? <SportEvents {...props} /> : <Events {...props} />;
  if (props.page === "boards") return <RallyBoards {...props} />;
  if (props.page === "me") return <Me {...props} />;
  return sport ? <SportGroups {...props} /> : <MyGroups {...props} />;
}
