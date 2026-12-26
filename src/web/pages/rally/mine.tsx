import { useEffect, useState } from "preact/hooks";
import type { MyStats, YearReview } from "../../../shared/types";
import { api } from "../../api";
import { onRefresh } from "../../hooks";
import { t } from "../../lang";
import { Panel } from "../../Panel";
import { Arrow, Stat } from "../Today";
import { keepBoardsGroup } from "./boards";
import { type HomeGroup, ROLES, at, colourOf, enter, initial, money, named } from "./common";

/**
 * 我的, one page for the account and every group (Ke Li 2026-12-26: 「只做一个我的页面」): what can be
 * added up across one's groups is on top, and what differs from group to group (昵称, the group's own
 * numbers) is a page further in, by group.
 */

/** This year in one group: how often they came, for how long, and what it cost. */
interface Year {
  count: number;
  hours: number;
  cents: number;
  /** The days they came, of every year, as the group dates them. */
  came: string[];
}
/** So many groups are asked, each two questions; someone in more sees the sum of these. */
const ASKED = 8;
const asked = (groups: HomeGroup[]) =>
  groups.filter((g) => !g.member.pending && g.home.startsWith("/")).slice(0, ASKED);

/** Each group's year, as the group itself counts it (its 我的数据), by the group's address; none while loading or unread. */
export type Years = Record<string, Year>;
export const askedOf = (groups: HomeGroup[]) => asked(groups);
export function useYears(groups: HomeGroup[]): Years {
  const [years, setYears] = useState<Record<string, Year>>({});
  const [turn, setTurn] = useState(0);
  useEffect(() => onRefresh(() => setTurn((n) => n + 1)), []);
  const homes = asked(groups)
    .map((g) => g.home)
    .join(" ");
  useEffect(() => {
    let alive = true;
    for (const home of homes ? homes.split(" ") : [])
      void Promise.all([
        api<MyStats>(`${home}/api/m/session/stats`),
        api<YearReview>(`${home}/api/m/session/year`),
      ]).then(
        ([stats, year]) =>
          alive &&
          setYears((y) => ({
            ...y,
            [home]: {
              count: stats.yearCount,
              hours: year.hours,
              cents: stats.yearSpendCents,
              came: (stats.history ?? []).filter((h) => h.attended).map((h) => h.date),
            },
          })),
        // A group that doesn't answer is left out of the sum, which then says of how many it is.
        () => undefined,
      );
    return () => {
      alive = false;
    };
  }, [homes, turn]);
  return years;
}

export const hoursText = (h: number) => String(Math.round(h * 10) / 10);
const dollars = (cents: number) => `$${Math.round(cents / 100)}`;

function Trio({ y }: { y: Pick<Year, "count" | "hours" | "cents"> }) {
  return (
    <div class="sp-trio">
      <Stat value={y.count} unit={t("次")} label={t("今年出勤")} icon={<path d="M5 12.5l4.5 4.5L19 7.5" />} />
      {/* No drawing beside these two: a long number needs the tile's whole width. */}
      <Stat value={hoursText(y.hours)} unit="h" label={t("今年时长")} icon={null} />
      <Stat value={dollars(y.cents)} unit="" label={t("今年花费")} icon={null} />
    </div>
  );
}

/** The year over all one's groups: only what adds up (a streak or a place on a board is one group's). */
export function Totals(props: { groups: HomeGroup[]; years: Record<string, Year> }) {
  const got = asked(props.groups)
    .map((g) => props.years[g.home])
    .filter((y): y is Year => !!y);
  if (got.length === 0) return null;
  const sum = got.reduce((a, y) => ({
    count: a.count + y.count,
    hours: a.hours + y.hours,
    cents: a.cents + y.cents,
    came: [],
  }));
  const all = props.groups.filter((g) => !g.member.pending).length;
  return (
    <section class="rm-totals" aria-label={t("今年合计")}>
      <Trio y={sum} />
      {all > 1 && (
        <p class="muted small">
          {got.length < all
            ? t("{n} 个群的合计，共 {all} 个群", { n: got.length, all })
            : t("{n} 个群的合计", { n: all })}
        </p>
      )}
    </section>
  );
}

const owed = (g: HomeGroup) =>
  g.member.unpaidCents > 0 ? t("待付 {amount}", { amount: `$${money(g.member.unpaidCents)}` }) : "";

/**
 * 我的群: every group one is in or waits to be let into, and the way to join another. A group's row
 * opens what is that group's own.
 */
export function MyGroups(props: { groups: HomeGroup[]; years: Record<string, Year> }) {
  const [open, setOpen] = useState<HomeGroup | null>(null);
  return (
    <section class="card rs-own">
      <h2>
        {t("我的群")}
        {props.groups.length > 0 && <small>{props.groups.length}</small>}
      </h2>
      <div class="sp-rows">
        {props.groups.map((g) => {
          const role = ROLES[g.member.role];
          const inside = (
            <>
              <span class="rs-face" style={`--g:${colourOf(g)}`}>
                {initial(named(g.name))}
              </span>
              <span class="rs-x">
                <strong>{named(g.name)}</strong>
                <small>{[role ? t(role) : "", g.member.name, owed(g)].filter(Boolean).join(" · ")}</small>
              </span>
            </>
          );
          return g.member.pending ? (
            <div key={g.home} class="rs-row">
              {inside}
              <span class="rs-chip">{t("待审核")}</span>
            </div>
          ) : (
            <button key={g.home} type="button" class="rs-row" onClick={() => setOpen(g)}>
              {inside}
              <Arrow />
            </button>
          );
        })}
        <a class="rs-row" href="/groups/join">
          <span class="rs-face rm-plus" aria-hidden="true">
            +
          </span>
          <span class="rs-x">
            <strong>{t("加群")}</strong>
          </span>
          <Arrow />
        </a>
      </div>
      {open && (
        <Panel title={named(open.name)} label={named(open.name)} onClose={() => setOpen(null)}>
          <OneGroup g={open} year={props.years[open.home]} />
        </Panel>
      )}
    </section>
  );
}

/** What is one group's own: its numbers for the year, and the pages that group keeps for this person. */
function OneGroup({ g, year }: { g: HomeGroup; year?: Year }) {
  const row = (path: string, title: string, sub?: string) => (
    <a class="rs-row" href={at(g, path)} rel="external" onClick={enter(g, path)}>
      <span class="rs-x">
        <strong>{title}</strong>
        {sub && <small>{sub}</small>}
      </span>
      <Arrow />
    </a>
  );
  return (
    <>
      {year && <Trio y={year} />}
      <section class="card rs-own rm-one">
        <div class="sp-rows">
          {g.member.unpaidCents > 0 && row("/me", t("去付款"), owed(g))}
          {row(
            "/me/profile",
            t("资料和昵称"),
            g.member.nickname ? `${g.member.name} · ${t("昵称")} ${g.member.nickname}` : g.member.name,
          )}
          {row("/me/profile", t("花费、历史活动和我的数据"))}
          <a class="rs-row" href="/groups/boards" onClick={() => keepBoardsGroup(g)}>
            <span class="rs-x">
              <strong>{t("排行榜")}</strong>
            </span>
            <Arrow />
          </a>
        </div>
      </section>
    </>
  );
}
