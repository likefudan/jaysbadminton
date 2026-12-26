import { expect, test, type Page } from "@playwright/test";

/**
 * A group's pages below /g/<slug> on the website of all groups (src/web/base.ts). The API is answered
 * here: only the test site has such groups. Asking anywhere but below the group's address fails.
 */
const G = "/g/sv-weekend";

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
  await expect(page.getByRole("banner").getByRole("link", { name: "Sunnyvale 周末羽毛球" })).toBeVisible();
  // As tall as Rally's (groups.spec.ts), whatever buttons it has at its end.
  expect((await page.getByRole("banner").boundingBox())!.height).toBe(56);
  await expect(page.locator("html")).toHaveAttribute("data-accent", "forest");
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
  await expect(page.locator("html")).toHaveAttribute("data-accent", "forest");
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
  // These pages ask "are you sure" with the browser's own box.
  page.on("dialog", (d) => void d.accept());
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
  let asked = "";
  page.once("dialog", (d) => {
    asked = d.message();
    void d.accept();
  });
  await page.getByRole("button", { name: "接受，当群主" }).click();
  expect(asked).toContain("你就是这个群的群主，Kevin 变成管理员");
  await expect.poll(() => accepted).toBe(1);
  await expect(page.getByRole("heading", { name: "Kevin 想请你来当群主" })).toHaveCount(0);
});

