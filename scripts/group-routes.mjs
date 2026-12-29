// The addresses the website of all groups answers at badminton.llmat.dev, which it shares with the 总入口
// (ops/): a route for each on the groups' Worker, in front of the 总入口's. Every other address goes on to
// the 总入口. /login is not among them on purpose: it is the 总入口's own. Used by site-config.mjs.

// /j/<code>: the join address an invitation's QR code holds; /e/<token>: an event's share link
// (src/shared/invite.ts).
const pages = ["/g/*", "/groups*", "/j", "/j/*", "/e/*", "/privacy*", "/terms*", "/owner-terms*"];
// 设备信息: a page that needs none of the app's code (src/web/public/device.html and device.js).
pages.push("/device*");
// A route with no * matches only when nothing follows it, a query included: the pages ask for
// /manifest.webmanifest?lang=…, which went on to the 总入口, was answered 401, and Android's Chrome could no
// longer install the app (2026-12-28). So an address that may be asked with a query ends in *.
const files = ["/assets/*", "/splash/*", "/site-icons/*", "/theme-init.js*", "/favicon*", "/icon*"];
files.push("/apple-touch-icon.png*", "/og-image.jpg*", "/manifest.webmanifest*", "/sw.js*");
// What crawlers and the phones' app links ask of the address: the groups' to answer, as their pages are.
// The 总入口 keeps the rest of /.well-known/ (its keys).
files.push("/robots.txt*", "/.well-known/assetlinks.json*", "/.well-known/apple-app-site-association*");
const api = ["/api/auth/*", "/api/public/*", "/api/groups*", "/api/hub/*", "/api/telegram/webhook*", "/api/health*"];
api.push("/api/csp-report*", "/api/ops/groups*", "/api/release-notice*");

/** The paths' patterns, without the address in front. */
export const GROUP_ROUTES = [...pages, ...files, ...api];

/**
 * Whether one of `patterns` takes the request for `address` (path and query), as Cloudflare matches a
 * route: the whole address has to fit, the query too, and * stands for anything, nothing included.
 */
export const routed = (patterns, address) =>
  patterns.some((p) =>
    new RegExp(
      `^${p
        .split("*")
        .map((s) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
        .join(".*")}$`,
    ).test(address),
  );
