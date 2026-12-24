// Rally, the 总入口's own pages (hub.ts), in the app's look (运动风, as the app's 「我的群」 tiles; Ke Li
// 2026-12-24): a tab bar at the bottom with 我的群 (the groups as tiles), 活动 (coming events of all of
// them) and 我的 (a group of one's own, language, light/dark, the account and signing out). 管理, for
// the 超级管理员 and the 审核员 only, is the website of all groups' (src/web/pages/Manage.tsx), in the
// same look. The Release Service is not reached from here: it has its own address. Drawn by the server, no script: everything a site said
// is escaped, and links go only to the known sites' own addresses.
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

/** 浅色 / 深色, or as the phone is: a cookie, like the language. */
export type Mode = "auto" | "light" | "dark";
export const MODES: Mode[] = ["auto", "light", "dark"];
export const MODE_COOKIE = "ops-mode";
export const isMode = (s: unknown): s is Mode => MODES.includes(s as Mode);
export function modeOf(req: Request): Mode {
  for (const part of (req.headers.get("Cookie") ?? "").split(/;\s*/)) {
    const [k, v] = part.split("=");
    if (k === MODE_COOKIE && isMode(v)) return v;
  }
  return "auto";
}
const MODE_NAME: Record<Mode, string> = { auto: "跟随系统", light: "浅色", dark: "深色" };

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

