import type { ListedGroup, SiteAiUse } from "../../../shared/rallyTypes";
import type { SiteSettingsAnswer } from "../../../shared/types";
import { Row } from "../../ui/Row";
import { type At, ROOT, SITE, day, tabsOf, useWide } from "./common";
import { useState } from "preact/hooks";
import { useLocation } from "preact-iso";
import { type Activity, type FigureUse, spentOn, type Spent } from "../../../shared/figures";
import { groupNo } from "../../../shared/groupNumber";
import { toLocal } from "../../../shared/time";
import { useApi } from "../../hooks";
import { t, tk } from "../../lang";
import { ACTIVITY, Estimate, lastAndNext, many, MonthBars, Share, short, shortDay, usd } from "../Figures";
import { Head, Nothing, Screen, Wait } from "../RallyLook";
import { WEBSITE_TZ } from "../../zone";
import { AiSettings } from "../ManageSettings";

/** The city they play in most, else the venue, else what the application said. */
export const where = (g: ListedGroup) => g.venues[0]?.city || g.venues[0]?.name || g.place || "";

export type Sort = "recent" | "members" | "ai" | "created";
export const SORTS: [Sort, string][] = [
  ["recent", tk("最近活动")],
  ["members", tk("人数@manage")],
  ["ai", tk("AI 花销")],
  ["created", tk("建群时间")],
];
export const newest = (a: ListedGroup, b: ListedGroup) => (b.createdAt ?? "").localeCompare(a.createdAt ?? "");
export const ORDER: Record<Sort, (a: ListedGroup, b: ListedGroup) => number> = {
  recent: (a, b) => (b.last ?? "").localeCompare(a.last ?? "") || newest(a, b),
  members: (a, b) => b.members - a.members,
  ai: (a, b) => (b.ai ?? -1) - (a.ai ?? -1),
  created: newest,
};
export const going = (what: Activity) => (g: ListedGroup) => !g.stopped && g.activity === what;
export const KINDS: [string, string, (g: ListedGroup) => boolean][] = [
  ["all", tk("全部@manage"), () => true],
  ["active", ACTIVITY.active, going("active")],
  ["quiet", ACTIVITY.quiet, going("quiet")],
  ["idle", ACTIVITY.idle, going("idle")],
  ["stopped", tk("已停用@groups"), (g) => !!g.stopped],
  ["ownerless", tk("没有群主"), (g) => !g.owner],
];
/** Green 活跃, amber 安静, grey 久没活动, red 已停用. */
export function State({ g }: { g: ListedGroup }) {
  const label = g.stopped ? t("已停用@groups") : t(ACTIVITY[g.activity]);
  return <i class={`rl-state ${g.stopped ? "stopped" : g.activity}`} role="img" aria-label={label} title={label} />;
}
export const AT_A_TIME = 20;
/** How the list was left, for coming back to it from a group. */
let left = { find: "", kind: "all", sort: "recent" as Sort, shown: AT_A_TIME };

