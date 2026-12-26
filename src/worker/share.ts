import { formatDateZh, formatInstantZh } from "../shared/time";
import { shareLink } from "../shared/invite";
import type { Env } from "./env";
import { sharedEvent } from "./eventShares";
import { summaries, type EventRow } from "./events";
import { appNameFor } from "../shared/rules";
import { appNames, isStaging, siteTitle } from "./site";
import { zoneOf } from "./zone";

/**
 * Link previews. WeChat, iMessage and Telegram read the page's <title>, description and og:*
 * tags without running any script, so the Worker fills them in for the home page and for each
 * event page before handing back the usual single-page app.
 */
export interface ShareMeta {
  title: string;
  description: string;
  url: string;
}

const TAGLINE = "报名、结算、付款，一个链接搞定。";

export async function homeMeta(env: Env): Promise<ShareMeta> {
  return { title: await siteTitle(env), description: TAGLINE, url: `${env.SITE_ORIGIN}/` };
}

/** "HappyTuesday 比赛 · 10月6日 周二" / "19:00–21:00 · Bay Badminton Center · 已报名 8 人 · 截止 …". */
export async function eventMeta(env: Env, code: string): Promise<ShareMeta | null> {
  const row = await env.DB.prepare("SELECT * FROM events WHERE code = ? ORDER BY start_at DESC LIMIT 1")
    .bind(code.toUpperCase())
    .first<EventRow>();
  if (!row) return null;
  const [e] = await summaries(env, [row]);
  const date = formatDateZh(e!.date);
  const parts = [`${e!.startTime}–${e!.endTime}`, e!.location, `已报名 ${e!.headcount} 人`];
  if (e!.status === "open" && !e!.noDeadline) parts.push(`报名截止 ${formatInstantZh(e!.deadlineAt, zoneOf(env))}`);
  if (e!.status === "cancelled") parts.unshift("已取消");
  return {
    title: `${e!.title ? `${e!.title} · ` : ""}${date} 羽毛球 · ${await siteTitle(env)}`,
    description: parts.join(" · "),
    url: `${env.SITE_ORIGIN}/e/${e!.code}`,
  };
}

/**
 * An event's share link (eventShares.ts) in a chat: when and where, for whoever it is passed to. It
 * names no group, and a link that is over shows the website's own preview.
 */
export async function sharedMeta(site: Env, token: string): Promise<ShareMeta | null> {
  const found = await sharedEvent(site, token, false).catch(() => null);
  if (!found) return null;
  const [e] = await summaries(found.env, [found.e]);
  return {
    title: `${e!.title ? `${e!.title} · ` : ""}${formatDateZh(e!.date)} 羽毛球`,
    description: [`${e!.startTime}–${e!.endTime}`, e!.location, `已报名 ${e!.headcount} 人`].join(" · "),
    url: shareLink(new URL(site.SITE_ORIGIN).origin, token),
  };
}

/** Rewrites the app's index.html with the given preview tags. */
export function withShareMeta(
  page: Response,
  meta: ShareMeta,
  origin: string,
  staging = false,
  appTitle?: string,
): Response {
  if (staging) meta = { ...meta, title: `【测试】${meta.title}` };
  const set = (value: string) => ({
    element(el: Element) {
      el.setAttribute("content", value);
    },
  });
  const image = `${origin}/og-image.jpg`;
  // iPhone's 添加到主屏幕 offers this as the icon's name: the site's 桌面图标名称, not the page's title.
  const rewriter = new HTMLRewriter();
  if (appTitle) rewriter.on('meta[name="apple-mobile-web-app-title"]', set(appTitle));
  return rewriter
    .on("title", {
      element(el) {
        el.setInnerContent(meta.title);
      },
    })
    .on('meta[name="description"]', set(meta.description))
    .on('meta[property="og:title"]', set(meta.title))
    .on('meta[property="og:description"]', set(meta.description))
    .on('meta[property="og:image"]', set(image))
    .on("head", {
      element(el) {
        el.append(`<meta property="og:url" content="${escapeAttr(meta.url)}" />`, { html: true });
      },
    })
    .transform(page);
}

const escapeAttr = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

/** The app shell from the static assets, with preview tags for this URL. */
export async function sharePage(env: Env, request: Request, meta: ShareMeta | null): Promise<Response> {
  const url = new URL(request.url);
  // No conditional headers: a 304 would hand back a cached page without these tags.
  const page = await env.ASSETS.fetch(new Request(`${url.origin}/`));
  if (!meta || !page.ok || !(page.headers.get("content-type") ?? "").includes("text/html")) return page;
  // Simplified until the page runs: it then switches to the visitor's language.
  const { names, title } = await appNames(env);
  return withShareMeta(page, meta, env.SITE_ORIGIN, isStaging(env), appNameFor(names, "zh-CN", title));
}
