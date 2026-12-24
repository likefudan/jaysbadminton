import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { SITE } from "../base";
import { StayChart, stayText } from "../Stay";
import { AI_PRICES, type PhotoUsage } from "../../shared/ai";
import { QUEUE_DEFAULT_ROUND_MIN, QUEUE_ROUND_MAX, QUEUE_ROUND_MIN } from "../../shared/courtQueue";
import { AddressInput } from "../AddressInput";
import { CourtCombo } from "../CourtCombo";
import type {
  AdminEventSummary,
  AuditEntry,
  AdminViewer,
  EventDefaults,
  EventDetail,
  MemberSummary,
  OrganizersBlock,
  GuestChoice,
  RosterEntry,
  Venue,
} from "../../shared/types";
import { BOOKED_COURTS_MAX, BOOKED_COURT_MAX, statusZh } from "../../shared/types";
import { api } from "../api";
import { Card, CopyButton, copyText, Empty, Field, Load, SettingRow, useAction } from "../components";
import { EventInfo, mapLink, monthDay } from "../events";
import { faceHue, sportUi } from "../sport";
import { type FriendSlot, FriendsEditor, fromSlots, toSlots } from "../FriendsEditor";
import { useApi, useWide } from "../hooks";
import { has } from "../organizers";
import { Billing } from "./AdminSettle";
import { t, fmtDate, fmtInstant, tk, weekdayOf } from "../i18n";
import { goDown, goReplace, goSide, goUp, useOnReturn } from "../adminNav";
import { MasterDetail } from "../MasterDetail";
import { SubBar } from "../SubBar";
import { Panel } from "../Panel";
import { ask } from "../ask";

const PAST_PAGE = 30;

export function EventsTab(props: {
  base: string;
  /** The event open (or 新建活动), from the address (adminNav.ts). */
  event?: number | "new";
  members: MemberSummary[];
  organizers: OrganizersBlock | null;
  viewer: AdminViewer;
}) {
  const [pastShown, setPastShown] = useState(PAST_PAGE);
  // The Owner and admins, with the 组织者 feature on, see who runs each event and can show one person's.
  const byManager = has(props.viewer, "group") && !!props.organizers;
  const [manager, setManager] = useState("");
  const path = `${props.base}/events?past=${pastShown}${byManager && manager ? `&manager=${encodeURIComponent(manager)}` : ""}`;
  const [list, reload] = useApi<{
    current: AdminEventSummary[];
    past: AdminEventSummary[];
    morePast: boolean;
    /** With `group`: everyone who has run an event. */
    managers?: { id: string; name: string }[];
  }>(path);
  const mode = props.event === undefined ? "list" : props.event === "new" ? "create" : props.event;
  // The list again on the way back from an event, with what changed there.
  useOnReturn(mode === "list", reload);
  const owner = props.members.find((m) => m.isOwner);
  // Past managers (organizers since revoked) can be picked too: the list names everyone who ran one.
  const current = new Set([owner?.id, ...(props.organizers?.list ?? []).map((o) => o.id)]);
  const formerManagers = list.state === "ok" ? (list.data.managers ?? []).filter((m) => !current.has(m.id)) : [];
  // Until the new filter's list arrives, show it loading rather than the previous person's events
  // (显示更早的活动 only changes past=, and keeps the list on screen meanwhile).
  const filterOf = (p: string | undefined) => new URLSearchParams(p?.split("?")[1] ?? "").get("manager") ?? "";
  const shown: typeof list =
    list.state !== "loading" && filterOf(list.path) !== filterOf(path) ? { state: "loading" } : list;

  const wide = useWide();
  // Beside an open event (wide screens) another one takes its place.
  const openEvent = (event: number | "new") => (wide ? goSide : goDown)({ tab: "events", event });
  const detail =
    mode === "create" ? (
      <CreateEvent
        base={props.base}
        owner={has(props.viewer, "group")}
        onDone={(id) => {
          if (id === undefined) goUp({ tab: "events" });
          else {
            goReplace({ tab: "events", event: id });
            reload();
          }
        }}
      />
    ) : typeof mode === "number" ? (
      <EventAdmin
        key={mode}
        base={props.base}
        id={mode}
        members={props.members}
        organizers={props.organizers}
        viewer={props.viewer}
        onBack={() => goUp({ tab: "events" })}
        onChange={wide ? reload : undefined}
      />
    ) : null;
  return (
    <MasterDetail detail={detail} empty={t("在左边选一个活动，或者新建一个")}>
      <button type="button" class="button block" onClick={() => openEvent("new")}>
        {t("＋ 新建活动")}
      </button>
      {byManager && (
        <label class="field filter-row">
          <span>{t("负责人")}</span>
          <select value={manager} onChange={(e) => setManager((e.target as HTMLSelectElement).value)}>
            <option value="">{t("所有负责人")}</option>
            {owner && <option value={owner.id}>{t("群主（{name}）", { name: owner.username })}</option>}
            {props.organizers!.list.map((o) => (
              <option key={o.id} value={o.id}>
                {o.username}
              </option>
            ))}
            {formerManagers.map((o) => (
              <option key={o.id} value={o.id}>
                {t("{name}（已卸任）", { name: o.name })}
              </option>
            ))}
          </select>
        </label>
      )}
      <Load result={shown}>
        {(l) => (
          <>
            <Card title={t("进行中")}>
              {l.current.length === 0 && <Empty>{t("没有进行中的活动")}</Empty>}
              {l.current.map((e) => (
                <EventRow key={e.id} e={e} on={mode === e.id} onOpen={() => openEvent(e.id)} />
              ))}
            </Card>
            {l.past.length > 0 && (
              <Card title={t("已结束")}>
                {l.past.map((e) => (
                  <EventRow key={e.id} e={e} on={mode === e.id} onOpen={() => openEvent(e.id)} />
                ))}
                {l.morePast && (
                  <button
                    type="button"
                    class="button secondary block"
                    onClick={() => setPastShown((n) => n + PAST_PAGE)}
                  >
                    {t("显示更早的活动")}
                  </button>
                )}
              </Card>
            )}
          </>
        )}
      </Load>
    </MasterDetail>
  );
}

function EventRow(props: { e: AdminEventSummary; on: boolean; onOpen: () => void }) {
  return (
    <button
      type="button"
      class={props.on ? "event-link on" : "event-link"}
      aria-current={props.on ? "page" : undefined}
      onClick={props.onOpen}
    >
      <EventInfo e={props.e} compact />
      <span class="chevron">›</span>
    </button>
  );
}

function CreateEvent(props: { base: string; owner: boolean; onDone: (id?: number) => void }) {
  const [defaults] = useApi<EventDefaults>(`${props.base}/events/defaults`);
  return (
    <>
      <SubBar back={() => props.onDone()} label={t("所有活动")} title={t("新建活动")} />
      <Load result={defaults}>
        {(d) => <CreateForm base={props.base} owner={props.owner} d={d} onDone={props.onDone} />}
      </Load>
    </>
  );
}

