import type { GroupAuditPage } from "../../shared/types";
import { useEffect, useState } from "preact/hooks";
import type { AuditEntry } from "../../shared/types";
import { api } from "../api";
import { AuditLines, Card, Empty, useAction } from "../components";
import { t } from "../i18n";
import { Oops } from "../ui/Oops";

/** Who did what to the group, newest first, a page at a time. */
export function GroupLogPage(props: { base: string }) {
  const [pages, setPages] = useState<AuditEntry[][]>([]);
  const [more, setMore] = useState(true);
  const { busy, error, run } = useAction();
  async function next() {
    const flat = pages.flat();
    const last = flat[flat.length - 1];
    const r = await run(() => api<GroupAuditPage>(`${props.base}/group-audit${last ? `?before=${last.id}` : ""}`));
    if (!r) return;
    setPages((p) => [...p, r.entries]);
    setMore(r.more);
  }
  useEffect(() => {
    void next();
  }, []);
  const entries = pages.flat();
  return (
    <Card>
      <Oops error={error} />
      {pages.length > 0 && entries.length === 0 && <Empty>{t("还没有记录")}</Empty>}
      <AuditLines entries={entries} />
      {pages.length > 0 && more && (
        <button type="button" class="button secondary block" disabled={busy} onClick={next}>
          {t("显示更早的记录")}
        </button>
      )}
    </Card>
  );
}
