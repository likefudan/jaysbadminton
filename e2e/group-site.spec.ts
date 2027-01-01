import { expect, test, type Page } from "@playwright/test";
import { answer, sayYes } from "./ask";

/**
 * A group's pages below /g/<slug> on the website of all groups (src/web/base.ts). The API is answered
 * here: only the test site has such groups. Asking anywhere but below the group's address fails.
 */
const G = "/g/sv-weekend";
const SHOTS = process.env.POINTS_SHOTS;

async function serve(page: Page, signedIn: boolean, more: Record<string, unknown> = {}) {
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
      "/api/auth/session": {
        enabled: true,
        signedIn,
        email: signedIn ? "ming@example.com" : null,
        hasMember: false,
        ...more,
      },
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
  await expect(page.getByRole("banner").getByText("Sunnyvale 周末羽毛球")).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-accent", "green");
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
  await expect(page.locator("html")).toHaveAttribute("data-accent", "green");
  const kept = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.includes("site-")));
  expect(kept.length).toBeGreaterThan(0);
  for (const key of kept) expect(key).toMatch(/^\/g\/sv-weekend:/);
});

test("the Owner sets the 安全 PIN with an emailed code, right where it is first asked for", async ({ page }) => {
  // A group made in one step has no PIN yet, and no password at all (Ke Li 2026-12-24).
  await serve(page, true, { role: "owner", pin: "none" });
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
  let reset: unknown;
  await page.route(`**${G}/api/admin/google/settings/reset`, (r) => {
    reset = r.request().postDataJSON();
    return r.fulfill({ json: { ok: true } });
  });
  await sayYes(page);
  await page.goto(`${G}/admin/google?tab=settings&sub=security`);
  await expect(page.getByRole("heading", { name: "安全 PIN" })).toBeVisible();
  await expect(page.getByText("它不是登录密码：进这个群用你的账号。")).toBeVisible();
  await expect(page.getByText("还没有设置。")).toBeVisible();
  await expect(page.getByText("群主密码")).toHaveCount(0);

  // 清空所有数据 is confirmed with it: with none yet, the form has the Owner set one first.
  await page.getByRole("button", { name: "清空所有数据" }).click();
  await page.getByLabel("请输入「清空所有数据」").fill("清空所有数据");
  await expect(page.getByText("这类操作要用安全 PIN 确认，你还没有设过。")).toBeVisible();
  await expect(page.getByRole("button", { name: "确认清空" })).toBeDisabled();
  await page.getByRole("button", { name: "发送验证码" }).click();
  await expect(page.getByText("验证码已发到 o***@x.co")).toBeVisible();
  await page.getByLabel("验证码", { exact: true }).fill("12345678");
  // Digits only, and six of them.
  await page.getByLabel("新的安全 PIN").fill("24x68");
  await expect(page.getByLabel("新的安全 PIN")).toHaveValue("2468");
  await page.getByRole("button", { name: "设好 PIN" }).click();
  await expect(page.getByText("安全 PIN 是 6 位数字")).toBeVisible();
  expect(sent).toBeUndefined();
  await page.getByLabel("新的安全 PIN").fill("246810");
  await page.getByRole("button", { name: "设好 PIN" }).click();
  await expect.poll(() => sent).toEqual({ code: "12345678", next: "246810" });
  // Set, and filled in for what was being confirmed.
  await expect(page.getByText("PIN 设好了，已经替你填上。")).toBeVisible();
  await expect(page.getByLabel("安全 PIN", { exact: true })).toHaveValue("246810");
  await page.getByRole("button", { name: "确认清空" }).click();
  await expect.poll(() => reset).toEqual({ confirm: "清空所有数据", password: "246810" });
});

test("the Owner gives the group another time zone with the PIN; an admin only reads it", async ({ page }) => {
  await serve(page, true, { role: "owner", pin: "set" });
  const viewer = { id: "1", role: "owner", caps: ["owner", "group"] };
  const members = { pending: [], active: [], inactive: [], deleted: [], organizers: null, viewer };
  await page.route(`**${G}/api/admin/google/members`, (r) => r.fulfill({ json: members }));
  const settings = {
    theme: "minimal-forest",
    glass: {},
    siteTitle: "Sunnyvale 周末羽毛球",
    appNames: null,
    timeZone: "America/Los_Angeles",
    timeZoneChanges: true,
    timeZoneMine: true,
  };
  await page.route(`**${G}/api/admin/google/settings`, (r) => r.fulfill({ json: settings }));
  let sent: unknown;
  await page.route(`**${G}/api/admin/google/settings/time-zone`, (r) => {
    sent = r.request().postDataJSON();
    return r.fulfill({ json: { timeZone: "America/New_York", events: 3 } });
  });
  await page.goto(`${G}/admin/google?tab=settings&sub=looks`);
  await expect(page.getByRole("heading", { name: "时区", exact: true })).toBeVisible();
  await expect(page.getByText(/太平洋时间 · Los Angeles \(UTC-\d\)/)).toBeVisible();
  await page.getByRole("button", { name: "修改", exact: true }).click();
  await expect(page.getByText("所有活动的日期和钟点都不变")).toBeVisible();
  // Nothing to save until another zone is picked and the PIN typed.
  await expect(page.getByRole("button", { name: "保存时区" })).toBeDisabled();
  await page.getByLabel("新的时区").selectOption("America/New_York");
  await page.getByLabel("安全 PIN", { exact: true }).fill("246810");
  await page.getByRole("button", { name: "保存时区" }).click();
  await expect.poll(() => sent).toEqual({ timeZone: "America/New_York", password: "246810" });
  await expect(page.getByText(/东部时间 · New York \(UTC-\d\)/)).toBeVisible();
  await expect(page.getByRole("button", { name: "保存时区" })).toHaveCount(0);
  // This device shows the new zone at once, and keeps it for the next visit.
  expect(await page.evaluate(() => Object.values(localStorage))).toContain("America/New_York");

  // An admin of the group reads it and has no button.
  settings.timeZoneMine = false;
  settings.timeZone = "America/New_York";
  await page.reload();
  await expect(page.getByText(/东部时间 · New York/)).toBeVisible();
  await expect(page.getByRole("button", { name: "修改", exact: true })).toHaveCount(0);
});