function CreateForm(props: { base: string; owner: boolean; d: EventDefaults; onDone: (id?: number) => void }) {
  const d = props.d;
  const [date, setDate] = useState("");
  const [startTime, setStart] = useState(d.startTime);
  const [endTime, setEnd] = useState(d.endTime);
  const [location, setLocation] = useState(d.location);
  const [address, setAddress] = useState(d.address);
  const [notes, setNotes] = useState("");
  const [days, setDays] = useState(d.deadlineDays);
  const [hours, setHours] = useState(d.deadlineHours);
  const [deadlineOn, setDeadlineOn] = useState(d.deadlineOn);
  const [joinSelf, setJoinSelf] = useState(true);
  const [title, setTitle] = useState("");
  // 排队系统 and 无需收款 go with the venue: the remembered venue brings its settings along.
  const lastVenue = d.locations.find((v) => v.name === d.location);
  const lastQueue = lastVenue?.queueRoundMin ?? null;
  const [queueOn, setQueueOn] = useState(lastQueue !== null);
  const [roundMin, setRoundMin] = useState(String(lastQueue ?? QUEUE_DEFAULT_ROUND_MIN));
  const [noFee, setNoFee] = useState(lastVenue?.noFee ?? false);
  const { busy, error, run } = useAction();
  const knownVenue = (v: Venue) => {
    setQueueOn(v.queueRoundMin !== null);
    setRoundMin(String(v.queueRoundMin ?? QUEUE_DEFAULT_ROUND_MIN));
    setNoFee(v.noFee);
  };

  async function submit(ev: Event) {
    ev.preventDefault();
    const body = {
      title,
      date,
      startTime,
      endTime,
      location,
      address,
      notes,
      queueRoundMin: queueOn ? Number(roundMin) : null,
      noFee,
      deadlineDays: days,
      deadlineHours: hours,
      noDeadline: !deadlineOn,
      joinSelf,
    };
    const r = await run(() => api<EventDetail>(`${props.base}/events`, body));
    if (r) props.onDone(r.id);
  }

  // 最近的场馆 are on the form itself, one tap each (Ke Li switches between three); the Owner
  // forgets one on the 场馆 panel.
  const [venues, setVenues] = useState(d.locations);
  const [panel, setPanel] = useState<"venue" | "more" | null>(null);
  const pickVenue = (v: Venue) => {
    setLocation(v.name);
    setAddress(v.address);
    knownVenue(v);
  };
  // No confirmation: it only forgets a shortcut, and typing the venue again brings it back.
  async function forget(name: string) {
    const before = venues;
    setVenues((list) => list.filter((v) => v.name !== name));
    try {
      await api(`${props.base}/locations/remove`, { name });
    } catch {
      setVenues(before);
    }
  }
  const more = [title.trim(), notes.trim()].filter(Boolean).join(" · ");

  return (
    <Card>
      {/* One screen on a phone (Ke Li 2026-11-13): when and where as one list, the switches as
          another; a new venue or address, and the title and notes, are a tap away on a panel.
          One column on a wide screen too: it sits beside the list there, in half the width. */}
      <form onSubmit={submit}>
        <OptionRows>
          <WhenRowsInner
            date={date}
            start={startTime}
            end={endTime}
            onDate={setDate}
            onStart={setStart}
            onEnd={setEnd}
          />
          <OptionLink label={t("场馆")} value={location.trim()} empty={t("填写")} onOpen={() => setPanel("venue")} />
          {venues.length > 0 && (
            <div class="opt-chips chips">
              {venues.map((v) => (
                <button
                  type="button"
                  key={v.name}
                  class={v.name === location ? "chip on" : "chip"}
                  aria-pressed={v.name === location}
                  onClick={() => pickVenue(v)}
                >
                  {v.name}
                </button>
              ))}
            </div>
          )}
          {address.trim() && <div class="opt-note">{address}</div>}
        </OptionRows>
        <OptionRows>
          <OptionSwitch label={t("我自己也报名")} on={joinSelf} onOn={setJoinSelf} />
          <FeeField noFee={noFee} onNoFee={setNoFee} />
          <QueueField on={queueOn} minutes={roundMin} onOn={setQueueOn} onMinutes={setRoundMin} />
          <DeadlineField
            on={deadlineOn}
            days={days}
            hours={hours}
            onOn={setDeadlineOn}
            onDays={setDays}
            onHours={setHours}
          />
          <OptionLink label={t("标题和备注")} value={more} empty={t("选填")} onOpen={() => setPanel("more")} />
        </OptionRows>
        {error && <p class="error">{error}</p>}
        <button type="submit" class="button block" disabled={busy || !date}>
          {t("创建活动")}
        </button>
      </form>
      {panel === "venue" && (
        <Panel title={t("场馆")} label={t("场馆")} onClose={() => setPanel(null)}>
          <Card>
            <VenueFields
              base={props.base}
              venues={venues}
              onForget={props.owner ? forget : undefined}
              venue={location}
              address={address}
              onVenue={setLocation}
              onAddress={setAddress}
              onKnown={knownVenue}
            />
            <button type="button" class="button block" onClick={() => setPanel(null)}>
              {t("完成")}
            </button>
          </Card>
        </Panel>
      )}
      {panel === "more" && (
        <Panel title={t("标题和备注")} label={t("标题和备注")} onClose={() => setPanel(null)}>
          <Card>
            <Field label={t("活动标题")} value={title} onInput={setTitle} />
            <NotesField value={notes} onInput={setNotes} />
            <button type="button" class="button block" onClick={() => setPanel(null)}>
              {t("完成")}
            </button>
          </Card>
        </Panel>
      )}
    </Card>
  );
}

/** A row of the list that opens a panel: its label, what is set now (or a grey word), and ›. */
function OptionLink(props: { label: string; value: string; empty: string; onOpen: () => void }) {
  return (
    <button type="button" class="opt-row opt-link" onClick={props.onOpen}>
      <span>{props.label}</span>
      <span class={props.value ? "opt-link-value" : "opt-link-value empty"}>{props.value || props.empty}</span>
      <span class="chevron" aria-hidden="true">
        ›
      </span>
    </button>
  );
}

/**
 * 需要收款 + 自动对账, 排队系统 and 报名截止时间 as one compact list (Ke Li 2026-11-10, option A):
 * a row per switch, its setting on a short line under it, no explanation lines.
 */
function OptionRows(props: { children: ComponentChildren }) {
  return <div class="opt-group">{props.children}</div>;
}

/** 日期 and 时间 (start – end) as two rows of one box (Ke Li 2026-11-10, option A). */
function WhenRows(props: {
  date: string;
  start: string;
  end: string;
  onDate: (v: string) => void;
  onStart: (v: string) => void;
  onEnd: (v: string) => void;
}) {
  return (
    <OptionRows>
      <WhenRowsInner {...props} />
    </OptionRows>
  );
}

/** The two rows of {@link WhenRows}, for a list that goes on (新建活动 has 场馆 under them). */
function WhenRowsInner(props: {
  date: string;
  start: string;
  end: string;
  onDate: (v: string) => void;
  onStart: (v: string) => void;
  onEnd: (v: string) => void;
}) {
  const value = (on: (v: string) => void) => (e: Event) => on((e.target as HTMLInputElement).value);
  return (
    <>
      <label class="opt-row">
        <span>{t("日期")}</span>
        <input type="date" class="opt-value" value={props.date} onInput={value(props.onDate)} />
      </label>
      <div class="opt-row">
        <span>{t("时间")}</span>
        <span class="opt-range">
          <input
            type="time"
            class="opt-value"
            aria-label={t("开始")}
            value={props.start}
            onInput={value(props.onStart)}
          />
          –
          <input type="time" class="opt-value" aria-label={t("结束")} value={props.end} onInput={value(props.onEnd)} />
        </span>
      </div>
    </>
  );
}

