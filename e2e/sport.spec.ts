import { expect, test, type Page } from "@playwright/test";

/**
 * 运动风 (方案 C, Ke Li 2026-12-15): the new look, while this phone's switch is on (sport.ts).
 * No website header or footer, 活动 as the first of three tabs, a back button on an event's page.
 * With the switch off everything is as before (the other specs).
 */
const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
const event = {
  id: 9,
  code: "30-1118",
  date: "2030-11-18",
  startTime: "20:00",
  endTime: "22:00",
  location: "Synergy Badminton Academy",
  address: "44380 Old Warm Springs Blvd, Fremont, CA 94538",
  title: "快乐星期二",
  notes: "",
  queueRoundMin: null,
  noFee: false,
  unsettled: false,
  deadlineAt: "2030-11-18T01:00:00Z",
  noDeadline: false,
  status: "open",
  headcount: 14,
  myFriends: [],
  myGuests: [],
  broughtBy: null,
  selfSignedUp: true,
  canEdit: true,
  friendCap: 2,
  organizer: "Jay",
  runByMe: false,
  managerName: "Jay",
  ownerName: "Jay",
  payment: null,
  myStay: { arrive: null, leave: null },
  roster: [{ name: "小明", friendOf: null, mine: true, absent: false, arrive: null, leave: null }],
  queue: null,
  courts: [],
  kcal: null,
  kcalOpen: false,
  kcalUpdate: false,
  kcalInstall: "",
  likes: null,
  scores: null,
};
const open = {
  ...event,
  id: 10,
  code: "30-1120",
  date: "2030-11-20",
  title: "周三加场",
  myFriends: null,
  selfSignedUp: false,
  roster: null,
  headcount: 3,
};
const owed = {
  ...event,
  id: 8,
  code: "26-1101",
  date: "2026-11-01",
  title: "周六早场",
  status: "finalized",
  payment: {
    amountCents: 1472,
    paidCents: 0,
    refundCents: 0,
    status: "unpaid",
    code: "x",
    shares: [],
    payeeName: "Jay",
    venmoUsername: "",
    zelleAccount: "",
  },
};

async function member(page: Page, sport = true) {
  await page.route("**/api/auth/session", (route) =>
    route.fulfill({
      json: {
        enabled: true,
        signedIn: true,
        hasMember: true,
        pending: false,
        email: "x@example.com",
        picture: null,
        role: "member",
      },
    }),
  );
  await page.route("**/api/m/session/me", (route) =>
    route.fulfill({ json: { id: "M007", username: "小明", wechatNickname: "xm", active: true, isOwner: false } }),
  );
  await page.route("**/api/m/session/events", (route) =>
    route.fulfill({ json: { events: [event, open, owed], history: [], friendCap: 2 } }),
  );
  await page.route("**/api/m/session/profile", (route) =>
    route.fulfill({
      json: {
        id: "M007",
        username: "小明",
        joinedAt: "2026-01-01T00:00:00Z",
        activity: [{ date: today, code: "x", title: "", location: "", status: "done" }],
      },
    }),
  );
  await page.route("**/api/public/home", (route) =>
    route.fulfill({ json: { currentEvents: [event, open], pastEvents: [], leaderboard: null } }),
  );
  await page.route("**/api/public/events/30-1118", (route) => route.fulfill({ json: event }));
  await page.route("**/api/m/session/events/9", (route) => route.fulfill({ json: { event } }));
  for (const path of ["stats", "push", "calories", "year", "lottery"])
    await page.route(`**/api/m/session/${path}*`, (route) =>
      route.fulfill({ status: 503, json: { error: { message: "x" } } }),
    );
  if (sport) await page.addInitScript(() => localStorage.setItem("ui-sport", "1"));
}

test("the visit begins on 活动, with three tabs and no website header", async ({ page }) => {
  await member(page);
  await page.goto("/me");
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { level: 1, name: "活动" })).toBeVisible();
  await expect(page.locator(".topbar")).toHaveCount(0);
  await expect(page.locator(".legal-links")).toHaveCount(0);
  const tabs = page.getByRole("navigation", { name: "主导航" });
  // 今天 and 活动 are one tab (Ke Li 2026-12-25).
  await expect(tabs.getByRole("link")).toHaveText(["活动", "排行榜", "我的"]);
  await expect(tabs.getByRole("link", { name: "活动" })).toHaveAttribute("aria-current", "page");
  // The next event they are on, this month's count and week run, what they owe, what else is open.
  const poster = page.locator(".sp-poster");
  await expect(poster).toContainText("已报名");
  await expect(poster).toContainText("快乐星期二 · Synergy Badminton Academy");
  await expect(page.locator(".sp-num").nth(0)).toContainText("1次本月出勤");
  await expect(page.locator(".sp-num").nth(1)).toContainText("1周连续出勤");
  await expect(page.locator(".sp-owing")).toContainText("$14.72");
  await expect(page.locator(".sp-owing")).toContainText("11/1 周六早场 · 付给 Jay");
  // The one thing owed is on the dark card, so no 待付款 rows repeat it; what else is open is a row.
  await expect(page.locator(".sp-sec")).toHaveText(["可以报名"]);
  await expect(page.locator(".sp-row")).toContainText("周三加场");
  await expect(page.locator(".sp-row .sp-tag")).toHaveText("报名");
  await expect(page.getByRole("tab")).toHaveCount(0);
});

