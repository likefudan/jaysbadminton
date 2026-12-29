import { execSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";

/**
 * The main path through the site in a phone-sized browser, one step per test and in order:
 * setup → join → approve → create → sign up → 个人信息 → public pages → Google sign-in → close & settle → pay → appearance.
 * Each run starts from an empty database (scripts/e2e-server.sh).
 */
test.describe.configure({ mode: "serial" });
// Pages as visitors get them, with who is signed in written into the page (playwright.config.ts).
test.use({ extraHTTPHeaders: {} });

const PASSWORD = "local-password";
const VENUE = "Test Gym";
let adminPath = "";
let memberPath = "";
let eventCode = "";

const pathOf = (link: string) => new URL(link).pathname;
const field = (page: Page, label: string) =>
  page.locator("label.field", { has: page.getByText(label, { exact: true }) }).locator("input, select");
const acceptDialogs = (page: Page) => page.on("dialog", (d) => d.accept());

/** Opens the admin page, logging in with the password when this browser has no session yet. */
async function openAdmin(page: Page) {
  await page.goto(adminPath);
  await page.locator('.tabs, input[type="password"]').first().waitFor();
  if (await page.locator('input[type="password"]').count()) {
    await field(page, "群主密码").fill(PASSWORD);
    await page.getByRole("button", { name: "登录" }).click();
  }
  await expect(page.locator(".tabs")).toBeVisible();
}

/**
 * A signed-in Google session for `sub`, written straight into the test server's database (the
 * local server has no Google client; the OAuth exchange itself is covered by the unit tests).
 */
function googleSession(sub: string, email: string, extraSql = ""): string {
  const token = randomUUID();
  const hash = createHash("sha256").update(token).digest("hex");
  const expires = new Date(Date.now() + 86400e3).toISOString();
  const sql = `${extraSql}INSERT INTO member_sessions (id_hash, google_sub, email, expires_at) VALUES ('${hash}', '${sub}', '${email}', '${expires}')`;
  execSync(`npx wrangler d1 execute DB --local --persist-to .wrangler/e2e --command "${sql}"`, { stdio: "ignore" });
  return token;
}

/** Seven days from today in Pacific time, as the date input wants it. */
function inAWeek(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(
    new Date(Date.now() + 7 * 86400e3),
  );
}

test("the Owner sets up the site and the payment details", async ({ page }) => {
  await page.goto("/admin");
  await field(page, "群主密码").fill(PASSWORD);
  await field(page, "你的用户名").fill("Jay");
  await field(page, "你的微信昵称").fill("Jay");
  await page.getByRole("button", { name: "生成管理链接" }).click();
  await expect(page.getByText("你的管理链接")).toBeVisible();
  await expect(page.getByText("你自己的成员链接")).toHaveCount(0); // the Owner signs up from the admin page
  adminPath = pathOf(await page.locator("code.link").first().innerText());
  expect(adminPath).toMatch(/^\/admin\/[\w-]{20,}$/);

  // Same browser, so the admin session from setup applies.
  const token = adminPath.split("/").pop();
  const res = await page.request.post(`/api/admin/${token}/settings/payment`, {
    data: { password: PASSWORD, venmoUsername: "Jays-Badminton", venmoEmail: "owner@example.com" },
  });
  expect(res.ok()).toBe(true);

  // 设置 is a menu; 账号与安全 offers binding a Google account for the admin page; nothing is bound yet.
  await page.goto(`${adminPath}?tab=settings`);
  await page.getByRole("button", { name: /^账号与安全/ }).click();
  await expect(page.getByRole("heading", { name: "账号与安全" })).toBeVisible();
  const google = page.locator(".card", { has: page.getByText("用 Google 登录管理页") });
  await expect(google).toContainText("绑定一个 Google 账号（只能一个）");
  await expect(google.getByRole("button", { name: "先登录 Google" })).toBeVisible();

  // 卡路里快捷指令 (in 高级设置): the link and version members install, set here instead of in a deploy.
  await page.locator(".sub-bar").getByRole("button", { name: "设置" }).click();
  await expect(page.getByRole("button", { name: /^收款设置/ })).toContainText("@Jays-Badminton");
  await page.getByRole("button", { name: /^高级设置/ }).click();
  await page.getByRole("button", { name: /^AI 和快捷指令/ }).click();
  const shortcut = page.locator(".card", { has: page.getByRole("heading", { name: "卡路里快捷指令" }) });
  const link = shortcut.getByLabel("iCloud 链接");
  await expect(link).toHaveValue(/^https:\/\/www\.icloud\.com\/shortcuts\/[0-9a-f]{32}$/);
  const installed = await link.inputValue();
  await link.fill("https://example.com/x");
  await expect(shortcut.getByRole("button", { name: "保存" })).toBeDisabled();
  await link.fill(installed);
  await shortcut.getByRole("button", { name: "保存" }).click();
  await expect(shortcut.getByRole("button", { name: "已保存" })).toBeVisible();
});

test("a newcomer finds Google only; an old email applicant still gets their link", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "登录 / 注册" }).click();
  await expect(page.getByRole("heading", { name: "登录 / 注册", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "用邮箱注册" })).toHaveCount(0);
  await expect(page.locator("main")).not.toContainText("第一次用 Google 登录时填写申请");
  // The old /join page now lands on 登录 / 注册 too.
  await page.goto("/join");
  await expect(page.getByRole("heading", { name: "登录 / 注册", exact: true })).toBeVisible();

  // 用邮箱注册 is gone for newcomers (Ke Li 2026-11-04), but applications sent by email before then
  // still wait in 待审核, and approving one still makes them a /m/ link.
  const seq = "(SELECT value FROM settings WHERE key = 'next_member_seq')";
  const sql =
    "UPDATE settings SET value = CAST(value AS INTEGER) + 1 WHERE key = 'next_member_seq'; " +
    "INSERT INTO members (id, username, wechat_nickname, status, requested_at, application_message, email) " +
    `VALUES ('M' || printf('%03d', ${seq}), '小明', 'xiaoming', 'pending', '${new Date().toISOString()}', '小王介绍的', 'ming.reg@example.com')`;
  execSync(`npx wrangler d1 execute DB --local --persist-to .wrangler/e2e --command "${sql}"`, { stdio: "ignore" });

  await openAdmin(page);
  // 待审核 sits at the top of 成员 (Ke Li 2026-11-18); the tab shows how many wait.
  await expect(page.locator(".tabs").getByRole("button", { name: "成员" })).toHaveText("成员1");
  await page.locator(".tabs").getByRole("button", { name: "成员" }).click();
  await expect(page.locator(".row", { hasText: "小明" })).toContainText("留言：小王介绍的");
  await expect(page.locator(".row", { hasText: "小明" })).toContainText("邮箱：ming.reg@example.com");
  await page.getByRole("button", { name: "通过" }).click();
  await expect(page.getByText("小明 的专属链接")).toBeVisible();
  await expect(page.getByText("已自动发到 ming.reg@example.com")).toBeVisible();
  await expect(page.getByText(/邮件服务尚未配置/)).toBeVisible(); // the test server has no Resend key
  memberPath = pathOf(await page.locator("code.link").first().innerText());
  expect(memberPath).toMatch(/^\/m\/[\w-]{20,}$/);

  // 成员: the Owner sees who still has no Google account bound (the Owner is left out).
  await page.locator(".tabs").getByRole("button", { name: "成员" }).click();
  const google = page.locator(".card", { has: page.getByRole("heading", { name: "还没用 Google 登录（1）" }) });
  await expect(google.locator(".google-missing")).toBeHidden(); // one line until opened
  await google.locator("summary").click();
  await expect(google.locator(".google-missing")).toHaveText("小明");
  await expect(google).toContainText("现在还有 1 个专属链接有效。");
});

