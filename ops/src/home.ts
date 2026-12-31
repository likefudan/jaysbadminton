// Rally before signing in: what it is, and one way in. Signed in, its tabs (我的群 · 活动 · 我的) are
// pages of the groups' web app (src/web/pages/RallyHome.tsx; index.ts sends them there), so that the
// top bar, cards and tab bar are the same code as a group's (Ke Li 2026-12-24: 「尽量复用代码保证一致」)
// and a tap on a tab loads no page. This page is drawn with the groups' own stylesheet
// (/api/groups/look.css) in the look chosen under 外观 (/theme-init.js); hubCss.ts has only what that
// lacks. The Release Service is not reached from here: it has its own address.
import { LANGS, type Lang, tr } from "./i18n";
import { esc, MARK } from "./page";
import { BOLD_COURT_SVG, GOOGLE_G_SVG, WELCOME } from "../../src/shared/welcome";

/** Where the three tabs were, which bookmarks and the sign-in still lead to. */
export const TAB_OF: Record<string, string> = { "/": "/groups", "/events": "/groups/events", "/me": "/groups/me" };
/** The 总入口's name (Ke Li 2026-12-24): 「Rally约球」, in English "Badminton Rally" as the app. */
const HUB_NAME = "Rally约球";

function frame(o: { lang: Lang; title: string; body: string; test?: boolean }): string {
  const t = (key: string) => tr(o.lang, key);
  // The shell of the web app's own pages (Screen in src/web/pages/RallyLook.tsx): Rally's mark, no bar.
  return `<!doctype html><html lang="${o.lang}" class="sport"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex"><title>${esc(o.title)}</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Ccircle cx='8' cy='8' r='7' fill='%23${o.test ? "8a63d2" : "d38a6c"}'/%3E%3C/svg%3E">
<link rel="manifest" href="/manifest.webmanifest"><link rel="apple-touch-icon" href="/apple-touch-icon.png">
<meta name="apple-mobile-web-app-title" content="${esc(t(HUB_NAME))}">
<link rel="stylesheet" href="/api/groups/look.css"><link rel="stylesheet" href="/hub.css"><script src="/theme-init.js"></script></head><body>
<div class="page sp rl rl-sp">${o.test ? `<div class="env-banner">${t("测试环境 · 数据和正式网站分开，请不要转发这里的链接")}</div>` : ""}
<header class="sp-top${o.test ? " after-banner" : ""}"><a href="/" class="rl-brand"><span class="logo${o.test ? " logo-staging" : ""}">${MARK}</span><span>${t(HUB_NAME)}</span></a></header>
${o.body}</div></body></html>`;
}

export function homePage(o: {
  lang: Lang;
  email: string | null;
  problem: string | null;
  error: string | null;
  /** The main site, whose 隐私政策 and 使用条款 cover this page too. */
  legal: string;
  test?: boolean;
}): string {
  const t = (key: string, vars?: Record<string, string | number>) => tr(o.lang, key, vars);
  // Before signing in: what Rally is, and one way in. The same page as the web app's /groups before
  // signing in (src/web/pages/rally/Welcome.tsx), from the same list (src/shared/welcome.ts).
  const welcome = (inner: string) =>
    frame({
      lang: o.lang,
      title: t(HUB_NAME),
      test: o.test,
      body: `<main><div class="wl"><section class="sp-poster rs-hero wl-hero">${BOLD_COURT_SVG}<h1>${t(WELCOME.title[0])}<br>${t(
        WELCOME.title[1],
      )}</h1><p>${t(WELCOME.lead)}</p>${inner}</section><ul class="wl-points">${WELCOME.points
        .map(
          (p) =>
            `<li><svg viewBox="0 0 24 24" aria-hidden="true">${p.icon}</svg><b>${t(p.title)}</b><span>${t(p.text)}</span></li>`,
        )
        .join(
          "",
        )}</ul><p class="wl-own">${t(WELCOME.own)}</p><footer class="wl-legal"><a href="https://${o.legal}/privacy">${t(
        "隐私政策",
      )}</a><span aria-hidden="true">·</span><a href="https://${o.legal}/terms">${t("使用条款")}</a></footer><p class="hub-langs">${LANGS.map(
        (l) => (l.id === o.lang ? `<b>${l.name}</b>` : `<a href="/lang/${l.id}" lang="${l.id}">${l.name}</a>`),
      ).join(" · ")}</p></div></main>`,
    });
  if (o.problem) return welcome(`<p class="wl-note"><b>${t("还不能用")}</b><br>${esc(o.problem)}</p>`);
  if (!o.email)
    return welcome(
      `${o.error ? `<p class="wl-note" role="alert">${t("登录没有完成，请再试一次。")}</p>` : ""}<a class="wl-in" href="/login">${GOOGLE_G_SVG}${t("用 Google 登录")}</a>`,
    );
  return welcome(`<a class="wl-in" href="/groups">${t("群组")}</a>`);
}
