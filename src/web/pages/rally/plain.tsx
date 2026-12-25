import {
  Chevron,
  type HomeMe,
  More,
  ROLES,
  Status,
  at,
  byTime,
  elsewhere,
  enter,
  initial,
  md,
  money,
  named,
  useGroups,
  weekday,
  Partial,
} from "./common";
import { capApp, openAppJoin } from "../../native";
import { t } from "../../lang";
import { InstallPrompt } from "../../Install";
import { SitePushPrompt } from "../../Push";
import { Screen, type TabsAt, Wait } from "../RallyLook";

/** 我的群: each group a row, with its next event, what is owed, and 管理 for those who run it. */
export function MyGroups(props: { me: HomeMe; tabs: TabsAt }) {
  const found = useGroups(props.me.rally);
  return (
    <Screen title={t("群组")} tabs={props.tabs} bare>
      {/* Rally is the app to add to a home screen, with every group in it (Ke Li 2026-12-24). */}
      <InstallPrompt rally />
      <SitePushPrompt />
      <Wait result={found}>
        {({ groups, partial, more }) => {
          const bills = groups.filter((g) => g.member.unpaidCents > 0);
          return (
            <>
              {partial && <Partial />}
              {!!more && <More n={more} />}
              {groups.length ? (
                <section class="card">
                  <h2>{t("群组")}</h2>
                  <div class="hub-rows">
                    {groups.map((g) => {
                      const m = g.member;
                      const next = m.pending ? undefined : [...g.events].sort(byTime)[0];
                      const role = ROLES[m.role] ? t(ROLES[m.role]!) : "";
                      return (
                        <div key={g.home} class="hub-g" style={{ "--g": g.color }}>
                          <span class="hub-face">{initial(named(g.name))}</span>
                          <span class="hub-x">
                            <a class="hub-go" href={at(g, "/me")} rel="external" onClick={enter(g)}>
                              <strong>{named(g.name)}</strong>
                            </a>
                            {next ? (
                              <small>
                                <b>{md(next.date)}</b> {weekday(next.date)} {next.startTime}
                                {elsewhere(next)}
                              </small>
                            ) : (
                              <small>{m.pending ? t("已申请，等群主审核") : t("最近没有活动。")}</small>
                            )}
                            <small class="hub-who">{[m.name, role].filter(Boolean).join(" · ")}</small>
                            {(next || m.pending || m.unpaidCents > 0 || role) && (
                              <span class="hub-chips">
                                {next && <Status e={next} />}
                                {m.pending && <span class="hub-chip">{t("等待审核")}</span>}
                                {m.unpaidCents > 0 && <span class="hub-chip owe">${money(m.unpaidCents)}</span>}
                                {role && !m.pending && (
                                  <a class="hub-chip hub-mng" href={at(g, "/admin/google")} rel="external">
                                    {t("管理")}
                                  </a>
                                )}
                              </span>
                            )}
                          </span>
                          <Chevron />
                        </div>
                      );
                    })}
                  </div>
                </section>
              ) : partial ? null : (
                <section class="card">
                  <h2>{t("还没有找到你加入的群")}</h2>
                  <p class="muted">
                    {t("点「加群」填群号，或者扫群的二维码。用这个账号（{email}）加入以后，群和活动就会出现在这里。", {
                      email: props.me.email,
                    })}
                  </p>
                </section>
              )}
              {bills.length > 0 && (
                <section class="card">
                  <h2>{t("待付款")}</h2>
                  <div class="hub-rows">
                    {bills.map((g) => (
                      <a key={g.home} class="menu-row" href={at(g, "/me")} rel="external" onClick={enter(g)}>
                        <span>
                          <strong>${money(g.member.unpaidCents)}</strong>
                          <small>
                            {named(g.name)} · {t("待付款")}
                          </small>
                        </span>
                        <span class="hub-do">{t("去付款")}</span>
                      </a>
                    ))}
                  </div>
                </section>
              )}
              {/* Most come to play: the first page offers 加群, and starting a group is under 我的 (Ke Li 2026-12-24). */}
              <section class="card">
                <h2>{t("加群")}</h2>
                <p class="muted">{t("扫群的二维码，或者填群号。")}</p>
                <a
                  class="button block hub-add"
                  href="/groups/join"
                  onClick={(e) => {
                    // The app has its own page for it, with the phone's scanner.
                    if (!capApp()) return;
                    e.preventDefault();
                    openAppJoin();
                  }}
                >
                  {t("加群")}
                </a>
              </section>
            </>
          );
        }}
      </Wait>
    </Screen>
  );
}

/** 活动: a card an event of any group, the date large, 报名 / 查看 in the corner. */
export function Events(props: { me: HomeMe; tabs: TabsAt }) {
  const found = useGroups(props.me.rally);
  return (
    <Screen title={t("活动")} tabs={props.tabs} bare>
      <Wait result={found}>
        {({ groups, partial, more }) => {
          const events = groups
            .filter((g) => !g.member.pending)
            .flatMap((g) => g.events.map((e) => ({ g, e })))
            .sort((a, b) => byTime(a.e, b.e));
          return (
            <>
              {partial && <Partial />}
              {!!more && <More n={more} />}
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
            </>
          );
        }}
      </Wait>
    </Screen>
  );
}
