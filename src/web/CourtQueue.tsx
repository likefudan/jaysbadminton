import { shareSite } from "./site";
import { clock } from "./courtQueue/common";
import { CourtSheet } from "./courtQueue/CourtSheet";
import { AccountsSheet } from "./courtQueue/accounts";
import { useEffect, useState } from "preact/hooks";
import {
  courtPhase,
  idleAccounts,
  idleTooMany,
  QUEUE_SOON_MIN,
  queueGroups,
  type QueueCourt,
  type QueueInfo,
} from "../shared/courtQueue";
import { toLocal } from "../shared/time";
import type { MyEvent } from "../shared/types";
import { api } from "./api";
import { CourtMap, showsCourtMap } from "./CourtMap";
import { useAction } from "./components";
import { t } from "./i18n";
import { liveLines } from "./courtLive";
import { appLive, setCourtLive } from "./native";
import { ask } from "./ask";
import { siteZone } from "./zone";

/** How often the card fetches what others entered, while it is on screen. */
const REFRESH_MS = 60_000;

/** Re-renders every 20 seconds, so countdowns move without a reload. */
function useNow(): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 20_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

type Sheet = { kind: "court"; court: QueueCourt | null } | { kind: "accounts" } | { kind: "map" } | null;

/**
 * 球场: the courts we hold and queue for, each drawn as a court with our hall usernames on its two
 * halves (Ke Li's design: four to a row, names stacked). The two buttons stay at the top of the
 * screen and the colour key at the bottom while the courts are on screen.
 */
const LIVE_KEY = "cq-live";

