import { expect, type Page, test } from "@playwright/test";

/** 比赛 (Ke Li 2026-12-30): made in 新建活动, signed up for with a partner, drawn, scored and confirmed. */
const SHOTS = process.env.UI_REVIEW_SCREENSHOTS;
const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
};

const NAMES = [
  ["Jay", "Amy"],
  ["小明", "陈晨"],
  ["Nick", "Ivy"],
  ["Ken", "Eva"],
];
const base = {
  kind: "XD",
  scoring: "1x21",
  format: null as string | null,
  drawn: false,
  count: 4,
  sides: NAMES.map((names, i) => ({ id: i + 1, names, mine: i === 1 })),
  waiting: [] as string[],
  table: [] as object[],
  rounds: [] as object[][],
  myPartner: null as object | null,
  canDraw: false,
  canRedraw: false,
  manages: false,
};
const match = (id: number, a: number, b: number, games: number[][] | null, state: string, more = {}) => ({
  id,
  a,
  b,
  games,
  winner: games ? (games[0]![0]! > games[0]![1]! ? 0 : 1) : null,
  state,
  canRecord: false,
  canConfirm: false,
  mine: a === 2 || b === 2,
  ...more,
});
const drawn = (last: object) => ({
  ...base,
  format: "rr",
  drawn: true,
  table: [
    { side: 1, played: 2, won: 2, lost: 0, net: 13 },
    { side: 2, played: 1, won: 1, lost: 0, net: 6 },
    { side: 4, played: 1, won: 0, lost: 1, net: -5 },
    { side: 3, played: 2, won: 0, lost: 2, net: -14 },
  ],
  rounds: [
    [match(1, 1, 4, [[21, 16]], "done"), match(2, 2, 3, [[21, 15]], "done")],
    [match(3, 1, 3, [[21, 13]], "done"), last],
    [match(5, 1, 2, null, "open", { canRecord: true }), match(6, 3, 4, null, "open")],
  ],
});

const event = (tournament: object, more = {}) => ({
  id: 9,
  code: "30-1118",
  date: "2030-11-18",
  startTime: "13:00",
  endTime: "17:00",
  location: "Synergy",
  address: "",
  title: "混双比赛",
  notes: "",
  queueRoundMin: null,
  noFee: false,
  unsettled: false,
  deadlineAt: "2030-11-18T01:00:00Z",
  noDeadline: false,
  status: "closed",
  headcount: 8,
  kind: "XD",
  scoring: "1x21",
  myFriends: [],
  myGuests: [],
  broughtBy: null,
  selfSignedUp: true,
  canEdit: false,
  friendCap: 2,
  organizer: null,
  runByMe: false,
  managerName: "Jay",
  ownerName: "Jay",
  payment: null,
  myStay: { arrive: null, leave: null },
  roster: [],
  queue: null,
  courts: [],
  kcal: null,
  kcalOpen: false,
  kcalUpdate: false,
  kcalInstall: "",
  likes: null,
  scores: null,
  tournament,
  ...more,
});

async function open(page: Page, e: () => object) {
  const posts: [string, any][] = [];
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route("**/api/auth/session", (r) =>
    r.fulfill({ json: { enabled: true, signedIn: true, hasMember: true, pending: false, role: "member" } }),
  );
  await page.route("**/api/m/session/me", (r) =>
    r.fulfill({ json: { id: "M007", username: "小明", wechatNickname: "xm", active: true, isOwner: false } }),
  );
  await page.route("**/api/public/events/30-1118", (r) => r.fulfill({ json: e() }));
  await page.route("**/api/m/session/events/9", (r) => r.fulfill({ json: { event: e() } }));
  await page.route("**/api/m/session/events/9/partners", (r) =>
    r.fulfill({
      json: { members: ["陈晨", "David", "Ken", "Mia"].map((name, i) => ({ id: `M10${i}`, name })) },
    }),
  );
  await page.route(/\/events\/9\/(signup|draw|matches\/\d+\/\w+)$/, (r) => {
    posts.push([new URL(r.request().url()).pathname.split("/events/9/")[1]!, r.request().postDataJSON()]);
    return r.fulfill({ json: { ok: true, left: [] } });
  });
  await page.addInitScript(() => localStorage.setItem("ui-sport", "1"));
  await page.goto("/e/30-1118");
  return posts;
}

test("signing up for doubles: a member, a friend by name, or nobody yet", async ({ page }) => {
  const posts = await open(page, () =>
    event(
      { ...base, count: 0, sides: [] },
      { status: "open", canEdit: true, selfSignedUp: false, myFriends: null, roster: null },
    ),
  );
  await expect(page.locator(".tn-head")).toContainText("混双");
  await page.getByRole("button", { name: "报名", exact: true }).click();
  const sheet = page.locator(".ev-edit");
  await expect(sheet).toContainText("混双 · 一男一女，或两位女生");
  // Nothing picked yet: asked for a partner, nothing sent.
  await sheet.getByRole("button", { name: "确认报名" }).click();
  await expect(sheet.locator(".error")).toHaveText("请选一位搭档，或者选「还没有」");
  await sheet.getByRole("button", { name: "陈晨" }).click();
  await shot(page, "2-signup");
  await sheet.getByRole("button", { name: "确认报名" }).click();
  await expect.poll(() => posts).toEqual([["signup", { friends: [], partner: "M100" }]]);
  await page.getByRole("button", { name: "报名", exact: true }).click();
  await sheet.getByRole("button", { name: "朋友", exact: true }).click();
  await sheet.getByLabel("朋友的名字").fill("Lin");
  await sheet.getByRole("button", { name: "确认报名" }).click();
  await expect.poll(() => posts[1]).toEqual(["signup", { friends: ["Lin"], partner: null }]);
});

