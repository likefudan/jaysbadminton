import { expect, test } from "@playwright/test";

/**
 * 管理页 going back (src/web/adminNav.ts): each page one taps into has its own history entry, so
 * the browser's back (the iPhone's edge swipe, Android's back button) goes up one level like 「‹」,
 * a reload stays put, and tabs don't pile up entries.
 */
test("管理页: back goes up one level, reload stays, tabs replace", async ({ page }) => {
  await page.route("**/api/auth/session", (r) => r.fulfill({ json: { signedIn: false } }));
  await page.route("**/api/admin/google/members", (r) =>
    r.fulfill({ json: { pending: [], active: [], inactive: [], deleted: [], viewer: { caps: ["owner"] } } }),
  );
  await page.route("**/api/admin/google/events?*", (r) =>
    r.fulfill({ json: { current: [], past: [], morePast: false } }),
  );
  await page.route("**/api/admin/google/telegram", (r) => r.fulfill({ json: {} }));
  // Everything 高级设置's cards read: one that throws while drawing leaves the page before it on
  // screen, so going back now and then showed 高级设置's bar twice (when this answered {}, and again
  // after AI 每天上限 came without its aiDaily here). Any such throw now fails the test.
  const settings = {
    likes: { hours: 48, pct: 50, titleMax: 1, titles: [] },
    calorieShortcut: { url: "", version: 1 },
    ai: {
      photo: {
        primary: { provider: "azure", model: "m", effort: "low" },
        backup: { provider: "azure", model: "m", effort: "low" },
      },
      notes: {
        primary: { provider: "azure", model: "m", effort: "low" },
        backup: { provider: "azure", model: "m", effort: "low" },
      },
    },
    aiDaily: { cap: 100, used: 0 },
  };
  const thrown: string[] = [];
  page.on("pageerror", (e) => thrown.push(e.message));
  await page.route("**/api/admin/google/settings", (r) => r.fulfill({ json: settings }));
  await page.route("**/api/admin/google/settings/ai-models", (r) =>
    r.fulfill({ json: { models: ["m"], ready: true } }),
  );

  // Where the 管理页 was opened from: going back from its first page leaves it.
  await page.goto("/privacy");
  await page.goto("/admin/google");
  const tabs = page.locator(".tabs");
  await expect(page.getByRole("button", { name: "＋ 新建活动" })).toBeVisible();

  // Tabs replace the entry instead of adding one.
  await tabs.getByRole("button", { name: "成员" }).click();
  await tabs.getByRole("button", { name: "设置" }).click();
  await expect(page).toHaveURL(/\?tab=settings$/);

  // 高级设置 is a menu of its own. Down two levels, then the browser's back twice: one level each.
  await page.getByRole("button", { name: /^高级设置/ }).click();
  await expect(page).toHaveURL(/\?tab=settings&sub=advanced$/);
  await page.getByRole("button", { name: /^球场排队/ }).click();
  await expect(page).toHaveURL(/sub=queue$/);
  await expect(page.locator(".sub-bar").getByRole("button", { name: "高级设置" })).toBeVisible();

  // A reload keeps the page, and 「‹」 still goes back through the same entries.
  await page.reload();
  await expect(page.locator(".sub-bar").getByRole("button", { name: "高级设置" })).toBeVisible();
  await page.goBack();
  // For a moment the page being left can still show its bar too; wait until only one is there.
  await expect(page.getByRole("heading", { name: "高级设置" })).toHaveCount(1);
  await expect(page.getByRole("heading", { name: "高级设置" })).toBeVisible();
  await page.locator(".sub-bar").getByRole("button", { name: "设置" }).click();
  await expect(page).toHaveURL(/\?tab=settings$/);
  await expect(page.getByRole("button", { name: /^外观和公共页面/ })).toBeVisible();

  // A page one level down has the panel-style bar instead of the site's top bar and the tabs.
  await page.getByRole("button", { name: /^收款设置/ }).click();
  await expect(page.locator(".sub-bar")).toContainText("收款设置");
  await expect(tabs).toBeHidden();
  await expect(page.locator(".sp-top")).toBeHidden();
  await page.locator(".sub-bar").getByRole("button", { name: "设置" }).click();
  await expect(tabs).toBeVisible();
  await expect(page).toHaveURL(/\?tab=settings$/);

  // 新建活动 is a level too; the browser's back returns to the list.
  await tabs.getByRole("button", { name: "活动" }).click();
  await page.getByRole("button", { name: "＋ 新建活动" }).click();
  await expect(page).toHaveURL(/\?tab=events&event=new$/);
  await page.goBack();
  await expect(page.getByRole("button", { name: "＋ 新建活动" })).toBeVisible();
  await expect(page).toHaveURL(/\/admin\/google$/);

  // Nothing above piled up: one more back leaves the 管理页 for where it was opened from.
  await page.goBack();
  await expect(page).toHaveURL(/\/privacy$/);

  // Opened straight into a sub-page (as Google sign-in comes back): 「‹」 goes up in place.
  // On a wide screen the page sits beside its list with the site's top bar instead.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/admin/google?tab=settings&sub=pay");
  await page.locator(".sub-bar").getByRole("button", { name: "设置" }).click();
  await expect(page).toHaveURL(/\?tab=settings$/);
  expect(thrown).toEqual([]);
});