function OptionSwitch(props: { label: string; on: boolean; onOn: (on: boolean) => void }) {
  return (
    <label class="opt-row">
      <span>{props.label}</span>
      <input
        type="checkbox"
        role="switch"
        aria-checked={props.on}
        checked={props.on}
        onChange={(e) => props.onOn((e.target as HTMLInputElement).checked)}
      />
    </label>
  );
}

/**
 * 需要收款 + 自动对账 (Ke Li 2026-11-10), the 无需收款 switch the other way round: off is an event
 * where everyone pays at the door, with no fees, bills or payments; it ends by hand or by itself
 * an hour after its end time.
 */
function FeeField(props: { noFee: boolean; onNoFee: (noFee: boolean) => void }) {
  return <OptionSwitch label={t("需要收款 + 自动对账")} on={!props.noFee} onOn={(on) => props.onNoFee(!on)} />;
}

/** 报名截止时间: on with how long before the start, or off (sign-up open until the end). */
function DeadlineField(props: {
  on: boolean;
  days: number;
  hours: number;
  onOn: (on: boolean) => void;
  onDays: (n: number) => void;
  onHours: (n: number) => void;
}) {
  return (
    <>
      <OptionSwitch label={t("报名截止时间")} on={props.on} onOn={props.onOn} />
      {props.on && (
        <div class="opt-sub">
          <span>{t("活动开始前")}</span>
          <select
            aria-label={t("活动开始前")}
            value={props.days}
            onChange={(e) => props.onDays(Number((e.target as HTMLSelectElement).value))}
          >
            {Array.from({ length: 15 }, (_, i) => (
              <option key={i} value={i}>
                {t("{n} 天", { n: i })}
              </option>
            ))}
          </select>
          <select value={props.hours} onChange={(e) => props.onHours(Number((e.target as HTMLSelectElement).value))}>
            {Array.from({ length: 24 }, (_, i) => (
              <option key={i} value={i}>
                {t("{n} 小时", { n: i })}
              </option>
            ))}
          </select>
        </div>
      )}
    </>
  );
}

/** 排队系统: on for venues where courts are taken by queuing on the venue's computer, with the round length. */
function QueueField(props: {
  on: boolean;
  minutes: string;
  onOn: (on: boolean) => void;
  onMinutes: (v: string) => void;
}) {
  return (
    <>
      <OptionSwitch label={t("排队系统")} on={props.on} onOn={props.onOn} />
      {props.on && (
        <div class="opt-sub">
          <span>{t("每轮")}</span>
          <input
            type="number"
            inputMode="numeric"
            min={QUEUE_ROUND_MIN}
            max={QUEUE_ROUND_MAX}
            aria-label={t("每轮多少分钟")}
            value={props.minutes}
            onInput={(e) => props.onMinutes((e.target as HTMLInputElement).value)}
          />
          <span>{t("分钟")}</span>
        </div>
      )}
    </>
  );
}

function NotesField(props: { value: string; onInput: (value: string) => void }) {
  return (
    <label class="field">
      <span>{t("备注（选填）")}</span>
      <textarea
        rows={3}
        maxLength={1000}
        value={props.value}
        onInput={(e) => props.onInput((e.target as HTMLTextAreaElement).value)}
      />
    </label>
  );
}

/**
 * 场馆 + 地址, with one-tap 最近的场馆 that fill both and the venue's 排队系统 setting (with
 * `onForget`, the Owner's, each has a ✕ that forgets it).
 */
function VenueFields(props: {
  base: string;
  venues: Venue[];
  onForget?: (name: string) => void;
  venue: string;
  address: string;
  onVenue: (v: string) => void;
  onAddress: (v: string) => void;
  /** A recent venue was picked: set 排队系统 and 无需收款 the way its last event had them. */
  onKnown?: (v: Venue) => void;
}) {
  const venues = props.venues;
  const forget = props.onForget;
  const pick = (v: Venue) => {
    props.onVenue(v.name);
    props.onAddress(v.address);
    props.onKnown?.(v);
  };
  return (
    <>
      {venues.length > 0 && (
        <div class="field">
          <span>{t("最近的场馆")}</span>
          <div class="chips">
            {venues.map((v) => (
              <span class="chip-wrap" key={v.name}>
                <button type="button" class={v.name === props.venue ? "chip on" : "chip"} onClick={() => pick(v)}>
                  {v.name}
                </button>
                {forget && (
                  <button
                    type="button"
                    class="chip-remove"
                    aria-label={t("从最近的场馆中删除「{name}」", { name: v.name })}
                    onClick={() => forget(v.name)}
                  >
                    ✕
                  </button>
                )}
              </span>
            ))}
          </div>
        </div>
      )}
      <Field
        label={t("场馆")}
        value={props.venue}
        onInput={(v) => {
          props.onVenue(v);
          const known = props.venues.find((x) => x.name === v.trim());
          if (known) {
            props.onAddress(known.address);
            props.onKnown?.(known);
          }
        }}
      />
      <AddressInput
        base={props.base}
        value={props.address}
        onInput={props.onAddress}
        onPlace={(name) => !props.venue.trim() && props.onVenue(name)}
      />
    </>
  );
}

function EventAdmin(props: {
  base: string;
  id: number;
  members: MemberSummary[];
  organizers: OrganizersBlock | null;
  viewer: AdminViewer;
  onBack: () => void;
  /** Beside the list (wide screens): the list follows what changes here. */
  onChange?: () => void;
}) {
  const [ev, reloadEvent] = useApi<EventDetail>(`${props.base}/events/${props.id}`);
  const reload = () => {
    reloadEvent();
    props.onChange?.();
  };
  return (
    <>
      <SubBar back={props.onBack} label={t("所有活动")} title={t("活动详情")} />
      <Load result={ev}>
        {(e) => (
          <EventAdminBody
            base={props.base}
            e={e}
            members={props.members}
            organizers={props.organizers}
            viewer={props.viewer}
            onChange={reload}
            onBack={props.onBack}
          />
        )}
      </Load>
    </>
  );
}

