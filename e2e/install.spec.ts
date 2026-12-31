import { expect, test, type Page } from "@playwright/test";
import { MEMBER_SESSION } from "./signIn";

/**
 * 添加到主屏幕 on a member's pages. Chrome's install prompt is faked (a test browser never offers
 * one); iPhone is its user agent, where the button opens the Safari steps instead.
 */
async function member(page: Page) {
  await page.route("**/api/auth/session", (route) => route.fulfill({ json: MEMBER_SESSION }));
  await page.route("**/api/m/session/me", (route) =>
    route.fulfill({ json: { id: "M007", username: "Dawei", wechatNickname: "dawei", active: true, isOwner: false } }),
  );
  await page.route("**/api/m/session/events", (route) =>
    route.fulfill({ json: { events: [], history: [], friendCap: 3 } }),
  );
  for (const path of ["profile", "stats", "push"])
    await page.route(`**/api/m/session/${path}`, (route) =>
      route.fulfill({ status: 503, json: { error: { message: "x" } } }),
    );
  await page.addInitScript(() => {
    Object.defineProperty(Notification, "permission", { get: () => "default" });
  });
}

/** What Chrome hands the page when the site can be installed. */
async function offerInstall(page: Page, outcome: "accepted" | "dismissed") {
  await page.evaluate((outcome) => {
    const e = new Event("beforeinstallprompt", { cancelable: true }) as any;
    e.prompt = async () => {
      (window as any).prompted = true;
    };
    e.userChoice = Promise.resolve({ outcome });
    dispatchEvent(e);
  }, outcome);
}

const offer = (page: Page) => page.getByText("把羽毛球添加到主屏幕");
const appOffer = (page: Page) => page.getByText("安装羽毛球 App");

test("Chrome: 个人信息 installs with one tap", async ({ page }) => {
  await member(page);
  await page.goto("/me/profile");
  await expect(page.getByRole("button", { name: /推送通知/ })).toBeVisible();
  // Nothing to offer until the browser says it can install.
  const row = page.getByRole("button", { name: "安装 App" });
  await expect(row).toBeHidden();
  await offerInstall(page, "accepted");
  await row.click();
  expect(await page.evaluate(() => (window as any).prompted)).toBe(true);
  await expect(row).toBeHidden();
});

test("sent to 活动 to add it, the offer is at the top until they say 不用了", async ({ page }) => {
  await member(page);
  await page.goto("/me");
  await expect(page.getByText("还没有报名过活动")).toBeVisible();
  await offerInstall(page, "dismissed");
  await expect(appOffer(page)).toBeHidden(); // not asked for: 活动 begins with the events

  await page.goto("/me?add=1");
  await expect(page.getByText("还没有报名过活动")).toBeVisible();
  await offerInstall(page, "dismissed");
  await expect(appOffer(page)).toBeVisible();
  await page.locator(".install-offer").getByRole("button", { name: "不用了" }).click();
  await expect(appOffer(page)).toBeHidden();
});

test.describe("iPhone", () => {
  test.use({
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1",
  });

  test("个人信息 leads to 活动 and Safari's steps", async ({ page }) => {
    await member(page);
    await page.goto("/me/profile");
    await page.getByRole("link", { name: "添加到主屏幕" }).click();
    const guide = page.getByRole("dialog", { name: "添加到主屏幕" });
    // What Safari adds is 活动 itself, not the ?add=1 that opened the steps.
    await expect(guide).toBeVisible();
    expect(new URL(page.url()).pathname + new URL(page.url()).search).toBe("/me");
    await expect(guide.getByText("先打开「Open as Web App」开关，再点右上角的「Add」（添加）")).toBeVisible();
    await expect(guide.getByText("iPhone 上推荐用 Safari 打开来添加，不要用 Chrome。")).toBeVisible();
    // A drawing under each of the four steps.
    await expect(guide.locator("svg.ig-art")).toHaveCount(4);
    await guide.getByRole("button", { name: "返回" }).click();
    await expect(guide).toBeHidden();
    await expect(offer(page)).toBeVisible();
  });

  test("opened from the home screen, nothing is offered", async ({ page }) => {
    await member(page);
    await page.addInitScript(() => Object.defineProperty(navigator, "standalone", { get: () => true }));
    await page.goto("/me");
    await expect(page.getByText("还没有报名过活动")).toBeVisible();
    await expect(offer(page)).toBeHidden();
    await page.goto("/me/profile");
    await expect(page.getByRole("button", { name: /推送通知/ })).toBeVisible();
    await expect(page.getByText("添加到主屏幕")).toBeHidden();
  });
});

test.describe("WeChat", () => {
  test.use({
    userAgent:
      "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36 MicroMessenger/8.0.50",
  });

  test("says to open the page in a browser", async ({ page }) => {
    await member(page);
    await page.goto("/me/profile");
    await page.getByRole("button", { name: "添加到主屏幕" }).click();
    await expect(page.getByRole("dialog", { name: "用浏览器打开" }).getByText("选「在浏览器打开」")).toBeVisible();
  });
});

/** Ke Li 2026-12-24: the app to add is Rally; a group at the address it had before sends them there. */
test("a group at its old address adds Rally from the same group beside it", async ({ page }) => {
  await member(page);
  await page.route("**/api/public/site", (route) =>
    route.fulfill({ json: { title: "SBBC", theme: "court-green", rallyAt: "https://rally.example.com/g/sbbc" } }),
  );
  await page.goto("/me/profile");
  await offerInstall(page, "dismissed");
  await expect(page.getByRole("link", { name: /安装 App.*Rally约球/ })).toHaveAttribute(
    "href",
    "https://rally.example.com/g/sbbc/me?add=1",
  );
  expect(await page.evaluate(() => (window as any).prompted)).toBeUndefined();
});