test("a group that moved here goes on with its 群主密码 until its Owner sets a PIN", async ({ page }) => {
  await serve(page, true, { role: "owner" });
  const viewer = { id: "1", role: "owner", caps: ["owner", "group"] };
  const members = { pending: [], active: [], inactive: [], deleted: [], organizers: null, viewer };
  await page.route(`**${G}/api/admin/google/members`, (r) => r.fulfill({ json: members }));
  page.on("dialog", (d) => void d.accept());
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
test("beside the 总入口, the group's name opens the way to one's other groups and to Rally", async ({ page }) => {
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
  const group = (name: string, home: string, events: object[] = []) => ({ name, color: "#6d8fb0", home, events });
  let asked = 0;
  await page.route("**/api/groups/home", (r) => {
    asked++;
    return r.fulfill({
      json: {
        groups: [
          group("Sunnyvale 周末羽毛球", G, [{ date: "2026-12-28", startTime: "19:00" }]),
          group("早鸟", "/g/early-birds"),
          group("SBBC", "https://sbbc.example.com"),
        ],
      },
    });
  });
  await page.goto(`${G}/me`);
  const bar = page.getByRole("banner");
  const name = bar.getByRole("button", { name: "Sunnyvale 周末羽毛球" });
  await expect(name).toBeVisible();
  // Nothing else in the bar but 文A: no 我的群, no picture (they are under 我的), and it is as tall as Rally's.
  await expect(bar.getByRole("button")).toHaveCount(2);
  await expect(bar.getByRole("button", { name: /语言/ })).toBeVisible();
  await expect(bar.getByRole("link")).toHaveCount(0);
  expect((await bar.boundingBox())!.height).toBe(56);
  // The tabs are at the bottom in a browser too, as on Rally's own pages.
  // 群组 stays in them, first as in Rally (Ke Li 2026-12-25): the way to another group without the menu.
  const tabs = page.getByRole("navigation", { name: "主导航" }).getByRole("link");
  await expect(tabs).toHaveText(["群组", "活动", "排行榜", "我的"]);
  await expect(tabs.first()).toHaveAttribute("href", new URL("/", page.url()).href);
  await expect(tabs.first()).not.toHaveAttribute("aria-current");
  // The website is asked for the groups only once the menu opens.
  expect(asked).toBe(0);
  await name.click();
  const menu = page.getByRole("menu", { name: "切换群" });
  const rows = menu.getByRole("menuitem");
  await expect(rows).toHaveText([
    /Sunnyvale 周末羽毛球.*12\/28.*19:00 有活动/,
    /早鸟.*最近没有活动/,
    /SBBC/,
    /所有的群.*群组、加群/,
  ]);
  await expect(rows.nth(0)).toHaveAttribute("aria-current", "true");
  await expect(rows.nth(1)).toHaveAttribute("href", new URL("/g/early-birds/me", page.url()).href);
  await expect(rows.nth(2)).toHaveAttribute("href", "https://sbbc.example.com/me");
  await expect(rows.nth(3)).toHaveAttribute("href", new URL("/", page.url()).href);
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await name.click();
  await name.click();
  expect(asked).toBe(1);

  // The new look (Ke Li 2026-12-24): the name is a pill with the same menu. A few groups only, the one
  // on screen first and then the ones opened most lately; 「所有的群」 says how many more there are.
  await page.unroute("**/api/groups/home");
  const many = ["a", "b", "c", "d", "e", "f"].map((x) => group(`群 ${x}`, `/g/group-${x}`));
  await page.route("**/api/groups/home", (r) =>
    r.fulfill({ json: { groups: [...many, group("Sunnyvale 周末羽毛球", G)] } }),
  );
  await page.evaluate(() => {
    localStorage.setItem("ui-sport", "1");
    localStorage.setItem("groups-recent", JSON.stringify([`${location.origin}/g/group-e`]));
  });
  await page.goto(`${G}/me/profile`);
  const pill = page.locator("button.sp-group");
  await expect(pill).toHaveText("Sunnyvale 周末羽毛球");
  // The new look's tabs begin with 群组 as well, and all of them are on a phone's screen.
  const capsule = page.locator("nav.app-tabs.sp-tabs");
  await expect(capsule.getByRole("link")).toHaveText(["群组", "活动", "排行榜", "我的"]);
  await expect(capsule.getByRole("link", { name: "群组" })).toHaveAttribute("href", new URL("/", page.url()).href);
  const strip = (await capsule.boundingBox())!;
  expect(strip.x).toBeGreaterThanOrEqual(0);
  expect(strip.x + strip.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  await pill.click();
  await expect(rows).toHaveText([
    /Sunnyvale 周末羽毛球/,
    /群 e/,
    /群 a/,
    /群 b/,
    /群 c/,
    /所有的群.*还有 2 个群、加群/,
  ]);
  await expect(rows.nth(5)).toHaveAttribute("href", new URL("/", page.url()).href);
  // The whole menu is on the screen, under the pill.
  const box = (await menu.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  expect(box.y).toBeGreaterThan((await pill.boundingBox())!.y);
  await page.evaluate(() => localStorage.setItem("ui-sport", "0"));

  // The app to add to a home screen is Rally, not this group (Ke Li 2026-12-24): its manifest and name.
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
    "href",
    new URL("/manifest.webmanifest?lang=zh-CN", page.url()).href,
  );
  await expect(page.locator('meta[name="apple-mobile-web-app-title"]')).toHaveAttribute("content", "Rally约球");
  await page.evaluate(() => {
    const e = new Event("beforeinstallprompt", { cancelable: true });
    Object.assign(e, { prompt: async () => {}, userChoice: Promise.resolve({ outcome: "dismissed" }) });
    dispatchEvent(e);
  });
  await expect(page.getByRole("button", { name: /安装 App.*Rally约球：一个 App 里有你所有的群/ })).toBeVisible();

  // Signed out there is no menu: the name leads home, and 登录 and 文A are at the bar's end.
  await page.unroute(/\/api\//);
  await serve(page, false);
  await page.route(`**${G}/api/public/site`, (r) =>
    r.fulfill({ json: { title: "Sunnyvale 周末羽毛球", theme: "minimal-forest", rally: true } }),
  );
  await page.goto(`${G}/`);
  await expect(bar.getByRole("link", { name: "Sunnyvale 周末羽毛球" })).toBeVisible();
  await expect(bar.getByRole("link", { name: "登录 / 注册" })).toBeVisible();
  await expect(bar.getByRole("button", { name: /语言/ })).toBeVisible();
  expect((await bar.boundingBox())!.height).toBe(56);
});

/** In the app the same menu, asked with the app's pass; another group and Rally open through the app's first page. */
test("in the app the group's name opens the same menu, and a group opens through the app's first page", async ({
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
  const group = (name: string, home: string) => ({ name, color: "#6d8fb0", home, events: [] });
  await page.route("**/api/app/home", (r) =>
    r.fulfill({ json: { pass: "p", groups: [group("Sunnyvale 周末羽毛球", G), group("早鸟", "/g/early-birds")] } }),
  );
  await page.route("https://localhost/**", (r) =>
    r.fulfill({ contentType: "text/html", body: "the app's first page" }),
  );
  await page.goto(`${G}/me`);
  const name = page.getByRole("banner").getByRole("button", { name: "Sunnyvale 周末羽毛球" });
  await name.click();
  const rows = page.getByRole("menu", { name: "切换群" }).getByRole("menuitem");
  await expect(rows).toHaveText([/Sunnyvale 周末羽毛球/, /早鸟/, /所有的群/]);
  await rows.nth(2).click();
  await expect(page).toHaveURL("https://localhost/?groups=1");
  await page.goto(`${G}/me`);
  await name.click();
  await rows.nth(1).click();
  const other = encodeURIComponent(new URL("/g/early-birds", "http://x").pathname);
  await expect(page).toHaveURL(new RegExp(`^https://localhost/\\?enter=.*${other}&path=%2Fme$`));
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
