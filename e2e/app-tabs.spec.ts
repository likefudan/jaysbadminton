import { expect, test, type Page } from "@playwright/test";

/**
 * The app added to the home screen has its tabs at the bottom (Ke Li 2026-11-14): 活动 · 排行榜 ·
 * 我的, and 管理 for those who run events. A browser keeps the tabs at the top.
 */
const SHOTS = process.env.SHOTS;
const NAMES = ["Lina", "arturo", "Dawei", "Jayz", "Tom", "Kevin"];
const KEYS = ["calories", "attendance", "hours", "streak", "friends", "queue", "early", "progress"];
const list = NAMES.map((name, i) => ({ rank: i + 1, name, value: 30 - i * 3 }));
const leaderboard = {
  year: 2026,
  month: 11,
  boards: ["attendance"],
  ...Object.fromEntries(KEYS.map((k) => [k, []])),
  // 月度 is what shows first (Ke Li 2026-11-15).
  monthly: Object.fromEntries(KEYS.map((k) => [k, k === "attendance" ? list : []])),
};
const event = {
  id: 9,
  code: "26-1118",
  date: "2030-11-18",
  startTime: "20:00",
  endTime: "22:00",
  location: "Synergy Badminton Academy",
  address: "44380 Old Warm Springs Blvd, Fremont, CA 94538",
  title: "快乐星期二",
  notes: "",
  queueRoundMin: null,
  deadlineAt: "2030-11-18T01:00:00Z",
  status: "open",
  headcount: 14,
  myFriends: [],
  selfSignedUp: true,
  canEdit: true,
  friendCap: 2,
  organizer: "Jay",
  runByMe: false,
  managerName: "Jay",
  ownerName: "Jay",
  payment: null,
  roster: [{ name: "小明", friendOf: null, mine: true, absent: false }],
  queue: null,
  courts: [],
};

async function signedIn(page: Page, opts: { app: boolean; role?: string }) {
  await page.route("**/api/auth/session", (route) =>
    route.fulfill({
      json: {
        enabled: true,
        signedIn: true,
        hasMember: true,
        pending: false,
        email: "x@example.com",
        picture: null,
        role: opts.role ?? "member",
      },
    }),
  );
  await page.route("**/api/m/session/me", (route) =>
    route.fulfill({ json: { id: "M007", username: "小明", wechatNickname: "xm", active: true, isOwner: false } }),
  );
  await page.route("**/api/m/session/events", (route) =>
    route.fulfill({ json: { events: [event], history: [], friendCap: 2 } }),
  );
  await page.route("**/api/public/home", (route) =>
    route.fulfill({ json: { currentEvents: [event], pastEvents: [], leaderboard } }),
  );
  for (const path of ["profile", "stats", "push", "calories", "year"])
    await page.route(`**/api/m/session/${path}*`, (route) =>
      route.fulfill({ status: 503, json: { error: { message: "x" } } }),
    );
  if (opts.app) await page.addInitScript(() => Object.defineProperty(navigator, "standalone", { get: () => true }));
}

test("in the home-screen app the tabs are at the bottom", async ({ page }) => {
  await signedIn(page, { app: true });
  await page.goto("/");
  const tabs = page.getByRole("navigation", { name: "主导航" });
  await expect(tabs.getByRole("link")).toHaveText(["活动", "排行榜", "我的"]);
  await expect(tabs.getByRole("link", { name: "活动" })).toHaveAttribute("aria-current", "page");
  // The top tabs, the boards under the cards and the footer's links make way.
  await expect(page.locator(".ev-card").first()).toBeVisible();
  await expect(page.locator(".page-tabs")).toBeHidden();
  await expect(page.locator(".board-block")).toBeHidden();
  await expect(page.locator(".legal-links")).toBeHidden();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/1-events.png` });

  await tabs.getByRole("link", { name: "排行榜" }).click();
  await expect(page).toHaveURL(/\/me\/boards$/);
  await expect(page.locator(".boards-page .podium")).toBeVisible();
  await expect(tabs.getByRole("link", { name: "排行榜" })).toHaveAttribute("aria-current", "page");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/2-boards.png` });

  await tabs.getByRole("link", { name: "我的" }).click();
  await expect(page).toHaveURL(/\/me\/profile$/);
  // 隐私政策 · 使用条款 · 外观 are under 我的.
  await expect(page.locator(".legal-links")).toBeVisible();
});

