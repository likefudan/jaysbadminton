import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import { ApiError, api } from "../../api";
import { ask } from "../../ask";
import { useAction } from "../../components";
import { refreshAll, useApi } from "../../hooks";
import { t, tm } from "../../lang";
import { appLinkWay, appSignInWays, capApp } from "../../native";
import { Panel } from "../../Panel";
import { Clash, WAY_NAMES as NAMES, type Way } from "../../AccountsClash";
import { Chevron, type HomeMe } from "./common";

/*
 * One account, several ways in (Ke Li 2026-12-25: Apple 和 Google 登录共用一个账号; src/worker/logins.ts).
 * 登录方式 under 我的 › 账号 links and unlinks them, and an Apple ID the website has never seen is asked
 * once whether it used Google before. A way is linked with the phone's own Apple or Google sheet, so
 * only in the app; on the web the page says where.
 */

const Mark = (props: { way: Way }) =>
  props.way === "google" ? (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h6.2a5.3 5.3 0 0 1-2.3 3.5v2.9h3.7c2.2-2 3.400-5 3.400-8.500z"
      />
      <path
        fill="#34A853"
        d="M12 23.500c3.100 0 5.700-1 7.600-2.800l-3.700-2.900c-1 .7-2.300 1.100-3.900 1.100-3 0-5.500-2-6.400-4.700H1.800v3A11.500 11.500 0 0 0 12 23.500z"
      />
      <path fill="#FBBC05" d="M5.600 14.200a6.900 6.900 0 0 1 0-4.400v-3H1.800a11.500 11.500 0 0 0 0 10.400l3.800-3z" />
      <path
        fill="#EA4335"
        d="M12 5.100c1.700 0 3.200.6 4.400 1.700l3.300-3.300A11.500 11.500 0 0 0 1.800 6.800l3.800 3C6.500 7.100 9 5.100 12 5.100z"
      />
    </svg>
  ) : (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true">
      <path d="M16.400 12.600c0-2.300 1.900-3.400 2-3.500-1.100-1.600-2.800-1.800-3.400-1.800-1.400-.1-2.800.9-3.500.9-.7 0-1.800-.8-3-.8-1.500 0-3 .9-3.800 2.300-1.600 2.800-.4 7 1.200 9.300.8 1.100 1.700 2.400 2.900 2.300 1.200 0 1.600-.7 3-.7s1.800.7 3 .7c1.300 0 2.100-1.100 2.800-2.300.9-1.300 1.200-2.500 1.300-2.600-.1 0-2.500-1-2.500-3.800zM14.100 5.700c.600-.8 1.100-1.900 1-3-.9 0-2.100.6-2.800 1.400-.6.700-1.100 1.800-1 2.900 1.100.1 2.100-.5 2.800-1.300z" />
    </svg>
  );

/** Links a way with the phone's sheet; what `after` gets is whether this page became the other account. */
function useLink(after: (switched: boolean) => void) {
  const { busy, error, run } = useAction();
  const [clash, setClash] = useState<{ way: Way; groups: string } | null>(null);
  const linkWay = (way: Way) =>
    run(async () => {
      setClash(null);
      try {
        after((await appLinkWay(way)).switched);
      } catch (e) {
        if (!(e instanceof ApiError) || e.code !== "accounts_clash") throw e;
        setClash({ way, groups: e.message });
      }
    });
  return { busy, error, clash, linkWay };
}

type Ways = { ways: { provider: Way; email: string; first: boolean }[]; can: Record<Way, boolean> };

/** The row under 我的 › 账号, and the page it opens. */
export function SignInsRow(props: { me: HomeMe }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <div class="hub-rows ways-entry">
        <button type="button" class="menu-row" onClick={() => setOpen(true)}>
          <span>
            <strong>{t("登录方式")}</strong>
          </span>
          <span class="hub-now">
            {(props.me.ways ?? []).map((w) => NAMES[w]).join(t("、"))}
            <Chevron />
          </span>
        </button>
      </div>
      {open && (
        <Panel title={t("登录方式")} label={t("登录方式")} onClose={() => setOpen(false)}>
          <SignIns />
        </Panel>
      )}
    </>
  );
}