function EventAdminBody(props: {
  base: string;
  e: EventDetail;
  members: MemberSummary[];
  organizers: OrganizersBlock | null;
  viewer: AdminViewer;
  onChange: () => void;
  onBack: () => void;
}) {
  const e = props.e;
  const isOwner = has(props.viewer, "owner");
  const owner = props.members.find((m) => m.isOwner);
  // Rows added from the admin page. With organizers, events change hands and either may have added
  // them, so the badge doesn't say who.
  const addedBy = props.organizers ? t("代为添加") : t("群主添加");
  const eb = `${props.base}/events/${e.id}`;
  const editable = e.status === "open" || e.status === "closed" || e.status === "finalized";
  const publicLink = `${SITE}/e/${e.code}`;
  const { busy, error, run } = useAction();
  // 名单: rows show 到场 only; 编辑 brings out 改名 and 删除 (Ke Li 2026-11-12, option B).
  const [editing, setEditing] = useState(false);
  // Each of the smaller jobs is a row that opens a panel (Ke Li 2026-11-13), so the page is the
  // event, what to do now (结算 once sign-up closed), the roster and 更多.
  const [more, setMore] = useState<"transfer" | "audit" | "mine" | "courts" | "add" | "reopen" | null>(null);
  const me = props.members.find((m) => m.id === props.viewer.id);
  const myRows = me ? e.roster.filter((r) => r.memberId === me.id || r.paidBy === me.id) : [];
  const meOn = !!me && myRows.some((r) => r.memberId === me.id && r.friendIndex === 0);
  const myExtra = myRows.length - (meOn ? 1 : 0);
  const mySummary = meOn
    ? myExtra > 0
      ? t("✓ 已报名，带 {n} 人", { n: myExtra })
      : t("✓ 已报名")
    : myExtra > 0
      ? t("没报名，带 {n} 人", { n: myExtra })
      : t("没报名");
  const canBook = e.status === "open" || e.status === "closed";
  const done = () => {
    setMore(null);
    props.onChange();
  };
  async function closeNow() {
    if (!(await ask(t("立即截止后，成员不能再报名或修改。之后如有需要可以重新开放。确定吗？")))) return;
    if (await run(() => api(`${eb}/close-now`, {}))) props.onChange();
  }

  async function cancelEvent() {
    if (!(await ask(t("取消后这次活动不产生费用，也不计入统计。确定取消吗？")))) return;
    if (await run(() => api(`${eb}/cancel`, {}))) props.onBack();
  }
  async function restoreEvent() {
    if (!(await ask(t("恢复这次活动？名单上的人仍然报了名，会收到通知。")))) return;
    if (await run(() => api(`${eb}/restore`, {}))) props.onChange();
  }
  async function remove(r: RosterEntry) {
    if (!(await ask(t("从名单中删除「{name}」？", { name: r.name })))) return;
    if (await run(() => api(`${eb}/roster/${r.id}/remove`, {}))) props.onChange();
  }
  async function toggleAttendance(r: RosterEntry) {
    if (await run(() => api(`${eb}/attendance`, { registrationId: r.id, attended: !r.attended }))) props.onChange();
  }
  async function rename(r: RosterEntry) {
    const name = prompt(t("朋友的名字（留空则显示为默认名字）"), r.name);
    if (name === null) return;
    if (await run(() => api(`${eb}/roster/${r.id}/rename`, { name }))) props.onChange();
  }

  // One column, on a wide screen too (there the event sits in the right half, beside the list of
  // events), in the workflow order: add walk-ins, check the roster, then fill in the costs.
  const sport = sportUi();
  const head = (
    <>
      {sport ? (
        <>
          {/* 运动风: the event as a block of the group's colour, the everyday jobs in one row under it. */}
          <section class="sp-adm-hero">
            <span class="sp-adm-status">
              {t(statusZh(e))}
              {e.status === "open" && !e.noDeadline && ` · ${t("截止 {time}", { time: fmtInstant(e.deadlineAt) })}`}
            </span>
            <p class="sp-adm-when">
              <b>{monthDay(e.date)}</b>
              <span>
                {weekdayOf(e.date)} {e.startTime}–{e.endTime}
              </span>
            </p>
            <p class="sp-adm-where">
              {e.title ? `${e.title} · ` : ""}
              {e.location}
            </p>
            {e.address && (
              <a class="sp-adm-addr" href={mapLink(e.address)} target="_blank" rel="noreferrer">
                {e.address} ↗
              </a>
            )}
            {e.notes?.trim() && <p class="sp-adm-notes event-notes">{e.notes}</p>}
            <p class="sp-adm-count">{t("{n} 人已报名", { n: e.headcount })}</p>
            {editable && <EditEvent eb={eb} e={e} onDone={props.onChange} />}
          </section>
          <div class="sp-adm-acts">
            {editable && (
              <button type="button" onClick={() => setMore("add")}>
                <ActIcon d="M12 5v14M5 12h14" />
                {t("添加人员")}
              </button>
            )}
            {canBook && (
              <button type="button" onClick={() => setMore("courts")}>
                <ActIcon d="M4 5h16v14H4zM4 12h16M12 5v14" />
                {e.courts.length ? t("场地 {courts}", { courts: e.courts.join(t("、")) }) : t("预定场地")}
              </button>
            )}
            <CopyAct text={publicLink} />
            {e.status === "open" && (
              <button type="button" disabled={busy} onClick={closeNow}>
                <ActIcon d="M7 11V8a5 5 0 0110 0v3M5 11h14v9H5z" />
                {t("截止报名")}
              </button>
            )}
          </div>
        </>
      ) : (
        <Card class={editable ? "ev-admin-info can-edit" : "ev-admin-info"}>
          <EventInfo e={e} />
          {editable && <EditEvent eb={eb} e={e} onDone={props.onChange} />}
          <CopyButton text={publicLink} label={t("复制活动链接")} />
        </Card>
      )}
      {(me || (canBook && !sport)) && (
        <section class="card set-list bare quick-list">
          {me && (
            <SettingRow
              label={t("我的报名")}
              value={<span class={meOn ? "ok" : undefined}>{mySummary}</span>}
              onClick={() => setMore("mine")}
            />
          )}
          {canBook && !sport && (
            <SettingRow
              label={t("预定场地")}
              value={e.courts.length ? e.courts.map((n) => t("{n} 号", { n })).join(t("、")) : t("还没填")}
              onClick={() => setMore("courts")}
            />
          )}
        </section>
      )}
      {more === "mine" && (
        <Panel title={t("我的报名")} label={t("我的报名")} onClose={() => setMore(null)}>
          <MySignup
            eb={eb}
            e={e}
            members={props.members}
            me={me}
            title={
              props.viewer.role === "owner" ? t("群主") : props.viewer.role === "admin" ? t("管理员") : t("负责人")
            }
            onDone={props.onChange}
          />
        </Panel>
      )}
      {more === "courts" && (
        <Panel title={t("预定场地")} label={t("预定场地")} onClose={() => setMore(null)}>
          <BookedCourts eb={eb} e={e} onDone={done} />
        </Panel>
      )}
    </>
  );
  const people = (
    <>
      {more === "add" && (
        <Panel title={t("添加人员")} label={t("添加人员")} onClose={() => setMore(null)}>
          <AddPeople
            eb={eb}
            members={props.members}
            me={props.viewer.id}
            roster={e.roster}
            payee={e.payee}
            onDone={done}
          />
        </Panel>
      )}
      <Card>
        <h2 class="with-action">
          <span>{t("名单（{n}）", { n: e.roster.length })}</span>
          {editable && (
            <span class="head-actions">
              {!editing && (
                <button type="button" class="head-action" onClick={() => setMore("add")}>
                  {t("＋ 添加")}
                </button>
              )}
              {e.roster.length > 0 && (
                <button type="button" class="head-action" aria-pressed={editing} onClick={() => setEditing(!editing)}>
                  {editing ? t("完成") : t("编辑")}
                </button>
              )}
            </span>
          )}
        </h2>
        {error && <p class="error">{error}</p>}
        {e.roster.length === 0 && <Empty>{t("还没有人报名")}</Empty>}
        {e.roster.some((r) => r.arrive) && (
          <StayChart start={e.startTime} end={e.endTime} stays={e.roster} mine={null} />
        )}
        {e.roster.map((r) => (
          <div class="row" key={r.id}>
            <div class="who">
              {sport ? (
                <i
                  class={r.friendIndex > 0 || r.paidBy ? "sp-rface friend" : "sp-rface"}
                  style={{ "--h": faceHue(r.friendIndex > 0 ? r.memberName : r.name) }}
                  aria-hidden="true"
                >
                  {[...r.name][0]?.toUpperCase()}
                </i>
              ) : (
                (r.friendIndex > 0 || r.paidBy) && "　↳ "
              )}
              {r.name}
              {r.friendIndex === 0 && r.arrive && <span class="stay-tag">{stayText(r)}</span>}
              {r.addedByOwner && <span class="badge">{addedBy}</span>}
              {r.friendIndex > 0 && <small>　{t("{name} 带的朋友", { name: r.memberName })}</small>}
              {r.paidBy && <small>　{t("{name} 带的群友，{name} 付钱", { name: r.paidByName ?? "" })}</small>}
            </div>
            {editable && (editing || e.status !== "open") && (
              <div class="actions">
                {!editing && (
                  <button
                    type="button"
                    class={`toggle ${r.attended ? "" : "off"}`}
                    disabled={busy}
                    onClick={() => toggleAttendance(r)}
                  >
                    {r.attended ? t("到场") : t("未出席")}
                  </button>
                )}
                {editing && r.friendIndex > 0 && (
                  <button type="button" class="button secondary" disabled={busy} onClick={() => rename(r)}>
                    {t("改名")}
                  </button>
                )}
                {editing && (
                  <button type="button" class="button danger" disabled={busy} onClick={() => remove(r)}>
                    {t("删除")}
                  </button>
                )}
              </div>
            )}
          </div>
        ))}
      </Card>
      {e.photoUsage && <PhotoUsageCard u={e.photoUsage} />}
    </>
  );
  // 费用 / 收款看板: under the roster in one column; beside it on a wide screen, so the long roster
  // and the long list of bills don't pile up in the same column (UI review 2026-11-12).
  const money = e.noFee ? (
    (e.status === "open" || e.status === "closed") && <EndNoFee eb={eb} e={e} onDone={props.onChange} />
  ) : (
    <Billing base={props.base} e={e} onChange={props.onChange} />
  );
  const tail = (
    <>
      {/* The rare ones in one list at the bottom (Ke Li 2026-11-12). */}
      <section class="card set-list bare more-list">
        <h2>{t("更多")}</h2>
        {e.status === "open" && <SettingRow label={t("立即截止报名")} onClick={closeNow} />}
        {e.status === "closed" && <SettingRow label={t("重新开放报名")} onClick={() => setMore("reopen")} />}
        {e.restorable && <SettingRow label={t("恢复活动")} onClick={restoreEvent} />}
        {editable && props.organizers?.canManage && (
          <SettingRow
            label={e.noFee ? t("负责人") : t("负责人和收款人")}
            value={e.manager.name}
            onClick={() => setMore("transfer")}
          />
        )}
        <SettingRow label={t("操作记录")} onClick={() => setMore("audit")} />
        {(e.status === "open" || e.status === "closed") && (
          <div class="set-item">
            <button type="button" class="set-row danger" disabled={busy} onClick={cancelEvent}>
              {t("取消这次活动")}
            </button>
          </div>
        )}
      </section>
      {more === "transfer" && props.organizers && (
        <Panel title={t("负责人")} label={t("负责人")} onClose={() => setMore(null)}>
          <Transfer eb={eb} e={e} owner={owner} organizers={props.organizers} onDone={props.onChange} />
        </Panel>
      )}
      {more === "reopen" && (
        <Panel title={t("重新开放报名")} label={t("重新开放报名")} onClose={() => setMore(null)}>
          <Reopen eb={eb} e={e} onDone={done} />
        </Panel>
      )}
      {more === "audit" && (
        <Panel title={t("操作记录")} label={t("操作记录")} onClose={() => setMore(null)}>
          <Card>
            <AuditList eb={eb} e={e} />
          </Card>
        </Panel>
      )}
      {e.deletable && isOwner && <DeleteEvent eb={eb} e={e} onDone={props.onBack} />}
    </>
  );
  // Once sign-up has closed, 结算 (or ending a no-fee event) is the thing to do: above the roster,
  // not under a dozen names.
  const moneyFirst = e.status === "closed";
  return (
    <>
      {head}
      {moneyFirst && money}
      {people}
      {!moneyFirst && money}
      {tail}
    </>
  );
}

