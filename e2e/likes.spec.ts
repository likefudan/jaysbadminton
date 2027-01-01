import { type Page, expect, test } from "@playwright/test";
import { MEMBER_SESSION, openEvent } from "./signIn";

const SHOTS = process.env.UI_REVIEW_SCREENSHOTS;

const event = (likes: object) => ({
  id: 1,
  code: "26-1110",
  date: "2030-11-10",
  startTime: "19:00",
  endTime: "21:00",
  location: "Synergy",
  address: "",
  title: "",
  status: "closed",
  deadlineAt: "2030-11-09T00:00:00Z",
  headcount: 5,
  myFriends: [],
  myGuests: [],
  broughtBy: null,
  selfSignedUp: true,
  myStay: { arrive: null, leave: null },
  canEdit: false,
  friendCap: 2,
  organizer: null,
  runByMe: false,
  managerName: "Jay",
  ownerName: "Jay",
  payment: null,
  roster: null,
  queue: null,
  courts: [],
  kcal: null,
  kcalOpen: false,
  kcalUpdate: false,
  kcalInstall: "",
  likes,
});

const people = ["Amy", "Bob", "Cat", "Dan", "Eve", "Fay"].map((name, i) => ({
  id: `M00${i + 1}`,
  name,
  avatar: null,
  liked: false,
}));

const ours = (id: string, zh: string, off = false) => ({ id, zh, tw: null, en: null, builtin: true, off });
/** The group's 称号: some of ours, one of them stopped, and one of its own. */
const TITLES = [
  ours("save", "救球王"),
  ours("partner", "最佳搭档"),
  ours("mood", "气氛担当"),
  ours("smash", "杀球王", true),
  ours("net", "忘交网费"),
  { id: "g1", zh: "铁人", tw: "鐵人", en: "Iron legs", builtin: false, off: false },
];
const got = (id: string, n: number) => ({ ...TITLES.find((x) => x.id === id)!, n });

/** The member's pages, and a 点赞 panel that keeps what is sent; a like may carry `titleMax` 称号. */
async function serve(page: Page, titleMax: number) {
  let liked = new Set<string>();
  const titles = new Map<string, string[]>();
  const state = () => ({
    open: true,
    hours: 24,
    max: 3,
    given: liked.size,
    received: 2,
    got: [],
    people: people.map((p) => ({ ...p, liked: liked.has(p.id), has: titles.get(p.id) ?? [] })),
    titleList: TITLES,
    titleMax,
  });
  await page.route("**/api/auth/session", (route) => route.fulfill({ json: MEMBER_SESSION }));
  await page.route("**/api/m/session/me", (route) =>
    route.fulfill({ json: { id: "M007", username: "Ke", wechatNickname: "ke", active: true, isOwner: false } }),
  );
  for (const path of ["profile", "stats", "push"])
    await page.route(`**/api/m/session/${path}`, (route) =>
      route.fulfill({ status: 503, json: { error: { message: "x" } } }),
    );
  await page.route("**/api/m/session/events/1/likes", (route) => {
    const body = route.request().postDataJSON();
    if (body) {
      liked = new Set(liked);
      if (body.on) liked.add(body.to);
      else liked.delete(body.to);
      if (body.titles) titles.set(body.to, body.titles);
      if (!body.on) titles.delete(body.to);
    }
    return route.fulfill({ json: state() });
  });
  return () => liked.size;
}