function SignIns() {
  const [found, reload] = useApi<Ways>("/api/groups/logins");
  // Which of the phone's own sheets this app has; none in a browser.
  const [sheets, setSheets] = useState<Record<Way, boolean>>({ apple: false, google: false });
  useEffect(() => {
    if (capApp()) void appSignInWays().then(setSheets);
  }, []);
  const { busy, error, clash, linkWay } = useLink((switched) => {
    // The other account now: every answer on the page was this one's.
    if (switched) location.reload();
    else {
      reload();
      refreshAll();
    }
  });
  const off = useAction();
  if (found.state !== "ok") return found.state === "error" ? <p class="error">{tm(found.message)}</p> : null;
  const { ways, can } = found.data;
  const has = (w: Way) => ways.find((x) => x.provider === w);
  async function unlink(w: Way) {
    if (!(await ask(t("解绑 {way}？解绑以后，用它登录不再是这个账号，而是一个新账号。", { way: NAMES[w] })))) return;
    await off.run(async () => {
      await api("/api/groups/logins/unlink", { provider: w });
      reload();
      refreshAll();
    });
  }
  return (
    <>
      <p class="muted small ways-note">{t("绑定以后，用哪一种登录进来都是同一个账号，所有群通用。")}</p>
      <section class="card">
        <div class="hub-rows">
          {(["google", "apple"] as const).map((w) => {
            const mine = has(w);
            const here = sheets[w] && can[w];
            return (
              <div key={w} class="menu-row ways-row">
                <span class="ways-mark">
                  <Mark way={w} />
                </span>
                <span>
                  <strong>{NAMES[w]}</strong>
                  <small>
                    {mine
                      ? mine.email || t("已隐藏邮箱")
                      : here
                        ? t("还没有绑定")
                        : w === "apple"
                          ? t("请在 iPhone App 的这一页绑定")
                          : t("请在手机 App 的这一页绑定")}
                  </small>
                </span>
                {mine ? (
                  mine.first ? (
                    <span class="hub-now">{t("已绑定")}</span>
                  ) : (
                    <button type="button" class="link-button" disabled={off.busy} onClick={() => unlink(w)}>
                      {t("解绑")}
                    </button>
                  )
                ) : here ? (
                  <button type="button" class="button" disabled={busy} onClick={() => linkWay(w)}>
                    {t("绑定")}
                  </button>
                ) : null}
              </div>
            );
          })}
        </div>
      </section>
      {(error || off.error) && (
        <p class="error" role="alert">
          {error || off.error}
        </p>
      )}
      <p class="muted small ways-note">
        {ways.length > 1
          ? t("注册账号时用的那一种不能解绑，所以至少会留一种登录方式。")
          : t("只有一种登录方式时不能解绑。")}
      </p>
      {clash && <Clash {...clash} />}
    </>
  );
}

const ASKED = "apple-first-asked";

/**
 * An Apple ID the website has never seen, in no group yet (Ke Li 2026-12-25): asked once whether they
 * used Google before, so that an old member who starts using the app with Apple doesn't end up with a
 * second, empty account. 「用过」 signs in with Google once: this Apple ID becomes a way in to that account.
 * Shows in place of what the empty 群组 page says (`children`), which shows when there is nothing to ask.
 */
export function AppleFirstTime(props: { me: HomeMe; children: ComponentChildren }) {
  const [google, setGoogle] = useState(false);
  const [asked, setAsked] = useState(() => !!localStorage.getItem(ASKED));
  // Linked, but that Google account is in no group either: said once, instead of asking again.
  const [none, setNone] = useState(false);
  useEffect(() => {
    if (capApp()) void appSignInWays().then((w) => setGoogle(w.google));
  }, []);
  const { busy, error, clash, linkWay } = useLink((switched) => {
    localStorage.setItem(ASKED, "1");
    if (switched) location.reload();
    else {
      setNone(true);
      refreshAll();
    }
  });
  const ways = props.me.ways ?? [];
  if (none)
    return (
      <section class="card">
        <h2>{t("绑定好了")}</h2>
        <p class="muted">{t("这个 Google 账号还没有加入过群。以后用 Apple 或 Google 登录，都是现在这个账号。")}</p>
      </section>
    );
  if (asked || !google || ways.length !== 1 || ways[0] !== "apple" || props.me.application || props.me.groups?.length)
    return <>{props.children}</>;
  return (
    <>
      <section class="card ways-ask">
        <h2>{t("以前用 Google 登录过吗？")}</h2>
        <p class="muted">
          {t(
            "这个 Apple 账号是第一次来。如果你以前用 Google 登录过 Rally约球 或某个群，再用 Google 登录一次，把 Apple 绑到原来的账号上，你的群、报名和账单都还在。",
          )}
        </p>
        <button type="button" class="button block" disabled={busy} onClick={() => linkWay("google")}>
          {t("用过，用 Google 登录并绑定")}
        </button>
        <button
          type="button"
          class="button secondary block"
          disabled={busy}
          onClick={() => {
            localStorage.setItem(ASKED, "1");
            setAsked(true);
          }}
        >
          {t("没用过，我是新来的")}
        </button>
        {error && (
          <p class="error" role="alert">
            {error}
          </p>
        )}
        <p class="muted small">{t("以后也可以在「我的 › 登录方式」里绑定。")}</p>
      </section>
      {clash && <Clash {...clash} />}
    </>
  );
}
