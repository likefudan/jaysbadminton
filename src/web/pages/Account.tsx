import { Oops } from "../ui/Oops";
import { Row } from "../ui/Row";
import { ask } from "../ask";
import { go } from "../base";
import { joinPage, useAutoJoin, useSiteTitle, useStaging } from "../site";
import { DeveloperLogin } from "../DeveloperTools";
import { useEffect, useState } from "preact/hooks";
import { useLocation } from "preact-iso";
import { arriving, sportUi } from "../sport";
import { checkMessage, checkNickname, checkUsername } from "../../shared/rules";
import { api } from "../api";
import { forgetOfflineData } from "../offline";
import { ApplicationFields } from "../ApplicationFields";
import { Card, Field, Load, Page, useAction } from "../components";
import { useApi } from "../hooks";
import { inWeChat, WeChatSheet } from "../WeChat";
import { Member, MemberBoardsPage, MemberProfilePage } from "./Member";
import { SportBoards } from "./SportBoards";
import { Today } from "./Today";
import { t, tk } from "../i18n";
import { AppleNoMatchCard, AppSignInCard, OtherGoogleCard } from "../AppShell";
import { appAccount, appProfile, appSignOut, capApp, rememberAppProfile } from "../native";
import { endSignIn } from "../GoogleAccount";

type Session = {
  enabled: boolean;
  signedIn: boolean;
  email: string | null;
  hasMember: boolean;
  pending: boolean;
  emailNotificationsEnabled?: boolean;
  /** Signed in with an Apple ID in the iPhone app that no member holds (yet). */
  apple?: boolean;
};
const ERRORS: Record<string, string> = {
  not_configured: tk("网站尚未启用 Google 登录。已有成员可以继续使用原专属链接。"),
  invalid_state: tk("登录请求已过期，请重新登录。"),
  cancelled: tk("你取消了 Google 登录，可以再试一次。"),
  failed: tk("Google 登录未完成，请重试。若持续失败，请联系群主。"),
};

/** Why the sign-in that just came back failed, if it did (signInPage in the Worker's googleAuth.ts). */
export function signInError(): string | undefined {
  const text = ERRORS[new URLSearchParams(window.location.search).get("error") ?? ""];
  return text && t(text);
}

export function Logout(props: { row?: boolean }) {
  const { busy, error, run } = useAction();
  // In an app signed in once for every group, signing out is of the app: every group with it.
  const [everywhere, setEverywhere] = useState(false);
  useEffect(() => {
    void appAccount().then((a) => setEverywhere(!!a));
  }, []);
  async function logout() {
    if (await run(() => endSignIn())) {
      await forgetOfflineData();
      if (everywhere) await appSignOut();
      else go("/login");
    }
  }
  // As the last row of a list (the new look's 我的): red words, no button.
  if (props.row)
    return (
      <>
        <Row bad here label={everywhere ? t("退出登录（所有群）") : t("退出登录")} disabled={busy} onClick={logout} />
        <Oops error={error} />
      </>
    );
  return (
    <>
      <button type="button" class="button secondary block" disabled={busy} onClick={logout}>
        {everywhere ? t("退出登录（所有群）") : t("退出登录")}
      </button>
      {error && <p class="error">{error}</p>}
    </>
  );
}

