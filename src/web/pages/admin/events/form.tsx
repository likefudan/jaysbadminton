import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import { QUEUE_DEFAULT_ROUND_MIN, QUEUE_ROUND_MAX, QUEUE_ROUND_MIN } from "../../../../shared/courtQueue";
import { AddressInput, VenueInput } from "../../../AddressInput";
import type { EventDefaults, EventDetail, Venue } from "../../../../shared/types";
import { api } from "../../../api";
import { Card, Field, Load, useAction } from "../../../components";
import { useApi } from "../../../hooks";
import { t } from "../../../i18n";
import { SubBar } from "../../../SubBar";
import { Panel } from "../../../Panel";
import { ask } from "../../../ask";
import { dollars } from "../../../../shared/settle";
import {
  KIND_RULE,
  KIND_ZH,
  KINDS,
  type Kind,
  SCORING_ZH,
  SCORINGS,
  type Scoring,
} from "../../../../shared/tournament";

/** 再开一个项目: the 比赛 the next 新建活动 starts from; taken once, by the form it opens. */
let another: EventDetail | null = null;
export const startFrom = (e: EventDetail) => {
  another = e;
};

export function CreateEvent(props: { base: string; owner: boolean; onDone: (id?: number) => void }) {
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

export function CreateForm(props: { base: string; owner: boolean; d: EventDefaults; onDone: (id?: number) => void }) {
  const d = props.d;
  const [from] = useState(() => {
    const e = another;
    another = null;
    return e;
  });
  // 比赛 (Ke Li 2026-12-30): what it plays and how it is scored; an ordinary event has neither.
  const [contest, setContest] = useState(!!from);
  const [kind, setKind] = useState<Kind | null>(null);
  const [scoring, setScoring] = useState<Scoring>(from?.scoring ?? "1x21");
  const [date, setDate] = useState(from?.date ?? "");
  const [startTime, setStart] = useState(from?.startTime ?? d.startTime);
  const [endTime, setEnd] = useState(from?.endTime ?? d.endTime);
  // 场馆 and 地址 start empty (Ke Li 2026-12-25): a remembered venue is one tap on its chip, and
  // a new one needs nothing cleared first.
  const [location, setLocation] = useState(from?.location ?? "");
  const [address, setAddress] = useState(from?.address ?? "");
  const [notes, setNotes] = useState(from?.notes ?? "");
  const [days, setDays] = useState(from ? Math.floor(from.deadlineOffsetMin / 1440) : d.deadlineDays);
  const [hours, setHours] = useState(from ? Math.floor((from.deadlineOffsetMin % 1440) / 60) : d.deadlineHours);
  const [deadlineOn, setDeadlineOn] = useState(from ? !from.noDeadline : d.deadlineOn);
  const [joinSelf, setJoinSelf] = useState(true);
  const [title, setTitle] = useState("");
  // 排队系统 and 无需收款 go with the venue: picking a remembered venue brings its settings along.
  const [queueOn, setQueueOn] = useState(!!from?.queueRoundMin);
  const [roundMin, setRoundMin] = useState(String(from?.queueRoundMin ?? QUEUE_DEFAULT_ROUND_MIN));
  const [noFee, setNoFee] = useState(from?.noFee ?? false);
  // 比赛报名费: a price for each player, set beforehand; empty is free.
  const [entryFee, setEntryFee] = useState(feeText(from?.entryFeeCents));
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
      queueRoundMin: queueOn && !contest ? Number(roundMin) : null,
      noFee,
      deadlineDays: days,
      deadlineHours: hours,
      noDeadline: !deadlineOn && !contest,
      joinSelf,
      ...(contest ? { kind, scoring, entryFee } : {}),
    };
    const r = await run(() => api<EventDetail>(`${props.base}/events`, body));
    if (r) props.onDone(r.id);
  }

  // 最近的场馆 are on the form itself, one tap each (Ke Li switches between three); the Owner
  // forgets one on the 场馆 panel.
  const [venues, setVenues] = useState(d.locations);
  const [panel, setPanel] = useState<"venue" | "more" | null>(null);
  // A second tap on the chosen venue takes it off again, leaving both fields empty.
  const pickVenue = (v: Venue) => {
    if (v.name === location) {
      setLocation("");
      setAddress("");
      return;
    }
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
        <div class="seg" role="group" aria-label={t("活动类型")}>
          <button type="button" aria-pressed={!contest} onClick={() => setContest(false)}>
            {t("自由打球")}
          </button>
          <button type="button" aria-pressed={contest} onClick={() => setContest(true)}>
            {t("比赛")}
          </button>
        </div>
        {contest && (
          <OptionRows>
            <ChipRow
              label={t("项目")}
              options={KINDS}
              text={(k) => t(KIND_ZH[k])}
              value={kind}
              onPick={setKind}
              note={kind && t(KIND_RULE[kind])}
            />
            <ScoringRow value={scoring} onPick={setScoring} />
          </OptionRows>
        )}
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
          {contest ? (
            <EntryFeeField value={entryFee} onInput={setEntryFee} />
          ) : (
            <FeeField noFee={noFee} onNoFee={setNoFee} />
          )}
          {!contest && <QueueField on={queueOn} minutes={roundMin} onOn={setQueueOn} onMinutes={setRoundMin} />}
          <DeadlineField
            always={contest}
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
        <button type="submit" class="button block" disabled={busy || !date || (contest && !kind)}>
          {contest ? t("创建比赛") : t("创建活动")}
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

/** A choice of a few as chips under its label. */
function ChipRow<T extends string>(props: {
  label: string;
  options: readonly T[];
  text: (v: T) => string;
  value: T | null;
  onPick: (v: T) => void;
  note?: string | null;
}) {
  return (
    <div role="group" aria-label={props.label}>
      <div class="opt-row">
        <span>{props.label}</span>
      </div>
      <div class="opt-chips chips">
        {props.options.map((o) => (
          <button
            type="button"
            key={o}
            class={o === props.value ? "chip on" : "chip"}
            aria-pressed={o === props.value}
            onClick={() => props.onPick(o)}
          >
            {props.text(o)}
          </button>
        ))}
      </div>
      {props.note && <div class="opt-note">{props.note}</div>}
    </div>
  );
}

const ScoringRow = (props: { value: Scoring; onPick: (s: Scoring) => void }) => (
  <ChipRow
    label={t("计分")}
    options={SCORINGS}
    text={(s) => t(SCORING_ZH[s])}
    value={props.value}
    onPick={props.onPick}
  />
);

/** A row of the list that opens a panel: its label, what is set now (or a grey word), and ›. */
export function OptionLink(props: { label: string; value: string; empty: string; onOpen: () => void }) {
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
export function OptionRows(props: { children: ComponentChildren }) {
  return <div class="opt-group">{props.children}</div>;
}

/** 日期 and 时间 (start – end) as two rows of one box (Ke Li 2026-11-10, option A). */
export function WhenRows(props: {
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
export function WhenRowsInner(props: {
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

export function OptionSwitch(props: { label: string; on: boolean; onOn: (on: boolean) => void }) {
  return (
    <label class="opt-row opt-switch">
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
export function FeeField(props: { noFee: boolean; onNoFee: (noFee: boolean) => void }) {
  return <OptionSwitch label={t("需要收款 + 自动对账")} on={!props.noFee} onOn={(on) => props.onNoFee(!on)} />;
}

/** A price as the box holds it: 20, 12.50, or nothing when it is free. */
const feeText = (cents: number | null | undefined) => (cents ? dollars(cents).replace(/\.00$/, "") : "");

/** 比赛报名费: what each player pays, seen before they sign up (Ke Li 2026-12-30). */
export function EntryFeeField(props: { value: string; onInput: (v: string) => void }) {
  return (
    <label class="opt-row">
      <span>{t("每人报名费")}</span>
      <span class="opt-money">
        $
        <input
          type="text"
          inputMode="decimal"
          class="opt-value"
          value={props.value}
          placeholder={t("不收费")}
          onInput={(e) => props.onInput((e.target as HTMLInputElement).value)}
        />
      </span>
    </label>
  );
}

/** 报名截止时间: on with how long before the start, or off (sign-up open until the end). */
export function DeadlineField(props: {
  /** 比赛: sign-up always closes before it, so there is nothing to switch off. */
  always?: boolean;
  on: boolean;
  days: number;
  hours: number;
  onOn: (on: boolean) => void;
  onDays: (n: number) => void;
  onHours: (n: number) => void;
}) {
  return (
    <>
      {props.always ? (
        <div class="opt-row">
          <span>{t("报名截止时间")}</span>
        </div>
      ) : (
        <OptionSwitch label={t("报名截止时间")} on={props.on} onOn={props.onOn} />
      )}
      {(props.on || props.always) && (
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
export function QueueField(props: {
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

export function NotesField(props: { value: string; onInput: (value: string) => void }) {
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
export function VenueFields(props: {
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
    if (v.name === props.venue) {
      props.onVenue("");
      props.onAddress("");
      return;
    }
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
                <button
                  type="button"
                  class={v.name === props.venue ? "chip on" : "chip"}
                  aria-pressed={v.name === props.venue}
                  onClick={() => pick(v)}
                >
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
      <VenueInput
        base={props.base}
        value={props.venue}
        onAddress={props.onAddress}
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

/** 修改: a button in the corner of the event's card; the form opens in a panel. For emergencies. */
export function EditEvent(props: { eb: string; e: EventDetail; onDone: () => void }) {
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
  const [scoring, setScoring] = useState(props.e.scoring);
  const [entryFee, setEntryFee] = useState(feeText(props.e.entryFeeCents));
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
          ...(scoring && scoring !== props.e.scoring ? { scoring } : {}),
          ...(feeOpen && entryFee !== feeText(props.e.entryFeeCents) ? { entryFee } : {}),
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
            {scoring && <ScoringRow value={scoring} onPick={setScoring} />}
            {feeOpen &&
              (props.e.kind ? (
                <EntryFeeField value={entryFee} onInput={setEntryFee} />
              ) : (
                <FeeField noFee={noFee} onNoFee={setNoFee} />
              ))}
            {!props.e.kind && <QueueField on={queueOn} minutes={roundMin} onOn={setQueueOn} onMinutes={setRoundMin} />}
            {feeOpen && (
              <DeadlineField
                always={!!props.e.kind}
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
