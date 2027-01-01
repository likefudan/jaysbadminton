import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

/**
 * 显示今天 (Ke Li 2026-12-29): a switch under 我的 › 外观, off unless turned on. On, the bar is 今天 · 活动 ·
 * 排行榜 · 我的 with 管理 as a round button beside it, 今天 has the day's events and what goes on at them,
 * and 活动 is the plain list. Off, everything is as it was. The API is answered here.
 */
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

/** The card and what is under it are one card: no gap between them, square where they meet, and the next event further off. */
async function joined(page: Page) {
  const one = page.locator(".td-one").first();
  const card = (await one.locator(".rs-hero").boundingBox())!;
  const under = (await one.locator(".td-live .ev-main").boundingBox())!;
  expect(Math.abs(card.y + card.height - under.y)).toBeLessThan(0.5);
  expect(under.width).toBeCloseTo(card.width, 0);
  await expect(one.locator(".rs-hero")).toHaveCSS("border-bottom-left-radius", "0px");
  await expect(one.locator(".td-live .ev-main")).toHaveCSS("border-top-right-radius", "0px");
}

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
  const sw = page.getByRole("switch", { name: "显示「近期」" });
  await expect(sw).not.toBeChecked();
  await shot(page, "0-switch-off");
  await sw.check();
  expect(looks.at(-1)).toMatchObject({ today: true });
  // Back on 我的, without loading a page: 今天 first, 管理 out of the capsule with what waits there.
  await page.getByRole("button", { name: "我的" }).click();
  await expect(bar(page).locator("a:visible")).toHaveText(["近期", "活动", "排行榜", "我的"]);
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
  await expect(bar(page).getByRole("link", { name: "近期" })).toHaveAttribute("aria-current", "page");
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
  await expect(bar(page).locator("a:visible")).toHaveText(["近期", "活动", "排行榜", "我的"]);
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
  // One card with what is under it; the other event's card is whole, and further off than the two parts are.
  await joined(page);
  await expect(page.locator(".td-one").nth(1).locator(".rs-hero")).not.toHaveCSS("border-bottom-left-radius", "0px");
  const under = (await first.locator(".td-live .ev-main").boundingBox())!;
  const nextCard = (await page.locator(".td-one").nth(1).boundingBox())!;
  expect(nextCard.y - (under.y + under.height)).toBeGreaterThan(20);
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
          kcal: 486,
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
  await joined(page);
  // 卡路里 and 点赞 are side by side in a few words, with no small text under them (Ke Li 2027-01-01).
  const chips = one.locator(".td-acts .kcal-chip");
  await expect(chips).toHaveText(["486 千卡", "收到 2 个赞点个赞"]);
  expect((await chips.nth(0).boundingBox())!.y).toBe((await chips.nth(1).boundingBox())!.y);
  await expect(one.locator(".td-live small")).toHaveCount(0);
  await shot(page, "4-played");
  await one.getByRole("button", { name: "收进历史活动" }).click();
  await expect(page.getByText("最近没有活动。")).toBeVisible();
  expect(put).toBe(1);
});

for (const [lang, next, big, till] of [
  ["zh-CN", "12月30日 周三 · 下一场 2027年1月5日", "2027年1月5日周二", "2027年1月4日 20:30 截止"],
  ["zh-TW", "12月30日 週三 · 下一場 2027年1月5日", "2027年1月5日週二", "2027年1月4日 20:30 截止"],
  ["en", "next one on Jan 5, 2027", "Jan 5, 2027Tue", "Closes Jan 4, 2027 20:30"],
] as const)
  test(`今天 on a Wednesday, the next event on Tuesday: its date and its new year, in ${lang}`, async ({ page }) => {
    const on = {
      signedUp: true,
      date: "2027-01-05",
      startTime: "20:30",
      endTime: "23:00",
      startAt: "2027-01-06T04:30:00Z",
    };
    await serve(page, [group("Jay's", "jay", "#fde7c8", [ev({ ...on, deadlineAt: "2027-01-05T04:30:00Z" })])]);
    await page.clock.setFixedTime(new Date("2026-12-30T18:03:00Z"));
    await page.addInitScript((l) => localStorage.setItem("lang", l), lang);
    await page.goto("/groups/today");
    await expect(page.locator(".td-quiet")).toContainText(next);
    await expect(page.locator(".rs-hero .sp-poster-when")).toHaveText(`${big} 20:30–23:00`);
    await expect(page.locator(".rs-hero .sp-kicker")).toHaveText(till);
    // On the narrowest phone the deadline still stays inside the card.
    await page.setViewportSize({ width: 320, height: 700 });
    const card = (await page.locator(".rs-hero").boundingBox())!;
    const kicker = (await page.locator(".rs-hero .sp-kicker").boundingBox())!;
    expect(kicker.x + kicker.width).toBeLessThanOrEqual(card.x + card.width);
    await shot(page, `next-week-${lang}`);
  });