/** On a member's own link: binds their Google account, here, as this page opens without a sign-in. */
export function GoogleLink(props: { token: string }) {
  const [session, reload] = useApi<Session>("/api/auth/session");
  const { busy, error, run } = useAction();
  // WeChat can't do Google sign-in: how to get to Safari / the browser instead.
  const [steps, setSteps] = useState(false);
  const signIn = () =>
    inWeChat() ? setSteps(true) : go(`/api/auth/google?next=${encodeURIComponent(`/m/${props.token}/profile`)}`);
  async function link(email: string) {
    if (!(await ask(t("确认绑定 {email}？历史报名和账单会继续保留。", { email })))) return;
    if (await run(() => api("/api/auth/link", { token: props.token }))) go("/me");
  }
  const s = session.state === "ok" ? session.data : null;
  const email = s?.signedIn ? s.email : null;
  return (
    <Card title={t("下次直接用 Google 登录")}>
      <p>{t("绑定后可直接进入我的活动，原有报名和账单都会保留。")}</p>
      {s && !s.enabled ? (
        <>
          <p class="hint">
            {t("网站尚未启用 Google 绑定。你可以继续在这里报名和查看账单；开通后可自行绑定，无需群主审批。")}
          </p>
          <button type="button" class="button secondary block" onClick={reload}>
            {t("重新检查绑定是否可用")}
          </button>
        </>
      ) : (
        <>
          {email && <p class="muted small">{t("已登录：{email}", { email })}</p>}
          <button
            type="button"
            class="button secondary block"
            disabled={busy || !s}
            onClick={() => (email ? link(email) : signIn())}
          >
            {busy ? t("正在连接…") : t("绑定 Google 账号")}
          </button>
          {email && (
            <button type="button" class="button secondary block" disabled={busy} onClick={signIn}>
              {t("换一个 Google 账号")}
            </button>
          )}
        </>
      )}
      {session.state === "error" && (
        <>
          <Oops error={session.message} />
          <button type="button" class="button secondary block" onClick={reload}>
            {t("重试")}
          </button>
        </>
      )}
      <Oops error={error || signInError()} />
      {steps && <WeChatSheet onClose={() => setSteps(false)} />}
    </Card>
  );
}

/** /me/profile: 个人信息 for the Google-signed-in member (the sign-in steps otherwise, as on /me). */
export const AccountProfile = () => <Account page="profile" />;
export const AccountBoards = () => <Account page="boards" />;

/** 登录 / 注册: Google is the one way in for new members; old members may still use their /m/ link. */
function SignIn(props: { googleEnabled: boolean }) {
  const staging = useStaging();
  const error = signInError();
  // WeChat can't do Google sign-in: the button shows how to get to Safari / the browser instead.
  const [steps, setSteps] = useState(false);
  return (
    <Page title={t("登录 / 注册")} subtitle={t("已经是成员就登录；新朋友在这里申请入群，审核通过后就能报名。")}>
      {error && (
        <p class="error" role="alert">
          {error}
        </p>
      )}
      {/* New members join with Google only; 用邮箱注册 (a /m/ link by email) is gone (Ke Li 2026-11-04). */}
      {capApp() ? (
        // In the iPhone app: Apple's and Google's own sheets (Google's page can't open in an app).
        <AppSignInCard />
      ) : props.googleEnabled ? (
        <Card>
          <button
            type="button"
            class="button block"
            onClick={() => (inWeChat() ? setSteps(true) : go("/api/auth/google"))}
          >
            {t("用 Google 登录 / 注册")}
          </button>
          <p class="muted small">{t("仅使用 Google 账号身份、邮箱和头像，不读取你的 Gmail 邮件。")}</p>
        </Card>
      ) : (
        <p class="hint">{t("网站尚未启用 Google 登录。已有成员可以继续使用原专属链接。")}</p>
      )}
      {staging && <DeveloperLogin />}
      {steps && <WeChatSheet onClose={() => setSteps(false)} />}
    </Page>
  );
}

export function Account(props: { page?: "profile" | "boards" }) {
  const [session, reload] = useApi<Session>("/api/auth/session");
  const { path, route } = useLocation();
  return (
    <Load result={session}>
      {(s) => {
        if (!s.signedIn) return <SignIn googleEnabled={s.enabled} />;
        if (s.pending)
          return (
            <Page title={t("申请已提交")} subtitle={t("Google 账号：{email}", { email: s.email ?? "" })}>
              <Card>
                <p>{t("审核通过后，用这个 Google 账号登录就能报名活动、查看账单。")}</p>
                <p class="muted small">{t("审核前还不能报名。你可以刷新查看审核状态。")}</p>
                {s.emailNotificationsEnabled && (
                  <p class="muted small">{t("审核通过后会向你的 Google 邮箱发送通知，请留意收件箱和垃圾邮件。")}</p>
                )}
                <button type="button" class="button secondary block" onClick={reload}>
                  {t("刷新审核状态")}
                </button>
              </Card>
              <Logout />
            </Page>
          );
        if (s.hasMember) {
          // The app and signing in open a group here; in the new look (运动风) the visit begins on 今天.
          if (!props.page && sportUi() && arriving() && path === "/me") {
            route("/", true);
            return null;
          }
          return props.page === "profile" ? (
            <MemberProfilePage />
          ) : props.page === "boards" ? (
            sportUi() ? (
              <SportBoards />
            ) : (
              <MemberBoardsPage />
            )
          ) : sportUi() ? (
            <Today />
          ) : (
            <Member />
          );
        }
        return <Profile email={s.email!} apple={!!s.apple} onDone={reload} />;
      }}
    </Load>
  );
}

