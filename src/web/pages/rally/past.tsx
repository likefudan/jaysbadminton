import { useShown } from "../../Together";
import { createPortal } from "preact/compat";
import { useEffect, useState } from "preact/hooks";
import { dollars } from "../../../shared/settle";
import { parseDollars } from "../../../shared/spending";
import type { AdminEventSummary, MyEventResponse, MyEventsResponse, MyStats } from "../../../shared/types";
import { api } from "../../api";
import { CalorieRow } from "../../Calories";
import { GroupEdge, GroupTag, groupLook } from "../../groupMark";
import { onRefresh, useApi } from "../../hooks";
import { t, tm } from "../../lang";
import { SheetClose } from "../../Signup";
import { SpendingCard } from "../../Stats";
import { Screen, type TabsAt } from "../RallyLook";
import { type Past, costText, pastOf } from "../SportEvents";
import { Arrow } from "../Today";
import { Picker } from "./boards";
import { Chevron, type HomeGroup, type HomeMe, ROLES, at, colourOf, enter, md, useGroups, weekday } from "./common";
import { askedOf } from "./mine";
import { todayIs } from "./sport";

/**
 * 历史活动 of every group on one page (Ke Li 2026-12-28: 「我是不是现在看不到历史活动了？…我可能要补一些数据，
 * 比如说补那个花费」, then 「两处都放，按示意图做」): the events one took part in that are over, each with its
 * group's mark, what the group billed and what one paid oneself. A tap brings up the event to fill in
 * 自付费用 and 卡路里 without going into its group. Whoever runs a group has, on top, its events that still
 * wait for 结算 or for bills to be paid. Reached from the end of 活动 and from 我的.
 */

/** One past event of one group, with what its 我的花费 says of it (none when it isn't counted there). */
interface Played {
  g: HomeGroup;
  e: Past;
  /** 自付费用 as saved; null where the group keeps none for this event (they didn't come and weren't billed). */
  extraCents: number | null;
}
/** An event its organizer still has work on: 结算 to do, or bills out and not all paid. */
interface Waiting {
  g: HomeGroup;
  e: AdminEventSummary;
}
type Answer = { events: MyEventsResponse; stats: MyStats; running?: AdminEventSummary[] };

const mineIn = (g: HomeGroup) => `${g.home}/api/m/session`;
/** A group's 管理 as this signed-in account, and one event's page in it. */
const ADMIN_API = "/api/admin/google";
const adminEvent = (id: number) => `/admin/google?tab=events&event=${id}`;

/** Each group's past events, by the group's address; a group that doesn't answer is left out. */
function usePast(groups: HomeGroup[]): { got: Record<string, Answer>; done: boolean; again: () => void } {
  const [got, setGot] = useState<Record<string, Answer>>({});
  /** How many of the groups asked (`of`) have yet to answer. */
  const [left, setLeft] = useState<{ of: string; n: number } | null>(null);
  const [turn, setTurn] = useState(0);
  useEffect(() => onRefresh(() => setTurn((n) => n + 1)), []);
  const asked = askedOf(groups);
  const homes = asked.map((g) => `${g.home}|${ROLES[g.member.role] ? 1 : 0}`).join(" ");
  useEffect(() => {
    let alive = true;
    const list = homes ? homes.split(" ").map((h) => h.split("|") as [string, string]) : [];
    setLeft({ of: homes, n: list.length });
    for (const [home, runs] of list)
      void Promise.all([
        api<MyEventsResponse>(`${home}/api/m/session/events`),
        api<MyStats>(`${home}/api/m/session/stats`),
        // Only where they run events; a refusal there leaves the strip out, not the list.
        runs === "1"
          ? api<{ current: AdminEventSummary[] }>(`${home}${ADMIN_API}/events`).then(
              (r) => r.current,
              () => undefined,
            )
          : undefined,
      ])
        .then(
          ([events, stats, running]) => alive && setGot((all) => ({ ...all, [home]: { events, stats, running } })),
          () => undefined,
        )
        .finally(() => alive && setLeft((l) => l && { ...l, n: l.n - 1 }));
    return () => {
      alive = false;
    };
  }, [homes, turn]);
  return { got, done: left?.of === homes && left.n === 0, again: () => setTurn((n) => n + 1) };
}

