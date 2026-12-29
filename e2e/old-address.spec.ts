import { expect, test, type Page } from "@playwright/test";

/**
 * A group at the address it had as a website of its own (sbbc.llmat.dev, Ke Li 2026-12-24), now that a
 * group is joined only with an invite code and shows its events to its members only (2026-12-26). The
 * server's part is test/gate.test.ts; here the pages, with the answers such an address gives.
 */
const SITE = {
  title: "南湾羽毛球群",
  theme: "court-blue",
  address: "https://rally.example.com/g/sbbc",
  rallyAt: "https://rally.example.com/g/sbbc",
  joinAt: "https://rally.example.com/groups/join",
};
const NONE = { currentEvents: [], pastEvents: [], leaderboard: null };

async function open(page: Page, session: Record<string, unknown>) {
  await page.addInitScript(() => localStorage.setItem("ui-sport", "1"));
  await page.route("**/api/public/site", (r) => r.fulfill({ json: SITE }));
  await page.route("**/api/auth/session", (r) => r.fulfill({ json: { enabled: true, ...session } }));
  await page.route("**/api/public/home", (r) => r.fulfill({ json: NONE }));
  await page.route("**/api/public/events/*", (r) =>
    r.fulfill({ status: 404, json: { error: { code: "event_not_found", message: "找不到这个活动" } } }),
  );
}

test("an event's link, opened signed out, offers the sign-in that comes back to it", async ({ page }) => {
  await open(page, { signedIn: false });
  let asked = "";
  await page.route("**/api/auth/google?*", (r) => {
    asked = new URL(r.request().url()).search;
    return r.fulfill({ contentType: "text/html", body: "<html><body>google</body></html>" });
  });
  await page.goto("/e/26-1230");
  await expect(page.getByText("这场活动只有群成员能看到。已经是成员的话，登录后就能查看和报名。")).toBeVisible();
  await expect(page.getByText("找不到这个活动")).toHaveCount(0);
  await page.getByRole("button", { name: "使用 Google 登录" }).click();
  await expect.poll(() => asked).toBe("?next=%2Fe%2F26-1230");
});

test("signed in but not of the group, an event's link shows the way to join", async ({ page }) => {
  await open(page, { signedIn: true, hasMember: false, pending: false, email: "new@example.com" });
  await page.goto("/e/26-1230");
  await expect(page.getByText("这场活动只有群成员能看到，你现在登录的账号还不是成员。")).toBeVisible();
  await expect(page.getByRole("link", { name: "用邀请码加群" })).toHaveAttribute("href", SITE.joinAt);
});

test("nobody outside the group is offered its 分享", async ({ page }) => {
  await open(page, { signedIn: false });
  await page.goto("/");
  await expect(page.getByText("群里的活动只有成员能看到，请先登录。")).toBeVisible();
  await expect(page.locator(".share-site")).toHaveCount(0);
});

test("a member's 活动 ends with the invitation: today's code and its QR code", async ({ page }) => {
  await open(page, { signedIn: true, hasMember: true, pending: false, email: "x@example.com", role: "member" });
  await page.route("**/api/m/session/me", (r) =>
    r.fulfill({ json: { id: "M007", username: "小明", wechatNickname: "xm", active: true, isOwner: false } }),
  );
  await page.route("**/api/m/session/events", (r) => r.fulfill({ json: { events: [], history: [], friendCap: 2 } }));
  await page.route("**/api/m/session/profile", (r) =>
    r.fulfill({ json: { id: "M007", username: "小明", joinedAt: "2026-01-01T00:00:00Z", activity: [] } }),
  );
  for (const path of ["stats", "push", "calories", "year", "lottery"])
    await page.route(`**/api/m/session/${path}*`, (r) => r.fulfill({ status: 503, json: { error: { message: "x" } } }));
  await page.route("**/api/m/session/invite", (r) =>
    r.fulfill({
      json: { invite: { code: "K7MP4XQ9", endsOn: "2026-12-31", link: "https://rally.example.com/j/K7MP-4XQ9" } },
    }),
  );
  await page.goto("/me");
  await page.getByRole("button", { name: "邀请朋友加入" }).click();
  const sheet = page.getByRole("dialog", { name: "邀请朋友加入" });
  await expect(sheet.locator("img.sharecard")).toBeVisible();
  await expect(sheet.locator(".invite-code strong")).toHaveText("K7MP-4XQ9");
  await expect(sheet.locator(".invite-code small")).toContainText("有效期至 12/31");
  await expect(sheet.getByRole("button", { name: "复制邀请" })).toBeVisible();
  await page.screenshot({ path: "/tmp/shots/invite-sheet.png" });
});

// The whole website at such an address (src/worker/oldAddress.ts; its server part is test/oldAddress.test.ts).
// The Worker marks its pages and leads "/" to Rally itself; a page the service worker kept goes there too.
test("where the whole website is shown, a kept first page goes on to Rally", async ({ page }) => {
  await page.route(/\/api\//, (r) => r.fulfill({ status: 401, json: { error: { code: "x", message: "x" } } }));
  await page.route("**/api/public/site", (r) => r.fulfill({ json: { title: "Rally约球", rally: true, groups: true } }));
  await page.route("**/api/auth/session", (r) => r.fulfill({ json: { enabled: true, signedIn: false } }));
  for (const path of ["/", "/groups"])
    await page.route(
      (url) => url.pathname === path,
      async (r) => {
        const res = await r.fetch();
        await r.fulfill({ response: res, body: (await res.text()).replace("<html", "<html data-whole-site") });
      },
    );
  await page.goto("/");
  await expect(page).toHaveURL(/\/groups$/);
});