test("a tab gone back to shows its content at once, never 加载中 (the old look too)", async ({ page }) => {
  await signedIn(page, { app: true });
  await page.goto("/");
  const tabs = page.getByRole("navigation", { name: "主导航" });
  await expect(page.locator(".ev-card").first()).toBeVisible();
  await tabs.getByRole("link", { name: "排行榜" }).click();
  await expect(page.locator(".boards-page .podium")).toBeVisible();
  // From here on the answers are slow: what was shown before must be there without them.
  await page.route("**/api/**", async (route) => {
    await new Promise((r) => setTimeout(r, 3000));
    await route.fallback();
  });
  await tabs.getByRole("link", { name: "活动" }).click();
  await expect(page.locator(".ev-card").first()).toBeVisible({ timeout: 1000 });
  await expect(page.getByText("加载中…")).toHaveCount(0);
  await expect(tabs).toBeVisible();
  await tabs.getByRole("link", { name: "排行榜" }).click();
  await expect(page.locator(".boards-page .podium")).toBeVisible({ timeout: 1000 });
  await expect(page.getByText("加载中…")).toHaveCount(0);
});

/**
 * The floating capsule slides down and the top bar up while the page is pushed up, and both come
 * back when it is pulled down (Ke Li 2026-11-18).
 */
test("the bars slide away while reading down and come back going up", async ({ page }) => {
  await signedIn(page, { app: true });
  await page.goto("/me");
  await expect(page.locator(".ev-card").first()).toBeVisible();
  await page.evaluate(() => {
    (document.querySelector(".page") as HTMLElement).style.minHeight = "3000px";
  });
  const html = page.locator("html");
  const topbar = page.locator(".topbar");
  const shown = async () => {
    await expect(html).not.toHaveClass(/bars-away/);
    await expect(topbar).toBeInViewport();
  };
  await shown();
  await page.evaluate(() => window.scrollTo(0, 400));
  await expect(html).toHaveClass(/bars-away/);
  await expect(topbar).not.toBeInViewport();
  await page.evaluate(() => window.scrollTo(0, 300));
  await shown();
  await page.evaluate(() => window.scrollTo(0, 800));
  await expect(html).toHaveClass(/bars-away/);
  // Back near the top they always show.
  await page.evaluate(() => window.scrollTo(0, 0));
  await shown();
});

test("in a browser the top bar slides away too", async ({ page }) => {
  await signedIn(page, { app: false });
  await page.goto("/me");
  await expect(page.locator(".ev-card").first()).toBeVisible();
  await page.evaluate(() => {
    (document.querySelector(".page") as HTMLElement).style.minHeight = "3000px";
  });
  await page.evaluate(() => window.scrollTo(0, 400));
  await expect(page.locator(".topbar")).not.toBeInViewport();
  await page.evaluate(() => window.scrollTo(0, 300));
  await expect(page.locator(".topbar")).toBeInViewport();
});

