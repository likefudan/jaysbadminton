import { expect, test, type Page } from "@playwright/test";

/**
 * 显示今天 (Ke Li 2026-12-29): a switch under 我的 › 外观, off unless turned on. On, the bar is 今天 · 活动 ·
 * 排行榜 · 我的 with 管理 as a round button beside it, 今天 has the day's events and what goes on at them,
 * and 活动 is the plain list. Off, everything is as it was. The API is answered here.
 */
test.use({
  storageState: {
    cookies: [],
    origins: [{ origin: "http://localhost:8788", localStorage: [{ name: "ui-sport", value: "1" }] }],
  },
});

// Tuesday 2026-12-29, 18:00 in the test browser's zone (America/Los_Angeles).
const NOW = new Date("2026-12-30T02:00:00Z");
const TODAY = "2026-12-29";
const iso = (min: number) => new Date(NOW.getTime() + min * 60_000).toISOString();

type Ev = Record<string, unknown>;
const ev = (over: Ev): Ev => ({
  id: 1,
  code: "26-1229",
  date: TODAY,
  startTime: "19:00",
  endTime: "22:00",
  location: "Bintang Badminton",
  address: "",
  title: "",
  status: "open",
  headcount: 12,
  signedUp: false,
  startAt: iso(60),
  timeZone: "America/Los_Angeles",
  ...over,
});
const group = (name: string, slug: string, color: string, events: Ev[], member: Ev = {}) => ({
  name,
  color,
  home: `/g/${slug}`,
  member: { name: "Kevin", pending: false, role: "member", unpaidCents: 0, ...member },
  events,
});

const court = (id: number, n: number, position: number, start: number | null, end: number, accounts: string[]) => ({
  id,
  court: n,
  position,
  startsAt: start === null ? null : iso(start),
  endsAt: iso(end),
  accounts,
  createdBy: "Ke",
  createdAt: iso(-3),
  updatedBy: "Ke",
  updatedAt: iso(-3),
});
/** The event as its own page asks for it: what 今天 shows under the card once it runs or is over. */
const mine = (over: Ev): Ev => ({
  id: 1,
  code: "26-1229",
  date: TODAY,
  startTime: "17:00",
  endTime: "20:00",
  location: "Bintang Badminton",
  address: "",
  title: "",
  notes: "",
  queueRoundMin: 45,
  deadlineAt: "2026-12-29T00:00:00Z",
  status: "closed",
  headcount: 3,
  myFriends: [],
  selfSignedUp: true,
  canEdit: false,
  friendCap: 2,
  organizer: null,
  runByMe: false,
  managerName: "Jay",
  ownerName: "Jay",
  payment: null,
  courts: [3, 4],
  roster: ["Kevin", "Amy", "Ben"].map((name, i) => ({
    name,
    avatar: null,
    friendOf: null,
    mine: i === 0,
    absent: false,
    arrive: null,
    leave: null,
  })),
  queue: null,
  ...over,
});
const queue = {
  roundMin: 45,
  photo: false,
  manage: false,
  accounts: ["Xiayw", "Zi"].map((username, i) => ({ id: i + 1, username, password: "1", addedBy: "Ke", mine: false })),
  accountsView: "list",
  map: null,
  courts: [court(1, 3, 0, null, 14, ["Xiayw", "Zi"]), court(2, 4, 1, 14, 59, ["Xiayw"])],
};

async function serve(page: Page, groups: object[], opts: { today?: boolean; manages?: boolean } = {}) {
  await page.clock.setFixedTime(NOW);
  if (opts.today !== false) await page.addInitScript(() => localStorage.setItem("my-today", "1"));
  const looks: unknown[] = [];
  await page.route("**/api/auth/session", (r) => r.fulfill({ json: { signedIn: true, email: "kevin@example.com" } }));
  await page.route("**/api/groups/home", (r) => r.fulfill({ json: { groups } }));
  await page.route("**/home.json", (r) => r.fulfill({ json: { groups } }));
  await page.route("**/api/groups/look", (r) => {
    if (r.request().method() === "POST") looks.push(r.request().postDataJSON());
    return r.fulfill({ json: { look: null } });
  });
  await page.route("**/api/groups", (r) =>
    r.fulfill({
      json: {
        email: "kevin@example.com",
        role: null,
        rally: true,
        groups: [],
        manages: opts.manages ?? false,
        application: null,
        waiting: opts.manages ? 3 : 0,
      },
    }),
  );
  return looks;
}
const bar = (page: Page) => page.locator("nav.app-tabs:not(.sp-round)");
const shot = (page: Page, name: string) =>
  process.env.TODAY_SHOTS
    ? page.screenshot({ path: `${process.env.TODAY_SHOTS}/${name}.png`, animations: "disabled" })
    : Promise.resolve();

