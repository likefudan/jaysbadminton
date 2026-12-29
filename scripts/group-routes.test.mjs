// node --test scripts/*.test.mjs : which requests at Rally's address reach the groups' Worker (group-routes.mjs).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { GROUP_ROUTES, routed } from "./group-routes.mjs";

const reaches = (address) => routed(GROUP_ROUTES, address);

test("a route with no * takes no query, as on Cloudflare", () => {
  assert.equal(routed(["/sw.js"], "/sw.js"), true);
  assert.equal(routed(["/sw.js"], "/sw.js?v=2"), false);
  assert.equal(routed(["/sw.js*"], "/sw.js?v=2"), true);
  assert.equal(routed(["/g/*"], "/g/south/me?add=1"), true);
  assert.equal(routed(["/g/*"], "/groups"), false);
});

test("what Android needs to install the app reaches the groups' Worker, asked the way the pages ask", () => {
  // The pages name the manifest with the visitor's language (src/web/site.ts): if that changes, so must this.
  assert.match(readFileSync("src/web/site.ts", "utf8"), /`\/manifest\.webmanifest\?lang=\$\{lang\}`/);
  for (const lang of ["zh-CN", "zh-TW", "en"]) assert.ok(reaches(`/manifest.webmanifest?lang=${lang}`), lang);
  assert.ok(reaches("/manifest.webmanifest"));
  // Every icon the manifest names, and the service worker.
  const manifest = JSON.parse(readFileSync("src/web/public/manifest.webmanifest", "utf8"));
  for (const { src } of manifest.icons) {
    assert.ok(reaches(src), src);
    assert.ok(reaches(`${src}?v=1`), `${src} with a query`);
  }
  for (const s of manifest.shortcuts) assert.ok(reaches(`/g/south${s.url}`), s.url);
  assert.ok(reaches("/sw.js"));
  assert.ok(reaches("/sw.js?v=1"));
  assert.ok(reaches("/apple-touch-icon.png?v=1"));
});

test("the pages and files of the groups reach it, with a query or without", () => {
  const theirs = ["/g/south", "/g/south/me?add=1", "/groups", "/groups/events?x=1", "/j", "/j/abc", "/e/26-1105"];
  theirs.push("/privacy?lang=en", "/terms", "/owner-terms", "/assets/app.js", "/theme-init.js", "/favicon.svg");
  theirs.push("/device", "/device.js", "/device?lang=en");
  theirs.push("/api/health", "/api/public/home?x=1", "/api/groups", "/api/telegram/webhook", "/robots.txt");
  for (const address of theirs) assert.ok(reaches(address), address);
});

test("the 总入口 keeps its own addresses", () => {
  const rallys = ["/", "/?error=1", "/login", "/enter?to=%2Fgroups", "/home.json", "/app.js", "/dev", "/apply"];
  rallys.push("/.well-known/jwks.json", "/api/app/groups", "/auth/callback", "/logout", "/app.css", "/hub.css");
  rallys.push("/health", "/api/users", "/api/state", "/api/release", "/api/releases");
  for (const address of rallys) assert.ok(!reaches(address), address);
});