const cost = (p: Played) => (p.e.amountCents ?? 0) + (p.extraCents ?? 0);

export function PastEvents(props: { me: HomeMe; tabs: TabsAt; back: [string, string] }) {
  const found = useGroups(props.me.rally);
  const groups = found.state === "ok" ? askedOf(found.data.groups) : [];
  const { got, done, again } = usePast(groups);
  const [only, setOnly] = useState<HomeGroup | null>(null);
  const [open, setOpen] = useState<{ home: string; id: number } | null>(null);
  const today = todayIs();
  const shown = groups.filter((g) => !only || g.home === only.home);
  const played: Played[] = shown
    .flatMap((g) => {
      const a = got[g.home];
      if (!a) return [];
      const extra = new Map(a.stats.history.map((h) => [h.id, h.extraCents]));
      return pastOf(a.events).map((e) => ({ g, e, extraCents: extra.get(e.id) ?? null }));
    })
    .sort((a, b) => (b.e.date + (b.e.startTime ?? "")).localeCompare(a.e.date + (a.e.startTime ?? "")));
  const waiting: Waiting[] = shown
    .flatMap((g) => (got[g.home]?.running ?? []).map((e) => ({ g, e })))
    // 待收款, and those past their day with sign-up closed that bill something: 结算 is what they wait for.
    .filter(({ e }) => e.status === "finalized" || (e.status === "closed" && !e.noFee && e.date <= today))
    .sort((a, b) => b.e.date.localeCompare(a.e.date));
  const months = [...new Set(played.map((p) => p.e.date.slice(0, 7)))];
  const on = open && played.find((p) => p.g.home === open.home && p.e.id === open.id);
  // Every group's at once: one that came in later put its events between those already there.
  const settled = useShown(found.state === "error" || (found.state === "ok" && done));
  const loading = !settled || (found.state === "ok" && !done && played.length === 0);
  return (
    <Screen title={t("历史活动")} back={props.back} tabs={props.tabs}>
      {groups.length > 1 && (
        <div class="ph-pick">
          <Picker all groups={groups} on={only} pick={setOnly} />
        </div>
      )}
      {!loading && waiting.length > 0 && (
        <section class="card ph-todo" aria-label={t("等你处理")}>
          <h2>
            {t("等你处理")}
            <small>{t("{n} 场活动", { n: waiting.length })}</small>
          </h2>
          <div class="sp-rows">
            {waiting.map(({ g, e }) => (
              <a
                key={g.home + e.id}
                class="rs-row"
                href={at(g, adminEvent(e.id))}
                rel="external"
                onClick={enter(g, adminEvent(e.id))}
              >
                <span class="rs-x">
                  <strong>
                    {md(e.date)} {e.title || e.location}
                  </strong>
                  <small>
                    <GroupMarkTag g={g} />
                    {e.status === "finalized" ? t("待收款") : t("还没结算")}
                  </small>
                </span>
                <span class="rs-do">{e.status === "finalized" ? t("改账单") : t("去结算")}</span>
              </a>
            ))}
          </div>
        </section>
      )}
      {loading && <p class="muted">{t("加载中…")}</p>}
      {found.state === "error" && <p class="error">{tm(found.message)}</p>}
      {!loading && found.state === "ok" && played.length === 0 && (
        <section class="card">
          <p class="muted">{t("还没有历史活动")}</p>
        </section>
      )}
      {!loading &&
        months.map((m) => {
          const of = played.filter((p) => p.e.date.slice(0, 7) === m);
          const sum = of.reduce((n, p) => n + cost(p), 0);
          const [y, mo] = m.split("-").map(Number);
          return (
            <div key={m}>
              <h2 class="sp-sec">
                {[
                  t("{y} 年 {m} 月", { y: y!, m: mo! }),
                  t("{n} 场活动", { n: of.length }),
                  ...(sum > 0 ? [t("共 {amount}", { amount: `$${dollars(sum)}` })] : []),
                ].join(" · ")}
              </h2>
              <div class="ec-list">
                {of.map((p) => (
                  <PastCard key={p.g.home + p.e.id} p={p} onOpen={() => setOpen({ home: p.g.home, id: p.e.id })} />
                ))}
              </div>
            </div>
          );
        })}
      {found.state === "ok" && done && Object.keys(got).length < groups.length && (
        <p class="muted small" role="status">
          {t("有的群暂时读不到，下面可能不全。")}
        </p>
      )}
      {on && <PastSheet p={on} onClose={() => setOpen(null)} onSaved={again} />}
    </Screen>
  );
}