test("the Owner creates an event and is signed up for it", async ({ page }) => {
  await openAdmin(page);
  await page.getByRole("button", { name: "＋ 新建活动" }).click();
  await expect(page.getByRole("switch", { name: /我自己也报名/ })).toBeChecked();
  await page.getByLabel("日期", { exact: true }).fill(inAWeek());
  // One screen: a new venue, and the title and notes, are each on a panel a tap away.
  await page.route("**/places?*", (r) =>
    r.fulfill({
      json: {
        suggestions: [
          { id: null, place: "Bay Badminton Center", label: "1404 San Mateo Ave, South San Francisco, CA" },
          { id: null, place: "", label: "1404 San Mateo Ave, San Bruno, CA" },
        ],
      },
    }),
  );
  await page.getByRole("button", { name: /^场馆/ }).click();
  // The venue's name suggests places like the address does: one tap fills the name and the address.
  await field(page, "场馆").pressSequentially("Bay Bad");
  await expect(page.locator(".suggestions li")).toHaveCount(1); // only places that have a name
  await page.locator(".suggestions button").click();
  await expect(field(page, "场馆")).toHaveValue("Bay Badminton Center");
  await expect(field(page, "地址")).toHaveValue("1404 San Mateo Ave, South San Francisco, CA");
  // A wrong name or address is emptied with the ✕ at the end of its box.
  await page.getByRole("button", { name: "清空地址" }).click();
  await expect(field(page, "地址")).toHaveValue("");
  await expect(page.getByRole("button", { name: "清空地址" })).toHaveCount(0);
  await page.getByRole("button", { name: "清空场馆" }).click();
  await expect(field(page, "场馆")).toHaveValue("");
  await page.screenshot({ path: test.info().outputPath("venue-empty.png") });
  await field(page, "场馆").fill(VENUE);
  await page.screenshot({ path: test.info().outputPath("venue-filled.png") });
  await page.getByRole("button", { name: "完成" }).click();
  await expect(page.getByRole("button", { name: /^场馆/ })).toContainText(VENUE);
  await page.getByRole("button", { name: /^标题和备注/ }).click();
  await page.getByLabel("备注（选填）").fill("请自带球拍\n提前十分钟到场");
  await page.getByRole("button", { name: "完成" }).click();
  await expect(page.locator("form").getByRole("button", { name: "取消" })).toHaveCount(0); // 返回 is in the bar
  expect(await page.evaluate(() => document.querySelector("form")!.getBoundingClientRect().bottom)).toBeLessThan(844);
  await page.getByRole("button", { name: "创建活动" }).click();
  // It opens the new event: open for sign-up, with the Owner on the roster.
  const info = page.locator(".card", { hasText: VENUE }).first();
  await expect(info).toContainText("1 人已报名");
  await expect(info).toContainText("报名中");
  await expect(info.locator(".event-notes")).toHaveText("请自带球拍\n提前十分钟到场");
  await expect(page.getByRole("heading", { name: "名单（1）" })).toBeVisible();

  // 我的报名 is one row saying where they stand; the Owner manages their own sign-up on its panel.
  const myRow = page.getByRole("button", { name: /^我的报名/ });
  await expect(myRow).toContainText("✓ 已报名");
  await expect(page.getByRole("button", { name: /^预定场地/ })).toContainText("还没填");
  await myRow.click();
  const mySignup = page.locator(".panel .card");
  await expect(mySignup).toContainText("✓ 你已报名");
  await mySignup.getByRole("button", { name: "修改" }).click();
  await mySignup.locator(".stepper button").last().click();
  await mySignup.getByRole("button", { name: "保存修改" }).click();
  await expect(mySignup).toContainText("✓ 你已报名，带 1 个朋友（Jay的朋友1）");
  await expect(page.getByRole("heading", { name: "名单（2）" })).toBeVisible();
  page.once("dialog", (d) => d.accept());
  await mySignup.getByRole("button", { name: "取消报名" }).click();
  await expect(mySignup).toContainText("你还没有报名");
  await mySignup.getByRole("button", { name: "报名" }).click();
  await mySignup.getByRole("button", { name: "确认报名" }).click();
  await expect(mySignup).toContainText("✓ 你已报名");
  await page.locator(".panel").getByRole("button", { name: "返回" }).click();
  await expect(myRow).toContainText("✓ 已报名");
  await expect(page.getByRole("heading", { name: "名单（1）" })).toBeVisible();
});

test("运动风: the Owner's event page shows the event as a coloured block with the everyday jobs under it", async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem("ui-sport", "1"));
  await openAdmin(page);
  // The list is the member list's rows: date tile, name, one line, status tag.
  const first = page.locator("button.sp-row").first();
  await expect(first.locator(".sp-tag")).toHaveText("报名中");
  await first.click();
  const hero = page.locator(".sp-adm-hero");
  await expect(hero).toContainText(VENUE);
  await expect(hero).toContainText("报名中");
  await expect(hero.locator(".event-notes")).toHaveText("请自带球拍\n提前十分钟到场");
  await expect(hero.getByRole("button", { name: "修改" })).toBeVisible();
  const acts = page.locator(".sp-adm-acts");
  await expect(acts.getByRole("button")).toHaveText(["添加人员", "预定场地", "复制链接", "截止报名"]);
  await expect(page.locator(".sp-rface").first()).toBeVisible();
  // 添加人员 and 预定场地 open the same panels as before.
  await acts.getByRole("button", { name: "预定场地" }).click();
  await expect(page.locator(".panel")).toBeVisible();
  // 成员: each row begins with a face.
  await openAdmin(page);
  await page.locator(".tabs.admin-tabs").getByRole("button", { name: "成员" }).click();
  await expect(page.locator(".member-row > .sp-rface").first()).toHaveText("J");
});

