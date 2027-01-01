import { useState } from "preact/hooks";
import type { HomeGroup } from "../../../shared/rallyTypes";
import type { NoticeSummary } from "../../../shared/types";
import { NoticeCard, NoticePanel, NoticeRow, noticeOnTop, useNoticesAway } from "../../Notice";
import { at, colourOf } from "./common";

/** A notice of one group, as Rally's pages of every group show it. */
export type GroupNotice = { g: HomeGroup; n: NoticeSummary };

/** The group's address on this website, which a notice is kept and asked for by. */
export const noticeHome = (g: HomeGroup) => at(g, "").replace(/\/$/, "");
const markOf = (g: HomeGroup) => ({ name: g.name, color: colourOf(g) });

/** Opens one notice over the page; `panel` is drawn with the page. */
export function useNoticePanel() {
  const [open, setOpen] = useState<GroupNotice | null>(null);
  return {
    open: setOpen,
    panel: open && (
      <NoticePanel
        base={`${noticeHome(open.g)}/api/m/session`}
        home={noticeHome(open.g)}
        id={open.n.id}
        mark={markOf(open.g)}
        onClose={() => setOpen(null)}
      />
    ),
  };
}

/**
 * 群通知 on top of 今天 (`large`: a card each, the size of an event's) and of 活动 (a low row each), the
 * newest first: those still in their time that this phone has not put away (Ke Li 2026-12-31).
 */
export function TopNotices(props: { groups: HomeGroup[]; large?: boolean }) {
  const isAway = useNoticesAway();
  const { open, panel } = useNoticePanel();
  const top: GroupNotice[] = props.groups
    .filter((g) => !g.member.pending && !g.member.left)
    .flatMap((g) => (g.notices ?? []).map((n) => ({ g, n })))
    .filter(({ g, n }) => noticeOnTop(n) && !isAway(noticeHome(g), n.id))
    .sort((a, b) => b.n.at.localeCompare(a.n.at));
  if (top.length === 0) return null;
  const each = (c: GroupNotice) => ({
    key: noticeHome(c.g) + c.n.id,
    n: c.n,
    mark: markOf(c.g),
    onOpen: () => open(c),
  });
  return (
    <>
      {props.large ? (
        top.map((c) => <NoticeCard {...each(c)} />)
      ) : (
        <div class="ec-list nt-rows">
          {top.map((c) => (
            <NoticeRow {...each(c)} />
          ))}
        </div>
      )}
      {panel}
    </>
  );
}
