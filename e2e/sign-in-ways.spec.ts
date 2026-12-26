import { expect, test, type Page } from "@playwright/test";

/**
 * 登录方式 under Rally's 我的 › 账号, and the question an Apple ID the website has never seen gets
 * (src/web/pages/rally/SignIns.tsx; Ke Li 2026-12-25: Apple 和 Google 登录共用一个账号). The API is
 * answered here; test/logins.test.ts has what the server does.
 */
// The new look, as a visitor gets it.
test.use({ storageState: { cookies: [], origins: [] } });

type Way = { provider: "google" | "apple"; email: string; first: boolean };
async function serve(page: Page, o: { ways: Way[]; groups?: boolean; email?: string }) {
  const state = { ways: o.ways, sent: [] as { path: string; body: any }[], clash: false, switched: false };
  const email = o.email ?? "kevin@example.com";
  const group = {
    name: "SBBC 羽毛球",
    color: "#6d8fb0",
    home: "/g/jay",
    member: { name: "Kevin", nickname: "", pending: false, role: "member", unpaidCents: 0 },
    events: [],
  };
  const home = { groups: o.groups === false ? [] : [group] };
  await page.route("**/api/auth/session", (r) => r.fulfill({ json: { signedIn: true, email } }));
  await page.route("**/api/groups/home", (r) => r.fulfill({ json: home }));
  await page.route("**/home.json", (r) => r.fulfill({ json: home }));
  await page.route("**/api/groups/avatar", (r) =>
    r.fulfill({ json: { avatar: null, avatarMode: "none", googlePicture: null } }),
  );
  await page.route("**/api/groups", (r) =>
    r.fulfill({
      json: {
        email,
        ways: state.ways.map((w) => w.provider),
        role: null,
        rally: true,
        manages: false,
        groups: o.groups === false ? [] : [{ slug: "jay", name: group.name, color: group.color, role: "member" }],
        application: null,
        applyAfter: null,
        waiting: 0,
      },
    }),
  );
  await page.route("**/api/groups/logins", (r) =>
    r.fulfill({ json: { ways: state.ways, can: { apple: true, google: true } } }),
  );
  await page.route("**/api/groups/logins/link", (r) => {
    const body = r.request().postDataJSON();
    state.sent.push({ path: "link", body });
    if (state.clash)
      return r.fulfill({ status: 409, json: { error: { code: "accounts_clash", message: "周二羽毛球" } } });
    if (!state.switched) state.ways = [...state.ways, { provider: body.provider, email: "", first: false }];
    return r.fulfill({ json: { ok: true, switched: state.switched } });
  });
  await page.route("**/api/groups/logins/unlink", (r) => {
    const body = r.request().postDataJSON();
    state.sent.push({ path: "unlink", body });
    state.ways = state.ways.filter((w) => w.provider !== body.provider);
    return r.fulfill({ json: { ways: state.ways } });
  });
  return state;
}

/** The iPhone app, whose own Apple and Google sheets answer with a token. */
const asApp = (page: Page) =>
  page.addInitScript(() => {
    const kept: Record<string, string> = {
      "app-config": '{"googleIosClientId":"g"}',
      "app-pass": "p",
      "app-account": '{"provider":"apple","email":"k@x.co"}',
    };
    Object.assign(window, {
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
            login: async (o: { provider: string }) => ({
              result: { idToken: `token-${o.provider}`, authorizationCode: "code" },
            }),
          },
        },
      },
    });
  });

const GOOGLE: Way = { provider: "google", email: "kevin@example.com", first: true };

test("on the web 登录方式 shows the ways in, and says where Apple is linked", async ({ page }) => {
  await serve(page, { ways: [GOOGLE] });
  await page.goto("/groups/me");
  const row = page.getByRole("button", { name: /登录方式/ });
  await expect(row).toContainText("Google");
  await row.click();
  const panel = page.getByRole("dialog", { name: "登录方式" });
  await expect(panel.locator(".ways-row")).toHaveText([
    /Google\s*kevin@example\.com\s*已绑定/,
    /Apple\s*请在 iPhone App 的这一页绑定/,
  ]);
  // No sheet of the phone's here: nothing to press.
  await expect(panel.getByRole("button", { name: "绑定" })).toHaveCount(0);
  await expect(panel.getByText("只有一种登录方式时不能解绑。")).toBeVisible();
});