test("群的标签颜色 in a group's 设置: the one in turn until picked, then the Owner's pick, saved at once", async ({
  page,
}) => {
  await serve(page, true, { role: "owner", pin: "set" });
  const viewer = { id: "1", role: "owner", caps: ["owner", "group"] };
  const members = { pending: [], active: [], inactive: [], deleted: [], organizers: null, viewer };
  await page.route(`**${G}/api/admin/google/members`, (r) => r.fulfill({ json: members }));
  const settings = {
    theme: "court-night",
    glass: {},
    siteTitle: "Sunnyvale 周末羽毛球",
    appNames: null,
    tag: null,
    tagInTurn: "mint",
  };
  let sent: unknown;
  await page.route(`**${G}/api/admin/google/settings`, (r) => {
    if (r.request().method() === "GET") return r.fulfill({ json: settings });
    sent = r.request().postDataJSON();
    return r.fulfill({ json: { ok: true } });
  });
  await page.goto(`${G}/admin/google?tab=settings&sub=looks`);
  await expect(page.getByRole("heading", { name: "群的标签颜色" })).toBeVisible();
  // A group has that one colour: the look and the tab bar's glass are each person's, under 我的 › 外观.
  await expect(page.getByRole("heading", { name: "导航栏透明度" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "默认外观" })).toHaveCount(0);
  await expect(page.locator(".schemes, .glass-sample")).toHaveCount(0);
  const card = page.locator(".tag-card");
  // Twelve to pick from; nothing picked yet, so the one the group's number gives it is marked.
  await expect(card.getByRole("button")).toHaveCount(12);
  await expect(card.getByRole("button", { name: "薄荷" })).toHaveAttribute("aria-pressed", "true");
  await expect(card.locator(".g-tag")).toHaveText("Sunnyvale 周末羽毛球");
  await expect(card.locator(".g-tag")).toHaveCSS("background-color", "rgb(168, 230, 196)");
  await card.getByRole("button", { name: "玫瑰" }).click();
  await expect.poll(() => sent).toEqual({ tag: "rose" });
  await expect(card.getByRole("button", { name: "玫瑰" })).toHaveAttribute("aria-pressed", "true");
  await expect(card.locator(".g-tag")).toHaveCSS("background-color", "rgb(232, 138, 172)");
  // The page is named for what it holds now (Ke Li 2026-12-28), and beside Rally 设置 has no 退出登录:
  // the account is signed out of on Rally's 我的.
  await expect(page.getByRole("heading", { name: "标签颜色和公共页面" })).toBeVisible();
  await page.goto(`${G}/admin/google?tab=settings`);
  await expect(page.getByRole("button", { name: "退出登录" })).toBeVisible();
  await page.route(`**${G}/api/public/site`, (r) =>
    r.fulfill({ json: { title: "Sunnyvale 周末羽毛球", theme: "court-night", rally: true, groups: true } }),
  );
  await page.reload();
  await expect(page.getByRole("button", { name: /^标签颜色和公共页面/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /^外观和公共页面/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "使用指南" })).toBeVisible();
  await expect(page.getByRole("button", { name: "退出登录" })).toHaveCount(0);
});

test("比分记录 under 高级设置: the switch reads as the setting is, off and then on", async ({ page }) => {
  await serve(page, true, { role: "owner", pin: "set" });
  const viewer = { id: "1", role: "owner", caps: ["owner", "group"] };
  const members = { pending: [], active: [], inactive: [], deleted: [], organizers: null, viewer };
  await page.route(`**${G}/api/admin/google/members`, (r) => r.fulfill({ json: members }));
  const settings: Record<string, unknown> = { siteTitle: "Sunnyvale 周末羽毛球", tagInTurn: "mint", scoresOn: false };
  const sent: unknown[] = [];
  await page.route(`**${G}/api/admin/google/settings`, (r) => {
    if (r.request().method() === "GET") return r.fulfill({ json: settings });
    sent.push(r.request().postDataJSON());
    Object.assign(settings, r.request().postDataJSON());
    return r.fulfill({ json: { ok: true } });
  });
  await page.goto(`${G}/admin/google?tab=settings&sub=scores`);
  const on = page.getByRole("switch", { name: /记录比分/ });
  await expect(on).not.toBeChecked();
  await on.click();
  await expect.poll(() => sent).toEqual([{ scoresOn: true }]);
  await expect(on).toBeChecked();
  await page.reload();
  await expect(on).toBeChecked();
});

/** A group's 设置 as its Owner has it open: what the page saves is what the next look at it reads. */
async function openSetting(page: Page, sub: string, settings: Record<string, unknown>) {
  await serve(page, true, { role: "owner", pin: "set" });
  const viewer = { id: "1", role: "owner", caps: ["owner", "group"] };
  const members = { pending: [], active: [], inactive: [], deleted: [], organizers: null, viewer };
  await page.route(`**${G}/api/admin/google/members`, (r) => r.fulfill({ json: members }));
  const kept = { siteTitle: "Sunnyvale 周末羽毛球", tagInTurn: "mint", ...settings };
  const sent: unknown[] = [];
  await page.route(`**${G}/api/admin/google/settings`, (r) => {
    if (r.request().method() === "GET") return r.fulfill({ json: kept });
    const body = r.request().postDataJSON();
    sent.push(body);
    // As the server does with an empty box (num in worker/http.ts).
    if (Object.values(body).includes(null))
      return r.fulfill({ status: 400, json: { error: { code: "bad_request", message: "请填数字" } } });
    return r.fulfill({ json: { ok: true } });
  });
  await page.goto(`${G}/admin/google?tab=settings&sub=${sub}`);
  return sent;
}