test("活动 has 新建活动 for whoever runs the group, and not for a member", async ({ page }) => {
  await member(page);
  await page.goto("/");
  await expect(page.locator(".sp-poster")).toBeVisible();
  await expect(page.getByRole("link", { name: "新建活动" })).toHaveCount(0);

  await page.route("**/api/m/session/me", (route) =>
    route.fulfill({
      json: { id: "M007", username: "小明", wechatNickname: "xm", active: true, isOwner: false, canAdmin: true },
    }),
  );
  await page.reload();
  await expect(page.getByRole("link", { name: "新建活动" })).toHaveAttribute(
    "href",
    "/admin/google?tab=events&event=new",
  );
});

test("an event's page has a back button that returns to 活动", async ({ page }) => {
  await member(page);
  await page.goto("/");
  await page.locator(".sp-poster").click();
  await expect(page).toHaveURL(/\/e\/30-1118$/);
  await expect(page.locator(".sp-top-title")).toHaveText("快乐星期二");
  await expect(page.getByRole("link", { name: "所有活动" })).toHaveCount(0);
  // Back is the way in turned round: the page leaves to the right (transitions.ts slideBack).
  await page.evaluate(() => {
    const seen: string[] = [];
    Object.assign(window, { navSeen: seen });
    new MutationObserver(() => seen.push(document.documentElement.dataset.nav ?? "")).observe(
      document.documentElement,
      { attributes: true, attributeFilter: ["data-nav"] },
    );
  });
  await page.getByRole("button", { name: "返回" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "活动" })).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
  expect(await page.evaluate(() => (window as unknown as { navSeen: string[] }).navSeen)).toContain("out");
});

test("opened straight on an event's page, back goes to 活动", async ({ page }) => {
  await member(page);
  await page.goto("/e/30-1118");
  await page.getByRole("button", { name: "返回" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { level: 1, name: "活动" })).toBeVisible();
});

test("活动 lists several owed events as rows; 历史活动 is a page under 我的", async ({ page }) => {
  await member(page);
  const second = { ...owed, id: 8, code: "26-1025", date: "2026-10-25", title: "周五夜场" };
  await page.route("**/api/m/session/events", (route) =>
    route.fulfill({
      json: { events: [event, open, owed, second], history: [], friendCap: 2 },
    }),
  );
  await page.goto("/");
  await expect(page.locator(".sp-owing")).toContainText("2 场活动待付款");
  await expect(page.locator(".sp-sec")).toHaveText(["可以报名", "待付款"]);
  await expect(page.locator(".sp-row .sp-tag")).toHaveText(["报名", "$14.72", "$14.72"]);
  // What is over and paid is no longer here but under 我的.
  await page.getByRole("navigation", { name: "主导航" }).getByRole("link", { name: "我的" }).click();
  await page.getByRole("button", { name: "历史活动" }).click();
  await expect(page.getByText("还没有历史活动")).toBeVisible();
});

test("a tab gone back to shows its content at once, never 加载中", async ({ page }) => {
  await member(page);
  await page.goto("/");
  await expect(page.locator(".sp-poster")).toBeVisible();
  const tabs = page.getByRole("navigation", { name: "主导航" });
  await tabs.getByRole("link", { name: "排行榜" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "排行榜" })).toBeVisible();
  // From here on the answers are slow: what was shown before must be there without them.
  await page.route("**/api/**", async (route) => {
    await new Promise((r) => setTimeout(r, 3000));
    await route.fallback();
  });
  await tabs.getByRole("link", { name: "活动" }).click();
  await expect(page.locator(".sp-poster")).toBeVisible({ timeout: 1000 });
  await expect(page.getByText("加载中…")).toHaveCount(0);
  await expect(tabs).toBeVisible();
  await tabs.getByRole("link", { name: "排行榜" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "排行榜" })).toBeVisible({ timeout: 1000 });
  await expect(page.getByText("加载中…")).toHaveCount(0);
});