test("the Owner forgets a venue from 最近的场馆 with its ✕", async ({ page }) => {
  await openAdmin(page);
  await page.getByRole("button", { name: "＋ 新建活动" }).click();
  await expect(page.getByRole("button", { name: VENUE, exact: true })).toBeVisible();
  // The last venue is offered, not filled in: a new venue needs nothing cleared first.
  await expect(page.getByRole("button", { name: /^场馆/ })).toContainText("填写");
  // 排队系统 goes with the venue: picking it sets the switch the way its last event had it (off).
  const queue = page.getByRole("switch", { name: "排队系统" });
  await expect(queue).not.toBeChecked();
  await queue.check();
  await expect(page.getByLabel("每轮多少分钟")).toHaveValue("45");
  // 需要收款 + 自动对账 is on unless the venue's last event collected nothing.
  await expect(page.getByRole("switch", { name: "需要收款 + 自动对账" })).toBeChecked();
  await page.screenshot({ path: test.info().outputPath("create-queue.png"), fullPage: true });
  // The recent venues are on the form itself: one tap switches venue, address and its settings.
  await page.locator("form").getByRole("button", { name: VENUE, exact: true }).click();
  await expect(queue).not.toBeChecked();
  // A second tap on the chosen venue takes it off again.
  await expect(page.getByRole("button", { name: /^场馆/ })).toContainText(VENUE);
  await page.locator("form").getByRole("button", { name: VENUE, exact: true }).click();
  await expect(page.getByRole("button", { name: /^场馆/ })).toContainText("填写");
  await page.locator("form").getByRole("button", { name: VENUE, exact: true }).click();
  await expect(page.locator("form .chip-remove")).toHaveCount(0); // forgetting one is on the 场馆 panel
  await page.getByRole("button", { name: /^场馆/ }).click();
  await page.getByRole("button", { name: `从最近的场馆中删除「${VENUE}」` }).click(); // no confirmation dialog
  await expect(page.getByText("最近的场馆")).toHaveCount(0);
  await page.getByRole("button", { name: "完成" }).click();
  await expect(page.locator("form .chip")).toHaveCount(0);
  await page.reload();
  await openAdmin(page);
  await page.getByRole("button", { name: "＋ 新建活动" }).click();
  await expect(page.getByLabel("日期", { exact: true })).toBeVisible();
  await expect(page.locator("form .chip")).toHaveCount(0);
});

test("新建活动 in English: every switch stays whole inside its box", async ({ page }) => {
  await openAdmin(page);
  await page.evaluate(() => {
    localStorage.setItem("lang", "en");
    localStorage.setItem("ui-sport", "1");
  });
  await page.reload();
  await page.getByRole("button", { name: "＋ New event" }).click();
  const toggle = page.getByRole("switch", { name: "Collect fees" });
  await expect(toggle).toBeVisible();
  const box = await page.locator(".opt-group", { has: toggle }).boundingBox();
  const at = await toggle.boundingBox();
  expect(at?.width).toBe(51);
  expect((at?.x ?? 0) + (at?.width ?? 0)).toBeLessThanOrEqual((box?.x ?? 0) + (box?.width ?? 0) - 10);
  await page.screenshot({ path: test.info().outputPath("create-en.png"), fullPage: true });
});

test("the member signs up with a friend and can add it to a calendar", async ({ page }) => {
  await page.goto(memberPath);
  await expect(page.getByRole("heading", { name: "你好，小明" })).toBeVisible();
  const card = page.locator(".card", { hasText: VENUE });
  await expect(card.locator(".event-notes")).toHaveText("请自带球拍\n提前十分钟到场");
  expect(await card.locator(".event-notes").evaluate((el) => getComputedStyle(el).whiteSpace)).toBe("pre-wrap");
  await expect(card.locator(".hero-top")).toContainText("截止");
  await card.getByRole("button", { name: "报名" }).click();
  await expect(card.locator(".friends-row")).toContainText(/带朋友最多 \d+ 个朋友/);
  await card.locator(".stepper button").last().click();
  await field(page, "朋友 1").fill("阿强");
  await card.getByRole("button", { name: "确认报名" }).click();
  // Signed up: the corner reads 已报名 with a tick, and there's no 已报名 line underneath.
  await expect(card.locator(".hero-top .status-mine")).toHaveText("已报名");
  await expect(card.locator(".ok")).toHaveCount(0);

  // Signed up, so they see who else is coming, friends included.
  const names = card.locator(".roster-fold");
  await expect(names.locator("summary")).toHaveText("名单（3 人）");
  await expect(names.locator(".names li")).toHaveText(["Jay", "小明（我）", "阿强（小明带）"]);
  // Folded by default; opening it is remembered on this device for this event alone, so a refresh
  // keeps it open while other events' lists stay folded.
  await expect(names).not.toHaveAttribute("open");
  await names.locator("summary").click();
  await expect(names).toHaveAttribute("open");
  // The toggle event fires after the attribute changes, so wait for it to be saved.
  await expect
    .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("roster-open-events") ?? "[]")))
    .toHaveLength(1);
  await page.reload();
  await expect(card.locator(".roster-fold")).toHaveAttribute("open");
  await card.locator(".roster-fold summary").click();
  await expect
    .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("roster-open-events") ?? "[]")))
    .toHaveLength(0);
  await page.reload();
  await expect(card.locator(".roster-fold")).not.toHaveAttribute("open");

  // 加入日历 is a calendar icon in the card's top right corner, next to 分享名片's share icon;
  // it opens a short menu of Apple 日历 / Outlook (the .ics) and Google 日历.
  await expect(card.locator(".ev-head .hero-top .share-icon")).toHaveCount(2);
  // 分享 the whole group sits at the bottom of 我的活动, not under the boards (Ke Li 2026-11-19).
  await expect(page.locator(".page-body > .share-site")).toHaveCount(1);
  await expect(page.locator(".board-block .share-site")).toHaveCount(0);
  await expect(card.locator(".calendar")).toHaveCount(0);
  await card.getByRole("button", { name: "加入日历" }).click();
  await expect(card.getByRole("menuitem")).toHaveText(["Apple 日历 / Outlook", "Google 日历"]);
  const google = new URL((await card.getByRole("menuitem", { name: "Google 日历" }).getAttribute("href"))!);
  expect(google.searchParams.get("dates")).toMatch(/^\d{8}T\d{6}Z\/\d{8}T\d{6}Z$/);
  // Tapping it must reach the server's .ics, not the app's own router (which showed 页面不存在).
  const download = page.waitForEvent("download");
  await card.getByRole("menuitem", { name: "Apple 日历 / Outlook" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^badminton-\d{4}-\d{2}-\d{2}\.ics$/);
  const ics = await (await import("node:fs/promises")).readFile((await file.path())!, "utf8");
  expect(ics).toContain("BEGIN:VCALENDAR");
  expect(ics).toContain(`LOCATION:${VENUE}`);
  await expect(page.getByRole("heading", { name: "你好，小明" })).toBeVisible(); // still on the member page
  await expect(card.getByRole("menu")).toHaveCount(0); // the menu closes once a calendar is picked
  await expect(card.locator(".ev-head .hero-top .share-icon").last()).toHaveAccessibleName("分享");
  // The same 活动名片 as on the public page, from inside their own event card.
  await card.getByRole("button", { name: "分享", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "分享" }).locator("img.sharecard")).toHaveAttribute(
    "src",
    /^data:image\/png;base64,/,
  );
  await page.getByRole("button", { name: "返回" }).click();
});

