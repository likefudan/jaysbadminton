import { expect, test, type Page } from "@playwright/test";

/**
 * The tabs at the bottom, in the app added to the home screen and a browser alike: 活动 · 排行榜 ·
 * 我的, and 管理 for those who run events. More of them in sport.spec.ts.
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

test("the tabs are at the bottom, each with its page", async ({ page }) => {
  await signedIn(page, { app: true });
  await page.goto("/");
  const tabs = page.getByRole("navigation", { name: "主导航" });
  await expect(tabs.getByRole("link")).toHaveText(["活动", "排行榜", "我的"]);
  await expect(tabs.getByRole("link", { name: "活动" })).toHaveAttribute("aria-current", "page");
  await expect(page.locator(".sp-poster")).toBeVisible();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/1-events.png` });

  await tabs.getByRole("link", { name: "排行榜" }).click();
  await expect(page).toHaveURL(/\/me\/boards$/);
  await expect(page.locator(".sp-race")).toBeVisible();
  await expect(tabs.getByRole("link", { name: "排行榜" })).toHaveAttribute("aria-current", "page");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/2-boards.png` });

  await tabs.getByRole("link", { name: "我的" }).click();
  await expect(page).toHaveURL(/\/me\/profile$/);
  // 隐私政策 and 使用条款 are under 我的.
  await expect(page.getByRole("link", { name: "隐私政策" })).toBeVisible();
});

test("those who run events get a 管理 tab", async ({ page }) => {
  await signedIn(page, { app: true, role: "organizer" });
  await page.goto("/me");
  const tabs = page.getByRole("navigation", { name: "主导航" });
  await expect(tabs.getByRole("link")).toHaveText(["活动", "排行榜", "我的", "管理"]);
  await expect(tabs.getByRole("link", { name: "管理" })).toHaveAttribute("href", "/admin/google");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/3-manager.png` });
});

test("opened as an app the page doesn't zoom; a browser tab still does", async ({ page }) => {
  const viewport = () => page.locator('meta[name="viewport"]').getAttribute("content");
  await signedIn(page, { app: false });
  await page.goto("/");
  await expect(page.locator(".sp-poster")).toBeVisible();
  expect(await viewport()).not.toContain("user-scalable=no");
  await signedIn(page, { app: true });
  await page.goto("/");
  await expect(page.locator(".sp-poster")).toBeVisible();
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
  await expect(page.locator(".sp-poster")).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as { badge?: number }).badge)).toBe(1);
});
