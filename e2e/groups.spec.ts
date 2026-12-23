import { expect, test, type Page } from "@playwright/test";

/** 我的群, 申请创建群 and 建群申请 (src/web/pages/Groups.tsx). The API is answered here: only the test site has it. */
const application = {
  id: 1,
  groupName: "Sunnyvale 周末羽毛球",
  place: "Sunnyvale, CA",
  size: "10-30",
  intro: "每周六下午两小时，固定 4 片场，大多是同事和朋友。",
  status: "pending",
  appliedAt: "2026-12-23T01:00:00Z",
  used: false,
};
async function serve(page: Page, role: string | null) {
  const state = { application: null as typeof application | null, sent: null as unknown, reviewers: [] as string[] };
  await page.route("**/api/auth/session", (r) => r.fulfill({ json: { signedIn: true, email: "kevin@example.com" } }));
  await page.route("**/api/groups", (r) =>
    r.fulfill({
      json: {
        email: "kevin@example.com",
        role,
        groups: [{ slug: "jay", name: "SBBC 羽毛球", pending: false }],
        application: role ? null : state.application,
        waiting: state.application?.status === "pending" ? 1 : 0,
      },
    }),
  );
  await page.route("**/api/groups/apply", (r) => {
    state.sent = r.request().postDataJSON();
    state.application = { ...application };
    return r.fulfill({ json: state.application });
  });
  await page.route("**/api/groups/applications?status=*", (r) => {
    const a = state.application;
    const shown = a && r.request().url().endsWith(`=${a.status}`);
    const by = a?.status === "pending" ? null : "boss@example.com";
    return r.fulfill({
      json: shown
        ? [
            {
              ...a,
              name: "Kevin",
              email: "kevin@example.com",
              decidedAt: by && a.appliedAt,
              decidedBy: by,
              mine: false,
            },
          ]
        : [],
    });
  });
  await page.route("**/api/groups/applications/1/approve", (r) => {
    state.application!.status = "approved";
    return r.fulfill({ json: state.application });
  });
  await page.route("**/api/groups/reviewers", (r) => r.fulfill({ json: state.reviewers }));
  await page.route("**/api/groups/reviewers/add", (r) => {
    state.reviewers.push(r.request().postDataJSON().email);
    return r.fulfill({ json: state.reviewers });
  });
  return state;
}

test("someone applies to start a group and sees it waiting", async ({ page }) => {
  const state = await serve(page, null);
  await page.goto("/groups");
  await expect(page.getByText("SBBC 羽毛球", { exact: true })).toBeVisible();
  await expect(page.getByText("建群申请", { exact: true })).toHaveCount(0);
  await page.getByRole("link", { name: "创建自己的群" }).click();
  await page.getByLabel("群名称").fill(application.groupName);
  await page.getByLabel("在哪里打球").fill(application.place);
  await page.getByRole("button", { name: "10–30" }).click();
  await page.getByLabel("介绍一下你的群").fill(application.intro);
  await page.getByLabel("我已读过并同意《群主须知》").check();
  await page.getByRole("button", { name: "提交申请" }).click();
  await expect(page.getByText("建群申请审核中")).toBeVisible();
  await expect(page.getByRole("link", { name: "创建自己的群" })).toHaveCount(0);
  expect(state.sent).toMatchObject({ size: "10-30", agreed: true, groupName: application.groupName });
});

test("the super admin approves it and names a reviewer", async ({ page }) => {
  const state = await serve(page, "super");
  state.application = { ...application };
  await page.goto("/groups");
  await page.getByRole("link", { name: /建群申请.*1 个待审核/ }).click();
  await expect(page.getByRole("heading", { name: application.groupName })).toBeVisible();
  await page.getByRole("button", { name: "通过", exact: true }).click();
  await expect(page.getByText("没有申请")).toBeVisible();
  await page.getByRole("button", { name: "已通过" }).click();
  await expect(page.getByText("boss@example.com 在")).toBeVisible();

  await page.goto("/groups/reviewers");
  await page.getByLabel("加一位审核员").fill("lily@example.com");
  await page.getByRole("button", { name: "添加", exact: true }).click();
  await expect(page.getByText("lily@example.com")).toBeVisible();
  await expect(page.getByRole("button", { name: "移除" })).toBeVisible();
});