test("报名 opens as a sheet over the page; the dimmed page behind closes it", async ({ page }) => {
  await member(page);
  await page.route("**/api/m/session/events/10", (route) => route.fulfill({ json: { event: open } }));
  await page.route("**/api/public/events/30-1120", (route) => route.fulfill({ json: open }));
  await page.goto("/e/30-1120");
  await page.getByRole("button", { name: "报名", exact: true }).click();
  const sheet = page.locator(".ev-edit");
  await expect(sheet).toHaveCSS("position", "fixed");
  await expect(sheet.locator(".sp-sheet-title")).toContainText("11/20 周三加场");
  await expect(sheet.getByRole("button", { name: "确认报名" })).toBeVisible();
  // 几点到 / 几点走 are squares to tap, not dropdowns; 走 shows once 到 is picked, and a second tap takes it back.
  await expect(sheet.locator("select")).toHaveCount(0);
  const arrive = sheet.getByRole("group", { name: "几点到" });
  await expect(sheet.getByRole("group", { name: "几点走" })).toHaveCount(0);
  await arrive.getByRole("button", { name: "20:30" }).click();
  await expect(arrive.getByRole("button", { name: "20:30" })).toHaveAttribute("aria-pressed", "true");
  const leave = sheet.getByRole("group", { name: "几点走" });
  await expect(leave.getByRole("button").first()).toHaveText("20:45");
  await arrive.getByRole("button", { name: "20:30" }).click();
  await expect(sheet.getByRole("group", { name: "几点走" })).toHaveCount(0);
  await page.locator(".sp-sheet-scrim").click({ position: { x: 20, y: 20 } });
  await expect(sheet).toHaveCount(0);
});

test("an event opened from the notification's 报名 button has the sign-up sheet up, once", async ({ page }) => {
  await member(page);
  await page.route("**/api/m/session/events/10", (route) => route.fulfill({ json: { event: open } }));
  await page.route("**/api/public/events/30-1120", (route) => route.fulfill({ json: open }));
  await page.goto("/e/30-1120#signup");
  const sheet = page.locator(".ev-edit");
  await expect(sheet.getByRole("button", { name: "确认报名" })).toBeVisible();
  // The mark is used up: closing the sheet and coming back to the page does not open it again.
  await expect(page).toHaveURL(/\/e\/30-1120$/);
  await page.locator(".sp-sheet-scrim").click({ position: { x: 20, y: 20 } });
  await expect(sheet).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("button", { name: "报名", exact: true })).toBeVisible();
  await expect(sheet).toHaveCount(0);
});

/** A one-pixel picture, as a member's 头像. */
const FACE = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";

test("谁会来 is the whole list, folded with a few small faces until it is opened", async ({ page }) => {
  await member(page);
  const roster = [
    // Jay has a 头像: the photo stands in place of the letter, folded and opened.
    { name: "Jay", avatar: FACE, friendOf: null, mine: false, absent: false, arrive: null, leave: null },
    { name: "小明", avatar: null, friendOf: null, mine: true, absent: false, arrive: "20:30", leave: "21:30" },
    { name: "阿强", avatar: null, friendOf: "小明", mine: true, absent: false, arrive: "20:30", leave: "21:30" },
    ...["A", "B", "C", "D", "E", "F"].map((name) => ({
      name,
      avatar: null,
      friendOf: null,
      mine: false,
      absent: false,
      arrive: null,
      leave: null,
    })),
  ];
  await page.route("**/api/m/session/events/9", (route) => route.fulfill({ json: { event: { ...event, roster } } }));
  await page.goto("/e/30-1118");
  const who = page.locator(".sp-who");
  // Folded: the count, five small faces on the card above, and the chart all the same.
  await expect(who.locator("summary small")).toHaveText("9 人");
  const few = page.locator(".sp-poster .sp-faces");
  await expect(few.locator("i")).toHaveText(["", "小", "阿", "A", "B"]);
  await expect(few.locator("img")).toHaveAttribute("src", FACE);
  await expect(who.locator("li").first()).toBeHidden();
  await expect(who.locator(".stay-chart")).toBeVisible();
  // Opened: whoever gave a time comes first, a friend says who brings them; six stand in a row.
  await who.locator("summary").click();
  await expect(who.locator("li span")).toHaveText(["小明", "阿强", "Jay", "A", "B", "C", "D", "E", "F"]);
  await expect(who.locator("li").nth(0).locator("small")).toHaveText(["20:30–21:30"]);
  await expect(who.locator("li").nth(1).locator("small")).toHaveText(["小明带", "20:30–21:30"]);
  await expect(who.locator("li").nth(2).locator("small")).toHaveCount(0);
  const y = async (i: number) => (await who.locator("li").nth(i).boundingBox())!.y;
  expect(await y(5)).toBe(await y(0));
  expect(await y(6)).toBeGreaterThan(await y(0));
  // Remembered for this event on this device, like the old 名单.
  await expect
    .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("roster-open-events") ?? "[]")))
    .toHaveLength(1);
  await page.reload();
  await expect(who.locator("li").first()).toBeVisible();
  await expect(page.locator(".roster-fold")).toHaveCount(0);
  await expect(page.locator(".names")).toHaveCount(0);
});

test("on a computer the tabs stand down the left side", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await member(page);
  await page.goto("/");
  const tabs = page.getByRole("navigation", { name: "主导航" });
  await expect(tabs.getByRole("link")).toHaveText(["活动", "排行榜", "我的"]);
  const first = (await tabs.getByRole("link", { name: "活动" }).boundingBox())!;
  const second = (await tabs.getByRole("link", { name: "排行榜" }).boundingBox())!;
  expect(second.y).toBeGreaterThan(first.y + 30);
  expect(Math.abs(second.x - first.x)).toBeLessThan(2);
  // The page stands beside them, not under.
  const poster = (await page.locator(".sp-poster").boundingBox())!;
  expect(poster.x).toBeGreaterThan(first.x + first.width);
});

