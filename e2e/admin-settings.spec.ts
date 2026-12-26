import { expect, test, type Page } from "@playwright/test";
import { BOARD_KEYS } from "../src/shared/types";

/**
 * Pages of the Owner's 设置 that had no browser test of their own: 通知 (Telegram), 导出数据 with Google
 * 表格同步, 群概况, and the switches of 排行榜 (its order is in board-order.spec.ts). The API is answered here.
 */
const A = "**/api/admin/test-token";
const at = (sub: string) => `/admin/test-token?tab=settings&sub=${sub}`;

/** What every page of 设置 asks for; a page throwing while it draws fails the test. */
async function admin(page: Page, telegram: Record<string, unknown> = {}) {
  const thrown: string[] = [];
  page.on("pageerror", (e) => thrown.push(e.message));
  await page.route("**/api/auth/session", (r) => r.fulfill({ json: { signedIn: false } }));
  await page.route(`${A}/members`, (r) =>
    r.fulfill({ json: { pending: [], active: [], inactive: [], deleted: [], viewer: { caps: ["owner"] } } }),
  );
  await page.route(`${A}/settings`, (r) => r.fulfill({ json: {} }));
  await page.route(`${A}/telegram`, (r) => r.fulfill({ json: telegram }));
  return thrown;
}

test("通知: the Owner gives the site its bot, connects their Telegram, tests it and disconnects", async ({ page }) => {
  const status = {
    botReady: false,
    botInSettings: true,
    botUsername: "",
    connected: false,
    chatName: "",
    organizers: false,
  };
  const thrown = await admin(page);
  await page.unroute(`${A}/telegram`);
  await page.route(`${A}/telegram`, (r) => r.fulfill({ json: status }));
  const sent: Record<string, unknown>[] = [];
  await page.route(`${A}/settings/telegram-bot`, (r) => {
    const token = r.request().postDataJSON().token as string;
    sent.push({ token });
    if (token === "wrong")
      return r.fulfill({ status: 400, json: { error: { code: "bad", message: "token 格式不对" } } });
    Object.assign(status, { botReady: true, botUsername: "sv_bot" });
    return r.fulfill({ json: { ok: true, botUsername: "sv_bot" } });
  });
  await page.route(`${A}/telegram/connect`, (r) => {
    // As if Start were tapped in Telegram the moment the link opened.
    Object.assign(status, { connected: true, chatName: "Ke" });
    return r.fulfill({ json: { link: "http://localhost:8788/favicon.svg" } });
  });
  await page.route(`${A}/telegram/test`, (r) => r.fulfill({ json: { ok: true } }));
  await page.route(`${A}/telegram/disconnect`, (r) => {
    Object.assign(status, { connected: false, chatName: "" });
    return r.fulfill({ json: { ok: true } });
  });

  await page.goto(at("notify"));
  const card = page.locator(".card", { hasText: "Telegram 通知" });
  // No bot yet: the token form, which says what the server made of a wrong one.
  const save = card.getByRole("button", { name: "保存机器人" });
  await expect(save).toBeDisabled();
  await card.getByLabel("机器人 token").fill("wrong");
  await save.click();
  await expect(card.locator(".error")).toHaveText("token 格式不对");
  await card.getByLabel("机器人 token").fill("123:abc");
  await save.click();
  await expect(card).toContainText("还没有连接");
  expect(sent).toEqual([{ token: "wrong" }, { token: "123:abc" }]);

  // 连接 opens Telegram and waits; the page asks every 3 seconds until it is connected.
  await page.clock.install();
  const popup = page.waitForEvent("popup");
  await card.getByRole("button", { name: "连接 Telegram" }).click();
  await (await popup).close();
  await expect(card).toContainText("等待你在 Telegram 里点 Start");
  await page.clock.runFor(3100);
  await expect(card).toContainText("✓ 已连接：Ke（机器人 @sv_bot）");
  await expect(card).not.toContainText("等待你在 Telegram 里点 Start");

  await card.getByRole("button", { name: "发送测试消息" }).click();
  await expect(card).toContainText("已发送，请在 Telegram 里查看。");

  // 断开连接 asks first; a no leaves it connected.
  page.once("dialog", (d) => d.dismiss());
  await card.getByRole("button", { name: "断开连接" }).click();
  await expect(card).toContainText("✓ 已连接");
  page.once("dialog", (d) => {
    expect(d.message()).toBe("断开后不再收到任何通知。继续吗？");
    return d.accept();
  });
  await card.getByRole("button", { name: "断开连接" }).click();
  await expect(card).toContainText("还没有连接");
  await expect(card.getByRole("button", { name: "发送测试消息" })).toHaveCount(0);
  expect(thrown).toEqual([]);
});