test("今天: the next event and its deadline in the same year have no year", async ({ page }) => {
  const on = {
    signedUp: true,
    date: "2026-12-15",
    startTime: "20:30",
    endTime: "23:00",
    startAt: "2026-12-16T04:30:00Z",
  };
  await serve(page, [group("Jay's", "jay", "#fde7c8", [ev({ ...on, deadlineAt: "2026-12-15T04:30:00Z" })])]);
  await page.clock.setFixedTime(new Date("2026-12-09T18:03:00Z"));
  await page.goto("/groups/today");
  await expect(page.locator(".td-quiet")).toContainText("12月9日 周三 · 下一场 12月15日");
  await expect(page.locator(".rs-hero .sp-poster-when")).toHaveText("12月15日周二 20:30–23:00");
  await expect(page.locator(".rs-hero .sp-kicker")).toHaveText("12月14日 20:30 截止");
});

test("近期: tomorrow's events under today's, each day under its own heading, one's own first", async ({ page }) => {
  await serve(page, [
    group("SBBC", "sbbc", "#d9e8fb", [
      ev({ id: 5, code: "26-1230B", date: "2026-12-30", startTime: "20:30", endTime: "22:30", startAt: iso(1590) }),
    ]),
    group("Jay's", "jay", "#fde7c8", [
      ev({ signedUp: true }),
      ev({
        id: 2,
        code: "26-1230",
        date: "2026-12-30",
        startTime: "08:00",
        endTime: "10:00",
        startAt: iso(840),
        signedUp: true,
      }),
      ev({ id: 3, code: "26-1231", date: "2026-12-31", startAt: iso(2940) }),
    ]),
  ]);
  await page.goto("/groups/today");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("近期");
  await expect(page.locator(".td-day")).toHaveText(["今天 · 12/29 周二", "明天 · 12/30 周三"]);
  const stacks = page.locator(".td-stack");
  await expect(stacks.nth(0).locator(".rs-hero")).toHaveCount(1);
  // Tomorrow morning's, which one is on, before the evening's of another group; the day after is 活动's.
  const morrow = stacks.nth(1).locator(".rs-hero");
  await expect(morrow).toHaveCount(2);
  await expect(morrow.nth(0)).toContainText("8:00–10:00");
  await expect(morrow.nth(0)).toContainText("已报名");
  await expect(morrow.nth(1)).toContainText("SBBC");
  await shot(page, "9-tomorrow");
});

test("近期 with nothing on today and something tomorrow: today says so in a line, tomorrow has its cards", async ({
  page,
}) => {
  await serve(page, [
    group("Jay's", "jay", "#fde7c8", [
      ev({ id: 2, code: "26-1230", date: "2026-12-30", startTime: "08:00", endTime: "10:00", startAt: iso(840) }),
    ]),
  ]);
  await page.goto("/groups/today");
  await expect(page.locator(".td-day")).toHaveText(["今天 · 12/29 周二", "明天 · 12/30 周三"]);
  await expect(page.locator(".td-empty")).toHaveText("今天没有活动");
  await expect(page.locator(".td-quiet")).toHaveCount(0);
  await expect(page.locator(".rs-hero")).toHaveCount(1);
  await shot(page, "10-tomorrow-only");
});

