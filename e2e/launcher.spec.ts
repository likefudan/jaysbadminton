import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

/**
 * The app's own first page (ios-app/www/launcher.js), outside the app: a group on the website of all
 * groups is https://badminton.llmat.dev/g/<name>, one with its own website is that site.
 */
const HUB = "https://badminton.llmat.dev";
const GROUP = `${HUB}/g/sv-weekend`;

/** `rally`: whether Rally's own pages can be reached; without them the app draws its own list of groups. */
async function open(page: Page, query: string, prefs: Record<string, string>, rally = false) {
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
    if (pathname === "/api/groups/find") {
      const found = new URL(r.request().url()).searchParams.get("name") === "early-birds";
      return r.fulfill({
        status: found ? 200 : 404,
        headers: { "Access-Control-Allow-Origin": "*" },
        json: found ? { slug: "early-birds", name: "早鸟", color: "#6f9a7e" } : { error: { code: "not_found" } },
      });
    }
    if (pathname === "/api/app/enter") {
      if (!rally && r.request().postDataJSON().origin === `${HUB}/g/any`)
        return r.fulfill({ status: 503, headers: cors, json: { error: "failed" } });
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
 * Ke Li 2026-12-24: signed in, 「我的群」 is Rally's own page on the website (我的群, 活动, 我的, 管理), the
 * same as in a browser, in place of the tiles the app drew.
 */
test("signed in, 我的群 is Rally's own page, opened signed in", async ({ page }) => {
  const entered = await open(
    page,
    "?groups=1",
    { "app-pass": "p", "last-group": GROUP, groups: JSON.stringify([{ origin: GROUP, name: "SV 周末" }]) },
    true,
  );
  await expect(page).toHaveURL(/^https:\/\/badminton\.llmat\.dev\/groups#sso=a\.b\.c&n=\w+$/);
  expect(entered).toEqual([{ origin: `${HUB}/g/any` }]);
  // Opening the app again still goes to the group open last (Ke Li 2026-12-16).
  await page.goto("https://localhost/");
  await expect(page).toHaveURL(/\/g\/sv-weekend\/me/);
});

test("加群 on Rally's page opens the app's own form, and its way back is Rally's page", async ({ page }) => {
  await open(page, "?add=1", { "app-pass": "p" }, true);
  await expect(page.getByLabel("群号")).toBeVisible();
  await expect(page.getByRole("button", { name: "扫二维码" })).toBeVisible();
  await page.getByRole("button", { name: "‹ 我的群" }).click();
  await expect(page).toHaveURL(/\/groups#sso=/);
});

test("not signed in, the app still lists the groups this phone knows", async ({ page }) => {
  await open(
    page,
    "?groups=1",
    { groups: JSON.stringify([{ origin: GROUP, name: "SV 周末", color: "#6d8fb0" }]) },
    true,
  );
  await expect(page.getByRole("button", { name: /SV 周末/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "登录" })).toBeVisible();
});

// From here on Rally's pages can't be reached: the app's own list of groups is what is left.
test("opens a group of the website of all groups at its own address, signed in", async ({ page }) => {
  const entered = await open(page, "?groups=1", { "app-pass": "p" });
  await page.getByRole("button", { name: /SV 周末/ }).click();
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
  await expect(page.getByRole("button", { name: /SBBC/ })).toBeVisible();
  expect(entered).toEqual([]);
});

test("a group that moved is known by its new address: listed once, and signed in there", async ({ page }) => {
  const old = "https://jaysbadminton.llmat.dev";
  const entered = await open(page, "?groups=1", {
    "app-pass": "p",
    current: old,
    "last-group": old,
    "app-entered": JSON.stringify([old]),
    groups: JSON.stringify([
      { origin: old, name: "Jay's", color: "#d38a6c" },
      { origin: `${HUB}/g/jays`, name: "Jay's", color: "#d38a6c" },
    ]),
  });
  const tile = page.getByRole("button", { name: /Jay's/ });
  await expect(page.getByRole("button", { name: /SV 周末/ })).toBeVisible();
  await expect(tile).toHaveCount(1);
  await tile.click();
  await expect(page).toHaveURL(/\/g\/jays\/me#sso=/);
  expect(entered).toEqual([{ origin: `${HUB}/g/jays` }]);
});

test("加群: a group is found by its 群号 and opened signed in, to ask to join", async ({ page }) => {
  const entered = await open(page, "?groups=1", { "app-pass": "p" });
  await page.getByRole("button", { name: "加群" }).click();
  await page.getByLabel("群号").fill("nobody");
  await page.getByRole("button", { name: "查找" }).click();
  await expect(page.getByRole("alert")).toHaveText("没有找到这个群，请检查群号。");
  await expect(page.getByRole("button", { name: "扫二维码" })).toBeVisible();
  await page.getByLabel("群号").fill("early-birds");
  await page.getByRole("button", { name: "查找" }).click();
  await expect(page).toHaveURL(/\/g\/early-birds\/me#sso=/);
  expect(entered).toEqual([{ origin: `${HUB}/g/early-birds` }]);
});
