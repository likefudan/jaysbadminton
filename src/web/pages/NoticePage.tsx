import { useLocation } from "preact-iso";
import { BASE } from "../base";
import { Page } from "../components";
import { useOwnMark } from "../groupMark";
import { t } from "../lang";
import { NoticeView } from "../Notice";

/** /n/<id>: one 群通知 as a page of its group, where its push leads (Notice.tsx). */
export function NoticePage(props: { id?: string }) {
  const mark = useOwnMark();
  const { route } = useLocation();
  return (
    <Page title={t("群通知")} oneColumn>
      <NoticeView
        base="/api/m/session"
        home={BASE}
        id={Number(props.id) || 0}
        mark={mark}
        // Back to where it was opened from; opened straight from a push, to the group's first page.
        onAway={() => (history.length > 1 ? history.back() : route("/", true))}
      />
    </Page>
  );
}
