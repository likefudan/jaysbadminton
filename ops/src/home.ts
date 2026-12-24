// Rally, the 总入口's own pages (hub.ts): a tab bar at the bottom with 我的群 (the groups, and 加群), 活动
// (coming events of all of them) and 我的 (a group of one's own, language, 外观, the account and signing
// out). 管理 is the website of all groups' (src/web/pages/Manage.tsx). They look as a group's pages do
// (Ke Li 2026-12-24: 「rally用之前正式站点的导航设计以及整个外观设计」): drawn with the groups' own
// stylesheet (/api/groups/look.css) in the look chosen under 外观 (/theme-init.js), which is one for
// Rally and every group; hubCss.ts has only what the groups' pages lack. The Release Service is not
// reached from here: it has its own address. Drawn by the server: everything a site said is escaped,
// and links go only to the known sites' own addresses.
import type { Found, Group, HubEvent } from "./hub";
import { LANGS, type Lang, tr } from "./i18n";
import { esc, MARK } from "./page";

// Each group in the colour of its site's icon: a class, since the content policy allows no inline styles.
const TONES: Record<string, string> = {
  "#3d7bd9": "t-ocean",
  "#3aa564": "t-forest",
  "#9b7fa8": "t-grape",
  "#8a63d2": "t-violet",
  // The groups on the website of all groups, in their own colours (src/shared/themes.ts).
  "#6d8fb0": "t-ocean",
  "#6a8ecc": "t-ocean",
  "#6f9a7e": "t-forest",
  "#60aa8c": "t-forest",
  "#9686b8": "t-grape",
  "#9680d6": "t-violet",
};
const tone = (color: string) => TONES[color] ?? "t-coral";

/** The three tabs and their addresses. */
export type Tab = "groups" | "events" | "me";
export const TAB_PATH: Record<Tab, string> = { groups: "/", events: "/events", me: "/me" };
export const TAB_OF: Record<string, Tab> = { "/": "groups", "/events": "events", "/me": "me" };
const TAB_NAME: Record<Tab, string> = { groups: "我的群", events: "活动", me: "我的" };
const ICONS: Record<Tab, string> = {
  groups: `<rect x="3.5" y="3.5" width="7.5" height="7.5" rx="2"/><rect x="13" y="3.5" width="7.5" height="7.5" rx="2"/><rect x="3.5" y="13" width="7.5" height="7.5" rx="2"/><rect x="13" y="13" width="7.5" height="7.5" rx="2"/>`,
  events: `<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>`,
  me: `<circle cx="12" cy="8.5" r="4"/><path d="M4.5 20.5c1.3-3.7 4.2-5.5 7.5-5.5s6.2 1.8 7.5 5.5"/>`,
};

/** Also in src/web/pages/Manage.tsx, which draws the same bar. */
const MANAGE_ICON = `<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>`;