test("通知: with the bot set by the website, there is no token to enter or change", async ({ page }) => {
  const thrown = await admin(page, {
    botReady: false,
    botInSettings: false,
    botUsername: "",
    connected: false,
    chatName: "",
    organizers: false,
  });
  await page.goto(at("notify"));
  const card = page.locator(".card", { hasText: "Telegram 通知" });
  await expect(card).toContainText("还没有配置机器人。请网站维护者");
  await expect(card.getByRole("button")).toHaveCount(0);
  expect(thrown).toEqual([]);
});

test("导出数据: every file is a download from the group's own address; Google 表格同步 is switched on, renewed and off", async ({
  page,
}) => {
  const thrown = await admin(page);
  const sheets = { enabled: false, lastSyncAt: null as string | null, script: null as string | null, keyLost: false };
  let keys = 0;
  await page.route(`${A}/sheets`, (r) => r.fulfill({ json: sheets }));
  await page.route(`${A}/sheets/enable`, (r) => {
    keys++;
    Object.assign(sheets, { enabled: true, script: `function install() { /* key-${keys} */ }` });
    return r.fulfill({ json: { script: sheets.script } });
  });
  await page.route(`${A}/sheets/disable`, (r) => {
    Object.assign(sheets, { enabled: false, script: null });
    return r.fulfill({ json: { ok: true } });
  });

  await page.goto(at("export"));
  const links = page.locator(".card", { hasText: "导出数据" }).locator(".downloads a");
  await expect(links).toHaveCount(8);
  expect(
    await links.evaluateAll((all) =>
      all.map((a) => [a.textContent, a.getAttribute("href"), a.hasAttribute("download")]),
    ),
  ).toEqual(
    [
      ["活动", "events"],
      ["报名", "registrations"],
      ["结算", "settlements"],
      ["应付款", "payments"],
      ["付款明细", "receipts"],
      ["成员", "members"],
      ["待确认收款", "inbound"],
      ["场馆", "locations"],
    ].map(([label, name]) => [label, `/api/admin/test-token/export/${name}.csv`, true]),
  );

  await page.getByRole("button", { name: /Google 表格同步/ }).click();
  await expect(page).toHaveURL(/sub=sheets$/);
  const card = page.locator(".card", { hasText: "Google 表格同步" });
  await card.getByRole("button", { name: "开启同步" }).click();
  await expect(card.locator("pre.script")).toHaveText("function install() { /* key-1 */ }");
  await expect(card).toContainText("还没有同步过。按下面的步骤设置好后会自动同步。");
  await expect(card.locator("ol.steps li")).toHaveCount(5);

  // 重新生成密钥 and 关闭同步 both ask first.
  page.once("dialog", (d) => d.dismiss());
  await card.getByRole("button", { name: "重新生成密钥" }).click();
  await expect(card.locator("pre.script")).toHaveText("function install() { /* key-1 */ }");
  page.once("dialog", (d) => d.accept());
  await card.getByRole("button", { name: "重新生成密钥" }).click();
  await expect(card.locator("pre.script")).toHaveText("function install() { /* key-2 */ }");
  page.once("dialog", (d) => d.accept());
  await card.getByRole("button", { name: "关闭同步" }).click();
  await expect(card.getByRole("button", { name: "开启同步" })).toBeVisible();
  await expect(card.locator("pre.script")).toHaveCount(0);
  expect(keys).toBe(2);

  // Back goes up to 导出数据, not out of 设置.
  await page.goBack();
  await expect(page).toHaveURL(/sub=export$/);
  await expect(links).toHaveCount(8);
  expect(thrown).toEqual([]);
});

test("Google 表格同步 that lost its key says so, and the script is not shown until a new one is made", async ({
  page,
}) => {
  const thrown = await admin(page);
  await page.route(`${A}/sheets`, (r) =>
    r.fulfill({ json: { enabled: true, lastSyncAt: "2026-12-20T11:00:00Z", script: null, keyLost: true } }),
  );
  await page.goto(at("sheets"));
  const card = page.locator(".card", { hasText: "Google 表格同步" });
  await expect(card.locator(".error")).toContainText("网站密钥换过，同步脚本已无法显示");
  await expect(card).toContainText("✓ 上次同步：");
  await expect(card.locator("pre.script")).toHaveCount(0);
  await expect(card.getByRole("button", { name: "重新生成密钥" })).toBeVisible();
  expect(thrown).toEqual([]);
});

