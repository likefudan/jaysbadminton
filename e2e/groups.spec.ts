import { FIGURES } from "./fixtures/figures";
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
/**
 * Taps 用 Google 登录 and comes back: the browser must ask the server for it. The router once took the
 * link for a page of its own, on pages opened at /e/… or /j/…, and showed 「页面不存在」 (Ke Li 2026-12-28).
 */
async function signInLeavesFor(page: Page, next: string, name = "用 Google 登录") {
  await page.route(/\/api\/auth\/google\?/, (r) =>
    r.fulfill({ contentType: "text/html", body: "<title>Google</title><p>choose an account</p>" }),
  );
  const here = page.url();
  await page.getByRole("link", { name, exact: true }).click();
  await expect(page.getByText("choose an account")).toBeVisible();
  expect(new URL(page.url()).pathname + new URL(page.url()).search).toBe(`/api/auth/google?next=${next}`);
  await page.goto(here);
}
async function serve(page: Page, role: string | null, rally = false) {
  const state = {
    application: null as (typeof application & Record<string, unknown>) | null,
    sent: null as unknown,
    reviewers: [] as string[],
    renames: [] as object[],
    renamed: null as string | null,
    applyAfter: null as string | null,
    manages: true,
  };
  await page.route("**/api/auth/session", (r) => r.fulfill({ json: { signedIn: true, email: "kevin@example.com" } }));
  // 我的群 and 活动: beside Rally it answers, which knows the sites of their own too.
  const home = {
    groups: [
      {
        name: "SBBC 羽毛球",
        color: "#6d8fb0",
        home: "/g/jay",
        member: { name: "Kevin", pending: false, role: "owner", unpaidCents: 2392, waiting: 2 },
        events: [
          {
            code: "26-1228",
            date: "2026-12-28",
            startTime: "19:00",
            endTime: "21:00",
            location: "Bay Badminton",
            title: "",
            status: "open",
            headcount: 7,
            signedUp: false,
          },
        ],
      },
    ],
  };
  await page.route("**/api/groups/home", (r) => r.fulfill({ json: home }));
  await page.route("**/home.json", (r) => (rally ? r.fulfill({ json: home }) : r.fulfill({ status: 404, json: {} })));
  await page.route("**/api/groups", (r) =>
    r.fulfill({
      json: {
        email: "kevin@example.com",
        role,
        rally,
        groups: [
          { slug: "jay", name: "SBBC 羽毛球", color: "#6d8fb0", next: "2026-12-28", pending: false, role: "owner" },
        ],
        manages: true,
        application: role ? null : state.application,
        applyAfter: state.applyAfter,
        waiting: state.application?.status === "pending" ? 1 : 0,
      },
    }),
  );
  await page.route("**/api/groups/apply", (r) => {
    state.sent = r.request().postDataJSON();
    state.application = { ...application };
    return r.fulfill({ json: state.application });
  });
  await page.route("**/api/groups/manage", (r) =>
    r.fulfill({
      json: {
        role,
        rally: true,
        pending: state.application?.status === "pending" ? 1 : 0,
        oldest: state.application?.appliedAt ?? null,
        renames: state.renames.length,
        decided: 0,
        groups: 1,
        ...(role === "super" && { stopped: 0, members: 12, reviewers: state.reviewers.length, flags: [] }),
      },
    }),
  );
  await page.route("**/api/groups/applications", (r) => {
    const a = state.application;
    return r.fulfill({ json: a?.status === "pending" ? [{ ...a, name: "Kevin", mine: false }] : [] });
  });
  await page.route("**/api/groups/applications/decided", (r) => {
    const a = state.application;
    const done = { ...a, name: "Kevin", decidedAt: a?.appliedAt, decidedBy: "Ke", note: null, slug: null };
    return r.fulfill({ json: a && a.status !== "pending" ? [done] : [] });
  });
  await page.route("**/api/groups/applications/1/approve", (r) => {
    state.application!.status = "approved";
    return r.fulfill({ json: state.application });
  });
  await page.route("**/api/groups/renames", (r) => r.fulfill({ json: state.renames }));
  await page.route("**/api/groups/renames/7/*", (r) => {
    state.renamed = r.request().url().split("/").pop()!;
    state.renames = [];
    return r.fulfill({ json: { ok: true } });
  });
  // 邀请: today's code of a group one is in (Run.tsx); its Owner and admins may change it.
  await page.route("**/api/groups/invite?group=*", (r) =>
    r.fulfill({ json: { code: "K7MP4XQ9", endsOn: "2026-12-29", days: 3, manages: state.manages } }),
  );
  const roles: Record<string, string> = {};
  const reviewers = () =>
    state.reviewers.map((email) => ({ email, role: roles[email], name: email.split("@")[0], decided: 0 }));
  await page.route("**/api/groups/reviewers", (r) => r.fulfill({ json: reviewers() }));
  await page.route("**/api/groups/reviewers/add", (r) => {
    const { email, role } = r.request().postDataJSON();
    state.reviewers.push(email);
    roles[email] = role;
    return r.fulfill({ json: reviewers() });
  });
  return state;
}

test("someone applies once, with all the group needs, and sees it waiting with its 群号 held", async ({ page }) => {
  const state = await serve(page, null);
  await page.route("**/api/groups/address?slug=*", (r) =>
    r.fulfill({
      json: { problem: r.request().url().endsWith("=sunnyvale") ? "这个群号已经有人用了，请换一个" : null },
    }),
  );
  await page.route("**/api/groups/apply", (r) => {
    state.sent = r.request().postDataJSON();
    state.application = { ...application, groupSlug: "sv-weekend", approval: true };
    return r.fulfill({ json: state.application });
  });
  await page.goto("/groups");
  await expect(page.getByText("SBBC 羽毛球", { exact: true })).toBeVisible();
  await expect(page.getByText("建群申请", { exact: true })).toHaveCount(0);
  // Most come to play: starting a group is under 我的, a tab that opens without loading a page.
  await page.getByRole("navigation").getByRole("link", { name: "我的", exact: true }).click();
  // 我的 has one list, 我的群 (Ke Li 2026-12-28): the way to a group of one's own is its last row.
  await expect(page.getByRole("heading", { name: "我要建群" })).toHaveCount(0);
  await page.getByRole("link", { name: "申请建群" }).click();
  await page.getByLabel("群名称").fill(application.groupName);
  // No password anywhere: the group's Owner signs in with their account (Ke Li 2026-12-24).
  await expect(page.getByLabel(/密码/)).toHaveCount(0);
  await page.getByLabel("群号").fill("sunnyvale");
  await expect(page.getByText("这个群号已经有人用了")).toBeVisible();
  await page.getByLabel("群号").fill("SV-weekend");
  await expect(page.getByText(/\/g\/sv-weekend。/)).toBeVisible();
  // No colour is asked for (Ke Li 2026-12-26): a group starts in the app's coral.
  await expect(page.getByText("群的颜色")).toHaveCount(0);
  await page.getByLabel("你在群里的名字").fill("Kevin");
  await page.getByLabel("在哪里打球").fill(application.place);
  // The time zone starts as this device's, named in the reader's language; any other can be picked.
  await expect(page.getByLabel("时区")).toHaveValue("America/Los_Angeles");
  await expect(page.getByLabel("时区").locator("option:checked")).toContainText("太平洋时间 · Los Angeles (UTC-");
  await page.getByLabel("时区").selectOption("Asia/Taipei");
  await page.getByRole("button", { name: "10–30" }).click();
  await page.getByLabel("介绍一下你的群").fill(application.intro);
  // Under the four 群主须知, the long form of them: read over the form, and 返回 is back at the form
  // with what was typed (Ke Li 2026-12-25: on a page of its own, 返回 led to a group's 申请加入).
  await page.getByRole("link", { name: "查看完整的《群主条款》" }).click();
  const terms = page.getByRole("dialog", { name: "群主条款" });
  await expect(terms.getByRole("heading", { name: "五、收款" })).toBeVisible();
  await terms.getByRole("button", { name: "返回" }).click();
  await expect(terms).toHaveCount(0);
  await expect(page).toHaveURL(/\/groups\/apply$/);
  await expect(page.getByLabel("介绍一下你的群")).toHaveValue(application.intro);
  await page.getByLabel("我已读过并同意《群主须知》和《群主条款》").check();
  await page.getByRole("button", { name: "提交申请" }).click();
  await expect(page.getByText("申请审核中，有结果会发邮件告诉你")).toBeVisible();
  await expect(page.getByText("群号 sv-weekend 为你留着，通过以后群自动建好。")).toBeVisible();
  await expect(page).toHaveURL(/\/groups\/me$/);
  // The application is a row of 我的群 while it waits, and there is no applying for a second.
  const asked = page
    .locator("section.card", { has: page.getByRole("heading", { name: "我的群" }) })
    .getByRole("link", { name: new RegExp(`${application.groupName}.*审核中`) });
  await expect(asked).toBeVisible();
  await expect(page.getByRole("link", { name: "申请建群" })).toHaveCount(0);
  expect(state.sent).toMatchObject({
    groupName: application.groupName,
    slug: "sv-weekend",
    approval: true,
    username: "Kevin",
    size: "10-30",
    timeZone: "Asia/Taipei",
    agreed: true,
  });
  expect(state.sent).not.toHaveProperty("password");
  // While it waits it can be changed, which sends it again in place of the first, or taken back.
  await page.route("**/api/groups/apply/withdraw", (r) => {
    state.application = null;
    return r.fulfill({ json: { ok: true } });
  });
  await asked.click();
  await expect(
    page.getByText(`「${application.groupName}」的申请正在审核。可以改好重新提交，也可以撤回。`),
  ).toBeVisible();
  await expect(page.getByLabel("群号")).toHaveValue("sv-weekend");
  await page.getByLabel("介绍一下你的群").fill("每周六下午，四片场");
  await page.getByLabel("我已读过并同意《群主须知》").check();
  await page.getByRole("button", { name: "重新提交" }).click();
  await expect(page).toHaveURL(/\/groups\/me$/);
  expect(state.sent).toMatchObject({ slug: "sv-weekend", intro: "每周六下午，四片场", replace: true });
  await asked.click();
  await page.getByRole("button", { name: "撤回申请" }).click();
  await page.getByRole("button", { name: "确定" }).click();
  await expect(page.getByRole("link", { name: "申请建群" })).toBeVisible();
});

test("once approved the group is there, with its number, and its Owner is led to invite people", async ({ page }) => {
  const state = await serve(page, null);
  state.application = {
    ...application,
    status: "approved",
    used: true,
    decidedAt: new Date().toISOString(),
    groupSlug: "sv-weekend",
    made: { slug: "sv-weekend", number: 4, name: application.groupName },
  };
  // 我的 says nothing of it apart: the group is a row of 我的群 like any other (Ke Li 2026-12-28),
  // and one may apply for another.
  await page.goto("/groups/me");
  await expect(page.getByRole("link", { name: "申请建群" })).toBeVisible();
  await expect(page.getByText(`${application.groupName} 建好了`)).toHaveCount(0);
  // The first steps are where the approval's email leads.
  await page.route("**/g/sv-weekend/api/public/site", (r) =>
    r.fulfill({ json: { title: application.groupName, theme: "court-night", tag: "#a8e6c4" } }),
  );
  await page.goto("/groups/create");
  await expect(page.getByRole("heading", { name: `${application.groupName} 建好了` })).toBeVisible();
  await expect(page.getByText("编号 #004 · 群号 sv-weekend")).toBeVisible();
  // The invitation is the group's own 分享 picture with today's invite code, not a bare QR code.
  await expect(page.locator(".card img.sharecard")).toBeVisible();
  // The picture is in the group's tag colour, not in anyone's look (Ke Li 2026-12-28).
  const corner = await page.locator(".card img.sharecard").evaluate(async (img: HTMLImageElement) => {
    await img.decode();
    const c = document.createElement("canvas");
    c.width = c.height = 4;
    const ctx = c.getContext("2d")!;
    ctx.drawImage(img, 0, 0, 4, 4, 0, 0, 4, 4);
    return [...ctx.getImageData(1, 1, 1, 1).data].slice(0, 3);
  });
  expect(corner).toEqual([168, 230, 196]);
  await expect(page.getByText("K7MP-4XQ9")).toBeVisible();
  await expect(page.getByText(/有效期至 12\/29/)).toBeVisible();
  await expect(page.locator(".linkcard")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "进入我的群" })).toHaveAttribute("href", "/g/sv-weekend/me");
});

test("a group's new name waits in 管理 for someone above the groups to let it through", async ({ page }) => {
  const state = await serve(page, "reviewer");
  const waiting = {
    id: 7,
    slug: "sv-weekend",
    number: 4,
    oldName: application.groupName,
    newName: "南湾周末羽毛球",
    askedBy: "Kevin",
    askedAt: new Date(Date.now() - 3 * 3_600_000).toISOString(),
    mine: false,
  };
  state.renames = [waiting];
  await page.goto("/groups/manage/applications");
  await expect(page.getByRole("heading", { name: `${application.groupName} → 南湾周末羽毛球` })).toBeVisible();
  await expect(page.getByText(/#004 · sv-weekend · Kevin · 等了/)).toBeVisible();
  await page.getByRole("button", { name: "通过", exact: true }).click();
  await expect(page.getByText("通过后各处马上显示新名字")).toBeVisible();
  await page.getByRole("button", { name: "确定" }).click();
  await expect(page.getByText("没有申请")).toBeVisible();
  expect(state.renamed).toBe("approve");
  // Their own group's is for someone else.
  state.renames = [{ ...waiting, mine: true }];
  await page.reload();
  await expect(page.getByText("这是你自己群的改名申请，要由别人审核。")).toBeVisible();
  await expect(page.getByRole("button", { name: "通过", exact: true })).toHaveCount(0);
});

test("the super admin approves it in 管理 and names a reviewer", async ({ page }) => {
  const state = await serve(page, "super");
  state.application = { ...application };
  await page.goto("/groups");
  await page.getByRole("link", { name: "管理 1" }).click();
  // 管理 is one place: the groups they run, then one row to the whole site's.
  await expect(page.getByRole("link", { name: /SBBC 羽毛球/ })).toHaveAttribute("href", "/g/jay/admin/google");
  await page.getByRole("link", { name: /全站管理/ }).click();
  await expect(page).toHaveURL(/\/groups\/manage\/site$/);
  await page
    .getByRole("link", { name: /建群申请/ })
    .first()
    .click();
  await expect(page.getByRole("heading", { name: application.groupName })).toBeVisible();
  await page.getByRole("button", { name: "通过", exact: true }).click();
  await page.getByRole("button", { name: "确定" }).click();
  await expect(page.getByText("没有申请")).toBeVisible();
  await page.getByRole("link", { name: "审核过的" }).click();
  await expect(page.getByText(/Kevin · .* 由 Ke 通过/)).toBeVisible();
  await expect(page.getByText("还没建群")).toBeVisible();

  // An address from before 管理 leads there.
  await page.goto("/groups/reviewers");
  await expect(page).toHaveURL(/\/groups\/manage\/reviewers$/);
  await page.getByLabel("Google 邮箱").fill("lily@example.com");
  await page.getByRole("button", { name: "网站管理员" }).click();
  await page.getByRole("button", { name: "添加", exact: true }).click();
  await expect(page.getByText("网站管理员 · lily@example.com")).toBeVisible();
  await expect(page.getByRole("button", { name: "移除" })).toBeVisible();
});

test("管理 is closed to everyone else, and asks to sign in first", async ({ page }) => {
  let answer = { status: 403, json: { error: { code: "forbidden", message: "你没有审核的权限" } } };
  await page.route("**/api/groups/manage", (r) => r.fulfill(answer));
  await page.goto("/groups/manage/site");
  await expect(page.getByText("这里只有超级管理员、网站管理员和审核员能看。")).toBeVisible();
  answer = { status: 401, json: { error: { code: "login_required", message: "请先用 Google 登录" } } };
  await page.goto("/groups/manage/applications/1");
  await expect(page.getByRole("link", { name: "用 Google 登录" })).toHaveAttribute(
    "href",
    "/api/auth/google?next=/groups/manage/applications/1",
  );
});

// An application from before 2026-12-24 said less: once approved, its applicant makes the group, as then.
test("an approved applicant from before makes the group in two steps and gets its invitation", async ({ page }) => {
  const state = await serve(page, null);
  state.application = { ...application, status: "approved" };
  let sent: unknown;
  await page.route("**/api/groups/address?slug=*", (r) =>
    r.fulfill({
      json: { problem: r.request().url().endsWith("=sunnyvale") ? "这个群号已经有人用了，请换一个" : null },
    }),
  );
  await page.route("**/api/groups/create", (r) => {
    sent = r.request().postDataJSON();
    return r.fulfill({ json: { slug: "sv-weekend", number: 4, name: application.groupName } });
  });
  await page.goto("/groups/me");
  await page.getByRole("link", { name: /去建群/ }).click();
  await expect(page.getByLabel("群名称")).toHaveValue(application.groupName);
  await expect(page.getByText("这个群号已经有人用了")).toBeVisible();
  await expect(page.getByRole("button", { name: "下一步" })).toBeDisabled();
  await page.getByLabel("群号").fill("SV-weekend");
  await expect(page.getByText("/g/sv-weekend。")).toBeVisible();
  await page.getByRole("button", { name: "下一步" }).click();

  await page.getByLabel("你在群里的名字").fill("Kevin");
  await page.getByLabel("群主密码").fill("a-long-password");
  await page.getByLabel("再输一次密码").fill("another-password");
  await page.getByRole("button", { name: "建群", exact: true }).click();
  await expect(page.getByRole("alert")).toHaveText("两次输入的密码不一致");
  await page.getByLabel("再输一次密码").fill("a-long-password");
  await page.getByRole("button", { name: "建群", exact: true }).click();
  await expect(page.getByRole("heading", { name: `${application.groupName} 建好了` })).toBeVisible();
  // The invitation is the group's own 分享 picture with today's invite code, not a bare QR code.
  await expect(page.locator(".card img.sharecard")).toBeVisible();
  await expect(page.getByText("K7MP-4XQ9")).toBeVisible();
  await expect(page.getByText(/有效期至 12\/29/)).toBeVisible();
  await expect(page.locator(".linkcard")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "进入我的群" })).toHaveAttribute("href", "/g/sv-weekend/me");
  expect(sent).toMatchObject({ slug: "sv-weekend", approval: true, username: "Kevin" });
  expect(sent).not.toHaveProperty("theme");
});