test("an event's page shows who is coming as faces, 修改 in the card, 报名 as one wide button, and no tab bar", async ({
  page,
}) => {
  await member(page);
  await page.goto("/e/30-1118");
  await expect(page.locator(".sp-who h3")).toContainText("谁会来");
  await expect(page.locator(".sp-who li")).toHaveText(["小小明"]);
  await expect(page.locator(".sp-who li")).toHaveClass(/mine/);
  await expect(page.getByRole("navigation", { name: "主导航" })).toBeHidden();
  // Signed up: 修改 is a small button in the colour card's corner and scrolls away with it; nothing
  // stays over the faces (Ke Li 2026-12-28).
  const edit = page.getByRole("button", { name: "修改", exact: true });
  await expect(edit).not.toHaveCSS("position", "fixed");
  const head = (await page.locator(".sp-poster").boundingBox())!;
  const small = (await edit.boundingBox())!;
  expect(small.width).toBeLessThan(120);
  expect(small.x + small.width).toBeLessThanOrEqual(head.x + head.width);
  expect(small.y + small.height).toBeLessThanOrEqual(head.y + head.height);
  // Not signed up yet: 报名 is the one wide button at the bottom.
  await page.route("**/api/public/events/30-1120", (route) => route.fulfill({ json: open }));
  await page.route("**/api/m/session/events/10", (route) => route.fulfill({ json: { event: open } }));
  await page.goto("/e/30-1120");
  const cta = page.getByRole("button", { name: "报名", exact: true });
  await expect(cta).toHaveCSS("position", "fixed");
  // The button to press is in one's own look, as the card above it is (Ke Li 2026-12-28): 夜场 by default, …
  await expect(cta).toHaveCSS("background-color", "rgb(23, 24, 29)");
  const box = (await cta.boundingBox())!;
  expect(box.width).toBeGreaterThan(300);
  // … and 烈焰橙 once that is picked. (The page writes its own look back whenever the website's answer
  // about itself arrives, site.ts update(): the pick is written here only once the page is quiet.)
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => {
    localStorage.setItem("my-theme", "court-flame");
    localStorage.setItem("my-mode", "light");
  });
  await page.reload();
  await expect(cta).toHaveCSS("background-color", "rgb(244, 81, 30)");
  await expect(cta).toHaveCSS("color", "rgb(255, 255, 255)");
  // 紫青 is two colours: its button runs from one to the other as its card does, and what counts
  // (the number of people) is the blue-violet between them (Ke Li 2026-12-28).
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => localStorage.setItem("my-theme", "court-violet"));
  await page.reload();
  await expect(cta).toHaveCSS("background-image", "linear-gradient(135deg, rgb(138, 120, 210), rgb(85, 159, 186))");
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--acc"))).toBe(
    "#6b88d2",
  );
});

test("under /g/ an event's page marks its group as its card does: the edge and the tag of one's colour for it", async ({
  page,
}) => {
  await member(page);
  let asked = "";
  await page.route("**/api/groups/color?*", (r) => {
    asked = new URL(r.request().url()).searchParams.get("group") ?? "";
    return r.fulfill({ json: { name: "周末群 羽毛球", color: "#6f9a7e" } });
  });
  await page.route("**/g/weekend/api/public/site", (r) =>
    r.fulfill({ json: { title: "周末群 羽毛球", theme: "court-night", rally: true, groups: true } }),
  );
  await page.goto("/g/weekend/e/30-1118");
  const head = page.locator(".sp-poster");
  await expect(head.locator(".g-tag")).toHaveText("周末群 羽毛球");
  await expect(head.locator(".g-edge")).toHaveCSS("background-color", "rgb(111, 154, 126)");
  expect(asked).toBe("weekend");
  // Not in the group any more, or signed out: what the earlier visit left in this browser is not shown.
  await page.route("**/api/groups/color?*", (r) => r.fulfill({ status: 404, json: {} }));
  await page.reload();
  await expect(head.locator(".sp-poster-when")).toBeVisible();
  await expect(head.locator(".g-tag")).toHaveCount(0);
  // A group at an address of its own is the only one there: nothing to tell apart.
  await page.goto("/e/30-1118");
  await expect(page.locator(".sp-poster .sp-poster-when")).toBeVisible();
  await expect(page.locator(".g-tag")).toHaveCount(0);
});

