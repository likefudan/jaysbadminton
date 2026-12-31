import { expect, test, type Page } from "@playwright/test";
import { MEMBER_SESSION } from "./signIn";

/** 简 / 繁 / EN in the top bar: every page switches, the admin pages included. */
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
}

const pick = async (page: Page, name: string) => {
  await page
    .locator(".sp-top")
    .getByRole("button", { name: /^(语言|語言|Language)/ })
    .click();
  await page.getByRole("menuitemradio", { name }).click();
};

test("switching language on a member page, remembered on this device", async ({ page }) => {
  await member(page);
  await page.goto("/me");
  await expect(page.getByText("还没有报名过活动")).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN");

  await pick(page, "English");
  await expect(page.getByText("No sign-ups yet")).toBeVisible();
  await expect(page.locator(".sp-top").getByRole("button", { name: "Language: English" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");

  await page.reload();
  await expect(page.getByText("No sign-ups yet")).toBeVisible();

  await pick(page, "繁體中文");
  await expect(page.locator("html")).toHaveAttribute("lang", "zh-TW");
  await expect(page.getByText("還沒有報名過活動")).toBeVisible();

  await pick(page, "简体中文");
  await expect(page.getByText("还没有报名过活动")).toBeVisible();
});

test("a phone set to Traditional Chinese starts in 繁體", async ({ browser }) => {
  const context = await browser.newContext({ locale: "zh-TW" });
  const page = await context.newPage();
  await page.goto("/");
  await expect(page.getByRole("link", { name: "登入 / 註冊" })).toBeVisible();
  await expect(page.getByRole("button", { name: "語言：繁體中文" })).toBeVisible();
  await context.close();
});

// 跟随系统 (Ke Li 2026-12-24): a first visit reads the device's language, and picking it again forgets the choice.
test("a phone set to English starts in English, and 跟随系统 goes back to the phone's language", async ({
  browser,
}) => {
  const context = await browser.newContext({ locale: "en-US" });
  const page = await context.newPage();
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await page.getByRole("button", { name: "Language: English" }).click();
  await expect(page.getByRole("menuitemradio", { name: "System language" })).toHaveAttribute("aria-checked", "true");
  await page.getByRole("menuitemradio", { name: "简体中文" }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN");
  expect(await page.evaluate(() => localStorage.getItem("lang"))).toBe("zh-CN");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN");

  await page.getByRole("button", { name: "语言：简体中文" }).click();
  await page.getByRole("menuitemradio", { name: "跟随系统" }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  expect(await page.evaluate(() => localStorage.getItem("lang"))).toBeNull();
  await context.close();
});

// The home page draws its top bar afresh when it hears who is signed in. A menu opened before that
// answer came (a slow connection; once on a busy CI runner) used to shut again by itself.
test("the language menu stays open when the page hears who is signed in only after it was opened", async ({ page }) => {
  let answer = () => {};
  const held = new Promise<void>((go) => {
    answer = go;
  });
  await page.route("**/api/auth/session", async (r) => {
    await held;
    await r.fulfill({ json: { enabled: true, signedIn: false, email: null, hasMember: false } });
  });
  await page.route("**/api/public/home", (r) =>
    r.fulfill({ json: { currentEvents: [], pastEvents: [], leaderboard: null } }),
  );
  await page.goto("/");
  await page.getByRole("button", { name: "语言：简体中文" }).click();
  const english = page.getByRole("menuitemradio", { name: "English" });
  await expect(english).toBeVisible();
  const asked = page.waitForResponse("**/api/public/home"); // the page for visitors, drawn after the answer
  answer();
  await asked;
  await expect(page.getByRole("link", { name: "登录 / 注册" })).toBeVisible();
  await expect(english).toBeVisible();
  await english.click();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByRole("menuitemradio")).toHaveCount(0);
});

test("admin pages follow the chosen language too", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("lang", "en"));
  await page.goto("/admin");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByRole("heading", { level: 1, name: /^(Owner sign-in|Admin sign-in)$/ })).toBeVisible();

  await pick(page, "繁體中文");
  await expect(page.locator("html")).toHaveAttribute("lang", "zh-TW");
  await expect(page.getByRole("heading", { level: 1, name: /登入$/ })).toBeVisible();
});

// One language to a file (Ke Li 2026-12-31): a reader downloads their own, and another only on switching to it.
test("each language downloads its own texts alone, and another only when switched to", async ({ page }) => {
  const texts: string[] = [];
  page.on("request", (r) => {
    const file = /\/assets\/(tw|en)-[\w-]+\.js$/.exec(new URL(r.url()).pathname);
    if (file) texts.push(file[1]!);
  });
  await member(page);
  await page.goto("/me");
  await expect(page.getByText("还没有报名过活动")).toBeVisible();
  // Simplified is in the code.
  expect(texts).toEqual([]);

  await pick(page, "English");
  await expect(page.getByText("No sign-ups yet")).toBeVisible();
  expect(texts).toEqual(["en"]);

  await page.reload();
  await expect(page.getByText("No sign-ups yet")).toBeVisible();
  expect(texts).toEqual(["en", "en"]);

  // The page stays as it is until the other language's texts are here.
  let arrive = () => {};
  const held = new Promise<void>((done) => {
    arrive = done;
  });
  await page.route(/\/assets\/tw-[\w-]+\.js$/, async (r) => {
    await held;
    return r.fallback();
  });
  await pick(page, "繁體中文");
  await expect.poll(() => texts.at(-1)).toBe("tw");
  await expect(page.getByText("No sign-ups yet")).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  arrive();
  await expect(page.getByText("還沒有報名過活動")).toBeVisible();
  expect(texts).toEqual(["en", "en", "tw"]);
});