test("今天 with nothing on: the next event one is on as the large card, and a few to sign up for, all within seven days", async ({
  page,
}) => {
  await serve(page, [
    group("Jay's", "jay", "#fde7c8", [ev({ signedUp: true, date: "2026-12-31", startAt: iso(2940) })]),
    group("SBBC", "sbbc", "#d9e8fb", [
      ev({ id: 5, code: "26-1231", date: "2026-12-31", startTime: "20:30", startAt: iso(3030), headcount: 6 }),
      ev({
        id: 6,
        code: "27-0102",
        date: "2027-01-02",
        startTime: "09:00",
        startAt: iso(5220),
        headcount: 4,
        title: "新年赛",
        kind: "XD",
      }),
      ev({ id: 7, code: "27-0105", date: "2027-01-05", startAt: iso(9720) }),
    ]),
  ]);
  await page.goto("/groups/today");
  await expect(page.locator(".td-quiet")).toContainText("今天没有活动");
  await expect(page.locator(".td-quiet")).toContainText("12月29日 周二 · 下一场在后天");
  await expect(page.locator(".rs-hero")).toHaveCount(1);
  await expect(page.locator(".rs-hero")).toContainText("已报名");
  await expect(page.locator(".ec")).toHaveCount(2);
  // The venue has the first line to itself, whole; a 比赛 says what it is of before its name.
  const venue = page.locator(".ec strong").first();
  await expect(venue).not.toContainText("20:30");
  expect(await venue.evaluate((x) => x.scrollWidth <= x.clientWidth)).toBe(true);
  await expect(page.locator(".ec .kind-tag")).toHaveText(["混双"]);
  await expect(page.getByRole("link", { name: "全部活动" })).toHaveAttribute("href", "/groups/events");
  await shot(page, "5-quiet");
});

test("今天 with nothing on for seven days: it says so and leads to 活动, which has what is further off", async ({
  page,
}) => {
  await serve(page, [
    group("Jay's", "jay", "#fde7c8", [
      ev({ signedUp: true, date: "2027-01-05", startAt: iso(9720) }),
      ev({ id: 2, code: "27-0216", date: "2027-02-16", startAt: iso(70000) }),
    ]),
  ]);
  await page.goto("/groups/today");
  await expect(page.getByText("这七天没有活动")).toBeVisible();
  await expect(page.locator(".rs-hero, .ec")).toHaveCount(0);
  await shot(page, "6-none");
  await page.getByRole("link", { name: "看全部活动" }).click();
  await expect(page.locator(".ec")).toHaveCount(2);
});

/** Two groups with later events, one with only today's, and one not yet let in. */
const several = () => [
  group("Jay's Badminton", "jay", "#fde7c8", [
    ev({ location: "Synergy" }),
    ev({ id: 2, code: "26-1231", date: "2026-12-31", location: "Bintang Fremont", startAt: iso(2940) }),
  ]),
  group(
    "SBBC 羽毛球",
    "sbbc",
    "#cfe3ff",
    [ev({ id: 3, code: "27-0110", date: "2027-01-10", location: "Bay Badminton", startAt: iso(17000) })],
    { role: "owner" },
  ),
  group("Coco 羽毛球", "coco", "#e5d4f5", [ev({ id: 4, code: "26-1229C", location: "Coco Gym", startAt: iso(90) })]),
  group("还没通过的群", "wait", "#d9f0d0", [], { pending: true }),
];
const pick = async (page: Page, name: string) => {
  await page.getByRole("button", { name: "选择群" }).click();
  await page.getByRole("menuitemradio", { name }).click();
};

test("活动 is narrowed to one group by the menu over its list, with 显示今天 at the top of the page", async ({
  page,
}) => {
  await serve(page, several());
  await page.goto("/groups/events");
  const menu = page.getByRole("button", { name: "选择群" });
  await expect(menu).toHaveText("全部群");
  await expect(page.locator(".ec")).toHaveCount(4);
  await menu.click();
  await expect(page.getByRole("menuitemradio")).toHaveText(["全部群", "Jay's Badminton", "SBBC 羽毛球", "Coco 羽毛球"]);
  await shot(page, "filter-menu");
  await page.getByRole("menuitemradio", { name: "SBBC 羽毛球" }).click();
  await expect(page.locator(".ec")).toHaveCount(1);
  await expect(page.locator(".ec")).toContainText("Bay Badminton");
  await expect(page.getByRole("heading", { name: "这一周" })).toHaveCount(0);
  await shot(page, "filter-one");
  // Coming back from an event's page is to the same list; a new visit starts with every group.
  await page.reload();
  await expect(menu).toHaveText("SBBC 羽毛球");
  await expect(page.locator(".ec")).toHaveCount(1);
  await pick(page, "全部群");
  await expect(page.locator(".ec")).toHaveCount(4);
  await page.reload();
  await expect(menu).toHaveText("全部群");
});

