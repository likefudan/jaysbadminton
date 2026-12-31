import { Oops } from "../../ui/Oops";
import { Together } from "../../Together";
import { Chevron, type HomeMe, useGroups } from "./common";
import { useState } from "preact/hooks";
import { useApi } from "../../hooks";
import { appSignOut, capApp } from "../../native";
import { t } from "../../lang";
import { endSignIn, signOutGoogle } from "../../GoogleAccount";
import { RallyInstallRow } from "../../Install";
import { useSponsor } from "../../site";
import { Screen, type TabsAt } from "../RallyLook";
import { ask } from "../../ask";
import { api } from "../../api";
import { DeleteAccountForm } from "../../Privacy";
import { AvatarForm } from "../../Avatar";
import { Panel } from "../../Panel";
import type { MeResponse } from "../../../shared/types";
import { Arrow } from "../Today";
import { SportHeat } from "../../SportMe";
import { SignInsRow } from "./SignIns";
import { ScoreTool } from "../../heavy";
import { FeedbackForm } from "./feedback";
import { MyGroups, useYears, yearAsks } from "./mine";
import { MyYear } from "./numbers";
import { sportUi } from "../../sport";
import { todayIs } from "./sport";

/** 我的: the account, one's groups, and what is set once for Rally and every group. */
export function Me(props: { me: HomeMe; tabs: TabsAt }) {
  const { me } = props;
  // A group made of it: the application is done with, and one may apply for another.
  const a = me.application?.status === "approved" && me.application.used ? null : me.application;
  const sponsor = useSponsor();
  const [about, setAbout] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  async function leave(everywhere = false) {
    if (everywhere && !(await ask(t("在所有设备上退出登录？每台手机和电脑都要重新登录。")))) return;
    setBusy(true);
    setError(undefined);
    try {
      // Rally keeps a sign-in of its own, ended with this one: one sign-in, one sign-out.
      await signOutGoogle(everywhere, me.rally);
      // The app signs out as a whole: every group, and its pass is refused from then on.
      if (capApp()) return await appSignOut();
      location.replace(me.rally ? "/" : "/groups");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }
  const home = useGroups(me.rally);
  const joined = home.state === "ok" ? home.data.groups : [];
  const mine = joined.filter((g) => !g.member.pending);
  const years = useYears(joined);
  const days = Object.values(years).flatMap((y) => y.activity);
  // 头像 is the account's, one for every group (Ke Li 2026-12-24); changed here or in any group.
  const [pic, reloadPic] = useApi<Pick<MeResponse, "avatar" | "avatarMode" | "googlePicture">>("/api/groups/avatar");
  const [facing, setFacing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [feedback, setFeedback] = useState(false);
  const [scoring, setScoring] = useState(false);
  const face = pic.state === "ok" ? pic.data.avatar : null;
  return (
    <Screen title={t("我的")} tabs={props.tabs} bare>
      <Together paths={yearAsks(joined)} known={home.state !== "loading" && pic.state !== "loading"}>
        <MyYear
          me={me}
          face={face}
          onFace={pic.state === "ok" && mine.length > 0 ? () => setFacing(true) : undefined}
          groups={joined}
          years={years}
          today={todayIs()}
        />
        {facing && pic.state === "ok" && (
          <Panel title={t("头像")} label={t("头像")} onClose={() => setFacing(false)}>
            <AvatarForm base="/api/groups" me={pic.data} onDone={reloadPic} />
          </Panel>
        )}
        {/* What adds up across one's groups is on the card above, then the groups themselves, on the first
          screen (Ke Li 2026-12-28): what differs from group to group (昵称, its own numbers and badges)
          is that group's own 我的. */}
        {home.state === "ok" && <MyGroups groups={joined} left={home.data.left} application={a} />}
        {/* 出勤 of every group on one map (Ke Li 2026-12-28): a day is a day, whichever group it was with,
          and the weeks in a row run across groups. Each group's own map stays on its own 我的. */}
        {sportUi() && days.length > 0 && (
          <div class="sp-me-cards">
            <SportHeat
              activity={days}
              today={todayIs()}
              title={t("出勤")}
              tag={mine.length > 1 ? t("所有群") : undefined}
              href="/groups/past?from=me"
            />
          </div>
        )}
        {/* What was spent, of every group at once (Ke Li 2026-12-28): no group to go into first. 历史活动 is
          the last row of 活动, its main way in, and the map above leads there too, so it has no row here. */}
        {mine.length > 0 && (
          <section class="card rs-own ph-entry">
            <div class="sp-rows">
              <a class="rs-row ph-row" href="/groups/spend">
                <span class="rs-x">
                  <strong>{t("我的花费")}</strong>
                </span>
                <Arrow />
              </a>
            </div>
          </section>
        )}
        {/* 小工具 (Ke Li 2026-12-30): what is handy at the court, whether one is in a group or not. */}
        <section class="card rs-own">
          <h2>{t("小工具")}</h2>
          <div class="hub-rows">
            <button type="button" class="menu-row" onClick={() => setScoring(true)}>
              <span>
                <strong>{t("计分板")}</strong>
                <small>{t("点左边或右边加一分，正着倒着都能看")}</small>
              </span>
              <Chevron />
            </button>
          </div>
        </section>
        {/* No 设置 or 账号 over these two cards (Ke Li 2026-12-29): the rows say what they are. */}
        <section class="card">
          <div class="hub-rows">
            <RallyInstallRow />
            {/* In the app too (Ke Li 2026-12-29): the page asks the phone itself there (Push.tsx useSitePush). */}
            <a class="menu-row" href="/groups/push">
              <span>
                <strong>{t("推送通知")}</strong>
              </span>
              <Chevron />
            </a>
            <a class="menu-row" href="/groups/looks">
              <span>
                <strong>{t("外观")}</strong>
              </span>
              <Chevron />
            </a>
            {/* 问题反馈 (Ke Li 2026-12-29): to the site maintainer, with the device's own words if they
              choose. The 设备信息 page (/device) stays for a browser the app doesn't run in. */}
            <button type="button" class="menu-row" onClick={() => setFeedback(true)}>
              <span>
                <strong>{t("问题反馈")}</strong>
              </span>
              <Chevron />
            </button>
            {/* What each group's pages had at their foot, once for all of them (Ke Li 2026-12-24), folded
              into one row: the page was near three screens long (Ke Li 2026-12-28). 语言 is at the top
              right of every page, so it has no row here. */}
            <div class={about ? "hub-pick open" : "hub-pick"}>
              <button type="button" class="menu-row" aria-expanded={about} onClick={() => setAbout(!about)}>
                <span>
                  <strong>{t("关于")}</strong>
                </span>
                <span class="hub-now">
                  {t("条款和隐私政策")}
                  <Chevron />
                </span>
              </button>
              {about && (
                <>
                  <a class="menu-row hub-choice" href="/terms">
                    <span>
                      <strong>{t("使用条款")}</strong>
                    </span>
                    <Chevron />
                  </a>
                  <a class="menu-row hub-choice" href="/owner-terms">
                    <span>
                      <strong>{t("群主条款")}</strong>
                    </span>
                    <Chevron />
                  </a>
                  <a class="menu-row hub-choice" href="/privacy">
                    <span>
                      <strong>{t("隐私政策")}</strong>
                    </span>
                    <Chevron />
                  </a>
                  {sponsor &&
                    (sponsor.url ? (
                      <a class="menu-row hub-choice" href={sponsor.url} target="_blank" rel="noopener">
                        <span>
                          <strong>{t("AI 服务赞助")}</strong>
                        </span>
                        <span class="hub-now">♥ {sponsor.name}</span>
                      </a>
                    ) : (
                      <div class="menu-row hub-choice">
                        <span>
                          <strong>{t("AI 服务赞助")}</strong>
                        </span>
                        <span class="hub-now">♥ {sponsor.name}</span>
                      </div>
                    ))}
                </>
              )}
            </div>
          </div>
        </section>
        <section class="card rm-account">
          <Oops error={error} />
          <SignInsRow me={me} />
          <button type="button" class="button secondary block" disabled={busy} onClick={() => leave()}>
            {t("退出登录")}
          </button>
          <button type="button" class="link-button" disabled={busy} onClick={() => leave(true)}>
            {t("退出所有设备")}
          </button>
        </section>
        {/* The whole account, in the app and on the web alike (App Store 5.1.1(v)). A card of its own, the
          last on the page and clear of 退出登录, which it sat right under (Ke Li 2026-12-28). */}
        <section class="card rm-delete">
          <button type="button" class="menu-row" disabled={busy} onClick={() => setDeleting(true)}>
            <span>
              <strong>{t("删除账号")}</strong>
              <small>{t("账号和你在每个群的资料都会删掉，不能恢复")}</small>
            </span>
            <Chevron />
          </button>
        </section>
        {feedback && (
          <Panel title={t("问题反馈")} label={t("问题反馈")} onClose={() => setFeedback(false)}>
            <FeedbackForm email={me.email} close={() => setFeedback(false)} />
          </Panel>
        )}
        {scoring && <ScoreTool onClose={() => setScoring(false)} />}
        {deleting && (
          <Panel title={t("删除账号")} label={t("删除账号")} onClose={() => setDeleting(false)}>
            <section class="card">
              <DeleteAccountForm
                what={t(
                  "删除后，你的 Rally约球 账号和建群申请，以及你在每个群里的登录、名字、头像、邮箱、昵称、卡路里、点赞和自付费用记录都会删掉，不能恢复。以前活动的名单和账单会留着，但只显示为「已删除成员」。你是群主的群，要先把群主转交给别人；还有没付清的费用，要先付清。",
                )}
                remove={() => api("/api/groups/account/delete", { confirm: true })}
                after={() => (capApp() ? appSignOut() : location.replace(me.rally ? "/" : "/groups"))}
                signOut={() => endSignIn(true, me.rally)}
                close={() => setDeleting(false)}
              />
            </section>
          </Panel>
        )}
      </Together>
    </Screen>
  );
}

// ---- The new look (运动风): 方案 A, which Ke Li picked 2026-12-24 ----
