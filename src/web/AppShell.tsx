import { useEffect, useState } from "preact/hooks";
import { go } from "./base";
import { useAction } from "./components";
import { t } from "./i18n";
import { ApiError } from "./api";
import { Clash } from "./AccountsClash";
import {
  appAccount,
  appLinkWay,
  appAccountSignIn,
  appGroups,
  appSignIn,
  appSignInWays,
  appSsoBounce,
  capApp,
  keepOwnSignIn,
  rememberAppGroupName,
} from "./native";

/**
 * What the pages show only inside the iPhone app (ios-app/, Ke Li 2026-12-08: one app for all
 * groups, each group its own website). In a browser none of this renders.
 */

/** Signs in, then opens 我的活动 afresh as the signed-in person. */
async function signInAndGo(provider: "apple" | "google", options?: { linkApple?: boolean }) {
  await appSignIn(provider, options);
  go("/me");
}

/**
 * The app's two ways in, Apple's and Google's own sheets (Google's web page can't open inside an app):
 * the same buttons wherever the app signs in. `signIn` throws what to say when it didn't finish.
 */
function AppSignInButtons(props: { signIn: (provider: "apple" | "google") => Promise<void> }) {
  const [ways, setWays] = useState<{ apple: boolean; google: boolean } | null>(null);
  const { busy, error, run } = useAction();
  useEffect(() => void appSignInWays().then(setWays), []);
  if (!ways) return null;
  if (!ways.apple && !ways.google) return <p class="muted">{t("这个 App 版本还不能登录，请先在网页上登录。")}</p>;
  return (
    <div class="app-sign-in">
      {/* Apple first and as large as Google (App Review 4.8). */}
      {ways.apple && (
        <button
          type="button"
          class="button block app-apple"
          disabled={busy}
          onClick={() => run(() => props.signIn("apple"))}
        >
          {t("通过 Apple 登录")}
        </button>
      )}
      {ways.google && (
        <button
          type="button"
          class="button secondary block"
          disabled={busy}
          onClick={() => run(() => props.signIn("google"))}
        >
          {t("使用 Google 登录")}
        </button>
      )}
      {error && (
        <p class="error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

/** 登录 on a group's page in the app. */
export function AppSignInCard() {
  const [here, setHere] = useState(false);
  useEffect(() => {
    // The app is signed in once for every group: this page signs in by itself (once), and the
    // buttons are for when that didn't work.
    void appSsoBounce().then((leaving) => setHere(!leaving));
  }, []);
  if (!here) return null;
  return (
    <div class="card app-sign-in">
      <AppSignInButtons signIn={signInAndGo} />
      <p class="muted small">{t("新朋友登录后填写资料申请入群，群主审核通过后就能报名。")}</p>
    </div>
  );
}

/** Signing the app itself in, on Rally's page (pages/Groups.tsx): once, for Rally and every group. */
export function AppAccountSignIn() {
  return <AppSignInButtons signIn={appAccountSignIn} />;
}

/**
 * Signed in with an Apple ID no member holds yet (Ke Li 2026-12-08: old members match through
 * Google): 「我已经是群成员」 signs in with Google once and binds the Apple ID; otherwise the form
 * below applies to join.
 */
export function AppleNoMatchCard() {
  const [google, setGoogle] = useState(false);
  const { busy, error, run } = useAction();
  const [clash, setClash] = useState<string | null>(null);
  // The Apple ID becomes a way in to the Google account for Rally and every group (登录方式,
  // pages/rally/SignIns.tsx): this page then opens as that account. A website with no accounts of its
  // own (none today) binds it to the member of this one group, as before.
  async function linkGoogle() {
    setClash(null);
    try {
      await appLinkWay("google");
    } catch (e) {
      if (e instanceof ApiError && e.code === "accounts_clash") return setClash(e.message);
      if (!(e instanceof ApiError) || e.code !== "not_found") throw e;
      return signInAndGo("google", { linkApple: true });
    }
    go("/me");
  }
  useEffect(() => {
    void appSignInWays().then((w) => setGoogle(w.google));
  }, []);
  if (!capApp()) return null;
  return (
    <div class="card">
      <h2>{t("我已经是群成员")}</h2>
      <p class="muted">{t("用你在群里登记的 Google 账号登录一次，以后用 Apple 登录也能进来。")}</p>
      {google ? (
        <button type="button" class="button secondary block" disabled={busy} onClick={() => run(linkGoogle)}>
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
      {clash !== null && <Clash way="google" groups={clash} bare />}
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

/**
 * In the app, what the app remembers of this group follows its name: a group added by its QR code
 * starts with its address as the name, and a group can be renamed. (The 「我的群」 button that did
 * this is gone: the group's name in the top bar opens the list now, GroupSwitch.tsx.)
 */
export function useAppGroupName(siteName: string) {
  useEffect(() => {
    if (!capApp()) return;
    void appGroups().then((g) => rememberAppGroupName(g, siteName));
  }, [siteName]);
}