test("活动 without 显示今天: the menu is under the large cards, which it leaves as they are", async ({ page }) => {
  await serve(page, several(), { today: false });
  await page.goto("/groups/events");
  const menu = page.getByRole("button", { name: "选择群" });
  await expect(page.locator(".rs-hero")).toHaveCount(2);
  await expect(page.locator(".ec")).toHaveCount(2);
  const [hero, bar, first] = await Promise.all(
    [page.locator(".rs-hero").first(), menu, page.locator(".ec").first()].map((x) => x.boundingBox()),
  );
  expect(bar!.y).toBeGreaterThan(hero!.y + hero!.height);
  expect(first!.y).toBeGreaterThan(bar!.y + bar!.height);
  await shot(page, "filter-under-cards");
  await pick(page, "Jay's Badminton");
  await expect(page.locator(".ec")).toHaveCount(1);
  await expect(page.locator(".rs-hero")).toHaveCount(2);
  await pick(page, "Coco 羽毛球");
  await expect(page.locator(".ec")).toHaveCount(0);
  await expect(page.getByText("这个群最近没有别的活动。")).toBeVisible();
  await shot(page, "filter-none");
});

test("活动 of someone in one group has no menu of groups", async ({ page }) => {
  await serve(page, several().slice(1, 2));
  await page.goto("/groups/events");
  await expect(page.locator(".ec")).toHaveCount(1);
  await expect(page.getByRole("button", { name: "选择群" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "新建活动" })).toBeVisible();
});

/** A street map as the website draws them (src/worker/venueMap.ts), small: one road and the pin. */
const MAP = "/api/groups/venue-map/m1.svg";
const SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 300" width="420" height="300"><path d="M0 60L420 90" stroke="#fff" stroke-width="4"/><circle cx="340" cy="74" r="8" fill="#e5432d"/></svg>`;
const year = (page: Page, slug: string, came: string[]) =>
  Promise.all([
    page.route(`**/g/${slug}/api/m/session/stats`, (r) =>
      r.fulfill({
        json: { yearCount: came.length, yearSpendCents: 0, history: came.map((date) => ({ date, attended: true })) },
      }),
    ),
    page.route(`**/g/${slug}/api/m/session/year`, (r) => r.fulfill({ json: { hours: 1, venues: [], milestones: [] } })),
  ]);

test("今天: a court behind the words and no map, a few faces, the address in one line, and one's own 出勤", async ({
  page,
}) => {
  const address = "48900 Milmont Drive, Building 12, Suite 340, Fremont, CA 94538";
  await page.route("**/g/jay/api/m/session/events/1", (r) =>
    r.fulfill({ json: { event: mine({ status: "open", headcount: 3 }) } }),
  );
  await year(page, "jay", ["2026-12-08", "2026-12-15", "2026-12-22"]);
  await year(page, "sbbc", ["2026-11-30", "2025-12-30"]);
  await serve(page, [
    group("Jay's", "jay", "#fde7c8", [
      ev({ signedUp: true, date: "2026-12-31", startAt: iso(2940), address, map: MAP, headcount: 3 }),
    ]),
    group("SBBC", "sbbc", "#d9e8fb", [ev({ id: 5, code: "26-1231", date: "2026-12-31", startAt: iso(3030) })]),
  ]);
  await page.goto("/groups/today");
  const card = page.locator(".rs-hero");
  await expect(card).toHaveCount(1);
  await expect(card.locator(".rs-court")).toBeVisible();
  await expect(card.locator(".rs-map")).toHaveCount(0); // it is on the event's page
  await expect(card.locator(".sp-faces i")).toHaveText(["K", "A", "B"]);
  const where = card.locator(".sp-poster-where");
  await expect(where).toHaveText(address);
  expect((await where.boundingBox())!.height).toBeLessThan(24);
  // Both groups together.
  const prog = page.getByRole("region", { name: "我的进度" });
  await expect(prog.locator(".td-prog-nums b")).toHaveText(["3次", "4周", "4次"]);
  await expect(prog).not.toContainText("里程碑"); // Ke Li 2026-12-30: no badge to reach here
  await shot(page, "7-map");
});

