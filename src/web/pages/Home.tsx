import type { EventSummary, HomeResponse } from "../../shared/types";
import { Empty, Load, Page } from "../components";
import { CourtsLine, EventHero } from "../events";
import { useApi, useMemberSession } from "../hooks";
import { useSiteTitle, joinPage } from "../site";
import { GroupShareButton } from "../shareTrigger";
import { Leaders } from "../Boards";
import { t, tx } from "../i18n";
import { Today } from "./Today";
import { Row } from "./SportEvents";
import { clock } from "../Stay";

/** An event as one big card; 报名 (or 查看 once they're on it) sits in its corner. */
function NextEvent(props: {
  e: EventSummary;
  /** The button's label; null for none (signed out: 登录 / 注册 goes on the page once, not on the card). */
  cta: string | null;
  /** Where the button goes: 我的活动 (or sign-in) by default; the event's own page for a member. */
  ctaHref?: string;
  mine?: { cls: string; label: string } | null;
  /** 预定场地, for a member on it. */
  courts?: number[];
  /** Coral (the default), light or plain: see toneFor. */
  tone?: "hero" | "soft" | "plain";
}) {
  const e = props.e;
  const status =
    props.mine ?? (e.status === "open" ? { cls: "open", label: t("报名中") } : { cls: "closed", label: t("已截止") });
  return (
    <section class={`next-card tone-${props.tone ?? "hero"}`}>
      <a class="next-event" href={`/e/${e.code}`}>
        <EventHero e={e} status={status}>
          <span class="next-count">
            <span>{tx("{n} 人已报名", { n: <b>{e.headcount}</b> })}</span>
          </span>
          {props.courts && props.courts.length > 0 && <CourtsLine courts={props.courts} />}
        </EventHero>
      </a>
      {props.cta !== null && (
        <a class="next-cta" href={props.ctaHref ?? "/me"}>
          {props.cta}
          <span aria-hidden="true"> →</span>
        </a>
      )}
    </section>
  );
}

/** 排行榜 and 分享: the bottom of the public home page. */
function BoardAndPast(props: { data: HomeResponse }) {
  const data = props.data;
  return (
    <>
      {data.leaderboard && <Leaders board={data.leaderboard} />}
      <GroupShareButton />
    </>
  );
}

/**
 * The home page. A signed-in member gets 我的活动 here (Ke Li 2026-11-12, option A: the two pages
 * showed the same cards); everyone else the public page.
 */
export function Home() {
  const member = useMemberSession();
  const title = useSiteTitle();
  if (member === "loading") return <Page title={title}>{null}</Page>;
  // A member's first tab is 今天; 我的活动 is the 活动 tab, at /me.
  if (member === "member") return <Today />;
  return <PublicHome pending={member === "pending"} />;
}

function PublicHome(props: { pending: boolean }) {
  const [home] = useApi<HomeResponse>("/api/public/home");
  const cta = t("报名");
  return (
    <Page title={useSiteTitle()}>
      <Load result={home}>
        {(data) => {
          const next = data.currentEvents.find((e) => e.status === "open") ?? data.currentEvents[0];
          const others = data.currentEvents.filter((e) => e !== next);
          const open = others.filter((e) => e.status === "open");
          return (
            <>
              {next ? (
                // Signed out: nothing on the card, 登录 / 注册 is in the top bar (Ke Li).
                <NextEvent e={next} cta={props.pending ? cta : null} />
              ) : (
                <>
                  {props.pending && (
                    <a class="button block" href="/me">
                      {cta}
                    </a>
                  )}
                  <Empty>
                    {/* One of a website's groups shows its events to its members only (Ke Li 2026-12-26). */}
                    {!joinPage()
                      ? t("暂时没有活动")
                      : props.pending
                        ? t("审核通过后就能看到群里的活动。")
                        : t("群里的活动只有成员能看到，请先登录。")}
                  </Empty>
                </>
              )}
              {/* As the member list's rows; what is closed or over is not a visitor's business (12/25). */}
              {open.length > 0 && (
                <>
                  <h2 class="sp-sec">{t("可以报名")}</h2>
                  <div class="sp-rows">
                    {open.map((e) => (
                      <Row
                        key={e.id}
                        e={e}
                        line={
                          <>
                            {clock(e.startTime)}
                            {e.title && ` · ${e.location}`} · {t("{n} 人", { n: e.headcount })}
                          </>
                        }
                        tag={<span class="sp-tag ok">{t("报名中")}</span>}
                      />
                    ))}
                  </div>
                </>
              )}
              <BoardAndPast data={data} />
            </>
          );
        }}
      </Load>
    </Page>
  );
}