/** 点赞 (Ke Li 2026-11-11): from the card, up to 3 people, then the card shows how many were given. */
test("a member likes up to 3 others after the event, anonymously", async ({ page }) => {
  const given = await serve(page, 1);
  await openEvent(page, () => event({ open: true, max: 3, given: given(), received: 2, got: [got("save", 2)] }));
  const row = page.locator(".like-row");
  await expect(row).toContainText("收到 2 个赞");
  await expect(row).toContainText("你还能点 3 个，匿名");
  await expect(page.locator(".like-got")).toHaveText("救球王 ×2");
  if (SHOTS) await row.scrollIntoViewIfNeeded().then(() => page.screenshot({ path: `${SHOTS}/1-card.png` }));

  await row.getByRole("button", { name: "点个赞" }).click();
  const panel = page.getByRole("dialog", { name: "点赞" });
  await expect(panel).toContainText("还能点 3 个");
  for (const name of ["Amy", "Cat", "Eve"]) await panel.getByRole("button", { name }).click();
  // 称号: for the one just liked; another picked takes its place, a second tap takes it off.
  const strip = panel.getByRole("region", { name: "给Eve一个称号" });
  await strip.getByRole("button", { name: "救球王" }).click();
  await strip.getByRole("button", { name: "气氛担当" }).click();
  await expect(panel.locator(".like-title")).toHaveText(["气氛担当"]);
  await strip.getByRole("button", { name: "气氛担当" }).click();
  await expect(panel.locator(".like-title")).toHaveCount(0);
  // 吐槽类 are picked the same way.
  await strip.getByRole("button", { name: "忘交网费" }).click();
  await expect(panel.locator(".like-title")).toHaveText(["忘交网费"]);
  // Tapped again, someone liked is asked about: a title, or the like taken back.
  await panel.getByRole("button", { name: "Cat" }).click();
  await panel.getByRole("button", { name: "收回赞" }).click();
  await expect(panel).toContainText("还能点 1 个");
  await panel.getByRole("button", { name: "Cat" }).click();
  await panel.getByRole("region", { name: "给Cat一个称号" }).getByRole("button", { name: "最佳搭档" }).click();
  await expect(panel).toContainText("3 个赞都点完了");
  await expect(panel.getByRole("button", { name: "Bob" })).toBeDisabled();
  await expect(panel.getByRole("button", { name: "Amy" })).toHaveAttribute("aria-pressed", "true");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/2-panel.png` });

  await panel.getByRole("button", { name: "返回" }).click();
  await expect(row).toContainText("你点了 3 个赞");
  await expect(row.getByRole("button", { name: "修改" })).toBeVisible();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/3-after.png` });
});

/**
 * A group's own 称号 (Ke Li 2026-12-31): its own beside ours, a stopped one no longer to be picked but
 * still shown where it was given, and as many to a like as the group says.
 */
test("a like carries two of the group's 称号 where the group says so", async ({ page }) => {
  const given = await serve(page, 2);
  await openEvent(page, () =>
    event({ open: true, max: 3, given: given(), received: 3, got: [got("g1", 2), got("smash", 1)] }),
  );
  // What they got: the group's own, and one stopped since in grey.
  await expect(page.locator(".like-got span")).toHaveText(["铁人 ×2", "杀球王 ×1"]);
  await expect(page.locator(".like-got .off")).toHaveText("杀球王 ×1");

  await page.locator(".like-row").getByRole("button", { name: "点个赞" }).click();
  const panel = page.getByRole("dialog", { name: "点赞" });
  await panel.getByRole("button", { name: "Amy" }).click();
  const strip = panel.getByRole("region", { name: "给Amy一个称号" });
  await expect(strip).toContainText("可选，最多 2 个");
  await expect(strip.getByRole("button", { name: "杀球王" })).toHaveCount(0);
  await strip.getByRole("button", { name: "铁人" }).click();
  await strip.getByRole("button", { name: "救球王" }).click();
  // In the group's order, and full until one is taken off.
  await expect(panel.locator(".like-title")).toHaveText(["救球王", "铁人"]);
  await expect(strip.getByRole("button", { name: "气氛担当" })).toBeDisabled();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/4-two-titles.png` });
  await strip.getByRole("button", { name: "救球王" }).click();
  await expect(panel.locator(".like-title")).toHaveText(["铁人"]);
  await expect(strip.getByRole("button", { name: "气氛担当" })).toBeEnabled();
});
