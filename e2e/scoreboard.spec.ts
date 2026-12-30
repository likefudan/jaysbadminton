import { expect, type Page, test } from "@playwright/test";

/** 计分板 (Ke Li 2026-12-30): 小工具 on 我的, and a match of a 比赛 (tournament.spec.ts). */
const SHOTS = process.env.UI_REVIEW_SCREENSHOTS;
const shot = async (page: Page, name: string) => {
  if (!SHOTS) return;
  await page.waitForTimeout(450); // the flash of a tap, a panel sliding in
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
};

async function open(page: Page) {
  await page.addInitScript(() => localStorage.setItem("ui-sport", "1"));
  await page.route("**/api/public/site", (r) =>
    r.fulfill({ json: { title: "Rally约球", theme: "court-coral", groups: true, rally: true } }),
  );
  await page.route("**/api/auth/session", (r) => r.fulfill({ json: { signedIn: true, email: "kevin@example.com" } }));
  await page.route("**/api/groups/home", (r) => r.fulfill({ json: { groups: [] } }));
  await page.route("**/api/groups", (r) =>
    r.fulfill({ json: { email: "kevin@example.com", role: null, rally: true, groups: [], manages: false } }),
  );
  await page.goto("/groups/me");
  await shot(page, "0-me");
  await page.getByRole("button", { name: /计分板/ }).click();
}

const half = (page: Page, name: string) => page.getByRole("button", { name: new RegExp(`^${name} \\d+ 分`) });
/** Two taps close together count once, so each is given its time. */
async function taps(page: Page, name: string, n: number) {
  for (let i = 0; i < n; i++) {
    await page.clock.runFor(400);
    await half(page, name).click();
  }
}
/** Which side is on the left half of the board as it is read. */
const left = (page: Page) =>
  page.locator(".sb-half").evaluateAll((els) => {
    const first = els.find((e) => (e as HTMLElement).style.order === "0")!;
    return first.getAttribute("aria-label")!.split(" ")[0];
  });

test("a match on the board: points, undo, changing ends, and picking up where it was left", async ({ page }) => {
  await page.clock.install();
  await open(page);
  await shot(page, "1-setup");
  await page.getByLabel("右边").fill("小明");
  await page.getByRole("button", { name: "15 分" }).click();
  await page.getByRole("button", { name: "开始计分" }).click();
  await expect(half(page, "红队")).toHaveAccessibleName(/^红队 0 分.*红队发球$/);
  await taps(page, "小明", 3);
  await expect(half(page, "小明")).toHaveAccessibleName(/^小明 3 分.*小明发球$/);
  // A second touch right after the first is a slip.
  await half(page, "小明").click();
  await expect(half(page, "小明")).toHaveAccessibleName(/^小明 3 分/);
  await page.getByRole("button", { name: "撤回" }).click();
  await expect(half(page, "小明")).toHaveAccessibleName(/^小明 2 分/);
  await shot(page, "2-upright");

  // Closed half-way and opened again, after a reload too.
  await page.getByRole("button", { name: "更多" }).click();
  await page.getByRole("button", { name: "退出计分板" }).click();
  await page.reload();
  await page.getByRole("button", { name: /计分板/ }).click();
  await page.getByRole("button", { name: "接着记 0 : 2" }).click();

  await page.setViewportSize({ width: 844, height: 390 });
  await taps(page, "红队", 15);
  const say = page.getByRole("alertdialog");
  await expect(say).toContainText("第 1 局红队赢，换场地15 : 2");
  await shot(page, "3-ends");
  // Taken back and won again, it asks again.
  await say.getByRole("button", { name: "撤回上一分" }).click();
  await expect(half(page, "红队")).toHaveAccessibleName(/^红队 14 分/);
  await taps(page, "红队", 1);
  expect(await left(page)).toBe("红队");
  await say.getByRole("button", { name: "屏幕上换边" }).click();
  await expect(say).toHaveCount(0);
  expect(await left(page)).toBe("小明");
  await taps(page, "小明", 12);
  await taps(page, "红队", 9);
  await shot(page, "4-second");
  await taps(page, "红队", 6);
  await expect(say).toContainText("红队赢了2 : 15　12 : 15");
  await shot(page, "5-over");
  await say.getByRole("button", { name: "再来一场" }).click();
  await expect(half(page, "红队")).toHaveAccessibleName(/^红队 0 分/);
});

test("a phone turned end for end keeps each side on its own half of the screen", async ({ page }) => {
  await page.addInitScript(() => {
    let a = 90;
    Object.defineProperty(screen.orientation, "angle", { get: () => a });
    (window as any).turn = (to: number) => {
      a = to;
      screen.orientation.dispatchEvent(new Event("change"));
    };
  });
  await page.setViewportSize({ width: 844, height: 390 });
  await open(page);
  await page.getByRole("button", { name: "开始计分" }).click();
  expect(await left(page)).toBe("红队");
  await page.evaluate(() => (window as any).turn(270));
  await expect.poll(() => left(page)).toBe("绿队");
  await page.evaluate(() => (window as any).turn(90));
  await expect.poll(() => left(page)).toBe("红队");
});

test("with rotation locked, the words turn with the phone and the sides stay where they were", async ({ page }) => {
  await page.clock.install();
  await open(page);
  await page.getByRole("button", { name: "一局" }).click();
  await page.getByRole("button", { name: "三局两胜" }).click();
  await page.getByRole("button", { name: "开始计分" }).click();
  const top = async (name: string) => (await half(page, name).boundingBox())!.y;
  await taps(page, "绿队", 21);
  await page.getByRole("button", { name: "手机转半圈" }).click();
  expect(await top("红队")).toBeLessThan(await top("绿队"));
  await expect(page.locator(".sb-board")).toHaveAttribute("style", /rotate\(270deg\)/);
  await page.getByRole("button", { name: "撤回" }).waitFor();
  await page.goBack();
  await expect(page.locator(".sb-board")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "接着记 0 : 0" })).toBeVisible();
});