test("those who run events get a 管理 tab instead of 切换为管理员", async ({ page }) => {
  await signedIn(page, { app: true, role: "organizer" });
  await page.goto("/me");
  const tabs = page.getByRole("navigation", { name: "主导航" });
  await expect(tabs.getByRole("link")).toHaveText(["活动", "排行榜", "我的", "管理"]);
  await expect(tabs.getByRole("link", { name: "管理" })).toHaveAttribute("href", "/admin/google");
  await expect(page.getByRole("link", { name: "切换为管理员" })).toHaveCount(0);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/3-manager.png` });
});

/**
 * With the tabs, the top bar has nothing at its end (Ke Li 2026-12-24: no Google picture, 「我的」 is
 * where the account is): 外观, 语言, the account and the way out are rows under 我的.
 */
test("with the tabs the top bar has only 文A, and 我的 has 外观, 语言 and the way out", async ({ page }) => {
  await signedIn(page, { app: true });
  await page.goto("/me");
  await expect(page.locator(".ev-card").first()).toBeVisible();
  const bar = page.getByRole("banner");
  await expect(bar.getByRole("button")).toHaveCount(1);
  await expect(bar.getByRole("button", { name: /语言/ })).toBeVisible();
  await expect(bar.getByRole("link")).toHaveCount(1);
  expect((await bar.boundingBox())!.height).toBe(56);

  await page.getByRole("navigation", { name: "主导航" }).getByRole("link", { name: "我的" }).click();
  await expect(page.getByText("用 Google 账号登录：x@example.com")).toBeVisible();
  await expect(page.getByRole("button", { name: "退出登录", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "外观" }).click();
  await expect(page.getByRole("dialog", { name: "外观" })).toBeVisible();
  await page.goBack();
  await page.getByRole("main").getByRole("button", { name: "语言" }).click();
  await page.getByRole("radio", { name: "English" }).click();
  await expect(page.getByRole("main").getByRole("button", { name: "Language" })).toBeVisible();
  // The footer under 我的 no longer repeats 外观.
  await expect(page.locator(".legal-links").getByRole("button")).toHaveCount(0);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/me-account.png` });
});

test("in a browser the avatar menu keeps its page links", async ({ page }) => {
  await signedIn(page, { app: false });
  await page.goto("/me");
  await page.getByRole("button", { name: /Google 账号/ }).click();
  const menu = page.getByRole("region", { name: "Google 账号信息" });
  await expect(menu.getByRole("link")).toHaveText(["我的活动", "个人信息"]);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/menu-browser.png` });
});

test("a browser keeps the tabs at the top", async ({ page }) => {
  await signedIn(page, { app: false, role: "organizer" });
  await page.goto("/");
  await expect(page.locator(".ev-card").first()).toBeVisible();
  await expect(page.getByRole("navigation", { name: "主导航" })).toHaveCount(0);
  await expect(page.locator(".page-tabs")).toBeVisible();
  await expect(page.locator(".board-block")).toBeVisible();
  await page.getByRole("button", { name: /Google 账号/ }).click();
  await expect(page.getByRole("link", { name: "切换为管理员" })).toBeVisible();
});

test("opened as an app the page doesn't zoom; a browser tab still does", async ({ page }) => {
  const viewport = () => page.locator('meta[name="viewport"]').getAttribute("content");
  await signedIn(page, { app: false });
  await page.goto("/");
  await expect(page.locator(".ev-card").first()).toBeVisible();
  expect(await viewport()).not.toContain("user-scalable=no");
  await signedIn(page, { app: true });
  await page.goto("/");
  await expect(page.locator(".ev-card").first()).toBeVisible();
  expect(await viewport()).toContain("user-scalable=no");
  await expect(page.locator("html")).toHaveClass(/no-zoom/);
});

/** The number on the home-screen icon: the events waiting for this member's payment. */
test("the icon's badge counts the bills still to pay", async ({ page }) => {
  await signedIn(page, { app: true });
  const billed = {
    ...event,
    id: 10,
    code: "26-1110",
    date: "2026-11-10",
    status: "finalized",
    canEdit: false,
    payment: {
      amountCents: 2392,
      paidCents: 0,
      refundCents: 0,
      status: "unpaid",
      code: "E2",
      shares: [{ name: "小明", friendIndex: 0, attended: true, courtCents: 2000, shuttleCents: 392 }],
      payeeName: "Jay",
      venmoUsername: "jay",
      zelleAccount: "",
    },
  };
  await page.route("**/api/m/session/events", (route) =>
    route.fulfill({ json: { events: [event, billed], history: [], friendCap: 2 } }),
  );
  await page.addInitScript(() => {
    const w = window as { badge?: number };
    Object.assign(navigator, {
      setAppBadge: async (n: number) => {
        w.badge = n;
      },
      clearAppBadge: async () => {
        w.badge = 0;
      },
    });
  });
  await page.goto("/me");
  await expect(page.locator(".ev-card").first()).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as { badge?: number }).badge)).toBe(1);
});
