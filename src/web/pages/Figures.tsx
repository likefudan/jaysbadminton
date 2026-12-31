import type { OwnFigures } from "../../shared/types";
import type { ComponentChildren } from "preact";
import type { AiPrices } from "../../shared/ai";
import {
  type Activity,
  type AiMonth,
  activityOf,
  FIGURE_WEEKS,
  type Figures,
  type Spent,
  spentOn,
} from "../../shared/figures";
import { toLocal } from "../../shared/time";
import { Load } from "../components";
import { FIGURE_MESSAGES } from "../figureMessages";
import { useApi } from "../hooks";
import { addMessages, month, t, tk } from "../lang";
import { useRally } from "../site";
import "../figures.css";
import { siteZone } from "../zone";

/**
 * 群概况 (Ke Li 2026-12-24): a group's own Owner and admins see it in 设置 (GroupFiguresPage), the
 * 超级管理员 and the 审核员 in 管理 (Manage.tsx). One set of figures, drawn here for both.
 */
addMessages(FIGURE_MESSAGES);

export const ACTIVITY: Record<Activity, string> = { active: tk("活跃"), quiet: tk("安静"), idle: tk("久没活动") };

const today = () => toLocal(new Date(), siteZone()).date;
/** Thousands with a comma: 3,460. */
export const many = (n: number) => n.toLocaleString("en-US");
/** "12/21", with the year when it is not this one. */
export function shortDay(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return date.slice(0, 4) === today().slice(0, 4) ? `${m}/${d}` : `${y}/${m}/${d}`;
}
export function usd(n: number | null): string {
  if (n === null) return "—";
  if (n === 0) return "$0";
  return n < 0.01 ? "<$0.01" : `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
/** 2.9M, 640K: tokens. */
export const short = (n: number) =>
  n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1000 ? `${Math.round(n / 1000)}K` : String(n);

/** "上次活动 12/21 · 下次活动 12/28" */
export function lastAndNext(f: Pick<Figures, "last" | "next">): string {
  const said = [
    f.last && t("上次活动 {date}", { date: shortDay(f.last) }),
    f.next && t("下次活动 {date}", { date: shortDay(f.next) }),
  ].filter(Boolean);
  return said.join(" · ") || t("还没办过活动");
}

const Title = (props: { children: ComponentChildren; end?: ComponentChildren }) => (
  <div class="fg-title">
    <h2>{props.children}</h2>
    {props.end && <small>{props.end}</small>}
  </div>
);
const Num = (props: { n: number; of: string }) => (
  <div>
    <b>{many(props.n)}</b>
    <small>{props.of}</small>
  </div>
);

/** Columns with their value on top, the last one, now, in full colour. */
export function Bars(props: { values: { n: number; label: string; under?: string }[] }) {
  const most = Math.max(...props.values.map((v) => v.n), 0) || 1;
  return (
    <div class="fg-bars">
      {props.values.map((v, i) => (
        <div key={i}>
          <span>{v.n > 0 && v.label}</span>
          <i style={{ height: `${v.n > 0 ? Math.max(4, Math.round((v.n / most) * 58)) : 0}px` }} />
          {v.under && <small>{v.under}</small>}
        </div>
      ))}
    </div>
  );
}

/** One line of a list with how much of the whole it is. */
export const Share = (props: { name: string; value: string; part: number }) => (
  <div class="fg-share">
    <span>{props.name}</span>
    <small>{props.value}</small>
    <i>
      <u style={{ width: `${Math.max(2, Math.round(props.part * 100))}%` }} />
    </i>
  </div>
);

/** Money by month; tokens where no model used has a price. */
/** A lone month's bar says little: the months before it are drawn empty beside it, three in all. */
function withEarlier(ai: AiMonth[]): AiMonth[] {
  const first = ai[0];
  if (!first || ai.length >= 3) return ai;
  const [y, m] = first.month.split("-").map(Number) as [number, number];
  const earlier = Array.from({ length: 3 - ai.length }, (_, i) => {
    const at = new Date(Date.UTC(y, m - 1 - (3 - ai.length - i), 1));
    return { month: at.toISOString().slice(0, 7), photos: 0, used: [] };
  });
  return [...earlier, ...ai];
}

export function MonthBars({ ai: months, prices }: { ai: AiMonth[]; prices?: AiPrices }) {
  const ai = withEarlier(months);
  const spent = ai.map((m) => spentOn(m.used, prices));
  const priced = spent.some((s) => s.cost);
  return (
    <Bars
      values={ai.map((m, i) => {
        const cost = spent[i]!.cost ?? 0;
        return {
          n: priced ? cost : spent[i]!.tokens,
          // Nothing is written over a month drawn only to stand beside the others.
          label:
            i < ai.length - months.length
              ? ""
              : !priced
                ? short(spent[i]!.tokens)
                : cost >= 10
                  ? `$${many(Math.round(cost))}`
                  : usd(cost),
          under: month(Number(m.month.slice(5))),
        };
      })}
    />
  );
}
export const Estimate = ({ spent }: { spent: Spent }) => (
  <p class="fg-note">
    {t("按模型公开价格估算，不是账单。")}
    {spent.unpriced > 0 && ` ${t("其中 {n} token 的模型没有单价，没算进去。", { n: short(spent.unpriced) })}`}
  </p>
);

/** The first day of the oldest week shown, "10/5". */
function firstWeek(): string {
  const d = new Date(`${today()}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7) - (FIGURE_WEEKS - 1) * 7);
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}`;
}

export function GroupFigures({ f }: { f: Figures }) {
  const held = f.weeks.reduce((a, b) => a + b, 0);
  const now = f.ai.find((m) => m.month === today().slice(0, 7));
  const spent = spentOn(now?.used ?? [], f.prices);
  return (
    <div class="fg">
      <Title>{t("活跃度")}</Title>
      <div class="fg-nums">
        <Num n={f.members} of={t("位成员")} />
        <Num n={f.came} of={t("人近 30 天来过")} />
        <Num n={f.events} of={t("场活动，近 30 天")} />
        <Num n={f.average} of={t("人，平均每场")} />
      </div>
      {held > 0 && (
        <div class="fg-card">
          <b>{t("每周几场活动")}</b>
          <Bars values={f.weeks.map((n) => ({ n, label: String(n) }))} />
          <p class="fg-axis">
            <span>{firstWeek()}</span>
            <span>{t("近 12 周")}</span>
            <span>{t("这周")}</span>
          </p>
        </div>
      )}
      {f.venues.length > 0 && (
        <>
          <Title end={t("近 12 周")}>{t("常去的球馆")}</Title>
          <div class="fg-card">
            {f.venues.map((v) => (
              <Share
                key={v.name}
                name={[v.name, v.city].filter(Boolean).join(" · ")}
                value={t("{n} 场", { n: v.n })}
                part={v.n / held}
              />
            ))}
          </div>
        </>
      )}
      <Title>{t("AI 花销")}</Title>
      <div class="fg-card">
        <b>{t("本月 {cost}", { cost: usd(spent.cost) })}</b>
        <p>
          {[
            t("识别了 {n} 张照片", { n: many(now?.photos ?? 0) }),
            spent.tokens > 0 && t("{n} token", { n: short(spent.tokens) }),
            f.cap === 0 ? t("AI 已关闭") : t("每天上限 {n} 张", { n: many(f.cap) }),
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
        {f.ai.some((m) => m.used.length > 0) && (
          <>
            <MonthBars ai={f.ai} prices={f.prices} />
            <Estimate spent={spent} />
          </>
        )}
      </div>
    </div>
  );
}

/** 设置 › 群概况. */
export function GroupFiguresPage(props: { base: string }) {
  const [r] = useApi<OwnFigures>(`${props.base}/figures`);
  const rally = useRally();
  return (
    <Load result={r}>
      {({ figures: f, since }) => (
        <>
          <div class="fg-hero">
            <b>{t(ACTIVITY[activityOf(f, since, today())])}</b>
            <small>{lastAndNext(f)}</small>
          </div>
          <GroupFigures f={f} />
          {rally && <p class="fg-note">{t("超级管理员和审核员在 Rally 看到的，就是这一页的数字。")}</p>}
        </>
      )}
    </Load>
  );
}