test("the super admin finds a group, stops it with a reason, and opens it again", async ({ page }) => {
  await serve(page, "super");
  let stopped: object | null = null;
  const group = {
    slug: "sv-weekend",
    name: application.groupName,
    color: "#6f9a7e",
    owner: "Kevin",
    ownerEmail: "kevin@example.com",
    members: 12,
    createdAt: application.appliedAt,
    activity: "active",
    ...{ last: null, next: null, events: 0, venues: [], ai: 0 },
  };
  await page.route("**/api/groups/all", (r) =>
    r.fulfill({
      json: [
        // Found by the venue they go to.
        { ...group, venues: [{ name: "Smash Center", city: "Sunnyvale", n: 3 }], stopped: !!stopped },
        ...Array.from({ length: 25 }, (_, i) => ({
          ...group,
          slug: `g-${i}`,
          name: `别的群 ${i}`,
          place: "Fremont",
          stopped: false,
        })),
      ],
    }),
  );
  await page.route("**/api/groups/all/sv-weekend", (r) =>
    r.fulfill({
      json: { ...group, role: "super", helpers: 2, application: null, figures: FIGURES, stopped, notes: [] },
    }),
  );
  // 管理 PIN: the server refuses what is dangerous until this browser has given it (none is set at first).
  let pin: "none" | "wanted" | "given" = "none";
  const refused = () =>
    pin === "none"
      ? { status: 400, json: { error: { code: "pin_needed", message: "还没有设置管理 PIN，请先设置" } } }
      : { status: 401, json: { error: { code: "pin_required", message: "请输入管理 PIN" } } };
  const set: object[] = [];
  await page.route("**/api/groups/pin/code", (r) => r.fulfill({ json: { sentTo: "k***@example.com" } }));
  await page.route("**/api/groups/pin/set", (r) => {
    set.push(r.request().postDataJSON());
    pin = "given";
    return r.fulfill({ json: { ok: true } });
  });
  await page.route("**/api/groups/pin/confirm", (r) => {
    if (r.request().postDataJSON().pin !== "135790")
      return r.fulfill({ status: 401, json: { error: { code: "wrong_pin", message: "管理 PIN 不对" } } });
    pin = "given";
    return r.fulfill({ json: { ok: true } });
  });
  let reason = "";
  await page.route("**/api/groups/all/sv-weekend/stop", (r) => {
    if (pin !== "given") return r.fulfill(refused());
    reason = r.request().postDataJSON().reason;
    stopped = { at: application.appliedAt, by: "Ke", reason };
    return r.fulfill({ json: { ok: true } });
  });
  await page.route("**/api/groups/all/sv-weekend/resume", (r) => {
    if (pin !== "given") return r.fulfill(refused());
    stopped = null;
    return r.fulfill({ json: { ok: true } });
  });
  await page.goto("/groups/manage/site");
  await page.getByRole("link", { name: "所有的群" }).click();
  await expect(page.getByRole("button", { name: "再看 6 个" })).toBeVisible();
  await page.getByRole("searchbox").fill("sunnyvale kevin");
  await expect(page.getByText("找到 1 个群")).toBeVisible();
  await page.getByRole("link", { name: application.groupName }).click();
  await expect(page.getByText("本月 $5.00")).toBeVisible();
  await page.getByRole("link", { name: "停用这个群" }).click();
  await expect(page.getByText("还有 1 场没结束的活动。")).toBeVisible();
  await expect(page.getByText("账单")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "停用这个群" })).toBeDisabled();
  await page.getByLabel("原因（会告诉群主）").fill("三个月没有活动");
  await page.getByRole("button", { name: "停用这个群" }).click();
  // No 管理 PIN yet: one is set right here with a code sent by email, and the group is stopped then.
  const dialog = page.getByRole("dialog", { name: "管理 PIN" });
  await expect(dialog).toContainText("你还没有设过");
  expect(reason).toBe("");
  await dialog.getByRole("button", { name: "发送验证码" }).click();
  await expect(dialog).toContainText("验证码已发到 k***@example.com");
  await dialog.getByLabel("验证码").fill("12345678");
  await dialog.getByLabel("新的管理 PIN").fill("135790");
  await dialog.getByRole("button", { name: "设好 PIN" }).click();
  expect(set).toEqual([{ code: "12345678", pin: "135790" }]);
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText(/由 Ke 停用 · 三个月没有活动/)).toBeVisible();
  expect(reason).toBe("三个月没有活动");
  // A quarter of an hour on it is asked for again: a wrong one says so, the right one opens the group.
  pin = "wanted";
  await page.getByRole("button", { name: "恢复这个群" }).click();
  await page.getByRole("button", { name: "确定" }).click();
  await expect(dialog).toContainText("这个操作要用你的管理 PIN 确认");
  await dialog.getByLabel("管理 PIN", { exact: true }).fill("000000");
  await dialog.getByRole("button", { name: "确定" }).click();
  await expect(dialog.getByText("管理 PIN 不对")).toBeVisible();
  await dialog.getByLabel("管理 PIN", { exact: true }).fill("135790");
  await dialog.getByRole("button", { name: "确定" }).click();
  await expect(page.getByRole("link", { name: "停用这个群" })).toBeVisible();
  // Leaving the dialog does nothing, and says so.
  pin = "wanted";
  await page.getByRole("link", { name: "停用这个群" }).click();
  await page.getByLabel("原因（会告诉群主）").fill("再停一次");
  await page.getByRole("button", { name: "停用这个群" }).click();
  await dialog.getByRole("button", { name: "取消" }).click();
  await expect(page.getByText("没有输入管理 PIN，这个操作没有做。")).toBeVisible();
  expect(reason).toBe("三个月没有活动");
});

// Ke Li 2026-12-31: the page before signing in was a line and a button across the whole screen.
test("before signing in the page says what Rally is, on one screen, with 隐私政策 and 使用条款", async ({ page }) => {
  await page.route("**/api/groups", (r) =>
    r.fulfill({ status: 401, json: { error: { code: "login_required", message: "请先用 Google 登录" } } }),
  );
  await page.goto("/groups");
  await expect(page.getByRole("heading", { name: "约球、报名、算账 一个地方搞定" })).toBeVisible();
  await expect(page.locator(".wl-points li b")).toHaveText([
    "点一下就报名",
    "打完自动算账",
    "付了就自动记上",
    "现场排场地",
  ]);
  // The button is as wide as its words, not the screen, and everything down to the links is on the first screen.
  const button = (await page.getByRole("link", { name: "用 Google 登录" }).boundingBox())!;
  expect(button.width).toBeLessThan(280);
  await expect(page.getByRole("link", { name: "隐私政策" })).toHaveAttribute("href", "/privacy");
  const terms = page.getByRole("link", { name: "使用条款" });
  await expect(terms).toHaveAttribute("href", "/terms");
  const end = (await terms.boundingBox())!;
  expect(end.y + end.height).toBeLessThan(844);
  // In English too, where the words are longer.
  await page.evaluate(() => localStorage.setItem("lang", "en"));
  await page.reload();
  await expect(page.getByRole("heading", { name: "Play, sign up, settle up all in one place" })).toBeVisible();
  const last = (await page.getByRole("link", { name: "Terms of Use" }).boundingBox())!;
  expect(last.y + last.height).toBeLessThan(844);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test("Rally's page names its own code and styles, so the browser fetches them beside the main script", async ({
  baseURL,
}) => {
  // Asked as a browser outside these tests asks (they send X-Plain-Page), from the real build's list of files.
  const html = await (await fetch(`${baseURL}/groups`)).text();
  expect(html).toMatch(/<link rel="modulepreload" href="\/assets\/Groups-[\w-]+\.js">/);
  expect(html).toMatch(/<link rel="preload" as="style" href="\/assets\/Groups-[\w-]+\.css">/);
  const manage = await (await fetch(`${baseURL}/groups/manage`)).text();
  expect(manage).toMatch(/<link rel="modulepreload" href="\/assets\/Manage-[\w-]+\.js">/);
});

test("signing in that failed comes back to 我的群 and says why", async ({ page }) => {
  await page.route("**/api/groups", (r) =>
    r.fulfill({ status: 401, json: { error: { code: "login_required", message: "请先用 Google 登录" } } }),
  );
  await page.goto("/groups?error=cancelled");
  await expect(page.getByRole("alert")).toHaveText("你取消了 Google 登录，可以再试一次。");
  await expect(page.getByRole("link", { name: "用 Google 登录" })).toHaveAttribute(
    "href",
    "/api/auth/google?next=/groups",
  );
});

test("beside Rally a sign-in that ran out goes through Rally once, and asks only if that brought none", async ({
  page,
}) => {
  await page.route("**/api/public/site", (r) =>
    r.fulfill({ json: { title: "Rally约球", theme: "court-coral", groups: true, rally: true } }),
  );
  await page.route("**/api/groups", (r) =>
    r.fulfill({ status: 401, json: { error: { code: "login_required", message: "请先用 Google 登录" } } }),
  );
  // Rally is not signed in either: it sends the page back as it was.
  const entered: string[] = [];
  await page.route("**/enter?*", (r) => {
    entered.push(new URL(r.request().url()).search);
    return r.fulfill({ status: 302, headers: { Location: "/groups/events" } });
  });
  await page.goto("/groups/events");
  await expect.poll(() => entered).toEqual(["?to=%2Fgroups%2Fevents"]);
  await expect(page.getByRole("link", { name: "用 Google 登录" })).toBeVisible();
  await page.waitForLoadState("networkidle");
  expect(entered).toHaveLength(1);
});

test("Rally's tabs are pages of this web app: a tap switches without loading a page", async ({ page }) => {
  // A week before the event: it is a row of the list (on its day it is a large card).
  await page.clock.setFixedTime(new Date("2026-12-20T18:00:00Z"));
  await serve(page, null, true);
  const loads: string[] = [];
  page.on("request", (r) => r.isNavigationRequest() && loads.push(new URL(r.url()).pathname));
  await page.goto("/groups");
  // /groups is 活动, the first of Rally's tabs: there is no page of one's groups (Ke Li 2026-12-26).
  await expect(page.getByRole("banner")).toContainText("Rally约球");
  const first = page.getByRole("link", { name: /12\/28.*Bay Badminton.*19:00.*SBBC 羽毛球.*报名/ });
  await expect(first).toHaveAttribute("href", "/g/jay/e/26-1228");
  // The bar is the one a group's pages have, as tall as there.
  const bar = page.locator("nav.app-tabs");
  await expect.poll(async () => (await bar.boundingBox())?.height).toBe(64);
  await expect(bar.getByRole("link")).toHaveText(["活动", "排行榜", "我的", "管理"]);
  await expect(bar.getByRole("link", { name: "活动" })).toHaveAttribute("aria-current", "page");
  await bar.getByRole("link", { name: "我的", exact: true }).click();
  await expect(page.getByText("kevin@example.com")).toBeVisible();
  await expect(page.getByRole("link", { name: /推送通知/ })).toHaveAttribute("href", "/groups/push");
  await expect(page.getByRole("link", { name: /外观/ })).toHaveAttribute("href", "/groups/looks");
  // 语言 has no row here: it is at the top right of every page (Ke Li 2026-12-28), and changes the
  // page where it stands.
  await expect(page.getByRole("main").getByRole("button", { name: /语言/ })).toHaveCount(0);
  await page.locator(".lang-switch > button").click();
  await page.getByRole("menuitemradio", { name: "English" }).click();
  await bar.getByRole("link", { name: "Events" }).click();
  await expect(bar.getByRole("link", { name: "Events" })).toHaveAttribute("aria-current", "page");
  await expect(page.locator("a.ec")).toHaveAttribute("href", "/g/jay/e/26-1228");
  expect(loads).toEqual(["/groups"]);
});

test("away from Rally the same tabs are answered by this website alone", async ({ page }) => {
  // A week before the event: it is a row of the list (on its day it is a large card).
  await page.clock.setFixedTime(new Date("2026-12-20T18:00:00Z"));
  await serve(page, null);
  await page.goto("/groups/events");
  await expect(page.getByRole("link", { name: /12\/28.*SBBC 羽毛球/ })).toBeVisible();
});

test("the super admin sets the AI's models and limit for every group, and one group's own", async ({ page }) => {
  await serve(page, "super");
  const choice = { provider: "azure", model: "claude-sonnet-5-5", effort: "low" };
  const site = {
    ai: { photo: { primary: choice, backup: choice }, notes: { primary: choice, backup: choice } },
    cap: 30,
    budget: null as number | null,
    shortcut: { url: `https://www.icloud.com/shortcuts/${"0".repeat(32)}`, version: 7 },
    prices: [
      { model: "claude-fable-5-2", input: 8, output: 40, own: false, list: { input: 8, output: 40 } },
      { model: "claude-sonnet-5-5", input: 2, output: 10, own: false, list: { input: 2, output: 10 } },
      { model: "gpt-5", input: 1.25, output: 10, own: true, list: null },
    ],
    newGroups: { pastEventDays: 183, friendCap: 3, scoresOn: false, likeHours: 24, likePct: 15 },
    groups: 12,
    own: 0,
  };
  const sent: Record<string, unknown>[] = [];
  await page.route("**/api/groups/settings", (r) => {
    if (r.request().method() === "GET") return r.fulfill({ json: site });
    sent.push(r.request().postDataJSON());
    return r.fulfill({ json: { ok: true } });
  });
  await page.route("**/api/groups/ai", (r) => r.fulfill({ json: { months: [], groups: [], prices: [] } }));
  await page.route("**/api/groups/settings/ai-models", (r) =>
    r.fulfill({
      json: { models: ["claude-sonnet-5-5"], ready: true, claudeModels: ["claude-fable-5-2"], claudeReady: true },
    }),
  );
  await page.goto("/groups/manage/site");
  // The AI has one row, and its page holds what it cost and what is set for it.
  await page.getByRole("link", { name: /^AI( 本月|$)/ }).click();
  await expect(page.getByRole("heading", { name: "AI", exact: true })).toBeVisible();
  await page.getByRole("link", { name: /AI 上限和预算/ }).click();
  await page.getByLabel("每个群每天最多识别几张照片").fill("0");
  await page.getByRole("button", { name: "保存" }).click();
  await expect(page.getByRole("alert")).toHaveText("每天上限请填 1–9999 的整数");
  await page.getByLabel("每个群每天最多识别几张照片").fill("50");
  await page.getByLabel("每月预算（美元）").fill("300");
  await page.getByRole("button", { name: "保存" }).click();
  await expect(page.getByRole("button", { name: "已保存" })).toBeVisible();
  expect(sent).toEqual([{ cap: 50, budget: 300 }]);

  // Only the pick that changed is sent. Another platform brings a model of its own.
  await page.getByRole("button", { name: "AI", exact: true }).click();
  await page.getByRole("link", { name: /AI 模型/ }).click();
  await page.getByLabel("拍照登记 首选 平台").selectOption("claude");
  await expect(page.getByLabel("拍照登记 首选 模型")).toHaveValue("claude-fable-5-2");
  await page.getByRole("button", { name: "保存" }).click();
  await expect(page.getByRole("button", { name: "已保存" })).toBeVisible();
  expect(sent[1]).toEqual({
    ai: { photo: { primary: { provider: "claude", model: "claude-fable-5-2", effort: "low" } } },
  });

  // 模型单价: every model that can be picked has its row, named already; 自动填写 fills one row only.
  const source = "https://azure.microsoft.com/en-us/pricing/details/ai-foundry-models/";
  const asked: unknown[] = [];
  await page.route("**/api/groups/settings/price-lookup", (r) => {
    asked.push(r.request().postDataJSON());
    return r.fulfill({ json: { input: 2, output: 12.5, source } });
  });
  await page.getByRole("button", { name: "AI", exact: true }).click();
  await page.getByRole("link", { name: "模型单价 1 个模型用自己填的单价" }).click();
  await expect(page.getByLabel("claude-fable-5-2 输入")).toHaveValue("8");
  await expect(page.getByLabel("gpt-5 输出")).toHaveValue("10");
  await expect(page.getByRole("button", { name: "gpt-5 自动填写" })).toHaveCount(0);
  await page.getByLabel("gpt-5 输入").fill("1.5");
  // 全部自动填写 leaves alone what was typed by hand, and says so.
  await page.getByLabel("claude-fable-5-2 输入").fill("9");
  await page.getByRole("button", { name: "全部自动填写" }).click();
  await expect(page.getByRole("status")).toHaveText("查到 1 个；手动填的没动：claude-fable-5-2");
  await expect(page.getByLabel("claude-sonnet-5-5 输出")).toHaveValue("12.5");
  await expect(page.getByRole("link", { name: "azure.microsoft.com" })).toHaveAttribute("href", source);
  expect(asked).toEqual([{ model: "claude-sonnet-5-5", provider: "azure" }]);
  await expect(page.getByLabel("claude-fable-5-2 输入")).toHaveValue("9");
  await expect(page.getByLabel("gpt-5 输入")).toHaveValue("1.5");
  // A row's own button is the way to have that one looked up all the same.
  await page.getByRole("button", { name: "claude-fable-5-2 自动填写" }).click();
  await expect(page.getByLabel("claude-fable-5-2 输入")).toHaveValue("2");
  expect(asked[1]).toEqual({ model: "claude-fable-5-2", provider: "claude" });
  await page.getByRole("button", { name: "保存" }).click();
  await expect(page.getByRole("button", { name: "已保存" })).toBeVisible();
  expect(sent[2]).toEqual({
    prices: [
      { model: "claude-fable-5-2", input: 2, output: 12.5, source },
      { model: "claude-sonnet-5-5", input: 2, output: 12.5, source },
      { model: "gpt-5", input: 1.5, output: 10 },
    ],
  });
  // Typed over, it is no longer the price that was found; and the list's price is one tap away.
  await page.getByLabel("claude-sonnet-5-5 输出").fill("11");
  await expect(page.getByRole("link", { name: "azure.microsoft.com" })).toHaveCount(1);
  await page.getByRole("button", { name: "改回公开价 $2 / $10" }).click();
  await expect(page.getByLabel("claude-sonnet-5-5 输出")).toHaveValue("10");
  await page.getByRole("button", { name: "保存" }).click();
  await expect(page.getByRole("button", { name: "已保存" })).toBeVisible();
  expect(sent[3]).toEqual({
    prices: [
      { model: "claude-fable-5-2", input: 2, output: 12.5, source },
      { model: "gpt-5", input: 1.5, output: 10 },
    ],
  });

  // 新群默认设置: what a group made from now on starts with.
  // The other two are rows of 全站管理 itself.
  await page.getByRole("button", { name: "AI", exact: true }).click();
  await page.getByRole("button", { name: "全站管理" }).click();
  await page.getByRole("link", { name: /新群默认设置/ }).click();
  await page.getByLabel("每人每场最多带几位朋友").fill("1");
  await page.getByRole("switch", { name: /比分记录/ }).check();
  await page.getByRole("button", { name: "保存" }).click();
  await expect(page.getByRole("button", { name: "已保存" })).toBeVisible();
  expect(sent[4]).toEqual({
    newGroups: { pastEventDays: 183, friendCap: 1, scoresOn: true, likeHours: 24, likePct: 15 },
  });

  // The 卡路里 Shortcut is one for every group: a new link comes with its version.
  await page.getByRole("button", { name: "全站管理" }).click();
  await page.getByRole("link", { name: "卡路里快捷指令" }).click();
  await page.getByLabel("版本号").fill("8");
  await page.getByLabel("iCloud 链接").fill("https://example.com/x");
  await page.getByRole("button", { name: "保存" }).click();
  await expect(page.getByText("请填 iCloud 快捷指令链接")).toBeVisible();
  const link = `https://www.icloud.com/shortcuts/${"ab12".repeat(8)}`;
  await page.getByLabel("iCloud 链接").fill(link);
  await page.getByRole("button", { name: "保存" }).click();
  await expect(page.getByRole("button", { name: "已保存" })).toBeVisible();
  expect(sent[5]).toEqual({ shortcut: { url: link, version: 8 } });

  const group = { slug: "sv-weekend", name: "Sunnyvale 周末羽毛球", aiCap: null as number | null, siteCap: 50 };
  await page.route("**/api/groups/all/sv-weekend", (r) =>
    r.fulfill({
      json: {
        ...group,
        ...{ role: "super", color: "#6f9a7e", createdAt: application.appliedAt, owner: "Kevin", members: 12 },
        ...{ helpers: 0, activity: "active", figures: FIGURES, application: null, stopped: null, notes: [] },
      },
    }),
  );
  await page.route("**/api/groups/all/sv-weekend/ai-cap", (r) => {
    group.aiCap = r.request().postDataJSON().cap;
    return r.fulfill({ json: { ok: true } });
  });
  await page.goto("/groups/manage/groups/sv-weekend");
  await page.getByRole("link", { name: "AI 上限 每天 50 张" }).click();
  await page.getByRole("button", { name: "关掉 AI" }).click();
  await page.getByRole("button", { name: "保存" }).click();
  await expect(page.getByRole("link", { name: "AI 上限 已关掉 AI" })).toBeVisible();
  expect(group.aiCap).toBe(0);
});

/** 加群 with an invite code (Ke Li 2026-12-26): the code's group, as /api/groups/invite/* answer. */
async function invites(page: Page, review = true) {
  const state = { opened: [] as string[], sent: null as unknown };
  await page.route("**/api/groups/invite/open", (r) => {
    const { code } = r.request().postDataJSON();
    state.opened.push(code);
    const clean = String(code)
      .replace(/[^a-z0-9]/gi, "")
      .toUpperCase();
    if (clean === "K7MP4XQ9")
      return r.fulfill({ json: { name: "SV 周末", color: "#6f9a7e", members: 28, review, mine: null } });
    if (clean === "ZZZZ2222")
      return r.fulfill({
        status: 410,
        json: { error: { code: "invite_expired", message: "这个邀请码已经过期，请向邀请你的人要一个新的" } },
      });
    return r.fulfill({
      status: 404,
      json: { error: { code: "invite_wrong", message: "邀请码不对，请核对后再试" } },
    });
  });
  await page.route("**/api/groups/invite/join", (r) => {
    state.sent = r.request().postDataJSON();
    return r.fulfill({ json: { slug: "sv-weekend", name: "SV 周末", pending: review } });
  });
  return state;
}

test("加群: only the invite code leads to a group, which is applied to on the same page", async ({ page }) => {
  await serve(page, null);
  const state = await invites(page);
  await page.goto("/groups/join");
  // 加群 is under 我的, and goes back there.
  await expect(page.getByRole("banner").getByRole("button", { name: "我的" })).toBeVisible();
  // No 群号 any more: a group is not found by its name.
  await expect(page.getByLabel("群号")).toHaveCount(0);
  await page.getByLabel("邀请码").fill("abc");
  await page.getByRole("button", { name: "下一步" }).click();
  await expect(page.getByText("邀请码是 8 位字母和数字")).toBeVisible();
  expect(state.opened).toEqual([]);
  await page.getByLabel("邀请码").fill("AAAA-2222");
  await page.getByRole("button", { name: "下一步" }).click();
  await expect(page.getByText("邀请码不对，请核对后再试")).toBeVisible();
  await page.getByLabel("邀请码").fill("zzzz 2222");
  await page.getByRole("button", { name: "下一步" }).click();
  await expect(page.getByText("这个邀请码已经过期，请向邀请你的人要一个新的")).toBeVisible();
  await page.getByLabel("邀请码").fill("k7mp-4xq9");
  await page.getByRole("button", { name: "下一步" }).click();
  await expect(page.getByText("SV 周末")).toBeVisible();
  await expect(page.getByText("28 人")).toBeVisible();
  const apply = page.getByRole("button", { name: "申请加入" });
  await expect(apply).toBeDisabled();
  await page.getByLabel("用户名").fill("Kevin");
  await page.getByLabel(/昵称/).fill("凯文");
  await apply.click();
  await expect(page.getByRole("heading", { name: "已申请加入「SV 周末」" })).toBeVisible();
  expect(state.sent).toMatchObject({ code: "k7mp-4xq9", username: "Kevin", wechatNickname: "凯文" });
});

test("a join address keeps its code while they sign in, and a group without review is joined at once", async ({
  page,
}) => {
  const state = await invites(page, false);
  // Not signed in: nothing of the group shows, only that there is an invitation.
  await page.route("**/api/auth/session", (r) => r.fulfill({ json: { signedIn: false } }));
  await page.route("**/api/groups", (r) => r.fulfill({ status: 401, json: { error: { code: "login_required" } } }));
  await page.route("**/home.json", (r) => r.fulfill({ status: 404, json: {} }));
  await page.goto("/j/K7MP-4XQ9");
  await expect(page).toHaveURL(/\/groups\/join$/);
  await expect(page.getByRole("heading", { name: "有人邀请你加入一个群" })).toBeVisible();
  await expect(page.getByText("SV 周末")).toHaveCount(0);
  expect(state.opened).toEqual([]);
  await signInLeavesFor(page, "/groups/join");
  await expect(page.getByRole("heading", { name: "有人邀请你加入一个群" })).toBeVisible();
  // Signed in, on the same tab: the code is still there and opens its group by itself.
  await page.unroute("**/api/auth/session");
  await page.unroute("**/api/groups");
  await page.unroute("**/home.json");
  await serve(page, null);
  await page.reload();
  await expect(page.getByText("SV 周末")).toBeVisible();
  await page.getByLabel("用户名").fill("Kevin");
  await page.getByLabel(/昵称/).fill("凯文");
  await page.getByRole("button", { name: "加入", exact: true }).click();
  await expect(page.getByRole("heading", { name: "你已加入「SV 周末」" })).toBeVisible();
  // Used once: the next visit of 加群 starts empty.
  await page.goto("/groups/join");
  await expect(page.getByLabel("邀请码")).toHaveValue("");
});

test("a 网站管理员 has 管理 as the super admin does, but for who is named and the record", async ({ page }) => {
  await serve(page, "admin");
  await page.goto("/groups/manage/site");
  await expect(page.getByRole("link", { name: "新群默认设置" })).toBeVisible();
  await expect(page.getByRole("link", { name: /^AI( 本月|$)/ })).toBeVisible();
  await expect(page.getByRole("link", { name: "给群主发公告" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /网站管理员和审核员/ })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "操作记录" })).toHaveCount(0);
  await page.goto("/groups/manage/reviewers");
  await expect(page.getByLabel("Google 邮箱")).toHaveCount(0);
});

