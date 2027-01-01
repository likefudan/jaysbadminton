import { useState } from "preact/hooks";
import {
  type DataQuery,
  QUERY_TEXT_MAX,
  type QueryAnswer,
  type QueryLine,
  type QueryReply,
} from "../../../shared/dataQuery";
import { api } from "../../api";
import { Card, Empty, Field, useAction } from "../../components";
import { t } from "../../i18n";
import { chosenLang } from "../../lang";
import { Panel } from "../../Panel";
import { Oops } from "../../ui/Oops";
import { Row } from "../../ui/Row";

/**
 * 查数据 (Ke Li 2027-01-01; shared/dataQuery.ts): a question about the group, and its answer. 「我是这样理解的」
 * is written here from the sheet that was run, not by the AI, so it says what was counted; where the
 * question could be read another way, the other reading is one tap away and asks no AI.
 */
const EXAMPLES = [
  () => t("这个月有哪些人打球超过三次？"),
  () => t("谁两个月没来了？"),
  () => t("周几来的人最多？"),
  () => t("哪个球馆人最多？"),
];

const weekday = (d: number) =>
  new Date(Date.UTC(2024, 0, 7 + d)).toLocaleDateString(chosenLang(), { weekday: "short", timeZone: "UTC" });

const PERIOD = {
  month: () => t("本月"),
  last_month: () => t("上个月"),
  "30": () => t("最近 30 天"),
  "90": () => t("最近 90 天"),
  year: () => t("今年"),
  all: () => t("全部"),
};

/** What is counted, in words. Everyone who came to an event includes friends; a member's own count doesn't. */
function counted(q: DataQuery): string {
  switch (`${q.rows}.${q.measure}`) {
    case "member.attended":
      return t("每人到场的场数");
    case "member.absent":
      return t("每人报了名没来的次数");
    case "member.friends":
      return t("每人带朋友的人次");
    case "event.players":
      return t("每场到场的人数（含带的朋友）");
    case "venue.events":
      return t("每个球馆办了几场");
    case "venue.players":
      return t("每个球馆到场的总人次（含带的朋友）");
    case "venue.average":
      return t("每个球馆平均每场到场人数（含带的朋友）");
    case "weekday.events":
      return t("星期几各办了几场");
    case "weekday.players":
      return t("星期几各到场的总人次（含带的朋友）");
    case "weekday.average":
      return t("星期几各平均每场到场人数（含带的朋友）");
    case "month.events":
      return t("每个月办了几场");
    case "month.players":
      return t("每个月到场的总人次（含带的朋友）");
    default:
      return t("每个月平均每场到场人数（含带的朋友）");
  }
}

function condition(q: DataQuery): string {
  const n = q.value;
  switch (q.op) {
    case "gt":
      return t("多于 {n}", { n });
    case "gte":
      return t("{n} 及以上", { n });
    case "lt":
      return t("少于 {n}", { n });
    case "lte":
      return t("{n} 及以下", { n });
    case "eq":
      return t("正好 {n}", { n });
    default:
      return "";
  }
}

/** The other way the question could have been meant, when there is an obvious one. */
function otherPeriod(q: DataQuery): [string, DataQuery] | null {
  if (q.period === "month") return [t("换成最近 30 天"), { ...q, period: "30" }];
  if (q.period === "30") return [t("换成本月"), { ...q, period: "month" }];
  return null;
}
function otherCondition(q: DataQuery): [string, DataQuery] | null {
  if (q.op === "gt") return [t("换成 {n} 及以上", { n: q.value }), { ...q, op: "gte" }];
  if (q.op === "gte") return [t("换成多于 {n}", { n: q.value }), { ...q, op: "gt" }];
  return null;
}

function lineName(q: DataQuery, l: QueryLine): string {
  if (q.rows === "weekday") return weekday(Number(l.name));
  return l.name;
}

