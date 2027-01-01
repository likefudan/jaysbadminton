import { useLocation } from "preact-iso";
import type { NoticeList } from "../shared/types";
import { BASE } from "./base";
import { useOwnMark } from "./groupMark";
import { useApi } from "./hooks";
import { NoticeRow, noticeOnTop, useNoticesAway } from "./Notice";

/**
 * 群通知 on top of a group's own 活动: a low row each, as on Rally's 活动, for those still in their time
 * that this phone has not put away. Each opens the notice's page (pages/NoticePage.tsx).
 */
export function GroupNotices(props: { base: string }) {
  const [found] = useApi<NoticeList>(`${props.base}/notices`);
  const isAway = useNoticesAway();
  const mark = useOwnMark();
  const { route } = useLocation();
  const top = found.state === "ok" ? found.data.notices.filter((n) => noticeOnTop(n) && !isAway(BASE, n.id)) : [];
  if (top.length === 0) return null;
  return (
    <div class="ec-list nt-rows">
      {top.map((n) => (
        <NoticeRow key={n.id} n={n} mark={mark} onOpen={() => route(`/n/${n.id}`)} />
      ))}
    </div>
  );
}
