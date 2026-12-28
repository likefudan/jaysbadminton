import { useEffect, useState } from "preact/hooks";
import type { MyStats, YearReview } from "../../../shared/types";
import { api } from "../../api";
import { onRefresh } from "../../hooks";
import { LeaveForm, Rejoin } from "../../Leave";
import { t } from "../../lang";
import { Panel } from "../../Panel";
import { Arrow, Stat } from "../Today";
import { keepBoardsGroup } from "./boards";
import { type HomeGroup, type HomeMe, ROLES, at, colourOf, enter, initial, money, named } from "./common";
import { Invite } from "./Run";

/** A group's 管理, as 管理's own list of one's groups leads to it. */
const ADMIN = "/admin/google";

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
export const dollars = (cents: number) => `$${Math.round(cents / 100)}`;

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
      <span class="rs-face rm-asked" aria-hidden="true">
        {initial(a.groupName)}
      </span>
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
 * joining, or applying for one's own. A group's row opens what is that group's own.
 */
export function MyGroups(props: {
  groups: HomeGroup[];
  left?: HomeGroup[];
  years: Record<string, Year>;
  /** One's application for a group of one's own, until a group was made of it. */
  application?: HomeMe["application"];
}) {
  const [open, setOpen] = useState<HomeGroup | null>(null);
  const [gone, setGone] = useState<HomeGroup | null>(null);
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
          {props.application && <Asked a={props.application} />}
          <a class="rs-row" href="/groups/join">
            <span class="rs-face rm-plus" aria-hidden="true">
              +
            </span>
            <span class="rs-x">
              <strong>{t("加群")}</strong>
            </span>
            <Arrow />
          </a>
          {/* Most come to play: starting a group is the last row, and gone while an application is open. */}
          {!props.application && (
            <a class="rs-row" href="/groups/apply">
              <span class="rs-face rm-plus rm-pen" aria-hidden="true">
                <svg
                  viewBox="0 0 24 24"
                  width="20"
                  height="20"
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
        {open && (
          <Panel title={named(open.name)} label={named(open.name)} onClose={() => setOpen(null)}>
            <OneGroup g={open} year={props.years[open.home]} onLeft={() => setOpen(null)} />
          </Panel>
        )}
      </section>
      {/* 退群 with something still open there (Ke Li 2026-12-26: 「有欠款的话会一直保留显示」). */}
      {left.length > 0 && (
        <section class="card rs-own">
          <h2>{t("已退出的群")}</h2>
          <div class="sp-rows">
            {left.map((g) => (
              <button key={g.home} type="button" class="rs-row" onClick={() => setGone(g)}>
                <span class="rs-face rm-left">{initial(named(g.name))}</span>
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

/** What is one group's own: its numbers for the year, and the pages that group keeps for this person. */
function OneGroup({ g, year, onLeft }: { g: HomeGroup; year?: Year; onLeft: () => void }) {
  const [leaving, setLeaving] = useState(false);
  const [inviting, setInviting] = useState(false);
  const role = ROLES[g.member.role];
  const waiting = g.member.waiting ?? 0;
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
      {/* Bringing people in and running the group lead the group's own page (Ke Li 2026-12-28): everyone
          in it can invite (2026-12-26), and whoever runs it goes on to its 管理. */}
      <section class="card rs-own rm-one">
        <div class="sp-rows">
          <button type="button" class="rs-row" onClick={() => setInviting(true)}>
            <span class="rs-x">
              <strong>{t("邀请朋友加入")}</strong>
              <small>{t("邀请码和二维码")}</small>
            </span>
            <Arrow />
          </button>
          {role && (
            <a class="rs-row" href={at(g, ADMIN)} rel="external" onClick={enter(g, ADMIN)}>
              <span class="rs-x">
                <strong>{t("管理这个群")}</strong>
                <small>{waiting > 0 ? `${t(role)} · ${t("{n} 人待审核", { n: waiting })}` : t(role)}</small>
              </span>
              {waiting > 0 && <span class="rs-chip rm-tag no">{waiting}</span>}
              <Arrow />
            </a>
          )}
        </div>
      </section>
      {inviting && (
        <Panel title={named(g.name)} label={t("邀请朋友加入")} onClose={() => setInviting(false)}>
          <Invite home={g.home} name={g.name} />
        </Panel>
      )}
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
      {/* 退群, at the very end of what is the group's own (Ke Li 2026-12-26). */}
      {g.home.startsWith("/") && (
        <section class="card rs-own rm-one">
          <div class="sp-rows">
            <button type="button" class="rs-row rm-leave" onClick={() => setLeaving(true)}>
              <span class="rs-x">
                <strong>{t("退出这个群")}</strong>
              </span>
              <Arrow />
            </button>
          </div>
        </section>
      )}
      {leaving && (
        <Panel title={t("退出这个群")} label={t("退出这个群")} onClose={() => setLeaving(false)}>
          <LeaveForm
            base={mineIn(g)}
            group={named(g.name)}
            close={() => setLeaving(false)}
            onLeft={() => {
              setLeaving(false);
              onLeft();
            }}
          />
        </Panel>
      )}
    </>
  );
}