// 完成 on a panel takes the panel's own history entry off with history.back(), which arrives a moment
// later. 创建活动 answered before that used to put the new event's address on the panel's entry, and
// the back then brought 新建活动 up again, filled in as it was, with the event already made (seen once
// on a busy CI runner). Here the back is held up, so the answer always comes first.
test("新建活动: created right after 完成 on a panel, it opens the new event and stays there", async ({ page }) => {
  await page.addInitScript(() => {
    const back = history.back.bind(history);
    history.back = () => void setTimeout(back, 400);
  });
  await page.route("**/api/auth/session", (r) => r.fulfill({ json: { signedIn: false } }));
  await page.route("**/api/admin/google/members", (r) =>
    r.fulfill({ json: { pending: [], active: [], inactive: [], deleted: [], viewer: { caps: ["owner"] } } }),
  );
  await page.route("**/api/admin/google/telegram", (r) => r.fulfill({ json: {} }));
  await page.route("**/api/admin/google/events/defaults", (r) =>
    r.fulfill({
      json: {
        startTime: "19:00",
        endTime: "21:00",
        location: "",
        deadlineDays: 1,
        deadlineHours: 0,
        deadlineOn: false,
        address: "",
        locations: [],
        friendCap: 3,
      },
    }),
  );
  let created = 0;
  await page.route("**/api/admin/google/events", (r) => {
    created++;
    return r.fulfill({ json: { id: 7 } });
  });
  await page.route("**/api/admin/google/events?*", (r) =>
    r.fulfill({ json: { current: [], past: [], morePast: false } }),
  );
  await page.route("**/api/admin/google/events/7", (r) => r.fulfill({ status: 404, json: { error: "x" } }));

  await page.goto("/admin/google");
  await page.getByRole("button", { name: "＋ 新建活动" }).click();
  await page.getByLabel("日期", { exact: true }).fill("2030-01-05");
  await page.getByRole("button", { name: /^标题和备注/ }).click();
  await page.getByLabel("备注（选填）").fill("x");
  await page.getByRole("button", { name: "完成" }).click();
  await page.getByRole("button", { name: "创建活动" }).click();
  await expect(page).toHaveURL(/event=7$/);
  await page.waitForTimeout(600); // the held-up back has arrived by now
  await expect(page).toHaveURL(/event=7$/);
  await expect(page.getByRole("button", { name: "创建活动" })).toHaveCount(0);
  expect(created).toBe(1);
  // And going back from the new event leads to the list, as from any event.
  await page.goBack();
  await expect(page.getByRole("button", { name: "＋ 新建活动" })).toBeVisible();
  await expect(page).not.toHaveURL(/event=/);
});

/** A tab gone back to shows its list as it was at once, and the fresh one in its place when it arrives. */
test("管理页: 活动 and 收款 gone back to show what they showed, then what is true now", async ({ page }) => {
  await page.route("**/api/auth/session", (r) => r.fulfill({ json: { signedIn: false } }));
  await page.route("**/api/admin/google/members", (r) =>
    r.fulfill({ json: { pending: [], active: [], inactive: [], deleted: [], viewer: { caps: ["organizer"] } } }),
  );
  const event = (id: number, location: string) => ({
    id,
    code: `26-110${id}`,
    date: "2030-11-18",
    startTime: "20:00",
    endTime: "22:00",
    location,
    title: "",
    status: "open",
    headcount: 3,
  });
  // The first answer comes at once; the ones after wait to be let go.
  let events = 0;
  let inbound = 0;
  const go: (() => void)[] = [];
  const held = () => new Promise<void>((f) => go.push(f));
  await page.route("**/api/admin/google/events?*", async (r) => {
    if (events++ > 0) await held();
    await r.fulfill({ json: { current: [event(1, events > 1 ? "New Gym" : "Old Gym")], past: [], morePast: false } });
  });
  await page.route("**/api/admin/google/inbound", async (r) => {
    if (inbound++ > 0) await held();
    await r.fulfill({ json: { open: [], done: [], ignored: [], deleted: [], refunds: [], payments: [] } });
  });

  await page.goto("/admin/google");
  const tabs = page.locator(".tabs");
  await expect(page.getByText("Old Gym")).toBeVisible();
  await tabs.getByRole("button", { name: "收款" }).click();
  await expect(page.getByRole("heading", { name: "待确认" })).toBeVisible();

  // Back on 活动 while its list is still being asked for: the old one is there, no grey shapes.
  await tabs.getByRole("button", { name: "活动" }).click();
  await expect(page.getByText("Old Gym")).toBeVisible();
  await expect(page.locator(".sp-skel")).toHaveCount(0);
  await expect.poll(() => go.length).toBe(1);
  go.shift()?.();
  await expect(page.getByText("New Gym")).toBeVisible();

  await tabs.getByRole("button", { name: "收款" }).click();
  await expect(page.getByRole("heading", { name: "待确认" })).toBeVisible();
  await expect(page.locator(".sp-skel")).toHaveCount(0);
  await expect.poll(() => go.length).toBe(1);
  go.shift()?.();
});