test("设置: a number put back after a save is saved again, and an empty box is not taken for 0", async ({ page }) => {
  const likes = { hours: 24, pct: 15, titleMax: 1, titles: [] };
  const sent = await openSetting(page, "play", { pastEventDays: 183, calorieReadDays: 30, likes });
  const card = page.locator(".card", { hasText: "补建活动和卡路里" });
  const past = card.getByLabel("可以补建多少天前开始的活动");
  for (const n of ["30", "183"]) {
    await past.fill(n);
    await card.getByRole("button", { name: "保存", exact: true }).click();
    await expect(card.getByRole("button", { name: "已保存" })).toBeVisible();
  }
  expect(sent).toEqual([{ pastEventDays: 30 }, { pastEventDays: 183 }]);
  await past.fill("");
  await card.getByRole("button", { name: "保存", exact: true }).click();
  await expect(card.getByText("请填数字")).toBeVisible();
  expect(sent[2]).toEqual({ pastEventDays: null });
});

test("称号: the group's own, each on or off at once, and how many a like may carry", async ({ page }) => {
  const title = (id: string, zh: string, builtin = true) => ({ id, zh, tw: null, en: null, builtin, off: false });
  const titles = [
    title("save", "救球王"),
    title("smash", "杀球王"),
    { ...title("g1", "铁人", false), en: "Iron legs" },
  ];
  const likes = { hours: 24, pct: 15, titleMax: 1, titles };
  const sent = await openSetting(page, "play", { pastEventDays: 183, calorieReadDays: 30, likes });
  await page.getByRole("switch", { name: "杀球王" }).click();
  await page.getByRole("group", { name: "称号" }).getByRole("button", { name: "2 个" }).click();
  await page.getByRole("button", { name: "加一个称号" }).click();
  await page.getByRole("textbox", { name: "称号", exact: true }).fill("人生导师");
  await page.getByLabel("English（可不填）").fill("Life coach");
  if (process.env.UI_REVIEW_SCREENSHOTS)
    await page.screenshot({ path: `${process.env.UI_REVIEW_SCREENSHOTS}/titles-setting.png`, fullPage: true });
  await page.getByRole("button", { name: "保存", exact: true }).last().click();
  await expect
    .poll(() => sent)
    .toEqual([
      { likeTitles: { turn: [{ id: "smash", on: false }] } },
      { likeTitleMax: 2 },
      { likeTitles: { add: [{ zh: "人生导师", tw: "", en: "Life coach" }] } },
    ]);
  // Its own in the other languages under its name; the form closes once it is saved.
  await expect(page.locator(".set-item", { hasText: "铁人" })).toContainText("Iron legs");
  await expect(page.getByLabel("English（可不填）")).toHaveCount(0);
});

test("查数据: what was understood is written from the sheet, and another reading is a tap away", async ({ page }) => {
  await serve(page, true, { role: "owner", pin: "set" });
  const viewer = { id: "1", role: "owner", caps: ["owner", "group"] };
  const members = { pending: [], active: [], inactive: [], deleted: [], organizers: null, viewer, ask: true };
  await page.route(`**${G}/api/admin/google/members`, (r) => r.fulfill({ json: members }));
  const sheet = {
    rows: "member",
    measure: "attended",
    period: "month",
    weekdays: [],
    venue: "",
    who: "",
    op: "gt",
    value: 3,
    order: "desc",
    limit: null,
  };
  const names = ["Amy", "Bob", "Cat", "Dan"];
  const answer = (query: typeof sheet) => ({
    cant: "",
    answer: {
      query,
      from: query.period === "month" ? "2027-01-01" : "2026-12-03",
      to: "2027-01-01",
      left: 0,
      lines: names.slice(0, query.op === "gt" ? 2 : 4).map((name, i) => ({ name, value: 7 - i })),
    },
  });
  const asked: unknown[] = [];
  await page.route(`**${G}/api/admin/google/query/ask`, (r) => {
    asked.push(r.request().postDataJSON());
    const text = r.request().postDataJSON().text as string;
    return r.fulfill({
      json: text.includes("钱") ? { answer: null, cant: "费用在这里查不了，请到「管理 › 收款」看。" } : answer(sheet),
    });
  });
  const ran: { query: typeof sheet }[] = [];
  await page.route(`**${G}/api/admin/google/query/run`, (r) => {
    ran.push(r.request().postDataJSON());
    return r.fulfill({ json: answer(r.request().postDataJSON().query) });
  });
  await page.goto(`${G}/admin/google?tab=members`);
  await page.getByRole("button", { name: "查数据" }).click();
  const panel = page.getByRole("dialog", { name: "查数据" });
  await panel.getByRole("button", { name: "这个月有哪些人打球超过三次？" }).click();
  await panel.getByRole("button", { name: "查", exact: true }).click();
  const read = panel.locator(".ask-read");
  await expect(read).toContainText("本月（2027-01-01 到 2027-01-01）");
  await expect(read).toContainText("每人到场的场数");
  await expect(read).toContainText("多于 3");
  await expect(read).toContainText("带的朋友、被记缺席的、取消的和还没开始的活动");
  await expect(panel.getByText("结果 · 2 条")).toBeVisible();
  await expect(panel.locator(".set-item")).toHaveText(["Amy7", "Bob6"]);
  expect(asked).toEqual([{ text: "这个月有哪些人打球超过三次？" }]);
  if (process.env.UI_REVIEW_SCREENSHOTS) {
    await page.setViewportSize({ width: 390, height: 1500 });
    await page.screenshot({ path: `${process.env.UI_REVIEW_SCREENSHOTS}/query.png` });
  }

  // 「三次以上」 read the other way: no AI is asked again.
  await read.getByRole("button", { name: "换成 3 及以上" }).click();
  await expect(panel.getByText("结果 · 4 条")).toBeVisible();
  await expect(read).toContainText("3 及以上");
  await read.getByRole("button", { name: "换成最近 30 天" }).click();
  await expect(read).toContainText("最近 30 天（2026-12-03 到 2027-01-01）");
  expect(ran.map((x) => [x.query.op, x.query.period])).toEqual([
    ["gte", "month"],
    ["gte", "30"],
  ]);
  expect(asked).toHaveLength(1);

  // What can't be asked is said, with no results.
  await panel.getByLabel("想查什么").fill("谁欠钱最多？");
  await panel.getByRole("button", { name: "查", exact: true }).click();
  await expect(panel.getByText("费用在这里查不了，请到「管理 › 收款」看。")).toBeVisible();
  await expect(panel.locator(".ask-read")).toHaveCount(0);
});

