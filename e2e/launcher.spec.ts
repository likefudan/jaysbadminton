import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

/**
 * The app's own first page (ios-app/www/launcher.js), outside the app. It shows no page of its own
 * (Ke Li 2026-12-25: the app and the website stay the same): it opens the website's pages, signed in as
 * the app's account, and says 「连不上网」 when the website can't be reached. A group on the website of
 * all groups is https://badminton.llmat.dev/g/<name>, one with its own website is that site.
 */
const HUB = "https://badminton.llmat.dev";
const GROUP = `${HUB}/g/sv-weekend`;

/** `reach`: whether the website can be reached at all; "refused": it answers, and refuses the app's pass. */
async function open(page: Page, query: string, prefs: Record<string, string>, reach: boolean | "refused" = true) {
  const entered: { origin: string }[] = [];
  await page.route("https://localhost/**", (r) => {
    const file = new URL(r.request().url()).pathname.slice(1) || "index.html";
    const type = file.endsWith(".js") ? "text/javascript" : file.endsWith(".css") ? "text/css" : "text/html";
    if (!/^(index\.html|config\.js|launcher\.(js|css))$/.test(file)) return r.fulfill({ status: 404 });
    return r.fulfill({ contentType: `${type}; charset=utf-8`, body: readFileSync(`ios-app/www/${file}`) });
  });
  const cors = {
    "Access-Control-Allow-Origin": "https://localhost",
    "Access-Control-Allow-Headers": "*, authorization, content-type",
  };
  await page.route(`${HUB}/**`, (r) => {
    const { pathname } = new URL(r.request().url());
    if (!reach) return r.abort("internetdisconnected");
    if (reach === "refused" && pathname.startsWith("/api/app/") && r.request().method() === "POST")
      return r.fulfill({ status: 401, headers: cors, json: { error: "login_failed" } });
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
    if (pathname === "/api/app/groups")
      return r.fulfill({
        headers: cors,
        json: {
          pass: "p2",
          account: { provider: "google", email: "ming@example.com" },
          groups: [
            { origin: GROUP, name: "SV 周末", color: "#6d8fb0", member: { name: "Ming" }, next: null },
            { origin: "https://sbbc.llmat.dev", name: "SBBC", color: "#3d7bd9", member: { name: "Ming" }, next: null },
          ],
        },
      });
    if (pathname === "/api/app/enter") {
      entered.push(r.request().postDataJSON());
      return r.fulfill({ headers: cors, json: { note: "a.b.c" } });
    }
    return r.fulfill({ contentType: "text/html", body: "the group" });
  });
  await page.addInitScript((p) => {
    if (location.origin === "https://localhost") for (const k in p) localStorage.setItem(k, p[k]!);
  }, prefs);
  await page.goto(`https://localhost/${query}`);
  return entered;
}

/**
 * Ke Li 2026-12-24: signed in, 群组 is Rally's own page on the website (群组, 活动, 我的, 管理), the same as
 * in a browser.
 */
