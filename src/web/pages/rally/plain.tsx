import { Together } from "../../Together";
import { useState } from "preact/hooks";
import { NewEvent } from "./Run";
import { type HomeMe, More, Status, at, byTime, elsewhere, md, named, useGroups, weekday, Partial } from "./common";
import { t } from "../../lang";
import { InstallPrompt } from "../../Install";
import { SitePushPrompt, offerKnown } from "../../Push";
import { Screen, type TabsAt, Wait } from "../RallyLook";

/** 活动: a card an event of any group, the date large, 报名 / 查看 in the corner. */
export function Events(props: { me: HomeMe; tabs: TabsAt }) {
  const found = useGroups(props.me.rally);
  const [offered, setOffered] = useState(() => offerKnown());
  return (
    <Screen title={t("活动")} tabs={props.tabs} bare>
      {/* Rally is the app to add to a home screen, with every group in it (Ke Li 2026-12-24). */}
      <InstallPrompt rally />
      <SitePushPrompt onKnown={() => setOffered(true)} />
      <Wait result={found}>
        {({ groups, partial, more }) => {
          const events = groups
            .filter((g) => !g.member.pending)
            .flatMap((g) => g.events.filter((e) => !e.played).map((e) => ({ g, e })))
            .sort((a, b) => byTime(a.e, b.e));
          return (
            <Together paths={[]} known={offered}>
              {partial && <Partial />}
              {!!more && <More n={more} />}
              <NewEvent groups={groups} />
              <h2 class="section-title">{t("近期活动")}</h2>
              {events.length ? (
                events.map(({ g, e }) => (
                  <a
                    key={g.home + e.code}
                    class="card hub-ev"
                    style={{ "--g": g.color }}
                    href={at(g, `/e/${e.code}`)}
                    rel="external"
                  >
                    <span class="hub-grp">
                      <i class="hub-dot" />
                      {named(g.name)}
                    </span>
                    <span class="hub-date">
                      {md(e.date)}
                      <small>
                        {weekday(e.date)} {e.startTime}–{e.endTime}
                        {elsewhere(e)}
                      </small>
                    </span>
                    <span class="hub-what">
                      {e.title || e.location}
                      {e.title && e.location && <small> · {e.location}</small>}
                    </span>
                    <span class="hub-foot">
                      <Status e={e} />
                      <span class="hub-chip">{t("{n} 人已报名", { n: e.headcount })}</span>
                      <span class="button hub-cta">{e.signedUp || e.status !== "open" ? t("查看") : t("报名")}</span>
                    </span>
                  </a>
                ))
              ) : partial ? null : (
                <section class="card">
                  <p class="muted">{t("最近没有活动。")}</p>
                </section>
              )}
            </Together>
          );
        }}
      </Wait>
    </Screen>
  );
}