test("显示今天 is off until turned on under 外观, and then the bar has 今天 and 管理 is a round button", async ({
  page,
}) => {
  const looks = await serve(
    page,
    [group("Jay's", "jay", "#fde7c8", [ev({ signedUp: true })], { role: "owner", unpaidCents: 1600 })],
    { today: false, manages: true },
  );
  // Off: the four tabs as they were, 管理 among them, and 活动 leads with what is owed and today's large card.
  await page.goto("/groups");
  await expect(bar(page).getByRole("link")).toHaveText(["活动", "排行榜", "我的", /管理/]);
  await expect(page.locator("nav.sp-round")).toHaveCount(0);
  await expect(page.locator(".sp-owing")).toBeVisible();
  await expect(page.locator(".rs-hero")).toHaveCount(1);

  await page.goto("/groups/looks");
  const sw = page.getByRole("switch", { name: "显示今天" });
  await expect(sw).not.toBeChecked();
  await shot(page, "0-switch-off");
  await sw.check();
  expect(looks.at(-1)).toMatchObject({ today: true });
  // Back on 我的, without loading a page: 今天 first, 管理 out of the capsule with what waits there.
  await page.getByRole("button", { name: "我的" }).click();
  await expect(bar(page).locator("a:visible")).toHaveText(["今天", "活动", "排行榜", "我的"]);
  const round = page.locator("nav.sp-round").getByRole("link", { name: "管理" });
  await expect(round).toContainText("3");
  await expect(round).toHaveAttribute("href", "/groups/manage");
  await shot(page, "1-switch-on");
  // The capsule and the button are centred together, clear of each other and of the screen's edges.
  const cap = (await bar(page).boundingBox())!;
  const btn = (await page.locator("nav.sp-round").boundingBox())!;
  expect(btn.x).toBeGreaterThan(cap.x + cap.width);
  expect(Math.abs(cap.x - (390 - btn.x - btn.width))).toBeLessThan(2);
  expect(Math.abs(btn.height - cap.height)).toBeLessThan(1);

  // /groups itself is 今天 now; 活动 is the plain list: today's event a low card, nothing owed on top.
  await page.goto("/groups");
  await expect(bar(page).getByRole("link", { name: "今天" })).toHaveAttribute("aria-current", "page");
  await expect(page.locator(".sp-owing")).toBeVisible();
  await bar(page).getByRole("link", { name: "活动" }).click();
  await expect(page).toHaveURL(/\/groups\/events$/);
  await expect(page.locator(".ec")).toHaveCount(1);
  await expect(page.locator(".ec")).toContainText("今天");
  await expect(page.locator(".rs-hero, .sp-owing")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "新建活动" })).toBeVisible();
  await shot(page, "6-events-list");

  // A member has the same capsule and no button.
  await serve(page, [group("Jay's", "jay", "#fde7c8", [])]);
  await page.goto("/groups");
  await expect(bar(page).locator("a:visible")).toHaveText(["今天", "活动", "排行榜", "我的"]);
  await expect(page.locator("nav.sp-round")).toHaveCount(0);
});

test("今天: the day's events as large cards one under the other, one's own first, what is owed above them", async ({
  page,
}) => {
  await serve(
    page,
    [
      group(
        "SBBC",
        "sbbc",
        "#d9e8fb",
        [ev({ id: 5, code: "26-1229", startTime: "20:30", startAt: iso(150), headcount: 6 })],
        {
          unpaidCents: 1600,
        },
      ),
      group("Jay's", "jay", "#fde7c8", [
        ev({ signedUp: true, address: "1300 Fremont Blvd, Fremont" }),
        ev({ id: 2, code: "26-0102", date: "2027-01-02", startAt: iso(5000) }),
      ]),
    ],
    { manages: true },
  );
  await page.goto("/groups/today");
  await expect(page.locator(".sp-owing")).toContainText("16.00");
  const cards = page.locator(".td-stack .rs-hero");
  await expect(cards).toHaveCount(2);
  await expect(cards.nth(0)).toContainText("已报名");
  await expect(cards.nth(0)).toContainText("1300 Fremont Blvd");
  await expect(cards.nth(1)).toContainText("SBBC");
  await expect(cards.nth(1).locator("[data-signup]")).toHaveText("报名");
  // One under the other, each the page's width: nothing to swipe.
  const [a, b] = [(await cards.nth(0).boundingBox())!, (await cards.nth(1).boundingBox())!];
  expect(b.y).toBeGreaterThan(a.y + a.height);
  expect(Math.abs(a.width - b.width)).toBeLessThan(1);
  // Not begun: nothing of the event's page under the card.
  await expect(page.locator(".td-live")).toHaveCount(0);
  await shot(page, "2-several");
});

