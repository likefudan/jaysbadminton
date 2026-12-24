import { expect, test, type Page } from "@playwright/test";

/**
 * A group's pages below /g/<slug> on the website of all groups (src/web/base.ts). The API is answered
 * here: only the test site has such groups. Asking anywhere but below the group's address fails.
 */
const G = "/g/sv-weekend";

async function serve(page: Page, signedIn: boolean) {
  const outside: string[] = [];
  await page.route(/\/api\//, (r) => {
    const { pathname } = new URL(r.request().url());
    // The one question a group's page has for the website itself: the account's 外观 (site.ts).
    if (pathname === "/api/groups/look") return r.fulfill({ status: 401, json: {} });
    if (!pathname.startsWith(`${G}/api/`)) {
      outside.push(pathname);
      return r.fulfill({ status: 500, json: {} });
    }
    const answers: Record<string, unknown> = {
      "/api/public/site": { title: "Sunnyvale 周末羽毛球", theme: "minimal-forest" },
      "/api/auth/session": { enabled: true, signedIn, email: signedIn ? "ming@example.com" : null, hasMember: false },
      "/api/public/home": { currentEvents: [], pastEvents: [], leaderboard: null },
    };
    const json = answers[pathname.slice(G.length)];
    return json ? r.fulfill({ json }) : r.fulfill({ status: 404, json: { error: { code: "x", message: "x" } } });
  });
  return outside;
}