/** Every Rally page: the big title, the page, and the tab bar (none before signing in). */
function frame(o: {
  lang: Lang;
  mode: Mode;
  title: string;
  tab: Tab | null;
  body: string;
  /** The 管理 tab, for those who have it. */
  manage?: { href: string; waiting: number } | null;
  /** Rally's test site says so on every page, in the test site's purple. */
  test?: boolean;
}): string {
  const t = (key: string) => tr(o.lang, key);
  const icon = (paths: string) =>
    `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
  const manage = o.manage
    ? `<a href="${o.manage.href}">${icon(MANAGE_ICON)}<span>${t("管理")}</span>${
        o.manage.waiting ? `<i class="dotn">${Math.min(o.manage.waiting, 99)}</i>` : ""
      }</a>`
    : "";
  const tabs = o.tab
    ? `<nav class="tabs${manage ? " four" : ""}" aria-label="${esc(t("主导航"))}">${(Object.keys(TAB_PATH) as Tab[])
        .map(
          (k) =>
            `<a href="${TAB_PATH[k]}"${k === o.tab ? ' class="on" aria-current="page"' : ""}>${icon(ICONS[k])}<span>${t(TAB_NAME[k])}</span></a>`,
        )
        .join("")}${manage}</nav>`
    : "";
  return `<!doctype html><html lang="${o.lang}"${o.mode === "auto" ? "" : ` data-mode="${o.mode}"`}><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex"><title>${esc(o.title)}</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Ccircle cx='8' cy='8' r='7' fill='%23${o.test ? "8a63d2" : "d38a6c"}'/%3E%3C/svg%3E">
<link rel="stylesheet" href="/hub.css"></head><body${o.tab ? ' class="has-tabs"' : ""}>
<div class="scrim"></div>${o.test ? `<i class="testsite">${t("测试站")}</i>` : ""}${o.body}${tabs}</body></html>`;
}

export function homePage(o: {
  lang: Lang;
  mode: Mode;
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
  const legal = `<p class="legal"><a href="https://${o.legal}/privacy">${t("隐私政策")}</a> · <a href="https://${o.legal}/terms">${t("使用条款")}</a></p>`;
  const page = (title: string, tab: Tab | null, body: string) =>
    frame({
      lang: o.lang,
      mode: o.mode,
      title,
      tab,
      body,
      test: o.test,
      manage: o.manage && o.start ? { href: at(`${o.start}/manage`), waiting: o.manage.waiting } : null,
    });

  // Before signing in, as the app's login: Rally on its colour, and one way in.
  const welcome = (inner: string) =>
    page(
      t(HUB_NAME),
      null,
      `<main class="login"><div class="hero"><span class="mark">${MARK}</span><h1>${t(HUB_NAME)}</h1><p>${t(
        "用 Google 登录，查看你加入的羽毛球群和近期活动。",
      )}</p></div><div class="actions">${inner}<p class="langs">${LANGS.map((l) =>
        l.id === o.lang ? `<b>${l.name}</b>` : `<a href="/lang/${l.id}" lang="${l.id}">${l.name}</a>`,
      ).join(" · ")}</p>${legal}</div></main>`,
    );
  if (o.problem) return welcome(`<p class="msg"><b>${t("还不能用")}</b><br>${esc(o.problem)}</p>`);
  if (!o.email)
    return welcome(
      `${o.error ? `<p class="msg">${t("登录没有完成，请再试一次。")}</p>` : ""}<a class="big" href="/login">${t("用 Google 登录")}</a>`,
    );

  const home = (g: Group) => `https://${g.site.domain}`;
  const head = (title: string) => `<header class="head"><h1>${esc(title)}</h1></header>`;

  if (o.tab === "me") {
    const check = `<svg class="tick" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`;
    const choice = (href: string, label: string, on: boolean, lang?: string) =>
      `<a class="row" href="${href}"${lang ? ` lang="${lang}"` : ""}${on ? ' aria-current="true"' : ""}><span>${label}</span>${on ? check : ""}</a>`;
    // One at a time: waiting, or approved with the group not made yet; refused, one may apply again.
    const a = o.application;
    const own = (to: string, title: string, sub: string, end: string) =>
      `<p class="sect">${t("我要建群")}</p><div class="list"><a class="row" href="${at(o.start + to)}"><span><b>${esc(
        title,
      )}</b><small>${esc(sub)}</small></span>${end}</a></div>`;
    // Nothing to open while it waits.
    const waits = (title: string, sub: string) =>
      `<p class="sect">${t("我要建群")}</p><div class="list"><div class="row"><span><b>${esc(
        title,
      )}</b><small>${esc(sub)}</small></span></div></div>`;
    const chev = `<i class="chev">›</i>`;
    const start = !o.start
      ? ""
      : a?.status === "approved"
        ? own("/create", a.name, t("申请已通过，现在可以建群"), `<span class="do">${t("去建群")}</span>`)
        : a?.status === "pending"
          ? waits(a.name, t("申请审核中，有结果会发邮件告诉你"))
          : own(
              "/apply",
              t("申请创建群"),
              a
                ? t("「{name}」没有通过，可以修改以后再申请", { name: a.name })
                : t("想自己组织打球？申请通过后就可以建自己的群。"),
              chev,
            );
    // Opened by a tap, no script: what is chosen now, and the choices under it.
    const setting = (label: string, now: string, choices: string) =>
      `<details><summary class="row"><span>${label}</span><span class="now">${now}<i class="chev">›</i></span></summary>${choices}</details>`;
    return page(
      t("我的"),
      "me",
      `<main class="wrap">${head(t("我的"))}
<div class="me"><span class="face">${initial(o.email)}</span><span class="who"><b>${esc(o.email)}</b><small>${t("Google 账号")}</small></span></div>
${start}<p class="sect">${t("设置")}</p><div class="list">${setting(
        t("语言"),
        LANGS.find((l) => l.id === o.lang)?.name ?? "",
        LANGS.map((l) => choice(`/lang/${l.id}`, l.name, l.id === o.lang, l.id)).join(""),
      )}${setting(
        t("外观"),
        t(MODE_NAME[o.mode]),
        MODES.map((m) => choice(`/mode/${m}`, t(MODE_NAME[m]), m === o.mode)).join(""),
      )}</div>
<p class="sect">${t("账号")}</p><div class="list"><form method="post" action="/logout"><button class="row out">${t("退出登录")}</button></form></div>
${legal}</main>`,
    );
  }

  const events = o.groups
    .flatMap((g) => g.events.map((e) => ({ g, e })))
    .sort((a, b) => (a.e.date + a.e.startTime).localeCompare(b.e.date + b.e.startTime));
  const status = (e: HubEvent) =>
    e.signedUp
      ? `<span class="chip"><i class="ok"></i>${t("我已报名")}</span>`
      : e.status === "open"
        ? `<span class="chip"><i class="open"></i>${t("报名中")}</span>`
        : `<span class="chip">${t("报名已截止")}</span>`;
  const md = (date: string) => {
    const [, month, day] = date.split("-").map(Number);
    return `${month}/${day}`;
  };

  if (o.tab === "events") {
    // The groups' sites' event card: the date large on the group's colour, 报名 / 查看 in the corner.
    const card = ({ g, e }: { g: Group; e: HubEvent }) =>
      `<a class="ev ${tone(g.site.color)}" href="${at(`${home(g)}/e/${e.code}`)}"><span class="evgrp">${esc(named(o.lang, g.name))}</span>
<span class="evdate">${md(e.date)}<small>${esc(weekday(o.lang, e.date))} ${e.startTime}–${e.endTime}</small></span>
<span class="evwhat">${esc(e.title || e.location)}${e.title && e.location ? `<small> · ${esc(e.location)}</small>` : ""}</span>
<span class="evfoot">${status(e)}<span class="chip">${t("{n} 人", { n: e.headcount })}</span><span class="cta">${
        e.signedUp || e.status !== "open" ? t("查看") : t("报名")
      }</span></span></a>`;
    return page(
      t("活动"),
      "events",
      `<main class="wrap">${head(t("近期活动"))}${
        events.length ? events.map(card).join("") : `<div class="empty">${t("最近没有活动。")}</div>`
      }</main>`,
    );
  }

  // 我的群: each group a tile, the next event large on its colour, as in the app.
  const tile = (g: Group) => {
    const m = g.member;
    const next = [...(m.pending ? [] : g.events)].sort((a, b) =>
      (a.date + a.startTime).localeCompare(b.date + b.startTime),
    )[0];
    const role = ROLES[m.role] ? t(ROLES[m.role]!) : "";
    const owe = m.unpaidCents ? `<span class="chip owe">$${money(m.unpaidCents)}</span>` : "";
    const manage = role && !m.pending ? `<a class="mng" href="${at(`${home(g)}/admin/google`)}">${t("管理")}</a>` : "";
    const go = `<a class="go" href="${at(`${home(g)}/me`)}"><b class="name">${esc(named(o.lang, g.name))}</b></a>`;
    const who = `<small class="who">${[esc(m.name), role].filter(Boolean).join(" · ")}</small>`;
    if (next)
      return `<div class="tile ${tone(g.site.color)}">${go}<span class="date">${md(next.date)}</span><small>${esc(
        weekday(o.lang, next.date),
      )} ${next.startTime}</small>${who}<span class="chips">${status(next)}${owe}${manage}</span></div>`;
    return `<div class="tile quiet ${tone(g.site.color)}"><span class="face">${initial(named(o.lang, g.name))}</span>${go}${
      m.pending
        ? `<small class="later">${t("已申请，等群主审核")}</small>`
        : `<small class="later">${t("最近没有活动。")}</small>`
    }${who}<span class="chips">${m.pending ? `<span class="pill">${t("等待审核")}</span>` : ""}${owe}${manage}</span></div>`;
  };
  // Straight to the form (Ke Li 2026-12-24: the page between only had the same button again). One waiting
  // is under 我的; one approved goes on to making the group.
  const applied = o.application?.status;
  const add =
    !o.start || applied === "pending"
      ? ""
      : applied === "approved"
        ? `<a class="tile add" href="${at(`${o.start}/create`)}"><span class="plus">+</span>${t("去建群")}</a>`
        : `<a class="tile add" href="${at(`${o.start}/apply`)}"><span class="plus">+</span>${t("申请创建群")}</a>`;
  const bills = o.groups
    .filter((g) => g.member.unpaidCents > 0)
    .map(
      (g) =>
        `<a class="bill" href="${at(`${home(g)}/me`)}"><span class="text"><b>$${money(g.member.unpaidCents)}</b><small>${esc(
          named(o.lang, g.name),
        )} · ${t("待付款")}</small></span><span class="pay">${t("去付款")}</span></a>`,
    )
    .join("");
  const body = o.groups.length
    ? `<div class="tiles">${o.groups.map(tile).join("")}${add}</div>${bills}`
    : `<div class="empty"><b>${t("还没有找到你加入的群")}</b><p>${esc(
        t("用这个 Google 账号（{email}）在群自己的网站上加入后，群和活动就会出现在这里。", { email: o.email }),
      )}</p></div>${add ? `<div class="tiles">${add}</div>` : ""}`;
  return page(t(HUB_NAME), "groups", `<main class="wrap">${head(t("我的群"))}${body}</main>`);
}
