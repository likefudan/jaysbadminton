import type { Context } from "hono";
import type { Env } from "./env";
import { sessionInfo } from "./googleAuth";
import { siteInfo } from "./routes/public";

/**
 * What every page asks for first, written into the page itself: the site's name and theme and who is
 * signed in. The page would otherwise wait for its script, then ask, then draw (src/web/api.ts reads
 * this). The keys are the API addresses whose answers these are.
 */
export const BOOT_ID = "boot";
/** On <html>, where the whole website is shown at the address a group had before (oldAddress.ts). */
export const WHOLE_ATTRIBUTE = "data-whole-site";
export const VERSION_ATTRIBUTE = "data-version";

/** A request header for a page without it: the browser tests that answer those addresses themselves. */
export const PLAIN_PAGE_HEADER = "X-Plain-Page";

/*
 * The code of pages most visitors never open is in files of their own (src/web/main.tsx), which the
 * browser would only learn of once the main script has run. A page that needs one names it, with what
 * it imports and its styles, so all of it is fetched side by side. From the build's list of files
 * (vite.config.ts): the names change with every release.
 */
const OWN_CODE: [page: RegExp, source: string][] = [
  [/^\/groups\/manage(\/|$)/, "pages/Manage.tsx"],
  [/^\/groups(\/|$)/, "pages/Groups.tsx"],
  [/^\/admin(\/|$)/, "pages/adminPages.ts"],
  [/^\/(privacy|terms|owner-terms)$/, "pages/Legal.tsx"],
];
type Chunk = { file?: string; name?: string; src?: string; css?: string[]; imports?: string[]; isEntry?: boolean };
type Chunks = Record<string, Chunk>;
/**
 * A page's code in the build's list: under its source's name while no other file of the build imports
 * it. Once one does (管理 imports parts of Rally's pages) the build lists it as a shared file, under the
 * file's own name, which changes with every release: then it is the one with no source that is named
 * after the page.
 */
function codeOf(all: Chunks, source: string): string | undefined {
  if (all[source]) return source;
  const name = /([^/]+)\.tsx?$/.exec(source)?.[1];
  return Object.entries(all).find(([, c]) => !c.src && c.name === name && /\.js$/.test(c.file ?? ""))?.[0];
}
// For the isolate's life: a release starts new ones. Not kept when it could not be read.
let chunks: Promise<Chunks | null> | null = null;
const FILE = /^assets\/[\w.-]+\.(js|css)$/;

async function ownCode(env: Env, url: string, path: string): Promise<string> {
  const source = OWN_CODE.find(([page]) => page.test(path))?.[1];
  if (!source) return "";
  chunks ??= env.ASSETS.fetch(new Request(new URL("/chunks.json", url)))
    .then((res) => (res.ok ? res.json<Chunks>() : null))
    .catch(() => null);
  const all = await chunks;
  if (!all) {
    chunks = null;
    return "";
  }
  const scripts = new Set<string>();
  const styles = new Set<string>();
  const take = (name: string, depth = 0) => {
    const chunk = all[name];
    // The main script and its styles are in the page already.
    if (!chunk || chunk.isEntry || depth > 5) return;
    if (chunk.file && FILE.test(chunk.file)) scripts.add(chunk.file);
    for (const css of chunk.css ?? []) if (FILE.test(css)) styles.add(css);
    for (const next of chunk.imports ?? []) take(next, depth + 1);
  };
  const own = codeOf(all, source);
  if (own) take(own);
  return [
    ...[...scripts].map((file) => `<link rel="modulepreload" href="/${file}">`),
    ...[...styles].map((file) => `<link rel="preload" as="style" href="/${file}">`),
  ].join("");
}

const NO_GROUP = /^\/g\/[^/]+(\/|$)/;

export async function withBoot<E extends { Bindings: Env }>(c: Context<E>, page: Response): Promise<Response> {
  if (c.req.header(PLAIN_PAGE_HEADER) || !page.ok || !(page.headers.get("content-type") ?? "").includes("text/html"))
    return page;
  let json: string;
  let links = "";
  // Under a 群号 that is no group's, or one this visitor is not in (gate.ts): the page says so at once.
  if (!c.env.GROUP && c.env.DIRECTORY && NO_GROUP.test(c.req.path))
    json = JSON.stringify({ "/api/public/site": { nogroup: true } });
  else
    try {
      const [site, session, own] = await Promise.all([
        siteInfo(c.env),
        sessionInfo(c),
        ownCode(c.env, c.req.url, c.req.path).catch(() => ""),
      ]);
      links = own;
      json = JSON.stringify({ "/api/public/site": site, "/api/auth/session": session });
    } catch (err) {
      // The page still works without it: it asks as before.
      console.error("boot data failed:", err);
      return page;
    }
  // Never a closing tag or a comment opener inside the script element.
  const safe = json
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
  return new HTMLRewriter()
    .on("html", {
      element(el) {
        // The whole website at a group's old address: one service worker for all of it (src/web/base.ts).
        if (c.env.AT) el.setAttribute(WHOLE_ATTRIBUTE, "");
        // The release this page came from: one left open keeps the version it was loaded with, which
        // 问题反馈 sends along (public/device.js).
        if (c.env.APP_VERSION) el.setAttribute(VERSION_ATTRIBUTE, c.env.APP_VERSION);
      },
    })
    .on("head", {
      element(el) {
        el.append(`${links}<script type="application/json" id="${BOOT_ID}">${safe}</script>`, { html: true });
      },
    })
    .transform(page);
}