function Understood(props: { a: QueryAnswer; busy: boolean; onChange: (q: DataQuery) => void }) {
  const q = props.a.query;
  const days = props.a.from
    ? t("{from} 到 {to}", { from: props.a.from, to: props.a.to })
    : t("到 {to} 为止", { to: props.a.to });
  const only = [
    q.weekdays.length > 0 && q.weekdays.map(weekday).join(t("、")),
    q.venue && t("球馆名字里有「{word}」", { word: q.venue }),
    q.who && t("名字里有「{word}」", { word: q.who }),
  ].filter(Boolean);
  const order = [
    q.order === "asc" ? t("从少到多") : t("从多到少"),
    q.limit !== null && t("只列前 {n} 个", { n: q.limit }),
  ].filter(Boolean);
  const swap = (other: [string, DataQuery] | null) =>
    other && (
      <button type="button" class="link-button" disabled={props.busy} onClick={() => props.onChange(other[1])}>
        {other[0]}
      </button>
    );
  return (
    <Card title={t("我是这样理解的")}>
      <dl class="ask-read">
        <dt>{t("时间")}</dt>
        <dd>
          {typeof q.period === "string" ? `${PERIOD[q.period]()}（${days}）` : days}
          {swap(otherPeriod(q))}
        </dd>
        <dt>{t("算什么")}</dt>
        <dd>{counted(q)}</dd>
        {q.op && (
          <>
            <dt>{t("条件")}</dt>
            <dd>
              {condition(q)}
              {swap(otherCondition(q))}
            </dd>
          </>
        )}
        {only.length > 0 && (
          <>
            <dt>{t("只看")}</dt>
            <dd>{only.join(t("；"))}</dd>
          </>
        )}
        <dt>{t("排序")}</dt>
        <dd>{order.join(t("，"))}</dd>
        <dt>{t("不算")}</dt>
        <dd>
          {q.rows === "member" && q.measure === "attended"
            ? t("带的朋友、被记缺席的、取消的和还没开始的活动")
            : t("取消的和还没开始的活动")}
        </dd>
      </dl>
    </Card>
  );
}

export function DataQueryPanel(props: { base: string; onClose: () => void }) {
  const [text, setText] = useState("");
  const [reply, setReply] = useState<QueryReply | null>(null);
  const [asking, setAsking] = useState(false);
  const { busy, error, run } = useAction();
  async function ask() {
    setAsking(true);
    const got = await run(() => api<QueryReply>(`${props.base}/query/ask`, { text }));
    setAsking(false);
    if (got) setReply(got);
  }
  async function rerun(query: DataQuery) {
    const got = await run(() => api<QueryReply>(`${props.base}/query/run`, { query }));
    if (got) setReply(got);
  }
  const a = reply?.answer;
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
          hint={t("这句话会交给 AI 服务翻成查询；名单和结果不交给 AI。能查活动和出勤，不能查费用。")}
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
          {asking ? t("在查…") : t("查")}
        </button>
      </Card>
      {reply?.cant && (
        <Card title={t("这个查不了")}>
          <p>{reply.cant}</p>
        </Card>
      )}
      {a && (
        <>
          <Understood a={a} busy={busy} onChange={rerun} />
          <h2 class="ask-count">{t("结果 · {n} 条", { n: a.lines.length + a.left })}</h2>
          {a.lines.length === 0 ? (
            <Card>
              <Empty>{t("没有符合的")}</Empty>
            </Card>
          ) : (
            <section class="card set-list bare">
              {a.lines.map((l) => (
                <Row
                  key={`${l.name} ${l.more ?? ""}`}
                  label={lineName(a.query, l)}
                  sub={l.more}
                  value={<b>{l.value}</b>}
                />
              ))}
            </section>
          )}
          {a.left > 0 && <p class="muted small">{t("另外 {n} 条没有列出来。", { n: a.left })}</p>}
        </>
      )}
    </Panel>
  );
}