test("加群 by a QR code scanned in the page: the group opens where the scanning was done", async ({ page }) => {
  await serve(page, null);
  // A camera that shows a blank picture, and a reader that makes out what the test says is in it.
  await page.addInitScript(() => {
    const seen = window as unknown as { code?: string; stopped?: boolean };
    Object.defineProperty(navigator, "mediaDevices", {
      value: {
        getUserMedia: async () => {
          const canvas = document.createElement("canvas");
          canvas.width = canvas.height = 64;
          const ctx = canvas.getContext("2d")!;
          const paint = setInterval(() => ctx.fillRect(0, 0, 64, Math.random() * 64), 50);
          const stream = canvas.captureStream(20);
          const [track] = stream.getTracks();
          const stop = track!.stop.bind(track);
          track!.stop = () => {
            seen.stopped = true;
            clearInterval(paint);
            stop();
          };
          return stream;
        },
      },
    });
    (window as unknown as { BarcodeDetector: unknown }).BarcodeDetector = class {
      async detect() {
        return seen.code ? [{ rawValue: seen.code }] : [];
      }
    };
  });
  await page.route("**/g/sv-weekend/e/26-1105", (r) => r.fulfill({ contentType: "text/html", body: "the event" }));
  const state = await invites(page);
  await page.goto("/groups/join");
  await page.getByRole("button", { name: "扫二维码" }).click();
  await expect(page.getByText("对准邀请二维码或活动的二维码。")).toBeVisible();
  await page.evaluate(() => {
    (window as unknown as { code: string }).code = "https://elsewhere.example/j/K7MP-4XQ9";
  });
  await expect(page.getByRole("alert")).toContainText("这不是这里的二维码");
  // An invitation's code is the join address with the code: it goes into the form as if typed.
  await page.evaluate(() => {
    (window as unknown as { code: string }).code = `${location.origin}/j/K7MP-4XQ9`;
  });
  await expect(page.getByRole("button", { name: "申请加入" })).toBeVisible();
  expect(state.opened).toEqual(["K7MP4XQ9"]);
  await page.goto("/groups/join");
  await page.getByRole("button", { name: "扫二维码" }).click();
  await page.evaluate(() => {
    (window as unknown as { code: string }).code = "https://elsewhere.example/g/sv-weekend/";
  });
  await expect(page.getByRole("alert")).toContainText("这不是这里的二维码");
  await page.getByRole("button", { name: "不扫了" }).click();
  // The camera is let go of.
  await expect.poll(() => page.evaluate(() => (window as unknown as { stopped?: boolean }).stopped)).toBe(true);
  await page.getByRole("button", { name: "扫二维码" }).click();
  await page.evaluate(() => {
    (window as unknown as { code: string }).code = `${location.origin}/g/sv-weekend/e/26-1105`;
  });
  await expect(page).toHaveURL(/\/g\/sv-weekend\/e\/26-1105$/);
});

test("加群: without a camera the page says so and the invite code still works", async ({ page }) => {
  await serve(page, null);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "mediaDevices", {
      value: { getUserMedia: () => Promise.reject(new DOMException("no", "NotAllowedError")) },
    });
  });
  await page.goto("/groups/join");
  await page.getByRole("button", { name: "扫二维码" }).click();
  await expect(page.getByRole("alert")).toContainText("用不了相机");
  await expect(page.getByLabel("邀请码")).toBeVisible();
});

test("someone who runs one group and nothing else goes from 管理 straight into that group's 管理", async ({ page }) => {
  await serve(page, null);
  await page.goto("/groups");
  await page.locator("nav.app-tabs").getByRole("link", { name: "管理", exact: true }).click();
  // A list of one row was only a step in the way (Ke Li 2026-12-28).
  await expect(page).toHaveURL(/\/g\/jay\/admin\/google$/);
});

test("someone who runs two groups has 管理 with both and nothing of the whole site", async ({ page }) => {
  await serve(page, null);
  const group = (slug: string, name: string, role: string) => ({ slug, name, color: "#6d8fb0", pending: false, role });
  await page.route("**/api/groups", (r) =>
    r.fulfill({
      json: {
        email: "kevin@example.com",
        role: null,
        rally: false,
        groups: [group("jay", "SBBC 羽毛球", "owner"), group("sv-weekend", "Sunnyvale 周末羽毛球", "admin")],
        manages: true,
        application: null,
        waiting: 0,
      },
    }),
  );
  await page.goto("/groups");
  await page.locator("nav.app-tabs").getByRole("link", { name: "管理", exact: true }).click();
  await expect(page.getByRole("heading", { name: "我管理的群" })).toBeVisible();
  await expect(page.getByRole("link", { name: /SBBC 羽毛球/ })).toHaveAttribute("href", "/g/jay/admin/google");
  // What waits in each group shows before going in: two applications here.
  await expect(page.getByRole("link", { name: /SBBC 羽毛球/ })).toContainText("群主 · 2 人待审核");
  await expect(page.getByRole("link", { name: /Sunnyvale 周末羽毛球/ })).toContainText("管理员");
  await expect(page.getByText("全站管理")).toHaveCount(0);
});

test("外观 chosen on Rally's page is the look of 管理 and of every group", async ({ page }) => {
  await serve(page, null, true);
  await page.goto("/groups/looks");
  await expect(page.getByRole("button", { name: "我的", exact: true })).toBeVisible();
  await page.getByRole("radio", { name: "电光蓝" }).click();
  await page.getByRole("button", { name: "深色" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-accent", "blue");
  await expect(page.locator("html")).toHaveAttribute("data-mode", "dark");
  // Kept once for the whole website, not per group.
  expect(await page.evaluate(() => [localStorage.getItem("my-theme"), localStorage.getItem("my-mode")])).toEqual([
    "court-blue",
    "dark",
  ]);
  // The groups' own tab bar, on every page that is Rally's.
  await page.goto("/groups/join");
  await expect(page.locator("nav.app-tabs a")).toHaveText(["活动", "排行榜", "我的", "管理"]);
  await expect(page.locator("html")).toHaveAttribute("data-accent", "blue");
});

test("我的 has no 群的颜色: a group's tag colour is its Owner's to set, one's own is only the 外观 (Ke Li 2026-12-28)", async ({
  page,
}) => {
  await serve(page, null, true);
  await page.goto("/groups/me");
  await expect(page.getByText("外观").first()).toBeVisible();
  await expect(page.getByText("群的颜色")).toHaveCount(0);
});

test("推送通知 under Rally's 我的: on for every group at once, then off for one of them", async ({ page }) => {
  await serve(page, null, true);
  // A browser that gives notifications, with one subscription for the website.
  await page.addInitScript(() => {
    const sub = {
      endpoint: "https://fcm.googleapis.com/fcm/send/this-browser",
      options: { applicationServerKey: null },
      toJSON: () => ({
        endpoint: "https://fcm.googleapis.com/fcm/send/this-browser",
        keys: { p256dh: "p", auth: "a" },
      }),
      unsubscribe: async () => {
        has = false;
        return true;
      },
    };
    let has = false;
    const reg = {
      active: { state: "activated" },
      pushManager: {
        getSubscription: async () => (has ? sub : null),
        subscribe: async () => {
          has = true;
          return sub;
        },
      },
    };
    Object.defineProperty(window, "Notification", {
      value: { permission: "default", requestPermission: async () => "granted" },
    });
    Object.defineProperty(navigator, "serviceWorker", {
      value: { register: async () => reg, getRegistration: async () => reg },
    });
    if (!("PushManager" in window)) Object.defineProperty(window, "PushManager", { value: {} });
  });
  const on: Record<string, boolean> = { "bay-smash": false, "wed-night": false };
  const asked: unknown[] = [];
  const kindsOff = new Set<string>();
  await page.route("**/api/groups/push", (r) => {
    const body = r.request().postDataJSON() as {
      endpoint?: string;
      set?: { slug?: string; on: boolean };
      kind?: { slug: string; kind: string; on: boolean };
    };
    asked.push(body);
    if (body.kind?.slug === "bay-smash") {
      if (body.kind.on) kindsOff.delete(body.kind.kind);
      else kindsOff.add(body.kind.kind);
    }
    if (body.set)
      for (const slug of Object.keys(on)) if (!body.set.slug || body.set.slug === slug) on[slug] = body.set.on;
    return r.fulfill({
      json: {
        publicKey: "BK",
        groups: [
          {
            slug: "bay-smash",
            name: "湾区扣杀",
            memberId: "m1",
            on: !!body.endpoint && on["bay-smash"],
            // An admin there.
            kinds: ["event", "start", "bill", "roster", "deadline", "settle", "money", "join"].map((id) => ({
              id,
              on: !kindsOff.has(id),
            })),
          },
          {
            slug: "wed-night",
            name: "周三夜场",
            memberId: "m2",
            on: !!body.endpoint && on["wed-night"],
            kinds: ["event", "start", "bill", "roster"].map((id) => ({ id, on: true })),
          },
        ],
      },
    });
  });
  // 群组 offers it once for the whole website (a group's own page no longer asks).
  await page.goto("/groups");
  const offer = page.getByText("开启推送，新活动开始报名、账单出来时第一时间知道。");
  await expect(offer).toBeVisible();
  await page.getByRole("button", { name: "开启推送" }).click();
  await expect(offer).toBeHidden();
  expect(asked.at(-1)).toMatchObject({ endpoint: /this-browser/, set: { on: true }, welcome: true });
  on["bay-smash"] = on["wed-night"] = false;
  await page.goto("/groups/push");
  const all = page.getByRole("switch", { name: /打开推送通知/ });
  await expect(all).not.toBeChecked();
  await expect(page.getByRole("switch", { name: "湾区扣杀" })).toHaveCount(0);
  await all.click();
  await expect(all).toBeChecked();
  await expect(page.getByRole("switch", { name: "湾区扣杀" })).toBeChecked();
  expect(asked.at(-1)).toMatchObject({ endpoint: /this-browser/, set: { on: true }, welcome: true });
  // Each group's own page then knows it is on here, and for whom.
  expect(
    await page.evaluate(async () => (await (await caches.open("push")).match("/g/wed-night/push-member"))?.text()),
  ).toBe("m2");
  // 接收哪些通知, group by group: closed until tapped, then a switch per kind of one's role there.
  const kinds = page.getByRole("button", { name: /接收哪些通知/ });
  await expect(kinds).toHaveCount(2);
  await expect(kinds.first()).toContainText("全部都收");
  await expect(page.getByRole("switch", { name: /入群申请/ })).toHaveCount(0);
  await kinds.first().click();
  await expect(page.getByRole("switch", { name: /入群申请/ })).toBeChecked();
  await page.getByRole("switch", { name: /新活动/ }).click();
  await expect(page.getByRole("switch", { name: /新活动/ })).not.toBeChecked();
  expect(asked.at(-1)).toMatchObject({ kind: { slug: "bay-smash", kind: "event", on: false } });
  await expect(kinds.first()).toContainText("关了 1 类");
  if (process.env.PUSH_SHOTS) {
    await page.setViewportSize({ width: 390, height: 1560 });
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${process.env.PUSH_SHOTS}/rally-open.png` });
  }
  await kinds.first().click();
  await expect(page.getByRole("switch", { name: /入群申请/ })).toHaveCount(0);
  if (process.env.PUSH_SHOTS) {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${process.env.PUSH_SHOTS}/rally-closed.png` });
  }
  // One group off: the others stay, and that group's page won't turn it on again by itself.
  await page.getByRole("switch", { name: "周三夜场" }).click();
  await expect(page.getByRole("switch", { name: "周三夜场" })).not.toBeChecked();
  await expect(page.getByRole("switch", { name: "湾区扣杀" })).toBeChecked();
  expect(asked.at(-1)).toMatchObject({ set: { slug: "wed-night", on: false } });
  expect(await page.evaluate(() => localStorage.getItem("/g/wed-night:push-off"))).toBe("1");
  // All off.
  await all.click();
  await expect(all).not.toBeChecked();
  expect(asked.at(-1)).toMatchObject({ set: { on: false } });
});

test("推送通知 refused on an Android phone: says where to allow it, and looks again by itself", async ({ page }) => {
  await serve(page, null, true);
  await page.addInitScript(() => {
    const w = window as unknown as { allowed: string };
    w.allowed = "denied";
    Object.defineProperty(window, "Notification", {
      value: {
        get permission() {
          return w.allowed;
        },
      },
    });
    Object.defineProperty(navigator, "serviceWorker", { value: { getRegistration: async () => undefined } });
    if (!("PushManager" in window)) Object.defineProperty(window, "PushManager", { value: {} });
    const ua = sessionStorage.getItem("ua") ?? "Chrome/143.0.0.0 Mobile";
    Object.defineProperty(navigator, "userAgent", { get: () => `Mozilla/5.0 (Linux; Android 10; K) ${ua}` });
    const real = window.matchMedia.bind(window);
    window.matchMedia = (q: string) =>
      q.includes("display-mode: standalone") && sessionStorage.getItem("installed")
        ? ({ ...real(q), matches: true, addEventListener() {}, removeEventListener() {} } as MediaQueryList)
        : real(q);
  });
  let groups: object[] = [{ slug: "bay-smash", name: "湾区扣杀", memberId: "m1", on: false }];
  await page.route("**/api/groups/push", (r) => r.fulfill({ json: { publicKey: "BK", groups } }));
  const all = page.getByRole("switch", { name: /打开推送通知/ });
  const join = page.getByText("加入一个群以后，就可以在这里打开它的推送。");

  // In Chrome, already in a group: not told to join one.
  const told = page.waitForResponse("**/api/groups/push");
  await page.goto("/groups/push");
  await expect(page.getByText("点网址左边的图标 › 权限 › 通知")).toBeVisible();
  await expect(all).toBeDisabled();
  await told;
  await expect(join).toHaveCount(0);
  // Samsung's own browser keeps it elsewhere.
  await page.evaluate(() => sessionStorage.setItem("ua", "SamsungBrowser/29.0 Chrome/136.0.0.0 Mobile"));
  await page.reload();
  await expect(page.getByText("找到「通知」，允许 localhost:8788")).toBeVisible();
  // Added to the home screen: the phone's own settings.
  await page.evaluate(() => sessionStorage.setItem("installed", "1"));
  await page.reload();
  const app = page.getByText("长按桌面上的图标 › 应用信息 › 通知");
  await expect(app).toBeVisible();
  if (process.env.PUSH_SHOTS) await page.screenshot({ path: `${process.env.PUSH_SHOTS}/denied-app.png` });
  // Allowed since: no reload needed.
  await page.evaluate(() => {
    (window as unknown as { allowed: string }).allowed = "default";
  });
  await expect(app).toHaveCount(0);
  await expect(all).toBeEnabled();
  // In no group: told so, and nothing to turn on yet.
  groups = [];
  await page.reload();
  await expect(join).toBeVisible();
  await page.evaluate(() => {
    (window as unknown as { allowed: string }).allowed = "default";
  });
  await expect(app).toHaveCount(0);
  await expect(all).toBeDisabled();
  await expect(join).toBeVisible();
});