test("a group's pages stay below its address, and ask only there", async ({ page }) => {
  const outside = await serve(page, false);
  await page.goto(`${G}/`);
  await expect(page.getByRole("banner").getByRole("link", { name: "Sunnyvale 周末羽毛球" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-accent", "forest");
  expect(await page.locator('link[rel="manifest"]').getAttribute("href")).toContain(`${G}/manifest.webmanifest`);

  // Every link on the page is the group's own, and tapping one does not load the site again.
  const links = await page
    .locator('a[href^="/"]')
    .evaluateAll((all) => all.map((a) => a.getAttribute("href") as string));
  expect(links.length).toBeGreaterThan(1);
  for (const href of links) expect(href).toMatch(/^\/g\/sv-weekend\//);
  await page.evaluate(() => Object.assign(window, { same: true }));
  await page.locator(`a[href="${G}/privacy"]`).first().click();
  await expect(page).toHaveURL(`${G}/privacy`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect(await page.evaluate(() => (window as { same?: boolean }).same)).toBe(true);
  await page.goBack();
  await expect(page).toHaveURL(`${G}/`);
  expect(outside).toEqual([]);
});

test("signing in goes through the group's own address", async ({ page }) => {
  await serve(page, false);
  let asked = "";
  await page.route(`**${G}/api/auth/google*`, (r) => {
    asked = new URL(r.request().url()).pathname;
    return r.fulfill({ contentType: "text/html", body: "google" });
  });
  await page.goto(`${G}/login`);
  await page.getByRole("button", { name: /Google/ }).click();
  await expect.poll(() => asked).toBe(`${G}/api/auth/google`);
});

test("what a browser remembers of a group is not the next group's", async ({ page }) => {
  await serve(page, false);
  await page.goto(`${G}/`);
  await expect(page.locator("html")).toHaveAttribute("data-accent", "forest");
  const kept = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.includes("site-")));
  expect(kept.length).toBeGreaterThan(0);
  for (const key of kept) expect(key).toMatch(/^\/g\/sv-weekend:/);
});

test("the Owner who forgot the password sets a new one with an emailed code", async ({ page }) => {
  await serve(page, true);
  const viewer = { id: "1", role: "owner", caps: ["owner", "group"] };
  const members = { pending: [], active: [], inactive: [], deleted: [], organizers: null, viewer };
  await page.route(`**${G}/api/admin/google/members`, (r) => r.fulfill({ json: members }));
  await page.route(`**${G}/api/admin/google/settings/password/code`, (r) =>
    r.fulfill({ json: { sentTo: "o***@x.co" } }),
  );
  let sent: unknown;
  await page.route(`**${G}/api/admin/google/settings/password/reset`, (r) => {
    sent = r.request().postDataJSON();
    return r.fulfill({ json: { ok: true } });
  });
  await page.goto(`${G}/admin/google?tab=settings&sub=security`);
  await page.getByRole("button", { name: "忘记当前密码" }).click();
  await page.getByRole("button", { name: "发送验证码" }).click();
  await expect(page.getByText("验证码已发到 o***@x.co")).toBeVisible();
  await page.getByLabel("验证码", { exact: true }).fill("12345678");
  await page.getByLabel("新密码").fill("a-new-password-1");
  await page.getByRole("button", { name: "保存新密码" }).click();
  await expect.poll(() => sent).toEqual({ code: "12345678", next: "a-new-password-1" });
});

test("the service worker looks after the groups' pages only, not the 总入口's beside them", async ({ page }) => {
  await serve(page, false);
  await page.addInitScript(() => Object.assign(window, { offlineTest: true }));
  const scopes = () =>
    page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).map((r) => new URL(r.scope).pathname));
  await page.goto("/groups");
  await page.waitForLoadState("networkidle");
  expect(await scopes()).toEqual([]);
  await page.goto(`${G}/`);
  await expect.poll(scopes).toEqual(["/g/"]);
});

test("beside the 总入口, a signed-in member has the way back to all groups", async ({ page }) => {
  await serve(page, true);
  await page.route(`**${G}/api/public/site`, (r) =>
    r.fulfill({ json: { title: "Sunnyvale 周末羽毛球", theme: "minimal-forest", rally: true } }),
  );
  await page.goto(`${G}/me`);
  const back = page.getByRole("link", { name: "我的群" }).first();
  await expect(back).toHaveAttribute("href", new URL("/", page.url()).href);
  await page.evaluate(() => localStorage.setItem("ui-sport", "1"));
  await page.goto(`${G}/me`);
  await expect(page.locator("a.sp-group")).toHaveAttribute("href", new URL("/", page.url()).href);
});

test("a group's 管理 ends with the other groups its admin runs and, with a role, the whole site's", async ({
  page,
}) => {
  await serve(page, true);
  const viewer = { id: "1", role: "owner", caps: ["owner", "group"] };
  const members = { pending: [], active: [], inactive: [], deleted: [], organizers: null, viewer };
  await page.route(`**${G}/api/admin/google/members`, (r) => r.fulfill({ json: members }));
  const mine = {
    role: "admin" as string | null,
    waiting: 3,
    groups: [
      { slug: "sv-weekend", name: "Sunnyvale 周末羽毛球", role: "owner", pending: false, stopped: false },
      { slug: "early-birds", name: "早鸟", role: "admin", pending: false, stopped: false },
      { slug: "friends", name: "只是成员", role: "member", pending: false, stopped: false },
    ],
  };
  // The website's own answer, asked beside the group and not of it.
  await page.route(/^[^?]*:\d+\/api\/groups$/, (r) => r.fulfill({ json: mine }));
  await page.goto(`${G}/admin/google?tab=settings`);
  await expect(page.getByRole("link", { name: "早鸟" })).toHaveAttribute("href", /\/g\/early-birds\/admin\/google$/);
  await expect(page.getByRole("link", { name: /全站管理.*3/ })).toHaveAttribute("href", /\/groups\/manage\/site$/);
  await expect(page.getByText("只是成员")).toHaveCount(0);

  // Without a role above the groups and with no other group: nothing more.
  mine.role = null;
  mine.groups.splice(1, 1);
  await page.reload();
  await expect(page.getByRole("button", { name: "设置" }).first()).toBeVisible();
  await expect(page.getByText("全站管理")).toHaveCount(0);
  await expect(page.getByText("我管理的其他群")).toHaveCount(0);
});
