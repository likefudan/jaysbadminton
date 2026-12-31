import { useState } from "preact/hooks";
import { siteCardText, type CardText } from "../shared/shareCard";
import type { EventSummary } from "../shared/types";
import { CalendarButton, canAddToCalendar } from "./Calendar";
import { EventShareSheet, InviteSheet, ShareCardSheet } from "./heavy";
import { useMemberSession } from "./hooks";
import { t } from "./i18n";
import { shareSite, useJoinPage } from "./site";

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
  return (
    <>
      <button class="share-site" type="button" onClick={() => setOpen(true)}>
        <ShareGlyph />
        {t("分享")}
      </button>
      {open && <ShareCardSheet {...props} onClose={() => setOpen(false)} />}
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
  if (!invited) return <ShareCardButton text={siteCardText(shareSite(), t)} />;
  if (member !== "member") return null;
  return (
    <>
      <button class="share-site" type="button" onClick={() => setOpen(true)}>
        <ShareGlyph />
        {t("邀请朋友加入")}
      </button>
      {open && <InviteSheet onClose={() => setOpen(false)} />}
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
  if (props.e.status !== "open") return null;
  return (
    <>
      <button class="share-icon" type="button" aria-label={t("分享")} title={t("分享")} onClick={() => setOpen(true)}>
        <ShareGlyph />
      </button>
      {open && <EventShareSheet e={props.e} onClose={() => setOpen(false)} />}
    </>
  );
}
