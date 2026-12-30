import { expect, test, type Page } from "@playwright/test";

/**
 * 推送通知 on a member's pages. The browser's push service is stubbed (a test browser has none);
 * what's checked is the page: the offer on 我的活动, the card on 个人信息, and what they send.
 */
/** What 发送测试通知 is answered, in order; then "sent". */
const tested: { result: string; status?: number }[] = [];

// Any valid P-256 point will do for the stub.
const KEY = "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM";

async function member(page: Page) {
  const sent: { path: string; body: any }[] = [];
  await page.route("**/api/auth/session", (route) =>
    route.fulfill({ json: { enabled: false, signedIn: false, hasMember: false } }),
  );
  await page.route("**/api/m/tok/me", (route) =>
    route.fulfill({ json: { id: "M007", username: "Dawei", wechatNickname: "dawei", active: true, isOwner: false } }),
  );
  await page.route("**/api/m/tok/events", (route) =>
    route.fulfill({ json: { events: [], history: [], friendCap: 3 } }),
  );
  await page.route("**/api/m/tok/profile", (route) =>
    route.fulfill({ status: 503, json: { error: { message: "x" } } }),
  );
  await page.route("**/api/m/tok/stats", (route) => route.fulfill({ status: 503, json: { error: { message: "x" } } }));
  await page.route("**/api/m/tok/push", (route) =>
    route.fulfill({
      json: {
        publicKey: KEY,
      },
    }),
  );
  await page.route("**/api/m/tok/push/*", async (route) => {
    sent.push({ path: new URL(route.request().url()).pathname, body: route.request().postDataJSON() });
    await route.fulfill({ json: { ok: true } });
  });
  await page.route("**/api/m/tok/push/test", (route) => route.fulfill({ json: tested.shift() ?? { result: "sent" } }));
  await page.addInitScript(() => {
    // Kept across reloads, as a real subscription is.
    const fake = () => ({
      endpoint: "https://fcm.googleapis.com/fcm/send/test",
      options: { applicationServerKey: null },
      toJSON: () => ({ endpoint: "https://fcm.googleapis.com/fcm/send/test", keys: { p256dh: "p", auth: "a" } }),
      unsubscribe: async () => {
        localStorage.removeItem("fake-push");
        return true;
      },
    });
    // Headless browsers start with notifications denied; this one hasn't been asked yet.
    Object.defineProperty(Notification, "permission", {
      get: () => localStorage.getItem("fake-permission") ?? "default",
    });
    Notification.requestPermission = async () => {
      localStorage.setItem("fake-permission", "granted");
      return "granted";
    };
    PushManager.prototype.subscribe = async () => {
      localStorage.setItem("fake-push", "1");
      return fake() as any;
    };
    PushManager.prototype.getSubscription = async () => (localStorage.getItem("fake-push") ? (fake() as any) : null);
  });
  return sent;
}

test("我的活动 offers push once; 不用了 keeps it away", async ({ page }) => {
  await member(page);
  await page.goto("/m/tok");
  const offer = page.getByText("开启推送，新活动开始报名、账单出来时第一时间知道。");
  await expect(offer).toBeVisible();
  await page.getByRole("button", { name: "不用了" }).click();
  await expect(offer).toBeHidden();
  await page.reload();
  await expect(page.getByRole("heading", { name: "你好，Dawei" })).toBeVisible();
  await expect(offer).toBeHidden();
});

test("个人信息 turns push on and off for this browser", async ({ page }) => {
  const sent = await member(page);
  await page.goto("/m/tok/profile");
  const row = page.getByRole("button", { name: /推送通知/ });
  await expect(row).toContainText("未开启");
  await row.click();
  const card = page.locator(".set-item", { has: row });
  await card.getByRole("button", { name: "开启推送" }).click();
  await expect(row).toContainText("已开启");
  await expect(card.getByRole("button", { name: "关闭推送" })).toBeVisible();
  expect(sent).toEqual([
    {
      path: "/api/m/tok/push/subscribe",
      body: { endpoint: "https://fcm.googleapis.com/fcm/send/test", keys: { p256dh: "p", auth: "a" }, welcome: true },
    },
  ]);
  // The service worker that shows them is registered, and knows which page a tap opens.
  expect(await page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration("/"))?.active)).toBe(true);
  expect(await page.evaluate(async () => (await (await caches.open("push")).match("/push-home"))?.text())).toBe(
    "/m/tok",
  );

  // 发送测试通知 says what became of it; a refusal names the push service's code.
  tested.push({ result: "sent" }, { result: "refused", status: 403 });
  await card.getByRole("button", { name: "发送测试通知" }).click();
  await expect(card.getByRole("status")).toContainText("已发出，几秒内会收到");
  await card.getByRole("button", { name: "发送测试通知" }).click();
  await expect(card.getByRole("status")).toContainText("代码 403");

  // Someone else's page in this browser (another member turned it on here) doesn't take it over.
  await page.evaluate(async () => (await caches.open("push")).put("/push-member", new Response("M999")));
  await page.reload();
  await row.click();
  await expect(card.getByRole("button", { name: "改为推送给我" })).toBeVisible();
  await page.evaluate(async () => (await caches.open("push")).put("/push-member", new Response("M007")));
  await page.reload();
  await row.click();

  await card.getByRole("button", { name: "关闭推送" }).click();
  await expect(card.getByRole("button", { name: "开启推送" })).toBeVisible();
  expect(sent.at(-1)).toEqual({
    path: "/api/m/tok/push/unsubscribe",
    body: { endpoint: "https://fcm.googleapis.com/fcm/send/test" },
  });
});

test("接收哪些通知: a switch per kind of one's role, saved as it is flipped", async ({ page }) => {
  await member(page);
  const all = ["event", "start", "bill", "roster", "deadline", "settle", "money", "join"];
  const off = new Set<string>();
  const kinds = () => all.map((id) => ({ id, on: !off.has(id) }));
  await page.route("**/api/m/tok/push", (route) => route.fulfill({ json: { publicKey: KEY, kinds: kinds() } }));
  const asked: unknown[] = [];
  await page.route("**/api/m/tok/push/kinds", async (route) => {
    const body = route.request().postDataJSON();
    asked.push(body);
    if (body.on) off.delete(body.kind);
    else off.add(body.kind);
    await route.fulfill({ json: { kinds: kinds() } });
  });
  await page.goto("/m/tok/profile");
  const row = page.getByRole("button", { name: /推送通知/ });
  await row.click();
  const card = page.locator(".set-item", { has: row });
  await card.getByRole("button", { name: "开启推送" }).click();
  await expect(row).toContainText("已开启");
  await expect(card.getByRole("heading", { name: "接收哪些通知" })).toBeVisible();
  await expect(card.getByRole("switch")).toHaveCount(8);
  await expect(card.getByRole("switch", { name: /入群申请/ })).toBeChecked();
  await expect(card.getByText("管理员和组织者变动")).toHaveCount(0);
  if (process.env.PUSH_SHOTS) await card.screenshot({ path: `${process.env.PUSH_SHOTS}/kinds.png` });
  await card.getByRole("switch", { name: /新活动/ }).click();
  await expect(card.getByRole("switch", { name: /新活动/ })).not.toBeChecked();
  expect(asked).toEqual([{ kind: "event", on: false }]);
  await card.getByRole("switch", { name: /新活动/ }).click();
  await expect(card.getByRole("switch", { name: /新活动/ })).toBeChecked();
});
