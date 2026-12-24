import { SheetFrame, clock } from "./common";
import { AccountPicker, AccountsActions, AccountsList, AccountsSheet, busyAccounts, useAccountsBar } from "./accounts";
import { useState } from "preact/hooks";
import {
  courtLeft,
  courtPhase,
  type PhotoCourt,
  type PhotoResult,
  QUEUE_COURT_MAX,
  QUEUE_GROUP_MAX,
  QUEUE_MAX_POSITION,
  queueGroups,
  type QueueCourt,
  type QueueInfo,
  queueWait,
  replacedBy,
} from "../../shared/courtQueue";
import { toLocal } from "../../shared/time";
import type { MyEvent } from "../../shared/types";
import { api } from "../api";
import { CourtCombo } from "../CourtCombo";
import { useAction } from "../components";
import { shrinkPhoto } from "../photo";
import { t } from "../i18n";
import { ask } from "../ask";
import { siteZone } from "../zone";

/**
 * 登记球场 / 修改: court, playing or which group in the queue, the minutes, and which shared
 * accounts. A new queued court asks for the screen's Minutes Left and works out the wait; a
 * correction asks for the wait itself. Either way the count starts again from now.
 */
export function CourtSheet(props: {
  base: string;
  e: MyEvent;
  q: QueueInfo;
  court: QueueCourt | null;
  now: number;
  onClose: () => void;
  onDone: () => void;
  /** After one of several courts from a photo is saved: refresh, keep the sheet open for the next. */
  onSaved: () => void;
}) {
  const c = props.court;
  const phase = c ? courtPhase(c, props.now) : null;
  // A queued group whose time has come is edited as playing; one still waiting, at the group it is
  // in now (it moves up as rounds ahead of it end).
  const startPos = !c
    ? 0
    : phase?.phase === "queued"
      ? Math.min(QUEUE_MAX_POSITION, queueGroups(props.q.courts, props.now, props.q.roundMin).get(c.id) ?? c.position)
      : 0;
  const [court, setCourt] = useState(c ? String(c.court) : "");
  const [position, setPosition] = useState(startPos);
  const [minutes, setMinutes] = useState(phase && phase.phase !== "done" ? String(phase.minutes) : "");
  const [picked, setPicked] = useState<string[]>(c?.accounts ?? []);
  // 拍照登记: the courts read from the photo, which one the form shows, and which are saved.
  const [photo, setPhoto] = useState<{ url: string; result: PhotoResult } | null>(null);
  const [at, setAt] = useState(0);
  const [saved, setSaved] = useState<number[]>([]);
  const [skipped, setSkipped] = useState<number[]>([]);
  const [unsure, setUnsure] = useState<string[]>([]);
  const [noMinutes, setNoMinutes] = useState(false);
  // A court read from the photo that is already on the card is saved as a change to that entry.
  const [entryId, setEntryId] = useState<number | null>(null);
  const [missing, setMissing] = useState(false);
  const { busy, error, run } = useAction();
  // 球馆账号 inside 登记球场 (设置, Ke Li): two tabs, or the list here with 账号管理 on top of it.
  const tabs = props.q.accountsView === "tabs";
  const [tab, setTab] = useState<"court" | "accounts">("court");
  const [manage, setManage] = useState(false);
  const bar = useAccountsBar();
  const path = `${props.base}/events/${props.e.id}/queue/courts`;
  const fromScreen = !c && position > 0;
  // A new queued group with the box left empty: the group playing on that court (if it is on the
  // card) has this long left, so the wait counts from it, not from 0.
  const playingLeft = fromScreen ? courtLeft(props.q.courts, Number(court), props.now) : null;
  const n = minutes === "" && playingLeft !== null ? playingLeft : Number(minutes);
  const wait = fromScreen && (minutes !== "" || playingLeft !== null) ? queueWait(n, position, props.q.roundMin) : null;

  function toggle(name: string) {
    if (picked.includes(name)) setPicked(picked.filter((x) => x !== name));
    else if (picked.length < QUEUE_GROUP_MAX) setPicked([...picked, name]);
  }
  function fill(p: PhotoCourt, k: number) {
    setAt(k);
    setCourt(String(p.court));
    setPosition(p.position);
    setMinutes(p.minutesLeft === null ? "" : String(p.minutesLeft));
    setNoMinutes(p.minutesLeft === null);
    setPicked(p.accounts.map((a) => a.username));
    setUnsure(p.accounts.filter((a) => a.uncertain).map((a) => a.username));
    const same = props.q.courts.find((x) =>
      replacedBy(x, { court: p.court, position: p.position, accounts: p.accounts.map((a) => a.username) }, props.now),
    );
    setEntryId(same?.id ?? null);
  }
  function read(url: string, result: PhotoResult) {
    setPhoto({ url, result });
    setSaved([]);
    setSkipped([]);
    if (result.courts.length > 0) fill(result.courts[0]!, 0);
  }
  /**
   * ✕ on a court read from the photo (Ke Li: someone else's account read as ours): it isn't saved.
   * Tapping a skipped court brings it back and shows it; skipping the one shown moves to the next.
   */
  function skip(k: number) {
    const found = photo!.result.courts;
    if (skipped.includes(k)) {
      setSkipped(skipped.filter((x) => x !== k));
      return fill(found[k]!, k);
    }
    const sk = [...skipped, k];
    setSkipped(sk);
    if (k !== at) return;
    const next = found.findIndex((_, j) => !saved.includes(j) && !sk.includes(j));
    if (next < 0) return props.onDone();
    fill(found[next]!, next);
  }
  async function save() {
    if (fromScreen && wait === null) return setMissing(true);
    const body = {
      id: c?.id ?? entryId ?? undefined,
      court: Number(court),
      position,
      minutes: wait ?? n,
      accounts: picked,
    };
    // Queued behind themselves (Ke Li 2026-11-25, SBBC 25号: the pair playing there was saved as
    // 排2 and showed up as a second group waiting): ask before a group on this court goes to its queue.
    if (position > 0) {
      const names = new Set(picked.map((a) => a.toLowerCase()));
      const on = props.q.courts.find(
        (x) =>
          x.court === body.court &&
          courtPhase(x, Date.now()).phase === "playing" &&
          x.accounts.some((a) => names.has(a.toLowerCase())),
      );
      if (
        on &&
        !(await ask(
          t("{list} 现在正在 {n}号场上打。确定要登记成排第 {k} 组吗？", {
            list: on.accounts.filter((a) => names.has(a.toLowerCase())).join("、"),
            n: body.court,
            k: position,
          }),
        ))
      )
        return;
    }
    // An account is in one place at a time (Ke Li): one already on another court leaves it on save.
    const busy = busyAccounts(props.q, Date.now(), body.id ?? null);
    const elsewhere = picked.flatMap((name) => {
      const on = (busy.get(name.toLowerCase()) ?? []).filter((no) => no !== body.court);
      return on.length ? [t("{name}（{courts}）", { name, courts: t("{n}号", { n: on.join("、") }) })] : [];
    });
    if (
      elsewhere.length &&
      !(await ask(
        t("{list} 已经在别的场上了。一个账号同时只能在一个地方，保存后会从原来的场上去掉。", {
          list: elsewhere.join("、"),
        }),
      ))
    )
      return;
    if (!(await run(() => api(path, body)))) return;
    const found = photo?.result.courts ?? [];
    const done = [...saved, at];
    const next = found.findIndex((_, k) => !done.includes(k) && !skipped.includes(k));
    if (!photo || next < 0) return props.onDone();
    setSaved(done);
    fill(found[next]!, next);
    props.onSaved();
  }
  async function remove() {
    if (!(await ask(position === 0 ? t("删除这片场（提前结束，不打了）？") : t("删除这组排队（不排了）？")))) return;
    if (await run(() => api(`${path}/${c!.id}/remove`, {}))) props.onDone();
  }

  const label = position === 0 ? t("还剩几分钟") : fromScreen ? t("正在打的还剩几分钟") : t("还要等几分钟");
  // The slider reaches one round for a court's time left, else the whole wait for that group.
  const sliderMax = Math.max(position === 0 || fromScreen ? props.q.roundMin : position * props.q.roundMin, n || 0);
  return (
    <SheetFrame
      title={c ? t("{n} 号场", { n: c.court }) : null}
      label={t("登记球场")}
      onClose={props.onClose}
      action={
        tabs ? (
          tab === "accounts" && <AccountsActions q={props.q} bar={bar} />
        ) : (
          <button type="button" onClick={() => setManage(true)}>
            {t("账号管理")}
          </button>
        )
      }
    >
      {tabs && (
        <div class="seg cq-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "court"}
            class={tab === "court" ? "on" : ""}
            onClick={() => setTab("court")}
          >
            {t("登记球场")}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "accounts"}
            class={tab === "accounts" ? "on" : ""}
            onClick={() => setTab("accounts")}
          >
            {t("球馆账号（{n}）", { n: props.q.accounts.length })}
          </button>
        </div>
      )}
      {/* Kept while the other tab shows, so what was typed stays. */}
      <div hidden={tab !== "court"}>
        {c && (
          <p class="muted small">
            {c.updatedAt === c.createdAt
              ? t("{name} {time} 登记", { name: c.createdBy, time: toLocal(c.createdAt, siteZone()).time })
              : t("{a} {t1} 登记，{b} {t2} 修改", {
                  a: c.createdBy,
                  t1: toLocal(c.createdAt, siteZone()).time,
                  b: c.updatedBy,
                  t2: toLocal(c.updatedAt, siteZone()).time,
                })}
          </p>
        )}
        {!c && props.q.photo && (
          <PhotoButton path={`${props.base}/events/${props.e.id}/queue/photo`} onRead={read} disabled={busy} />
        )}
        {photo && (
          <PhotoFound
            url={photo.url}
            result={photo.result}
            at={at}
            saved={saved}
            skipped={skipped}
            onPick={(k) => fill(photo.result.courts[k]!, k)}
            onSkip={skip}
          />
        )}
        <div class="cq-row">
          <CourtNumber value={court} onChange={setCourt} q={props.q} now={props.now} except={c?.id ?? null} />
          <div>
            <div class="seg cq-status" role="group" aria-label={t("状态")}>
              {Array.from({ length: QUEUE_MAX_POSITION + 1 }, (_, k) => (
                <button
                  type="button"
                  key={k}
                  class={position === k ? "on" : ""}
                  aria-label={k === 0 ? t("在打") : t("排第 {k} 组", { k })}
                  onClick={() => setPosition(k)}
                >
                  {k === 0 ? t("在打") : t("排{k}", { k })}
                </button>
              ))}
            </div>
          </div>
        </div>
        {/* Typed in the box, or dragged on the slider right beside it. */}
        <div class={noMinutes && minutes === "" ? "cq-minutes cq-unsure" : "cq-minutes"}>
          <label class="cq-minutes-box">
            <span>{position === 0 || fromScreen ? t("剩余") : t("等待")}</span>
            <input
              type="number"
              inputMode="numeric"
              min={0}
              value={minutes}
              placeholder={playingLeft !== null ? String(playingLeft) : undefined}
              aria-label={label}
              onInput={(ev) => {
                setMinutes((ev.target as HTMLInputElement).value);
                setMissing(false);
              }}
            />
            <span>{t("分钟")}</span>
          </label>
          <input
            class="cq-slider"
            type="range"
            min={0}
            max={sliderMax}
            step={1}
            value={n || 0}
            aria-label={label}
            onInput={(ev) => {
              setMinutes((ev.target as HTMLInputElement).value);
              setMissing(false);
            }}
          />
        </div>
        {missing && minutes === "" && <p class="error">{t("请填写正在打的还剩几分钟")}</p>}
        {noMinutes && minutes === "" && <p class="cq-unsure-note small">{t("照片上没读出剩余时间，请看屏幕填写。")}</p>}
        <p class="muted small">
          {wait !== null
            ? t("按每轮 {r} 分钟估算：大约 {time} 上场（{n} 分钟后）。", {
                r: props.q.roundMin,
                n: wait,
                time: clock(props.now + wait * 60_000),
              })
            : position > 0
              ? t("前面有人提前下场或退出，就把时间改短。到点会自动变成「在打」。")
              : t("屏幕上的 Minutes Left。保存后从现在开始倒计时。")}
        </p>
        {tabs && props.q.accounts.length === 0 && (
          <p class="muted small">{t("还没有人添加球馆账号，请先在「球馆账号」里添加。")}</p>
        )}
        {picked.some((name) => unsure.includes(name)) && (
          <p class="cq-unsure-note small">{t("黄色的账号照片上看不太清，请对照球馆屏幕核对。")}</p>
        )}
        <AccountPicker
          q={props.q}
          now={props.now}
          except={c?.id ?? null}
          picked={picked}
          unsure={unsure}
          onToggle={toggle}
          addPath={tabs ? undefined : `${props.base}/events/${props.e.id}/queue/accounts`}
          onAdded={(name) => {
            if (picked.length < QUEUE_GROUP_MAX) setPicked([...picked, name]);
            props.onSaved();
          }}
        />
        {error && <p class="error">{error}</p>}
        <button type="button" class="button block" disabled={busy} onClick={save}>
          {t("保存")}
        </button>
        {c && (
          <button type="button" class="button danger block" disabled={busy} onClick={remove}>
            {position === 0 ? t("删除（提前结束，不打了）") : t("删除（不排了）")}
          </button>
        )}
      </div>
      {tab === "accounts" && (
        <AccountsList base={props.base} e={props.e} q={props.q} bar={bar} onChange={props.onSaved} />
      )}
      {manage && (
        <AccountsSheet
          base={props.base}
          e={props.e}
          q={props.q}
          onClose={() => setManage(false)}
          onChange={props.onSaved}
        />
      )}
    </SheetFrame>
  );
}