test("查数据 is not offered where the website has no AI", async ({ page }) => {
  await serve(page, true, { role: "owner", pin: "set" });
  const viewer = { id: "1", role: "owner", caps: ["owner", "group"] };
  const members = { pending: [], active: [], inactive: [], deleted: [], organizers: null, viewer };
  await page.route(`**${G}/api/admin/google/members`, (r) => r.fulfill({ json: members }));
  await page.goto(`${G}/admin/google?tab=members`);
  await expect(page.getByText("还没有成员")).toBeVisible();
  await expect(page.getByRole("button", { name: "查数据" })).toHaveCount(0);
});

test("提醒设置: a switch is saved as it is turned, the hours by their own 保存", async ({ page }) => {
  const sent = await openSetting(page, "remind", {
    reminderEnabled: false,
    reminderHours: 24,
    dunningHour: 9,
    weeklyDigest: true,
  });
  await expect(page.getByRole("button", { name: "保存", exact: true })).toHaveCount(0);
  await page.getByRole("switch", { name: "报名截止前提醒" }).click();
  await expect.poll(() => sent).toEqual([{ reminderEnabled: true }]);
  await page.getByRole("switch", { name: "每周一发送健康简报" }).click();
  await expect.poll(() => sent).toEqual([{ reminderEnabled: true }, { weeklyDigest: false }]);
  await page.getByLabel("截止前几小时提醒").fill("12");
  await page.getByRole("button", { name: "保存", exact: true }).click();
  await expect(page.getByRole("button", { name: "已保存" })).toBeVisible();
  expect(sent[2]).toEqual({ reminderHours: 12 });
});

test("邀请和分享: the page is called what its row in 高级设置 is", async ({ page }) => {
  await openSetting(page, "advanced", { inviteDays: 3, shareOut: true });
  await page.getByRole("button", { name: /^邀请和分享/ }).click();
  await expect(page.locator(".sub-bar")).toContainText("邀请和分享");
});

const RULES = {
  weeks: 26,
  best: 20,
  visit1: 10,
  visit2: 3,
  visit3: 1,
  visitMore: 0,
  run: 4,
  queue: 2,
  friend: 1,
  liked: 1,
  helpCap: 6,
  match: 2,
  win: 0,
  matchCap: 6,
  high: 5,
};

test("群积分 under 高级设置: every number is the Owner's to set, seen in the ranking before it is saved", async ({
  page,
}) => {
  await serve(page, true, { role: "owner", pin: "set" });
  const viewer = { id: "1", role: "owner", caps: ["owner", "group"] };
  const members = { pending: [], active: [], inactive: [], deleted: [], organizers: null, viewer };
  await page.route(`**${G}/api/admin/google/members`, (r) => r.fulfill({ json: members }));
  const settings = { siteTitle: "Sunnyvale 周末羽毛球", tagInTurn: "mint", scoresOn: false, pointsOn: false };
  await page.route(`**${G}/api/admin/google/settings`, (r) => r.fulfill({ json: settings }));
  const kept = { on: false, rules: RULES };
  const sent: unknown[] = [];
  await page.route(`**${G}/api/admin/google/settings/points`, (r) => {
    if (r.request().method() === "GET") return r.fulfill({ json: kept });
    sent.push(r.request().postDataJSON());
    Object.assign(kept, r.request().postDataJSON());
    return r.fulfill({ json: { ok: true } });
  });
  const parts = { play: 0, help: 0, skill: 0 };
  await page.route(`**${G}/api/admin/google/settings/points/preview`, (r) => {
    const queue = r.request().postDataJSON().rules.queue as number;
    const top = [
      { rank: 1, name: "小林", total: 180 + queue * 10, was: 2, ...parts },
      { rank: 2, name: "Tom", total: 190, was: 1, ...parts },
      { rank: 3, name: "Wendy", total: 151, was: 3, ...parts },
    ];
    return r.fulfill({ json: { top, warning: null } });
  });
  await page.goto(`${G}/admin/google?tab=settings&sub=advanced`);
  await page.getByRole("button", { name: /^群积分\s*关/ }).click();
  const on = page.getByRole("switch", { name: /打开群积分/ });
  await expect(on).not.toBeChecked();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/settings-top.png` });
  await on.click();
  await expect.poll(() => sent).toEqual([{ on: true }]);
  const boxes = page.getByRole("spinbutton");
  await expect(boxes).toHaveCount(15);
  const save = page.getByRole("button", { name: "保存", exact: true });
  await expect(save).toBeDisabled();

  await page.getByLabel("帮忙排队").fill("5");
  await expect(page.getByRole("heading", { name: "保存后的排名" })).toBeVisible();
  await expect(page.locator(".pt-preview li").first()).toHaveText("1小林↑前进1230");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/settings.png`, fullPage: true });

  // Coming every day alone would be enough to be first: said, not forbidden.
  await page.getByLabel("第 4 次起，每次").fill("10");
  await expect(page.getByText(/天天来的人光靠出勤就能排第一/)).toBeVisible();
  await expect(save).toBeEnabled();
  if (SHOTS) await page.locator(".pt-warn").screenshot({ path: `${SHOTS}/warning.png` });
  // Not a number that can be: what is wrong, and no saving.
  await page.getByLabel("取最好几周").fill("30");
  await expect(page.getByRole("alert")).toHaveText("取最好的周数不能比看的周数多");
  await expect(save).toBeDisabled();
  await page.getByLabel("取最好几周").fill("20");
  await page.getByLabel("第 4 次起，每次").fill("0");
  await save.click();
  await expect.poll(() => sent.at(-1)).toEqual({ rules: { ...RULES, queue: 5 } });
  await expect(page.getByRole("button", { name: "已保存" })).toBeVisible();

  await page.getByRole("button", { name: "恢复默认" }).click();
  await expect(page.getByLabel("帮忙排队")).toHaveValue("2");
  await save.click();
  await expect.poll(() => sent.at(-1)).toEqual({ rules: RULES });
});