test("whoever runs it draws once sign-up has closed", async ({ page }) => {
  const posts = await open(page, () => event({ ...base, waiting: ["Lin", "Leo"], canDraw: true, manages: true }));
  await expect(page.locator(".tn-entry")).toHaveCount(6);
  await shot(page, "3-before-draw");
  await page.getByRole("button", { name: "随机抽签" }).click();
  await expect(page.locator(".sp-ask")).toContainText("4 队打循环赛，一共 6 场");
  await page.locator(".sp-ask").getByRole("button", { name: "确定" }).click();
  await expect.poll(() => posts).toEqual([["draw", {}]]);
});

test("a recorded score is confirmed, or changed; an impossible one is not sent", async ({ page }) => {
  const pending = match(4, 2, 4, [[21, 18]], "pending", { canRecord: true, canConfirm: true });
  const posts = await open(page, () => event(drawn(pending)));
  await expect(page.locator(".tn-head > b")).toHaveText("已打 3 / 6 场");
  await expect(page.locator(".tn-table tbody tr").first()).toContainText("Jay / Amy");
  await shot(page, "4-matches");
  await page.locator(".tn-next .tn-match").click();
  await expect(page.locator(".tn-score b.won")).toHaveText("21");
  await page.waitForTimeout(400);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/5-confirm.png` });
  await page.getByRole("button", { name: "不对，改一下" }).click();
  await page.getByLabel("Ken / Eva 第 1 局").fill("20");
  await page.getByRole("button", { name: "保存" }).click();
  await expect(page.locator(".tn-score ~ .error")).toHaveText("比分不对：这场是一局 21 分");
  await page.getByLabel("Ken / Eva 第 1 局").fill("19");
  await page.getByRole("button", { name: "保存" }).click();
  await expect.poll(() => posts).toEqual([["matches/4/score", { games: [[21, 19]] }]]);
  await page.locator(".tn-next .tn-match").click();
  await page.getByRole("button", { name: "比分没错，确认" }).click();
  await expect.poll(() => posts[1]).toEqual(["matches/4/confirm", { games: [[21, 18]] }]);
});

test("the champion shows once every match counts", async ({ page }) => {
  await open(page, () => {
    const t = drawn(match(4, 2, 4, [[21, 18]], "done"));
    t.rounds[2] = [match(5, 1, 2, [[21, 19]], "done"), match(6, 3, 4, [[21, 10]], "done")];
    t.table = [
      { side: 1, played: 3, won: 3, lost: 0, net: 15 },
      { side: 2, played: 3, won: 2, lost: 1, net: 7 },
      { side: 3, played: 3, won: 1, lost: 2, net: -3 },
      { side: 4, played: 3, won: 0, lost: 3, net: -19 },
    ];
    return event(t);
  });
  await expect(page.locator(".tn-champ")).toContainText("Jay / Amy");
  await expect(page.locator(".tn-head > b")).toHaveText("比赛结束");
  await shot(page, "6-champion");
});

test("新建活动 makes a 比赛: a kind has to be picked", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem("ui-sport", "1"));
  await page.route("**/api/auth/session", (r) => r.fulfill({ json: { signedIn: false } }));
  await page.route("**/api/admin/test-token/members", (r) =>
    r.fulfill({ json: { pending: [], active: [], inactive: [], deleted: [], viewer: { caps: ["owner"] } } }),
  );
  await page.route("**/api/admin/test-token/telegram", (r) => r.fulfill({ json: {} }));
  await page.route("**/api/admin/test-token/events/defaults", (r) =>
    r.fulfill({
      json: {
        startTime: "13:00",
        endTime: "17:00",
        location: "",
        deadlineDays: 1,
        deadlineHours: 0,
        deadlineOn: true,
        address: "",
        locations: [{ name: "Synergy", address: "", queueRoundMin: null, noFee: false }],
        friendCap: 3,
      },
    }),
  );
  let body: any;
  await page.route("**/api/admin/test-token/events", (r) => {
    body = r.request().postDataJSON();
    return r.fulfill({ json: { id: 7 } });
  });
  await page.route("**/api/admin/test-token/events/7", (r) => r.fulfill({ status: 404, json: { error: "x" } }));
  await page.route("**/api/admin/test-token/events?*", (r) =>
    r.fulfill({ json: { current: [], past: [], morePast: false } }),
  );
  await page.goto("/admin/test-token?tab=events&event=new");
  await page.getByLabel("日期", { exact: true }).fill("2030-01-05");
  await page.getByRole("button", { name: "比赛", exact: true }).click();
  await expect(page.getByRole("button", { name: "创建比赛" })).toBeDisabled();
  await page.getByRole("button", { name: "混双" }).click();
  await expect(page.locator(".opt-note")).toHaveText("一男一女，或两位女生");
  await shot(page, "1-new");
  await page.getByRole("button", { name: "创建比赛" }).click();
  await expect.poll(() => body).toMatchObject({ kind: "XD", scoring: "1x21", date: "2030-01-05" });
});
