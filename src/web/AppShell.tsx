import { useEffect, useState } from "preact/hooks";
import { BASE, go } from "./base";
import { useAction } from "./components";
import { useApi } from "./hooks";
import { t } from "./i18n";
import {
  appAccount,
  appGroups,
  appSignIn,
  appSignInWays,
  appSsoBounce,
  capApp,
  keepOwnSignIn,
  openAppGroups,
  rememberAppGroupName,
} from "./native";
import { useRally } from "./site";

/**
 * What the pages show only inside the iPhone app (ios-app/, Ke Li 2026-12-08: one app for all
 * groups, each group its own website). In a browser none of this renders.
 */

/** Signs in, then opens 我的活动 afresh as the signed-in person. */
async function signInAndGo(provider: "apple" | "google", options?: { linkApple?: boolean }) {
  await appSignIn(provider, options);
  go("/me");
}

/** 登录 in the app: Apple's and Google's own sheets; Google's web page can't open inside an app. */
export function AppSignInCard() {
  const [ways, setWays] = useState<{ apple: boolean; google: boolean } | null>(null);
  const { busy, error, run } = useAction();
  useEffect(() => {
    // The app is signed in once for every group: this page signs in by itself (once), and the
    // buttons are for when that didn't work.
    void appSsoBounce().then((leaving) => (leaving ? null : appSignInWays().then(setWays)));
  }, []);
  if (!ways) return null;
  if (!ways.apple && !ways.google) return <p class="card muted">{t("这个 App 版本还不能登录，请先在网页上登录。")}</p>;
  return (
    <div class="card app-sign-in">
      {/* Apple first and as large as Google (App Review 4.8). */}
      {ways.apple && (
        <button
          type="button"
          class="button block app-apple"
          disabled={busy}
          onClick={() => run(() => signInAndGo("apple"))}
        >
          {t("通过 Apple 登录")}
        </button>
      )}
      {ways.google && (
        <button
          type="button"
          class="button secondary block"
          disabled={busy}
          onClick={() => run(() => signInAndGo("google"))}
        >
          {t("使用 Google 登录")}
        </button>
      )}
      {error && (
        <p class="error" role="alert">
          {error}
        </p>
      )}
      <p class="muted small">{t("新朋友登录后填写资料申请入群，群主审核通过后就能报名。")}</p>
    </div>
  );
}

/**
 * Signed in with an Apple ID no member holds yet (Ke Li 2026-12-08: old members match through
 * Google): 「我已经是群成员」 signs in with Google once and binds the Apple ID; otherwise the form
 * below applies to join.
 */
export function AppleNoMatchCard() {
  const [google, setGoogle] = useState(false);
  const { busy, error, run } = useAction();
  useEffect(() => {
    void appSignInWays().then((w) => setGoogle(w.google));
  }, []);
  if (!capApp()) return null;
  return (
    <div class="card">
      <h2>{t("我已经是群成员")}</h2>
      <p class="muted">{t("用你在群里登记的 Google 账号登录一次，以后用 Apple 登录也能进来。")}</p>
      {google ? (
        <button
          type="button"
          class="button secondary block"
          disabled={busy}
          onClick={() => run(() => signInAndGo("google", { linkApple: true }))}
        >
          {t("用 Google 登录并关联")}
        </button>
      ) : (
        <p class="muted small">{t("这个 App 版本还不能用 Google 登录，请先在网页上登录。")}</p>
      )}
      {error && (
        <p class="error" role="alert">
          {error}
        </p>
      )}
      <p class="muted small">{t("我是新来的：在下面填写资料，申请入群。")}</p>
    </div>
  );
}

/**
 * Applying to a group as a Google account the group doesn't know, in an app signed in once for
 * every group (Ke Li 2026-12-09): someone who joined this group with another Google account signs
 * in with that one here, and the app leaves this group signed in that way.
 */
export function OtherGoogleCard(props: { siteName: string }) {
  const [show, setShow] = useState(false);
  const { busy, error, run } = useAction();
  useEffect(() => {
    void Promise.all([appAccount(), appSignInWays()]).then(([a, w]) => setShow(!!a && w.google));
  }, []);
  if (!show) return null;
  return (
    <div class="card">
      <h2>{t("我已经在这个群里")}</h2>
      <p class="muted">
        {t("你在这个群登记的可能是另一个 Google 账号。用它登录一次，以后在 App 里打开这个群就是它。")}
      </p>
      <button
        type="button"
        class="button secondary block"
        disabled={busy}
        onClick={() =>
          run(async () => {
            await appSignIn("google");
            await keepOwnSignIn(props.siteName);
            go("/me");
          })
        }
      >
        {t("用群里登记的 Google 账号登录")}
      </button>
      {error && (
        <p class="error" role="alert">
          {error}
        </p>
      )}
      <p class="muted small">{t("我是新来的：在下面填写资料，申请入群。")}</p>
    </div>
  );
}

/** 方案 A (Ke Li 2026-12-09): the 「我的群」 button at the top right goes back to the app's first
 * page, which lists the account's groups. */
export function AppGroupsButton(props: { siteName: string }) {
  const [inApp, setInApp] = useState(false);
  useEffect(() => {
    if (!capApp()) return;
    setInApp(true);
    // A group added by its QR code starts with its address as the name, and a group can be renamed.
    void appGroups().then((g) => rememberAppGroupName(g, props.siteName));
  }, [props.siteName]);
  const rally = useRally();
  const [session] = useApi<{ signedIn: boolean }>(!inApp && rally && BASE ? "/api/auth/session" : "");
  if (!inApp)
    // A group beside the 总入口: the way back to it, for whoever came from there.
    return rally && BASE && session.state === "ok" && session.data.signedIn ? (
      <a class="app-groups-pill" href={`${location.origin}/`}>
        {t("我的群")}
      </a>
    ) : null;
  return (
    <button type="button" class="app-groups-pill" onClick={openAppGroups}>
      {t("我的群")}
      <span aria-hidden="true"> ▾</span>
    </button>
  );
}