test("群积分 under 高级设置, for an admin: to read, not to change", async ({ page }) => {
  await serve(page, true, { role: "admin", pin: "set" });
  const viewer = { id: "1", role: "admin", caps: ["group"] };
  const members = { pending: [], active: [], inactive: [], deleted: [], organizers: null, viewer };
  await page.route(`**${G}/api/admin/google/members`, (r) => r.fulfill({ json: members }));
  await page.route(`**${G}/api/admin/google/settings`, (r) => r.fulfill({ json: { siteTitle: "Sunnyvale" } }));
  await page.route(`**${G}/api/admin/google/settings/points`, (r) => r.fulfill({ json: { on: true, rules: RULES } }));
  await page.goto(`${G}/admin/google?tab=settings&sub=points`);
  await expect(page.getByText("只有群主可以改。")).toBeVisible();
  await expect(page.getByRole("switch", { name: /打开群积分/ })).toBeDisabled();
  await expect(page.getByLabel("开活动")).toBeDisabled();
  await expect(page.getByRole("button", { name: "保存", exact: true })).toHaveCount(0);
});

test("设置's rows are all there before the settings are: only their values come later", async ({ page }) => {
  await serve(page, true, { role: "owner", pin: "set" });
  const viewer = { id: "1", role: "owner", caps: ["owner", "group"] };
  const members = { pending: [], active: [], inactive: [], deleted: [], organizers: null, viewer };
  await page.route(`**${G}/api/admin/google/members`, (r) => r.fulfill({ json: members }));
  let held: (() => void)[] | null = [];
  const answer = () => {
    held?.forEach((go) => go());
    held = null;
  };
  await page.route(`**${G}/api/admin/google/settings`, async (r) => {
    if (held) await new Promise<void>((go) => held!.push(go));
    await r.fulfill({
      json: {
        siteTitle: "Sunnyvale 周末羽毛球",
        tagInTurn: "mint",
        scoresOn: false,
        pointsOn: false,
        venueMaps: false,
        aiCentral: true,
      },
    });
  });
  const labels = () => page.locator(".set-label").allTextContents();

  // Straight from a link, with nothing known yet.
  await page.goto(`${G}/admin/google?tab=settings&sub=advanced`);
  await expect(page.getByRole("button", { name: /^活动地图/ })).toBeVisible();
  const before = await labels();
  const top = (await page.getByRole("button", { name: /^群操作记录/ }).boundingBox())!.y;
  answer();
  await expect(page.getByRole("button", { name: /^活动地图\s*关/ })).toBeVisible();
  expect(await labels()).toEqual(before);
  expect((await page.getByRole("button", { name: /^群操作记录/ }).boundingBox())!.y).toBe(top);

  // The menu above it.
  held = [];
  await page.goto(`${G}/admin/google?tab=settings`);
  await expect(page.getByRole("button", { name: /^标签颜色和公共页面/ })).toBeVisible();
  const menu = await labels();
  answer();
  await expect(page.getByRole("button", { name: /入群要审核/ })).toBeVisible();
  expect(await labels()).toEqual(menu);
});

for (const role of ["owner", "admin"])
  test(`活动地图 under 高级设置, for the ${role}: off until turned on, and as it was when that fails`, async ({
    page,
  }) => {
    await serve(page, true, { role, pin: "set" });
    const viewer = { id: "1", role, caps: role === "owner" ? ["owner", "group"] : ["group"] };
    const members = { pending: [], active: [], inactive: [], deleted: [], organizers: null, viewer };
    await page.route(`**${G}/api/admin/google/members`, (r) => r.fulfill({ json: members }));
    const settings: Record<string, unknown> = {
      siteTitle: "Sunnyvale 周末羽毛球",
      tagInTurn: "mint",
      venueMaps: false,
    };
    const sent: unknown[] = [];
    let down = false;
    await page.route(`**${G}/api/admin/google/settings`, (r) => {
      if (r.request().method() === "GET") return r.fulfill({ json: settings });
      if (down) return r.fulfill({ status: 500, json: { error: { code: "internal", message: "出错了" } } });
      sent.push(r.request().postDataJSON());
      Object.assign(settings, r.request().postDataJSON());
      return r.fulfill({ json: { ok: true } });
    });
    await page.goto(`${G}/admin/google?tab=settings&sub=advanced`);
    await page.getByRole("button", { name: /^活动地图\s*关/ }).click();
    const on = page.getByRole("switch", { name: /活动详情页显示球馆附近地图/ });
    await expect(on).not.toBeChecked();
    await on.click();
    await expect.poll(() => sent).toEqual([{ venueMaps: true }]);
    await expect(on).toBeEnabled();
    if (process.env.TODAY_SHOTS) await page.screenshot({ path: `${process.env.TODAY_SHOTS}/maps-page.png` });
    down = true;
    await on.click();
    await expect(page.locator(".error")).toHaveText("出错了");
    await expect(on).toBeChecked();
    await page.locator(".sub-bar").getByRole("button", { name: "高级设置" }).click();
    await expect(page.getByRole("button", { name: /^活动地图\s*开/ })).toBeVisible();
    if (process.env.TODAY_SHOTS) await page.screenshot({ path: `${process.env.TODAY_SHOTS}/maps-menu.png` });
  });