export function CourtQueue(props: { base: string; e: MyEvent; onChange: () => void }) {
  const q = props.e.queue!;
  const now = useNow();
  const hasMap = showsCourtMap(q);
  const [sheet, setSheet] = useState<Sheet>(null);
  // 选择 (the Owner and admins): the ticked courts' ids; null when not choosing.
  const [picked, setPicked] = useState<Set<number> | null>(null);
  const { busy, error, run } = useAction();

  // The buttons stick just under the top bar, whose height depends on the phone (notch, font size).
  useEffect(() => {
    const bar = document.querySelector<HTMLElement>(".topbar");
    if (!bar) return;
    const set = () => document.documentElement.style.setProperty("--topbar-h", `${bar.offsetHeight}px`);
    set();
    const ro = new ResizeObserver(set);
    ro.observe(bar);
    return () => ro.disconnect();
  }, []);

  // What others entered shows up without anyone pulling to refresh.
  useEffect(() => {
    const id = setInterval(() => document.visibilityState === "visible" && props.onChange(), REFRESH_MS);
    return () => clearInterval(id);
  }, []);

  // 锁屏显示 (the iPhone app): the courts as a Live Activity, kept up while this card is open and
  // counting down by itself after; the choice is remembered on this phone.
  const [live, setLive] = useState(() => appLive() && localStorage.getItem(LIVE_KEY) === "1");
  const [liveFailed, setLiveFailed] = useState(false);
  const lines = live ? liveLines(q, now) : [];
  const linesKey = JSON.stringify(lines);
  useEffect(() => {
    if (!live) return;
    if (lines.length === 0) return void setCourtLive(null);
    const state = { title: props.e.title || props.e.location, url: `${shareSite()}/e/${props.e.code}`, lines };
    void setCourtLive(state).then((ok) => setLiveFailed(!ok));
  }, [live, linesKey]);
  function toggleLive() {
    const next = !live;
    localStorage.setItem(LIVE_KEY, next ? "1" : "0");
    setLive(next);
    setLiveFailed(false);
    if (!next) void setCourtLive(null);
  }

  const shown = q.courts.flatMap((c) => {
    const p = courtPhase(c, now);
    return p.phase === "done" ? [] : [{ c, p }];
  });
  const playing = shown.filter((x) => x.p.phase === "playing").sort((a, b) => a.c.court - b.c.court);
  const groups = queueGroups(q.courts, now, q.roundMin);
  const queued = shown
    .filter((x) => x.p.phase === "queued")
    .sort((a, b) => a.p.minutes - b.p.minutes || a.c.court - b.c.court);
  // Only courts still on the card count: a court that ended hours ago would leave a stale line behind.
  const last = shown.reduce<QueueCourt | null>((a, { c }) => (!a || c.updatedAt > a.updatedAt ? c : a), null);
  const close = () => setSheet(null);
  const done = () => {
    setSheet(null);
    props.onChange();
  };
  const choosing = q.manage && picked !== null;
  const open = (c: QueueCourt) => {
    if (!choosing) return setSheet({ kind: "court", court: c });
    const next = new Set(picked);
    if (!next.delete(c.id)) next.add(c.id);
    setPicked(next);
  };
  // Ticked courts that have ended since drop off the screen, so they aren't counted or deleted.
  const ticked = choosing ? shown.filter(({ c }) => picked.has(c.id)).map(({ c }) => c.id) : [];
  const allTicked = ticked.length === shown.length;
  async function removePicked() {
    if (!(await ask(t("删除选中的 {n} 片场和排队？", { n: ticked.length })))) return;
    const path = `${props.base}/events/${props.e.id}/queue/courts/remove`;
    if (await run(() => api(path, { ids: ticked }))) {
      setPicked(null);
      props.onChange();
    }
  }

  return (
    <div class="cq">
      {/* No 球场 heading: the 登记球场 button says it (Ke Li 2026-11-07). */}
      {last && (
        <div class="cq-head">
          <span class="muted small">
            {t("{name} 更新于 {time}", { name: last.updatedBy, time: toLocal(last.updatedAt, siteZone()).time })}
          </span>
        </div>
      )}
      {/* 球馆账号 lives inside 登记球场 now; 账号管理 stays on the card too, so people used to the old
          button still find it (Ke Li 2026-11-07). */}
      <div class="cq-bar">
        <button type="button" class="button" onClick={() => setSheet({ kind: "court", court: null })}>
          {t("＋ 登记球场")}
        </button>
        <button type="button" class="button secondary" onClick={() => setSheet({ kind: "accounts" })}>
          {t("账号管理")}
        </button>
        {/* On the same row and in the same style as its neighbours, not a row of its own (Ke Li). */}
        {hasMap && (
          <button
            type="button"
            class="button secondary cq-map-button"
            aria-haspopup="dialog"
            onClick={() => setSheet({ kind: "map" })}
          >
            {t("球场图")}
          </button>
        )}
        {appLive() && (
          <button type="button" class="button secondary" aria-pressed={live} onClick={toggleLive}>
            {live ? t("锁屏显示 ✓") : t("锁屏显示")}
          </button>
        )}
        <IdleNotice q={q} now={now} />
      </div>
      {liveFailed && (
        <p class="error small">{t("没能显示在锁屏上。请在 iPhone 的 设置 › Badminton Rally 里打开「实时活动」。")}</p>
      )}
      {playing.length > 0 && <p class="cq-sub">{t("在打 · {n} 片", { n: playing.length })}</p>}
      {playing.length > 0 && (
        <div class="cq-grid">
          {playing.map(({ c, p }) => (
            <CourtTile
              key={c.id}
              c={c}
              tone={p.minutes <= QUEUE_SOON_MIN ? "soon" : "play"}
              line={t("剩 {n} 分", { n: p.minutes })}
              at={t("{time} 下场", { time: clock(c.endsAt) })}
              picked={choosing ? picked.has(c.id) : undefined}
              onOpen={() => open(c)}
            />
          ))}
        </div>
      )}
      {queued.length > 0 && (
        <>
          <p class="cq-sub">{t("排队 · {n} 组", { n: queued.length })}</p>
          <div class="cq-grid">
            {queued.map(({ c, p }) => (
              <CourtTile
                key={c.id}
                c={c}
                tone="queue"
                line={t("第{k}组 ≈{n}分", { k: groups.get(c.id) ?? c.position, n: p.minutes })}
                at={t("{time} 上场", { time: clock(c.startsAt!) })}
                picked={choosing ? picked.has(c.id) : undefined}
                onOpen={() => open(c)}
              />
            ))}
          </div>
        </>
      )}
      {error && <p class="error">{error}</p>}
      {shown.length > 0 && choosing && (
        <div class="cq-legend cq-pickbar">
          <span>{t("已选 {n} 个", { n: ticked.length })}</span>
          <button
            type="button"
            class="text-button"
            onClick={() => setPicked(new Set(allTicked ? [] : shown.map(({ c }) => c.id)))}
          >
            {allTicked ? t("全不选") : t("全选")}
          </button>
          <span class="cq-pickbar-end">
            <button type="button" class="button secondary" disabled={busy} onClick={() => setPicked(null)}>
              {t("取消")}
            </button>
            <button type="button" class="button danger" disabled={busy || ticked.length === 0} onClick={removePicked}>
              {t("批量删除")}
            </button>
          </span>
        </div>
      )}
      {shown.length > 0 && !choosing && (
        <div class="cq-legend">
          <span>
            <i class="play" />
            {t("在打")}
          </span>
          <span>
            <i class="soon" />
            {t("{n} 分钟内", { n: QUEUE_SOON_MIN })}
          </span>
          <span>
            <i class="queue" />
            {t("排队")}
          </span>
          {q.manage && (
            <button type="button" class="text-button cq-pick-start" onClick={() => setPicked(new Set())}>
              {t("选择")}
            </button>
          )}
        </div>
      )}
      {sheet?.kind === "court" && (
        <CourtSheet
          base={props.base}
          e={props.e}
          q={q}
          court={sheet.court}
          now={now}
          onClose={close}
          onDone={done}
          onSaved={props.onChange}
        />
      )}
      {sheet?.kind === "map" && hasMap && <CourtMap e={props.e} q={q} now={now} onClose={close} />}
      {sheet?.kind === "accounts" && (
        <AccountsSheet base={props.base} e={props.e} q={q} onClose={close} onChange={props.onChange} />
      )}
    </div>
  );
}