test("外观 goes with the account: the newer pick holds, here or on another phone", async ({ page }) => {
  await serve(page, null, true);
  let kept: { theme: string | null; mode: string; at: number } | null = { theme: "aurora-mint", mode: "dark", at: 5 };
  await page.route("**/api/groups/look", (r) => {
    if (r.request().method() === "POST") kept = r.request().postDataJSON();
    return r.fulfill({ json: { look: kept } });
  });
  // A new phone: the look picked elsewhere arrives by itself (one from before these schemes, as its nearest).
  await page.goto("/groups/looks");
  await expect(page.locator("html")).toHaveAttribute("data-accent", "teal");
  await expect(page.locator("html")).toHaveAttribute("data-mode", "dark");
  // A pick here goes to the account, with its time.
  await page.getByRole("button", { name: "浅色" }).click();
  await expect.poll(() => kept).toMatchObject({ theme: "court-teal", mode: "light" });
  expect(kept!.at).toBeGreaterThan(5);
  // An older one on the account doesn't take it back; this phone's is sent again instead.
  const mine = kept!.at;
  kept = { theme: "court-coral", mode: "dark", at: 6 };
  await page.reload();
  await expect.poll(() => kept).toMatchObject({ theme: "court-teal", mode: "light", at: mine });
  await expect(page.locator("html")).toHaveAttribute("data-mode", "light");
  // 导航栏透明度 is gone (2026-12-31): the bar has been one frosted glass since 2026-12-17 and the choice changed nothing.
  await expect(page.getByText("导航栏透明度")).toHaveCount(0);
});

/**
 * Ke Li 2026-12-24: in the app 「我的群」 is these same pages, in place of the tiles the app drew. No
 * browser is signed in to Rally there, so the groups are asked for with the app's pass; a group is
 * entered, and one added, through the app's first page.
 */
test("in the app Rally's pages ask with the app's pass, and a group opens through the app's first page", async ({
  page,
}) => {
  await serve(page, null, true);
  await page.addInitScript(() => {
    const kept: Record<string, string> = { "app-pass": "p", "app-account": '{"provider":"google","email":"k@x.co"}' };
    Object.assign(window, {
      prefs: kept,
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
          // The phone's scanner: something that is no group's code, an event's of a group here, and a code
          // from before its group moved here.
          CapacitorBarcodeScanner: {
            scans: [
              "https://example.com/",
              `${location.origin}/g/early-birds/e/26-1105`,
              "https://jaysbadminton.llmat.dev/e/26-1105",
            ],
            async scanBarcode() {
              // Counted across pages: each scan that finds a group leaves this one.
              const n = Number(sessionStorage.getItem("scans") ?? 0);
              sessionStorage.setItem("scans", String(n + 1));
              return { ScanResult: this.scans[n] };
            },
          },
        },
      },
    });
  });
  const asked: (string | null)[] = [];
  let rally = 0;
  await page.route("**/home.json", (r) => {
    rally++;
    return r.fulfill({ status: 401, json: {} });
  });
  await page.route("**/api/app/home", async (r) => {
    asked.push(await r.request().headerValue("authorization"));
    return r.fulfill({
      json: {
        pass: "p2",
        groups: [
          {
            name: "早鸟",
            color: "#6d8fb0",
            home: "https://sbbc.example.com",
            member: { name: "Kevin", pending: false, role: "member", unpaidCents: 0 },
            events: [],
          },
        ],
      },
    });
  });
  const left: string[] = [];
  await page.route("https://localhost/**", (r) => {
    left.push(r.request().url());
    return r.fulfill({ contentType: "text/html", body: "the app's first page" });
  });
  await page.goto("/groups");
  await expect(page.getByText("最近没有活动。")).toBeVisible();
  expect(asked).toEqual(["Bearer p"]);
  expect(rally).toBe(0);
  // The pass is renewed with the answer.
  expect(await page.evaluate(() => (window as unknown as { prefs: Record<string, string> }).prefs["app-pass"])).toBe(
    "p2",
  );
  // 我的 has 推送通知 in the app too (Ke Li 2026-12-29): which groups, and which kinds of push from each.
  await page.locator("nav.app-tabs").getByRole("link", { name: "我的", exact: true }).click();
  await expect(page.getByRole("link", { name: /外观/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /推送通知/ })).toHaveAttribute("href", "/groups/push");
  await expect(page.getByRole("link", { name: /早鸟/ }).first()).toBeVisible();
  // 加群 is the website's page in the app too (Ke Li 2026-12-25), and 扫二维码 on it is the phone's scanner.
  const invited = await invites(page);
  await page.getByRole("link", { name: "加群" }).click();
  await expect(page).toHaveURL(/\/groups\/join$/);
  await page.getByRole("button", { name: "扫二维码" }).click();
  await expect(page.getByRole("alert")).toContainText("这不是这里的二维码");
  await expect(page.locator("video")).toHaveCount(0);
  const origin = new URL(page.url()).origin;
  const through = (group: string, path: string) =>
    `https://localhost/?enter=${encodeURIComponent(group)}&path=${encodeURIComponent(path)}`;
  await page.getByRole("button", { name: "扫二维码" }).click();
  await expect(page).toHaveURL(through(`${origin}/g/early-birds`, "/e/26-1105"));
  // A code from before its group moved here is the app's first page's to place.
  await page.goto("/groups/join");
  await page.getByRole("button", { name: "扫二维码" }).click();
  await expect(page).toHaveURL(through("https://jaysbadminton.llmat.dev/e/26-1105", ""));
  // An invite code typed in the app is asked with the app's pass and joined on this page.
  await page.goto("/groups/join");
  await page.getByLabel("邀请码").fill("K7MP-4XQ9");
  await page.getByRole("button", { name: "下一步" }).click();
  await expect(page.getByRole("button", { name: "申请加入" })).toBeVisible();
  expect(invited.opened).toEqual(["K7MP-4XQ9"]);
  expect(left).toHaveLength(2);
});

/**
 * Ke Li 2026-12-25: the app has no sign-in page of its own. Not signed in, it opens this page, whose
 * buttons are the phone's own Apple and Google sheets; the 总入口 gives the app its pass for the token,
 * and the app's first page goes on from there.
 */
test("in the app, signing in is this website's page with the phone's Apple and Google sheets", async ({ page }) => {
  await serve(page, null, true);
  await page.route("**/api/groups", (r) => r.fulfill({ status: 401, json: { error: { code: "login_required" } } }));
  await page.addInitScript(() => {
    const kept: Record<string, string> = { "app-config": '{"googleIosClientId":"g"}' };
    const asked: unknown[] = [];
    Object.assign(window, {
      prefs: kept,
      asked,
      Capacitor: {
        isNativePlatform: () => true,
        getPlatform: () => "ios",
        Plugins: {
          Preferences: {
            get: async ({ key }: { key: string }) => ({ value: kept[key] ?? null }),
            set: async ({ key, value }: { key: string; value: string }) => {
              kept[key] = value;
            },
            remove: async ({ key }: { key: string }) => void delete kept[key],
          },
          SocialLogin: {
            initialize: async () => {},
            login: async (o: { provider: string }) => {
              asked.push(o.provider);
              // The first sheet is closed without signing in.
              return asked.length === 1 ? {} : { result: { idToken: "token", authorizationCode: "code" } };
            },
          },
        },
      },
    });
  });
  const sent: unknown[] = [];
  await page.route("**/api/app/signin", (r) => {
    sent.push(r.request().postDataJSON());
    return sent.length === 1
      ? r.fulfill({ status: 400, json: { error: "apple_email_required" } })
      : r.fulfill({ json: { pass: "p1", account: { provider: "apple", email: "k@x.co" } } });
  });
  await page.route("capacitor://localhost/**", (r) => r.fulfill({ contentType: "text/html", body: "first page" }));
  await page.goto("/groups");
  // Apple first, and as large as Google (App Review 4.8); no Google web sign-in, which can't open in an app.
  const buttons = page.locator(".app-sign-in button");
  await expect(buttons).toHaveText(["通过 Apple 登录", "使用 Google 登录"]);
  await expect(page.getByRole("link", { name: "用 Google 登录" })).toHaveCount(0);
  await buttons.first().click();
  await expect(page.getByRole("alert")).toHaveText("登录没有完成，可以再试一次。");
  await buttons.first().click();
  await expect(page.getByRole("alert")).toHaveText("请在 Apple 登录时选择分享或隐藏邮箱，不要取消邮箱。");
  const left = page.waitForRequest("capacitor://localhost/").catch(() => null);
  await buttons.first().click();
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { prefs: Record<string, string> }).prefs["app-pass"]))
    .toBe("p1");
  expect(sent).toEqual([
    { provider: "apple", token: "token" },
    { provider: "apple", token: "token" },
  ]);
  const prefs = await page.evaluate(() => (window as unknown as { prefs: Record<string, string> }).prefs);
  expect(JSON.parse(prefs["app-account"]!)).toEqual({ provider: "apple", email: "k@x.co" });
  expect(JSON.parse(prefs["apple-code"]!).code).toBe("code");
  await left;
});

test("a site that didn't answer is said so, not shown as having no groups; trying again brings them", async ({
  page,
}) => {
  // A week before the event: it is a row of the list (on its day it is a large card).
  await page.clock.setFixedTime(new Date("2026-12-20T18:00:00Z"));
  await serve(page, null, true);
  let down = true;
  await page.route("**/api/groups/home", async (r) => {
    if (down) return r.fulfill({ json: { groups: [], partial: true } });
    return r.fallback();
  });
  await page.goto("/groups");
  await expect(page.getByText("有的群暂时读不到，下面可能不全。")).toBeVisible();
  await expect(page.getByText("还没有找到你加入的群")).toHaveCount(0);
  await page.locator("nav.app-tabs").getByRole("link", { name: "活动" }).click();
  await expect(page.getByText("有的群暂时读不到，下面可能不全。")).toBeVisible();
  await expect(page.getByText("最近没有活动。")).toHaveCount(0);
  // The tab shows what it had at once and asks again behind it: that answer must be in before the
  // site comes back, or it brings the groups by itself and 再试一次 is gone before it is pressed.
  await page.waitForLoadState("networkidle");
  down = false;
  await page.getByRole("button", { name: "再试一次" }).click();
  await expect(page.getByRole("link", { name: /12\/28.*SBBC 羽毛球/ })).toBeVisible();
  await expect(page.getByText("有的群暂时读不到，下面可能不全。")).toHaveCount(0);
});

test("我的 › 退出所有设备 asks first, then ends Rally's sign-in and this website's, everywhere", async ({ page }) => {
  await serve(page, null, true);
  const asked: string[] = [];
  await page.route("**/logout?**", (r) => {
    asked.push(`${r.request().method()} ${new URL(r.request().url()).pathname}${new URL(r.request().url()).search}`);
    return r.fulfill({ json: { ok: true } });
  });
  await page.route("**/api/auth/logout", (r) => {
    asked.push(`${r.request().method()} /api/auth/logout ${r.request().postData()}`);
    return r.fulfill({ json: { ok: true } });
  });
  await page.goto("/groups/me");
  await page.getByRole("button", { name: "退出所有设备" }).click();
  const dialog = page.getByRole("alertdialog").or(page.getByRole("dialog"));
  await expect(dialog).toContainText("在所有设备上退出登录？");
  // Not yet: nothing was asked of the server.
  expect(asked).toEqual([]);
  await dialog.getByRole("button", { name: "确定" }).click();
  await expect.poll(() => asked).toEqual(["POST /logout?own=1&all=1", 'POST /api/auth/logout {"everywhere":true}']);
});

test("我的 › 退出登录 that failed says why in the page's language", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("lang", "en"));
  await serve(page, null, true);
  await page.route("**/logout?**", (r) => r.abort());
  await page.route("**/api/auth/logout", (r) => r.abort());
  await page.goto("/groups/me");
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Network error");
});

test("我的 › 删除账号 says what goes, asks once more, then deletes the whole account and signs out everywhere", async ({
  page,
}) => {
  await serve(page, null, true);
  const asked: string[] = [];
  let refuse = true;
  await page.route("**/api/groups/account/delete", (r) => {
    asked.push(`delete ${r.request().postData()}`);
    return refuse
      ? r.fulfill({ status: 409, json: { error: { code: "group_refuses", message: "周三夜场: 你还有 $5.00 没付清" } } })
      : r.fulfill({ json: { ok: true } });
  });
  await page.route("**/logout?**", (r) => {
    asked.push(`POST ${new URL(r.request().url()).search}`);
    return r.fulfill({ json: { ok: true } });
  });
  await page.route("**/api/auth/logout", (r) => {
    asked.push(`logout ${r.request().postData()}`);
    return r.fulfill({ json: { ok: true } });
  });
  await page.goto("/groups/me");
  await page.getByRole("button", { name: "删除账号" }).click();
  const panel = page.getByRole("dialog", { name: "删除账号" });
  await expect(panel).toContainText("你在每个群里的登录、名字、头像");
  const confirm = page.getByRole("alertdialog").or(page.getByRole("dialog").filter({ hasText: "确定删除账号？" }));
  // A group that still needs them is named, and nothing is signed out.
  await panel.getByRole("button", { name: "删除账号" }).click();
  expect(asked).toEqual([]);
  await confirm.getByRole("button", { name: "确定" }).click();
  await expect(panel).toContainText("周三夜场: 你还有 $5.00 没付清");
  expect(asked).toEqual(['delete {"confirm":true}']);
  refuse = false;
  await panel.getByRole("button", { name: "删除账号" }).click();
  await confirm.getByRole("button", { name: "确定" }).click();
  await expect
    .poll(() => asked.slice(1))
    .toEqual(['delete {"confirm":true}', "POST ?own=1&all=1", 'logout {"everywhere":true}']);
});

test("管理 › 健康 says what the check of all groups found, names the group, and checks again", async ({ page }) => {
  await serve(page, "super");
  const health = {
    on: true,
    check: {
      at: "2026-12-24T13:23:00Z",
      checked: 5,
      more: false,
      total: 1,
      sizes: {
        directory: { raw: 9_400_000, bytes: 2_100_000 },
        biggest: { group: "sv-weekend", name: application.groupName, raw: 620_000, bytes: 90_000 },
        big: 8_000_000,
      },
      problems: [
        {
          what: "backup",
          detail: "the last weekly backup is from 2026-12-10",
          where: "group",
          slug: "sv-weekend",
          name: application.groupName,
        },
      ],
    },
    photos: { at: "2026-12-24T13:15:00Z", rows: 12, files: 9, added: 0, removed: 0, missing: 3, kept: 5, lost: 0 },
    copies: { at: "2026-12-24T13:00:00Z", groups: 5, copies: 31, waiting: 4, alone: 2, taken: 0 },
    drills: {
      last: "2026-12-21T11:41:00Z",
      done: 4,
      groups: 5,
      failed: [{ at: "2026-12-21T11:41:00Z", where: "directory", slug: null, name: null }],
    },
  };
  let checks = 0;
  await page.route("**/api/groups/health", (r) => r.fulfill({ json: health }));
  await page.route("**/api/groups/health/check", (r) => {
    checks++;
    health.check = { ...health.check, total: 0, problems: [] };
    return r.fulfill({ json: health });
  });
  await page.goto("/groups/manage/site");
  await page.getByRole("link", { name: "健康" }).click();
  await expect(page.getByText("12/24 05:23 检查了 4 个群和群目录。")).toBeVisible();
  const row = page.getByRole("link", { name: new RegExp(application.groupName) });
  await expect(row).toContainText("每周备份没有按时做");
  await expect(row).toHaveAttribute("href", "/groups/manage/groups/sv-weekend");
  // 备份大小: the directory's and the biggest group's, the rows as text and the packed file.
  await expect(page.getByText("一份备份超过 8.0 MB 时上面的检查会提醒；到 16.0 MB 左右")).toBeVisible();
  await expect(page.locator(".set-row", { hasText: "9.4 MB（压缩后 2.1 MB）" })).toContainText("群目录");
  await expect(page.locator(".set-row", { hasText: "最大的群" })).toContainText("0.6 MB（压缩后 0.09 MB）");
  // 头像照片: as many files as rows, or the row says how many are still to be copied.
  await expect(page.locator(".set-row", { hasText: "12 张" })).toContainText("其中 5 张的照片还存在数据库里");
  await expect(page.locator(".set-row", { hasText: "文件存储里" })).toContainText("还有 3 张没存过去");
  // The copies groups still keep, and how many of them still stand for someone's 头像.
  await expect(page.locator(".set-row", { hasText: "各群数据库里的旧副本" })).toContainText("31 张");
  await expect(page.locator(".set-row", { hasText: "各群数据库里的旧副本" })).toContainText(
    "其中 4 张账号还没接手，2 张的成员没有绑定账号",
  );
  await expect(page.locator(".set-row", { hasText: "4 / 5" })).toContainText("群目录加上 4 个群，一共 5 份备份");
  await expect(page.locator(".set-label", { hasText: "的演练没有成功" })).toContainText("群目录");
  await page.getByRole("button", { name: "现在检查" }).click();
  await expect(page.getByText("都正常")).toBeVisible();
  expect(checks).toBe(1);
});