test("群概况: the group's figures, with AI spend at list prices; a new group shows what there is", async ({ page }) => {
  const thrown = await admin(page);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date());
  const month = today.slice(0, 7);
  let figures: Record<string, unknown> = {
    members: 1234,
    came: 57,
    events: 9,
    average: 16,
    weeks: [0, 1, 2, 2, 1, 0, 3, 2, 2, 1, 2, 4],
    last: null,
    next: today,
    venues: [
      { name: "Bintang", city: "Fremont", n: 15 },
      { name: "Bay Badminton", city: "", n: 5 },
    ],
    going: 2,
    ai: [{ month, photos: 1200, used: [{ use: "photo", model: "m", input: 2_000_000, output: 100_000 }] }],
    cap: 30,
    prices: { m: { input: 3, output: 15 } },
  };
  await page.route(`${A}/figures`, (r) => r.fulfill({ json: { figures, since: "2026-01-01" } }));
  await page.goto(at("figures"));
  await expect(page.locator(".fg-hero b")).toHaveText("活跃");
  await expect(page.locator(".fg-hero small")).toContainText("下次活动");
  await expect(page.locator(".fg-nums b")).toHaveText(["1,234", "57", "9", "16"]);
  // Twelve weeks, a column each; a week with no event has no number over it.
  const bars = page.locator(".fg-card", { hasText: "每周几场活动" }).locator(".fg-bars > div");
  await expect(bars).toHaveCount(12);
  await expect(bars.first().locator("span")).toHaveText("");
  await expect(bars.last().locator("span")).toHaveText("4");
  const venues = page.locator(".fg-share");
  await expect(venues).toHaveCount(2);
  await expect(venues.first()).toContainText("Bintang · Fremont");
  await expect(venues.first()).toContainText("15 场");
  await expect(venues.first().locator("u")).toHaveAttribute("style", /width:\s*75%/);
  await expect(venues.nth(1).locator("span")).toHaveText("Bay Badminton");
  const ai = page.locator(".fg-card", { hasText: "本月" });
  await expect(ai).toContainText("识别了 1,200 张照片");
  await expect(ai).toContainText("每天上限 30 张");
  await expect(ai).toContainText("按模型公开价格估算，不是账单。");
  // One month of use is drawn with the two before it, empty.
  await expect(ai.locator(".fg-bars > div")).toHaveCount(3);

  // A group that has done nothing yet, with AI switched off.
  figures = {
    members: 1,
    came: 0,
    events: 0,
    average: 0,
    weeks: Array(12).fill(0),
    last: null,
    next: null,
    venues: [],
    going: 0,
    ai: [],
    cap: 0,
  };
  await page.reload();
  await expect(page.locator(".fg-hero small")).toHaveText("还没办过活动");
  await expect(page.locator(".fg-nums b")).toHaveText(["1", "0", "0", "0"]);
  await expect(page.getByText("每周几场活动")).toHaveCount(0);
  await expect(page.getByText("常去的球馆")).toHaveCount(0);
  await expect(page.locator(".fg-card", { hasText: "本月" })).toContainText("识别了 0 张照片 · AI 已关闭");
  await expect(page.locator(".fg-bars")).toHaveCount(0);
  expect(thrown).toEqual([]);
});

test("排行榜: 首页公开 for each board and 没登录也能看 are saved, and put back when saving fails", async ({ page }) => {
  const thrown = await admin(page);
  const saved: Record<string, unknown>[] = [];
  let fail = false;
  await page.unroute(`${A}/settings`);
  await page.route(`${A}/settings`, (r) => {
    if (r.request().method() !== "POST") return r.fulfill({ json: {} });
    if (fail) return r.fulfill({ status: 503, json: { error: { code: "x", message: "保存失败" } } });
    saved.push(r.request().postDataJSON());
    return r.fulfill({ json: {} });
  });
  const empty = Object.fromEntries(BOARD_KEYS.map((k) => [k, []]));
  await page.route(`${A}/leaderboard`, (r) =>
    r.fulfill({
      json: {
        board: { ...empty, year: 2026, month: 12, monthly: empty, boards: [...BOARD_KEYS] },
        public: [...BOARD_KEYS],
        anon: false,
      },
    }),
  );
  await page.goto(at("boards"));
  const note = page.locator("p.muted.small").last();
  await expect(note).toHaveText("只有登录的成员能在首页看到公开的排行榜。");
  const anon = page.getByRole("switch", { name: "没登录也能看" });
  await anon.check();
  await expect(note).toHaveText("所有人打开首页都能看到公开的排行榜，包括没登录的访客。");
  expect(saved).toEqual([{ leaderboardAnon: true }]);

  // One board off: the others stay, in their order.
  const first = page.locator(".board-item").first().getByRole("switch");
  await first.uncheck();
  await expect(first).toBeEnabled();
  expect(saved[1]).toEqual({ leaderboardBoards: BOARD_KEYS.slice(1) });

  // A save that fails puts the switch back and says so.
  fail = true;
  const second = page.locator(".board-item").nth(1).getByRole("switch");
  await second.click(); // not uncheck(): it is back on before that could see it off
  await expect(page.getByRole("alert")).toHaveText("保存失败");
  await expect(second).toBeChecked();
  await expect(first).not.toBeChecked();
  expect(saved).toHaveLength(2);
  expect(thrown).toEqual([]);
});
