// Rally before signing in: what it is, and one way in. Signed in, its tabs (我的群 · 活动 · 我的) are
// pages of the groups' web app (src/web/pages/RallyHome.tsx; index.ts sends them there), so that the
// top bar, cards and tab bar are the same code as a group's (Ke Li 2026-12-24: 「尽量复用代码保证一致」)
// and a tap on a tab loads no page. This page is drawn with the groups' own stylesheet
// (/api/groups/look.css) in the look chosen under 外观 (/theme-init.js); hubCss.ts has only what that
// lacks. The Release Service is not reached from here: it has its own address.
import { LANGS, type Lang, tr } from "./i18n";
import { esc, MARK } from "./page";

/** Where the three tabs were, which bookmarks and the sign-in still lead to. */
export const TAB_OF: Record<string, string> = { "/": "/groups", "/events": "/groups/events", "/me": "/groups/me" };
/** The 总入口's name (Ke Li 2026-12-24): 「Rally约球」, in English "Badminton Rally" as the app. */
const HUB_NAME = "Rally约球";

function frame(o: { lang: Lang; title: string; body: string; foot: string; test?: boolean }): string {
  const t = (key: string) => tr(o.lang, key);
  return `<!doctype html><html lang="${o.lang}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex"><title>${esc(o.title)}</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Ccircle cx='8' cy='8' r='7' fill='%23${o.test ? "8a63d2" : "d38a6c"}'/%3E%3C/svg%3E">
<link rel="manifest" href="/manifest.webmanifest"><link rel="apple-touch-icon" href="/apple-touch-icon.png">
<meta name="apple-mobile-web-app-title" content="${esc(t(HUB_NAME))}">
<link rel="stylesheet" href="/api/groups/look.css"><link rel="stylesheet" href="/hub.css"><script src="/theme-init.js"></script></head><body>
<div class="page">${o.test ? `<div class="env-banner">${t("测试环境 · 数据和正式网站分开，请不要转发这里的链接")}</div>` : ""}
<header class="topbar"><a href="/" class="brand"><span class="logo${o.test ? " logo-staging" : ""}">${MARK}</span><span class="brand-name">${t(HUB_NAME)}</span></a></header>
${o.body}${o.foot}</div></body></html>`;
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
  const legal = `<footer class="legal-links"><a href="https://${o.legal}/privacy">${t("隐私政策")}</a><span aria-hidden="true">·</span><a href="https://${o.legal}/terms">${t("使用条款")}</a></footer>`;
  const page = (title: string, body: string) => frame({ lang: o.lang, title, body, foot: legal, test: o.test });
  const card = (title: string, inner: string) =>
    `<section class="card">${title ? `<h2>${esc(title)}</h2>` : ""}${inner}</section>`;

  // Before signing in: what Rally is, and one way in.
  const welcome = (inner: string) =>
    page(
      t(HUB_NAME),
      `<main><div class="hero"><h1>${t(HUB_NAME)}</h1><p class="subtitle">${t(
        "用 Google 登录，查看你加入的羽毛球群和近期活动。",
      )}</p></div>${card(
        "",
        `${inner}<p class="hub-langs">${LANGS.map((l) =>
          l.id === o.lang ? `<b>${l.name}</b>` : `<a href="/lang/${l.id}" lang="${l.id}">${l.name}</a>`,
        ).join(" · ")}</p>`,
      )}</main>`,
    );
  if (o.problem) return welcome(`<p><b>${t("还不能用")}</b><br>${esc(o.problem)}</p>`);
  if (!o.email)
    return welcome(
      `${o.error ? `<p class="error" role="alert">${t("登录没有完成，请再试一次。")}</p>` : ""}<a class="button block" href="/login">${t("用 Google 登录")}</a>`,
    );
  return welcome(`<a class="button block" href="/groups">${t("我的群")}</a>`);
}
