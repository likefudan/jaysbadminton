import { Row } from "../../ui/Row";
import { useApi } from "../../hooks";
import { t, tk } from "../../lang";
import { Head, Nothing, Screen, type TabsAt, Wait } from "../RallyLook";

/**
 * 管理 › 系统和浏览器, for who runs the website (Ke Li 2026-12-29, 「只记总数」): how many browsers of each
 * kind opened the website in the last 30 days. Numbers only, of nobody in particular.
 * Server: src/worker/devices.ts.
 */
interface Counts {
  days: number;
  total: number;
  kinds: { os: string; browser: string; version: string; n: number; lost: number }[];
}

/** The server's names that read better in the visitor's language; the rest are the makers' own. */
const NAMES: Record<string, string> = {
  other: tk("未识别"),
  WeChat: tk("微信"),
  WebView: tk("App 内"),
  Samsung: tk("三星浏览器"),
  Huawei: tk("华为浏览器"),
  Xiaomi: tk("小米浏览器"),
  QQ: tk("QQ 浏览器"),
};
const name = (n: string) => (NAMES[n] ? t(NAMES[n]) : n);
/** Counted as opened, and the app never said it started. A few always close the page too soon. */
const troubled = (k: { n: number; lost: number }) => k.lost >= 3 && k.lost * 2 >= k.n;
const share = (n: number, total: number) => `${n} · ${Math.round((n / total) * 100)}%`;

export function ManageDevices(props: { tabs: TabsAt; back: [string, string] }) {
  const [result] = useApi<Counts>("/api/groups/devices");
  return (
    <Screen title={t("系统和浏览器")} back={props.back} tabs={props.tabs}>
      <Wait result={result}>
        {(c) => {
          if (!c.total) return <Nothing title={t("还没有数字")}>{t("从这个版本发布起开始数，明天再来看。")}</Nothing>;
          const systems = new Map<string, number>();
          for (const k of c.kinds) systems.set(k.os, (systems.get(k.os) ?? 0) + k.n);
          return (
            <>
              <p class="muted small rl-note">
                {t("最近 {days} 天打开过网站的浏览器，每个每天算一次。只有总数，不记是谁。", { days: c.days })}
              </p>
              <Head title={t("系统")} />
              <div class="card set-list bare">
                {[...systems]
                  .sort((a, b) => b[1] - a[1])
                  .map(([os, n]) => (
                    <Row key={os} label={name(os)} value={share(n, c.total)} />
                  ))}
              </div>
              <Head title={t("浏览器和版本")} />
              <div class="card set-list bare">
                {c.kinds.map((k) => (
                  <Row
                    key={`${k.os} ${k.browser} ${k.version}`}
                    // An iPhone's browsers are all the system's own inside: the system's version tells.
                    label={
                      k.os === "iOS"
                        ? `iOS ${k.version} · ${name(k.browser)}`
                        : k.os === k.browser
                          ? name(k.os)
                          : `${name(k.os)} · ${name(k.browser)} ${k.version}`.trim()
                    }
                    bad={troubled(k)}
                    sub={k.lost > 0 ? t("其中 {n} 次没跑起来", { n: k.lost }) : undefined}
                    value={share(k.n, c.total)}
                  />
                ))}
              </div>
            </>
          );
        }}
      </Wait>
    </Screen>
  );
}