test("我的 › 问题反馈 shows the device's own words before sending, and sends none of them with the switch off", async ({
  page,
}) => {
  await serve(page, null);
  const sent: { text: string; device: string; screenshots: string[] }[] = [];
  await page.route("**/api/groups/feedback", (r) => {
    sent.push(r.request().postDataJSON());
    return r.fulfill({ json: { ok: true } });
  });
  await page.goto("/groups/me");
  await page.getByRole("button", { name: "问题反馈" }).click();
  const panel = page.getByRole("dialog", { name: "问题反馈" });
  await expect(panel.getByText("kevin@example.com")).toBeVisible();
  const device = panel.locator(".fb-device");
  // What the 设备信息 page shows (public/device.js): one list for both.
  await expect(device).toContainText(/^User-Agent: Mozilla[\s\S]*Screen: 390x844 @2/);
  const send = panel.getByRole("button", { name: "发送" });
  await expect(send).toBeDisabled();
  await panel.getByLabel("哪里有问题？").fill("活动页是空白的");
  // Screenshots, if they add any: shrunk to JPEGs on the page and shown before they are sent, four at most.
  const png = await page.evaluate(async () => {
    const c = document.createElement("canvas");
    c.width = 300;
    c.height = 600;
    const g = c.getContext("2d")!;
    g.fillStyle = "#6d8fb0";
    g.fillRect(0, 0, 300, 600);
    return c.toDataURL("image/png").split(",")[1]!;
  });
  const file = (name: string) => ({ name, mimeType: "image/png", buffer: Buffer.from(png, "base64") });
  await panel.getByLabel("添加截图").setInputFiles(["1.png", "2.png", "3.png"].map(file));
  await expect(panel.getByRole("img", { name: /^截图 \d$/ })).toHaveCount(3);
  await panel.getByRole("button", { name: "去掉截图 3" }).click();
  await expect(panel.getByRole("img", { name: /^截图 \d$/ })).toHaveCount(2);
  // More than an email takes: the first few stay, and there is no adding another.
  await panel.getByLabel("添加截图").setInputFiles(["3.png", "4.png", "5.png"].map(file));
  await expect(panel.getByRole("img", { name: /^截图 \d$/ })).toHaveCount(4);
  await expect(panel.getByLabel("添加截图")).toHaveCount(0);
  if (process.env.FEEDBACK_SHOTS) {
    await page.waitForTimeout(600); // the panel slides in
    await page.screenshot({ path: `${process.env.FEEDBACK_SHOTS}/form.png` });
    await send.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${process.env.FEEDBACK_SHOTS}/form-shot.png` });
  }
  await send.click();
  await expect(panel.getByText("已经发出去了")).toBeVisible();
  expect(sent[0]?.text).toBe("活动页是空白的");
  expect(sent[0]?.device).toMatch(/^User-Agent: Mozilla/);
  expect(sent[0]?.screenshots).toHaveLength(4);
  expect(sent[0]?.screenshots[0]).toMatch(/^\/9j\//);
  await panel.getByRole("button", { name: "好" }).click();

  await page.getByRole("button", { name: "问题反馈" }).click();
  await panel.getByRole("switch", { name: "附上设备信息" }).uncheck();
  await expect(device).toHaveCount(0);
  await panel.getByLabel("哪里有问题？").fill("报名按钮没反应");
  if (process.env.FEEDBACK_SHOTS) await page.screenshot({ path: `${process.env.FEEDBACK_SHOTS}/form-off.png` });
  await send.click();
  await expect(panel.getByText("已经发出去了")).toBeVisible();
  expect(sent[1]).toEqual({ text: "报名按钮没反应", device: "", screenshots: [] });
});

test("管理 › 系统和浏览器 adds up the kinds of browser, and 设备信息 is a page anyone can copy from", async ({
  page,
  context,
}) => {
  await serve(page, "super");
  await page.route("**/api/groups/devices", (r) =>
    r.fulfill({
      json: {
        days: 30,
        total: 40,
        kinds: [
          { os: "iOS", browser: "Safari", version: "18", n: 20, lost: 1 },
          { os: "Android", browser: "Chrome", version: "124", n: 10, lost: 0 },
          { os: "iOS", browser: "WebView", version: "17", n: 6, lost: 0 },
          { os: "Android", browser: "WeChat", version: "116", n: 3, lost: 3 },
          { os: "other", browser: "other", version: "", n: 1, lost: 0 },
        ],
      },
    }),
  );
  await page.goto("/groups/manage/site");
  await page.getByRole("link", { name: "系统和浏览器" }).click();
  await expect(page.getByText("最近 30 天打开过网站的浏览器")).toBeVisible();
  const row = (label: string) => page.locator(".set-list > *", { hasText: label });
  await expect(row("iOS").first()).toContainText("26 · 65%");
  await expect(row("iOS 18 · Safari")).toContainText("20 · 50%");
  await expect(row("Android · Chrome 124")).toContainText("10 · 25%");
  await expect(row("iOS 17 · App 内")).toContainText("6 · 15%");
  // Opened and never started: said under the row, and in red where it is most of them.
  await expect(row("iOS 18 · Safari")).toContainText("其中 1 次没跑起来");
  await expect(row("iOS 18 · Safari").locator(".set-row")).not.toHaveClass(/bad/);
  await expect(row("Android · 微信 116")).toContainText("其中 3 次没跑起来");
  await expect(row("Android · 微信 116").locator(".set-row")).toHaveClass(/bad/);
  await expect(row("Android · 微信 116")).toContainText("3 · 8%");
  await expect(row("未识别")).toHaveCount(2);
  if (process.env.DEVICE_SHOTS) await page.screenshot({ path: `${process.env.DEVICE_SHOTS}/manage.png` });

  // The page of its own: this browser's words, and a button that copies them.
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/device");
  await expect(page.getByRole("heading", { name: "设备信息" })).toBeVisible();
  const info = page.locator("#info");
  await expect(info).toHaveValue(/^User-Agent: Mozilla.*\nScreen: 390x844 @2/);
  await page.getByRole("button", { name: "复制" }).click();
  await expect(page.getByRole("button", { name: "已复制" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(await info.inputValue());
  if (process.env.DEVICE_SHOTS) await page.screenshot({ path: `${process.env.DEVICE_SHOTS}/device.png` });
  await page.goto("/device?lang=en");
  await expect(page.getByRole("button", { name: "Copy" })).toBeVisible();
});

test("in the new look Rally opens on 活动 with the next event large, and 我的 holds the account and the groups", async ({
  page,
}) => {
  await serve(page, null, true);
  await page.route("**/api/groups/avatar", (r) =>
    r.fulfill({ json: { avatar: null, avatarMode: "google", googlePicture: false } }),
  );
  // The day of the event: it is today's, so it is the large card, and not in the list again.
  await page.clock.setFixedTime(new Date("2026-12-28T18:00:00Z"));
  await page.goto("/groups");
  // /groups is 活动: today's event as a large card, and what is owed.
  const poster = page.locator("a.sp-poster");
  await expect(poster).toHaveAttribute("href", "/g/jay/e/26-1228");
  await expect(poster).toContainText("19:00");
  await expect(poster).toContainText("Bay Badminton");
  await expect(page.getByRole("link", { name: /\$23\.92.*去付款/ })).toBeVisible();
  await expect(page.locator("a.ec")).toHaveCount(0);
  // The tabs are the new look's: four, the same for everyone, with no 群组 among them (Ke Li 2026-12-26).
  const bar = page.locator("nav.app-tabs.sp-tabs");
  await expect(bar.getByRole("link")).toHaveText(["活动", "排行榜", "我的", "管理"]);
  await expect(bar.getByRole("link", { name: "活动" })).toHaveAttribute("aria-current", "page");
  // 我的 holds what every group's pages used to end with: the terms, the privacy policy and the sponsor.
  await bar.getByRole("link", { name: "我的", exact: true }).click();
  // The account is one for every group; the name typed for each group is a page in from 我的群, and changed in that group.
  await page.getByRole("button", { name: "更换头像" }).click();
  await expect(page.getByText("上传照片")).toBeVisible();
  await page.goBack();
  const mine = page.locator("section.card", { has: page.getByRole("heading", { name: "我的群" }) });
  await expect(mine.getByRole("link", { name: /SBBC 羽毛球.*Kevin/ })).toHaveAttribute("href", "/g/jay/me/profile");
  // 我的群 is right under the year's card, above 我的花费 and the rest (Ke Li 2026-12-28).
  const past = page.locator("section.ph-entry");
  await expect(past).toBeVisible();
  expect((await mine.boundingBox())!.y).toBeLessThan((await past.boundingBox())!.y);
  // 我的花费 and 计分板 are two rows of one card, with no 小工具 over them and no line under 计分板 (Ke Li 2026-12-31).
  await expect(past.getByRole("link", { name: "我的花费" })).toHaveAttribute("href", "/groups/spend");
  await expect(past.getByRole("button", { name: "计分板", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "小工具" })).toHaveCount(0);
  // 关于 is one row, opened to the terms and the policy (Ke Li 2026-12-28).
  await expect(page.getByRole("link", { name: "使用条款" })).toHaveCount(0);
  await page.getByRole("button", { name: /关于/ }).click();
  await expect(page.getByRole("link", { name: "使用条款" })).toHaveAttribute("href", "/terms");
  await expect(page.getByRole("link", { name: "隐私政策" })).toHaveAttribute("href", "/privacy");
  // The Owners' terms, for who started a group before they were written.
  await page.getByRole("link", { name: "群主条款" }).click();
  await expect(page).toHaveURL(/\/owner-terms$/);
  await expect(page.getByRole("heading", { name: "五、收款" })).toBeVisible();
  await expect(page.getByText("群主须年满 18 岁。")).toBeVisible();
  // Opened as the visit's first page (a link in an email, a reload): 返回 is Rally's 我的, not a group's.
  await page.route("**/api/public/site", (r) =>
    r.fulfill({ json: { title: "Rally约球", theme: "court-coral", groups: true, rally: true } }),
  );
  await page.reload();
  await expect(page.getByRole("heading", { name: "五、收款" })).toBeVisible();
  await page.getByRole("button", { name: "返回" }).click();
  await expect(page).toHaveURL(/\/groups\/me$/);
  await page.getByRole("button", { name: /关于/ }).click();
  await expect(page.getByRole("link", { name: "群主条款" })).toBeVisible();
});

test("夜场 on a dark page: charcoal blocks, and the chosen tab and 去付款 in the shuttle's yellow-green", async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem("my-theme", "court-night");
    localStorage.setItem("my-mode", "dark");
  });
  await serve(page, null, true);
  await page.clock.setFixedTime(new Date("2026-12-28T18:00:00Z"));
  await page.goto("/groups");
  const volt = "rgb(201, 242, 39)";
  const on = page.locator("nav.app-tabs.sp-tabs a.on");
  await expect(on).toHaveCSS("background-color", volt);
  await expect(on).toHaveCSS("color", "rgb(20, 21, 15)");
  await expect(page.locator(".sp-owing-go")).toHaveCSS("background-color", volt);
  // The large card is one flat deep charcoal (Ke Li 2026-12-28 and 12-30), between #30333c and #17181c.
  await expect(page.locator("a.sp-poster")).toHaveCSS("background-image", /color\(srgb 0\.129\d* 0\.136\d* 0\.16/);
});

test("a status colour steps aside in the looks whose own colour is nearly it, and 夜场's 待付款 has a warning edge", async ({
  page,
}) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem("my-theme")) localStorage.setItem("my-theme", "court-night");
    localStorage.setItem("my-mode", "light");
  });
  await serve(page, null, true);
  await page.clock.setFixedTime(new Date("2026-12-28T18:00:00Z"));
  await page.goto("/groups");
  const name = (n: string) =>
    page.evaluate((v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim(), n);
  // 夜场 on a light page: the bar of what is owed sits under a card as black as itself, so it has an
  // edge in the warning colour (Ke Li 2026-12-28). The status colours are the usual ones.
  await expect(page.locator(".sp-owing")).toHaveCSS("box-shadow", /rgb\(224, 154, 45\).*inset/);
  expect([await name("--warn"), await name("--ok"), await name("--danger")]).toEqual(["#a65a14", "#3f8f5c", "#c2483e"]);
  const look = async (id: string) => {
    await page.waitForLoadState("networkidle");
    await page.evaluate((v) => localStorage.setItem("my-theme", v), id);
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-accent", id.replace("court-", ""));
  };
  // 珊瑚's links are orange-brown: 待付款 is a yellower amber, and the bar has no edge of its own.
  await look("court-coral");
  expect(await name("--warn")).toBe("#8c6a00");
  await expect(page.locator(".sp-owing")).toHaveCSS("box-shadow", "none");
  // 球场绿's buttons are green: 已报名 and 已付 are a blue-teal.
  await look("court-green");
  expect(await name("--ok")).toBe("#1f6f8b");
  // 烈焰橙 is orange-red: 退出 and 删除 are a crimson.
  await look("court-flame");
  expect(await name("--danger")).toBe("#a61e4d");
  expect(await name("--warn")).toBe("#a65a14");
});

test("whoever runs a group has 新建活动 on 活动; a group's row under 我的 leads to the group's own 我的", async ({
  page,
}) => {
  await page.route("**/api/groups/avatar", (r) =>
    r.fulfill({ json: { avatar: null, avatarMode: "google", googlePicture: false } }),
  );
  const state = await serve(page, null, true);
  const mine = (role: string) => ({
    name: "SBBC 羽毛球",
    color: "#6d8fb0",
    home: "/g/jay",
    member: { name: "Kevin", pending: false, role, unpaidCents: 0 },
    events: [],
  });
  let groups = [mine("owner")];
  await page.route("**/home.json", (r) => r.fulfill({ json: { groups } }));
  await page.route("**/api/groups/home", (r) => r.fulfill({ json: { groups } }));
  await page.route("**/g/jay/api/public/site", (r) =>
    r.fulfill({ json: { title: "SBBC 羽毛球", theme: "court-night", tag: "#a9d8f5" } }),
  );

  // One group to run: 新建活动 goes straight to its form, also when nothing is coming.
  await page.goto("/groups/events");
  await expect(page.getByRole("link", { name: "新建活动" })).toHaveAttribute(
    "href",
    "/g/jay/admin/google?tab=events&event=new",
  );
  // 我的 (Ke Li 2026-12-28: no list of its own for inviting, and no page between this one and the
  // group's): the group's row leads to its own 我的, where its invitation and its 管理 are
  // (group-site.spec.ts).
  await page.goto("/groups/me");
  await expect(page.getByRole("heading", { name: "邀请加入" })).toHaveCount(0);
  const mineCard = page.locator("section.card", { has: page.getByRole("heading", { name: "我的群" }) });
  await expect(mineCard.getByRole("link", { name: /SBBC 羽毛球.*群主/ })).toHaveAttribute("href", "/g/jay/me/profile");

  // Two groups to run: which one is asked first.
  groups = [mine("owner"), { ...mine("organizer"), name: "周末群", home: "/g/weekend" }];
  await page.goto("/groups/events");
  await page.getByRole("button", { name: "新建活动" }).click();
  await expect(page.getByText("在哪个群建？")).toBeVisible();
  await expect(page.getByRole("dialog").getByRole("link", { name: /周末群/ })).toHaveAttribute(
    "href",
    "/g/weekend/admin/google?tab=events&event=new",
  );

  // A member of the group only: no 新建活动.
  groups = [mine("member")];
  state.manages = false;
  await page.goto("/groups/events");
  await expect(page.getByText("最近没有活动。")).toBeVisible();
  await expect(page.getByText("新建活动")).toHaveCount(0);
});

test("in the new look, several groups: 活动 has today's events as large cards to swipe, over the later ones as low cards in the picked style", async ({
  page,
}) => {
  await serve(page, null, true);
  // The days as the page's own clock has them (Pacific), not the runner's.
  const ymd = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(d);
  const today = ymd(new Date());
  const later = ymd(new Date(Date.now() + 2 * 86_400_000));
  const event = (code: string, date: string, startTime: string, location: string) => ({
    code,
    date,
    startTime,
    endTime: "23:00",
    location,
    title: "",
    status: "open",
    headcount: 5,
    signedUp: false,
  });
  const group = (n: number, events: object[]) => ({
    name: `群 ${n}`,
    color: "#6d8fb0",
    home: `/g/g${n}`,
    member: { name: "Kevin", pending: false, role: "member", unpaidCents: 0 },
    events,
  });
  const groups = [
    group(1, [event("26-A", today, "09:00", "馆一"), event("26-D", later, "08:00", "馆四")]),
    group(2, [event("26-A", today, "11:00", "馆二")]),
    group(3, [event("26-A", today, "13:00", "馆三")]),
    group(5, [
      event("26-E", later, "17:00", "馆五"),
      event("26-F", later, "19:00", "馆六"),
      event("26-G", later, "21:00", "馆七"),
    ]),
  ];
  await page.route("**/api/groups/home", (r) => r.fulfill({ json: { groups } }));
  await page.goto("/groups");
  // The tab below already says 活动: the page does not say it again in large.
  await expect(page.locator(".sp-head")).toHaveCount(0);
  // Today's three as large cards, the soonest first, and they are not in the list below.
  const cards = page.getByRole("group", { name: "今天的活动" });
  const posters = cards.locator("a.sp-poster");
  await expect(posters).toHaveCount(3);
  await expect(posters.first()).toHaveAttribute("href", "/g/g1/e/26-A");
  // It shows that there is more: the next card's edge is on the screen, and a dot for each card.
  const second = (await posters.nth(1).boundingBox())!;
  expect(second.x).toBeLessThan(page.viewportSize()!.width);
  await expect(cards.locator(".car-dots i")).toHaveCount(3);
  await expect(cards.locator(".car-dots i.on")).toHaveCount(1);
  // A phone is swiped: no arrows over the cards.
  await expect(cards.getByRole("button", { name: "下一页" })).toBeHidden();
  // A low card an event, the date as a block.
  await expect(page.locator("a.ec.ec-cal")).toHaveCount(4);
  await expect(page.locator("a.ec").first()).toHaveAttribute("href", "/g/g1/e/26-D");
  // Every card is in one's own look (Ke Li 2026-12-28): whose event it is shows as an edge of the group's
  // colour down the left side and the group's name in a tag of that colour, not as the card's colour.
  const blue = "rgb(109, 143, 176)";
  const low = page.locator("a.ec").first();
  // On a white card the edge is a fifth deeper than the tag, so a pale colour still shows.
  await expect(low.locator(".g-edge")).toHaveCSS("background-color", "color(srgb 0.341961 0.448627 0.552157)");
  await expect(low.locator(".g-tag")).toHaveCSS("background-color", blue);
  await expect(low.locator(".g-tag")).toHaveText("群 1");
  await expect(low.locator(".ec-date")).not.toHaveCSS("background-color", blue);
  await expect(posters.first().locator(".g-edge")).toHaveCount(0);
  // On a card filled with the look's colour the tag is the group's colour itself.
  await expect(posters.first().locator(".g-tag")).toHaveText("群 1");
  await expect(posters.first().locator(".g-tag")).toHaveCSS("background-color", blue);
});

test("a group's mark is its tag colour with the name in dark letters, the same on a filled card and a plain one, under any look", async ({
  page,
}) => {
  await page.addInitScript(() => {
    // 珊瑚 at first; the pick made further down stays over the reload.
    if (!localStorage.getItem("my-theme")) localStorage.setItem("my-theme", "court-coral");
    if (!localStorage.getItem("my-mode")) localStorage.setItem("my-mode", "light");
  });
  await serve(page, null, true);
  await page.clock.setFixedTime(new Date("2026-12-28T18:00:00Z"));
  const group = (n: number, color: string, date: string) => ({
    name: `群 ${n}`,
    color,
    home: `/g/g${n}`,
    member: { name: "Kevin", pending: false, role: "member", unpaidCents: 0 },
    events: [
      {
        code: "26-A",
        date,
        startTime: `1${n}:00`,
        endTime: "23:00",
        location: "馆",
        title: "",
        status: "open",
        headcount: 5,
        signedUp: false,
      },
    ],
  });
  // 蜜桃, the tag colour nearest to 珊瑚, on today's large card, filled with the look's colour; 天空 on
  // a low card of the list.
  const groups = [group(1, "#ffc9a8", "2026-12-28"), group(2, "#a9d8f5", "2026-12-29")];
  await page.route("**/api/groups/home", (r) => r.fulfill({ json: { groups } }));
  await page.goto("/groups");
  const [filled, plain] = [page.locator("a.sp-poster.rs-hero").first(), page.locator("a.ec").first()];
  const marks = async (edge = "rgb(169, 216, 245)") => {
    await expect(filled.locator(".g-tag")).toHaveCSS("background-color", "rgb(255, 201, 168)");
    await expect(plain.locator(".g-edge")).toHaveCSS("background-color", edge);
    await expect(plain.locator(".g-tag")).toHaveCSS("background-color", "rgb(169, 216, 245)");
    // The name in a dark shade of the tag's colour, never white.
    for (const card of [filled, plain]) {
      const ink = await card.locator(".g-tag").evaluate((el) => getComputedStyle(el).color);
      const [r, g, b] = (ink.match(/[\d.]+/g) ?? []).map(Number).map((v) => (v <= 1 ? v * 255 : v));
      expect(Math.max(r!, g!, b!)).toBeLessThan(110);
    }
  };
  // On a light page the edge of a plain card is a fifth deeper, or the palest would be lost on white.
  await marks("color(srgb 0.530196 0.677647 0.768627)");
  // Another look, and the dark mode: the marks are the tag's colour as it is. Once the page has all its
  // answers: the website's answer writes the look it knows back, and would undo what is written here.
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => {
    localStorage.setItem("my-theme", "court-violet");
    localStorage.setItem("my-mode", "dark");
  });
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-mode", "dark");
  await marks();
});

test.describe("on a computer", () => {
  test.use({ viewport: { width: 1200, height: 900 }, isMobile: false, hasTouch: false });
  test("活动's large cards turn with ‹ › over their sides, and with ← →", async ({ page }) => {
    await serve(page, null, true);
    const event = (code: string, startTime: string) => ({
      code,
      date: new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date()),
      startTime,
      endTime: "23:00",
      location: "Gym",
      title: "",
      status: "open",
      headcount: 5,
      signedUp: false,
    });
    const groups = [
      {
        name: "群 1",
        color: "#6d8fb0",
        home: "/g/g1",
        member: { name: "Kevin", pending: false, role: "member", unpaidCents: 0 },
        events: [event("26-1228", "09:00"), event("26-1228B", "11:00"), event("26-1228C", "13:00")],
      },
    ];
    await page.route("**/api/groups/home", (r) => r.fulfill({ json: { groups } }));
    await page.goto("/groups");
    const cards = page.getByRole("group", { name: "今天的活动" });
    const dots = cards.locator(".car-dots i");
    await expect(dots).toHaveCount(3);
    // At the start there is nothing before.
    await expect(cards.getByRole("button", { name: "上一页" })).toBeDisabled();
    await cards.getByRole("button", { name: "下一页" }).click();
    await expect(dots.nth(1)).toHaveClass("on");
    await expect(cards.locator("a.sp-poster").nth(1)).toBeInViewport({ ratio: 1 });
    await cards.getByRole("button", { name: "上一页" }).click();
    await expect(dots.first()).toHaveClass("on");
    await cards.locator(".car-row").focus();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await expect(dots.nth(2)).toHaveClass("on");
    await expect(cards.getByRole("button", { name: "下一页" })).toBeDisabled();
  });
});

test("groups in other time zones: each event keeps its group's clock, says whose, and comes in true order", async ({
  page,
}) => {
  await serve(page, null, true);
  // A week before the events: they are in the list (today's would be large cards on top).
  await page.clock.setFixedTime(new Date("2026-12-20T18:00:00Z"));
  const event = (code: string, date: string, startTime: string, startAt: string, timeZone: string) => ({
    code,
    date,
    startTime,
    endTime: "23:00",
    location: "Gym",
    title: "",
    status: "open",
    headcount: 5,
    signedUp: false,
    startAt,
    timeZone,
  });
  const group = (n: number, name: string, events: object[]) => ({
    name,
    color: "#6d8fb0",
    home: `/g/g${n}`,
    member: { name: "Kevin", pending: false, role: "member", unpaidCents: 0 },
    events,
  });
  const groups = [
    // 7 pm on the 28th here (the tests' browser is in Los Angeles) is 3:00 UTC on the 29th…
    group(1, "Sunnyvale", [event("26-1228", "2026-12-28", "19:00", "2026-12-29T03:00:00.000Z", "America/Los_Angeles")]),
    // …and 9 am on the 29th in Taipei is two hours before that.
    group(2, "Taipei", [event("26-1229", "2026-12-29", "09:00", "2026-12-29T01:00:00.000Z", "Asia/Taipei")]),
    // Vancouver's clock reads as this device's: nothing to say.
    group(3, "Vancouver", [event("26-1230", "2026-12-30", "19:00", "2026-12-31T03:00:00.000Z", "America/Vancouver")]),
  ];
  await page.route("**/api/groups/home", (r) => r.fulfill({ json: { groups } }));
  await page.goto("/groups/events");
  const rows = page.locator("a.ec");
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toHaveAttribute("href", "/g/g2/e/26-1229");
  await expect(rows.nth(0)).toContainText("Gym09:00");
  await expect(rows.nth(0).locator(".g-tag")).toHaveText("Taipei");
  await expect(rows.nth(0)).toContainText("台湾时间 · 5 人");
  await expect(rows.nth(1)).toHaveAttribute("href", "/g/g1/e/26-1228");
  await expect(rows.nth(1).locator("small")).toHaveText(/^\d\d:\d\dSunnyvale5 人$/);
  await expect(rows.nth(2).locator("small")).toHaveText(/^\d\d:\d\dVancouver5 人$/);
  // Among the low cards; the same event as a large card on top says it too.
  await expect(page.locator("a.ec").getByText("时间", { exact: false })).toHaveCount(1);
});

test("a group stopped for 90 days waits for the super admin, who deletes it with its 群号 typed again", async ({
  page,
}) => {
  await serve(page, "super");
  let gone = false;
  const waiting = { slug: "sv-weekend", name: application.groupName, stoppedAt: "2026-09-01T18:00:00.000Z" };
  await page.route("**/api/groups/manage", (r) =>
    r.fulfill({
      json: {
        role: "super",
        rally: true,
        pending: 0,
        oldest: null,
        renames: 0,
        decided: 0,
        groups: 1,
        ...{ stopped: 1, members: 12, reviewers: 0, flags: [] },
        deletable: gone ? [] : [waiting],
      },
    }),
  );
  const end = { on: "2026-11-30T18:00:00.000Z", daysLeft: 0, ready: true };
  const group = {
    slug: "sv-weekend",
    name: application.groupName,
    color: "#6f9a7e",
    owner: "Kevin",
    members: 12,
    createdAt: application.appliedAt,
    activity: "idle",
    ...{ role: "super", helpers: 2, application: null, figures: null, notes: [], aiCap: null, siteCap: 30 },
    stopped: { at: waiting.stoppedAt, by: "Ke", reason: "一年没有活动", end },
  };
  await page.route("**/api/groups/all/sv-weekend", (r) =>
    gone
      ? r.fulfill({ status: 404, json: { error: { code: "not_found", message: "找不到这个群" } } })
      : r.fulfill({ json: group }),
  );
  await page.route("**/api/groups/all", (r) => r.fulfill({ json: [] }));
  let sent: unknown;
  await page.route("**/api/groups/all/sv-weekend/delete", (r) => {
    sent = r.request().postDataJSON();
    gone = true;
    return r.fulfill({ json: { ok: true } });
  });
  await page.goto("/groups/manage/site");
  // It is among what waits, and leads to the group.
  await expect(page.getByText("1 件")).toBeVisible();
  await page.getByRole("link", { name: /停用满 90 天，可以删除/ }).click();
  await expect(page.getByText("停用已满 90 天，群主已收到提醒，可以删除了")).toBeVisible();
  await page.getByRole("link", { name: "永久删除这个群" }).click();
  await expect(page.getByRole("banner")).toContainText(`永久删除「${application.groupName}」？`);
  await expect(page.getByText("它的备份也一起删除")).toBeVisible();
  // Nothing happens until the 群号 is typed, exactly.
  const button = page.getByRole("button", { name: "永久删除这个群" });
  await expect(button).toBeDisabled();
  await page.getByLabel("输入群号 sv-weekend 确认").fill("sv-week");
  await expect(button).toBeDisabled();
  await page.getByLabel("输入群号 sv-weekend 确认").fill("sv-weekend");
  await button.click();
  await expect.poll(() => sent).toEqual({ confirm: "sv-weekend" });
  await expect(page).toHaveURL(/\/groups\/manage\/groups$/);

  // Before the 90 days are up the page says the day, and has no way to delete.
  gone = false;
  group.stopped.end = { on: "2027-03-24T18:00:00.000Z", daysLeft: 41, ready: false };
  await page.goto("/groups/manage/groups/sv-weekend");
  await expect(page.getByText(/资料保留到 .*（还有 41 天），之后可以删除/)).toBeVisible();
  await expect(
    page.getByRole("link", { name: "恢复这个群" }).or(page.getByRole("button", { name: "恢复这个群" })),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "永久删除这个群" })).toHaveCount(0);
});

test("the super admin names a new Owner for a group by an admin's email; a 网站管理员 has no such row", async ({
  page,
}) => {
  await serve(page, "super");
  const group = {
    slug: "sv-weekend",
    name: application.groupName,
    color: "#6f9a7e",
    owner: "Kevin",
    members: 12,
    createdAt: application.appliedAt,
    activity: "idle",
    ...{ role: "super", helpers: 2, application: null, figures: null, notes: [], aiCap: null, siteCap: 30 },
    stopped: null,
  };
  await page.route("**/api/groups/all/sv-weekend", (r) => r.fulfill({ json: group }));
  let sent: unknown;
  await page.route("**/api/groups/all/sv-weekend/owner", (r) => {
    sent = r.request().postDataJSON();
    if ((sent as { email: string }).email !== "finn@example.com")
      return r.fulfill({
        status: 400,
        json: { error: { code: "bad_request", message: "这个邮箱不是这个群现在的管理员" } },
      });
    group.owner = "Finn";
    return r.fulfill({ json: { ok: true, owner: "Finn" } });
  });
  await page.goto("/groups/manage/groups/sv-weekend");
  await page.getByRole("link", { name: "指定新群主" }).click();
  await expect(page.getByRole("banner")).toContainText("指定新群主");
  await expect(page.getByText("现在的群主：Kevin")).toBeVisible();
  await expect(page.getByText("新群主得是这个群现在的管理员")).toBeVisible();
  const button = page.getByRole("button", { name: "指定为群主" });
  await expect(button).toBeDisabled();
  // Someone who is not an admin of the group is refused, and the page says why.
  await page.getByLabel("新群主账号的邮箱").fill("hal@example.com");
  await button.click();
  await expect(page.getByText("这个邮箱不是这个群现在的管理员")).toBeVisible();
  await page.getByLabel("新群主账号的邮箱").fill(" finn@example.com ");
  await button.click();
  await expect.poll(() => sent).toEqual({ email: "finn@example.com" });
  await expect(page.getByText(`「${application.groupName}」的群主现在是 Finn。`)).toBeVisible();
  await page.getByRole("link", { name: "回到这个群" }).click();
  await expect(page).toHaveURL(/\/groups\/manage\/groups\/sv-weekend$/);

  // Only the super admin: a 网站管理员 stops and resumes groups and names nobody.
  await page.unrouteAll();
  await serve(page, "admin");
  await page.route("**/api/groups/all/sv-weekend", (r) => r.fulfill({ json: { ...group, role: "admin" } }));
  await page.goto("/groups/manage/groups/sv-weekend");
  await expect(page.getByRole("link", { name: "停用这个群" })).toBeVisible();
  await expect(page.getByRole("link", { name: "指定新群主" })).toHaveCount(0);
  await page.goto("/groups/manage/owner/sv-weekend");
  await expect(page.getByRole("button", { name: "指定为群主" })).toHaveCount(0);
});

test("refused twice of late, the form says from when one may apply again and sends nothing before", async ({
  page,
}) => {
  const state = await serve(page, null);
  state.application = {
    ...application,
    status: "rejected",
    groupSlug: "sv-weekend",
    theme: "court-green",
    approval: true,
    username: "Kevin",
  };
  state.applyAfter = "2026-12-27T18:00:00.000Z";
  await page.goto("/groups/apply");
  // What was sent last is where the next one starts, as after any refusal.
  await expect(page.getByLabel("群名称")).toHaveValue(application.groupName);
  await expect(page.getByText(/最近两次申请都没有通过。12月27日.* 之后可以再申请。/)).toBeVisible();
  await page.getByLabel("我已读过并同意《群主须知》").check();
  await expect(page.getByRole("button", { name: "提交申请" })).toBeDisabled();

  // The days over, the same form goes out.
  state.applyAfter = null;
  await page.reload();
  await expect(page.getByText(/最近两次申请都没有通过。/)).toHaveCount(0);
  await page.getByLabel("我已读过并同意《群主须知》").check();
  await expect(page.getByRole("button", { name: "提交申请" })).toBeEnabled();
});

test("管理's record is searched as one types, and older rows come a page at a time", async ({ page }) => {
  await serve(page, "super");
  const row = (id: number, subject: string) => ({
    id,
    at: "2026-12-24T10:00:00.000Z",
    by: "Ke",
    what: "stop",
    subject,
    detail: null,
  });
  const asked: string[] = [];
  await page.route("**/api/groups/log*", (r) => {
    const q = new URL(r.request().url()).searchParams;
    asked.push(q.toString());
    const find = q.get("find");
    const before = Number(q.get("before") ?? 0);
    if (find) return r.fulfill({ json: find === "sunny" ? [row(7, "Sunnyvale 周末")] : [] });
    // 205 rows in all: two full pages and five more.
    const from = before ? before - 1 : 205;
    const n = Math.min(100, from);
    return r.fulfill({ json: Array.from({ length: n }, (_, i) => row(from - i, `群 ${from - i}`)) });
  });
  await page.goto("/groups/manage/log");
  await expect(page.getByText("Ke 停用了「群 205」")).toBeVisible();
  await expect(page.getByText("Ke 停用了「群 105」")).toHaveCount(0);
  await page.getByRole("button", { name: "更早的记录" }).click();
  await expect(page.getByText("Ke 停用了「群 105」")).toBeVisible();
  await page.getByRole("button", { name: "更早的记录" }).click();
  await expect(page.getByText("Ke 停用了「群 1」")).toBeVisible();
  // The last page was not full: there is nothing older to ask for.
  await expect(page.getByRole("button", { name: "更早的记录" })).toHaveCount(0);
  expect(asked).toEqual(["", "before=106", "before=6"]);

  await page.getByLabel("搜群名、人名、邮箱").fill("sunny");
  await expect(page.getByText("Ke 停用了「Sunnyvale 周末」")).toBeVisible();
  await expect(page.getByText("Ke 停用了「群 205」")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "更早的记录" })).toHaveCount(0);
  await page.getByLabel("搜群名、人名、邮箱").fill("nothing");
  await expect(page.getByText("没有找到这样的记录")).toBeVisible();
  // Asked once the typing stopped, not letter by letter.
  expect(asked.slice(3)).toEqual(["find=sunny", "find=nothing"]);
});

test("someone in more groups than Rally is given is told how many are not shown", async ({ page }) => {
  await serve(page, null, true);
  const groups = [
    {
      name: "SBBC 羽毛球",
      color: "#6d8fb0",
      home: "/g/jay",
      member: { name: "Kevin", pending: false, role: "member", unpaidCents: 0 },
      events: [],
    },
  ];
  await page.route("**/api/groups/home", (r) => r.fulfill({ json: { groups, more: 3 } }));
  await page.goto("/groups");
  await expect(page.getByText(/这里只显示其中一部分，还有 3 个没有显示/)).toBeVisible();
});

test("the super admin writes an announcement to every Owner, after being asked once more", async ({ page }) => {
  await serve(page, "super");
  const past: unknown[] = [];
  const sent: unknown[] = [];
  await page.route("**/api/groups/announce", (r) => {
    if (r.request().method() === "GET") return r.fulfill({ json: { owners: 4, none: ["老球友"], past } });
    const said = r.request().postDataJSON();
    sent.push(said);
    past.unshift({ id: 1, at: "2026-12-24T10:00:00.000Z", listed: 3, ...said });
    return r.fulfill({ json: { to: 4, sent: 4, none: 1 } });
  });
  await page.route("**/api/groups/announce/1", (r) =>
    r.fulfill({
      json: [
        { email: "", groups: "老球友", result: "none" },
        { email: "ben@example.com", groups: "East", result: "failed" },
        { email: "ann@example.com", groups: "North、South", result: "sent" },
      ],
    }),
  );
  await page.goto("/groups/manage/site");
  await page.getByRole("link", { name: "给群主发公告" }).click();
  await expect(page.getByText(/一共 4 位/)).toBeVisible();
  await expect(page.getByText("这些群的群主没有可用的邮箱，收不到：老球友")).toBeVisible();
  const send = page.getByRole("button", { name: "发送", exact: true });
  await expect(send).toBeDisabled();
  await page.getByLabel("标题").fill("条款更新");
  await page.getByLabel("内容").fill("1 月 1 日起条款有变化。\n请看使用条款。");
  await send.click();
  const sure = page.getByRole("alertdialog");
  await expect(sure).toContainText("发给 4 位群主？发出去就收不回来。");
  await sure.getByRole("button", { name: "取消" }).click();
  expect(sent).toEqual([]);
  await send.click();
  await page.getByRole("alertdialog").getByRole("button", { name: "确定" }).click();
  await expect(page.getByRole("status")).toHaveText("已发给 4 位群主。");
  expect(sent).toEqual([{ subject: "条款更新", text: "1 月 1 日起条款有变化。\n请看使用条款。" }]);
  // The form is empty again, and what was sent shows below.
  await expect(page.getByLabel("标题")).toHaveValue("");
  await expect(page.getByRole("heading", { name: "条款更新" })).toBeVisible();
  // Who it went to is asked for only when the list is opened.
  await page.getByText("发给了谁").click();
  await expect(page.getByText(/1 位已发出，2 位没有/)).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "ann@example.com" })).toContainText(
    "North、South · 已发出",
  );
  await expect(page.getByRole("listitem").filter({ hasText: "ben@example.com" })).toContainText("没发出去");
  await expect(page.getByRole("listitem").filter({ hasText: "老球友" })).toContainText("没有可用的邮箱，没发");
});

test("排行榜 is a tab of Rally's own: one's groups in a menu over the board, opening on the one chosen last", async ({
  page,
}) => {
  await serve(page, null, true);
  const group = (name: string, slug: string, color: string) => ({
    name,
    color,
    home: `/g/${slug}`,
    member: { name: "Kevin", pending: false, role: "member", unpaidCents: 0 },
    events: [],
  });
  const groups = { groups: [group("SBBC 羽毛球", "jay", "#6d8fb0"), group("Coco 羽毛球", "coco", "#8a63d2")] };
  await page.route("**/api/groups/home", (r) => r.fulfill({ json: groups }));
  await page.route("**/home.json", (r) => r.fulfill({ json: groups }));
  const none = Object.fromEntries(
    ["calories", "attendance", "hours", "progress", "streak", "friends", "queue", "early", "likes"].map((k) => [k, []]),
  );
  const board = (first: string, avatar: string | null) => {
    const attendance = [
      { rank: 1, name: first, value: 9, avatar },
      { rank: 2, name: "Kevin", value: 7, avatar: null },
    ];
    return {
      currentEvents: [],
      pastEvents: [],
      leaderboard: {
        year: 2026,
        month: 12,
        boards: ["attendance"],
        ...none,
        attendance,
        monthly: { ...none, attendance },
      },
    };
  };
  await page.route("**/g/jay/api/public/home", (r) => r.fulfill({ json: board("Jay", "/api/public/avatars/abc") }));
  await page.route("**/g/coco/api/public/home", (r) => r.fulfill({ json: board("Coco", null) }));
  const dot = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
    "base64",
  );
  await page.route("**/api/public/avatars/**", (r) => r.fulfill({ contentType: "image/png", body: dot }));

  await page.goto("/groups");
  const bar = page.locator("nav.app-tabs.sp-tabs");
  await bar.getByRole("link", { name: "排行榜" }).click();
  await expect(page).toHaveURL(/\/groups\/boards$/);
  // The first group listed, until one is chosen; its pictures come from under its own address.
  const pick = page.getByRole("button", { name: "选择群" });
  await expect(pick).toHaveText("SBBC 羽毛球");
  await expect(page.locator(".sp-first")).toContainText("Jay");
  await expect(page.locator(".sp-first img")).toHaveAttribute("src", "/g/jay/api/public/avatars/abc");
  await expect(page.locator(".sp-bars li.mine")).toContainText("Kevin");
  await expect(page.getByRole("link", { name: "我的上榜设置 ›" })).toHaveAttribute("href", "/g/jay/me/profile?boards");
  // Another group from the menu: its board, and the page opens on it the next time.
  await pick.click();
  // Each group by a small dot of its tag colour, as in the button, and its name alone: no first
  // character in a circle (Ke Li 2026-12-28).
  const coco = page.getByRole("menuitemradio", { name: "Coco 羽毛球" });
  await expect(coco).toHaveText("Coco 羽毛球");
  await expect(coco.locator(".rb-dot")).toHaveCSS("background-color", "rgb(138, 99, 210)");
  await expect(coco.locator(".rb-dot")).toHaveCSS("width", "12px");
  await coco.click();
  await expect(pick).toHaveText("Coco 羽毛球");
  await expect(page.locator(".sp-first")).toContainText("Coco");
  await page.reload();
  await expect(page.getByRole("button", { name: "选择群" })).toHaveText("Coco 羽毛球");
  await expect(page.locator(".sp-first")).toContainText("Coco");
});

test("排行榜 without a group says so, with the way to join one", async ({ page }) => {
  await serve(page, null, true);
  await page.route("**/api/groups/home", (r) => r.fulfill({ json: { groups: [] } }));
  await page.route("**/home.json", (r) => r.fulfill({ json: { groups: [] } }));
  await page.goto("/groups/boards");
  await expect(page.getByText("还没有排行榜")).toBeVisible();
  await expect(page.locator("main, .page").getByRole("link", { name: "加群" }).first()).toHaveAttribute(
    "href",
    "/groups/join",
  );
});

test("报名 on Rally's cards: only the 报名 button signs up in a sheet; the card itself, signed up or not, opens the event's page", async ({
  page,
}) => {
  await serve(page, null, true);
  // A week before the event: it is a low card in the list (on its day it is the large card, below).
  await page.clock.setFixedTime(new Date("2026-12-20T18:00:00Z"));
  const mine = {
    id: 41,
    code: "26-1228",
    date: "2026-12-28",
    startTime: "19:00",
    endTime: "21:00",
    location: "Bay Badminton",
    address: "1404 S 7th St, San Jose, CA",
    title: "",
    notes: "",
    queueRoundMin: null,
    noFee: false,
    unsettled: false,
    deadlineAt: "2026-12-28T20:00:00Z",
    noDeadline: false,
    status: "open",
    headcount: 7,
    myFriends: null as string[] | null,
    myGuests: [],
    broughtBy: null,
    selfSignedUp: false,
    canEdit: true,
    friendCap: 2,
    organizer: null,
    runByMe: false,
    managerName: "Jay",
    ownerName: "Jay",
    payment: null,
    myStay: { arrive: null, leave: null },
    roster: null,
    queue: null,
    courts: [],
    kcal: null,
    kcalOpen: false,
    kcalUpdate: false,
    kcalInstall: "",
    justPlayed: false,
    likes: null,
    scores: null,
  };
  const event = (over: object) => ({
    id: 41,
    code: "26-1228",
    date: "2026-12-28",
    startTime: "19:00",
    endTime: "21:00",
    location: "Bay Badminton",
    address: "48900 Milmont Dr, Fremont, CA 94538",
    title: "",
    status: "open",
    headcount: 7,
    signedUp: false,
    startAt: "2026-12-29T03:00:00Z",
    timeZone: "America/Los_Angeles",
    ...over,
  });
  const group = (slug: string, name: string, events: object[]) => ({
    name,
    color: "#6d8fb0",
    home: `/g/${slug}`,
    member: { name: "Kevin", pending: false, role: "member", unpaidCents: 0 },
    events,
  });
  // The second group's event is past its deadline: its card opens the event's page, as before.
  const closed = event({ id: 7, code: "26-1229", date: "2026-12-29", status: "closed", signedUp: true });
  await page.route("**/api/groups/home", (r) =>
    r.fulfill({
      json: {
        groups: [
          group("jay", "SBBC 羽毛球", [event({ headcount: mine.headcount, signedUp: mine.selfSignedUp })]),
          group("two", "群二", [closed]),
        ],
      },
    }),
  );
  const sent: { path: string; body: unknown }[] = [];
  await page.route("**/g/jay/api/m/session/events/41", (r) => r.fulfill({ json: { event: mine } }));
  await page.route("**/g/jay/api/m/session/events/41/signup", (r) => {
    const body = r.request().postDataJSON() as { friends: string[] };
    sent.push({ path: "signup", body });
    mine.selfSignedUp = true;
    mine.myFriends = body.friends;
    mine.headcount = 8 + body.friends.length;
    return r.fulfill({ json: { ok: true } });
  });
  await page.route("**/g/jay/api/m/session/events/41/cancel", (r) => {
    sent.push({ path: "cancel", body: r.request().postDataJSON() });
    mine.selfSignedUp = false;
    mine.myFriends = null;
    mine.headcount = 7;
    return r.fulfill({ json: { ok: true } });
  });

  // 活动, 日历事件: a tap on the card opens the event's page in its group; only 报名 brings the sheet up.
  await page.goto("/groups/events");
  const card = page.locator("a.ec.ec-cal").first();
  await expect(card).toHaveAttribute("href", "/g/jay/e/26-1228");
  await card.locator("strong").click();
  await page.waitForURL("**/g/jay/e/26-1228");
  await page.goto("/groups/events");
  await card.getByText("报名", { exact: true }).click();
  const sheet = page.getByRole("dialog", { name: "报名" });
  await expect(sheet).toContainText("SBBC 羽毛球");
  await expect(sheet).toContainText("活动后由 Jay 结算");
  await expect(sheet).toContainText("报名截止");
  await expect(sheet.getByRole("link", { name: /打开活动页面/ })).toHaveAttribute("href", "/g/jay/e/26-1228");
  // The group's own limit on friends holds here: two, and the + stops.
  await sheet.getByRole("button", { name: "多一个" }).click();
  await sheet.getByRole("button", { name: "确认报名" }).click();
  await expect(sheet).toBeHidden();
  expect(page.url()).toContain("/groups/events");
  expect(sent).toEqual([{ path: "signup", body: expect.objectContaining({ friends: [""] }) }]);
  // The card says so at once, and from now on every part of it, 已报名 too, opens the event's page:
  // a sign-up is changed there.
  await expect(card).toContainText("已报名");
  await card.getByText("已报名").click();
  await page.waitForURL("**/g/jay/e/26-1228");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  mine.selfSignedUp = false;
  mine.myFriends = null;
  // On its day it is the large card: the same; 返回 closes the sheet and nothing is sent.
  await page.clock.setFixedTime(new Date("2026-12-28T18:00:00Z"));
  await page.goto("/groups");
  const poster = page.locator("a.sp-poster.rs-hero").first();
  // Today's card says where, whole (Ke Li 2026-12-29); the low cards of other days keep to the venue's name.
  await expect(poster.locator(".sp-poster-where")).toHaveText("48900 Milmont Dr, Fremont, CA 94538");
  await poster.locator(".sp-poster-what").click();
  await page.waitForURL("**/g/jay/e/26-1228");
  await page.goto("/groups");
  await poster.getByText("报名", { exact: true }).click();
  await expect(sheet.getByRole("button", { name: "确认报名" })).toBeVisible();
  await sheet.getByRole("button", { name: "返回" }).click();
  await expect(sheet).toBeHidden();
  expect(sent).toHaveLength(1);
  // The system's back (Android's button, the iPhone's edge swipe) closes the sheet too, and stays on the page.
  await poster.getByText("报名", { exact: true }).click();
  await expect(sheet.getByRole("button", { name: "确认报名" })).toBeVisible();
  await page.goBack();
  await expect(sheet).toBeHidden();
  expect(page.url()).toMatch(/\/groups$/);
  await expect(poster).toBeVisible();
  expect(sent).toHaveLength(1);
  // What the group's server refuses is said in the sheet, and the sheet stays.
  await page.route("**/g/jay/api/m/session/events/41/signup", (r) =>
    r.fulfill({ status: 400, json: { error: { code: "bad_request", message: "报名已截止，不能再修改" } } }),
  );
  await poster.getByText("报名", { exact: true }).click();
  await sheet.getByRole("button", { name: "确认报名" }).click();
  await expect(sheet).toContainText("报名已截止，不能再修改");
  await sheet.getByRole("button", { name: "返回" }).click();
  // Signed up, the large card says 查看 and opens the event's page from there too.
  mine.selfSignedUp = true;
  await page.reload();
  await expect(poster).toContainText("已报名");
  await poster.getByText("查看").click();
  await page.waitForURL("**/g/jay/e/26-1228");
  await page.goto("/groups");
  // Past its deadline: no sheet, the card leads to the event's page in its group.
  await expect(page.locator("a.ec").first()).toHaveAttribute("href", "/g/two/e/26-1229");
});

test("我的 is one page for every group: the year added up on the card, 我的群 with who waits and 加群, a group's own a tap away", async ({
  page,
}) => {
  await serve(page, null, true);
  await page.route("**/api/groups/avatar", (r) =>
    r.fulfill({ json: { avatar: null, avatarMode: "google", googlePicture: false } }),
  );
  const group = (name: string, slug: string, member: object) => ({
    name,
    color: "#6d8fb0",
    home: `/g/${slug}`,
    member: { name: "Kevin", pending: false, role: "member", unpaidCents: 0, ...member },
    events: [],
  });
  const groups = {
    groups: [
      group("SBBC 羽毛球", "jay", { role: "owner", unpaidCents: 2392, nickname: "小凯" }),
      group("Coco 羽毛球", "coco", {}),
      group("周三夜场", "wed", { pending: true }),
    ],
  };
  await page.route("**/api/groups/home", (r) => r.fulfill({ json: groups }));
  await page.route("**/home.json", (r) => r.fulfill({ json: groups }));
  // SBBC: here today and a week ago; Coco: today only.
  // The days as the page's own clock has them (Pacific), not the runner's.
  const ymd = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(d);
  const today = ymd(new Date());
  const weekAgo = ymd(new Date(Date.now() - 7 * 86_400_000));
  const year = (
    slug: string,
    yearCount: number,
    hours: number,
    yearSpendCents: number,
    dates: string[],
    venues: object[] = [],
  ) =>
    Promise.all([
      page.route(`**/g/${slug}/api/m/session/stats`, (r) =>
        r.fulfill({
          json: {
            yearCount,
            yearSpendCents,
            history: dates.map((date, id) => ({
              id,
              date,
              title: "",
              location: "",
              cents: 0,
              extraCents: 0,
              attended: true,
            })),
          },
        }),
      ),
      page.route(`**/g/${slug}/api/m/session/year`, (r) => r.fulfill({ json: { hours, venues } })),
      page.route(`**/g/${slug}/api/m/session/profile`, (r) =>
        r.fulfill({
          json: { activity: dates.map((date) => ({ date, code: "", title: "", location: "", status: "done" })) },
        }),
      ),
    ]);
  await year(
    "jay",
    41,
    82.5,
    32000,
    [weekAgo, today],
    [
      { name: "CBA Sunnyvale", count: 21 },
      { name: "Bay Badminton", count: 20 },
    ],
  );
  // A week ago is this month's too, unless the month has just begun.
  const jayMonth = weekAgo.slice(0, 7) === today.slice(0, 7) ? 2 : 1;
  // The same venue as one of Jay's, written another way: the two count as one, and it leads.
  await year("coco", 27, 49.5, 22000, [today], [{ name: "bay  badminton", count: 15 }]);
  let asked = 0;
  await page.route("**/g/wed/api/**", (r) => {
    asked++;
    return r.fulfill({ status: 403, json: {} });
  });

  await page.goto("/groups/me");
  // The card a group's 我的 leads with (Ke Li 2026-12-28), here with the account and what adds up over
  // the two groups one is in. Nothing is picked inside it.
  const card = page.locator(".me-card");
  await expect(card).toContainText("kevin@example.com");
  await expect(card.getByRole("button", { name: "更换头像" })).toBeVisible();
  const numbers = page.getByRole("region", { name: "我的数据" });
  await expect(numbers).toContainText(`你的 ${today.slice(0, 4)}`);
  await expect(numbers.locator(".me-nums > div")).toHaveText([
    "68次活动",
    "132小时在场上",
    "$540今年花费",
    `${jayMonth + 1}次本月出勤`,
  ]);
  await expect(numbers).toContainText("2 个群的合计");
  // They stand on the card itself, the court's lines faint behind them (Ke Li 2026-12-30: 「淡球场」).
  await expect(card.locator(".sp-court")).toBeVisible();
  await expect(numbers.locator(".me-nums")).toHaveCSS("border-top-width", "0px");
  await expect(numbers).toContainText("Bay Badminton最常去的球馆 · 35 次");
  // 出勤 of both groups on one map: three times in all, two weeks in a row across the two groups.
  const heat = page.locator(".sp-heat");
  await expect(heat).toContainText("出勤所有群");
  await expect(heat).toContainText("来了 3 次 · 连续 2 周");
  // Today was played with both groups: one square of the map, not two.
  await expect(heat.locator("i.done")).toHaveCount(2);
  await expect(heat).toHaveAttribute("href", "/groups/past?from=me");
  // The new look is the only one (Ke Li 2026-12-28): no row to switch it.
  await expect(page.getByRole("button", { name: /新界面/ })).toHaveCount(0);
  await expect(numbers.getByRole("button")).toHaveCount(0);
  // The badges are each group's own: with two groups, none here.
  await expect(page.locator(".medal")).toHaveCount(0);
  // 我的群: each group, the one still waiting, and the way to another.
  const mine = page.locator("section.card", { has: page.getByRole("heading", { name: "我的群" }) });
  // A group's row leads straight to the group's own 我的: its numbers, badges, 资料, and what is owed.
  await expect(mine.getByRole("link", { name: /SBBC 羽毛球.*群主 · Kevin · 待付 \$23\.92/ })).toHaveAttribute(
    "href",
    "/g/jay/me/profile",
  );
  await expect(mine.locator("div.rs-row:not(.rs-with)")).toContainText("周三夜场");
  await expect(mine.locator("div.rs-row:not(.rs-with)")).toContainText("待审核");
  // A group's invitation is one tap from its row (Ke Li 2026-12-28); the one still waiting has none.
  await expect(mine.getByRole("button", { name: /^邀请朋友加入/ })).toHaveCount(2);
  await mine.getByRole("button", { name: "邀请朋友加入 SBBC 羽毛球" }).click();
  const sheet = page.getByRole("dialog", { name: "邀请朋友加入" });
  await expect(sheet).toBeVisible();
  await expect(page).toHaveURL(/\/groups\/me$/);
  await sheet.locator(".panel-back").click();
  // 删除账号 is the page's last card, by itself, and says what it does; 退出登录 is in the card above.
  const last = page.locator("main section.card").last();
  await expect(last.getByRole("button", { name: /删除账号.*不能恢复/ })).toBeVisible();
  await expect(last.getByRole("button", { name: "退出登录" })).toHaveCount(0);
  await expect(mine.getByRole("link", { name: "加群" })).toHaveAttribute("href", "/groups/join");
  expect(asked).toBe(0);
});

test("我的 of someone in one group has that group's badges under the card", async ({ page }) => {
  await serve(page, null, true);
  await page.route("**/api/groups/avatar", (r) =>
    r.fulfill({ json: { avatar: null, avatarMode: "google", googlePicture: false } }),
  );
  const groups = {
    groups: [
      {
        name: "SBBC 羽毛球",
        color: "#6d8fb0",
        home: "/g/jay",
        member: { name: "Kevin", pending: false, role: "member", unpaidCents: 0 },
        events: [],
      },
    ],
  };
  await page.route("**/api/groups/home", (r) => r.fulfill({ json: groups }));
  await page.route("**/home.json", (r) => r.fulfill({ json: groups }));
  await page.route("**/g/jay/api/m/session/stats", (r) =>
    r.fulfill({ json: { yearCount: 11, yearSpendCents: 11800, history: [] } }),
  );
  await page.route("**/g/jay/api/m/session/year", (r) =>
    r.fulfill({
      json: {
        hours: 58.3,
        milestones: [
          { key: "attendance", value: 11, tier: 1 },
          { key: "hours", value: 58.3, tier: 2 },
        ],
      },
    }),
  );
  await page.goto("/groups/me");
  const numbers = page.getByRole("region", { name: "我的数据" });
  await expect(numbers.locator(".me-nums > div")).toHaveText([
    "11次活动",
    "58.3小时在场上",
    "$118今年花费",
    "0次本月出勤",
  ]);
  // One group: the sum is that group's, so nothing says of how many, and its badges are here too.
  await expect(numbers).not.toContainText("个群的合计");
  await expect(page.locator(".medal")).toHaveText(["出勤11 / 20", "时长58.3 / 100"]);
});

test("活动 leads with what is owed and the soonest events as large cards", async ({ page }) => {
  await serve(page, null, true);
  // The days as the page's own clock has them (Pacific), not the runner's.
  const ymd = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(d);
  const today = ymd(new Date());
  const event = (code: string, startTime: string) => ({
    id: 1,
    code,
    date: today,
    startTime,
    endTime: "23:00",
    location: "Bay Badminton",
    title: "",
    status: "closed",
    headcount: 5,
    signedUp: false,
  });
  const group = (name: string, slug: string, unpaidCents: number, events: object[]) => ({
    name,
    color: "#6d8fb0",
    home: `/g/${slug}`,
    member: { name: "Kevin", pending: false, role: "member", unpaidCents },
    events,
  });
  // Coco's other one was played yesterday evening: over, and still here for 点赞 and 卡路里.
  const yesterday = ymd(new Date(Date.now() - 86_400_000));
  const played = { ...event("26-P", "21:00"), date: yesterday, signedUp: true, played: true };
  const groups = {
    groups: [
      group("SBBC 羽毛球", "jay", 1600, [event("26-A", "19:00")]),
      group("Coco 羽毛球", "coco", 0, [played, event("26-B", "20:00")]),
    ],
  };
  await page.route("**/api/groups/home", (r) => r.fulfill({ json: groups }));
  await page.route("**/home.json", (r) => r.fulfill({ json: groups }));
  await page.goto("/groups/events");
  // What is owed is on top, then the events as large cards, with no card leading to "all": they are below.
  await expect(page.locator(".rs-owe")).toContainText("$16");
  const cards = page.getByRole("group", { name: "今天的活动" });
  const posters = cards.locator("a.sp-poster");
  await expect(posters).toHaveCount(3);
  // The one just played leads them, and opens its own page.
  await expect(posters.first()).toContainText("刚打完");
  await expect(posters.first()).toContainText("点赞 · 卡路里");
  await expect(posters.first()).toHaveAttribute("href", "/g/coco/e/26-P");
  await expect(posters.nth(1)).toHaveAttribute("href", "/g/jay/e/26-A");
  // Today's are not in the list again.
  await expect(page.locator("a.ec")).toHaveCount(0);
  await expect(page.getByText("最近没有活动。")).toHaveCount(0);
  // One's numbers are under 我的, not here.
  await expect(page.getByRole("region", { name: "我的数据" })).toHaveCount(0);
});

test("活动 for someone in no group yet is the way to join one", async ({ page }) => {
  await serve(page, null, true);
  await page.route("**/api/groups/home", (r) => r.fulfill({ json: { groups: [] } }));
  await page.route("**/home.json", (r) => r.fulfill({ json: { groups: [] } }));
  await page.goto("/groups/events");
  await expect(page.getByRole("link", { name: "加群" })).toHaveAttribute("href", "/groups/join");
  await expect(page.getByRole("region", { name: "我的数据" })).toHaveCount(0);
});

/**
 * 分享活动 (Ke Li 2026-12-26): an event's share link, at the website's root, shows that one event to
 * people outside its group; 报名 signs in, applies to the group and signs up in one step.
 */
test("an event's share link shows that event alone, and 报名 joins the group and signs up in one step", async ({
  page,
}) => {
  const TOKEN = "K7MP4XQ9AB2C";
  const shared = {
    group: "SV 周末",
    color: "#6f9a7e",
    review: true,
    title: "",
    date: "2026-12-28",
    startTime: "19:00",
    endTime: "21:00",
    location: "Bay Badminton",
    address: "1404 S 7th St, San Jose, CA 95112",
    noFee: true,
    headcount: 7,
    signedIn: false,
    mine: null as object | null,
  };
  let sent: unknown;
  await page.route(`**/api/groups/shared/${TOKEN}`, (r) => r.fulfill({ json: shared }));
  await page.route("**/api/groups/shared/AAAAAAAAAAAA", (r) =>
    r.fulfill({ status: 404, json: { error: { code: "share_gone", message: "这个链接已经失效" } } }),
  );
  await page.route(`**/api/groups/shared/${TOKEN}/join`, (r) => {
    sent = r.request().postDataJSON();
    return r.fulfill({ json: { state: "pending", name: "SV 周末" } });
  });
  await page.route("**/api/auth/session", (r) => r.fulfill({ json: { signedIn: false } }));
  await page.route("**/home.json", (r) => r.fulfill({ status: 404, json: {} }));
  // Not signed in: the event, and the way in comes back to this page.
  await page.goto(`/e/${TOKEN}`);
  await expect(page.getByText("SV 周末")).toBeVisible();
  await expect(page.getByText("19:00–21:00")).toBeVisible();
  // The app's large card, with the address whole (Ke Li 2026-12-29); its 报名 is the way to sign in.
  const card = page.locator(".sp-poster");
  await expect(card.getByText("Bay Badminton", { exact: true })).toBeVisible();
  await expect(card.getByText("1404 S 7th St, San Jose, CA 95112")).toBeVisible();
  await expect(card.getByText(/7 人/)).toBeVisible();
  await signInLeavesFor(page, `/e/${TOKEN}`, "报名");
  // A sign-in that failed comes back here and says so, with the button again.
  await page.goto(`/e/${TOKEN}?error=cancelled`);
  await expect(page.getByText("你取消了 Google 登录，可以再试一次。")).toBeVisible();
  await expect(page.getByRole("link", { name: "报名", exact: true })).toBeVisible();
  // Signed in and new to the group: the two names, then waiting with the event asked for.
  shared.signedIn = true;
  await page.reload();
  const go = page.getByRole("button", { name: "申请加入并报名" });
  await expect(go).toBeDisabled();
  await page.getByLabel("用户名").fill("Kevin");
  await page.getByLabel(/昵称/).fill("凯文");
  await go.click();
  await expect(page.getByRole("heading", { name: "已申请加入「SV 周末」" })).toBeVisible();
  await expect(page.getByText(/审核通过后会自动为你报名这场活动/)).toBeVisible();
  expect(sent).toMatchObject({ username: "Kevin", wechatNickname: "凯文" });
  // In the group already: on to the event's own page.
  shared.mine = { pending: false, page: "/g/sv-weekend/e/26-1228" };
  await page.reload();
  await expect(page.getByRole("button", { name: "打开活动页面" })).toBeVisible();
  // A link that is over says only that.
  await page.goto("/e/AAAAAAAAAAAA");
  await expect(page.getByRole("heading", { name: "这个链接已经失效" })).toBeVisible();
});
/** Signed out, a page under another has its name and 登录 / 注册 in one bar: in English on a phone they ran into each other. */
for (const width of [390, 320])
  test(`a signed-out page's name stays clear of Sign in / Register at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    await page.addInitScript(() => {
      localStorage.setItem("lang", "en");
    });
    await page.route("**/api/auth/session", (r) => r.fulfill({ json: { signedIn: false } }));
    await page.goto("/no-such-page");
    const name = page.locator(".sp-top-title");
    await expect(name).toHaveText("Page not found");
    const pill = page.getByRole("link", { name: "Sign in / Register" });
    const [a, b, back] = await Promise.all([
      name.boundingBox(),
      pill.boundingBox(),
      page.locator(".sp-top .sp-cir").boundingBox(),
    ]);
    expect(a!.x + a!.width).toBeLessThanOrEqual(b!.x);
    expect(a!.x).toBeGreaterThanOrEqual(back!.x + back!.width);
    expect(b!.x + b!.width).toBeLessThan(width);
  });

