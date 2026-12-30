import { CreateEvent, EditEvent, startFrom } from "./admin/events/form";
import {
  ActIcon,
  AddPeople,
  AuditList,
  BookedCourts,
  CopyAct,
  DeleteEvent,
  DevicesCard,
  EndNoFee,
  MySignup,
  PhotoUsageCard,
  Reopen,
  Transfer,
} from "./admin/events/cards";
import { shareSite } from "../site";
import { useState } from "preact/hooks";
import { StayChart, stayText } from "../Stay";
import type {
  AdminEventSummary,
  AdminViewer,
  EventDetail,
  MemberSummary,
  OrganizersBlock,
  RosterEntry,
} from "../../shared/types";
import { statusZh } from "../../shared/types";
import { api } from "../api";
import { Card, CopyButton, Empty, Load, SettingRow, useAction } from "../components";
import { EventInfo, mapLink, monthDay } from "../events";
import { faceHue, sportUi } from "../sport";
import { useApi, useWide } from "../hooks";
import { has } from "../organizers";
import { Billing } from "./AdminSettle";
import { t, fmtDeadline, weekdayOf } from "../i18n";
import { goDown, goReplace, goSide, goUp, useOnReturn } from "../adminNav";
import { MasterDetail } from "../MasterDetail";
import { SubBar } from "../SubBar";
import { Panel } from "../Panel";
import { ask } from "../ask";
import { go } from "../base";

/**
 * 分享链接 of an open event (Ke Li 2026-12-26): people in the group can pass the event on outside by
 * a link of its own. Whoever runs the event can end that link at once, and allow sharing again
 * later, with a new link. Nothing shows where there are no such links or the Owner turned them off.
 */
function ShareLink(props: { eb: string }) {
  const [share, reload] = useApi<{ available: boolean; off: boolean; ended: boolean }>(`${props.eb}/share`);
  const { busy, error, run } = useAction();
  if (share.state !== "ok" || !share.data.available || share.data.off) return null;
  const ended = share.data.ended;
  async function set(next: boolean) {
    if (next && !(await ask(t("让这场活动已经发出去的分享链接立刻失效？群里的人照常能看到和报名。")))) return;
    if (await run(() => api(`${props.eb}/share`, { ended: next }))) reload();
  }
  return (
    <section class="card set-list bare quick-list">
      <SettingRow
        label={ended ? t("重新允许分享到群外") : t("让分享链接失效")}
        value={ended ? t("分享链接已失效") : t("成员可以分享到群外")}
        onClick={() => !busy && set(!ended)}
      />
      {error && <p class="error">{error}</p>}
    </section>
  );
}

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
            {sportUi() ? (
              <SportList
                l={l}
                on={mode}
                onOpen={openEvent}
                more={l.morePast ? () => setPastShown((n) => n + PAST_PAGE) : undefined}
              />
            ) : (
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
          </>
        )}
      </Load>
    </MasterDetail>
  );
}

/**
 * The new look's list (12/25, batch 3): the member list's row (date tile, name, one line, status tag),
 * in 进行中, 待收款 and 已结束.
 */
function SportList(props: {
  l: { current: AdminEventSummary[]; past: AdminEventSummary[] };
  on: number | "list" | "create";
  onOpen: (id: number) => void;
  more?: () => void;
}) {
  const l = props.l;
  const live = l.current.filter((e) => e.status !== "finalized");
  const due = l.current.filter((e) => e.status === "finalized");
  const rows = (title: string, events: AdminEventSummary[], quiet = false) =>
    events.length > 0 && (
      <>
        <h2 class="sp-sec">{title}</h2>
        <div class="sp-rows">
          {events.map((e) => (
            <SportRow key={e.id} e={e} quiet={quiet} on={props.on === e.id} onOpen={() => props.onOpen(e.id)} />
          ))}
        </div>
      </>
    );
  return (
    <>
      {l.current.length === 0 && <Empty>{t("没有进行中的活动")}</Empty>}
      {rows(t("进行中"), live)}
      {rows(t("待收款"), due)}
      {rows(t("已结束"), l.past, true)}
      {props.more && (
        <button type="button" class="button secondary block" onClick={props.more}>
          {t("显示更早的活动")}
        </button>
      )}
    </>
  );
}

function SportRow(props: { e: AdminEventSummary; quiet: boolean; on: boolean; onOpen: () => void }) {
  const e = props.e;
  const tag = e.status === "open" ? "ok" : e.status === "finalized" ? "due" : "none";
  return (
    <button
      type="button"
      class={`sp-row${props.quiet ? " quiet" : ""}${props.on ? " on" : ""}`}
      aria-current={props.on ? "page" : undefined}
      onClick={props.onOpen}
    >
      <span class="sp-date">
        <b>{monthDay(e.date)}</b>
        <small>{weekdayOf(e.date)}</small>
      </span>
      <span class="sp-row-what">
        <b>{e.title || e.location}</b>
        <small>
          {e.startTime}
          {e.title && ` · ${e.location}`} · {t("{n} 人", { n: e.headcount })}
        </small>
      </span>
      <span class={`sp-tag ${tag}`}>{t(statusZh(e))}</span>
    </button>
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
  const eb = `${props.base}/events/${e.id}`;
  const editable = e.status === "open" || e.status === "closed" || e.status === "finalized";
  const publicLink = `${shareSite()}/e/${e.code}`;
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
              {e.status === "open" && !e.noDeadline && ` · ${t("截止 {time}", { time: fmtDeadline(e.deadlineAt) })}`}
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
      {e.kind && (
        <section class="card set-list bare quick-list">
          <SettingRow label={t("抽签和比分")} value={t("在活动页")} onClick={() => go(`/e/${e.code}`)} />
          <SettingRow
            label={t("再开一个项目")}
            value={t("时间、场馆照抄")}
            onClick={() => {
              startFrom(e);
              goDown({ tab: "events", event: "new" });
            }}
          />
        </section>
      )}
      {e.status === "open" && <ShareLink eb={eb} />}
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
      {e.devices && <DevicesCard d={e.devices} />}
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