test("the member sees their 个人信息 and the Owner adds a 备注名", async ({ page }) => {
  await page.goto(memberPath);
  const nav = page.getByRole("navigation", { name: "我的页面" });
  await expect(nav.getByRole("link", { name: "我的活动" })).toHaveAttribute("aria-current", "page");
  await expect(page.locator("main")).not.toContainText(/M\d{3}/); // members never see their ID
  await nav.getByRole("link", { name: "个人信息" }).click(); // same tab row on both pages
  await expect(page.getByRole("heading", { name: "个人信息", level: 1 })).toBeVisible();
  await expect(nav.getByRole("link", { name: "个人信息" })).toHaveAttribute("aria-current", "page");
  await expect(page.locator("main")).not.toContainText(/M\d{3}/);
  await expect(page.getByRole("button", { name: /退出/ })).toHaveCount(0);
  const hero = page.locator(".me-card");
  // 昵称, 入群时间 and 入群编号 aren't on the top card: 账户信息 at the bottom (Ke Li 2026-11-17, 2026-11-22).
  await expect(hero).not.toContainText("xiaoming");
  await expect(hero).not.toContainText("入群");
  await expect(hero.getByRole("button", { name: "设置" })).toHaveCount(0); // no gear: 账户信息 holds it all
  await expect(page.getByRole("button", { name: /我的资料/ })).toHaveCount(0);
  const settings = page.locator("section.set-list", { hasText: "入群编号" });
  await expect(settings).toContainText(/入群时间\s*\d{4}年\d{1,2}月\d{1,2}日/);
  await expect(settings).toContainText(/入群编号\s*第 \d+ 号/);
  await expect(page.locator("main")).not.toContainText(/M\d{3}/);
  // 我的数据 → 活动记录: the map, on a page of its own.
  await page.getByRole("button", { name: /活动记录/ }).click();
  await page.locator(".heatmap-grid .upcoming").click();
  await expect(page.locator(".heatmap-detail")).toContainText(VENUE);
  await page.getByRole("button", { name: "返回" }).click();

  // 账户信息: each row opens underneath to change it.
  await expect(settings.getByRole("button", { name: /名字/ })).toBeVisible();
  const email = settings.getByRole("button", { name: /邮箱/ });
  await expect(email).toContainText("ming.reg@example.com");
  await email.click();
  await field(page, "邮箱").fill("xm@example.com");
  await settings.getByRole("button", { name: "保存" }).click();
  await expect(email).toContainText("xm@example.com");
  // 昵称 is theirs to change too (Ke Li 2026-11-19), emoji allowed.
  const wechat = settings.getByRole("button", { name: /昵称/ });
  await expect(wechat).toContainText("xiaoming");
  await wechat.click();
  await field(page, "昵称").fill("小明🏸");
  await settings.getByRole("button", { name: "保存" }).click();
  await expect(wechat).toContainText("小明🏸");

  // 隐私 › 举报不当内容: said in a few words. This test website sends no email, and the form says so
  // rather than look sent.
  await page.getByRole("button", { name: "隐私" }).click();
  const privacy = page.getByRole("dialog", { name: "隐私" });
  await privacy.getByRole("button", { name: "举报不当内容" }).click();
  await expect(privacy.getByRole("button", { name: "发送" })).toBeDisabled();
  await privacy.getByLabel("举报的是").selectOption({ label: "这个群或群主" });
  await privacy.getByLabel("哪里不合适").fill("测试举报");
  await privacy.getByRole("button", { name: "发送" }).click();
  await expect(privacy).toContainText("举报没有发出去，请直接写邮件给网站维护者");
  await privacy.getByRole("button", { name: "返回" }).click();

  await openAdmin(page);
  await page.locator(".tabs").getByRole("button", { name: "成员" }).click();
  await page.locator(".member-row", { hasText: "小明" }).click();
  const detail = page.locator(".card.profile");
  await expect(detail.locator(".profile-info")).toContainText("xm@example.com");
  await expect(detail.locator(".profile-info")).toContainText("小明🏸");
  await expect(detail.locator(".heatmap-grid .upcoming")).toHaveCount(1);
  await detail.getByRole("button", { name: "添加" }).click();
  await field(page, "备注名（只有群主、管理员和组织者能看到）").fill("周六队长");
  await detail.getByRole("button", { name: "保存" }).click();
  await expect(detail.locator(".profile-info")).toContainText("周六队长");
  await page.locator(".sub-bar").getByRole("button", { name: "成员" }).click();
  await expect(page.locator(".who", { hasText: "小明" })).toContainText("备注：周六队长");

  await page.goto(`${memberPath}/profile`);
  await expect(page.locator(".me-card")).toBeVisible();
  await expect(page.locator("main")).not.toContainText("周六队长");
});

test("public pages show the headcount and a link preview, never names", async ({ page }) => {
  await page.goto("/");
  const row = page.locator(".next-event, .event-link", { hasText: VENUE });
  await expect(row).toContainText("3 人已报名");
  await expect(page.locator("main")).not.toContainText("小明");
  await expect(page.locator("main")).not.toContainText("阿强");
  eventCode = (await row.getAttribute("href"))!.split("/").pop()!;

  // What WeChat sees when the link is pasted: tags in the raw HTML, no script needed.
  const html = await (await page.request.get(`/e/${eventCode}`)).text();
  expect(html).toMatch(
    /<meta property="og:description" content="19:00–21:00 · Test Gym · 已报名 3 人 · 报名截止 [^"]+"/,
  );
  expect(html).toContain('/og-image.jpg"');
  expect(html).not.toContain("小明");

  // The public event page has the new card: 加入日历 as the calendar icon in its corner, with the same menu; the .ics downloads too.
  await page.goto(`/e/${eventCode}`);
  const download = page.waitForEvent("download");
  await page.locator(".card").getByRole("button", { name: "加入日历" }).click();
  await page.getByRole("menuitem", { name: "Apple 日历 / Outlook" }).click();
  expect((await download).suggestedFilename()).toMatch(/\.ics$/);

  // 分享名片 as the share icon next to it: an image with the logo, QR code and link, to long-press.
  await expect(page.locator(".share-site")).toHaveCount(0); // the home page's 分享 is not under the card
  await page.locator(".card").getByRole("button", { name: "分享", exact: true }).click();
  const card = page.getByRole("dialog", { name: "分享" });
  await expect(card.locator("img.sharecard")).toHaveAttribute("src", /^data:image\/png;base64,/);
  // No 下载图片 button: only the image, the long-press hint and 返回.
  await expect(card.getByRole("link")).toHaveCount(0);
  // This browser has no share sheet, so no 分享链接 / 分享二维码, only the long-press hint.
  await expect(card.getByRole("button", { name: "分享二维码" })).toHaveCount(0);
  await expect(card).toContainText("手机上长按图片即可保存");

  // A phone's own share sheet (AirDrop, 信息, 微信 …): the share icon still opens the QR page first;
  // 分享链接 hands the sheet the /e/ link, 分享二维码 the PNG. Long-press to save stays.
  await page.addInitScript(() => {
    const w = window as unknown as { shared: unknown[] };
    w.shared = [];
    Object.assign(navigator, {
      canShare: (d: { files?: File[] }) => !!d.files?.every((f) => f.type === "image/png"),
      share: async (d: { files?: File[]; url?: string; text?: string }) => {
        w.shared.push(d.files ? { file: d.files[0].name, size: d.files[0].size } : { url: d.url, text: d.text });
      },
    });
  });
  await page.reload();
  await page.locator(".card").getByRole("button", { name: "分享", exact: true }).click();
  await expect(card.locator(".share-actions button")).toHaveText(["分享链接", "分享二维码"]);
  await card.getByRole("button", { name: "分享二维码" }).click();
  await card.getByRole("button", { name: "分享链接" }).click();
  const shared = (await page.evaluate(() => (window as unknown as { shared: unknown[] }).shared)) as {
    file?: string;
    size?: number;
    url?: string;
    text?: string;
  }[];
  expect(shared[0].file).toMatch(/\.png$/);
  expect(shared[0].size).toBeGreaterThan(10_000);
  expect(shared[1].url).toBe(`${new URL(page.url()).origin}/e/${eventCode}`);
  expect(shared[1].text).toContain("Test Gym");
  await expect(card).toContainText("手机上长按图片即可保存");
});

