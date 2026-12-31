import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import { siteCardText, type CardText } from "../shared/shareCard";
import type { EventSummary } from "../shared/types";
import { CalendarButton, canAddToCalendar } from "./Calendar";
import { loadShareCard, shareCardNow, warmShareCard } from "./heavy";
import { useMemberSession } from "./hooks";
import { t } from "./i18n";
import { Panel } from "./Panel";
import { shareSite, useJoinPage } from "./site";

type ShareMod = NonNullable<ReturnType<typeof shareCardNow>>;

/**
 * One Panel from the first tap: opens immediately with 「正在生成…」 while ShareCard's chunk downloads
 * (or shows the body at once once idle warming has brought it in), and shows the error inside the sheet
 * if offline instead of reloading the page.
 */
function SharePanel(props: { title: string; onClose: () => void; body: (m: ShareMod) => ComponentChildren }) {
  const [mod, setMod] = useState<ShareMod | null>(shareCardNow);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (mod) return;
    let alive = true;
    loadShareCard().then(
      (m) => alive && setMod(m),
      () => alive && setFailed(true),
    );
    return () => {
      alive = false;
    };
  }, [mod]);
  return (
    <Panel title={props.title} label={props.title} onClose={props.onClose}>
      {mod ? (
        props.body(mod)
      ) : failed ? (
        <p class="muted">{t("名片生成失败，请刷新后再试。")}</p>
      ) : (
        <p class="muted">{t("正在生成…")}</p>
      )}
    </Panel>
  );
}

/** The iOS share icon: a box with an arrow up. */
export function ShareGlyph() {
  return (
    <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true">
      <path d="M8.5 9.5H7a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-1.5" />
      <path d="M12 15V3" />
      <path d="M8.5 6.5 12 3l3.5 3.5" />
    </svg>
  );
}

/** 分享 (the share icon and the word) that opens the 分享名片: an image to long-press and save or forward. */
export function ShareCardButton(props: { text: CardText }) {
  const [open, setOpen] = useState(false);
  useEffect(warmShareCard, []);
  return (
    <>
      <button class="share-site" type="button" onClick={() => setOpen(true)}>
        <ShareGlyph />
        {t("分享")}
      </button>
      {open && (
        <SharePanel
          title={t("分享")}
          onClose={() => setOpen(false)}
          body={(m) => <m.ShareCardBody text={props.text} />}
        />
      )}
    </>
  );
}

/**
 * 分享 of the group itself, at the bottom of its pages. One of a website's groups is joined only with
 * an invite code (Ke Li 2026-12-26), so there the picture is the invitation: today's code, and a QR code
 * of the join address with the code in it, the same as Rally's 邀请 gives. For its members only, as
 * nobody else has a code to give. On a website of one group, as before: the group's own address.
 */
export function GroupShareButton() {
  const [open, setOpen] = useState(false);
  const invited = !!useJoinPage();
  const member = useMemberSession();
  useEffect(() => {
    if (!invited || member === "member") warmShareCard();
  }, [invited, member]);
  if (!invited) return <ShareCardButton text={siteCardText(shareSite(), t)} />;
  if (member !== "member") return null;
  return (
    <>
      <button class="share-site" type="button" onClick={() => setOpen(true)}>
        <ShareGlyph />
        {t("邀请朋友加入")}
      </button>
      {open && <SharePanel title={t("邀请朋友加入")} onClose={() => setOpen(false)} body={(m) => <m.InviteBody />} />}
    </>
  );
}

/**
 * The top right corner of an event card with a coloured top: 加入日历 as a calendar icon (when
 * `calendar` allows and the event is still ahead), then 分享名片 as the share icon.
 */
export function CardCornerIcons(props: { e: EventSummary; calendar: boolean }) {
  const calendar = props.calendar && canAddToCalendar(props.e);
  if (!calendar && props.e.status !== "open") return null;
  return (
    <span class="corner-icons">
      {calendar && <CalendarButton e={props.e} icon />}
      <ShareIconButton e={props.e} />
    </span>
  );
}

/** 分享 as the iOS share icon (a box with an arrow up), in the top corner of an open event's card. */
export function ShareIconButton(props: { e: EventSummary }) {
  const [open, setOpen] = useState(false);
  const shown = props.e.status === "open";
  useEffect(() => {
    if (shown) warmShareCard();
  }, [shown]);
  if (!shown) return null;
  return (
    <>
      <button class="share-icon" type="button" aria-label={t("分享")} title={t("分享")} onClick={() => setOpen(true)}>
        <ShareGlyph />
      </button>
      {open && (
        <SharePanel title={t("分享")} onClose={() => setOpen(false)} body={(m) => <m.EventShareBody e={props.e} />} />
      )}
    </>
  );
}
