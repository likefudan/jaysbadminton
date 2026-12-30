import type { ComponentType } from "preact";
import { useEffect, useState } from "preact/hooks";
import type { ActivityDay, MemberProfile, MyStats, YearReview } from "../../../shared/types";
import { api, keptAnswer } from "../../api";
import { onRefresh } from "../../hooks";
import { Rejoin } from "../../Leave";
import { t } from "../../lang";
import { Panel } from "../../Panel";
import { Arrow } from "../Today";
import { type HomeGroup, type HomeMe, ROLES, at, colourOf, enter, money, named } from "./common";

/** A group's own 我的: its member's year, badges, 资料, and the ways to invite, run and leave it. */
const OWN = "/me/profile";

/** The member's own api in a group on this website, as this signed-in browser. */
const mineIn = (g: HomeGroup) => `${g.home}/api/m/session`;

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
  /** The group's badges, all-time. */
  milestones: YearReview["milestones"];
  /** The year's venues in that group, by how often. */
  venues: { name: string; count: number }[];
  /** Their days there, as the group's own 出勤 map has them; none when the group didn't say. */
  activity: ActivityDay[];
}
/** So many groups are asked, each two questions; someone in more sees the sum of these. */
const ASKED = 8;
const asked = (groups: HomeGroup[]) =>
  groups.filter((g) => !g.member.pending && g.home.startsWith("/")).slice(0, ASKED);

/** Each group's year, as the group itself counts it (its 我的数据), by the group's address; none while loading or unread. */
export type Years = Record<string, Year>;
export const askedOf = (groups: HomeGroup[]) => asked(groups);
/** What useYears asks, for the page to wait for (Together.tsx). */
export const yearAsks = (groups: HomeGroup[], days = true): string[] =>
  asked(groups).flatMap((g) => ["stats", "year", ...(days ? ["profile"] : [])].map((x) => `${mineIn(g)}/${x}`));
const yearOf = (stats: MyStats, year: YearReview, profile: MemberProfile | null): Year => ({
  count: stats.yearCount,
  hours: year.hours,
  cents: stats.yearSpendCents,
  came: (stats.history ?? []).filter((h) => h.attended).map((h) => h.date),
  milestones: year.milestones ?? [],
  venues: year.venues ?? (year.venue ? [year.venue] : []),
  activity: profile?.activity ?? [],
});
/** As the page had them last time, to show at once (hooks.ts). */
const keptYears = (groups: HomeGroup[]): Years =>
  Object.fromEntries(
    asked(groups).flatMap((g) => {
      const [stats, year, profile] = [
        keptAnswer<MyStats>(`${mineIn(g)}/stats`),
        keptAnswer<YearReview>(`${mineIn(g)}/year`),
        keptAnswer<MemberProfile>(`${mineIn(g)}/profile`),
      ];
      return stats && year ? [[g.home, yearOf(stats, year, profile ?? null)]] : [];
    }),
  );
/** `days`: with the days each group's 出勤 map has, one more question a group; 今天 does without. */
export function useYears(groups: HomeGroup[], days = true): Years {
  const [years, setYears] = useState<Years>(() => keptYears(groups));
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
        // The map is one more card: a group that can't give it still counts in the numbers.
        days ? api<MemberProfile>(`${home}/api/m/session/profile`).catch(() => null) : null,
      ]).then(
        ([stats, year, profile]) => alive && setYears((y) => ({ ...y, [home]: yearOf(stats, year, profile) })),
        // A group that doesn't answer is left out of the sum, which then says of how many it is.
        () => undefined,
      );
    return () => {
      alive = false;
    };
  }, [homes, turn, days]);
  return years;
}

export const hoursText = (h: number) => String(Math.round(h * 10) / 10);
export const dollars = (cents: number) => `$${Math.round(cents / 100)}`;

const owed = (g: HomeGroup) =>
  g.member.unpaidCents > 0 ? t("待付 {amount}", { amount: `$${money(g.member.unpaidCents)}` }) : "";

type Application = NonNullable<HomeMe["application"]>;

/**
 * A group one asked for, among one's groups until it is one (Ke Li 2026-12-28: 「只有一栏就是我的群」):
 * waiting, refused, or approved with the group still to be made. One at a time. Once the group is
 * made it is a row like any other, with no mark (Ke Li 2026-12-28).
 */
function Asked({ a }: { a: Application }) {
  const [href, tag, tone, subs] =
    a.status === "pending"
      ? [
          "/groups/apply",
          t("审核中"),
          "due",
          [
            t("申请审核中，有结果会发邮件告诉你"),
            ...(a.groupSlug ? [t("群号 {slug} 为你留着，通过以后群自动建好。", { slug: a.groupSlug })] : []),
          ],
        ]
      : a.status === "approved"
        ? ["/groups/create", t("去建群"), "ok", [t("申请已通过，现在可以建群")]]
        : [
            "/groups/apply",
            t("没通过"),
            "no",
            [
              t("「{name}」没有通过，可以修改以后再申请", { name: a.groupName }),
              ...(a.note ? [t("审核的人说：{note}", { note: a.note })] : []),
            ],
          ];
  return (
    <a class="rs-row" href={href}>
      <i class="rm-dot rm-asked" aria-hidden="true" />
      <span class="rs-x">
        <strong>{a.groupName}</strong>
        {subs.map((s) => (
          <small key={s}>{s}</small>
        ))}
      </span>
      <span class={`rs-chip rm-tag ${tone}`}>{tag}</span>
    </a>
  );
}

/**
 * 我的群: every group one is in, waits to be let into or has asked to start, and the ways to one more:
 * joining, or applying for one's own. A group's row opens that group's own 我的.
 */