test("the event's 系统 card tells which kind of phone opened it and saw it", async ({ page, browser }) => {
  // An Android phone opens the event: its page says so, and that the event showed. Again: counted once.
  const phone = await browser.newContext({
    baseURL: "http://localhost:8788",
    userAgent:
      "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36",
  });
  const android = await phone.newPage();
  for (const _ of [1, 2]) {
    const told = [1, 2].map(() => android.waitForResponse((r) => r.url().endsWith("/seen")).catch(() => null));
    await android.goto(`/e/${eventCode}`);
    await expect(android.locator(".card", { hasText: VENUE }).first()).toBeVisible();
    if (_ === 1) await Promise.all(told);
  }
  await phone.close();
  // An iPhone whose page opened and showed nothing, three times over (as its server would have it).
  const iphone = {
    "User-Agent":
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
  };
  for (const stage of ["opened", "opened", "opened", "shown"])
    await page.request.post(`/api/public/events/${eventCode}/seen`, { data: { stage }, headers: iphone });

  await openAdmin(page);
  await page.locator(".card", { hasText: VENUE }).first().click();
  const card = page.locator(".card", { has: page.getByRole("heading", { name: "系统" }) });
  await expect(card.locator("tbody tr")).toHaveText(["iPhone / iPad311", "安卓110"].map((t) => new RegExp(t[0]!)));
  await expect(card.locator("tr", { hasText: "iPhone / iPad" }).locator("td")).toHaveText([
    "iPhone / iPad",
    "3",
    "1",
    "0",
  ]);
  await expect(card.locator("tr", { hasText: "安卓" }).locator("td")).toHaveText(["安卓", "1", "1", "0"]);
  await expect(card.locator("tr.bad")).toContainText("iPhone / iPad");
  await expect(card).toContainText("iPhone / iPad有 2 次打开了但没有显示出活动");
  if (process.env.DEVICE_SHOTS) {
    await card.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${process.env.DEVICE_SHOTS}/event-card.png` });
  }
});

test("signed in with Google: the member sees the roster on shared pages; the Owner binds Google for the admin page", async ({
  page,
  context,
  baseURL,
}) => {
  acceptDialogs(page);
  const ming = googleSession(
    "google-ming",
    "ming@example.com",
    "UPDATE members SET google_sub = 'google-ming' WHERE username = '小明'; ",
  );
  await context.addCookies([{ name: "jb_member", value: ming, url: baseURL! }]);
  await page.goto(`/e/${eventCode}`);
  await expect(page.locator(".hero-top .status-mine")).toHaveText("已报名");
  await expect(page.locator(".roster-fold summary")).toHaveText("名单（3 人）");
  await page.goto("/");
  // Signed in, the home page is 我的活动: the same card, with 分享 at the bottom.
  await expect(page.locator(".hero-top .status-mine")).toHaveText("已报名");
  await expect(page.locator(".share-site")).toBeVisible();
  await expect(page.getByRole("link", { name: "登录 / 注册" })).toHaveCount(0);

  // The Owner binds their Google account in 设置, then gets in with it alone.
  const jay = googleSession("google-jay", "jay@example.com");
  await context.addCookies([{ name: "jb_member", value: jay, url: baseURL! }]);
  await page.goto("/admin/google");
  await expect(page.getByRole("button", { name: /Google 账号登录|使用 Google 登录/ })).toBeVisible(); // not bound yet
  await openAdmin(page);
  await page.goto(`${adminPath}?tab=settings&sub=security`);
  const card = page.locator(".card", { has: page.getByText("用 Google 登录管理页") });
  await card.getByRole("button", { name: "绑定 jay@example.com" }).click();
  await expect(card).toContainText("已绑定 jay@example.com");
  await context.clearCookies({ name: "jb_admin" });
  await page.goto("/admin/google");
  await expect(page.locator(".tabs")).toBeVisible();
  await page.goto("/me");
  await page.getByRole("button", { name: /^Google 账号/ }).click();
  await expect(page.getByRole("link", { name: "切换为管理员", exact: true })).toHaveAttribute("href", "/admin/google");
});

test("the Owner cancels the event and restores it, roster and all", async ({ page }) => {
  acceptDialogs(page);
  await openAdmin(page);
  await page.locator(".event-link", { hasText: VENUE }).click();
  const heading = page.getByRole("heading", { name: /^名单（/ });
  const roster = (await heading.innerText()).match(/名单（\d+）/)![0];
  await page.getByRole("button", { name: "取消这次活动" }).click();
  // Back in the list, it is under 已结束 as 已取消; opened again, 恢复活动 is in 更多.
  await page.locator(".card", { hasText: "已结束" }).locator(".event-link", { hasText: VENUE }).click();
  await expect(page.getByRole("button", { name: "取消这次活动" })).toHaveCount(0);
  await page.getByRole("button", { name: /^恢复活动/ }).click();
  await expect(page.getByRole("button", { name: "取消这次活动" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^恢复活动/ })).toHaveCount(0);
  await expect(heading).toContainText(roster);
  await expect(page.getByRole("button", { name: /^立即截止报名/ })).toBeVisible(); // sign-up is open again
});

test("the Owner closes sign-up and settles; the member sees the bill and a Venmo link", async ({ page }) => {
  acceptDialogs(page);
  await openAdmin(page);
  await page.locator(".event-link", { hasText: VENUE }).click();
  await page.getByRole("button", { name: /^立即截止报名/ }).click(); // in 更多
  await expect(field(page, "场地总费用（美元）")).toBeVisible();
  // Sign-up closed: 结算 comes before the roster, and 重新开放报名 took its place in 更多.
  const y = (h: string | RegExp) =>
    page.getByRole("heading", { name: h }).evaluate((el) => el.getBoundingClientRect().top);
  expect(await y("结算")).toBeLessThan(await y(/^名单（/));
  await expect(page.getByRole("button", { name: /^重新开放报名/ })).toBeVisible();

  // Sign-up closed: the public card keeps 加入日历 but no longer offers 分享名片.
  const pub = await page.context().newPage();
  await pub.goto(`/e/${eventCode}`);
  await expect(pub.getByRole("button", { name: "加入日历" })).toBeVisible();
  await expect(pub.getByRole("button", { name: "分享", exact: true })).toHaveCount(0);
  await pub.close();

  await field(page, "场地总费用（美元）").fill("60");
  await field(page, "用球个数").fill("4");
  await field(page, "球单价（美元）").fill("3");
  await page.getByRole("button", { name: "预览每人金额" }).click();
  await expect(page.getByText("合计应收 $72.00")).toBeVisible(); // 3 players: $20 court + $4 shuttles each
  await page.getByRole("button", { name: "结算费用" }).click();
  await expect(page.getByText("费用（已结算，可修改）")).toBeVisible();

  await page.goto(memberPath);
  const bill = page.locator(".card", { hasText: "本次应付" });
  await expect(bill.locator(".amount")).toHaveText("$48.00"); // 小明 + 阿强
  await expect(bill.locator(".status")).toHaveText("已报名（待付款）");
  await expect(bill.getByRole("button", { name: "分享", exact: true })).toHaveCount(0); // only 报名中 events are shared
  const code = await bill.locator(".memo code").innerText();
  expect(code).toMatch(/^xiaoming-jbm\d{8}-m002$/);
  const venmo = new URL((await bill.getByRole("link", { name: "用 Venmo 付 $48.00" }).getAttribute("href"))!);
  expect(venmo.hostname).toBe("venmo.com");
  expect(Object.fromEntries(venmo.searchParams)).toMatchObject({
    txn: "pay",
    recipients: "Jays-Badminton",
    amount: "48.00",
    note: code,
  });
});

/** 成员: a member's row opens their page, where 管理 holds what the Owner can do with them. */
async function memberAction(page: Page, name: string, button: string) {
  await page.locator(".member-row", { hasText: name }).click();
  await page.locator(".member-manage").getByRole("button", { name: button }).click();
}
const backToMembers = (page: Page) => page.locator(".sub-bar").getByRole("button", { name: "成员" }).click();

test("the Owner appoints an organizer, hands them an event and revokes them", async ({ page }) => {
  const dialogs: string[] = [];
  page.on("dialog", (d) => {
    dialogs.push(d.message());
    void d.accept();
  });
  await openAdmin(page);
  await page.locator(".tabs").getByRole("button", { name: "成员" }).click();
  const block = page.locator(".card", { has: page.getByRole("heading", { name: /^组织者（/ }) });
  await expect(block).toHaveCount(0); // nobody appointed yet: no empty card
  const ming = page.locator(".member-row", { hasText: "小明" });
  await memberAction(page, "小明", "设为组织者");
  // Linked to Google here without an email, so nobody could be told: the Owner is asked to.
  await expect(page.getByText(/小明 已成为组织者，但他没有可以收信的邮箱/)).toBeVisible();
  await backToMembers(page);
  await expect(ming.locator(".badge")).toHaveText("组织者");
  await expect(block).toContainText("收款设置没填好");
  await expect(block).toContainText("负责 0 场未归档活动");

  // The finalized event: only who runs it changes, the money still goes to the Owner.
  await page.locator(".tabs").getByRole("button", { name: "活动" }).click();
  await page.locator(".event-link", { hasText: VENUE }).click();
  await page.getByRole("button", { name: /^负责人和收款人/ }).click();
  const owner = page.getByRole("dialog", { name: "负责人" });
  await expect(owner).toContainText("负责人：Jay · 收款人：Jay");
  await owner.locator("select").selectOption({ label: "小明" });
  await owner.getByRole("button", { name: "转交" }).click();
  await expect(owner).toContainText("负责人：小明 · 收款人：Jay");
  expect(dialogs.pop()).toContain("只换负责人");
  await owner.getByRole("button", { name: "返回" }).click();

  await page.locator(".sub-bar").getByRole("button", { name: "所有活动" }).click();
  await page.locator(".tabs").getByRole("button", { name: "成员" }).click();
  await expect(block).toContainText("负责 1 场未归档活动");
  await block.getByRole("button", { name: "撤销" }).click();
  await expect(page.getByText("已撤销 小明 的组织者身份")).toBeVisible();
  expect(dialogs.pop()).toContain("负责人转给群主，收款人不变");
  await expect(ming.locator(".badge")).toHaveCount(0);
  await expect(block).toHaveCount(0);
});

test("the Owner appoints an admin, demotes them to organizer and revokes them", async ({ page }) => {
  const dialogs: string[] = [];
  page.on("dialog", (d) => {
    dialogs.push(d.message());
    void d.accept();
  });
  await openAdmin(page);
  await page.locator(".tabs").getByRole("button", { name: "成员" }).click();
  const members = page.locator(".card", { has: page.getByRole("heading", { name: /^成员（/ }) });
  await expect(members).toBeVisible();
  // The list is hidden under the member's page, so its rows are found without the heading.
  const ming = page.locator(".member-row", { hasText: "小明" });
  const manage = page.locator(".member-manage");
  await ming.click();
  await manage.getByRole("button", { name: "设为管理员" }).click();
  expect(dialogs.pop()).toContain("像群主一样管理整个群");
  await expect(page.getByText(/小明 已成为管理员/)).toBeVisible();
  await expect(ming.locator(".badge")).toHaveText("管理员");
  await expect(page.locator(".card", { hasText: /^管理员和组织者（/ })).toContainText("小明");
  await expect(manage.getByRole("button", { name: "设为组织者" })).toHaveCount(0);

  await manage.getByRole("button", { name: "降为组织者" }).click();
  await expect(page.getByText(/小明 已改为组织者/)).toBeVisible();
  await expect(ming.locator(".badge")).toHaveText("组织者");
  await manage.getByRole("button", { name: "升为管理员" }).click();
  await expect(ming.locator(".badge")).toHaveText("管理员");

  await manage.getByRole("button", { name: "撤销管理员" }).click();
  await expect(page.getByText("已撤销 小明 的管理员身份")).toBeVisible();
  await expect(ming.locator(".badge")).toHaveCount(0);
});

test("an organizer signs in with Google and runs their own event", async ({ page, context, baseURL }) => {
  const dialogs: string[] = [];
  page.on("dialog", (d) => {
    dialogs.push(d.message());
    void d.accept();
  });
  await openAdmin(page);
  await page.locator(".tabs").getByRole("button", { name: "成员" }).click();
  await memberAction(page, "小明", "设为组织者");
  await expect(page.getByText(/小明 已成为组织者/)).toBeVisible();

  // 小明 signs in with Google; his avatar's menu offers 切换为管理员.
  const ming = googleSession("google-ming", "ming@example.com");
  await context.addCookies([{ name: "jb_member", value: ming, url: baseURL! }]);
  await page.goto("/me");
  await page.getByRole("button", { name: /^Google 账号/ }).click();
  await page.getByRole("link", { name: "切换为管理员", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/google$/);
  const tabs = page.locator(".tabs");
  await expect(tabs.getByRole("button")).toHaveText(["活动", "收款", "成员", "设置"]);

  // 成员 (and 待审核 at its top, shown only while someone waits) read-only: the same people, no buttons; Owner-only endpoints refuse.
  await tabs.getByRole("button", { name: "成员" }).click();
  await expect(page.locator(".member-row", { hasText: "Jay" }).first()).toBeVisible();
  await page.locator(".member-row", { hasText: "Jay" }).first().click();
  for (const name of ["停用", "链接", "重新生成", "生成备用链接", "设为组织者", "撤销组织者", "撤销"])
    await expect(page.getByRole("button", { name, exact: true })).toHaveCount(0);
  await backToMembers(page);
  expect((await page.request.get("/api/admin/google/sheets")).status()).toBe(403);

  // Only his own events: the Owner's are not listed.
  await tabs.getByRole("button", { name: "活动" }).click();
  await expect(page.getByText("没有进行中的活动")).toBeVisible();
  await expect(page.locator(".event-link", { hasText: VENUE })).toHaveCount(0);
  await page.getByRole("button", { name: "＋ 新建活动" }).click();
  await page.getByLabel("日期", { exact: true }).fill(inAWeek());
  await page.getByRole("button", { name: /^场馆/ }).click();
  await expect(page.locator(".chip-remove")).toHaveCount(0); // forgetting a venue is the Owner's
  await field(page, "场馆").fill("Ming Gym");
  await page.getByRole("button", { name: "完成" }).click();
  await page.getByRole("button", { name: "创建活动" }).click();
  await expect(page.getByRole("button", { name: /^我的报名/ })).toContainText("✓ 已报名");

  // He changes his list: Jay comes too (＋ 添加 beside the roster's title opens the panel).
  await page.getByRole("button", { name: "＋ 添加" }).click();
  const add = page.locator(".panel .card");
  await add.locator("select").selectOption({ label: "Jay" });
  await add.getByRole("button", { name: "添加", exact: true }).click();
  await expect(page.locator(".panel")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "名单（2）" })).toBeVisible();

  // Finalize waits for his own Venmo.
  await page.getByRole("button", { name: /^立即截止报名/ }).click();
  const settle = async () => {
    await field(page, "场地总费用（美元）").fill("30");
    await field(page, "用球个数").fill("2");
    await field(page, "球单价（美元）").fill("4");
    await page.getByRole("button", { name: "预览每人金额" }).click();
    await page.getByRole("button", { name: "结算费用" }).click();
  };
  await settle();
  await expect(page.getByText("请先在收款设置里填好 Venmo 和通知邮箱")).toBeVisible();

  // The system's back (the iPhone's edge swipe) goes up to the list too, not off the 管理页.
  await page.goBack();
  await expect(page.getByRole("button", { name: "＋ 新建活动" })).toBeVisible();
  await tabs.getByRole("button", { name: "设置" }).click();
  await expect(page.getByRole("heading", { name: "修改群主密码" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "不再当组织者" })).toBeVisible();
  // 给组织者的说明: 开始使用 counts what is left, nothing ticked yet; 怎么做 is a list of closed questions.
  const guide = page.locator(".card", { has: page.getByRole("heading", { name: "给组织者的说明" }) });
  await expect(guide).toContainText("开始使用 · 还差 2 步");
  await expect(guide.locator(".checklist li.done")).toHaveCount(0);
  await expect(guide.locator(".ck-go")).toHaveCount(0); // his settings are the cards above, on this page
  await expect(guide.getByText("打完球，填场地费和用球数")).toBeHidden();
  await guide.locator("summary", { hasText: "办一场活动" }).click();
  await expect(guide.getByText("打完球，填场地费和用球数")).toBeVisible();
  await field(page, "你的 Venmo 用户名").fill("ming-venmo");
  await field(page, "Venmo 通知邮箱").fill("ming@venmo.test");
  await page.getByRole("button", { name: "保存收款设置" }).click();
  await expect(page.locator(".card", { has: page.getByRole("heading", { name: "我的收款设置" }) })).toContainText(
    "@ming-venmo",
  );
  await expect(guide.locator(".checklist li.done")).toHaveCount(1);
  await expect(guide).toContainText("开始使用 · 还差 1 步");

  await tabs.getByRole("button", { name: "活动" }).click();
  await page.locator(".event-link", { hasText: "Ming Gym" }).click();
  await settle();
  await expect(page.getByText("费用（已结算，可修改）")).toBeVisible();

  // Jay's bill for it names the organizer and pays into his Venmo.
  const jay = googleSession("google-jay", "jay@example.com");
  await context.addCookies([{ name: "jb_member", value: jay, url: baseURL! }]);
  await page.goto("/me");
  const card = page.locator(".card", { hasText: "Ming Gym" });
  await expect(card).toContainText("组织：小明");
  await expect(card).toContainText("本次应付 · 付给小明");
  const venmo = new URL((await card.getByRole("link", { name: "用 Venmo 付 $19.00" }).getAttribute("href"))!);
  expect(venmo.searchParams.get("recipients")).toBe("ming-venmo");
});

test("an admin signs in with Google and runs the group, but not the Owner's own things", async ({
  page,
  context,
  baseURL,
  browser,
}) => {
  page.on("dialog", (d) => void d.accept());
  // A newcomer applies with Google (the only way in); what they read no longer says only the Owner reviews it.
  const hongCookie = googleSession("google-hong", "hong@gmail.com");
  const visitorContext = await browser.newContext({ baseURL });
  await visitorContext.addCookies([{ name: "jb_member", value: hongCookie, url: baseURL! }]);
  const visitor = await visitorContext.newPage();
  await visitor.goto("/me");
  await field(visitor, "用户名").fill("小红");
  await field(visitor, "昵称").fill("xiaohong");
  await visitor.getByRole("button", { name: "提交入群申请" }).click();
  await expect(visitor.getByRole("heading", { name: "申请已提交" })).toBeVisible();
  await expect(visitor.locator("main")).toContainText("审核通过后，用这个 Google 账号登录就能报名活动");
  await expect(visitor.locator("main")).not.toContainText("群主");
  await visitorContext.close();

  // The organizer 小明 becomes an admin and signs in with Google.
  await openAdmin(page);
  await page.locator(".tabs").getByRole("button", { name: "成员" }).click();
  const members = page.locator(".card", { has: page.getByRole("heading", { name: /^成员（/ }) });
  await memberAction(page, "小明", "升为管理员");
  await expect(page.getByText(/小明 已成为管理员/)).toBeVisible();
  const ming = googleSession("google-ming", "ming@example.com");
  await context.addCookies([{ name: "jb_member", value: ming, url: baseURL! }]);
  await page.goto("/admin/google");
  const tabs = page.locator(".tabs");
  await expect(tabs.getByRole("button")).toHaveText(["活动", "收款", "成员1", "设置"]);

  // 设置: a menu without 账号与安全; his own payment in 收款设置, his Telegram, the group's reminders and
  // export in 高级设置; none of the Owner's own things anywhere.
  await tabs.getByRole("button", { name: "设置" }).click();
  await page.getByRole("button", { name: /^给管理员的说明/ }).click();
  await expect(page.locator(".card h2", { hasText: "给管理员的说明" })).toBeVisible();
  // A step that isn't done has a button straight to its setting.
  const adminGuide = page.locator(".card", { has: page.locator("h2", { hasText: "给管理员的说明" }) });
  await expect(adminGuide.locator(".checklist li.done")).toHaveCount(1); // his Venmo, filled in as organizer
  await adminGuide
    .locator("li", { hasText: "设置 Venmo 邮件转发" })
    .getByRole("button", { name: /看步骤/ })
    .click();
  await expect(page.getByRole("heading", { name: "我的收款设置" })).toBeVisible();
  // Back is to the guide, where the next step is, and from there to the menu.
  await page.locator(".sub-bar").getByRole("button", { name: "设置" }).click();
  await expect(adminGuide.locator(".checklist")).toBeVisible();
  await page.locator(".sub-bar").getByRole("button", { name: "设置" }).click();
  await expect(page.getByRole("button", { name: "不再当管理员" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^账号与安全/ })).toHaveCount(0);
  const ownerOnly = ["修改群主密码", "管理链接", "危险操作", "用 Google 登录管理页", "收款账户"];
  await page.getByRole("button", { name: /^收款设置/ }).click();
  await expect(page.getByRole("heading", { name: "我的收款设置" })).toBeVisible();
  for (const heading of ownerOnly)
    await expect(page.getByRole("heading", { name: heading, exact: true })).toHaveCount(0);
  await page.locator(".sub-bar").getByRole("button", { name: "设置" }).click();
  await page.getByRole("button", { name: /^高级设置/ }).click();
  await page.getByRole("button", { name: /^导出数据/ }).click();
  await expect(page.locator(".card h2", { hasText: "导出数据" })).toBeVisible();
  for (const heading of ownerOnly)
    await expect(page.getByRole("heading", { name: heading, exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: /Google 表格同步/ }).click();
  await expect(page.getByText("开启、关闭同步和查看脚本只有群主能做。")).toBeVisible();
  await expect(page.getByRole("button", { name: "开启同步" })).toHaveCount(0);
  await page.locator(".sub-bar").getByRole("button", { name: "导出数据" }).click();
  await page.locator(".sub-bar").getByRole("button", { name: "高级设置" }).click();
  await page.locator(".sub-bar").getByRole("button", { name: "设置" }).click();

  // 待审核: he approves 小红.
  await tabs.getByRole("button", { name: "成员" }).click();
  await page.locator(".row", { hasText: "小红" }).getByRole("button", { name: "通过" }).click();
  await expect(page.getByRole("heading", { name: "已通过 小红" })).toBeVisible();
  await page.getByRole("button", { name: "完成" }).click();

  // 成员: nothing on the Owner's row or his own; he can 停用 小红 but only the Owner deletes her.
  await tabs.getByRole("button", { name: "成员" }).click();
  for (const who of ["Jay", "小明"]) {
    await members.locator(".member-row", { hasText: who }).click();
    await expect(page.locator(".sub-bar")).toContainText(who);
    await expect(page.locator(".member-manage")).toHaveCount(0);
    await backToMembers(page);
  }
  const hong = members.locator(".member-row", { hasText: "小红" });
  await hong.click();
  const manage = page.locator(".member-manage");
  await expect(manage.getByRole("button", { name: "设为组织者" })).toBeVisible();
  await expect(manage.getByRole("button", { name: "设为管理员" })).toHaveCount(0);
  await manage.getByRole("button", { name: "停用" }).click();
  await expect(hong).toHaveCount(0);
  await page.getByText(/^已停用（/).click();
  const inactive = page.locator(".row", { hasText: "小红" });
  await expect(inactive.getByRole("button", { name: "恢复" })).toBeVisible();
  await expect(inactive.getByRole("button", { name: "删除" })).toHaveCount(0);
  // 群操作记录 (设置 › 高级设置, no longer at the bottom of 成员) names who did what.
  await expect(page.getByText("群操作记录")).toHaveCount(0);
  await tabs.getByRole("button", { name: "设置" }).click();
  await page.getByRole("button", { name: /^高级设置/ }).click();
  await page.getByRole("button", { name: /^群操作记录/ }).click();
  await expect(page.locator(".audit")).toContainText("通过 小红 的入群申请");
  await expect(page.locator(".audit")).toContainText("停用 小红");
  await page.locator(".sub-bar").getByRole("button", { name: "高级设置" }).click();
  await page.locator(".sub-bar").getByRole("button", { name: "设置" }).click();

  // 活动: the Owner's event too, and he can hand it to someone.
  await tabs.getByRole("button", { name: "活动" }).click();
  await page.locator(".event-link", { hasText: VENUE }).click();
  await page.getByRole("button", { name: /^负责人和收款人/ }).click();
  const owner = page.getByRole("dialog", { name: "负责人" });
  await expect(owner).toContainText("负责人：Jay · 收款人：Jay");
  await owner.locator("select").selectOption({ label: "小明" });
  await owner.getByRole("button", { name: "转交" }).click();
  await expect(owner).toContainText("负责人：小明 · 收款人：Jay");
});

test("a visitor's appearance choice survives a reload", async ({ page }) => {
  await page.goto(memberPath);
  await expect(page.locator("html")).toHaveAttribute("data-accent", "night");
  // 外观 left the top bar for the footer (and the avatar's menu), Ke Li 2026-11-13.
  await expect(page.locator(".topbar").getByRole("button", { name: "外观" })).toHaveCount(0);
  await page.locator("footer").getByRole("button", { name: "外观" }).click();
  const sheet = page.getByRole("dialog", { name: "外观" });
  // Seven schemes, each drawn as the app's icon (Ke Li 2026-12-25; 荧光 went into 夜场 2026-12-28).
  await expect(sheet.getByRole("radio")).toHaveCount(7);
  await expect(sheet.getByRole("radio", { name: "夜场" })).toBeChecked();
  await sheet.getByRole("radio", { name: "青绿" }).click();
  await sheet.getByRole("button", { name: "深色" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-accent", "teal");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-accent", "teal");
  await expect(page.locator("html")).toHaveAttribute("data-mode", "dark");
});