test("排行榜 is a race: first place on a card, the rest as bars, the member's own row marked", async ({ page }) => {
  await member(page);
  const keys = ["calories", "attendance", "hours", "progress", "streak", "friends", "queue", "early", "likes"];
  const attendance = [
    { rank: 1, name: "Lina", value: 4 },
    { rank: 2, name: "小明", value: 2, prev: 4 },
    { rank: 3, name: "Tom", value: 1, prev: 1 },
  ];
  await page.route("**/api/public/home", (route) =>
    route.fulfill({
      json: {
        currentEvents: [],
        pastEvents: [],
        leaderboard: {
          year: 2030,
          month: 11,
          boards: ["attendance", "streak"],
          ...Object.fromEntries(keys.map((k) => [k, k === "attendance" ? attendance.slice(0, 1) : []])),
          monthly: Object.fromEntries(keys.map((k) => [k, k === "attendance" ? attendance : []])),
        },
      },
    }),
  );
  await page.goto("/me/boards");
  await expect(page.locator(".sp-first")).toContainText("Lina");
  await expect(page.locator(".sp-first")).toContainText("4 次");
  const rows = page.locator(".sp-bars li");
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toHaveClass(/mine/);
  await expect(rows.nth(0).locator(".sp-bar i")).toHaveAttribute("style", /width:\s*50%/);
  // 名次变化 against the same days of last month: up two for them, down two for Tom.
  await expect(rows.nth(0).locator(".sp-bar-rank small")).toHaveClass("up");
  await expect(rows.nth(0).locator(".sp-bar-rank")).toHaveText("2↑前进2");
  await expect(rows.nth(1).locator(".sp-bar-rank small")).toHaveClass("down");
  await expect(page.locator(".sp-mine-rank")).toHaveText("你现在排第 2 名比上个月同期前进 2 名");
  await page.getByRole("button", { name: "2030 年", exact: true }).click();
  await expect(rows).toHaveCount(0);
  await page.getByRole("tab", { name: "连续" }).click();
  await expect(page.getByText("这段时间还没有人上榜")).toBeVisible();
});

test("积分 comes first on 排行榜 when the group has it on: the ranking, one's own weeks, how points are given", async ({
  page,
}) => {
  await member(page);
  await page.route("**/api/public/home", (route) =>
    route.fulfill({ json: { currentEvents: [], pastEvents: [], leaderboard: null } }),
  );
  const none = { visits: 0, run: 0, queue: 0, friend: 0, liked: 0, matches: 0, wins: 0 };
  const e = (rank: number, name: string, play: number, help: number, skill: number) => ({
    rank,
    name,
    play,
    help,
    skill,
    total: play + help + skill,
  });
  await page.route("**/api/m/session/points", (route) =>
    route.fulfill({
      json: {
        on: true,
        rules: {
          weeks: 26,
          best: 2,
          visit1: 10,
          visit2: 3,
          visit3: 1,
          visitMore: 0,
          run: 4,
          queue: 0,
          friend: 1,
          liked: 1,
          helpCap: 6,
          match: 2,
          win: 0,
          matchCap: 6,
          high: 5,
        },
        changed: "2030-11-02",
        top: [
          e(1, "Lina", 176, 55, 40),
          { ...e(2, "小明", 23, 5, 11), me: true },
          e(3, "Tom", 30, 0, 0),
          e(4, "Wendy", 20, 8, 0),
        ],
        mine: {
          play: 23,
          help: 5,
          skill: 11,
          total: 39,
          rank: 2,
          highs: ["2030-11-14"],
          weeks: [
            { from: "2030-11-11", play: 13, help: 0, skill: 6, used: true, counts: { ...none, visits: 2, matches: 3 } },
            {
              from: "2030-11-04",
              play: 10,
              help: 5,
              skill: 0,
              used: true,
              counts: { ...none, visits: 1, run: 1, liked: 1 },
            },
            { from: "2030-10-28", play: 10, help: 0, skill: 0, used: false, counts: { ...none, visits: 1 } },
          ],
        },
      },
    }),
  );
  await page.goto("/me/boards");
  await expect(page.getByRole("tab", { name: "积分" })).toHaveAttribute("aria-selected", "true");
  await expect(page.locator(".pt-span")).toHaveText("最近 26 周里最好的 2 周");
  await expect(page.locator(".sp-first")).toContainText("271");
  const rows = page.locator(".sp-bars li");
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toHaveClass(/mine/);
  await expect(rows.nth(1).locator(".pt-bar i")).toHaveCount(1);
  const shots = process.env.POINTS_SHOTS;
  if (shots) await page.screenshot({ path: `${shots}/board.png`, fullPage: true });
  await page.getByText("我的积分").click();
  const weeks = page.locator(".pt-weeks li");
  await expect(weeks).toHaveCount(4);
  await expect(weeks.nth(0)).toHaveText("11月14日水平新高+5");
  await expect(weeks.nth(2)).toHaveText("11月4日那周打球 ×1 · 开活动 ×1 · 收到赞 ×1+15");
  await expect(weeks.nth(3)).toHaveClass("off");
  await page.getByText("怎么得分").click();
  const rules = page.locator(".pt-rules");
  await expect(rules.filter({ hasText: "开活动" })).toBeVisible();
  // What gives nothing in this group isn't listed.
  await expect(rules.filter({ hasText: "帮忙排队" })).toHaveCount(0);
  await expect(page.getByText(/规则最近在 2030年11月2日改过/)).toBeVisible();
  if (shots) await page.screenshot({ path: `${shots}/mine-rules.png`, fullPage: true });
  // Its texts fit in English too.
  await page.evaluate(() => localStorage.setItem("lang", "en"));
  await page.reload();
  await expect(page.locator(".pt-span")).toHaveText("Best 2 of the last 26 weeks");
  await page.getByText("How points work").click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  if (shots) await page.screenshot({ path: `${shots}/english.png`, fullPage: true });
});