const count = (n: number) => n.toLocaleString("en-US");
const dollars = (n: number) => (n > 0 && n < 0.01 ? "< $0.01" : `$${n.toFixed(2)}`);

/**
 * 拍照登记用量 (Ke Li, 2026-11-03): photos read, tokens and an estimated price, for the Owner, admins
 * and the event's organizer to see. Only a number to know: nobody is charged for it.
 */
function PhotoUsageCard(props: { u: PhotoUsage }) {
  const u = props.u;
  const models = (cost: boolean) => [...new Set(u.rows.filter((r) => (r.cost !== null) === cost).map((r) => r.model))];
  // The website's own prices where it sets them (Rally's 全站设置), else the list's.
  const prices = u.prices ?? AI_PRICES;
  const priced = models(true).filter((m) => prices[m]);
  const unpriced = models(false);
  return (
    <Card title={t("拍照登记用量")}>
      <div class="usage-tiles">
        <div>
          <b>{count(u.photos)}</b>
          <span>{t("张照片")}</span>
        </div>
        <div>
          <b>{count(u.tokens)}</b>
          <span>token</span>
        </div>
        <div>
          <b>{u.cost === null ? "—" : `≈ ${dollars(u.cost)}`}</b>
          <span>{u.cost !== null && unpriced.length > 0 ? t("估价（不全）") : t("估价")}</span>
        </div>
      </div>
      {u.rows.map((r) => (
        <div class="usage-row" key={`${r.model} ${r.effort} ${r.fallback}`}>
          <span>
            {r.model} · {r.fallback ? t("备用") : r.effort}
          </span>
          <span>{t("{n} 张", { n: count(r.calls) })}</span>
          <span class="muted">{t("{input} 入 / {output} 出", { input: count(r.input), output: count(r.output) })}</span>
          <span>{r.cost === null ? "—" : dollars(r.cost)}</span>
        </div>
      ))}
      <p class="muted small">
        {u.failed > 0 && t("其中 {failed} 张识别失败（也计入用量）。", { failed: u.failed })}
        {priced.length > 0 &&
          t(u.prices ? tk("按网站设置的单价估算：{prices}。") : tk("按 Anthropic 公开价估算：{prices}。"), {
            prices: priced
              .map((m) => {
                const p = prices[m]!;
                return t("{name} 每百万 token 输入 {input}、输出 {output}", {
                  name: p.name,
                  input: `$${p.input}`,
                  output: `$${p.output}`,
                });
              })
              .join(t("；")),
          })}
        {unpriced.length > 0 && t("{models} 没有价格，只算了 token。", { models: unpriced.join(t("、")) })}
        {t("实际账单以 Azure 为准。")}
      </p>
    </Card>
  );
}