/** 退群 (Ke Li 2026-12-26): asked with what it does, done at once, and a group one left stays for what is owed there. */
test("a group one left is listed apart, with what is still owed there and the way back in", async ({ page }) => {
  const SHOTS = process.env.LEAVE_SHOTS;
  // For the pictures only: once a panel has slid in.
  const shot = async (name: string, fullPage = false) => {
    if (!SHOTS) return;
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage });
  };
  await serve(page, null, true);
  await page.route("**/api/groups/avatar", (r) =>
    r.fulfill({ json: { avatar: null, avatarMode: "google", googlePicture: false } }),
  );
  await page.route("**/g/*/api/m/session/stats", (r) => r.fulfill({ json: { yearCount: 12, yearSpendCents: 18000 } }));
  await page.route("**/g/*/api/m/session/year", (r) => r.fulfill({ json: { hours: 24 } }));
  const group = (name: string, home: string, member: object) => ({
    name,
    color: "#6d8fb0",
    home,
    member: { name: "Kevin", pending: false, role: "member", unpaidCents: 0, ...member },
    events: [],
  });
  await page.route("**/api/groups/home", (r) =>
    r.fulfill({
      json: {
        groups: [
          group("SBBC 羽毛球", "/g/jay", {}),
          group("周末羽毛球", "/g/weekend", { left: true, unpaidCents: 1250 }),
        ],
      },
    }),
  );
  await page.goto("/groups/me");
  // A group they left is no group of theirs: not under 我的群, but listed for what is owed.
  const mine = page.locator("section.card", { has: page.getByRole("heading", { name: "我的群" }) });
  await expect(mine.getByRole("link", { name: /周末羽毛球/ })).toHaveCount(0);
  const gone = page.locator("section.card", { has: page.getByRole("heading", { name: "已退出的群" }) });
  await expect(gone.getByRole("button", { name: /周末羽毛球.*待付 \$12\.50/ })).toBeVisible();
  await shot("1-me", true);
  await gone.getByRole("button", { name: /周末羽毛球/ }).click();
  await expect(page.getByRole("link", { name: /去付款.*\$12\.50/ })).toHaveAttribute("href", "/g/weekend/me");
  await expect(page.getByRole("button", { name: "重新加入" })).toBeVisible();
  await shot("4-left-group");
  // Leaving itself is at the end of the group's own 我的 (group-site.spec.ts).
});