test("今天: an event one is on that has begun shows its courts, who is there and 球场排队 on the page itself", async ({
  page,
}) => {
  let asked = 0;
  await page.route("**/g/jay/api/m/session/events/1", (r) => {
    asked++;
    return r.fulfill({ json: { event: mine({ queue }) } });
  });
  await serve(page, [
    group("SBBC", "sbbc", "#d9e8fb", [ev({ id: 5, startTime: "20:30", startAt: iso(150), headcount: 6 })]),
    group("Jay's", "jay", "#fde7c8", [
      ev({ signedUp: true, status: "closed", startTime: "17:00", endTime: "20:00", startAt: iso(-60) }),
    ]),
  ]);
  await page.goto("/groups/today");
  const first = page.locator(".td-one").first();
  await expect(first.locator(".rs-hero")).toContainText("正在进行");
  await expect(first.locator(".rs-hero")).toHaveAttribute("href", "/g/jay/e/26-1229");
  const live = first.locator(".td-live");
  await expect(live).toContainText("场地：3、4 号");
  await expect(live.locator(".sp-who")).toContainText("3 人");
  await expect(live.locator(".cq-court")).toHaveCount(2);
  expect(asked).toBeGreaterThan(0);
  // The other event of the day is still only its card.
  await expect(page.locator(".td-one").nth(1).locator(".td-live")).toHaveCount(0);
  await shot(page, "3-running");
});

test("今天: one just played has 点赞 and 收进历史活动 under its card", async ({ page }) => {
  let put = 0;
  const groups = [
    group("Jay's", "jay", "#fde7c8", [
      ev({ signedUp: true, status: "closed", played: true, startTime: "14:00", endTime: "17:00", startAt: iso(-240) }),
    ]),
  ];
  await page.route("**/g/jay/api/m/session/events/1", (r) =>
    r.fulfill({
      json: {
        event: mine({
          status: "finalized",
          justPlayed: true,
          likes: { open: true, max: 3, given: 0, received: 2, until: iso(600) },
        }),
      },
    }),
  );
  await page.route("**/g/jay/api/m/session/events/1/put-away", (r) => {
    put++;
    groups[0]!.events = [];
    return r.fulfill({ json: {} });
  });
  await serve(page, groups);
  await page.goto("/groups/today");
  const one = page.locator(".td-one");
  await expect(one.locator(".rs-hero")).toContainText("刚打完");
  await expect(one.locator(".td-live")).toContainText("收到 2 个赞");
  await expect(one.getByRole("button", { name: "点个赞" })).toBeVisible();
  await shot(page, "4-played");
  await one.getByRole("button", { name: "收进历史活动" }).click();
  await expect(page.getByText("最近没有活动。")).toBeVisible();
  expect(put).toBe(1);
});

test("今天 with nothing on: the week ahead, the next event one is on as the large card, and a few to sign up for", async ({
  page,
}) => {
  await serve(page, [
    group("Jay's", "jay", "#fde7c8", [ev({ signedUp: true, date: "2026-12-31", startAt: iso(2940) })]),
    group("SBBC", "sbbc", "#d9e8fb", [
      ev({ id: 5, code: "26-1231", date: "2026-12-31", startTime: "20:30", startAt: iso(3030), headcount: 6 }),
      ev({ id: 6, code: "27-0102", date: "2027-01-02", startTime: "09:00", startAt: iso(5220), headcount: 4 }),
    ]),
  ]);
  await page.goto("/groups/today");
  await expect(page.getByText("今天没有活动")).toBeVisible();
  const week = page.locator(".td-week li");
  await expect(week).toHaveCount(7);
  await expect(week.nth(0)).toHaveClass("on");
  await expect(week.nth(0)).toContainText("29");
  await expect(week.nth(2)).toHaveClass("mine");
  await expect(week.nth(4)).toHaveClass("has");
  await expect(page.locator(".rs-hero")).toHaveCount(1);
  await expect(page.locator(".rs-hero")).toContainText("已报名");
  await expect(page.locator(".ec")).toHaveCount(2);
  await expect(page.getByRole("link", { name: "全部活动" })).toHaveAttribute("href", "/groups/events");
  await shot(page, "5-quiet");
});
