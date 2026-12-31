import { test, expect } from "@playwright/test";

test("登录 / 注册 has no email sign-up: Google only for new members, even before it is configured", async ({
  page,
}) => {
  await page.route("**/api/auth/session", (route) =>
    route.fulfill({ json: { enabled: false, signedIn: false, hasMember: false } }),
  );
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "登录 / 注册", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "用 Google 登录 / 注册" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "用邮箱注册" })).toHaveCount(0);
  await expect(page.getByText("网站尚未启用 Google 登录。")).toBeVisible();
});

test("there is no 找回我的专属链接 any more; /recover shows 登录 / 注册", async ({ page }) => {
  await page.route("**/api/auth/session", (route) =>
    route.fulfill({ json: { enabled: true, signedIn: false, hasMember: false } }),
  );
  await page.goto("/login");
  await expect(page.getByRole("button", { name: "用 Google 登录 / 注册" })).toBeVisible();
  await expect(page.getByRole("link", { name: /找回我的专属链接/ })).toHaveCount(0);
  await page.goto("/recover");
  await expect(page.getByRole("heading", { name: "登录 / 注册", exact: true })).toBeVisible();
});

test("Google login navigates to the server authorization endpoint", async ({ page }) => {
  await page.route("**/api/auth/session", (route) =>
    route.fulfill({ json: { enabled: true, signedIn: false, hasMember: false } }),
  );
  await page.route("**/api/auth/google", (route) =>
    route.fulfill({ contentType: "text/html", body: "<h1>Authorization redirect</h1>" }),
  );
  await page.goto("/login");
  await page.getByRole("button", { name: "用 Google 登录 / 注册" }).click();
  await expect(page).toHaveURL(/\/api\/auth\/google$/);
  await expect(page.getByRole("heading", { name: "Authorization redirect" })).toBeVisible();
});