test("a group's address shows nothing to who is not in it: sign in, or join with an invite code", async ({ page }) => {
  // What the Worker answers under a 群号 of no group, and under a group's to anyone outside it (gate.ts).
  const who = { signedIn: false };
  await page.route(/\/g\/sv-weekend\/api\//, (r) =>
    r.fulfill({ status: 404, json: { error: { code: "not_found", message: "找不到这个地址" } } }),
  );
  await page.route(
    (url) => url.pathname === "/api/auth/session",
    (r) => r.fulfill({ json: who }),
  );
  await page.route(
    (url) => url.pathname === "/api/public/site",
    (r) => r.fulfill({ json: { title: "Rally约球" } }),
  );
  // A member whose sign-in ran out comes back to the page they asked for.
  await page.goto("/g/sv-weekend/e/26-1228");
  await expect(page.getByRole("heading", { name: "打不开这个页面" })).toBeVisible();
  await expect(page.getByText("这个页面只对群成员开放，请先登录。")).toBeVisible();
  const origin = new URL(page.url()).origin;
  await expect(page.getByRole("link", { name: "用 Google 登录" })).toHaveAttribute(
    "href",
    `${origin}/api/auth/google?next=${encodeURIComponent("/g/sv-weekend/e/26-1228")}`,
  );
  await expect(page.getByText(/SV|周末/)).toHaveCount(0);
  // Signed in and not of the group: the way in is an invite code.
  who.signedIn = true;
  await page.goto("/g/sv-weekend/me");
  await expect(page.getByText("没有这个群，或者你还不是它的成员。")).toBeVisible();
  await expect(page.getByRole("link", { name: "用邀请码加群" })).toHaveAttribute("href", `${origin}/groups/join`);
  await expect(page.getByRole("link", { name: "回到 Rally" })).toHaveAttribute("href", `${origin}/groups`);
  await expect(page.getByRole("link", { name: "用 Google 登录" })).toHaveCount(0);
});

