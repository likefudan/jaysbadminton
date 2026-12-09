import { useEffect, useState } from "preact/hooks";
import { Panel } from "./Panel";
import { useAction } from "./components";
import { t } from "./i18n";
import {
  addAppGroup,
  type AppGroup,
  appGroups,
  capApp,
  appSignIn,
  appSignInWays,
  openAppGroup,
  rememberAppGroupName,
} from "./native";

/**
 * What the pages show only inside the iPhone app (ios-app/, Ke Li 2026-12-08: one app for all
 * groups, each group its own website). In a browser none of this renders.
 */

/** Signs in, then opens 我的活动 afresh as the signed-in person. */
async function signInAndGo(provider: "apple" | "google", options?: { linkApple?: boolean }) {
  await appSignIn(provider, options);
  location.assign("/me");
}

/** 登录 in the app: Apple's and Google's own sheets; Google's web page can't open inside an app. */
export function AppSignInCard() {
  const [ways, setWays] = useState<{ apple: boolean; google: boolean } | null>(null);
  const { busy, error, run } = useAction();
  useEffect(() => {
    void appSignInWays().then(setWays);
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

/** 方案 A (Ke Li 2026-12-08): the 「群 ▾」 button at the top right switches between the app's groups. */
export function AppGroupsButton(props: { siteName: string }) {
  const [groups, setGroups] = useState<AppGroup[] | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (capApp())
      void appGroups()
        .then((g) => rememberAppGroupName(g, props.siteName))
        .then(setGroups);
  }, [props.siteName]);
  if (!groups) return null;
  const here = location.origin;
  return (
    <>
      <button type="button" class="app-groups-pill" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        {groups.length > 1 ? t("切换群") : t("添加群")}
        <span aria-hidden="true"> ▾</span>
      </button>
      {open && (
        <Panel title={t("我的群")} label={t("我的群")} onClose={() => setOpen(false)}>
          <ul class="app-groups">
            {groups.map((g) => (
              <li key={g.origin}>
                <button
                  type="button"
                  class="app-group"
                  aria-current={g.origin === here ? "true" : undefined}
                  onClick={() => (g.origin === here ? setOpen(false) : void openAppGroup(g.origin))}
                >
                  <span class="app-group-dot" style={g.color ? { background: g.color } : undefined} />
                  <span class="app-group-name">{g.origin === here ? props.siteName : g.name}</span>
                  {g.origin === here && <span aria-hidden="true">✓</span>}
                </button>
              </li>
            ))}
            <li>
              <button type="button" class="app-group app-group-add" onClick={addAppGroup}>
                {t("加入新群")}
              </button>
            </li>
          </ul>
        </Panel>
      )}
    </>
  );
}
