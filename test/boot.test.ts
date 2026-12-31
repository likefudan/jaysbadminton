import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import worker from "../src/worker/index";
import { ORIGIN } from "./helpers";

// The app's page, as the static files hold it.
const assets = {
  fetch: async () =>
    new Response("<!doctype html><html><head><title>x</title></head><body></body></html>", {
      headers: { "Content-Type": "text/html; charset=utf-8" },
    }),
} as unknown as Fetcher;

const get = async (path: string, headers: Record<string, string> = {}) => {
  const ctx = createExecutionContext();
  const res = await worker.fetch(new Request(`${ORIGIN}${path}`, { headers }), { ...env, ASSETS: assets }, ctx);
  await waitOnExecutionContext(ctx);
  return res;
};
const boot = (html: string) => /<script type="application\/json" id="boot">(.*?)<\/script>/.exec(html)?.[1];

describe("pages of the app", () => {
  it("come with the site and the session written in, on any page address", async () => {
    await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('site_title', '</script><b>')").run();
    for (const path of ["/", "/me", "/admin/some-token", "/board", "/no/such/page"]) {
      const res = await get(path);
      expect(res.status, path).toBe(200);
      expect(res.headers.get("Cache-Control")).toBe("no-store");
      const json = boot(await res.text());
      expect(json, path).toBeTruthy();
      // Nothing in it can end the script element early.
      expect(json).not.toContain("<");
      const data = JSON.parse(json!);
      expect(data["/api/auth/session"]).toMatchObject({ signedIn: false, hasMember: false });
      expect(data["/api/public/site"]).toMatchObject({ title: "</script><b>", staging: false });
    }
  });

  it("says the same as the two addresses it stands in for", async () => {
    const data = JSON.parse(boot(await (await get("/me")).text())!);
    expect(data["/api/public/site"]).toEqual(await (await get("/api/public/site")).json());
    expect(data["/api/auth/session"]).toEqual(await (await get("/api/auth/session")).json());
  });

  it("name the files of a page whose code is not in the main script, for the browser to fetch at once", async () => {
    const page = await assets.fetch(new Request(ORIGIN));
    const built = {
      fetch: async (req: Request) =>
        new URL(req.url).pathname === "/chunks.json"
          ? Response.json({
              "index.html": { file: "assets/index-a.js", css: ["assets/index-a.css"], isEntry: true },
              "pages/Groups.tsx": {
                file: "assets/Groups-b.js",
                css: ["assets/Groups-b.css"],
                imports: ["index.html", "_Zone-c.js"],
              },
              "_Zone-c.js": { file: "assets/Zone-c.js", imports: ["index.html"] },
              "pages/Legal.tsx": { file: 'assets/"><script>.js' },
              // Imported by another file of the build as well: listed under its file's name, with no source.
              "pages/adminPages.ts": { file: "assets/adminPages-d.js", src: "pages/adminPages.ts" },
              "_Manage-e.js": { file: "assets/Manage-e.js", name: "Manage", css: ["assets/Manage-e.css"] },
              "_Manage-e.css": { file: "assets/Manage-e.css", src: "_Manage-e.css" },
            })
          : page.clone(),
    } as unknown as Fetcher;
    const html = async (path: string) => {
      const ctx = createExecutionContext();
      const res = await worker.fetch(new Request(`${ORIGIN}${path}`), { ...env, ASSETS: built }, ctx);
      await waitOnExecutionContext(ctx);
      return res.text();
    };
    const groups = await html("/groups/events");
    expect(groups).toContain('<link rel="modulepreload" href="/assets/Groups-b.js">');
    expect(groups).toContain('<link rel="modulepreload" href="/assets/Zone-c.js">');
    expect(groups).toContain('<link rel="preload" as="style" href="/assets/Groups-b.css">');
    // Never the main script's own, which the page names itself; nothing on a page that has all it needs.
    expect(groups).not.toContain("index-a");
    expect(await html("/me")).not.toContain("modulepreload");
    // A name that is no file of the build is left out.
    expect(await html("/privacy")).not.toContain("modulepreload");
    expect(boot(groups)).toBeTruthy();
    const manage = await html("/groups/manage");
    expect(manage).toContain('<link rel="modulepreload" href="/assets/Manage-e.js">');
    expect(manage).toContain('<link rel="preload" as="style" href="/assets/Manage-e.css">');
    expect(manage).not.toContain("Groups-b");
  });

  it("come plain when asked", async () => {
    expect(boot(await (await get("/me", { "X-Plain-Page": "1" })).text())).toBeUndefined();
  });

  it("are not the answer for a file that is gone, nor for the API", async () => {
    for (const path of ["/assets/index-old.js", "/old-icon.png", "/api/nothing", "/export/x"]) {
      const res = await get(path);
      expect(res.status, path).toBe(404);
      expect(res.headers.get("Cache-Control")).toBe("no-store");
    }
  });
});