test("今天: on no list yet, the soonest event to sign up for is the large card", async ({ page }) => {
  let asked = 0;
  await page.route("**/api/m/session/events/*", (r) => {
    asked++;
    return r.fulfill({ json: { event: null } });
  });
  await serve(page, [
    group("Jay's", "jay", "#fde7c8", [
      ev({ date: "2026-12-31", startAt: iso(2940), address: "1 A St", map: MAP }),
      ev({ id: 2, code: "27-0102", date: "2027-01-02", startAt: iso(5000) }),
    ]),
  ]);
  await page.goto("/groups/today");
  const card = page.locator(".rs-hero");
  await expect(card).toHaveCount(1);
  await expect(card.locator("[data-signup]")).toHaveText("报名");
  await expect(page.locator(".ec")).toHaveCount(1);
  // A row is no wider than its list, whatever is in it: its button stays whole.
  const row = (await page.locator(".ec").boundingBox())!;
  const go = (await page.locator(".ec .rs-do").boundingBox())!;
  expect(go.x + go.width).toBeLessThan((await page.locator(".ec-list").boundingBox())!.x + row.width);
  expect(go.x + go.width).toBeLessThan(390 - 16);
  // Who is coming is for those on the list, as on the event's page; and nobody has played yet.
  await expect(card.locator(".sp-faces")).toHaveCount(0);
  expect(asked).toBe(0);
  await expect(page.locator(".td-prog")).toHaveCount(0);
});

test("球友也来: before signing up, the card says who of those one often plays with is coming", async ({ page }) => {
  const buddies = ["小王", "Amy", "Ben"].map((name) => ({ name, avatar: null }));
  await page.route("**/api/m/session/events/*", (r) => r.fulfill({ json: { event: null } }));
  await serve(page, [
    group("Jay's", "jay", "#fde7c8", [
      ev({ date: "2026-12-31", startAt: iso(2940), buddies }),
      ev({ id: 2, code: "27-0102", date: "2027-01-02", startAt: iso(5000), buddies: buddies.slice(0, 2) }),
      ev({ id: 3, code: "27-0103", date: "2027-01-03", startAt: iso(6500) }),
    ]),
  ]);
  await page.goto("/groups/today");
  const foot = page.locator(".rs-hero .sp-poster-foot");
  await expect(foot.locator("b")).toHaveText("小王、Amy 等 12 人");
  await expect(foot.locator("i")).toHaveText(["小", "A", "B"]);
  // 报名 is the whole row, bright; over orange, which that green clashes with, white. On a small phone all fits.
  const go = page.locator("[data-signup]").first();
  await expect(go).toHaveCSS("background-color", "rgb(201, 242, 39)");
  await page.evaluate(() => document.documentElement.setAttribute("data-accent", "flame"));
  await expect(go).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await page.setViewportSize({ width: 320, height: 640 });
  const card = (await page.locator(".rs-hero").boundingBox())!;
  expect((await go.boundingBox())!.width).toBe(card.width - 36);
  const n = (await foot.locator(".rs-n").boundingBox())!;
  expect(n.x + n.width).toBeLessThanOrEqual(card.x + card.width - 18);
  // A low card has room for one.
  await expect(page.locator(".ec-buddy")).toHaveText(["小王 也来"]);
  await shot(page, "8-buddies");
});

test("欢迎新人: 谁会来 says who comes for the first time", async ({ page }) => {
  const e = mine({});
  const roster = (e.roster as Ev[]).map((r, i) => ({ ...r, first: i === 2 }));
  await page.route("**/g/jay/api/m/session/events/1", (r) =>
    r.fulfill({ json: { event: { ...e, roster, likes: null } } }),
  );
  await serve(page, [
    group("Jay's", "jay", "#fde7c8", [ev({ signedUp: true, startTime: "17:00", endTime: "20:00", startAt: iso(-60) })]),
  ]);
  await page.goto("/groups/today");
  const who = page.locator(".sp-who");
  await expect(who.locator("summary")).toContainText("3 人 · 1 位新朋友");
  await who.locator("summary").click();
  await expect(who.locator("li", { hasText: "Ben" })).toContainText("第一次来");
  await expect(who.getByText("第一次来")).toHaveCount(1);
  await shot(page, "9-first");
});