/** 拍照登记: take or pick a photo of the hall's screen; what is read fills the form below. */
export function PhotoButton(props: { path: string; disabled: boolean; onRead: (url: string, r: PhotoResult) => void }) {
  const { busy, error, run } = useAction();
  async function pick(ev: Event) {
    const input = ev.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = ""; // the same photo can be picked again after a failure
    if (!file) return;
    await run(async () => {
      let image: string;
      try {
        image = await shrinkPhoto(file);
      } catch {
        throw new Error(t("这张照片打不开，请重新拍一张"));
      }
      const result = await api<PhotoResult>(props.path, { image });
      props.onRead(`data:image/jpeg;base64,${image}`, result);
    });
  }
  const off = busy || props.disabled;
  // Two inputs: Android's Chrome shows only the photo picker (no camera) for a plain image/* input,
  // so the main button asks for the camera with capture; 相册 picks a photo already taken.
  return (
    <div class="cq-photo">
      <div class="cq-photo-row">
        <label class={`button secondary cq-photo-button cq-photo-camera${off ? " disabled" : ""}`}>
          <input type="file" accept="image/*" capture="environment" disabled={off} onChange={pick} />
          {busy ? t("识别中…") : t("📷 拍照登记")}
        </label>
        <label class={`button secondary cq-photo-button cq-photo-album${off ? " disabled" : ""}`}>
          <input type="file" accept="image/*" disabled={off} onChange={pick} />
          {t("相册")}
        </label>
      </div>
      {error && <p class="error">{error}</p>}
    </div>
  );
}