/** The group's tag with its own colour, in a line of small words. */
function GroupMarkTag({ g }: { g: HomeGroup }) {
  const look = groupLook(colourOf(g));
  return (
    <span class="ph-mark" style={look}>
      <GroupTag name={g.name} />
    </span>
  );
}

function PastCard({ p, onOpen }: { p: Played; onOpen: () => void }) {
  const { g, e } = p;
  const look = groupLook(colourOf(g));
  return (
    <button type="button" class="ec ec-cal ph-card" style={look} onClick={onOpen}>
      <GroupEdge />
      <span class="ec-date">
        <b>{md(e.date)}</b>
        <span>{weekday(e.date)}</span>
      </span>
      <span class="rs-x">
        <strong>{e.title || e.location}</strong>
        <small>
          <GroupTag name={g.name} />
        </small>
      </span>
      <span class="ph-cost">
        <b>{costText(e)}</b>
        {p.extraCents !== null &&
          (p.extraCents > 0 ? (
            <small class="set">{t("自付 {amount}", { amount: `$${dollars(p.extraCents)}` })}</small>
          ) : (
            <small>{t("＋自付")}</small>
          ))}
      </span>
    </button>
  );
}

/**
 * One past event over the list: what the group billed (to read), 自付费用 to type, 卡路里 where the phone
 * can read it, and the way to the event's own page. Saving stays on the list.
 */