test("a Google newcomer applies, waits for approval, then gets in and can sign out", async ({ page }) => {
  let applied = false,
    approved = false,
    signedIn = true;
  await page.route("**/api/auth/session", (route) =>
    route.fulfill({
      json: { enabled: true, signedIn, email: "alice@gmail.com", hasMember: approved, pending: applied && !approved },
    }),
  );
  await page.route("**/api/auth/register", async (route) => {
    expect(route.request().postDataJSON()).toEqual({ username: "Alice", wechatNickname: "alice_wx", message: "" });
    applied = true;
    await route.fulfill({ json: { id: "M999", pending: true } });
  });
  await page.route("**/api/m/session/me", (route) =>
    route.fulfill({
      json: { id: "M999", username: "Alice", wechatNickname: "Alice微信", active: true, isOwner: false },
    }),
  );
  await page.route("**/api/m/session/events", (route) =>
    route.fulfill({ json: { events: [], history: [], friendCap: 3 } }),
  );
  await page.route("**/api/m/session/stats", (route) =>
    route.fulfill({ status: 503, json: { error: { message: "暂无统计" } } }),
  );
  await page.route("**/api/auth/logout", async (route) => {
    signedIn = false;
    await route.fulfill({ json: { ok: true } });
  });
  await page.goto("/me");
  await expect(page.getByRole("heading", { name: "申请加入" })).toBeVisible();
  // Same form as 用邮箱注册 (minus the email): two names, the note is optional.
  await page.getByLabel(/^用户名/).fill("Alice");
  await page.getByLabel(/^昵称/).fill("alice_wx");
  await page.getByRole("button", { name: "提交入群申请" }).click();

  // Not in yet: the Owner has to approve first.
  await expect(page.getByRole("heading", { name: "申请已提交" })).toBeVisible();
  const nav = page.getByRole("navigation", { name: "主导航" });
  await expect(nav).toHaveCount(0);

  approved = true;
  await page.getByRole("button", { name: "刷新审核状态" }).click();
  await expect(nav.getByRole("link", { name: "活动", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(page).toHaveURL(/\/me$/);
  // Signing out is at the end of 我的.
  await nav.getByRole("link", { name: "我的" }).click();
  await page.getByRole("button", { name: "退出登录" }).click();
  await expect(page.getByRole("button", { name: "用 Google 登录 / 注册" })).toBeVisible();
});

test("a link from before Google leads to where one signs in now", async ({ page }) => {
  await page.route("**/api/auth/session", (route) =>
    route.fulfill({ json: { enabled: true, signedIn: false, email: null, hasMember: false } }),
  );
  await page.route("**/api/admin/google/members", (route) =>
    route.fulfill({ status: 401, json: { error: { code: "google_admin_required", message: "x" } } }),
  );
  for (const old of ["/m/some-old-token", "/m/some-old-token/profile"]) {
    await page.goto(old);
    await expect(page).toHaveURL(/\/me$/);
    await expect(page.getByRole("button", { name: "用 Google 登录 / 注册" })).toBeVisible();
  }
  for (const old of ["/admin", "/admin/some-old-token"]) {
    await page.goto(old);
    await expect(page).toHaveURL(/\/admin\/google$/);
    await expect(page.getByRole("button", { name: "使用 Google 登录" })).toBeVisible();
  }
});

test("the admin gets in with the bound Google account; another account is told so", async ({ page }) => {
  await page.route("**/api/auth/session", (route) =>
    route.fulfill({
      json: {
        enabled: true,
        signedIn: true,
        email: "someone@gmail.com",
        hasMember: false,
        pending: false,
        role: "member",
      },
    }),
  );
  await page.route("**/api/admin/google/members", (route) =>
    route.fulfill({
      status: 401,
      json: { error: { code: "google_admin_required", message: "请用群主绑定的 Google 账号登录" } },
    }),
  );
  await page.route(/\/api\/auth\/google\?next=/, (route) =>
    route.fulfill({ contentType: "text/html", body: "<h1>Authorization redirect</h1>" }),
  );

  await page.goto("/admin/google");
  await expect(page.getByText("当前登录的 Google 账号 someone@gmail.com 不是群主绑定的账号。")).toBeVisible();
  await page.getByRole("button", { name: "换一个 Google 账号登录" }).click();
  await expect(page).toHaveURL(/\/api\/auth\/google\?next=%2Fadmin%2Fgoogle$/);
});

test("a signed-in member sees the roster and can sign up on the shared event page", async ({ page }) => {
  const event = {
    id: 7,
    code: "AB12",
    date: "2030-10-15",
    startTime: "19:00",
    endTime: "21:00",
    location: "Synergy",
    address: "",
    title: "",
    deadlineAt: "2030-10-14T02:00:00.000Z",
    status: "open",
    headcount: 2,
  };
  let signedUp = false;
  await page.route("**/api/auth/session", (route) =>
    route.fulfill({
      json: { enabled: true, signedIn: true, email: "alice@gmail.com", hasMember: true, pending: false },
    }),
  );
  await page.route("**/api/public/events/AB12", (route) => route.fulfill({ json: event }));
  await page.route("**/api/m/session/events/7", (route) =>
    route.fulfill({
      json: {
        event: {
          ...event,
          headcount: signedUp ? 3 : 2,
          canEdit: true,
          friendCap: 3,
          payment: null,
          myFriends: signedUp ? [] : null,
          selfSignedUp: signedUp,
          roster: signedUp
            ? [
                { name: "Jay", friendOf: null, mine: false, absent: false },
                { name: "Bob", friendOf: null, mine: false, absent: false },
                { name: "Alice", friendOf: null, mine: true, absent: false },
              ]
            : null,
        },
      },
    }),
  );
  await page.route("**/api/m/session/events/7/signup", async (route) => {
    signedUp = true;
    await route.fulfill({ json: { ok: true } });
  });

  await page.goto("/e/AB12");
  await expect(page.getByRole("link", { name: "登录 / 注册" })).toHaveCount(0);
  await page.getByRole("button", { name: "报名", exact: true }).click();
  await page.getByRole("button", { name: "确认报名" }).click();
  const card = page.locator(".ev-card");
  await expect(card.locator(".sp-chip")).toHaveText("已报名");
  await expect(card).toContainText("谁会来");
  await expect(card.locator(".sp-count")).toContainText("3 人");
  // Then it reads 修改, and 取消报名 only shows once that is tapped.
  const cta = card.getByRole("button", { name: "修改", exact: true });
  await expect(page.getByRole("button", { name: "取消报名" })).toHaveCount(0);
  await cta.click();
  await expect(page.getByRole("button", { name: "取消报名" })).toBeVisible();
  await page.locator(".ev-edit").getByRole("button", { name: "返回" }).click();
  await expect(page.getByRole("button", { name: "取消报名" })).toHaveCount(0);
});

test("a visitor still sees only the headcount on the shared event page", async ({ page }) => {
  await page.route("**/api/auth/session", (route) =>
    route.fulfill({ json: { enabled: true, signedIn: false, hasMember: false } }),
  );
  await page.route("**/api/public/events/AB12", (route) =>
    route.fulfill({
      json: {
        id: 7,
        code: "AB12",
        date: "2030-10-15",
        startTime: "19:00",
        endTime: "21:00",
        location: "Synergy",
        address: "",
        title: "",
        deadlineAt: "2030-10-14T02:00:00.000Z",
        status: "open",
        headcount: 2,
      },
    }),
  );
  await page.goto("/e/AB12");
  const card = page.locator(".ev-card");
  await expect(card.locator(".sp-count")).toContainText("2 人");
  // Nothing to press on the card; one 登录 / 注册 for the page, in the top bar (Ke Li).
  await expect(card.locator(".sp-chip")).toHaveText("报名中");
  await expect(card.getByRole("button", { name: "报名" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "登录 / 注册" })).toHaveCount(1);
  await expect(page.locator(".sp-top").getByRole("link", { name: "登录 / 注册" })).toHaveAttribute("href", "/login");
  await expect(card).not.toContainText("谁会来");
});
