import { Chevron, type HomeMe, useGroups } from "./common";
import { useState } from "preact/hooks";
import { useApi } from "../../hooks";
import { appSignOut, capApp } from "../../native";
import { useLangChoice } from "../../i18n";
import { LANGS, type LangChoice, SYSTEM, t } from "../../lang";
import { pickLang } from "../../LangSwitch";
import { endSignIn, signOutGoogle } from "../../GoogleAccount";
import { RallyInstallRow } from "../../Install";
import { useSponsor } from "../../site";
import { Oops, Screen, type TabsAt } from "../RallyLook";
import { ask } from "../../ask";
import { api } from "../../api";
import { DeleteAccountForm } from "../../Privacy";
import { AvatarForm } from "../../Avatar";
import { Panel } from "../../Panel";
import type { MeResponse } from "../../../shared/types";
import { Arrow } from "../Today";
import { SportHeat } from "../../SportMe";
import { go } from "../../base";
import { SignInsRow } from "./SignIns";
import { MyGroups, useYears } from "./mine";
import { MyYear } from "./numbers";
import { PastRow } from "./past";
import { setSportUi, sportUi } from "../../sport";
import { todayIs } from "./sport";

/** The tick beside the choice that holds. */
const Picked = () => (
  <svg
    class="hub-tick"
    viewBox="0 0 24 24"
    width="20"
    height="20"
    fill="none"
    stroke="currentColor"
    stroke-width="2.6"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </svg>
);

/** 我的: the account, one's groups, and what is set once for Rally and every group. */
export function Me(props: { me: HomeMe; tabs: TabsAt }) {
  const { me } = props;
  // A group made of it: the application is done with, and one may apply for another.
  const a = me.application?.status === "approved" && me.application.used ? null : me.application;
  const lang = useLangChoice();
  const sponsor = useSponsor();
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  function pick(id: LangChoice) {
    pickLang(id, me.rally);
    setPicking(false);
  }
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
  const face = pic.state === "ok" ? pic.data.avatar : null;
  return (
    <Screen title={t("我的")} tabs={props.tabs} bare>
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
          <p class="muted small">{t("头像在所有群通用，换了以后每个群一起变。")}</p>
          <AvatarForm base="/api/groups" me={pic.data} onDone={reloadPic} />
        </Panel>
      )}
      {/* 出勤 of every group on one map (Ke Li 2026-12-28): a day is a day, whichever group it was with,
          and the weeks in a row run across groups. Each group's own map stays on its own 我的. */}
      {sportUi() && days.length > 0 && (
        <div class="sp-me-cards">
          <SportHeat
            activity={days}
            today={todayIs()}
            title={t("出勤")}
            tag={mine.length > 1 ? t("所有群") : undefined}
            onOpen={() => go("/groups/past?from=me")}
          />
        </div>
      )}
      {/* What is over, of every group at once (Ke Li 2026-12-28): no group to go into first. */}
      {mine.length > 0 && (
        <section class="card rs-own ph-entry">
          <div class="sp-rows">
            <PastRow from="me" />
            <a class="rs-row ph-row" href="/groups/spend">
              <span class="rs-x">
                <strong>{t("我的花费")}</strong>
              </span>
              <Arrow />
            </a>
          </div>
        </section>
      )}
      {/* What adds up across one's groups is on the card above, then the groups themselves: what
          differs from group to group (昵称, its own numbers and badges) is that group's own 我的. */}
      {home.state === "ok" && <MyGroups groups={joined} left={home.data.left} application={a} />}
      <section class="card">
        <h2>{t("设置")}</h2>
        <div class="hub-rows">
          <RallyInstallRow />
          {/* The app's notifications are the phone's own, turned on in each group's 我的. */}
          {!capApp() && (
            <a class="menu-row" href="/groups/push">
              <span>
                <strong>{t("推送通知")}</strong>
              </span>
              <Chevron />
            </a>
          )}
          <a class="menu-row" href="/groups/looks">
            <span>
              <strong>{t("外观")}</strong>
            </span>
            <Chevron />
          </a>
          <div class={picking ? "hub-pick open" : "hub-pick"}>
            <button type="button" class="menu-row" aria-expanded={picking} onClick={() => setPicking(!picking)}>
              <span>
                <strong>{t("语言")}</strong>
              </span>
              <span class="hub-now">
                {LANGS.find((l) => l.id === lang)?.name ?? t("跟随系统")}
                <Chevron />
              </span>
            </button>
            {picking &&
              [{ id: SYSTEM, name: t("跟随系统") } as const, ...LANGS].map((l) => (
                <button
                  key={l.id}
                  type="button"
                  class="menu-row hub-choice"
                  lang={l.id === SYSTEM ? undefined : l.id}
                  aria-current={l.id === lang ? "true" : undefined}
                  onClick={() => pick(l.id)}
                >
                  <span>{l.name}</span>
                  {l.id === lang && <Picked />}
                </button>
              ))}
          </div>
          {/* Was a row of each group's 我的; it is the whole app's (Ke Li 2026-12-28). */}
          <button type="button" class="menu-row" onClick={() => setSportUi(!sportUi())}>
            <span>
              <strong>{t("新界面")}</strong>
            </span>
            <span class="hub-now">
              {sportUi() ? t("已开启") : t("未开启")}
              <Chevron />
            </span>
          </button>
        </div>
      </section>
      {/* What each group's pages had at their foot, once for all of them (Ke Li 2026-12-24). */}
      <section class="card">
        <h2>{t("关于")}</h2>
        <div class="hub-rows">
          <a class="menu-row" href="/terms">
            <span>
              <strong>{t("使用条款")}</strong>
            </span>
            <Chevron />
          </a>
          <a class="menu-row" href="/owner-terms">
            <span>
              <strong>{t("群主条款")}</strong>
            </span>
            <Chevron />
          </a>
          <a class="menu-row" href="/privacy">
            <span>
              <strong>{t("隐私政策")}</strong>
            </span>
            <Chevron />
          </a>
          {sponsor &&
            (sponsor.url ? (
              <a class="menu-row" href={sponsor.url} target="_blank" rel="noopener">
                <span>
                  <strong>{t("AI 服务赞助")}</strong>
                </span>
                <span class="hub-now">♥ {sponsor.name}</span>
              </a>
            ) : (
              <div class="menu-row">
                <span>
                  <strong>{t("AI 服务赞助")}</strong>
                </span>
                <span class="hub-now">♥ {sponsor.name}</span>
              </div>
            ))}
        </div>
      </section>
      <section class="card">
        <h2>{t("账号")}</h2>
        <Oops error={error} />
        <SignInsRow me={me} />
        <button type="button" class="button secondary block" disabled={busy} onClick={() => leave()}>
          {t("退出登录")}
        </button>
        <button type="button" class="link-button" disabled={busy} onClick={() => leave(true)}>
          {t("退出所有设备")}
        </button>
        {/* The whole account, in the app and on the web alike (App Store 5.1.1(v)). */}
        <button type="button" class="link-button" disabled={busy} onClick={() => setDeleting(true)}>
          {t("删除账号")}
        </button>
      </section>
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
    </Screen>
  );
}

// ---- The new look (运动风): 方案 A, which Ke Li picked 2026-12-24 ----