/** What the photo showed: the photo to check against, and the courts found, one form at a time. */
export function PhotoFound(props: {
  url: string;
  result: PhotoResult;
  at: number;
  saved: number[];
  skipped: number[];
  onPick: (k: number) => void;
  onSkip: (k: number) => void;
}) {
  const [big, setBig] = useState(false);
  const found = props.result.courts;
  return (
    <div class="cq-found">
      <button type="button" class={big ? "cq-photo-view big" : "cq-photo-view"} onClick={() => setBig(!big)}>
        <img src={props.url} alt={t("排队屏幕照片")} />
      </button>
      {found.length === 0 ? (
        <p class="muted small">{t("照片上没有找到我们的账号。可以重拍一张，或者手动填写。")}</p>
      ) : (
        <>
          <p class="sheet-label">
            {found.length > 1
              ? t("找到 {n} 片场，请注意逐个核对后保存", { n: found.length })
              : t("找到 1 片场，请注意核对后保存")}
          </p>
          {found.length > 1 && (
            <div class="chips cq-found-list">
              {found.map((p, k) => {
                const done = props.saved.includes(k);
                const skip = props.skipped.includes(k);
                return (
                  <span class="chip-wrap" key={`${p.court}:${p.position}`}>
                    <button
                      type="button"
                      class={`chip${k === props.at && !skip ? " on" : ""}${done ? " cq-done" : ""}${skip ? " cq-skipped" : ""}`}
                      onClick={() => (skip ? props.onSkip(k) : props.onPick(k))}
                    >
                      {done ? "✓ " : ""}
                      <span class="cq-found-name">
                        {t("{n}号", { n: p.court })} ·{" "}
                        {p.position === 0 ? t("在打") : t("排第 {k} 组", { k: p.position })}
                      </span>
                    </button>
                    {!done && !skip && (
                      <button
                        type="button"
                        class="chip-remove"
                        aria-label={t("跳过 {n}号", { n: p.court })}
                        onClick={() => props.onSkip(k)}
                      >
                        ✕
                      </button>
                    )}
                  </span>
                );
              })}
            </div>
          )}
        </>
      )}
      {props.result.unreadable.length > 0 && (
        <p class="muted small">
          {t("{n}号场在照片上看不清，有我们的人的话请手动登记。", { n: props.result.unreadable.join("、") })}
        </p>
      )}
    </div>
  );
}

/** Which courts each account is on right now (playing or queued), leaving out the entry being edited. */
/** Courts the dropdown lists; a higher number can still be typed, up to QUEUE_COURT_MAX. */
export const COURT_LIST = 60;

/** 场号, marking the courts we already hold. */
export function CourtNumber(props: {
  value: string;
  onChange: (v: string) => void;
  q: QueueInfo;
  now: number;
  except: number | null;
}) {
  const held = new Set(
    props.q.courts
      .filter((c) => c.id !== props.except && courtPhase(c, props.now).phase !== "done")
      .map((c) => c.court),
  );
  const typed = props.value.trim();
  return (
    <CourtCombo
      id="cq-court-no"
      label={t("场号")}
      labelHidden
      placeholder={t("场号")}
      toggleLabel={t("选择场号")}
      value={props.value}
      onInput={props.onChange}
      list={COURT_LIST}
      max={QUEUE_COURT_MAX}
      isOn={(n) => String(n) === typed}
      isMarked={(n) => held.has(n)}
      onPick={(n) => props.onChange(String(n))}
    />
  );
}