test("历史活动 lists every group's past events on one page, where 自付 is typed and an organizer's open ones lead", async ({
  page,
}) => {
  const SHOTS = process.env.PAST_SHOTS;
  const shot = async (name: string, fullPage = false) => {
    if (!SHOTS) return;
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage });
  };
  await page.clock.setFixedTime(new Date("2026-12-28T20:00:00Z"));
  await serve(page, null, true);
  await page.route("**/api/groups/avatar", (r) =>
    r.fulfill({ json: { avatar: null, avatarMode: "google", googlePicture: false } }),
  );
  await page.route("**/g/*/api/m/session/year", (r) => r.fulfill({ json: { hours: 24 } }));
  const group = (name: string, color: string, home: string, role: string) => ({
    name,
    color,
    home,
    member: { name: "Kevin", pending: false, role, unpaidCents: 0 },
    events: [],
  });
  await page.route("**/api/groups/home", (r) =>
    r.fulfill({
      json: {
        groups: [
          group("SBBC 羽毛球", "#6d8fb0", "/g/jay", "owner"),
          group("周末羽毛球", "#c98a70", "/g/weekend", "member"),
        ],
      },
    }),
  );
  const past = (id: number, code: string, date: string, location: string, amountCents: number | null, more = {}) => ({
    id,
    code,
    date,
    title: "",
    location,
    amountCents,
    attended: true,
    friends: 0,
    paidBy: null,
    kcal: null,
    likes: 0,
    likeOpen: false,
    noFee: false,
    unsettled: false,
    ...more,
  });
  const spent = (id: number, date: string, location: string, cents: number, extraCents: number) => ({
    id,
    date,
    title: "",
    location,
    cents,
    extraCents,
    attended: true,
  });
  let extra = 0;
  let saved: unknown = null;
  await page.route("**/g/jay/api/m/session/events", (r) =>
    r.fulfill({
      json: {
        events: [],
        friendCap: 3,
        history: [
          past(7, "26-1223", "2026-12-23", "Synergy Badminton", 900),
          past(5, "26-1128", "2026-11-28", "Bay Badminton", 1025),
        ],
      },
    }),
  );
  await page.route("**/g/jay/api/m/session/stats", (r) =>
    r.fulfill({
      json: {
        yearCount: 2,
        yearSpendCents: 1925 + extra,
        today: "2026-12-28",
        history: [
          spent(5, "2026-11-28", "Bay Badminton", 1025, 0),
          spent(7, "2026-12-23", "Synergy Badminton", 900, extra),
        ],
      },
    }),
  );
  await page.route("**/g/jay/api/m/session/stats/extra", (r) => {
    saved = r.request().postDataJSON();
    extra = (saved as { cents: number }).cents;
    return r.fulfill({ json: { ok: true } });
  });
  await page.route("**/g/jay/api/m/session/events/7", (r) => r.fulfill({ json: { event: null } }));
  await page.route("**/g/weekend/api/m/session/events", (r) =>
    r.fulfill({
      json: {
        events: [],
        friendCap: 3,
        history: [past(3, "26-1220", "2026-12-20", "CBA Milpitas", null, { noFee: true })],
      },
    }),
  );
  await page.route("**/g/weekend/api/m/session/stats", (r) =>
    r.fulfill({
      json: {
        yearCount: 1,
        yearSpendCents: 1500,
        today: "2026-12-28",
        history: [spent(3, "2026-12-20", "CBA Milpitas", 0, 1500)],
      },
    }),
  );
  const run = (id: number, date: string, status: string) => ({
    id,
    code: `26-${date.slice(5, 7)}${date.slice(8)}`,
    date,
    startTime: "19:00",
    endTime: "21:00",
    location: "Bintang",
    address: "",
    queueRoundMin: null,
    noFee: false,
    unsettled: false,
    title: "",
    deadlineAt: `${date}T03:00:00Z`,
    noDeadline: false,
    status,
    headcount: 8,
    manager: { id: null, name: "Kevin" },
  });
  await page.route("**/g/jay/api/admin/google/events", (r) =>
    r.fulfill({
      json: {
        current: [
          run(9, "2026-12-26", "closed"),
          run(8, "2026-12-19", "finalized"),
          run(10, "2026-12-30", "closed"),
          run(11, "2026-12-31", "open"),
        ],
        past: [],
      },
    }),
  );

  // From the end of 活动.
  await page.goto("/groups/events");
  const entry = page.getByRole("link", { name: /历史活动/ });
  await expect(entry).toHaveAttribute("href", "/groups/past");
  // Its card is no taller than the row, the name in the middle of it (it had a line under it once).
  const card = (await page.locator("section.ph-entry").boundingBox())!;
  const name = (await entry.getByText("历史活动").boundingBox())!;
  expect(card.height).toBeLessThan(70);
  expect(Math.abs(name.y + name.height / 2 - (card.y + card.height / 2))).toBeLessThan(2);
  await shot("1-events");
  await entry.click();
  await expect(page.getByRole("heading", { name: "历史活动" })).toBeVisible();
  // Both groups' events, the newest first, by month with what the month cost.
  await expect(page.locator(".ph-card")).toHaveText([
    /12\/23.*Synergy Badminton.*SBBC.*\$9\.00.*＋自付/,
    /12\/20.*CBA Milpitas.*周末羽毛球.*每人自付场地费.*自付 \$15\.00/,
    /11\/28.*Bay Badminton.*SBBC.*\$10\.25.*＋自付/,
  ]);
  // The date stands clear of the group's edge, as in 活动's list: close to it, never under it.
  const first = page.locator(".ph-card").first();
  const edge = (await first.locator(".g-edge").boundingBox())!;
  const gap = (await first.locator(".ec-date b").boundingBox())!.x - (edge.x + edge.width);
  expect(gap).toBeGreaterThanOrEqual(4);
  expect(gap).toBeLessThanOrEqual(12);
  await expect(page.getByRole("heading", { name: "2026 年 12 月 · 2 场活动 · 共 $24.00" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "2026 年 11 月 · 1 场活动 · 共 $10.25" })).toBeVisible();
  // The Owner's own work: the one to settle and the one being collected, not what is still to come.
  const todo = page.getByRole("region", { name: "等你处理" });
  await expect(todo.getByRole("link")).toHaveCount(2);
  await expect(todo.getByRole("link", { name: /12\/26 Bintang.*还没结算.*去结算/ })).toHaveAttribute(
    "href",
    "/g/jay/admin/google?tab=events&event=9",
  );
  await expect(todo.getByRole("link", { name: /12\/19 Bintang.*待收款.*改账单/ })).toHaveAttribute(
    "href",
    "/g/jay/admin/google?tab=events&event=8",
  );
  await shot("2-past", true);

  // A tap brings the event up; 自付 is saved to its own group and the list shows it.
  await page.locator(".ph-card").first().click();
  const sheet = page.getByRole("dialog", { name: /12\/23.*Synergy Badminton/ });
  await expect(sheet.getByText("$9.00")).toBeVisible();
  await expect(sheet.getByRole("link", { name: /打开活动页面/ })).toHaveAttribute("href", "/g/jay/e/26-1223");
  await sheet.getByRole("textbox", { name: "自付费用" }).fill("abc");
  await sheet.getByRole("button", { name: "保存" }).click();
  await expect(sheet.getByText("请输入金额，比如 15")).toBeVisible();
  await sheet.getByRole("textbox", { name: "自付费用" }).fill("8");
  await expect(sheet.getByText("请输入金额，比如 15")).toHaveCount(0);
  await shot("3-sheet");
  await sheet.getByRole("button", { name: "保存" }).click();
  await expect(sheet).toHaveCount(0);
  expect(saved).toEqual({ eventId: 7, cents: 800 });
  await expect(page.locator(".ph-card").first()).toContainText("自付 $8.00");
  await expect(page.getByRole("heading", { name: "2026 年 12 月 · 2 场活动 · 共 $32.00" })).toBeVisible();

  // On an iPhone 读取 opens its guide over the sheet, not behind it (Ke Li 2026-12-29); 返回 is back on the sheet.
  await page.evaluate(() => Object.defineProperty(navigator, "userAgent", { get: () => "iPhone" }));
  await page.route("**/g/jay/api/m/session/events/7", (r) =>
    r.fulfill({
      json: {
        event: {
          id: 7,
          startTime: "19:00",
          endTime: "21:00",
          kcalOpen: true,
          kcal: null,
          kcalInstall: "https://www.icloud.com/shortcuts/x",
        },
      },
    }),
  );
  await page.locator(".ph-card").first().click();
  await sheet.getByRole("button", { name: "读取", exact: true }).click();
  const guide = page.getByRole("dialog", { name: "读取卡路里" });
  await guide.getByRole("link", { name: "安装快捷指令" }).click({ trial: true });
  await guide.getByRole("button", { name: "已安装，开始读取" }).click({ trial: true });
  await shot("3b-guide");
  await page.keyboard.press("Escape");
  await expect(guide).toHaveCount(0);
  await expect(sheet).toBeVisible();
  await sheet.getByRole("button", { name: "读取", exact: true }).click();
  await guide.getByRole("button", { name: "返回" }).click();
  await expect(guide).toHaveCount(0);
  await expect(sheet).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);

  // One group alone.
  await page.getByRole("button", { name: "选择群" }).click();
  await page.getByRole("menuitemradio", { name: /周末/ }).click();
  await expect(page.locator(".ph-card")).toHaveCount(1);
  await expect(todo).toHaveCount(0);

  // From 我的, where 我的花费 adds the groups up.
  await page.goto("/groups/me");
  // 历史活动 has no row of its own there: 活动's last row is its way in (Ke Li 2026-12-28).
  await expect(page.getByRole("link", { name: "历史活动", exact: true })).toHaveCount(0);
  await shot("4-me", true);
  await page.getByRole("link", { name: "我的花费" }).click();
  await expect(page.getByRole("heading", { name: "我的花费" })).toBeVisible();
  await expect(page.getByText("明细（3 场）")).toBeVisible();
  await shot("5-spend", true);
});

test("a sign-in that knows no picture asks Google for it once, unseen, and comes back to the page", async ({
  page,
}) => {
  await serve(page, null, true);
  const picture: string | null = null;
  await page.route("**/api/auth/session", (r) =>
    r.fulfill({
      json: { signedIn: true, email: "kevin@example.com", picture, ...(!picture && { askPicture: true }) },
    }),
  );
  // Google, which had nothing to say the first time: the page opens again as it was.
  const asked: string[] = [];
  await page.route(/\/api\/auth\/google\?/, (r) => {
    const url = new URL(r.request().url());
    asked.push(url.search);
    return r.fulfill({ status: 302, headers: { Location: url.searchParams.get("next")! } });
  });
  await page.goto("/groups/me");
  await expect.poll(() => asked).toEqual(["?quiet=1&next=%2Fgroups%2Fme"]);
  await expect(page.getByText("kevin@example.com")).toBeVisible();
  // Not again on the next pages, though the picture is still unknown.
  await page.reload();
  await expect(page.getByText("kevin@example.com")).toBeVisible();
  await page.goto("/groups");
  await page.waitForLoadState("networkidle");
  expect(asked).toHaveLength(1);
});

test("Rally asks for the groups' events alongside who is signed in, and for the other tabs before they are tapped", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-12-20T18:00:00Z"));
  await serve(page, null);
  const asked: string[] = [];
  page.on("request", (r) => asked.push(new URL(r.url()).pathname));
  // Who is signed in is slow to answer: the events must not wait for it.
  let answer = () => {};
  const held = new Promise<void>((done) => {
    answer = done;
  });
  await page.route("**/api/groups", async (r) => {
    await held;
    return r.fallback();
  });
  await page.goto("/groups");
  await expect.poll(() => asked.includes("/api/groups/home")).toBe(true);
  answer();
  await expect(page.getByRole("link", { name: /12\/28.*SBBC 羽毛球/ })).toBeVisible();
  // Once: the tab's own question is answered by the one asked ahead. (Later the page asks again what it
  // keeps, after it has told the server of this browser's push: api.ts askAgainSoon.)
  expect(asked.filter((p) => p === "/api/groups/home")).toHaveLength(1);
  // 排行榜 of the group it opens on, 我的's picture and year, and 管理's code: there before a tap.
  for (const path of [
    "/g/jay/api/public/home",
    "/g/jay/api/m/session/points",
    "/api/groups/avatar",
    "/g/jay/api/m/session/year",
  ])
    await expect.poll(() => asked.includes(path)).toBe(true);
  await expect.poll(() => asked.some((p) => /\/assets\/Manage-.*\.js$/.test(p))).toBe(true);
});

test("signed out, Rally asks nothing about groups' events", async ({ page }) => {
  await page.route("**/api/auth/session", (r) => r.fulfill({ json: { signedIn: false } }));
  await page.route("**/api/groups", (r) => r.fulfill({ status: 401, json: { error: { code: "login_required" } } }));
  const asked: string[] = [];
  page.on("request", (r) => asked.push(new URL(r.url()).pathname));
  await page.goto("/groups");
  await expect(page.getByRole("link", { name: "用 Google 登录", exact: true })).toBeVisible();
  expect(asked).not.toContain("/api/groups/home");
});