test("signed in, 群组 is Rally's own page, opened signed in", async ({ page }) => {
  const entered = await open(page, "?groups=1", {
    "app-pass": "p",
    "last-group": GROUP,
    groups: JSON.stringify([{ origin: GROUP, name: "SV 周末" }]),
  });
  await expect(page).toHaveURL(/^https:\/\/badminton\.llmat\.dev\/groups#sso=a\.b\.c&n=\w+$/);
  expect(entered).toEqual([{ origin: `${HUB}/g/any` }]);
  // Opening the app again still goes to the group open last (Ke Li 2026-12-16).
  await page.goto("https://localhost/");
  await expect(page).toHaveURL(/\/g\/sv-weekend\/me/);
});

test("a tab on a group's page opens that page of Rally's, and nothing but one of its tabs", async ({ page }) => {
  await open(page, "?groups=1&page=%2Fboards", { "app-pass": "p" });
  await expect(page).toHaveURL(/^https:\/\/badminton\.llmat\.dev\/groups\/boards#sso=a\.b\.c&n=\w+$/);
  await open(page, `?groups=1&page=${encodeURIComponent("/../x")}`, { "app-pass": "p" });
  await expect(page).toHaveURL(/^https:\/\/badminton\.llmat\.dev\/groups#sso=a\.b\.c&n=\w+$/);
});

test("not signed in, the app opens the website's page for signing in", async ({ page }) => {
  const entered = await open(page, "", {});
  await expect(page).toHaveURL(`${HUB}/groups`);
  expect(entered).toEqual([]);
});

test("a pass the 总入口 refuses signs the app out, and the website's page for signing in opens", async ({ page }) => {
  await open(page, "?groups=1", { "app-pass": "p", "app-account": "{}" }, "refused");
  await expect(page).toHaveURL(`${HUB}/groups`);
});

test("just signed in again, the app goes back to the group open before, if the account is in it", async ({ page }) => {
  const entered = await open(page, "", { "app-pass": "p", "last-group": GROUP });
  await expect(page).toHaveURL(/\/g\/sv-weekend\/me#sso=a\.b\.c&n=\w+$/);
  expect(entered).toEqual([{ origin: GROUP }]);
});

test("and to 群组 when the account is not in that group any more", async ({ page }) => {
  const entered = await open(page, "", { "app-pass": "p", "last-group": `${HUB}/g/left-it` });
  await expect(page).toHaveURL(/\/groups#sso=/);
  expect(entered).toEqual([{ origin: `${HUB}/g/any` }]);
});

test("the website can't be reached: 连不上网, the one thing the app draws itself", async ({ page }) => {
  await open(page, "?groups=1", { "app-pass": "p", "app-lang": "zh-CN" }, false);
  await expect(page.getByRole("heading", { name: "连不上网" })).toBeVisible();
});

test("not signed in and the website can't be reached: the same, and 再试一次 starts over", async ({ page }) => {
  await open(page, "", { "app-lang": "en" }, false);
  await expect(page.getByRole("heading", { name: "Can't connect" })).toBeVisible();
  await page.unroute(`${HUB}/**`);
  await page.route(`${HUB}/**`, (r) => r.fulfill({ contentType: "text/html", body: "the website" }));
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page).toHaveURL(`${HUB}/groups`);
});

test("a website from before 加群 was its own page there is taken to that page", async ({ page }) => {
  await open(page, "?add=1", { "app-pass": "p" });
  await expect(page).toHaveURL(/\/groups\/join#sso=/);
});

test("opens a group of the website of all groups at its own address, signed in", async ({ page }) => {
  const entered = await open(page, `?enter=${encodeURIComponent(GROUP)}`, { "app-pass": "p" });
  await expect(page).toHaveURL(/^https:\/\/badminton\.llmat\.dev\/g\/sv-weekend\/me#sso=a\.b\.c&n=\w+$/);
  expect(entered).toEqual([{ origin: GROUP }]);
});

test("a page of such a group that is signed out comes back to where it was", async ({ page }) => {
  const query = `?enter=${encodeURIComponent(GROUP)}&path=${encodeURIComponent("/e/26-1105")}`;
  const entered = await open(page, query, { "app-pass": "p" });
  await expect(page).toHaveURL(/\/g\/sv-weekend\/e\/26-1105#sso=/);
  expect(entered).toEqual([{ origin: GROUP }]);
});

test("the 总入口 itself is no group", async ({ page }) => {
  const entered = await open(page, `?enter=${encodeURIComponent(HUB)}&groups=1`, { "app-pass": "p" });
  await expect(page).toHaveURL(/\/groups#sso=/);
  expect(entered).toEqual([{ origin: `${HUB}/g/any` }]);
});

test("a group that moved is known by its new address, and signed in there", async ({ page }) => {
  const old = "https://jaysbadminton.llmat.dev";
  const entered = await open(page, "", {
    "app-pass": "p",
    current: old,
    "last-group": old,
    "app-entered": JSON.stringify([old]),
    groups: JSON.stringify([
      { origin: old, name: "Jay's", color: "#d38a6c" },
      { origin: `${HUB}/g/jays`, name: "Jay's", color: "#d38a6c" },
    ]),
  });
  await expect(page).toHaveURL(/\/g\/jays\/me#sso=/);
  expect(entered).toEqual([{ origin: `${HUB}/g/jays` }]);
});

test("a code scanned on the website's 加群 page from before its group moved opens the group where it is now", async ({
  page,
}) => {
  const scanned = "https://jaysbadminton.llmat.dev/e/26-1105";
  const entered = await open(page, `?enter=${encodeURIComponent(scanned)}&path=`, { "app-pass": "p" });
  await expect(page).toHaveURL(/\/g\/jays\/e\/26-1105#sso=/);
  expect(entered).toEqual([{ origin: `${HUB}/g/jays` }]);
});
