import { expect, test, type Page } from "@playwright/test";
import { answer } from "./ask";
import { OWNER, signIn } from "./signIn";

// 群通知: sent by the Owner on the real server, then read and put away as Rally shows it.

const SHOTS = process.env.NOTICE_SHOTS;
const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.waitForTimeout(900);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` });
};

test("the Owner sends a 群通知; it stands on top of 活动 until it is read and put away, and can be deleted", async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem("ui-sport", "1"));
  await signIn(page, OWNER);
  await page.goto("/admin/google");
  await page.locator(".tabs").getByRole("button", { name: "活动" }).click();
  await page.getByRole("button", { name: "发群通知" }).click();
  const panel = page.getByRole("dialog", { name: "发群通知" });
  const send = panel.getByRole("button", { name: /^发给 \d+ 位群友$/ });
  await expect(send).toBeDisabled();
  await panel.getByRole("textbox", { name: /^标题/ }).fill("周六比赛请穿深色上衣");
  await expect(panel.getByText("10 / 40")).toBeVisible();
  // The text, with a heading and a bold word put on by the buttons.
  const box = panel.getByRole("textbox", { name: "详情" });
  await box.click();
  await panel.getByRole("button", { name: "小标题" }).dispatchEvent("pointerdown");
  await page.keyboard.type("集合");
  // A new line after a heading is plain text again.
  await page.keyboard.press("Enter");
  await page.keyboard.type("早上 8:45 在前台，");
  await panel.getByRole("button", { name: "加粗" }).dispatchEvent("pointerdown");
  await page.keyboard.type("请勿迟到");
  await shot(page, "send");
  const sent = page.waitForRequest((r) => r.url().endsWith("/notices") && r.method() === "POST");
  await send.click();
  expect((await sent).postDataJSON()).toMatchObject({
    title: "周六比赛请穿深色上衣",
    body: "# 集合\n早上 8:45 在前台，**请勿迟到**",
    push: true,
  });
  await expect(panel.getByRole("status")).toHaveText("已发送");
  await expect(panel.locator(".nt-sent-row")).toContainText("周六比赛请穿深色上衣");
  await expect(panel.locator(".nt-sent-row")).toContainText("显示中");

  // The group's own 活动: a low row on top; its page has the text as it was formatted.
  await page.goto("/");
  const row = page.locator(".nt-row", { hasText: "周六比赛请穿深色上衣" });
  await row.click();
  await expect(page).toHaveURL(/\/n\/\d+$/);
  await expect(page.locator(".nt-letter h3")).toHaveText("集合");
  await expect(page.locator(".nt-letter b")).toHaveText("请勿迟到");
  await shot(page, "group-page");
  await page.getByRole("button", { name: "知道了（收进历史）" }).click();
  await page.goto("/");
  await expect(page.getByText("本月出勤")).toBeVisible();
  await expect(row).toHaveCount(0);

  // Deleted by the Owner: gone for everyone.
  await page.goto("/admin/google");
  await page.locator(".tabs").getByRole("button", { name: "活动" }).click();
  await page.getByRole("button", { name: "发群通知" }).click();
  await page.getByRole("dialog", { name: "发群通知" }).getByRole("button", { name: "删除" }).click();
  expect(await answer(page)).toContain("周六比赛请穿深色上衣");
  await expect(page.locator(".nt-sent-row")).toHaveCount(0);
});

test("Rally: a card on 今天 with 详情, a low row on 活动, one page for both, and 历史活动 once put away", async ({
  page,
}) => {
  const zone = "America/Los_Angeles";
  const notice = {
    id: 3,
    title: "年终抽奖：本周六活动结束后开奖",
    by: "Kevin",
    at: new Date(Date.now() - 3_600_000).toISOString(),
    until: new Date(Date.now() + 5 * 86_400_000).toISOString(),
    zone,
    pictures: 0,
  };
  const group = {
    name: "SBBC 羽毛球",
    color: "#6d8fb0",
    home: "/g/jay",
    member: { name: "Kevin", pending: false, role: "member", unpaidCents: 0 },
    events: [],
    notices: [notice],
  };
  // 今天 is a tab for who turned 显示今天 on.
  await page.addInitScript(() => {
    localStorage.setItem("ui-sport", "1");
    localStorage.setItem("my-today", "1");
  });
  await page.route("**/api/auth/session", (r) => r.fulfill({ json: { signedIn: true, email: "kevin@example.com" } }));
  await page.route("**/api/groups", (r) =>
    r.fulfill({
      json: {
        email: "kevin@example.com",
        role: null,
        rally: true,
        groups: [{ slug: "jay", name: group.name, color: group.color, next: null, pending: false, role: "member" }],
        manages: false,
        application: null,
        applyAfter: null,
        waiting: 0,
      },
    }),
  );
  await page.route("**/api/groups/home", (r) => r.fulfill({ json: { groups: [group] } }));
  await page.route("**/home.json", (r) => r.fulfill({ json: { groups: [group] } }));
  await page.route("**/g/jay/api/m/session/notices/3", (r) =>
    r.fulfill({
      json: { ...notice, body: "# 奖品\n- 球拍一支\n- 羽毛球两筒\n\n**到场**才能领奖。详见 https://example.com/draw" },
    }),
  );
  await page.route("**/g/jay/api/m/session/notices", (r) => r.fulfill({ json: { notices: [notice] } }));
  await page.route("**/g/jay/api/m/session/events", (r) =>
    r.fulfill({ json: { events: [], friendCap: 3, history: [] } }),
  );
  await page.route("**/g/jay/api/m/session/stats", (r) => r.fulfill({ json: { history: [] } }));

  await page.goto("/groups");
  const card = page.locator(".nt-card");
  await expect(card).toContainText("年终抽奖：本周六活动结束后开奖");
  await expect(card.locator(".sp-chip")).toHaveText("群通知");
  // The title alone: the text is on the notice's page.
  await expect(card).not.toContainText("球拍");
  await shot(page, "today");
  await expect(card).toContainText("详情");
  await card.click();
  const panel = page.getByRole("dialog", { name: "群通知" });
  await expect(panel.locator(".nt-letter h3")).toHaveText("奖品");
  await expect(panel.locator(".nt-letter li")).toHaveCount(2);
  await expect(panel.locator(".nt-letter a")).toHaveAttribute("href", "https://example.com/draw");
  await shot(page, "detail");
  await panel.getByRole("button", { name: "返回" }).first().click();

  // 活动: the same notice as a low row, with no ✕; it opens the same page, where it is put away.
  await page.goto("/groups/events");
  const row = page.locator(".nt-row");
  await expect(row).toContainText("年终抽奖");
  await expect(row.getByRole("button")).toHaveCount(0);
  await shot(page, "events");
  await row.click();
  await page.getByRole("dialog", { name: "群通知" }).getByRole("button", { name: "知道了（收进历史）" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(row).toHaveCount(0);
  await page.goto("/groups");
  await expect(page.getByRole("navigation", { name: "主导航" })).toBeVisible();
  await expect(card).toHaveCount(0);

  // 历史活动 keeps it.
  await page.goto("/groups/past");
  const kept = page.locator(".nt-row", { hasText: "年终抽奖" });
  await expect(kept).toContainText("群通知");
  await shot(page, "past");
  await kept.click();
  const again = page.getByRole("dialog", { name: "群通知" });
  await expect(again.locator(".nt-letter")).toContainText("到场");
  await expect(again.getByRole("button", { name: "知道了（收进历史）" })).toHaveCount(0);
});