/** 周三, Wed: the event's own day, whatever the reader's time zone. */
function weekday(lang: Lang, date: string): string {
  return new Intl.DateTimeFormat(lang, { weekday: "short", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`));
}
/** Site names end in 羽毛球, which English shows as Badminton (as on the Release Service). */
const named = (lang: Lang, name: string) => (lang === "en" ? name.replace(/\s*羽毛球$/, " Badminton") : name);
/** The 总入口's name (Ke Li 2026-12-24): 「Rally约球」, in English "Badminton Rally" as the app. */
const HUB_NAME = "Rally约球";

const ROLES: Record<string, string> = { owner: "群主", admin: "管理员", organizer: "组织者" };
const money = (cents: number) => (cents / 100).toFixed(2);
/** The first letter of a name, for the round face of a group or an account. */
const initial = (s: string) => esc(Array.from(s.trim())[0]?.toUpperCase() ?? "?");

/** Every Rally page: the groups' top bar, the page, and their tab bar (none before signing in). */
function frame(o: {
  lang: Lang;
  title: string;
  tab: Tab | null;
  body: string;
  /** Under the page: the legal links, shown on 我的 and before signing in as on a group's pages. */
  foot: string;
  /** The 管理 tab, for those who have it. */
  manage?: { href: string; waiting: number } | null;
  /** Rally's test site says so on every page, as a group's test site does. */
  test?: boolean;
}): string {
  const t = (key: string) => tr(o.lang, key);
  const icon = (paths: string) =>
    `<svg viewBox="0 0 24 24" width="25" height="25" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
  const manage = o.manage
    ? `<a href="${o.manage.href}">${icon(MANAGE_ICON)}<span>${t("管理")}</span>${
        o.manage.waiting ? `<i class="dotn">${Math.min(o.manage.waiting, 99)}</i>` : ""
      }</a>`
    : "";
  const tabs = o.tab
    ? `<nav class="app-tabs" aria-label="${esc(t("主导航"))}">${(Object.keys(TAB_PATH) as Tab[])
        .map(
          (k) =>
            `<a href="${TAB_PATH[k]}"${k === o.tab ? ' class="on" aria-current="page"' : ""}>${icon(ICONS[k])}<span>${t(TAB_NAME[k])}</span></a>`,
        )
        .join("")}${manage}</nav>`
    : "";
  const page = ["page", o.tab ? "has-app-tabs" : "", o.tab === "me" ? "tab-me" : ""].filter(Boolean).join(" ");
  return `<!doctype html><html lang="${o.lang}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex"><title>${esc(o.title)}</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Ccircle cx='8' cy='8' r='7' fill='%23${o.test ? "8a63d2" : "d38a6c"}'/%3E%3C/svg%3E">
<link rel="stylesheet" href="/api/groups/look.css"><link rel="stylesheet" href="/hub.css"><script src="/theme-init.js"></script></head><body>
<div class="${page}">${o.test ? `<div class="env-banner">${t("测试环境 · 数据和正式网站分开，请不要转发这里的链接")}</div>` : ""}
<header class="topbar"><a href="/" class="brand"><span class="logo${o.test ? " logo-staging" : ""}">${MARK}</span><span class="brand-name">${t(HUB_NAME)}</span></a></header>
${o.body}${o.foot}</div>${tabs}</body></html>`;
}

export function homePage(o: {
  lang: Lang;
  tab: Tab;
  email: string | null;
  groups: Group[];
  /** Where one can apply for a group of one's own; null until that website is there. */
  start: string | null;
  manage?: Found["manage"];
  application?: Found["application"];
  problem: string | null;
  error: string | null;
  /** The main site, whose 隐私政策 and 使用条款 cover this page too. */
  legal: string;
  /** This page's own address, if the groups below it can be opened signed in (/enter). */
  origin: string | null;
  test?: boolean;
}): string {
  const at = (address: string) =>
    o.origin && address.startsWith(`${o.origin}/`)
      ? `/enter?to=${encodeURIComponent(address.slice(o.origin.length))}`
      : address;
  const t = (key: string, vars?: Record<string, string | number>) => tr(o.lang, key, vars);
  const legal = `<footer class="legal-links"><a href="https://${o.legal}/privacy">${t("隐私政策")}</a><span aria-hidden="true">·</span><a href="https://${o.legal}/terms">${t("使用条款")}</a></footer>`;
  const page = (title: string, tab: Tab | null, body: string) =>
    frame({
      lang: o.lang,
      title,
      tab,
      body,
      foot: legal,
      test: o.test,
      manage: o.manage && o.start ? { href: at(`${o.start}/manage`), waiting: o.manage.waiting } : null,
    });
  const card = (title: string, inner: string) =>
    `<section class="card">${title ? `<h2>${esc(title)}</h2>` : ""}${inner}</section>`;
  const chev = `<span class="chevron" aria-hidden="true">›</span>`;

  // Before signing in: what Rally is, and one way in.
  const welcome = (inner: string) =>
    page(
      t(HUB_NAME),
      null,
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

  const home = (g: Group) => `https://${g.site.domain}`;

  if (o.tab === "me") {
    const check = `<svg class="hub-tick" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`;
    const choice = (href: string, label: string, on: boolean, lang?: string) =>
      `<a class="menu-row hub-choice" href="${href}"${lang ? ` lang="${lang}"` : ""}${on ? ' aria-current="true"' : ""}><span>${label}</span>${on ? check : ""}</a>`;
    // One at a time: waiting, or approved with the group not made yet; refused, one may apply again.
    const a = o.application;
    const own = (to: string, title: string, sub: string, end: string) =>
      card(
        t("我要建群"),
        `<a class="menu-row" href="${at(o.start + to)}"><span><strong>${esc(title)}</strong>${sub
          .split("\n")
          .map((line) => `<small>${esc(line)}</small>`)
          .join("")}</span>${end}</a>`,
      );
    // Nothing to open while it waits.
    const waits = (title: string, sub: string) =>
      card(
        t("我要建群"),
        `<div class="menu-row"><span><strong>${esc(title)}</strong><small>${esc(sub)}</small></span></div>`,
      );
    const start = !o.start
      ? ""
      : a?.status === "approved"
        ? own("/create", a.name, t("申请已通过，现在可以建群"), `<span class="hub-do">${t("去建群")}</span>`)
        : a?.status === "pending"
          ? waits(a.name, t("申请审核中，有结果会发邮件告诉你"))
          : own(
              "/apply",
              t("申请创建群"),
              a
                ? t("「{name}」没有通过，可以修改以后再申请", { name: a.name }) +
                    (a.note ? `\n${t("审核的人说：{note}", { note: a.note })}` : "")
                : t("想自己组织打球？申请通过后就可以建自己的群。"),
              chev,
            );
    // 语言 opens by a tap, no script: what is chosen now, and the choices under it.
    const language = `<details class="hub-pick"><summary class="menu-row"><span><strong>${t("语言")}</strong></span><span class="hub-now">${
      LANGS.find((l) => l.id === o.lang)?.name ?? ""
    }${chev}</span></summary>${LANGS.map((l) => choice(`/lang/${l.id}`, l.name, l.id === o.lang, l.id)).join("")}</details>`;
    // 外观 is the groups' own, one for Rally and every group: chosen on their website's page.
    const looks = o.start
      ? `<a class="menu-row" href="${at(`${o.start}/looks`)}"><span><strong>${t("外观")}</strong><small>${t(
          "风格、强调色、深浅色，Rally 和每个群都一样",
        )}</small></span>${chev}</a>`
      : "";
    // 推送通知 is one for the website on this phone, with a switch per group: on the groups' website too.
    const pushes = o.start
      ? `<a class="menu-row" href="${at(`${o.start}/push`)}"><span><strong>${t("推送通知")}</strong><small>${t(
          "新活动、账单出来时通知你，可以选接收哪些群的",
        )}</small></span>${chev}</a>`
      : "";
    return page(
      t("我的"),
      "me",
      `<main>${card(
        "",
        `<div class="hub-me"><span class="hub-face">${initial(o.email)}</span><span><strong>${esc(o.email)}</strong><small>${t("Google 账号")}</small></span></div>`,
      )}
${start}${card(t("设置"), `<div class="hub-rows">${pushes}${looks}${language}</div>`)}
${card(t("账号"), `<form method="post" action="/logout"><button class="button secondary block">${t("退出登录")}</button></form>`)}</main>`,
    );
  }

  const events = o.groups
    .flatMap((g) => g.events.map((e) => ({ g, e })))
    .sort((a, b) => (a.e.date + a.e.startTime).localeCompare(b.e.date + b.e.startTime));
  const status = (e: HubEvent) =>
    e.signedUp
      ? `<span class="hub-chip"><i class="ok"></i>${t("我已报名")}</span>`
      : e.status === "open"
        ? `<span class="hub-chip"><i class="open"></i>${t("报名中")}</span>`
        : `<span class="hub-chip">${t("报名已截止")}</span>`;
  const md = (date: string) => {
    const [, month, day] = date.split("-").map(Number);
    return `${month}/${day}`;
  };

  if (o.tab === "events") {
    // A card an event: its group, the date large, 报名 / 查看 in the corner.
    const one = ({ g, e }: { g: Group; e: HubEvent }) =>
      `<a class="card hub-ev ${tone(g.site.color)}" href="${at(`${home(g)}/e/${e.code}`)}"><span class="hub-grp"><i class="hub-dot"></i>${esc(named(o.lang, g.name))}</span>
<span class="hub-date">${md(e.date)}<small>${esc(weekday(o.lang, e.date))} ${e.startTime}–${e.endTime}</small></span>
<span class="hub-what">${esc(e.title || e.location)}${e.title && e.location ? `<small> · ${esc(e.location)}</small>` : ""}</span>
<span class="hub-foot">${status(e)}<span class="hub-chip">${t("{n} 人", { n: e.headcount })}</span><span class="button hub-cta">${
        e.signedUp || e.status !== "open" ? t("查看") : t("报名")
      }</span></span></a>`;
    return page(
      t("活动"),
      "events",
      `<main><h2 class="section-title">${t("近期活动")}</h2>${
        events.length ? events.map(one).join("") : card("", `<p class="muted">${t("最近没有活动。")}</p>`)
      }</main>`,
    );
  }

  // 我的群: each group a row, with its next event, what is owed, and 管理 for those who run it.
  const row = (g: Group) => {
    const m = g.member;
    const next = [...(m.pending ? [] : g.events)].sort((a, b) =>
      (a.date + a.startTime).localeCompare(b.date + b.startTime),
    )[0];
    const role = ROLES[m.role] ? t(ROLES[m.role]!) : "";
    const owe = m.unpaidCents ? `<span class="hub-chip owe">$${money(m.unpaidCents)}</span>` : "";
    const manage =
      role && !m.pending ? `<a class="hub-chip hub-mng" href="${at(`${home(g)}/admin/google`)}">${t("管理")}</a>` : "";
    const when = next
      ? `<small><b>${md(next.date)}</b> ${esc(weekday(o.lang, next.date))} ${next.startTime}</small>`
      : `<small>${m.pending ? t("已申请，等群主审核") : t("最近没有活动。")}</small>`;
    const chips = `${next ? status(next) : ""}${m.pending ? `<span class="hub-chip">${t("等待审核")}</span>` : ""}${owe}${manage}`;
    return `<div class="hub-g ${tone(g.site.color)}"><span class="hub-face">${initial(named(o.lang, g.name))}</span><span class="hub-x"><a class="hub-go" href="${at(
      `${home(g)}/me`,
    )}"><strong>${esc(named(o.lang, g.name))}</strong></a>${when}<small class="hub-who">${[esc(m.name), role]
      .filter(Boolean)
      .join(" · ")}</small>${chips ? `<span class="hub-chips">${chips}</span>` : ""}</span>${chev}</div>`;
  };
  // Most come to play: the first page offers 加群, and starting a group is under 我的 (Ke Li 2026-12-24).
  const add = o.start
    ? card(
        t("加群"),
        `<p class="muted">${t("扫群的二维码，或者填群号。")}</p><a class="button block hub-add" href="${at(`${o.start}/join`)}">${t("加群")}</a>`,
      )
    : "";
  const bills = o.groups.filter((g) => g.member.unpaidCents > 0);
  const owed = bills.length
    ? card(
        t("待付款"),
        `<div class="hub-rows">${bills
          .map(
            (g) =>
              `<a class="menu-row" href="${at(`${home(g)}/me`)}"><span><strong>$${money(g.member.unpaidCents)}</strong><small>${esc(
                named(o.lang, g.name),
              )} · ${t("待付款")}</small></span><span class="hub-do">${t("去付款")}</span></a>`,
          )
          .join("")}</div>`,
      )
    : "";
  const body = o.groups.length
    ? `${card(t("我的群"), `<div class="hub-rows">${o.groups.map(row).join("")}</div>`)}${owed}${add}`
    : `${card(
        t("还没有找到你加入的群"),
        `<p class="muted">${esc(
          t("点「加群」填群号，或者扫群的二维码。用这个 Google 账号（{email}）加入以后，群和活动就会出现在这里。", {
            email: o.email,
          }),
        )}</p>`,
      )}${add}`;
  return page(t(HUB_NAME), "groups", `<main>${body}</main>`);
}