test("我的 shows 出勤 as a map, 花费 and 资料 as rows, each opening its page", async ({ page }) => {
  await member(page);
  await page.route("**/api/m/session/stats*", (route) =>
    route.fulfill({
      json: {
        year: Number(today.slice(0, 4)),
        yearCount: 1,
        totalCount: 1,
        yearSpendCents: 1472,
        avgSpendCents: 1472,
        lastYearCount: 0,
        lastYearSpendCents: 0,
        today,
        history: [{ id: 8, date: today, title: "周六早场", location: "X", cents: 1472, extraCents: 0, attended: true }],
      },
    }),
  );
  await page.goto("/me/profile");
  const heat = page.locator(".sp-heat");
  await expect(heat.locator(".sp-heat-grid > span")).toHaveCount(26);
  await expect(heat.locator("i.done")).toHaveCount(1);
  await expect(heat).toContainText("来了 1 次 · 连续 1 周");
  // No month's name runs out past the squares, also one that begins in the last week.
  const over = await heat.locator(".sp-heat-months").evaluate((row) => {
    const edge = row.getBoundingClientRect().right;
    return [...row.children].filter((c) => {
      if (!c.textContent) return false;
      const r = document.createRange();
      r.selectNodeContents(c);
      return r.getBoundingClientRect().right > edge + 0.5;
    }).length;
  });
  expect(over).toBe(0);
  // 花费 is a row of 我的 now (12/25): this year's total, opening the page with every bill.
  await expect(page.getByRole("button", { name: /^我的花费/ })).toContainText("今年 $15");
  // 资料 is one row; 头像, 名字 and the rest are behind it.
  await expect(page.getByRole("button", { name: /^名字/ })).toHaveCount(0);
  await page.getByRole("button", { name: /^我的资料/ }).click();
  const details = page.getByRole("dialog", { name: "我的资料" });
  await expect(details.getByRole("button", { name: /^名字/ })).toBeVisible();
  await details.locator(".panel-back").click();
  // The rows these stand for are not shown twice.
  await expect(page.getByRole("button", { name: /活动记录/ })).toHaveCount(0);
  await heat.click();
  await expect(page.getByRole("dialog", { name: "活动记录" })).toBeVisible();
});

test("我的 has the year's numbers on the card, the badges as rings and 最常一起打球 on the page", async ({ page }) => {
  await member(page);
  await page.route("**/api/m/session/year*", (route) =>
    route.fulfill({
      json: {
        year: 2026,
        years: [2026, 2025],
        count: 11,
        hours: 58.3,
        kcal: 776,
        early: 3,
        friends: 2,
        queue: 1,
        venue: { name: "Bintang Badminton - Fremont", count: 11 },
        buddies: [
          { name: "Lina", count: 8, avatar: null },
          { name: "arturo", count: 5, avatar: null },
        ],
        milestones: [
          { key: "attendance", value: 11, tier: 1 },
          { key: "hours", value: 58.3, tier: 2 },
          { key: "streak", value: 4, tier: 1 },
          { key: "early", value: 3, tier: 1 },
          { key: "friends", value: 2, tier: 0 },
          { key: "queue", value: 1, tier: 0 },
        ],
      },
    }),
  );
  await page.goto("/me/profile");
  // Ke Li 2026-12-28: the card said too little, and the badges were a row leading to a page of their own.
  const nums = page.locator(".me-card .me-nums > div");
  await expect(nums).toHaveText(["11次活动", "58.3小时在场上", "776千卡", "3次早鸟"]);
  await expect(page.locator(".me-venue")).toHaveText("Bintang Badminton - Fremont最常去的球馆 · 11 次");
  await expect(page.getByRole("button", { name: "上一年" })).toBeEnabled();
  const medals = page.locator(".medal");
  await expect(medals).toHaveCount(6);
  await expect(medals.locator(".medal-ring")).toHaveCount(6);
  await expect(medals.nth(1)).toContainText("58.3 / 100");
  // The ring is the way from the level held to the next: 58.3 of 40 → 100.
  const round = 2 * Math.PI * 21;
  const dash = await medals.nth(1).locator(".ring-done").getAttribute("stroke-dasharray");
  expect(Number(dash?.split(" ")[0])).toBeCloseTo((round * 18.3) / 60, 1);
  // Nothing yet towards the first level of a badge: no arc at all.
  await expect(medals.nth(3).locator(".ring-done")).toHaveCount(0);
  await medals.nth(1).click();
  await expect(page.getByRole("dialog", { name: "时长" })).toContainText("还差 41.7 小时升到金牌");
  await page.getByRole("dialog", { name: "时长" }).click();
  await expect(page.locator(".buddy")).toHaveText(["LLina8 次", "Aarturo5 次"]);
  await expect(page.getByRole("button", { name: /^最常一起打球/ })).toHaveCount(0);
  // Ke Li 2026-12-29: no small titles between the cards, as on Rally's 我的; these two cards carry their names.
  await expect(page.locator(".sp-titled .sp-card-head")).toHaveText(["里程碑", "最常一起打球"]);
  await expect(page.locator("h2.section-title")).toHaveCount(0);
  if (process.env.ME_SHOT) await page.screenshot({ path: process.env.ME_SHOT, fullPage: true });
});