function PastSheet({ p, onClose, onSaved }: { p: Played; onClose: () => void; onSaved: () => void }) {
  const { g, e } = p;
  const base = mineIn(g);
  const [text, setText] = useState(p.extraCents ? dollars(p.extraCents) : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // The event as its group's own page has it, for 卡路里 (whether it can still be read is the group's to say).
  const [res, reload] = useApi<MyEventResponse>(`${base}/events/${e.id}`);
  const mine = res.state === "ok" ? res.data.event : null;
  const close = () => !busy && onClose();
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => ev.key === "Escape" && close();
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [busy]);
  async function save(cents: number) {
    setBusy(true);
    setError("");
    try {
      await api(`${base}/stats/extra`, { eventId: e.id, cents });
      onSaved();
      onClose();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }
  function submit(ev: Event) {
    ev.preventDefault();
    const cents = parseDollars(text);
    if (cents === null) setError(t("请输入金额，比如 15"));
    else void save(cents);
  }
  const title = `${md(e.date)} ${weekday(e.date)} · ${e.title || e.location}`;
  // Within the page, where the new look's styles reach it; over the page and its tabs (as 报名's sheet).
  return createPortal(
    <>
      <div class="sp-sheet-scrim" aria-hidden="true" onClick={close} />
      <div class="ev-edit rs-signup ph-sheet" role="dialog" aria-modal="true" aria-label={title}>
        <h3 class="sp-sheet-title">
          {title}
          <small style={{ "--g": colourOf(g) }}>
            <GroupTag name={g.name} />
          </small>
        </h3>
        <div class="ph-line">
          <span>{t("群里收")}</span>
          <b>{costText(e)}</b>
        </div>
        {p.extraCents !== null ? (
          <form class="ph-own" onSubmit={submit}>
            <label>
              <span>{t("自付费用")}</span>
              <span class="ph-input">
                $
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder="15"
                  aria-label={t("自付费用")}
                  value={text}
                  onInput={(ev) => {
                    setText((ev.target as HTMLInputElement).value);
                    setError("");
                  }}
                />
              </span>
            </label>
            <p class={error ? "error small" : "muted small"}>
              {error ? tm(error) : t("自己另外付的钱，比如进门交的场地费。只有你看得到。")}
            </p>
            <button type="submit" class="button block" disabled={busy}>
              {t("保存")}
            </button>
            {p.extraCents > 0 && (
              <button type="button" class="button danger block" disabled={busy} onClick={() => void save(0)}>
                {t("清除")}
              </button>
            )}
          </form>
        ) : (
          <p class="muted small">{t("这场你没到场，也没有账单，所以不记自付费用。")}</p>
        )}
        {mine && <CalorieRow base={base} e={mine} onChange={reload} />}
        <a class="rs-row rs-signup-more" href={at(g, `/e/${e.code}`)} rel="external" onClick={enter(g, `/e/${e.code}`)}>
          <span class="rs-x">
            <strong>{t("打开活动页面")}</strong>
          </span>
          <Chevron />
        </a>
        <SheetClose disabled={busy} onClick={close} />
      </div>
    </>,
    document.querySelector(".page.sp") ?? document.body,
  );
}

/** The way here, as one row under 活动's events: the name alone, no line under it (Ke Li 2026-12-28). */
export function PastRow() {
  return (
    <a class="rs-row ph-row" href="/groups/past">
      <span class="rs-x">
        <strong>{t("历史活动")}</strong>
      </span>
      <Arrow />
    </a>
  );
}

/**
 * 我的花费 of every group on one page, beside 历史活动 on 我的: the groups' own 我的花费 added up, to look at;
 * with one group picked it is that group's own card, where 自付 can be typed in 明细 too.
 */
export function AllSpend(props: { me: HomeMe; tabs: TabsAt }) {
  const found = useGroups(props.me.rally);
  const groups = found.state === "ok" ? askedOf(found.data.groups) : [];
  const { got, done, again } = usePast(groups);
  const [only, setOnly] = useState<HomeGroup | null>(groups.length === 1 ? groups[0]! : null);
  const one = only ?? (groups.length === 1 ? groups[0]! : null);
  const answers = groups.map((g) => got[g.home]).filter((a) => !!a);
  const stats: MyStats | null = one
    ? (got[one.home]?.stats ?? null)
    : answers.length > 0
      ? {
          ...answers[0]!.stats,
          // Each group numbers its own events: here they only need to differ.
          history: answers
            .flatMap((a) => a.stats.history)
            .sort((a, b) => a.date.localeCompare(b.date))
            .map((h, i) => ({ ...h, id: i })),
        }
      : null;
  const shown = useShown(found.state === "error" || (found.state === "ok" && done));
  return (
    <Screen title={t("我的花费")} back={["/groups/me", t("我的")]} tabs={props.tabs}>
      {groups.length > 1 && (
        <div class="ph-pick">
          <Picker all groups={groups} on={only} pick={setOnly} />
        </div>
      )}
      {found.state === "error" && <p class="error">{tm(found.message)}</p>}
      {(!shown || (!stats && !done)) && <p class="muted">{t("加载中…")}</p>}
      {shown && stats && <SpendingCard stats={stats} base={one ? mineIn(one) : undefined} onChanged={again} />}
      {done && answers.length < groups.length && (
        <p class="muted small" role="status">
          {t("有的群暂时读不到，下面可能不全。")}
        </p>
      )}
    </Screen>
  );
}