test("in the app Apple is linked with the phone's sheet, and can be taken off again", async ({ page }) => {
  const state = await serve(page, { ways: [GOOGLE] });
  await asApp(page);
  await page.goto("/groups/me");
  await page.getByRole("button", { name: /登录方式/ }).click();
  const panel = page.getByRole("dialog", { name: "登录方式" });
  await panel.getByRole("button", { name: "绑定" }).click();
  await expect(panel.locator(".ways-row").nth(1)).toHaveText(/Apple\s*已隐藏邮箱\s*解绑/);
  expect(state.sent).toEqual([{ path: "link", body: { provider: "apple", token: "token-apple", code: "code" } }]);
  // The one the account was made with has no 解绑.
  await expect(panel.locator(".ways-row").first().getByRole("button")).toHaveCount(0);
  await panel.getByRole("button", { name: "解绑" }).click();
  await page.getByRole("button", { name: "确定" }).click();
  await expect(panel.locator(".ways-row").nth(1)).toHaveText(/Apple\s*还没有绑定\s*绑定/);
  expect(state.sent[1]).toEqual({ path: "unlink", body: { provider: "apple" } });

  // An Apple ID that has groups of its own is not merged: said, with whom to write to.
  state.clash = true;
  await panel.getByRole("button", { name: "绑定" }).click();
  const notice = panel.getByRole("alert");
  await expect(notice).toContainText("这个 Apple 账号已经有自己的资料");
  await expect(notice).toContainText("它已经加入了「周二羽毛球」");
  await expect(notice.getByRole("link", { name: "联系网站维护者帮忙合并" })).toHaveAttribute("href", /^mailto:/);
});

test("an Apple ID in no group is asked once whether it used Google before", async ({ page }) => {
  const apple: Way = { provider: "apple", email: "", first: true };
  const state = await serve(page, { ways: [apple], groups: false, email: "x7@privaterelay.appleid.com" });
  await asApp(page);
  await page.goto("/groups");
  await expect(page.getByRole("heading", { name: "以前用 Google 登录过吗？" })).toBeVisible();
  await expect(page.getByText("还没有找到你加入的群")).toHaveCount(0);
  // 「用过」: Google's sheet, and this page goes on as that account.
  state.switched = true;
  const again = page.waitForEvent("load");
  await page.getByRole("button", { name: "用过，用 Google 登录并绑定" }).click();
  await again;
  expect(state.sent).toEqual([{ path: "link", body: { provider: "google", token: "token-google" } }]);
  // Not asked a second time on this phone.
  await expect(page.getByText("还没有找到你加入的群")).toBeVisible();
  await expect(page.getByRole("heading", { name: "以前用 Google 登录过吗？" })).toHaveCount(0);
});

test("「没用过」 goes on as someone new; in a browser, or with Google already, nobody is asked", async ({ page }) => {
  const apple: Way = { provider: "apple", email: "", first: true };
  await serve(page, { ways: [apple], groups: false });
  await page.goto("/groups");
  // A browser has no Google sheet to link with.
  await expect(page.getByText("还没有找到你加入的群")).toBeVisible();
  await expect(page.getByRole("heading", { name: "以前用 Google 登录过吗？" })).toHaveCount(0);
  await asApp(page);
  await page.reload();
  await page.getByRole("button", { name: "没用过，我是新来的" }).click();
  await expect(page.getByText("还没有找到你加入的群")).toBeVisible();
  await page.reload();
  await expect(page.getByText("还没有找到你加入的群")).toBeVisible();
  await expect(page.getByRole("heading", { name: "以前用 Google 登录过吗？" })).toHaveCount(0);
});