test("我的 holds 外观, 语言 and the legal pages", async ({ page }) => {
  await member(page);
  await page.goto("/me/profile");
  const about = page.locator(".sp-about");
  await expect(about.getByRole("link", { name: "隐私政策" })).toBeVisible();
  // Each once on the page (Ke Li 2026-12-24: twice), and no large title over what the tab already names.
  await expect(page.getByRole("button", { name: "外观" })).toHaveCount(1);
  await expect(page.getByRole("main").getByRole("button", { name: "语言" })).toHaveCount(1);
  await expect(page.getByRole("button", { name: /^退出/ })).toHaveCount(1);
  await expect(page.locator(".sp-head")).toHaveCount(0);
  // 外观, 语言 and 退出登录 close the one 设置 card; the top bar's end has 文A and nothing else
  // (Ke Li 2026-12-26: 「语言切换还是像以前那样放在右上角」), and its menu changes the page where it stands.
  await expect(page.locator(".sp-top a")).toHaveCount(0);
  await page.locator(".sp-top").getByRole("button", { name: /语言/ }).click();
  await page.getByRole("menuitemradio", { name: "繁體中文" }).click();
  await expect(page.locator(".sp-top").getByRole("button", { name: "語言：繁體中文" })).toBeVisible();
  await page.locator(".sp-top").getByRole("button", { name: /語言/ }).click();
  await page.getByRole("menuitemradio", { name: "简体中文" }).click();
  const settings = page.locator(".set-list.no-icons");
  await expect(settings.getByRole("button", { name: /^退出/ })).toBeVisible();
  await settings.getByRole("button", { name: "语言" }).click();
  await settings.getByRole("radio", { name: "English" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Me" })).toBeVisible();
});

// Until the old pages are deleted, the specs written for them still ask for them (sport.ts oldForTests).
test("on this machine a browser test can still ask for the old pages", async ({ page }) => {
  await member(page, false);
  await page.goto("/me");
  await expect(page).toHaveURL(/\/me$/);
  await expect(page.locator(".topbar")).toBeVisible();
  await expect(page.locator(".sp")).toHaveCount(0);
});

test("the new look is the only one: nothing to switch, and a phone that had turned it off gets it too", async ({
  page,
}) => {
  await member(page, false);
  await page.goto("/me/profile");
  // Nothing kept on this phone.
  await page.evaluate(() => localStorage.removeItem("ui-sport"));
  await page.goto("/me/profile");
  await expect(page.locator("html")).toHaveClass(/sport/);
  await expect(page.locator(".sp")).toBeVisible();
  await expect(page.getByRole("button", { name: /新界面/ })).toHaveCount(0);
});

test("管理页: a page one level down has its own bar in place of the group pill, the title and the tabs", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.route("**/api/auth/session", (r) => r.fulfill({ json: { signedIn: false } }));
  await page.route("**/api/admin/test-token/members", (r) =>
    r.fulfill({ json: { pending: [], active: [], inactive: [], deleted: [], viewer: { caps: ["owner"] } } }),
  );
  await page.route("**/api/admin/test-token/events?*", (r) =>
    r.fulfill({ json: { current: [], past: [], morePast: false } }),
  );
  await page.route("**/api/admin/test-token/telegram", (r) => r.fulfill({ json: {} }));
  await page.route("**/api/admin/test-token/settings", (r) => r.fulfill({ json: { friendCap: 2 } }));
  await page.addInitScript(() => localStorage.setItem("ui-sport", "1"));
  await page.goto("/admin/test-token");
  await expect(page.getByRole("button", { name: "＋ 新建活动" })).toBeVisible();
  await expect(page.locator(".sp-head h1")).toBeVisible();
  const tabs = page.locator(".tabs.admin-tabs");
  await expect(tabs).toBeVisible();

  await tabs.getByRole("button", { name: "设置" }).click();
  await page.getByRole("button", { name: /入群和报名/ }).click();
  await expect(page.locator(".sub-bar")).toBeVisible();
  await expect(page.locator(".sp-top")).toBeHidden();
  await expect(page.locator(".sp-head")).toBeHidden();
  await expect(tabs).toBeHidden();

  await page.locator(".sub-bar .panel-back").click();
  await expect(page.locator(".sp-head h1")).toBeVisible();
  await expect(tabs).toBeVisible();
});

test("「确定吗？」 is the app's own card, not the browser's box: 取消 keeps things, 确定 goes on", async ({ page }) => {
  await member(page);
  const cancelled: string[] = [];
  await page.route("**/api/m/session/events/9/cancel", (route) => {
    cancelled.push(route.request().method());
    return route.fulfill({ json: { ok: true } });
  });
  // The browser's own box would fail the test: nothing answers it.
  page.on("dialog", () => {
    throw new Error("the browser's box opened");
  });
  await page.goto("/e/30-1118");
  await page.getByRole("button", { name: "修改", exact: true }).click();
  await page.getByRole("button", { name: "取消报名" }).click();
  const card = page.getByRole("alertdialog");
  await expect(card).toContainText("确定取消报名吗？");
  await card.getByRole("button", { name: "取消", exact: true }).click();
  await expect(card).toHaveCount(0);
  expect(cancelled).toEqual([]);
  await page.getByRole("button", { name: "取消报名" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "确定" }).click();
  await expect.poll(() => cancelled).toEqual(["POST"]);
});

test("in the app, the group's name opens 我的群 as a sheet on the page; another group opens from there", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const groups = [
      { origin: location.origin, name: "测试群", color: "#d38a6c" },
      { origin: "https://sbbc.llmat.dev", name: "SBBC", color: "#6d8fb0" },
    ];
    Object.assign(window, {
      Capacitor: {
        isNativePlatform: () => true,
        getPlatform: () => "ios",
        Plugins: {
          Preferences: {
            get: async ({ key }: { key: string }) => ({ value: key === "groups" ? JSON.stringify(groups) : null }),
            set: async () => {},
          },
        },
      },
    });
  });
  await member(page);
  await page.goto("/");
  await page.getByRole("button", { name: "群组" }).click();
  const sheet = page.getByRole("dialog", { name: "群组" });
  await expect(sheet).toHaveCSS("position", "fixed");
  await expect(sheet.getByRole("button", { name: /测试群/ })).toHaveAttribute("aria-current", "true");
  await expect(sheet.getByRole("button", { name: "全部群 · 加入新群" })).toBeVisible();
  // The whole sheet is on screen, at the bottom of it.
  const view = page.viewportSize()!;
  await expect
    .poll(async () => {
      const box = (await sheet.boundingBox())!;
      return Math.round(box.y + box.height);
    })
    .toBe(view.height);
  // Another group: through the app's first page, which signs in there as the same account.
  const left = page
    .waitForRequest((r) => r.url().startsWith("capacitor://localhost/"), { timeout: 5000 })
    .catch(() => null);
  await sheet.getByRole("button", { name: /SBBC/ }).click();
  await left;
});