export function MyGroups(props: {
  groups: HomeGroup[];
  left?: HomeGroup[];
  /** One's application for a group of one's own, until a group was made of it. */
  application?: HomeMe["application"];
}) {
  const [gone, setGone] = useState<HomeGroup | null>(null);
  // A group's invitation, opened from its row. The form comes when first asked for, as on the group's own 我的.
  const [inviting, setInviting] = useState<HomeGroup | null>(null);
  const [Invite, setInvite] = useState<ComponentType<{ home: string; name: string }> | null>(null);
  const invite = (g: HomeGroup) => {
    setInviting(g);
    if (Invite) return;
    void import("./Run").then(
      (run) => setInvite(() => run.Invite),
      () => setInviting(null),
    );
  };
  const left = props.left ?? [];
  return (
    <>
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
                {/* A dot of the group's colour, as in 排行榜's menu of groups: no square with the name's
                    first letter in it (Ke Li 2026-12-29). */}
                <i class="rm-dot" aria-hidden="true" style={`--g:${colourOf(g)}`} />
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
              // Straight to the group's own 我的, which is all of that group for its member (Ke Li
              // 2026-12-28: the page in between led there by two of its rows).
              // The invitation is one tap from here (Ke Li 2026-12-28); the rest of the row is the link.
              <div key={g.home} class="rs-row rs-with">
                <a class="rs-in" href={at(g, OWN)} rel="external" onClick={enter(g, OWN)}>
                  {inside}
                </a>
                <button
                  type="button"
                  class="rs-share"
                  aria-label={t("邀请朋友加入 {name}", { name: named(g.name) })}
                  onClick={() => invite(g)}
                >
                  <svg
                    viewBox="0 0 24 24"
                    width="18"
                    height="18"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M12 15V4M8 7.5L12 3.5l4 4M5.5 12v6.5a1.5 1.5 0 0 0 1.5 1.5h10a1.5 1.5 0 0 0 1.5-1.5V12" />
                  </svg>
                </button>
                <Arrow />
              </div>
            );
          })}
          {props.application && <Asked a={props.application} />}
          <a class="rs-row" href="/groups/join">
            <span class="rm-ico" aria-hidden="true">
              <svg
                viewBox="0 0 24 24"
                width="18"
                height="18"
                fill="none"
                stroke="currentColor"
                stroke-width="2.2"
                aria-hidden="true"
              >
                <path d="M12 5v14M5 12h14" stroke-linecap="round" />
              </svg>
            </span>
            <span class="rs-x">
              <strong>{t("加群")}</strong>
            </span>
            <Arrow />
          </a>
          {/* Most come to play: starting a group is the last row, and gone while an application is open. */}
          {!props.application && (
            <a class="rs-row" href="/groups/apply">
              <span class="rm-ico" aria-hidden="true">
                <svg
                  viewBox="0 0 24 24"
                  width="18"
                  height="18"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  aria-hidden="true"
                >
                  <path d="M4 20h4L19 9l-4-4L4 16v4z" stroke-linejoin="round" />
                </svg>
              </span>
              <span class="rs-x">
                <strong>{t("申请建群")}</strong>
              </span>
              <Arrow />
            </a>
          )}
        </div>
      </section>
      {/* 退群 with something still open there (Ke Li 2026-12-26: 「有欠款的话会一直保留显示」). */}
      {inviting && Invite && (
        <Panel title={named(inviting.name)} label={t("邀请朋友加入")} onClose={() => setInviting(null)}>
          <Invite home={inviting.home} name={named(inviting.name)} />
        </Panel>
      )}
      {left.length > 0 && (
        <section class="card rs-own">
          <h2>{t("已退出的群")}</h2>
          <div class="sp-rows">
            {left.map((g) => (
              <button key={g.home} type="button" class="rs-row" onClick={() => setGone(g)}>
                <i class="rm-dot" aria-hidden="true" />
                <span class="rs-x">
                  <strong>{named(g.name)}</strong>
                  <small>{owed(g) || t("还有活动没结算")}</small>
                </span>
                <Arrow />
              </button>
            ))}
          </div>
          {gone && (
            <Panel title={named(gone.name)} label={named(gone.name)} onClose={() => setGone(null)}>
              <LeftGroup g={gone} onBack={() => setGone(null)} />
            </Panel>
          )}
        </section>
      )}
    </>
  );
}

/** A group they left: what is still owed there and the way to pay it, and the way back in. */
function LeftGroup({ g, onBack }: { g: HomeGroup; onBack: () => void }) {
  return (
    <>
      <p class="muted small rm-note">
        {g.member.unpaidCents > 0
          ? t("你已退出这个群，还有 {amount} 没付清。付清以后，这个群就不再显示在这里。", {
              amount: `$${money(g.member.unpaidCents)}`,
            })
          : t("你已退出这个群，但还在一场没结算的活动名单上。结算、付清以后，这个群就不再显示在这里。")}
      </p>
      <section class="card rs-own rm-one">
        <div class="sp-rows">
          <a class="rs-row" href={at(g, "/me")} rel="external" onClick={enter(g, "/me")}>
            <span class="rs-x">
              <strong>{g.member.unpaidCents > 0 ? t("去付款") : t("查看账单")}</strong>
              {owed(g) && <small>{owed(g)}</small>}
            </span>
            <Arrow />
          </a>
        </div>
      </section>
      {g.home.startsWith("/") && (
        <div class="rm-back">
          <Rejoin base={mineIn(g)} asked={false} onBack={onBack} />
        </div>
      )}
    </>
  );
}