/** 操作记录: who changed what on this event, newest first. Loaded only once opened. */
function AuditList(props: { eb: string; e: EventDetail }) {
  const [log, reload] = useApi<{ entries: AuditEntry[] }>(`${props.eb}/audit`);
  // The page reloads the event after every change; the log follows it.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) first.current = false;
    else reload();
  }, [props.e]);
  return (
    <Load result={log}>
      {({ entries }) =>
        entries.length === 0 ? (
          <Empty>{t("还没有记录")}</Empty>
        ) : (
          <ul class="audit">
            {entries.map((a) => (
              <li key={a.id}>
                <small class="muted">
                  {fmtInstant(a.at)} · {a.actor}
                </small>
                <div>{a.detail}</div>
              </li>
            ))}
          </ul>
        )
      }
    </Load>
  );
}

/** 转交 (Owner): another organizer or the Owner runs it; before Finalize the money goes with it. */
function Transfer(props: {
  eb: string;
  e: EventDetail;
  owner: MemberSummary | undefined;
  organizers: OrganizersBlock;
  onDone: () => void;
}) {
  const e = props.e;
  const choices = [
    ...(props.owner
      ? [{ id: props.owner.id, label: t("群主（{name}）", { name: props.owner.username }), ready: true }]
      : []),
    ...props.organizers.list.map((o) => ({ id: o.id, label: o.username, ready: o.paymentReady })),
  ].filter((c) => c.id !== e.manager.id);
  const [to, setTo] = useState("");
  const { busy, error, run } = useAction();
  const finalized = e.status === "finalized";
  async function submit() {
    const target = choices.find((c) => c.id === to);
    if (!target) return;
    const money = finalized
      ? t("账单已经发出，收款人仍是 {name}，只换负责人。", { name: e.payee.name })
      : t("收款人也一起换成 {label}，结算后成员把钱付给他（{payee}本人和挂在名下的朋友也要付）。", {
          label: target.label,
          payee: e.payee.name,
        }) +
        (target.ready ? "" : `\n\n${t("{label} 还没填好收款设置，填好之前这场不能结算。", { label: target.label })}`);
    if (!(await ask(t("把这场活动转给 {label}？\n\n{money}", { label: target.label, money })))) return;
    if (await run(() => api(`${props.eb}/transfer`, { to }))) {
      setTo("");
      props.onDone();
    }
  }
  return (
    <Card>
      <p>
        {e.noFee
          ? t("负责人：{name}", { name: e.manager.name })
          : t("负责人：{manager} · 收款人：{payee}", { manager: e.manager.name, payee: e.payee.name })}
      </p>
      {choices.length > 0 && (
        <>
          <label class="field">
            <span>{t("转给")}</span>
            <select value={to} onChange={(ev) => setTo((ev.target as HTMLSelectElement).value)}>
              <option value="">{t("选择一位组织者或群主")}</option>
              {choices.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
          <p class="muted small">
            {finalized
              ? t("已经结算：只换负责人，钱仍然付给原来的收款人，直到收齐。")
              : t("还没结算：负责人和收款人一起换。")}
          </p>
          {error && <p class="error">{error}</p>}
          <button type="button" class="button secondary block" disabled={busy || !to} onClick={submit}>
            {t("转交")}
          </button>
        </>
      )}
    </Card>
  );
}

/** 从数据库永久删除: for test events and other history. Asks for the admin password, then confirms once more. */
function DeleteEvent(props: { eb: string; e: EventDetail; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const { busy, error, run } = useAction();
  const label = `${fmtDate(props.e.date)}${props.e.title ? `「${props.e.title}」` : ""}`;

  async function submit(ev: Event) {
    ev.preventDefault();
    if (!(await ask(t("最后确认：永久删除 {label} 这次活动？删除后无法恢复。", { label })))) return;
    if (await run(() => api(`${props.eb}/delete`, { password }))) props.onDone();
  }

  return (
    <Card title={t("危险操作")}>
      {!open ? (
        <>
          <p class="muted small">
            {t(
              "比如测试用的活动。只有已收齐归档或已取消的活动可以删除。删除后不再计入排行榜、成员花费和 Google Sheets 同步。",
            )}
          </p>
          <button type="button" class="button danger block" onClick={() => setOpen(true)}>
            {t("从数据库永久删除")}
          </button>
        </>
      ) : (
        <form onSubmit={submit}>
          <p class="error">{t("这次活动的报名名单、账单、付款记录和匹配到的 Venmo 收款都会被一并删除，无法恢复。")}</p>
          <Field
            label={t("群主密码")}
            type="password"
            value={password}
            onInput={setPassword}
            autocomplete="current-password"
          />
          {error && <p class="error">{error}</p>}
          <button type="submit" class="button danger block" disabled={busy || !password}>
            {t("永久删除")}
          </button>
          <button class="button secondary block" type="button" onClick={() => setOpen(false)}>
            {t("取消")}
          </button>
        </form>
      )}
    </Card>
  );
}

/**
 * 我的报名: whoever is on the admin page (the Owner, or the organizer running it) plays too, and signs
 * up here rather than through a member link. Editable until Finalize (after the deadline as well,
 * since they can change the roster anyway).
 */
function MySignup(props: {
  eb: string;
  e: EventDetail;
  members: MemberSummary[];
  me: MemberSummary | undefined;
  /** 群主 / 管理员 / 负责人: why they may still change their sign-up after it closed. */
  title: string;
  onDone: () => void;
}) {
  const { e, me } = props;
  const mine = me ? e.roster.filter((r) => r.memberId === me.id && !r.paidBy) : [];
  const signedUp = mine.some((r) => r.friendIndex === 0);
  // 带群友: the group members they bring, then friends by name.
  const myGuests = me ? e.roster.filter((r) => r.paidBy === me.id) : [];
  const myFriends = [...myGuests, ...mine.filter((r) => r.friendIndex > 0)];
  const broughtBy = me ? e.roster.find((r) => r.memberId === me.id && r.paidBy)?.paidByName : undefined;
  // Unnamed friends show as "<name>的朋友<n>"; edit them as blank again.
  const current = () =>
    toSlots(
      mine
        .filter((r) => r.friendIndex > 0)
        .map((r) =>
          // The server names them in Chinese whatever the page's language (worker/events.ts friendName).
          r.name === `${r.memberName}${tk("的朋友")}${r.friendIndex}` ? "" : r.name,
        ),
      myGuests.map((r) => ({ id: r.memberId, name: r.name })),
    );
  const [editing, setEditing] = useState(false);
  const [friends, setFriends] = useState<FriendSlot[]>(current);
  const { busy, error, run } = useAction();
  const canEdit = e.status === "open" || e.status === "closed";
  if (!me) return null;

  async function save() {
    if (await run(() => api(`${props.eb}/self-signup`, fromSlots(friends)))) {
      setEditing(false);
      props.onDone();
    }
  }
  async function cancel() {
    if (
      !(await ask(
        myFriends.length ? t("取消你自己和带的 {n} 个朋友的报名？", { n: myFriends.length }) : t("取消你自己的报名？"),
      ))
    )
      return;
    if (await run(() => api(`${props.eb}/self-cancel`, {}))) props.onDone();
  }

  const status = broughtBy
    ? t("✓ {broughtBy} 带你报名，费用由 {broughtBy} 付", { broughtBy })
    : signedUp
      ? myFriends.length
        ? t("✓ 你已报名，带 {n} 个朋友（{names}）", {
            n: myFriends.length,
            names: myFriends.map((r) => r.name).join(t("、")),
          })
        : t("✓ 你已报名")
      : myFriends.length
        ? t("你没有报名，但名单上有你带的 {n} 个朋友", { n: myFriends.length })
        : t("你还没有报名");

  return (
    <Card>
      {!editing && <p class={signedUp || broughtBy ? "ok" : "muted"}>{status}</p>}
      {canEdit && editing && (
        <>
          <FriendsEditor
            friends={friends}
            max={null}
            onChange={setFriends}
            choices={async () => guestChoices(props.members, e.roster, me.id)}
          />
          {error && <p class="error">{error}</p>}
          <button type="button" class="button block" disabled={busy} onClick={save}>
            {signedUp ? t("保存修改") : t("确认报名")}
          </button>
          <button type="button" class="button secondary block" disabled={busy} onClick={() => setEditing(false)}>
            {t("取消")}
          </button>
        </>
      )}
      {canEdit && !editing && !broughtBy && (
        <>
          {error && <p class="error">{error}</p>}
          {signedUp ? (
            <div class="inline">
              <button
                type="button"
                class="button secondary"
                onClick={() => {
                  setFriends(current());
                  setEditing(true);
                }}
              >
                {t("修改")}
              </button>
              <button type="button" class="button danger" disabled={busy} onClick={cancel}>
                {t("取消报名")}
              </button>
            </div>
          ) : (
            <button
              type="button"
              class="button block"
              onClick={() => {
                setFriends(current());
                setEditing(true);
              }}
            >
              {t("报名")}
            </button>
          )}
        </>
      )}
    </Card>
  );
}

/**
 * 预定场地: the hall's court numbers, any time before Finalize. Pick several from the dropdown, or
 * type one and press 添加 (or Enter).
 */
function BookedCourts(props: { eb: string; e: EventDetail; onDone: () => void }) {
  const saved = props.e.courts;
  const [courts, setCourts] = useState<number[]>(saved);
  const [typed, setTyped] = useState("");
  const [note, setNote] = useState("");
  const { busy, error, run } = useAction();
  // Back in step after a save (or someone else's) reloads the event.
  useEffect(() => setCourts(saved), [saved.join()]);
  const put = (list: number[]) => setCourts([...new Set(list)].sort((a, b) => a - b));
  const toggle = (n: number) => {
    setNote("");
    put(courts.includes(n) ? courts.filter((x) => x !== n) : [...courts, n]);
  };
  function addTyped() {
    const n = Number(typed.trim());
    if (!typed.trim()) return;
    if (!Number.isInteger(n) || n < 1 || n > BOOKED_COURT_MAX) {
      setNote(t("场地编号请填 1–{BOOKED_COURT_MAX}", { BOOKED_COURT_MAX }));
      return;
    }
    setNote("");
    setTyped("");
    if (!courts.includes(n)) put([...courts, n]);
  }
  const changed = courts.join() !== saved.join();
  const tooMany = courts.length > BOOKED_COURTS_MAX;
  return (
    <Card>
      {/* One element either way: swapping it would move the box below and close its list. */}
      <div class="chips booked-courts">
        {courts.length ? (
          courts.map((n) => (
            <span class="chip-wrap" key={n}>
              <span class="chip on">{t("{n} 号", { n })}</span>
              <button type="button" class="chip-remove" aria-label={t("去掉 {n} 号", { n })} onClick={() => toggle(n)}>
                ✕
              </button>
            </span>
          ))
        ) : (
          <span class="muted">{t("还没有填场地")}</span>
        )}
      </div>
      <div class="booked-add">
        <CourtCombo
          id="booked-court-no"
          label={t("添加场地")}
          placeholder={t("选择或输入 1–{BOOKED_COURT_MAX}", { BOOKED_COURT_MAX })}
          toggleLabel={t("选择场地")}
          value={typed}
          onInput={setTyped}
          list={BOOKED_COURT_MAX}
          max={BOOKED_COURT_MAX}
          isOn={(n) => courts.includes(n)}
          onPick={(n) => {
            setTyped("");
            toggle(n);
          }}
          multi
          onEnter={addTyped}
        />
        {typed.trim() && (
          <button type="button" class="button secondary block" onClick={addTyped}>
            {t("添加 {n} 号", { n: typed.trim() })}
          </button>
        )}
      </div>
      {note && <p class="error">{note}</p>}
      {tooMany && <p class="error">{t("最多 {n} 块场地", { n: BOOKED_COURTS_MAX })}</p>}
      {error && <p class="error">{error}</p>}
      <button
        type="button"
        class="button block"
        disabled={busy || !changed || tooMany}
        onClick={async () => {
          if (await run(() => api(`${props.eb}/courts`, { courts }))) props.onDone();
        }}
      >
        {t("保存场地")}
      </button>
    </Card>
  );
}

function Reopen(props: { eb: string; e: EventDetail; onDone: () => void }) {
  const [date, setDate] = useState(props.e.date);
  const [time, setTime] = useState(props.e.startTime);
  const { busy, error, run } = useAction();
  return (
    <Card>
      <div class="inline">
        <Field label={t("截止日期")} type="date" value={date} onInput={setDate} />
        <Field label={t("截止时间")} type="time" value={time} onInput={setTime} />
      </div>
      {error && <p class="error">{error}</p>}
      <button
        type="button"
        class="button secondary block"
        disabled={busy}
        onClick={async () => {
          if (await run(() => api(`${props.eb}/reopen`, { date, time }))) props.onDone();
        }}
      >
        {t("重新开放")}
      </button>
    </Card>
  );
}

/**
 * 选群友 on the admin page, from the member list it already has: every active member but the one
 * bringing them, and whether (and why not) they can be brought.
 */
function guestChoices(members: MemberSummary[], roster: RosterEntry[], bringer: string): GuestChoice[] {
  return members
    .filter((m) => m.status === "active" && !m.deletedAt && m.id !== bringer)
    .sort((a, b) => a.username.localeCompare(b.username, "en", { sensitivity: "base" }))
    .map((m) => {
      const own = roster.find((r) => r.memberId === m.id && r.friendIndex === 0);
      const on = roster.some((r) => r.memberId === m.id);
      return {
        id: m.id,
        name: m.username,
        state: !on ? "free" : own?.paidBy === bringer ? "mine" : own?.paidBy ? "brought" : "on",
        by: own?.paidBy && own.paidBy !== bringer ? own.paidByName : null,
      };
    });
}

function AddPeople(props: {
  eb: string;
  members: MemberSummary[];
  /** Who is adding: shown as （我） in the list. */
  me: string | null;
  roster: RosterEntry[];
  payee: EventDetail["payee"];
  onDone: () => void;
}) {
  const [memberId, setMemberId] = useState("");
  const [includeSelf, setIncludeSelf] = useState(true);
  const [friends, setFriends] = useState<FriendSlot[]>([]);
  const { busy, error, run } = useAction();
  const onRoster = new Set(props.roster.filter((r) => r.friendIndex === 0).map((r) => r.memberId));
  const selfAvailable = memberId !== "" && !onRoster.has(memberId);
  // Brought by someone (带群友): they can't bring anyone themselves.
  const brought = props.roster.some((r) => r.memberId === memberId && r.paidBy);

  async function add() {
    const ok = await run(() =>
      api(`${props.eb}/roster/add`, { memberId, includeSelf: includeSelf && selfAvailable, ...fromSlots(friends) }),
    );
    if (ok) {
      setMemberId("");
      setFriends([]);
      setIncludeSelf(true);
      props.onDone();
    }
  }

  return (
    <Card>
      <label class="field">
        <span>{t("成员")}</span>
        <select
          value={memberId}
          onChange={(e) => {
            setMemberId((e.target as HTMLSelectElement).value);
            // Group members picked for someone else don't carry over to the next one.
            setFriends((f) => f.filter((s) => !s.guest));
          }}
        >
          <option value="">{t("请选择")}</option>
          {props.members.map((m) => (
            <option key={m.id} value={m.id}>
              {m.username}
              {m.id === props.me ? t("（我）") : ""}
            </option>
          ))}
        </select>
      </label>
      {selfAvailable && (
        <label class="check">
          <input
            type="checkbox"
            checked={includeSelf}
            onChange={(e) => setIncludeSelf((e.target as HTMLInputElement).checked)}
          />
          {t("这个成员本人也来")}
        </label>
      )}
      <FriendsEditor
        friends={friends}
        max={null}
        onChange={setFriends}
        label={t("挂在他名下的朋友")}
        choices={memberId && !brought ? async () => guestChoices(props.members, props.roster, memberId) : undefined}
      />
      {error && <p class="error">{error}</p>}
      <button
        type="button"
        class="button block"
        disabled={busy || !memberId || (!(includeSelf && selfAvailable) && friends.length === 0)}
        onClick={add}
      >
        {t("添加")}
      </button>
    </Card>
  );
}

/**
 * 无需收款: no 结算 card. It ends an hour after its end time by itself, or now with the button,
 * and goes to history with nothing to collect.
 */
function EndNoFee(props: { eb: string; e: EventDetail; onDone: () => void }) {
  const { busy, error, run } = useAction();
  async function end() {
    if (!(await ask(t("结束后活动存进历史活动，名单不能再改。确定结束吗？")))) return;
    if (await run(() => api(`${props.eb}/end`, {}))) props.onDone();
  }
  return (
    <Card title={t("无需收款")}>
      <p>
        {t("大家在球场各付各的，这次活动不用结算。活动结束 1 小时后（{time}）会自动结束，存进历史活动。", {
          time: fmtInstant(props.e.autoEndAt),
        })}
      </p>
      {error && <p class="error">{error}</p>}
      {props.e.status === "closed" && (
        <button type="button" class="button block" disabled={busy} onClick={end}>
          {t("现在结束活动")}
        </button>
      )}
    </Card>
  );
}

/** 修改: a button in the corner of the event's card; the form opens in a panel. For emergencies. */
function EditEvent(props: { eb: string; e: EventDetail; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(props.e.date);
  const [startTime, setStart] = useState(props.e.startTime);
  const [endTime, setEnd] = useState(props.e.endTime);
  const [location, setLocation] = useState(props.e.location);
  const [address, setAddress] = useState(props.e.address);
  const [notes, setNotes] = useState(props.e.notes ?? "");
  const [title, setTitle] = useState(props.e.title);
  const [queueOn, setQueueOn] = useState(props.e.queueRoundMin !== null);
  const [roundMin, setRoundMin] = useState(String(props.e.queueRoundMin ?? QUEUE_DEFAULT_ROUND_MIN));
  const [noFee, setNoFee] = useState(props.e.noFee);
  // 无需收款 and 报名截止时间 can change only before Finalize (after it there are bills).
  const feeOpen = props.e.status === "open" || props.e.status === "closed";
  const [deadlineOn, setDeadlineOn] = useState(!props.e.noDeadline);
  const [days, setDays] = useState(Math.floor(props.e.deadlineOffsetMin / 1440));
  const [hours, setHours] = useState(Math.floor((props.e.deadlineOffsetMin % 1440) / 60));
  const { busy, error, run } = useAction();

  const button = (
    <button
      type="button"
      class="button secondary edit-event"
      onClick={() => {
        // As the event is now (a 重新开放报名 since this was first shown changes it), so saving
        // something else never undoes it.
        setDeadlineOn(!props.e.noDeadline);
        setDays(Math.floor(props.e.deadlineOffsetMin / 1440));
        setHours(Math.floor((props.e.deadlineOffsetMin % 1440) / 60));
        setOpen(true);
      }}
    >
      {t("修改")}
    </button>
  );
  if (!open) return button;
  async function save() {
    const msg = t(
      "修改会立即显示在活动页和成员页，但不会自动通知任何人，请自己在群里说明。活动代号和已发出的链接不变。确定修改吗？",
    );
    if (!(await ask(msg))) return;
    if (
      await run(() =>
        api(`${props.eb}/edit`, {
          title,
          date,
          startTime,
          endTime,
          location,
          address,
          notes,
          queueRoundMin: queueOn ? Number(roundMin) : null,
          ...(feeOpen ? { noFee, noDeadline: !deadlineOn, deadlineDays: days, deadlineHours: hours } : {}),
        }),
      )
    ) {
      setOpen(false);
      props.onDone();
    }
  }
  return (
    <>
      {button}
      <Panel title={t("修改活动")} label={t("修改活动")} onClose={() => setOpen(false)}>
        <Card>
          <p class="warn">{t("只在场地变更、时间临时调整等紧急情况使用。修改后请在微信群里通知大家。")}</p>
          <Field label={t("活动标题")} value={title} onInput={setTitle} />
          <WhenRows date={date} start={startTime} end={endTime} onDate={setDate} onStart={setStart} onEnd={setEnd} />
          <VenueFields
            base={props.eb.replace(/\/events\/\d+$/, "")}
            venues={[]}
            venue={location}
            address={address}
            onVenue={setLocation}
            onAddress={setAddress}
          />
          <NotesField value={notes} onInput={setNotes} />
          <OptionRows>
            {feeOpen && <FeeField noFee={noFee} onNoFee={setNoFee} />}
            <QueueField on={queueOn} minutes={roundMin} onOn={setQueueOn} onMinutes={setRoundMin} />
            {feeOpen && (
              <DeadlineField
                on={deadlineOn}
                days={days}
                hours={hours}
                onOn={setDeadlineOn}
                onDays={setDays}
                onHours={setHours}
              />
            )}
          </OptionRows>
          {error && <p class="error">{error}</p>}
          <button type="button" class="button block" disabled={busy} onClick={save}>
            {t("保存修改")}
          </button>
          <button type="button" class="button secondary block" disabled={busy} onClick={() => setOpen(false)}>
            {t("取消")}
          </button>
        </Card>
      </Panel>
    </>
  );
}

/** 运动风: the little drawing on one of the event's everyday jobs. */
function ActIcon(props: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <path
        d={props.d}
        fill="none"
        stroke="currentColor"
        stroke-width="1.9"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
    </svg>
  );
}

/** 运动风: 复制链接 as one of the jobs; says 已复制 for a moment. */
function CopyAct(props: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        if (await copyText(props.text)) {
          setDone(true);
          setTimeout(() => setDone(false), 2000);
        }
      }}
    >
      <ActIcon d="M9 9h10v11H9zM5 15V4h10" />
      {done ? t("已复制") : t("复制链接")}
    </button>
  );
}