export function AllGroups({ home }: At) {
  const [list] = useApi<ListedGroup[]>("/api/groups/all");
  const [view, setView] = useState(left);
  const change = (part: Partial<typeof left>) => {
    left = { ...view, shown: AT_A_TIME, ...part };
    setView(left);
  };
  const wide = useWide();
  const { route } = useLocation();
  const by = (sort: Sort, label: string) => (
    <button type="button" aria-pressed={view.sort === sort} onClick={() => change({ sort })}>
      {label}
      {view.sort === sort && " ↓"}
    </button>
  );
  return (
    <Screen title={t("所有的群")} back={[SITE, t("全站管理")]} tabs={tabsOf(home)} wide>
      <Wait result={list}>
        {(all) => {
          const words = view.find.trim().toLowerCase().split(/\s+/).filter(Boolean);
          const found = all.filter((g) => {
            const text = [g.name, g.slug, g.place, g.owner, g.ownerEmail, ...g.venues.flatMap((v) => [v.name, v.city])]
              .join(" ")
              .toLowerCase();
            return words.every((w) => text.includes(w));
          });
          const kind = KINDS.find(([k]) => k === view.kind) ?? KINDS[0]!;
          const rows = found.filter(kind[2]).sort(ORDER[view.sort]);
          const page = rows.slice(0, view.shown);
          return (
            <>
              <input
                type="search"
                class="rl-find"
                placeholder={t("搜群名、群主、球馆")}
                aria-label={t("搜群名、群主、球馆")}
                value={view.find}
                onInput={(e) => change({ find: (e.target as HTMLInputElement).value })}
              />
              <div class="rl-chips">
                {KINDS.map(([k, label, test]) => {
                  const n = found.filter(test).length;
                  return k === "all" || k === view.kind || n > 0 ? (
                    <button type="button" key={k} aria-pressed={k === view.kind} onClick={() => change({ kind: k })}>
                      {t(label)} <em>{n}</em>
                    </button>
                  ) : null;
                })}
              </div>
              <div class="rl-sort">
                <span>{words.length ? t("找到 {n} 个群", { n: rows.length }) : t("{n} 个群", { n: rows.length })}</span>
                <label>
                  {t("排序")}{" "}
                  <select
                    value={view.sort}
                    onChange={(e) => change({ sort: (e.target as HTMLSelectElement).value as Sort })}
                  >
                    {SORTS.map(([s, label]) => (
                      <option key={s} value={s}>
                        {t(label)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              {page.length === 0 ? (
                <Nothing title={all.length ? t("没有找到群") : t("还没有群")} />
              ) : wide ? (
                <table class="rl-table">
                  <thead>
                    <tr>
                      <th>{t("群@manage")}</th>
                      <th>{t("群主")}</th>
                      <th class="r">{by("members", t("成员@manage"))}</th>
                      <th class="r">{t("近 30 天活动")}</th>
                      <th>{t("常打的地方")}</th>
                      <th class="r">{by("recent", t("上次活动"))}</th>
                      <th class="r">{by("ai", t("本月 AI"))}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {page.map((g) => (
                      <tr key={g.slug} onClick={() => route(`${ROOT}/groups/${g.slug}`)}>
                        <td>
                          <State g={g} />
                          <a href={`${ROOT}/groups/${g.slug}`} onClick={(e) => e.stopPropagation()}>
                            {g.name}
                          </a>
                        </td>
                        <td>{g.owner ?? t("没有群主")}</td>
                        <td class="r">{many(g.members)}</td>
                        <td class="r">{g.events}</td>
                        <td>{where(g) || "—"}</td>
                        <td class="r">{g.last ? shortDay(g.last) : "—"}</td>
                        <td class="r">{usd(g.ai)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <div class="card set-list bare">
                  {page.map((g) => (
                    <GroupRow key={g.slug} g={g} sort={view.sort} />
                  ))}
                </div>
              )}
              {rows.length > view.shown && (
                <button
                  type="button"
                  class="button secondary block"
                  onClick={() => change({ shown: view.shown + AT_A_TIME })}
                >
                  {t("再看 {n} 个", { n: Math.min(AT_A_TIME, rows.length - view.shown) })}
                </button>
              )}
            </>
          );
        }}
      </Wait>
    </Screen>
  );
}

/** The number at the end follows the order; without one, the line says when they last played. */
export function GroupRow({ g, sort }: { g: ListedGroup; sort?: Sort }) {
  const end: Record<Sort, [string, string]> = {
    recent: [g.last ? shortDay(g.last) : "—", t("上次活动")],
    members: [many(g.members), t("人@manage")],
    ai: [usd(g.ai), t("本月 AI")],
    created: [g.createdAt ? day(g.createdAt) : "", t("建群日")],
  };
  const about = sort === "recent" || sort === "created" ? where(g) : lastAndNext({ last: g.last, next: null });
  return (
    <a class="rl-group" href={`${ROOT}/groups/${g.slug}`}>
      <span class="rl-face g-face" style={{ "--g": g.color }} aria-hidden="true">
        {[...g.name.trim()][0] ?? ""}
      </span>
      <span class="rl-name">
        <b>{g.name}</b>
        <small>
          <State g={g} />
          {[
            g.number != null && groupNo(g.number),
            sort !== "members" && t("{size} 人", { size: many(g.members) }),
            about,
          ]
            .filter(Boolean)
            .join(" · ")}
        </small>
      </span>
      {sort && (
        <span class="rl-num">
          {end[sort][0]}
          <small>{end[sort][1]}</small>
        </span>
      )}
    </a>
  );
}

export const USE: Record<FigureUse, string> = {
  photo: tk("拍照登记"),
  map: tk("球场图"),
  scores: tk("记比分"),
  query: tk("查数据"),
  notes: tk("发版说明"),
};
/** AI: what all groups together have used, and beside it what is set for it, for the 超级管理员. */
export function AiUse({ home }: At) {
  const [result] = useApi<SiteAiUse>("/api/groups/ai");
  const [site] = useApi<SiteSettingsAnswer>("/api/groups/settings");
  return (
    <Screen title="AI" back={[SITE, t("全站管理")]} tabs={tabsOf(home)}>
      <Wait result={result}>
        {({ months, groups, prices }) => (
          <Wait result={site}>
            {(s) => {
              const now = months.find((m) => m.month === toLocal(new Date(), WEBSITE_TZ).date.slice(0, 7));
              const spent = spentOn(now?.used ?? [], prices);
              const used = months.some((m) => m.used.length);
              const uses = (Object.keys(USE) as FigureUse[])
                .map((use) => ({
                  use,
                  ...spentOn(
                    (now?.used ?? []).filter((u) => u.use === use),
                    prices,
                  ),
                }))
                .filter((u) => u.tokens > 0);
              // Shown as money, but as tokens where a model has no price.
              const worth = (x: Spent) => (x.cost === null ? t("{n} token", { n: short(x.tokens) }) : usd(x.cost));
              return (
                <>
                  {used ? (
                    <div class="fg">
                      <div class="fg-card">
                        <b class="rl-sum">{usd(spent.cost)}</b>
                        <p>
                          {[
                            t("本月到今天"),
                            t("识别了 {n} 张照片", { n: many(now?.photos ?? 0) }),
                            t("{n} token", { n: short(spent.tokens) }),
                            ...(s.budget ? [t("预算 {limit}", { limit: usd(s.budget) })] : []),
                          ].join(" · ")}
                        </p>
                        <MonthBars ai={months} prices={prices} />
                      </div>
                    </div>
                  ) : (
                    <Nothing title={t("还没有用过 AI")} />
                  )}
                  <Head title={t("设置@site")} />
                  <AiSettings site={s} />
                  {uses.length > 0 && (
                    <>
                      <Head title={t("用在哪里")} />
                      <div class="fg">
                        <div class="fg-card">
                          {uses.map((u) => (
                            <Share
                              key={u.use}
                              name={t(USE[u.use])}
                              value={worth(u)}
                              part={spent.cost ? (u.cost ?? 0) / spent.cost : u.tokens / spent.tokens}
                            />
                          ))}
                        </div>
                      </div>
                    </>
                  )}
                  {groups.length > 0 && (
                    <>
                      <Head title={t("哪些群用得多")} />
                      <div class="card set-list bare">
                        {groups.slice(0, 10).map((g) => (
                          <Row key={g.slug} label={g.name} value={worth(g)} href={`${ROOT}/groups/${g.slug}`} />
                        ))}
                      </div>
                    </>
                  )}
                  {used && <Estimate spent={spent} />}
                </>
              );
            }}
          </Wait>
        )}
      </Wait>
    </Screen>
  );
}
