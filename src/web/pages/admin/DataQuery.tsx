import { useState } from "preact/hooks";
import { QUERY_TEXT_MAX, type QueryAnswer, type QueryReply } from "../../../shared/dataQuery";
import { api } from "../../api";
import { Card, Empty, Field, useAction } from "../../components";
import { t } from "../../i18n";
import { Panel } from "../../Panel";
import { Oops } from "../../ui/Oops";
import { Row } from "../../ui/Row";

/**
 * 查数据 (Ke Li 2027-01-01; shared/dataQuery.ts): a question about the group, and its answer. The AI writes
 * the query, so 「是这样算的」 is an AI's reading of that query too, and says so; the query itself is there
 * to open. The total stands above the lines, which are cut at 200.
 */
const EXAMPLES = [
  () => t("这个月有哪些人打球超过三次？"),
  () => t("谁两个月没来了？"),
  () => t("上个月入群的人里，谁还没来过？"),
  () => t("周几来的人最多？"),
];

function How(props: { a: QueryAnswer }) {
  return (
    <Card title={t("是这样算的")}>
      {props.a.how && <p>{props.a.how}</p>}
      <p class="muted small">{t("这段说明是 AI 照着查询写的，可能有出入；拿不准就换个说法再问一次。")}</p>
      <details class="ask-sql">
        <summary>{t("查询原文")}</summary>
        <pre>{props.a.sql}</pre>
      </details>
    </Card>
  );
}

/** One line: what it is about first, the main number last, whatever else between them. */
function Line(props: { a: QueryAnswer; line: QueryAnswer["lines"][number] }) {
  const { columns } = props.a;
  const cells = props.line.map((c) => (c === null ? "" : String(c)));
  if (cells.length === 1) return <Row label={columns[0] ?? ""} value={<b>{cells[0]}</b>} />;
  const between = cells
    .slice(1, -1)
    .map((c, i) => c && `${columns[i + 1]} ${c}`)
    .filter(Boolean);
  return <Row label={cells[0] ?? ""} sub={between.join(" · ") || undefined} value={<b>{cells[cells.length - 1]}</b>} />;
}

export function DataQueryPanel(props: { base: string; onClose: () => void }) {
  const [text, setText] = useState("");
  const [reply, setReply] = useState<QueryReply | null>(null);
  const { busy, error, run } = useAction();
  async function ask() {
    const got = await run(() => api<QueryReply>(`${props.base}/query/ask`, { text }));
    if (got) setReply(got);
  }
  const a = reply?.answer;
  const last = a && a.columns.length > 1 ? a.columns[a.columns.length - 1] : "";
  return (
    <Panel title={t("查数据")} label={t("查数据")} onClose={props.onClose}>
      <Card>
        <Field
          label={t("想查什么")}
          value={text}
          onInput={setText}
          lines={3}
          maxLength={QUERY_TEXT_MAX}
          disabled={busy}
          hint={t("这句话会交给 AI 服务写成查询；名单和结果不交给 AI。能查成员的入群日期、活动和出勤，不能查费用。")}
        />
        <div class="ask-examples">
          {EXAMPLES.map((e) => (
            <button type="button" class="chip" key={e()} disabled={busy} onClick={() => setText(e())}>
              {e()}
            </button>
          ))}
        </div>
        <Oops error={error} />
        <button type="button" class="button block" disabled={busy || !text.trim()} onClick={ask}>
          {busy ? t("在查…") : t("查")}
        </button>
      </Card>
      {reply?.cant && (
        <Card title={t("这个查不了")}>
          <p>{reply.cant}</p>
        </Card>
      )}
      {a && (
        <>
          <How a={a} />
          <h2 class="ask-count">
            {t("结果 · 共 {n} 条", { n: a.total })}
            {last && <small>{last}</small>}
          </h2>
          {a.lines.length === 0 ? (
            <Card>
              <Empty>{t("没有符合的")}</Empty>
            </Card>
          ) : (
            <section class="card set-list bare">
              {a.lines.map((l, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: the lines of one answer never move
                <Line key={i} a={a} line={l} />
              ))}
            </section>
          )}
          {a.total > a.lines.length && (
            <p class="muted small">{t("一共 {n} 条，这里只列出前 {m} 条。", { n: a.total, m: a.lines.length })}</p>
          )}
        </>
      )}
    </Panel>
  );
}