test("the Owner asks an admin to take the group over with the PIN; the admin accepts on their 设置 page", async ({
  page,
}) => {
  await serve(page, true, { role: "owner", pin: "set" });
  const viewer = { id: "1", role: "owner", caps: ["owner", "group"] };
  const members = { pending: [], active: [], inactive: [], deleted: [], organizers: null, viewer };
  await page.route(`**${G}/api/admin/google/members`, (r) => r.fulfill({ json: members }));
  const settings: Record<string, unknown> = { theme: "minimal-forest", glass: {}, siteTitle: "Sunnyvale 周末羽毛球" };
  await page.route(`**${G}/api/admin/google/settings`, (r) => r.fulfill({ json: settings }));
  const until = "2027-01-07T18:00:00.000Z";
  const view: { admins: unknown[]; offer: unknown } = { admins: [], offer: null };
  await page.route(`**${G}/api/admin/google/owner-change`, (r) => r.fulfill({ json: view }));
  let sent: unknown;
  await page.route(`**${G}/api/admin/google/owner-change/offer`, (r) => {
    sent = r.request().postDataJSON();
    view.offer = { to: { id: "M007", name: "Finn" }, at: "2026-12-24T18:00:00.000Z", until };
    return r.fulfill({ json: view });
  });
  await page.route(`**${G}/api/admin/google/owner-change/withdraw`, (r) => {
    view.offer = null;
    return r.fulfill({ json: view });
  });

  // With no admin there is nobody to hand it to, and the card says what to do first.
  await page.goto(`${G}/admin/google?tab=settings&sub=security`);
  await expect(page.getByRole("heading", { name: "把群交给别人" })).toBeVisible();
  await expect(page.getByText("请先在「成员」里把接手的人设为管理员")).toBeVisible();
  await expect(page.getByRole("button", { name: "选一位管理员" })).toHaveCount(0);

  view.admins = [
    { id: "M007", name: "Finn" },
    { id: "M009", name: "Gus" },
  ];
  await page.reload();
  await page.getByRole("button", { name: "选一位管理员" }).click();
  await expect(page.getByText("Finn 接受以后才生效，在那之前你可以撤回。")).toBeVisible();
  // Nothing to send until the PIN is typed.
  await expect(page.getByRole("button", { name: "请 Finn 来当群主" })).toBeDisabled();
  await page.getByLabel("交给谁").selectOption("M009");
  await page.getByLabel("交给谁").selectOption("M007");
  await page.getByLabel("安全 PIN", { exact: true }).fill("246810");
  await page.getByRole("button", { name: "请 Finn 来当群主" }).click();
  await expect.poll(() => sent).toEqual({ to: "M007", password: "246810" });
  await expect(page.getByText("已经请 Finn 来当群主，等对方接受。")).toBeVisible();
  // Taken back, it can be offered again.
  await page.getByRole("button", { name: "撤回邀请" }).click();
  await expect(page.getByRole("button", { name: "选一位管理员" })).toBeVisible();

  // Finn, an admin, finds the question at the top of 设置 and says yes: the page starts over as the Owner's.
  await page.unrouteAll();
  await serve(page, true, { role: "admin" });
  await page.route(`**${G}/api/admin/google/members`, (r) =>
    r.fulfill({ json: { ...members, viewer: { id: "M007", role: "admin", caps: ["group"] } } }),
  );
  settings.ownerOffer = { from: "Kevin", until };
  await page.route(`**${G}/api/admin/google/settings`, (r) => r.fulfill({ json: settings }));
  let accepted = 0;
  await page.route(`**${G}/api/admin/google/owner-change/accept`, (r) => {
    accepted++;
    settings.ownerOffer = null;
    return r.fulfill({ json: { ok: true, owner: "Finn" } });
  });
  await page.goto(`${G}/admin/google?tab=settings`);
  await expect(page.getByRole("heading", { name: "Kevin 想请你来当群主" })).toBeVisible();
  await expect(page.getByText("Kevin 会变成管理员，Kevin 负责的活动和收的钱不变。")).toBeVisible();
  await page.getByRole("button", { name: "接受，当群主" }).click();
  expect(await answer(page)).toContain("你就是这个群的群主，Kevin 变成管理员");
  await expect.poll(() => accepted).toBe(1);
  await expect(page.getByRole("heading", { name: "Kevin 想请你来当群主" })).toHaveCount(0);
});