/** Ke Li 2026-12-30: 「卡片本身应该和点进去的详情页的卡片是一样的」. */
for (const signed of [true, false])
  test(`an event's own page has the same card as 今天, ${signed ? "signed up" : "not yet signed up"}`, async ({
    page,
  }) => {
    const address = "46049 Warm Springs Blvd, Fremont, CA 94539";
    const buddies = [{ name: "Amy", avatar: null }];
    const deadlineAt = "2026-12-31T03:00:00Z";
    const same = { date: "2026-12-31", startTime: "19:00", endTime: "21:00", address, map: MAP, headcount: 3, buddies };
    const event = mine({
      ...same,
      code: "26-1231",
      status: "open",
      deadlineAt,
      noDeadline: false,
      courts: [],
      canEdit: true,
      myGuests: [],
      myStay: { arrive: null, leave: null },
      selfSignedUp: signed,
      ...(!signed && { roster: null, myFriends: null }),
    });
    await page.route(`**${MAP}`, (r) =>
      r.fulfill({
        contentType: "image/svg+xml",
        body: process.env.TODAY_MAP ? readFileSync(process.env.TODAY_MAP, "utf8") : SVG,
      }),
    );
    await page.route("**/api/m/session/events/1", (r) => r.fulfill({ json: { event } }));
    await serve(page, [
      group("Jay's", "jay", "#fde7c8", [
        ev({ ...same, code: "26-1231", status: "open", signedUp: signed, startAt: iso(2940), deadlineAt }),
      ]),
    ]);
    const card = page.locator(".sp-poster");
    const seen = async () =>
      (await card.innerText()).replace(/\n(查看|修改|报名)$/, "").replace(/\s*© OpenStreetMap\s*/, "\n");
    await page.goto("/groups/today");
    await expect(card).toBeVisible();
    await expect(card.locator(".sp-faces i")).toHaveText(signed ? ["K", "A", "B"] : ["A"]);
    await shot(page, `10-today-${signed}`);
    const list = await seen();
    for (const part of ["明天 19:00 截止", "12月31日", "周四 19:00–21:00", address, "Jay's"])
      expect(list).toContain(part);
    await expect(card.locator(".sp-poster-foot b")).toHaveText("Amy 等 3 人");

    await page.route("**/api/auth/session", (r) =>
      r.fulfill({
        json: { enabled: true, signedIn: true, hasMember: true, email: "x@example.com", picture: null, role: "member" },
      }),
    );
    await page.route("**/api/m/session/me", (r) =>
      r.fulfill({ json: { id: "M7", username: "Kevin", wechatNickname: "k", active: true, isOwner: false } }),
    );
    await page.route("**/api/public/events/26-1231", (r) => r.fulfill({ json: event }));
    await page.route("**/api/groups/color?*", (r) => r.fulfill({ json: { name: "Jay's", color: "#fde7c8" } }));
    await page.route("**/g/jay/api/public/site", (r) =>
      r.fulfill({ json: { title: "Jay's", theme: "court-night", rally: true, groups: true } }),
    );
    await page.goto("/g/jay/e/26-1231");
    // Here the map is beside the address (Ke Li 2026-12-30).
    const map = card.getByRole("link", { name: "地图" });
    await expect(map.locator("img")).toBeVisible();
    await expect(map).toContainText("© OpenStreetMap");
    await expect(map).toHaveAttribute("href", /maps.*46049/);
    await expect(card.locator(".g-tag")).toBeVisible();
    await shot(page, `10-page-${signed}`);
    expect(await seen()).toEqual(list);
    // The address is said once, and leads to the maps, as the map does.
    await expect(page.getByText(address)).toHaveCount(1);
    const to = card.getByRole("link", { name: address });
    await expect(to).toHaveAttribute("href", /maps/);
    const button = page.getByRole("button", { name: signed ? "修改" : "报名", exact: true });
    await button.click();
    await expect(page.locator(".ev-edit")).toBeVisible();
    // A map that can't be had leaves the address alone.
    await page.route(`**${MAP}`, (r) => r.fulfill({ status: 404, body: "" }));
    await page.reload();
    await expect(to).toBeVisible();
    await expect(map).toHaveCount(0);
  });

