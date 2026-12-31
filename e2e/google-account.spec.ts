import { test, expect } from "@playwright/test";

test("退出登录 under 我的 signs the Google account out, and says when it could not", async ({ page }) => {
  let signedIn = true,
    failLogout = true;
  const email = "demo.member@gmail.com";
  await page.route("**/api/auth/session", (route) =>
    route.fulfill({ json: { enabled: true, signedIn, email: signedIn ? email : null, hasMember: true } }),
  );
  await page.route("**/api/m/session/me", (route) =>
    route.fulfill({ json: { id: "M007", username: "小明", wechatNickname: "xm", active: true, isOwner: false } }),
  );
  await page.route("**/api/auth/logout", async (route) => {
    if (failLogout) return route.fulfill({ status: 503, json: { error: { message: "暂时无法退出，请重试" } } });
    signedIn = false;
    await route.fulfill({ json: { ok: true } });
  });
  await page.goto("/me/profile");
  const out = page.getByRole("button", { name: "退出登录", exact: true });
  await out.click();
  await expect(page.getByText("暂时无法退出，请重试")).toBeVisible();
  failLogout = false;
  await out.click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("button", { name: "用 Google 登录 / 注册" })).toBeVisible();
});