test("a group that moved here goes on with its 群主密码 until its Owner sets a PIN", async ({ page }) => {
  await serve(page, true, { role: "owner" });
  const viewer = { id: "1", role: "owner", caps: ["owner", "group"] };
  const members = { pending: [], active: [], inactive: [], deleted: [], organizers: null, viewer };
  await page.route(`**${G}/api/admin/google/members`, (r) => r.fulfill({ json: members }));
  await sayYes(page);
  await page.goto(`${G}/admin/google?tab=settings&sub=security`);
  await expect(page.getByText("这个群还在用搬来之前的群主密码做确认。")).toBeVisible();
  await expect(page.getByRole("button", { name: "设置 PIN" })).toBeVisible();
  await page.getByRole("button", { name: "清空所有数据" }).click();
  await expect(page.getByLabel("群主密码")).toBeVisible();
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

/**
 * Ke Li 2026-12-24: the group's name at the top left opens a menu to one's other groups and back to
 * Rally's first page, in place of the 我的群 button; the Google picture is gone from the bar.
 */
test("beside the 总入口 a group's pages have Rally's bar, and the group's name leads back to Rally", async ({
  page,
}) => {
  await serve(page, true, { hasMember: true, pending: false, role: "member" });
  await page.route(`**${G}/api/public/site`, (r) =>
    r.fulfill({ json: { title: "Sunnyvale 周末羽毛球", theme: "minimal-forest", rally: true } }),
  );
  await page.route(`**${G}/api/m/session/me`, (r) =>
    r.fulfill({ json: { id: "M007", username: "小明", wechatNickname: "xm", active: true, isOwner: false } }),
  );
  await page.route(`**${G}/api/m/session/events`, (r) =>
    r.fulfill({ json: { events: [], history: [], friendCap: 2 } }),
  );
  // A round button leads back to Rally's page this one is under, and the group's name is
  // the title, as on every page a level down (Ke Li 2026-12-28).
  await page.goto(`${G}/me/profile`);
  const at = (path: string) => new URL(path, page.url()).href;
  const pill = page.locator(".sp-top a.sp-cir");
  await expect(pill).toHaveAccessibleName("返回 我的");
  await expect(page.locator(".sp-top .sp-top-title")).toHaveText("Sunnyvale 周末羽毛球");
  await expect(page.locator(".sp-top .sp-pill.sp-group")).toHaveCount(0);
  await expect(pill).toHaveAttribute("href", at("/groups/me"));
  await expect(page.getByRole("menu")).toHaveCount(0);
  const capsule = page.locator("nav.app-tabs.sp-tabs").getByRole("link");
  // The bar below is Rally's, the same as on its own pages (Ke Li 2026-12-26): no 群组, each tab every group's.
  await expect(capsule).toHaveText(["活动", "排行榜", "我的"]);
  for (const [i, to] of ["events", "boards", "me"].entries())
    await expect(capsule.nth(i)).toHaveAttribute("href", at(`/groups/${to}`));
  await expect(capsule.nth(2)).toHaveAttribute("aria-current", "page");
  // Who runs a group, here or elsewhere as Rally's pages last saw, has 管理 in it too.
  await page.evaluate(() => localStorage.setItem("rally-manages", "1"));
  await page.reload();
  await expect(capsule).toHaveText(["活动", "排行榜", "我的", "管理"]);
  await expect(capsule.nth(3)).toHaveAttribute("href", at("/groups/manage"));
  // With 显示今天 on (Ke Li 2026-12-29) the bar here is Rally's too: 今天 first, 管理 a round button beside it.
  await page.evaluate(() => localStorage.setItem("my-today", "1"));
  await page.reload();
  const four = page.locator("nav.app-tabs.sp-tabs:not(.sp-round) a:visible");
  await expect(four).toHaveText(["近期", "活动", "排行榜", "我的"]);
  await expect(four.nth(0)).toHaveAttribute("href", at("/groups/today"));
  await expect(page.locator("nav.sp-round").getByRole("link", { name: "管理" })).toHaveAttribute(
    "href",
    at("/groups/manage"),
  );
});

/**
 * Ke Li 2026-12-28: the page between Rally's 我的群 and a group's 我的 led here by two of its rows, so it
 * went; a group's 我的 is all of that group for its member: inviting, running it, what is owed, leaving.
 */
test("beside the 总入口 a group's 我的 has the invitation, its 管理, what is owed and the way out", async ({
  page,
}) => {
  const outside = await serve(page, true, { hasMember: true, pending: false, role: "admin", waiting: 2 });
  await page.route(`**${G}/api/public/site`, (r) =>
    r.fulfill({ json: { title: "Sunnyvale 周末羽毛球", theme: "court-blue", rally: true, groups: true } }),
  );
  await page.route(`**${G}/api/m/session/me`, (r) =>
    r.fulfill({ json: { id: "M007", username: "小明", wechatNickname: "xm", active: true, isOwner: false } }),
  );
  const owed = {
    id: 8,
    code: "26-1101",
    date: "2026-11-01",
    startTime: "09:00",
    endTime: "11:00",
    location: "Bay Badminton",
    title: "周六早场",
    status: "finalized",
    payment: { amountCents: 1200, paidCents: 0, refundCents: 0, status: "unpaid", payeeName: "Jay" },
  };
  await page.route(`**${G}/api/m/session/events`, (r) =>
    r.fulfill({ json: { events: [owed], history: [], friendCap: 2 } }),
  );
  await page.route(`**${G}/api/m/session/year*`, (r) =>
    r.fulfill({
      json: {
        year: 2026,
        years: [2026],
        count: 11,
        hours: 58.3,
        kcal: null,
        early: 3,
        friends: 2,
        queue: 1,
        venue: { name: "Bay Badminton", count: 11 },
        buddies: [],
        milestones: [{ key: "attendance", value: 11, tier: 1 }],
      },
    }),
  );
  await page.route("**/api/groups/invite?group=sv-weekend", (r) =>
    r.fulfill({ json: { code: "K7MP4XQ9", endsOn: "2026-12-31", manages: true } }),
  );
  let changed = "";
  await page.route("**/api/groups/invite/*", (r) => {
    changed = new URL(r.request().url()).pathname;
    return r.fulfill({ json: { code: "NEW22222", endsOn: "2026-12-31", manages: true } });
  });
  let left = 0;
  await page.route(`**${G}/api/m/session/leave`, (r) => {
    if (r.request().method() === "POST") left++;
    return r.fulfill({
      json:
        r.request().method() === "POST"
          ? { ok: true, owingCents: 0 }
          : { refused: null, cancels: [], stays: [], owingCents: 0, days: 30, staff: false },
    });
  });
  await page.goto(`${G}/me/profile`);
  const at = (path: string) => new URL(path, page.url()).href;
  // Back is Rally's 我的, by the round button at the top left.
  await expect(page.locator(".sp-top a.sp-cir")).toHaveAttribute("href", at("/groups/me"));
  // Under the card: the invitation for everyone, the group's 管理 for whoever runs it, then what is owed.
  const acts = page.locator(".go-acts .go-act");
  // Two people are waiting to be let in: the tile says so, where it would name the role.
  await expect(acts).toHaveText(["邀请朋友加入", "管理这个群2 人待审核"]);
  await expect(acts.nth(1)).toHaveAttribute("href", `${G}/admin/google`);
  await expect(page.locator(".go-acts + .sp-owing")).toContainText("$12");
  await expect(page.locator(".go-acts + .sp-owing")).toHaveAttribute("href", `${G}/e/26-1101`);
  // The badges follow, as on every 我的.
  await expect(page.locator(".go-acts ~ .sp-titled .card.medals .medal")).toHaveCount(1);
  await acts.nth(0).click();
  const sheet = page.getByRole("dialog", { name: "邀请朋友加入" });
  await expect(sheet.getByText("K7MP-4XQ9")).toBeVisible();
  // Whoever runs the group can have a new code at once: asked of the website, not of the group.
  await sheet.getByRole("button", { name: /现在换一个新码/ }).click();
  await expect(sheet.getByText("NEW2-2222")).toBeVisible();
  expect(changed).toBe("/api/groups/invite/new");
  await expect(sheet.getByRole("button", { name: /让所有旧码立刻失效/ })).toBeVisible();
  await sheet.locator(".panel-back").click();
  // 设置 holds only what is this group's; the app's and the account's rows are on Rally's 我的.
  const main = page.getByRole("main");
  for (const name of ["参加哪些排行榜", "删除我在这个群的资料", "举报不当内容"])
    await expect(main.getByRole("button", { name })).toBeVisible();
  for (const name of ["外观", "语言", "退出登录", "新界面", "隐私", "添加到主屏幕"])
    await expect(main.getByRole("button", { name, exact: true })).toHaveCount(0);
  await expect(main.getByRole("link", { name: "群组" })).toHaveCount(0);
  // No row for 排行榜: it is a tab of the bar.
  await expect(page.getByRole("main").getByRole("link", { name: "排行榜" })).toHaveCount(0);
  // The invitation is the website's to give; everything else was asked of the group.
  expect(outside.filter((p) => !p.startsWith("/api/groups/"))).toEqual([]);
  // 退出这个群 is the last thing of the page; having left, it is Rally's 我的 again.
  await page.getByRole("button", { name: "退出这个群" }).click();
  await page.getByRole("button", { name: "确认退群" }).click();
  await page.getByRole("button", { name: "确定" }).click();
  await expect.poll(() => left).toBe(1);
  await expect(page).toHaveURL(at("/groups/me"));
});

test("in the app a tab on a group's page opens Rally's page through the app's first page", async ({ page }) => {
  await serve(page, true, { hasMember: true, pending: false, role: "member" });
  await page.route(`**${G}/api/public/site`, (r) =>
    r.fulfill({ json: { title: "Sunnyvale 周末羽毛球", theme: "minimal-forest", rally: true } }),
  );
  await page.route(`**${G}/api/m/session/me`, (r) =>
    r.fulfill({ json: { id: "M007", username: "小明", wechatNickname: "xm", active: true, isOwner: false } }),
  );
  await page.route(`**${G}/api/m/session/events`, (r) =>
    r.fulfill({ json: { events: [], history: [], friendCap: 2 } }),
  );
  await page.addInitScript(() => {
    const kept: Record<string, string> = { "app-pass": "p" };
    Object.assign(window, {
      Capacitor: {
        isNativePlatform: () => true,
        getPlatform: () => "android",
        Plugins: {
          Preferences: {
            get: async ({ key }: { key: string }) => ({ value: kept[key] ?? null }),
            set: async ({ key, value }: { key: string; value: string }) => {
              kept[key] = value;
            },
            remove: async ({ key }: { key: string }) => void delete kept[key],
          },
        },
      },
    });
  });
  await page.route("https://localhost/**", (r) =>
    r.fulfill({ contentType: "text/html", body: "the app's first page" }),
  );
  await page.goto(`${G}/me`);
  await page.getByRole("navigation", { name: "主导航" }).getByRole("link", { name: "排行榜" }).click();
  await expect(page).toHaveURL("https://localhost/?groups=1&page=%2Fboards");
  await page.goto(`${G}/me`);
  await page.getByRole("banner").getByRole("link", { name: "返回 活动" }).click();
  await expect(page).toHaveURL("https://localhost/?groups=1&page=%2Fevents");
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

// A stopped group (src/web/pages/Stopped.tsx): every address of it says so and nothing else. The reason
// and the way to take the data along are for its Owner alone.
test("a stopped group shows only that it is stopped; its Owner also sees why and can export", async ({ page }) => {
  await serve(page, true, { role: "owner", stopReason: "长期没有活动" });
  const site = { title: "Sunnyvale 周末羽毛球", theme: "minimal-forest", stopped: true, rally: true };
  await page.route(`**${G}/api/public/site`, (r) =>
    r.fulfill({ json: { ...site, stoppedAt: "2026-12-01T20:00:00Z" } }),
  );
  await page.goto(`${G}/me`);
  const card = page.locator(".card", { hasText: "这个群已经停用" });
  await expect(card).toContainText("网站在 12/1 停用了这个群");
  await expect(card).toContainText("2027年3月1日 之后这个群的资料会被永久删除");
  await expect(card).toContainText("原因：长期没有活动");
  await expect(card.locator(".downloads a").first()).toHaveAttribute("href", `${G}/api/admin/google/export/events.csv`);
  await expect(card.getByRole("link", { name: "回到群组" })).toHaveAttribute("href", "http://localhost:8788/");
  await expect(page.locator(".card")).toHaveCount(1);
});

test("a stopped group tells a member neither the reason nor offers the export", async ({ page }) => {
  await serve(page, true, { role: "member" });
  await page.route(`**${G}/api/public/site`, (r) =>
    r.fulfill({ json: { title: "Sunnyvale 周末羽毛球", theme: "minimal-forest", stopped: true, groups: true } }),
  );
  await page.goto(`${G}/`);
  const card = page.locator(".card", { hasText: "这个群已经停用" });
  await expect(card).toContainText("网站停用了这个群，暂时打不开");
  await expect(card).toContainText("想知道原因，请问群主");
  await expect(card).not.toContainText("原因：");
  await expect(card.locator(".downloads")).toHaveCount(0);
  await expect(card.getByRole("link", { name: "回到群组" })).toHaveAttribute("href", "http://localhost:8788/groups");
});