/** 收起 (Ke Li 2026-12-29): on a 刚打完 event's own page, one button puts it away into 历史活动. */
test("a just-played event is put away from its own page", async ({ page }) => {
  await member(page);
  let away = false;
  const played = () => ({
    ...event,
    id: 7,
    code: "26-1116",
    date: "2026-11-16",
    title: "下午场",
    status: "settled",
    canEdit: false,
    justPlayed: !away,
    likes: { open: true, max: 2, given: 0, received: 0 },
  });
  await page.route("**/api/public/events/26-1116", (route) => route.fulfill({ json: played() }));
  await page.route("**/api/m/session/events/7", (route) => route.fulfill({ json: { event: played() } }));
  let sent = 0;
  await page.route("**/api/m/session/events/7/put-away", (route) => {
    sent++;
    away = true;
    return route.fulfill({ json: { ok: true } });
  });
  await page.goto("/e/26-1116");
  const button = page.getByRole("button", { name: "收进历史活动" });
  await expect(button).toBeVisible();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/put-away.png`, fullPage: true });
  await button.click();
  await expect(button).toHaveCount(0);
  await expect(page.locator(".put-away")).toHaveCount(0);
  expect(sent).toBe(1);
});

/** 刚打完 (Ke Li 2026-12-17): on top of 活动, with 点个赞 at hand. */
test("a just-played event stays on top of 活动 with 点赞", async ({ page }) => {
  await member(page);
  const played = {
    ...event,
    id: 7,
    code: "26-1116",
    title: "下午场",
    status: "settled",
    justPlayed: true,
    likes: { open: true, max: 2, given: 0, received: 0 },
  };
  await page.route("**/api/m/session/events", (route) =>
    route.fulfill({ json: { events: [played, event, open], history: [], friendCap: 2 } }),
  );
  await page.goto("/");
  const card = page.locator(".jp-card");
  await expect(card).toContainText("刚打完");
  await expect(card.getByRole("button", { name: "点个赞" })).toBeVisible();
  await expect(card).toContainText("下午场");
  // The old address of the 活动 tab shows the same page.
  await page.goto("/me");
  await expect(page.locator(".jp-card")).toContainText("下午场");
});