/**
 * 空闲账号提醒 (Ke Li, option C): while the event is on and at least the threshold set in 设置 of
 * the shared accounts are neither on a court nor queued, a thin strip under the two buttons says
 * how many, and stays on screen with them.
 */
function IdleNotice(props: { q: QueueInfo; now: number }) {
  const a = props.q.idleAlert;
  if (!a || props.now < Date.parse(a.from) || props.now >= Date.parse(a.to)) return null;
  const all = props.q.accounts.map((x) => x.username);
  const idle = idleAccounts(all, props.q.courts, props.now).length;
  if (!idleTooMany(idle, all.length, a.pct)) return null;
  return (
    <div class="cq-idle" role="status">
      {t("⚠️ {n} 个账号空着（{share}%）", { n: idle, share: Math.round((idle * 100) / all.length) })}
    </div>
  );
}

/**
 * Where each of our accounts stands on a court, as quarters: top-left, top-right, bottom-left,
 * bottom-right. One account a quarter (Ke Li): the first two face each other across the net down
 * the left side, the third takes the top right, the fourth the bottom right. Quarters without one
 * of our accounts are someone else's or empty; the hall's screen doesn't say which, so they are
 * drawn alike (striped).
 */
const QUARTER_ORDER = [0, 2, 1, 3] as const;
export const quarters = (names: string[]): (string | null)[] => {
  const out: (string | null)[] = [null, null, null, null];
  names.slice(0, 4).forEach((n, i) => {
    out[QUARTER_ORDER[i] ?? 3] = n;
  });
  return out;
};

/** One court: four quarters with a dashed net across the middle; our accounts fill theirs. */
function CourtTile(props: {
  c: QueueCourt;
  tone: "play" | "soon" | "queue";
  line: string;
  /** The estimated clock time under it: when the court comes free, or when we go on (Ke Li, option B). */
  at: string;
  /** While choosing courts to delete: whether this one is ticked. */
  picked?: boolean;
  onOpen: () => void;
}) {
  const choosing = props.picked !== undefined;
  return (
    <button
      type="button"
      class={`cq-court ${props.tone}${props.picked ? " picked" : ""}`}
      aria-pressed={choosing ? props.picked : undefined}
      onClick={props.onOpen}
    >
      <span class="cq-court-head">
        <b>{t("{n}号", { n: props.c.court })}</b>
        <small>{props.line}</small>
        <small class="cq-at">{props.at}</small>
        {choosing && <i class="cq-check" aria-hidden="true" />}
      </span>
      <span class="cq-block">
        {quarters(props.c.accounts).map((n, i) => (
          <span key={i} class={`cq-q${n ? " ours" : ""}`}>
            {n && <span>{n}</span>}
          </span>
        ))}
        <i class="cq-net" />
        <i class="cq-mid" />
      </span>
    </button>
  );
}