function Profile(props: { email: string; apple?: boolean; onDone: () => void }) {
  const [username, setUsername] = useState("");
  const [nickname, setNickname] = useState("");
  const [message, setMessage] = useState("");
  const [oldLink, setOldLink] = useState("");
  const [linkExisting, setLinkExisting] = useState(false);
  const autoJoin = useAutoJoin();
  const { busy, error, run } = useAction();
  const site = useSiteTitle();
  // In the app: the names given to the last group applied to, to change or keep.
  useEffect(() => {
    if (capApp())
      void appProfile().then((p) => {
        setUsername((v) => v || p.name || "");
        setNickname((v) => v || p.wechat || "");
      });
  }, []);
  const invited = joinPage();
  async function submit(e: Event) {
    e.preventDefault();
    if (!linkExisting && invited) return;
    const result = await run(async () => {
      if (linkExisting) {
        let token = oldLink.trim();
        if (token.includes("://")) {
          const match = new URL(token).pathname.match(/^\/m\/([^/]+)\/?$/);
          if (!match) throw new Error(t("请填写原来的成员专属链接"));
          token = match[1]!;
        }
        return api("/api/auth/link", { token });
      }
      const err = checkUsername(username) ?? checkNickname(nickname) ?? checkMessage(message);
      if (err) throw new Error(err);
      const joined = await api("/api/auth/register", { username, wechatNickname: nickname, message });
      await rememberAppProfile(username.trim(), nickname.trim());
      return joined;
    });
    if (result) {
      props.onDone();
    }
  }
  return (
    <Page
      title={linkExisting ? t("关联原有成员") : t("申请加入")}
      subtitle={t("已登录：{email}", { email: props.email })}
    >
      {props.apple && !linkExisting && <AppleNoMatchCard />}
      {!props.apple && !linkExisting && capApp() && <OtherGoogleCard siteName={site} />}
      <Card>
        <form onSubmit={submit}>
          {linkExisting ? (
            <>
              <p>{t("确认将此 Google 账号绑定到原成员。历史报名和账单会继续保留。")}</p>
              <Field
                label={t("原成员专属链接")}
                value={oldLink}
                onInput={setOldLink}
                hint={t("填写你原来使用的 /m/ 开头的成员页面链接。")}
              />
            </>
          ) : invited ? (
            // One of a website's groups: joined with an invite code, on the website's own 加群 page.
            <>
              <p>{t("加入这个群需要邀请码或二维码，请向群里的朋友要一个。")}</p>
              <a class="button block" href={invited} rel="external">
                {t("用邀请码加群")}
              </a>
            </>
          ) : (
            <>
              <ApplicationFields
                username={username}
                setUsername={setUsername}
                nickname={nickname}
                setNickname={setNickname}
                message={message}
                setMessage={setMessage}
              />
              <p class="muted small">
                {autoJoin ? t("提交后就能报名活动。") : t("提交后需要审核，通过后才能报名活动。")}
              </p>
            </>
          )}
          {error && (
            <p class="error" role="alert">
              {error}
            </p>
          )}
          {(linkExisting || !invited) && (
            <button type="submit" class="button block" disabled={busy}>
              {busy ? t("保存中…") : linkExisting ? t("确认绑定，进入我的活动") : t("提交入群申请")}
            </button>
          )}
          <button
            class="button secondary block"
            type="button"
            disabled={busy}
            onClick={() => setLinkExisting(!linkExisting)}
          >
            {linkExisting ? t("我是新成员，创建账号") : t("已有成员链接？关联原账号")}
          </button>
        </form>
      </Card>
      <Logout />
    </Page>
  );
}
