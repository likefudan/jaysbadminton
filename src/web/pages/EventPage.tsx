import { useEffect, useState } from "preact/hooks";
import type { MyEventResponse, PublicEvent } from "../../shared/types";
import { go, herePath } from "../base";
import { fmtDate, t, tx } from "../i18n";
import { Card, Load, Page } from "../components";
import { EventHero, FeeLine, mapLink, publicStatus } from "../events";
import { useApi, useMemberSession } from "../hooks";
import { useJoinPage } from "../site";
import { eventSeen } from "../seen";
import { sportUi } from "../sport";
import { inWeChat, WeChatSheet } from "../WeChat";
import { CardCornerIcons } from "../ShareCard";
import { useOwnMark } from "../groupMark";
import { siteZone } from "../zone";
import { EventBlock, dayAt } from "./EventBlock";
import { SignupCard } from "./Member";

/**
 * The page shared in the WeChat group: when, where and how many, never who. A member signed in
 * with Google sees their own card instead: the full roster, their sign-up and their bill.
 */
export function EventPage(props: { code?: string }) {
  const [ev] = useApi<PublicEvent>(`/api/public/events/${props.code}`);
  const member = useMemberSession();
  // For the event's 「系统」 card: this page opened, and (Shown, below) the event was then drawn.
  useEffect(() => {
    if (props.code) eventSeen(props.code, "opened");
  }, [props.code]);
  // One of a website's groups shows its events to its members only: to anyone else the answer is that
  // there is none, and the page says how to get in instead of only that.
  const join = useJoinPage();
  if (ev.state === "error" && ev.code === "event_not_found" && join && member !== "member")
    return member === "loading" ? null : <MembersOnly member={member} join={join} />;
  // Who is looking comes first: a member would see 报名 on the public card turn into their own.
  return (
    <Load result={member === "loading" ? { state: "loading" } : ev}>
      {(e) => (
        <Page title={e.title || fmtDate(e.date, false)} eyebrow={`${e.date.slice(0, 4)} · ${t("羽毛球活动")}`}>
          <Shown code={props.code} />
          {member === "member" ? (
            <MemberView e={e} />
          ) : (
            <>
              <PublicCard e={e} />
              {member === "pending" && <p class="muted small">{t("你的入群申请正在等待审核，通过后就能报名。")}</p>}
            </>
          )}
          {/* The new look has the back button and the tab bar for this (and under /g/<slug> the links'
              addresses differ, so they are left out here, not hidden by their address). */}
          {!sportUi() && (
            <>
              {(member === "member" || member === "pending") && (
                <a class="button block" href="/me">
                  {t("我的活动")}
                </a>
              )}
              <a class="button secondary block" href="/">
                {t("所有活动")}
              </a>
            </>
          )}
        </Page>
      )}
    </Load>
  );
}

/** Drawn with the event: its effect runs only once the page around it is on the screen. */
function Shown(props: { code?: string }) {
  useEffect(() => {
    if (props.code) eventSeen(props.code, "shown");
  }, [props.code]);
  return null;
}

/**
 * An event's address opened by someone the group does not show it to: a member who is not signed in
 * on this browser (a link tapped in WeChat) signs in and comes back to this event; whoever waits for
 * the review is told so; anyone else is shown the way to join, which is an invite code.
 */
function MembersOnly(props: { member: "none" | "pending"; join: string }) {
  const [session] = useApi<{ signedIn: boolean }>("/api/auth/session");
  const [steps, setSteps] = useState(false);
  const signedIn = session.state === "ok" && session.data.signedIn;
  return (
    <Page title={t("羽毛球活动")}>
      <Card>
        {props.member === "pending" ? (
          <p>{t("你的入群申请正在等待审核，通过后就能看到这场活动。")}</p>
        ) : signedIn ? (
          <>
            <p>{t("这场活动只有群成员能看到，你现在登录的账号还不是成员。")}</p>
            <p class="muted">{t("加入这个群需要邀请码或二维码，请向群里的朋友要一个。")}</p>
            <a class="button block" href={props.join} rel="external">
              {t("用邀请码加群")}
            </a>
          </>
        ) : (
          <>
            <p>{t("这场活动只有群成员能看到。已经是成员的话，登录后就能查看和报名。")}</p>
            <button
              type="button"
              class="button block"
              // WeChat can't do Google sign-in: the button shows how to get to the browser instead.
              onClick={() =>
                inWeChat() ? setSteps(true) : go(`/api/auth/google?next=${encodeURIComponent(herePath())}`)
              }
            >
              {t("使用 Google 登录")}
            </button>
            <p class="muted small">{t("还不是成员？加群需要邀请码或二维码，请向群里的朋友要一个。")}</p>
          </>
        )}
      </Card>
      {steps && <WeChatSheet onClose={() => setSteps(false)} />}
    </Page>
  );
}

/**
 * The event as it appears on the member's own page, past ones included (who came, their bill and
 * whether it is paid), and ones they are not on (你没有报名); the public card only for a cancelled one.
 */
function MemberView(props: { e: PublicEvent }) {
  const [res, reload] = useApi<MyEventResponse>(`/api/m/session/events/${props.e.id}`);
  const mine = res.state === "ok" ? res.data.event : null;
  if (res.state === "loading") return null;
  if (res.state === "ok" && mine) return <SignupCard base="/api/m/session" e={mine} onChange={reload} />;
  return <PublicCard e={props.e} />;
}

/** The event in the same card as 我的活动 (coloured top, date, place), with only what anyone may see. */
function PublicCard(props: { e: PublicEvent }) {
  const e = props.e;
  const mark = useOwnMark();
  return (
    <section class={`card ev-card tone-${e.status === "open" ? "soft" : "plain"}`}>
      {sportUi() ? (
        <EventBlock
          e={{ ...e, deadlineAt: e.status === "open" && !e.noDeadline ? e.deadlineAt : undefined }}
          today={dayAt(siteZone())}
          chip={{ label: publicStatus(e.status)?.label ?? t("已截止") }}
          group={mark}
          corner={<CardCornerIcons e={e} calendar />}
        />
      ) : (
        <div class="ev-head">
          <EventHero e={e} status={publicStatus(e.status)} action={<CardCornerIcons e={e} calendar />} />
        </div>
      )}
      <div class="ev-main">
        {e.address && !sportUi() && (
          <a class="ev-meta address" href={mapLink(e.address)} target="_blank" rel="noreferrer">
            {e.address} ↗
          </a>
        )}
        <FeeLine e={e} />
        {e.notes?.trim() && <div class="ev-meta event-notes">{e.notes}</div>}
        {!sportUi() && <div class="ev-meta">{tx("{n} 人已报名", { n: <b>{e.headcount}</b> })}</div>}
      </div>
    </section>
  );
}
