import { useEffect, useRef, useState } from "preact/hooks";
import {
  arriveChoices,
  eventLength,
  headcountSlots,
  leaveChoices,
  offsetOf,
  STAY_STEP_MIN,
  timeAt,
} from "../shared/stay";
import { t } from "./i18n";
import { buzz } from "./native";
import { sportUi } from "./sport";

/** 在场时间 (Ke Li 2026-11-06): optional 到 and 走 on a sign-up, and the 各时段人数 chart. */

type Stay = { arrive: string | null; leave: string | null };

/** "8:00" rather than "08:00", as people write it. */
export const clock = (s: string) => s.replace(/^0(\d)/, "$1");

/** "10:15–14:00", or "13:30 到" with only an arrival; "" when not given. */
export function stayText(s: Stay): string {
  if (!s.arrive) return "";
  return s.leave ? `${clock(s.arrive)}–${clock(s.leave)}` : t("{time} 到", { time: clock(s.arrive) });
}

/**
 * The two dropdowns on the sign-up form as one time range, no labels (Ke Li): 「几点到 – 几点走」,
 * both optional; 走 only once 到 is picked.
 */
export function StayPicker(props: { start: string; end: string; value: Stay; onChange: (s: Stay) => void }) {
  const { start, end, value } = props;
  const arrives = arriveChoices(start, end);
  const leaves = value.arrive ? leaveChoices(start, end, value.arrive) : [];
  const setArrive = (arrive: string | null) => {
    // A 走 that no longer comes after the new 到 is dropped.
    const keep = arrive && value.leave && leaveChoices(start, end, arrive).includes(value.leave);
    props.onChange({ arrive, leave: keep ? value.leave : null });
  };
  // The new look (运动风): the times as squares to tap, a row for 到 and one for 走, no dropdowns.
  // A tap on the one picked takes it back (both stay optional).
  if (sportUi())
    return (
      <div class="stay-picker sp-stay">
        <Squares
          label={t("几点到")}
          choices={arrives}
          value={value.arrive}
          onPick={(a) => setArrive(a === value.arrive ? null : a)}
        />
        {value.arrive && (
          <Squares
            label={t("几点走")}
            choices={leaves}
            value={value.leave}
            onPick={(l) => props.onChange({ ...value, leave: l === value.leave ? null : l })}
          />
        )}
      </div>
    );
  return (
    <div class="stay-picker">
      <div class="stay-range">
        <label class="field">
          <select
            aria-label={t("到")}
            value={value.arrive ?? ""}
            onChange={(e) => setArrive((e.target as HTMLSelectElement).value || null)}
          >
            <option value="">{t("几点到")}</option>
            {arrives.map((a) => (
              <option key={a} value={a}>
                {clock(a)}
              </option>
            ))}
          </select>
        </label>
        <span class="stay-dash">–</span>
        <label class="field">
          <select
            aria-label={t("走")}
            disabled={!value.arrive}
            value={value.leave ?? ""}
            onChange={(e) => props.onChange({ ...value, leave: (e.target as HTMLSelectElement).value || null })}
          >
            <option value="">{t("几点走")}</option>
            {leaves.map((l) => (
              <option key={l} value={l}>
                {clock(l)}
              </option>
            ))}
          </select>
        </label>
      </div>
    </div>
  );
}

function Squares(props: { label: string; choices: string[]; value: string | null; onPick: (time: string) => void }) {
  const row = useRef<HTMLDivElement>(null);
  // The one picked is in sight when the sheet opens on a sign-up being changed.
  useEffect(() => {
    row.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: "nearest", inline: "center" });
  }, []);
  return (
    <fieldset class="sp-times">
      <legend>{props.label}</legend>
      <div ref={row}>
        {props.choices.map((c) => (
          <button
            type="button"
            key={c}
            aria-pressed={c === props.value}
            onClick={() => {
              buzz();
              props.onPick(c);
            }}
          >
            {clock(c)}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

/**
 * 各时段人数: one bar per 15 minutes over the event's time, the viewer's own time darker; no
 * caption (Ke Li). Tapping (or dragging along) it shows that slot's time and headcount above the
 * bar; a tap elsewhere hides it (Ke Li 2026-11-06). Shown only once someone has given a time.
 */
export function StayChart(props: { start: string; end: string; stays: Stay[]; mine: Stay | null }) {
  const { start, end } = props;
  const [picked, setPicked] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  // A tap outside the chart hides the bubble.
  useEffect(() => {
    if (picked === null) return;
    const away = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setPicked(null);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [picked]);
  const slots = headcountSlots(start, end, props.stays);
  const max = Math.max(0, ...slots);
  if (max === 0) return null;
  const len = eventLength(start, end);
  const mine = props.mine?.arrive ? props.mine : null;
  const myFrom = mine ? offsetOf(start, mine.arrive!) : -1;
  const myTo = mine ? (mine.leave ? offsetOf(start, mine.leave) || len : len) : -1;
  // Hour marks: every 2 hours on a long event, every hour on a short one.
  const every = len > 6 * 60 ? 120 : 60;
  const at = offsetOf("00:00", start);
  const marks: number[] = [];
  for (let m = (60 - (at % 60)) % 60; m <= len; m += 60) if ((at + m) % every === 0) marks.push(m);
  // Which bar is under the finger or pointer: anywhere along the chart's width, so thin bars are easy to hit.
  const slotAt = (e: PointerEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    return Math.min(slots.length - 1, Math.max(0, Math.floor(((e.clientX - r.left) / r.width) * slots.length)));
  };
  const tip =
    picked === null
      ? null
      : t("{from}–{to} · {n} 人", {
          from: clock(timeAt(start, picked * STAY_STEP_MIN)),
          to: clock(timeAt(start, Math.min((picked + 1) * STAY_STEP_MIN, len))),
          n: slots[picked]!,
        });
  const tipAt = picked === null ? 0 : ((picked + 0.5) / slots.length) * 100;
  return (
    <div class="stay-chart" ref={box}>
      {tip && (
        <span
          class="stay-tip"
          style={{
            left: `${tipAt}%`,
            transform: tipAt < 20 ? "translateX(-15%)" : tipAt > 80 ? "translateX(-85%)" : "translateX(-50%)",
          }}
        >
          {tip}
        </span>
      )}
      <div
        class="stay-bars"
        role="img"
        aria-label={t("各时段人数")}
        onPointerDown={(e) => {
          const i = slotAt(e);
          // Tapping the bar already shown hides it again.
          setPicked(e.pointerType === "mouse" || picked !== i ? i : null);
          (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (e.buttons || e.pointerType === "mouse") setPicked(slotAt(e));
        }}
        onPointerLeave={(e) => {
          if (e.pointerType === "mouse") setPicked(null);
        }}
      >
        {slots.map((n, i) => {
          const t0 = i * STAY_STEP_MIN;
          const cls = [t0 >= myFrom && t0 < myTo ? "me" : "", picked === i ? "on" : ""].join(" ").trim();
          return <i key={i} class={cls || undefined} style={{ height: `${n ? (n / max) * 100 : 3}%` }} />;
        })}
      </div>
      <div class="stay-axis">
        {marks.map((m) => (
          <span
            key={m}
            style={{
              left: `${(m / len) * 100}%`,
              transform: m >= len ? "translateX(-100%)" : m === 0 ? "none" : undefined,
            }}
          >
            {Number(timeAt(start, m).slice(0, 2))}
          </span>
        ))}
      </div>
    </div>
  );
}
