import type { VNode } from "preact";
import { createPortal } from "preact/compat";
import { useEffect, useState } from "preact/hooks";
import type { MyEventResponse, PublicEvent } from "../../../shared/types";
import { toLocal } from "../../../shared/time";
import { tm } from "../../i18n";
import { FeeLine, mapLink } from "../../events";
import { GroupTag } from "../../groupMark";
import { refreshAll, useApi } from "../../hooks";
import { t } from "../../lang";
import { SheetClose, SignupForm } from "../../Signup";
import { Chevron, type HomeEvent, type HomeGroup, at, colourOf, md, weekday } from "./common";

type Coming = { g: HomeGroup; e: HomeEvent };

/** A group on this website: its sign-up can be asked for from here, as the same signed-in browser. */
const onThisSite = (g: HomeGroup) => at(g, "").startsWith("/");

/**
 * 报名 on Rally's cards without going into the group (Ke Li 2026-12-26: 「直接在卡片上…报名参加活动就完了」).
 * The card is a link to the event's page in its group, and a tap on it goes there, signed up or not;
 * only a tap on its 报名 button (marked `data-signup`), on an event still open that one is not on,
 * brings up the sheet (Ke Li 2026-12-27: 「只有点击“报名”按钮才是快捷报名」). Changing or cancelling is
 * done on the event's page. A group on a website of its own has no sheet: its button opens the page too.
 */
export const SIGNUP_BUTTON = { "data-signup": "" };
export function useSignup(c: Coming): { onClick: (ev: MouseEvent) => void; sheet: VNode | null } {
  const [open, setOpen] = useState(false);
  const onClick = (ev: MouseEvent) => {
    if (c.e.status !== "open" || c.e.signedUp || !onThisSite(c.g)) return;
    if (!(ev.target instanceof Element) || !ev.target.closest("[data-signup]")) return;
    // A new tab or window asked for: the link as it is.
    if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey || ev.button) return;
    ev.preventDefault();
    setOpen(true);
  };
  return { onClick, sheet: open ? <SignupSheet {...c} onClose={() => setOpen(false)} /> : null };
}

/**
 * The sheet: when and where, what it costs and until when, then the group's own form (Signup.tsx)
 * asking the group's own server, which checks everything as it does on the group's page. The roster,
 * 球场排队 and sharing stay on the event's page, one row away.
 */
function SignupSheet({ g, e, onClose }: Coming & { onClose: () => void }) {
  const base = at(g, "/api/m/session");
  // An answer from before 2026-12-26 names the event by its code only.
  const [byCode] = useApi<PublicEvent>(e.id ? "" : at(g, `/api/public/events/${e.code}`));
  const id = e.id ?? (byCode.state === "ok" ? byCode.data.id : null);
  const [res] = useApi<MyEventResponse>(id ? `${base}/events/${id}` : "");
  const [busy, setBusy] = useState(false);
  const close = () => !busy && onClose();
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => ev.key === "Escape" && close();
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [busy]);
  const failed = byCode.state === "error" ? byCode : res.state === "error" ? res : null;
  // Not signed in to the groups here (a sign-in that ran out): the event's page asks for it, as it did.
  const signedOut = failed?.code === "login_required";
  useEffect(() => {
    if (signedOut) location.assign(at(g, `/e/${e.code}`));
  }, [signedOut]);
  const mine = res.state === "ok" ? res.data.event : null;
  const changing = !!mine && (mine.selfSignedUp || !!mine.broughtBy || (mine.myFriends?.length ?? 0) > 0);
  const title = changing ? t("修改") : t("报名");
  const closes = mine && !mine.noDeadline ? toLocal(mine.deadlineAt, e.timeZone ?? "UTC") : null;
  // Within the page, where the new look's styles reach it; over the page and its tabs.
  return createPortal(
    <>
      <div class="sp-sheet-scrim" aria-hidden="true" onClick={close} />
      <div class="ev-edit rs-signup" role="dialog" aria-modal="true" aria-label={title} style={{ "--g": colourOf(g) }}>
        <h3 class="sp-sheet-title">
          {title}
          <small>
            {weekday(e.date)} {md(e.date)} {e.startTime}–{e.endTime} · {e.title || e.location}
          </small>
        </h3>
        <div class="rs-signup-what">
          <div class="ev-meta">
            <GroupTag name={g.name} />
            {t("{n} 人已报名", { n: mine?.headcount ?? e.headcount })}
          </div>
          {mine?.address && (
            <a class="ev-meta address" href={mapLink(mine.address)} target="_blank" rel="noreferrer">
              {mine.address} ↗
            </a>
          )}
          {mine && <FeeLine e={mine} />}
          {closes && e.timeZone && (
            <div class="ev-meta">
              {t("报名截止 {time}", { time: `${weekday(closes.date)} ${md(closes.date)} ${closes.time}` })}
            </div>
          )}
          {mine?.notes?.trim() && <div class="ev-meta event-notes">{mine.notes}</div>}
        </div>
        {!failed && res.state !== "ok" && <p class="muted">{t("加载中…")}</p>}
        {failed && <p class="error">{tm(failed.message)}</p>}
        {res.state === "ok" && !mine && <p class="muted">{t("这个活动已取消")}</p>}
        {mine &&
          (mine.canEdit ? (
            <SignupForm
              base={base}
              e={mine}
              onBusy={setBusy}
              onDone={() => {
                onClose();
                refreshAll();
              }}
            />
          ) : (
            <p class="muted">{t("现在不能在这里改报名，可以打开活动页面看。")}</p>
          ))}
        <a class="rs-row rs-signup-more" href={at(g, `/e/${e.code}`)} rel="external">
          <span class="rs-x">
            <strong>{t("打开活动页面")}</strong>
            <small>{t("名单、球场排队、分享")}</small>
          </span>
          <Chevron />
        </a>
        <SheetClose disabled={busy} onClick={close} />
      </div>
    </>,
    document.querySelector(".page.sp") ?? document.body,
  );
}
