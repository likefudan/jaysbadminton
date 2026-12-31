import { test, expect } from "@playwright/test";

test("the admin reviews application details, sees email failure and retries without approving again", async ({
  page,
}) => {
  let approved = false,
    emailStatus = "failed";
  const member = {
    id: "M999",
    username: "Alice",
    wechatNickname: "alice_wx",
    applicationMessage: "小明介绍的",
    googleEmail: "alice@gmail.com",
    hasLink: false,
    isOwner: false,
    adminNote: "",
    owingCents: 0,
  };
  // Applied before the form was simplified: 身份 and 微信号 are no longer kept, the 昵称 is what shows.
  const older = {
    id: "M998",
    username: "Bob",
    wechatNickname: "bob_wechat",
    applicationMessage: "",
    googleEmail: "bob@gmail.com",
    hasLink: false,
    isOwner: false,
    adminNote: "",
    owingCents: 0,
  };
  await page.route("**/api/auth/session", (route) => route.fulfill({ json: { signedIn: false } }));
  await page.route("**/api/admin/google/members", (route) =>
    route.fulfill({
      json: {
        pending: approved ? [older] : [member, older],
        active: approved ? [{ ...member, approvalEmailStatus: emailStatus }] : [],
        inactive: [],
        deleted: [],
        organizers: null,
        viewer: {
          id: "M001",
          role: "owner",
          caps: ["owner", "data", "group", "events.create", "event", "payee", "members.read", "self"],
        },
      },
    }),
  );
  await page.route("**/api/admin/google/members/M999/approve", (route) => {
    approved = true;
    return route.fulfill({ json: { link: null, googleEmail: member.googleEmail, emailStatus } });
  });
  await page.route("**/api/admin/google/members/M999/approval-email", (route) => {
    emailStatus = "sent";
    return route.fulfill({ json: { emailStatus } });
  });
  // Old links to the 待审核 tab land on 成员, where the applications now are.
  await page.goto("/admin/google?tab=pending");
  await expect(page.locator(".tabs").getByRole("button", { name: "成员" })).toHaveText("成员2");
  const alice = page.locator(".row", { hasText: "Alice" });
  await expect(alice).toContainText("昵称：alice_wx");
  await expect(alice).toContainText("留言：小明介绍的");
  const bob = page.locator(".row", { hasText: "Bob" });
  await expect(bob).toContainText("昵称：bob_wechat");
  await expect(bob).not.toContainText("身份");
  await alice.getByRole("button", { name: "通过", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("邮件发送失败");
  // Approving leaves the result on 成员 itself: the list below already has her.
  // The row says the email didn't go out; the retry is on her page.
  const row = page.locator(".member-row", { hasText: "Alice" });
  await expect(row).toContainText("审核邮件没发出");
  await row.click();
  await page.getByRole("button", { name: "重试审核邮件" }).click();
  // The line that says so: the list beside it is a status too for the moment it reloads.
  await expect(page.getByRole("status").filter({ hasText: "审核通知已发送" })).toBeVisible();
  await expect(page.getByRole("button", { name: "重试审核邮件" })).toHaveCount(0);
});
