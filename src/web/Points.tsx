import type { ComponentChildren } from "preact";
import {
  mostHelp,
  mostSkill,
  type Parts,
  type PointsKey,
  type PointsPage,
  type PointsWeek,
  skillOn,
  sumOf,
} from "../shared/points";
import { Avatar } from "./Avatar";
import { Empty } from "./components";
import { fmtDay, t } from "./i18n";
import { HELP_ROWS, HIGH_ROW, PLAY_ROWS, SKILL_ROWS } from "./pointsText";

export type PointsOn = Extract<PointsPage, { on: true }>;

/** Their points in three colours, as long as their share of first place's. */
function PartsBar(props: { p: Parts; of: number }) {
  const { play, help, skill } = props.p;
  return (
    <span class="pt-bar" aria-hidden="true">
      {[play, help, skill].map(
        (n, i) => n > 0 && <i key={i} class={`c${i}`} style={{ width: `${(n / props.of) * 100}%` }} />,
      )}
    </span>
  );
}

/**
 * 积分 on 排行榜 (群积分, Ke Li 2026-12-30): the ranking as the other boards' race, each bar in the
 * three things points come from, then one's own weeks, and how this group gives points.
 */
export function PointsBoard({ d }: { d: PointsOn }) {
  const [first, ...rest] = d.top;
  const r = d.rules;
  return (
    <>
      <p class="pt-span">{t("最近 {n} 周里最好的 {m} 周", { n: r.weeks, m: r.best })}</p>
      {!first ? (
        <Empty>{t("活动结算后才有积分")}</Empty>
      ) : (
        <>
          <div class={first.me ? "sp-first mine pt-first" : "sp-first pt-first"}>
            <Avatar src={first.avatar} name={first.name} size={52} class="sp-face" />
            <span class="sp-first-who">
              <small class="sp-first-rank">{t("第 {n} 名", { n: 1 })}</small>
              <b>{first.name}</b>
            </span>
            <span class="sp-first-value">{first.total}</span>
            <PartsBar p={first} of={first.total} />
          </div>
          <p class="pt-legend">
            <span class="c0">{t("打球")}</span>
            {mostHelp(r) > 0 && <span class="c1">{t("贡献")}</span>}
            {skillOn(r) && <span class="c2">{t("球技")}</span>}
          </p>
          {rest.length > 0 && (
            <ol class="sp-bars pt-bars">
              {rest.map((e) => (
                <li key={e.name} class={e.me ? "mine" : ""}>
                  <span class="sp-bar-rank">{e.rank}</span>
                  <Avatar src={e.avatar} name={e.name} size={32} class="sp-face" />
                  <span class="pt-who">
                    <span class="sp-bar-name">{e.name}</span>
                    <PartsBar p={e} of={first.total} />
                  </span>
                  <span class="sp-bar-value">{e.total}</span>
                </li>
              ))}
            </ol>
          )}
        </>
      )}
      <Mine d={d} />
      <Rules d={d} />
    </>
  );
}

/** What they did in a week: 「打球 ×2 · 开活动 ×1」. */
function did(w: PointsWeek): string {
  const c = w.counts;
  return (
    [
      [t("打球"), c.visits],
      [t("开活动"), c.run],
      [t("帮忙排队"), c.queue],
      [t("带朋友来"), c.friend],
      [t("收到赞"), c.liked],
      [t("记分的球"), c.matches],
    ] as [string, number][]
  )
    .filter(([, n]) => n > 0)
    .map(([what, n]) => `${what} ×${n}`)
    .join(" · ");
}

/** One's own points and where they come from; nobody else's weeks are shown. */
function Mine({ d }: { d: PointsOn }) {
  const m = d.mine;
  if (!m.weeks.length) return null;
  const all = m.weeks.every((w) => w.used);
  return (
    <details class="card pt-fold">
      <summary>
        <span>
          <strong>{t("我的积分")}</strong>
          <small>
            {m.rank ? t("第 {n} 名", { n: m.rank }) : t("没有参加排名")}
            {" · "}
            {t("打球")} {m.play} · {t("贡献")} {m.help} · {t("球技")} {m.skill}
          </small>
        </span>
        <b>{m.total}</b>
      </summary>
      <ul class="pt-weeks">
        {m.highs.map((date) => (
          <li key={date}>
            <span>
              <strong>{fmtDay(date, false)}</strong>
              <small>{t("水平新高")}</small>
            </span>
            <b>+{d.rules.high}</b>
          </li>
        ))}
        {m.weeks.map((w) => (
          <li key={w.from} class={w.used ? "" : "off"}>
            <span>
              <strong>{t("{day}那周", { day: fmtDay(w.from, false) })}</strong>
              <small>{did(w)}</small>
            </span>
            <b>+{sumOf(w)}</b>
          </li>
        ))}
      </ul>
      {!all && <p class="muted small">{t("灰色的周不在最好的 {n} 周里，没有算。", { n: d.rules.best })}</p>}
    </details>
  );
}

/** 怎么得分: this group's own numbers; what gives nothing here is left out. */
function Rules({ d }: { d: PointsOn }) {
  const r = d.rules;
  const rows = (list: [PointsKey, string][]) =>
    list
      .filter(([k]) => r[k] > 0)
      .map(([k, label]) => (
        <li key={k}>
          <span>{t(label)}</span>
          <b>+{r[k]}</b>
        </li>
      ));
  const part = (name: string, body: ComponentChildren, cap?: number) => (
    <>
      <h4>
        {name}
        {cap !== undefined && <small>{t("每周最多 {n} 分", { n: cap })}</small>}
      </h4>
      <ul class="pt-rules">{body}</ul>
    </>
  );
  return (
    <details class="card pt-fold">
      <summary>
        <strong>{t("怎么得分")}</strong>
      </summary>
      {part(t("打球"), rows(PLAY_ROWS))}
      {mostHelp(r) > 0 && part(t("贡献"), rows(HELP_ROWS), r.helpCap)}
      {skillOn(r) && (
        <>
          {mostSkill(r) > 0 ? part(t("球技"), rows(SKILL_ROWS), r.matchCap) : part(t("球技"), rows([HIGH_ROW]))}
          {mostSkill(r) > 0 && r.high > 0 && <ul class="pt-rules">{rows([HIGH_ROW])}</ul>}
        </>
      )}
      <ul class="pt-notes muted small">
        <li>
          {t("活动结算后才算分。每周单独算，最近 {n} 周里取你最好的 {m} 周相加，没有活动的周跳过。", {
            n: r.weeks,
            m: r.best,
          })}
        </li>
        {mostHelp(r) > 0 && <li>{t("贡献的每一项，一场活动只算一次；开活动要有别人来才算。")}</li>}
        {mostSkill(r) > 0 && <li>{t("记分的球要对方确认过才算。")}</li>}
        {r.high > 0 && <li>{t("水平从确认过的比分算出来，超过你自己以前的最高就是新高。")}</li>}
        {d.changed && <li>{t("规则最近在 {day}改过。", { day: fmtDay(d.changed) })}</li>}
      </ul>
    </details>
  );
}
