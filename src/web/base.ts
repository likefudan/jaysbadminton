/**
 * On the website of all groups a group's pages are below /g/<slug> (src/worker/groupEnv.ts), and the
 * same code runs there as on a group's own website. The pages go on naming addresses without that
 * part ("/me", "/api/public/site"); it is added here, where an address leaves the page's code: links
 * and pictures (startBase), requests (api.ts), and going somewhere (go). BASE is "" on a website of
 * its own, and there all of this changes nothing.
 *
 * Another group, and the website's own pages, are other pages to the browser: a link there names the
 * whole address (https://…) and opens afresh.
 */
import { options } from "preact";

const at = (globalThis as { location?: { origin: string; pathname: string } }).location;

export const BASE = /^\/g\/[a-z0-9-]+(?=\/|$)/.exec(at?.pathname ?? "")?.[0] ?? "";

/**
 * The whole website at the address a group had as a website of its own (src/worker/oldAddress.ts; the
 * Worker says so on <html>). The service worker that was there for the group, at "/", goes on looking
 * after all of it: it holds the push subscriptions people turned on there.
 */
export const WHOLE =
  (globalThis as { document?: Document }).document?.documentElement.hasAttribute("data-whole-site") ?? false;

/** 我的群, 建群 and the rest of /groups: the website's own pages, beside the groups. */
export const GROUPS_PAGES = /^\/groups([/?#]|$)/;

/**
 * What the service worker (sw.js) looks after: this site's pages, or on the website of all groups the
 * groups' (one for all of them, as a browser has one address for pushes). Null on 我的群 and the
 * other pages beside which the 总入口's own pages are.
 */
export const SW_SCOPE = WHOLE
  ? "/"
  : BASE
    ? "/g/"
    : /^\/(groups|privacy|terms|owner-terms)(\/|$)/.test(at?.pathname ?? "")
      ? null
      : "/";

/** The one that holds this browser's push subscription for all groups of the website (Push.tsx). */
export const SITE_SW_SCOPE = WHOLE ? "/" : "/g/";

/** This group's address, to show or share: "https://…" with no slash at the end. */
export const SITE = `${at?.origin ?? ""}${BASE}`;

/** An address on this site as the browser needs it: "/me" is "/g/sv-weekend/me". Others stay as they are. */
export const full = (path: string) =>
  !BASE || !path.startsWith("/") || path === BASE || path.startsWith(`${BASE}/`) ? path : BASE + path;

/** And back: the path as the pages know it. */
export const inner = (path: string) =>
  BASE && (path === BASE || path.startsWith(`${BASE}/`)) ? path.slice(BASE.length) || "/" : path;

/** The page being shown, as the pages know it. */
export const herePath = () => inner(location.pathname);

export const go = (path: string) => location.assign(full(path));

/** What a browser remembers about one group (its name and colours) is kept apart from the others'. */
export const ownKey = (key: string) => (BASE ? `${BASE}:${key}` : key);

const PAGES = BASE ? new RegExp(`^${BASE}(/|$)`) : GROUPS_PAGES.test(at?.pathname ?? "") ? GROUPS_PAGES : /^(?!\/g\/)/;

/**
 * The addresses the router answers itself: this group's, or on the website's own pages all but the groups'.
 * From /groups only those: on badminton.llmat.dev the home page beside them is the 总入口's (ops/).
 * Never /api/…: a link there (用 Google 登录, a file to download) is the server's to answer, and the
 * router would show 「页面不存在」 in its place. The router asks with a link's href as written, which
 * may be a whole address, so this is not a RegExp but answers as one.
 */
export const SCOPE = {
  test(href: string): boolean {
    let path = href;
    try {
      path = new URL(href, at?.origin ?? "http://localhost").pathname;
    } catch {
      // not an address: the router leaves it alone below or shows its own 404
    }
    return PAGES.test(path) && !inner(path).startsWith("/api/");
  },
};

/** Links and pictures drawn from now on get this group's address. */
export function startBase() {
  if (!BASE) return;
  const before = options.vnode;
  options.vnode = (vnode) => {
    const props = vnode.props as { href?: unknown; src?: unknown };
    if (vnode.type === "a" && typeof props.href === "string") props.href = full(props.href);
    // Only what this group keeps itself (头像): the site's own pictures are the same for all.
    if (vnode.type === "img" && typeof props.src === "string" && props.src.startsWith("/api/"))
      props.src = full(props.src);
    before?.(vnode);
  };
}
