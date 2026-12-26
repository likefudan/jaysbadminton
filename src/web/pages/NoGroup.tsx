import { useEffect, useState } from "preact/hooks";
import { Card } from "../components";
import { t } from "../i18n";
import { capApp } from "../native";

/** When this page last went through Rally's /enter for a sign-in (sessionStorage), as pages/Groups.tsx does. */
const ENTERED = "rally-entered";
/** The pages a sign-in can come back to (the Worker's safeNext, the 总入口's /enter). */
const BACK_TO = /^\/g\/[a-z0-9-]+\/(me|admin\/google|e\/[\w-]+)$/;

/**
 * All that /g/<群号>/… shows to whoever is not in that group, and under a 群号 that is no group's: the
 * two look the same, so that nobody learns which groups there are by trying addresses (the Worker's
 * gate.ts). A member whose sign-in ran out signs in here and comes back to the page; anyone else is
 * shown the way to join, which is an invite code.
 */
export function NoGroup() {
  // Who is signed in is the website's to say: under this address nothing answers.
  const [who, setWho] = useState<{ signedIn: boolean; rally: boolean } | null>(null);
  useEffect(() => {
    const ask = (path: string) =>
      fetch(path, { credentials: "same-origin" }).then((r) => (r.ok ? r.json() : {}) as Record<string, unknown>);
    Promise.all([ask("/api/auth/session"), ask("/api/public/site")])
      .then(([session, site]) => setWho({ signedIn: session.signedIn === true, rally: site.rally === true }))
      .catch(() => setWho({ signedIn: false, rally: false }));
  }, []);
  const back = BACK_TO.test(location.pathname) ? location.pathname : null;
  // Rally may still know who this is (its sign-in lasts longer than a page's): once through its /enter,
  // which signs this page in as the same account or comes back as it was.
  const [entering, setEntering] = useState(false);
  useEffect(() => {
    if (!who || who.signedIn || !who.rally || !back || capApp()) return;
    try {
      if (Date.now() - Number(sessionStorage.getItem(ENTERED) ?? 0) < 60_000) return;
      sessionStorage.setItem(ENTERED, String(Date.now()));
    } catch {
      return; // nowhere to remember the try: never risk going round for ever
    }
    setEntering(true);
    location.replace(`/enter?to=${encodeURIComponent(back)}`);
  }, [who, back]);
  const title = t("打不开这个页面");
  useEffect(() => {
    document.title = title;
  }, [title]);
  if (!who || entering) return null;
  // No group's frame around it: its name, tabs and footer links are all the group's, and none is known here.
  return (
    <div class="page">
      <main>
        <div class="hero">
          <h1>{title}</h1>
        </div>
        {who.signedIn || capApp() ? (
          <Card>
            <p>{t("没有这个群，或者你还不是它的成员。")}</p>
            <p class="muted">{t("加群需要邀请码或二维码，请向群里的朋友要一个。")}</p>
            <p>
              <a class="button block" href={`${location.origin}/groups/join`}>
                {t("用邀请码加群")}
              </a>
            </p>
            <p>
              <a class="button secondary block" href={`${location.origin}/groups`}>
                {t("回到 Rally")}
              </a>
            </p>
          </Card>
        ) : (
          <Card>
            <p>{t("这个页面只对群成员开放，请先登录。")}</p>
            <p>
              <a
                class="button block"
                href={`${location.origin}/api/auth/google?next=${encodeURIComponent(back ?? "/groups")}`}
                rel="external"
              >
                {t("用 Google 登录")}
              </a>
            </p>
            <p class="muted">{t("还不是成员？加群需要邀请码或二维码，请向群里的朋友要一个。")}</p>
          </Card>
        )}
      </main>
    </div>
  );
}