test("in English, a card just played keeps its button inside and the group's name whole", async ({ page }) => {
  await page.route("**/g/jay/api/m/session/events/1", (r) =>
    r.fulfill({
      json: {
        event: mine({
          status: "finalized",
          justPlayed: true,
          likes: { open: true, max: 3, given: 0, received: 2, until: iso(600), got: [] },
        }),
      },
    }),
  );
  await page.addInitScript(() => localStorage.setItem("lang", "en"));
  const played = [
    group("Jay's", "jay", "#fde7c8", [
      ev({ signedUp: true, status: "closed", played: true, startTime: "14:00", endTime: "17:00", startAt: iso(-240) }),
    ]),
  ];
  // On 今天, with what there is to do right under it, and on 活动, where the button says it.
  for (const today of [true, false]) {
    await serve(page, played, { today });
    if (!today) await page.addInitScript(() => localStorage.removeItem("my-today"));
    await page.goto("/groups");
    const card = page.locator(".rs-hero").first();
    // A phone's own letters may be wider than this machine's.
    await page.addStyleTag({ content: 'html.sport { --font: "DejaVu Sans" !important }' });
    const go = card.locator(".sp-go");
    await expect(go).toContainText(today ? "View" : "Likes · Calories");
    if (today) await expect(card.locator(".sp-faces i")).toHaveCount(3);
    const [c, b] = [(await card.boundingBox())!, (await go.boundingBox())!];
    expect(b.x + b.width).toBeLessThan(c.x + c.width - 10);
    expect(await card.locator(".g-tag").evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  }
});

/** Every answer a page's cards ask for themselves, held until `go`. */
const hold = async (page: Page, url: RegExp) => {
  let go = () => {};
  const free = new Promise<void>((r) => {
    go = r;
  });
  await page.route(url, async (r) => {
    await free;
    await r.fallback();
  });
  return () => go();
};

test("今天 shows at once: nothing on it before what its cards ask for is in", async ({ page }) => {
  await serve(page, [group("Jay's", "jay", "#fde7c8", [ev({ signedUp: true })])]);
  await page.route("**/g/jay/api/m/session/events/1", (r) => r.fulfill({ json: { event: mine({ status: "open" }) } }));
  const go = await hold(page, /\/g\/jay\/api\/m\/session\/events\/1$/);
  const asked = page.waitForRequest(/\/g\/jay\/api\/m\/session\/events\/1$/);
  await page.goto("/groups/today");
  await asked;
  await expect(page.locator(".rs-hero")).toBeAttached();
  await expect(page.locator(".rs-hero")).toBeHidden();
  await expect(page.getByRole("status").filter({ hasText: "加载中…" })).toBeVisible();
  go();
  await expect(page.locator(".rs-hero")).toBeVisible();
  await expect(page.locator(".rs-hero .sp-faces")).toBeVisible();
  await expect(page.getByText("加载中…")).toHaveCount(0);
});

test("今天 doesn't wait for ever for one slow answer: the rest shows without it", async ({ page }) => {
  await serve(page, [group("Jay's", "jay", "#fde7c8", [ev({ signedUp: true })])]);
  await hold(page, /\/g\/jay\/api\/m\/session\//);
  await page.goto("/groups/today");
  await expect(page.locator(".rs-hero")).toBeVisible();
  await expect(page.getByText("加载中…")).toHaveCount(0);
});

test("an event's page waits to know who is looking: 报名 never turns into 修改", async ({ page }) => {
  await page.route("**/api/auth/session", (r) =>
    r.fulfill({ json: { enabled: true, signedIn: true, email: "k@example.com", hasMember: true, pending: false } }),
  );
  const event = ev({
    code: "AB12",
    date: "2030-10-15",
    startAt: "2030-10-16T02:00:00Z",
    deadlineAt: "2030-10-14T02:00:00Z",
  });
  await page.route("**/api/public/events/AB12", (r) => r.fulfill({ json: event }));
  await page.route("**/api/m/session/events/1", (r) =>
    r.fulfill({ json: { event: mine({ ...event, canEdit: true, selfSignedUp: true }) } }),
  );
  const go = await hold(page, /\/api\/auth\/session$/);
  const answered = page.waitForResponse(/\/api\/public\/events\/AB12$/);
  await page.goto("/e/AB12");
  await answered;
  await expect(page.getByText("Bintang Badminton")).toHaveCount(0);
  await expect(page.getByText("报名", { exact: true })).toHaveCount(0);
  go();
  await expect(page.getByRole("button", { name: "修改" })).toBeVisible();
});
