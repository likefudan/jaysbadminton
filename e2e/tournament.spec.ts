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
  tables: [] as object[][],
  rounds: [] as any[][],
  knockout: [] as any[][],
  consolation: [] as any[][],
  podium: null as number[] | null,
  confirmed: false,
  canConfirm: false,
  leftOut: null as string | null,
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
  tables: [
    [
      { side: 1, played: 2, won: 2, lost: 0, net: 13 },
      { side: 2, played: 1, won: 1, lost: 0, net: 6 },
      { side: 4, played: 1, won: 0, lost: 1, net: -5 },
      { side: 3, played: 2, won: 0, lost: 2, net: -14 },
    ],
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
  entryFeeCents: 2000,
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
  await page.route(/\/events\/9\/(signup|list|draw|matches\/\d+\/\w+)$/, (r) => {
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
  await expect(page.locator(".rs-hero")).toContainText("混双");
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

test("the timeline says when sign-up closes, when the list is final, and when and where it is", async ({ page }) => {
  await open(page, () => event({ ...base, waiting: ["Lin"] }, { status: "open", canEdit: true }));
  const steps = page.getByRole("list", { name: "时间安排" }).getByRole("listitem");
  await expect(steps).toHaveCount(3);
  await expect(steps.nth(0)).toContainText("报名截止2030年11月17日 周日 17:00");
  await expect(steps.nth(1)).toContainText("报名截止后由 Jay 确认");
  await expect(steps.nth(2)).toContainText("2030年11月18日 周一13:00–17:00 · Synergy");
  await expect(steps.nth(0)).toHaveClass("now");
  await expect(page.getByText("每人 $20")).toBeVisible();
  await shot(page, "11-timeline");
});

test("once sign-up has closed: the list is confirmed first, then drawn", async ({ page }) => {
  let confirmed = false;
  const posts = await open(page, () =>
    event(
      confirmed
        ? { ...base, confirmed, canDraw: true, manages: true }
        : { ...base, waiting: ["Lin"], leftOut: "Lin", canConfirm: true, manages: true },
    ),
  );
  await expect(page.getByRole("button", { name: "随机抽签" })).toHaveCount(0);
  await shot(page, "3-before-draw");
  await page.getByRole("button", { name: "确认名单" }).click();
  await expect(page.locator(".sp-ask")).toContainText("Lin 落单，会从名单上拿掉，不收费。");
  await page.waitForTimeout(300);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/12-ask.png` });
  confirmed = true;
  await page.locator(".sp-ask").getByRole("button", { name: "确定" }).click();
  await expect(page.getByText("名单已确认，共 4 队")).toBeVisible();
  await shot(page, "13-confirmed");
  await page.getByRole("button", { name: "随机抽签" }).click();
  const pick = page.getByRole("group", { name: "赛制" }).getByRole("button");
  await expect(pick).toHaveCount(2);
  await expect(pick.first()).toContainText("循环赛");
  await expect(pick.first()).toContainText("一共 6 场");
  await page.getByRole("button", { name: "开始抽签" }).click();
  await expect
    .poll(() => posts)
    .toEqual([
      ["list", {}],
      ["draw", { format: "rr" }],
    ]);
});

test("a recorded score is confirmed, or changed; an impossible one is not sent", async ({ page }) => {
  const pending = match(4, 2, 4, [[21, 18]], "pending", { canRecord: true, canConfirm: true });
  const posts = await open(page, () => event(drawn(pending)));
  await expect(page.locator(".tn-stage-now b")).toHaveText("已打 3 / 6 场");
  await expect(page.locator(".tn-table tbody tr").first()).toContainText("Jay / Amy");
  // The event's card says what is played, and each side has its players' faces and one's own is marked.
  await expect(page.locator(".rs-hero")).toContainText("4 队 · 循环赛 · 一局 21 分 · 每人 $20");
  await expect(page.locator(".tn-table tbody tr").first().locator(".tn-faces i")).toHaveText(["J", "A"]);
  await expect(page.locator(".tn-table .tn-me")).toHaveText(["我"]);
  await expect(page.locator(".tn-table tr.mine")).toContainText("小明 / 陈晨");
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

test("a match counted on the board is sent from it, and stays in the fields when it can't be", async ({ page }) => {
  await page.clock.install();
  const posts = await open(page, () => event(drawn(match(4, 2, 4, null, "open", { canRecord: true }))));
  await page.locator(".tn-match", { hasText: "Ken / Eva" }).filter({ hasText: "记比分" }).first().click();
  await page.getByRole("button", { name: "打开计分板，边打边记" }).click();
  await page.setViewportSize({ width: 844, height: 390 });
  const tap = async (name: string, n: number) => {
    for (let i = 0; i < n; i++) {
      await page.clock.runFor(400);
      await page.getByRole("button", { name: new RegExp(`^${name} \\d+ 分`) }).click();
    }
  };
  await tap("Ken / Eva", 12);
  await tap("小明 / 陈晨", 20);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/14-board.png` });
  await tap("小明 / 陈晨", 1);
  const say = page.getByRole("alertdialog");
  await expect(say).toContainText("小明 / 陈晨赢了21 : 12");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/15-board-over.png` });
  await page.route("**/matches/4/score", (r) => r.fulfill({ status: 500, json: { error: "网络错误" } }), { times: 1 });
  await say.getByRole("button", { name: "提交比分" }).click();
  await expect(page.locator(".tn-score ~ .error")).toBeVisible();
  await expect(page.getByLabel("小明 / 陈晨 第 1 局")).toHaveValue("21");
  await expect(page.getByLabel("Ken / Eva 第 1 局")).toHaveValue("12");
  // The board still has it, and sends it once it can.
  await page.getByRole("button", { name: "打开计分板，边打边记" }).click();
  await say.getByRole("button", { name: "提交比分" }).click();
  await expect.poll(() => posts).toEqual([["matches/4/score", { games: [[21, 12]] }]]);
  await expect(page.locator(".panel")).toHaveCount(0);
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("scoreboard")))).toEqual([]);
});

test("the champion shows once every match counts", async ({ page }) => {
  await open(page, () => {
    const t = drawn(match(4, 2, 4, [[21, 18]], "done"));
    t.rounds[2] = [match(5, 1, 2, [[21, 19]], "done"), match(6, 3, 4, [[21, 10]], "done")];
    t.podium = [1, 2];
    t.tables[0] = [
      { side: 1, played: 3, won: 3, lost: 0, net: 15 },
      { side: 2, played: 3, won: 2, lost: 1, net: 7 },
      { side: 3, played: 3, won: 1, lost: 2, net: -3 },
      { side: 4, played: 3, won: 0, lost: 3, net: -19 },
    ];
    return event(t);
  });
  await expect(page.locator(".tn-champ")).toContainText("Jay / Amy");
  await expect(page.locator(".tn-stage-now b")).toHaveText("比赛结束");
  await shot(page, "6-champion");
});

const SIX = [...NAMES, ["Leo", "Mia"], ["高高", "Fay"]];
const six = { ...base, count: 6, sides: SIX.map((names, i) => ({ id: i + 1, names, mine: i === 1 })) };
const row = (side: number, won: number, lost: number, net: number) => ({ side, played: won + lost, won, lost, net });
/** 小组赛 + 淘汰赛 after the groups: one semi-final played, the viewer's own to come. */
const groups = () => ({
  ...six,
  format: "groups",
  drawn: true,
  tables: [
    [row(1, 2, 0, 13), row(4, 1, 1, 2), row(5, 0, 2, -15)],
    [row(2, 2, 0, 9), row(6, 1, 1, -1), row(3, 0, 2, -8)],
  ],
  rounds: [
    [match(1, 1, 4, [[21, 16]], "done"), match(2, 2, 6, [[21, 17]], "done")],
    [match(3, 1, 5, [[21, 13]], "done"), match(4, 2, 3, [[21, 16]], "done")],
    [match(5, 4, 5, [[21, 14]], "done"), match(6, 6, 3, [[21, 18]], "done")],
  ],
  knockout: [
    [match(7, 1, 6, [[21, 15]], "done"), match(8, 2, 4, null, "open", { canRecord: true }) as any],
    [{ ...match(9, 1, 0, null, "open"), b: null } as any],
  ],
});

test("six sides: the draw offers the formats that fit, the recommended one picked", async ({ page }) => {
  const posts = await open(page, () => event({ ...six, confirmed: true, canDraw: true, manages: true }));
  await page.getByRole("button", { name: "随机抽签" }).click();
  const pick = page.getByRole("group", { name: "赛制" }).getByRole("button");
  await expect(pick).toHaveCount(3);
  await expect(pick.nth(2)).toContainText("最多 8 场");
  await expect(pick.first()).toContainText("小组赛 + 淘汰赛");
  await expect(pick.first()).toContainText("一共 9 场");
  await expect(pick.first()).toHaveAttribute("aria-pressed", "true");
  await page.waitForTimeout(400);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/7-format.png` });
  await pick.nth(1).click();
  await page.getByRole("button", { name: "开始抽签" }).click();
  await expect.poll(() => posts).toEqual([["draw", { format: "rr" }]]);
});

test("groups, then the bracket: who meets, and a match's score from its box", async ({ page }) => {
  await open(page, () => event(groups()));
  await expect(page.locator(".tn-stage-now b")).toHaveText("半决赛");
  await expect(page.locator(".tn-table")).toHaveCount(2);
  await expect(page.locator(".tn-table").first()).toContainText("前 2 名出线");
  await expect(page.locator(".tn-table tbody tr").nth(1)).toContainText("半决赛，对 B 组第 1");
  await expect(page.locator(".tn-now h4")).toHaveText(["现在"]);
  await expect(page.locator(".tn-now")).toContainText("半决赛");
  await expect(page.locator(".tn-fold")).not.toHaveAttribute("open");
  await expect(page.locator(".bk-col h5")).toHaveText(["半决赛", "决赛"]);
  const boxes = page.locator(".bk-box");
  await expect(boxes.nth(0).locator(".won")).toContainText("Jay / Amy");
  await expect(boxes.nth(1)).toHaveClass(/act/);
  await expect(boxes.nth(2)).toContainText("待定");
  // The final sits level with the middle between the two semi-finals.
  const mid = async (i: number) => {
    const b = (await boxes.nth(i).boundingBox())!;
    return b.y + b.height / 2;
  };
  expect(Math.abs((await mid(2)) - ((await mid(0)) + (await mid(1))) / 2)).toBeLessThan(1);
  await shot(page, "8-bracket");
  await boxes.nth(0).click();
  await expect(page.locator(".tn-score b.won")).toHaveText("21");
  await expect(page.getByRole("button", { name: "保存" })).toHaveCount(0); // not theirs to change
});

test("a long bracket scrolls by itself, not the page", async ({ page }) => {
  await open(page, () => {
    const g = groups();
    const tbd = (id: number) => ({ ...match(id, 0, 0, null, "open"), a: null, b: null });
    g.knockout = [[g.knockout[0]![0], g.knockout[0]![1], tbd(10), tbd(11)], [tbd(12), tbd(13)], [tbd(14)]];
    return event(g);
  });
  await expect(page.locator(".bk-col h5")).toHaveText(["1/4 决赛", "半决赛", "决赛"]);
  await expect(page.locator(".bk-strip")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  expect(await page.locator(".bk-scroll").evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
  await shot(page, "9-long");
  await page.evaluate(() => {
    document.documentElement.dataset.mode = "dark";
  });
  await shot(page, "10-dark");
});

const EIGHT = [...SIX, ["Ben", "Olivia"], ["Frank", "Ann"]];
/** 淘汰赛 + 安慰赛 for eight, over but for the last match of 安慰赛 when `left`. */
const knockout = (left: boolean) => ({
  ...base,
  count: 8,
  sides: EIGHT.map((names, i) => ({ id: i + 1, names, mine: i === 1 })),
  format: "ko",
  drawn: true,
  knockout: [
    [
      match(1, 1, 4, [[21, 9]], "done"),
      match(2, 3, 5, [[18, 21]], "done"),
      match(3, 2, 6, [[21, 19]], "done"),
      match(4, 8, 7, [[14, 21]], "done"),
    ],
    [match(5, 1, 5, [[21, 16]], "done"), match(6, 2, 7, [[21, 15]], "done")],
    [match(7, 1, 2, [[19, 21]], "done")],
  ],
  consolation: [
    [match(8, 4, 3, [[15, 21]], "done"), match(9, 6, 8, [[21, 17]], "done")],
    [left ? match(10, 3, 6, null, "open") : match(10, 3, 6, [[21, 12]], "done")],
  ],
  podium: [2, 1],
});

test("淘汰赛 with 安慰赛: both draws, the full view fits the screen, and the poster", async ({ page }) => {
  await open(page, () => event(knockout(false)));
  await expect(page.locator(".tn-stage-now b")).toHaveText("比赛结束");
  await expect(page.locator(".tn-steps li")).toHaveText(["抽签", "1/4 决赛", "半决赛", "决赛"]);
  await expect(page.locator(".tn-champ")).toContainText("安慰赛冠军Nick / Ivy");
  await expect(page.locator(".tn-champ dl > div").nth(1)).toHaveText("季军Leo / MiaBen / Olivia");
  await expect(page.locator(".tn-ko")).toHaveCount(2);
  await expect(page.locator(".tn-table")).toHaveCount(0);
  await shot(page, "14-knockout");

  const fits = async () => {
    const [box, sheet] = [
      (await page.locator(".tn-stage").boundingBox())!,
      (await page.locator(".tn-sheet").boundingBox())!,
    ];
    expect(sheet.x).toBeGreaterThanOrEqual(box.x - 1);
    expect(sheet.y).toBeGreaterThanOrEqual(box.y - 1);
    expect(sheet.x + sheet.width).toBeLessThanOrEqual(box.x + box.width + 1);
    expect(sheet.y + sheet.height).toBeLessThanOrEqual(box.y + box.height + 1);
    return sheet;
  };
  await page.getByRole("button", { name: "横屏大图" }).click();
  await expect(page.locator(".tn-sheet .bk")).toHaveCount(2);
  await page.waitForTimeout(400);
  const upright = await fits();
  expect(upright.height).toBeGreaterThan(upright.width); // on its side on an upright phone
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/15-wide-phone.png` });
  for (const [name, width, height] of [
    ["16-wide-turned", 844, 390],
    ["17-wide-desktop", 1280, 800],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(300);
    const s = await fits();
    expect(s.width).toBeGreaterThan(s.height);
    expect((await page.locator(".panel.tn-wide").boundingBox())!).toEqual({ x: 0, y: 0, width, height });
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "返回" }).last().click();
  await expect(page.locator(".tn-stage")).toHaveCount(0);

  await page.getByRole("button", { name: "冠军海报" }).click();
  const poster = page.getByRole("img", { name: "冠军 小明 / 陈晨" });
  await expect(poster).toBeVisible();
  await page.waitForTimeout(400);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/18-poster.png` });
});

test("the champion stands while 安慰赛 is still on, and a bye reads 轮空", async ({ page }) => {
  await open(page, () => {
    const t = knockout(true);
    t.knockout[0]![0] = { ...match(1, 1, 0, null, "open"), b: -1 } as any;
    return event(t);
  });
  await expect(page.locator(".tn-stage-now b")).toHaveText("安慰赛进行中");
  await expect(page.locator(".bk-box").first()).toContainText("轮空");
});

test("rounds played to the end fold away; 没来 is a choice in the score panel", async ({ page }) => {
  const posts = await open(page, () => {
    const t = knockout(true);
    t.podium = null as any;
    t.manages = true;
    t.knockout[0]![1] = { ...t.knockout[0]![1]!, games: [], ended: "wo" } as any;
    t.knockout[1]![1] = match(6, 2, 7, null, "open", { canRecord: true });
    t.knockout[2]![0] = { ...match(7, 1, 0, null, "open"), b: null } as any;
    t.consolation[1]![0] = match(10, 3, 6, null, "open", { canRecord: true });
    return event(t);
  });
  await expect(page.locator(".tn-now").first().locator(".tn-match")).toHaveCount(2);
  const strip = page.locator(".bk-strip");
  await expect(strip).toHaveText(["1/4 决赛›", "半决赛›"]);
  await expect(page.locator(".bk-col h5")).toHaveText(["半决赛", "决赛", "决赛"]);
  await shot(page, "19-folded");
  await strip.first().click();
  await expect(page.locator(".bk-col h5").first()).toHaveText("1/4 决赛");
  await expect(page.locator(".bk-box").nth(1)).toContainText("没来");

  await page.locator(".tn-now .tn-match").first().click();
  await page.getByRole("button", { name: "没来", exact: true }).click();
  await expect(page.locator(".tn-score-row input")).toHaveCount(0);
  await page.getByRole("button", { name: "保存" }).click();
  await expect(page.locator(".tn-score ~ .error")).toHaveText("请选哪一队没来");
  await page.locator(".tn-ended .chip").nth(1).click();
  await page.waitForTimeout(400);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/20-noshow.png` });
  await page.getByRole("button", { name: "保存" }).click();
  await expect.poll(() => posts).toEqual([["matches/6/score", { games: [], ended: "wo", winner: 0 }]]);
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
  await expect(page.getByText("排队系统")).toHaveCount(0);
  await expect(page.getByRole("switch", { name: "报名截止时间" })).toHaveCount(0);
  await expect(page.getByText("需要收款")).toHaveCount(0);
  await page.getByLabel("每人报名费").fill("20");
  await shot(page, "1-new");
  await page.getByRole("button", { name: "创建比赛" }).click();
  await expect
    .poll(() => body)
    .toMatchObject({ kind: "XD", scoring: "1x21", entryFee: "20", queueRoundMin: null, noDeadline: false });
});

test("in English no step of the timeline runs into its date", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("lang", "en"));
  await open(page, () => event({ ...base }, { status: "open", canEdit: true }));
  // A phone's own letters may be wider than this machine's.
  await page.addStyleTag({ content: 'html.sport { --font: "DejaVu Sans" !important }' });
  const names = page.locator(".tn-time b");
  await expect(names).toHaveCount(3);
  expect(await names.evaluateAll((els) => els.every((el) => el.scrollWidth <= el.clientWidth))).toBe(true);
});

test("AI 记比分: a sheet's matches are checked, then recorded one after another", async ({ page }) => {
  const mine = { canRecord: true };
  const tn = {
    ...drawn(match(4, 2, 4, null, "open", mine)),
    manages: true,
    ai: true,
  };
  tn.rounds[2] = [match(5, 1, 2, null, "open", mine), match(6, 3, 4, null, "open", mine)];
  const posts = await open(page, () => event(tn));
  await page.route("**/events/9/matches/read", (r) =>
    r.fulfill({
      json: {
        matches: [
          { id: 4, games: [[21, 18]], unsure: [0] },
          { id: 5, games: [[21, 20]], unsure: [0] },
          { id: 6, games: [[21, 10]], unsure: [] },
        ],
        left: 3,
      },
    }),
  );
  await page.getByRole("button", { name: "拍计分纸，一次记几场" }).click();
  const jpeg = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 600;
    c.height = 200;
    const x = c.getContext("2d")!;
    x.fillStyle = "#fbf8ee";
    x.fillRect(0, 0, 600, 200);
    x.fillStyle = "#24407c";
    x.font = "28px sans-serif";
    ["Ming / Chen - Ken / Eva  21:18", "Jay / Amy - Ming / Chen  21:20", "Nick / Ivy - Ken / Eva  21:10"].forEach(
      (s, i) => x.fillText(s, 40, 50 + i * 50),
    );
    return c.toDataURL("image/jpeg").split(",")[1]!;
  });
  const file = { name: "sheet.jpg", mimeType: "image/jpeg", buffer: Buffer.from(jpeg, "base64") };
  await page.locator(".read-box input[type=file]").first().setInputFiles(file);
  const panel = page.getByRole("dialog", { name: "核对比分" });
  await expect(panel.locator(".read-match")).toHaveCount(3);
  await expect(panel).toContainText("另外 3 场没列出来");
  if (SHOTS) await page.waitForTimeout(400).then(() => page.screenshot({ path: `${SHOTS}/16-sheet.png` }));
  await panel.getByRole("button", { name: "3 场都没错，保存" }).click();
  await expect(panel.locator(".read-match .error")).toHaveText("比分不对：这场是一局 21 分");
  expect(posts).toEqual([]);
  await panel.getByLabel("小明 / 陈晨 第 1 局").nth(1).fill("19");
  // One is refused by the server: the others are in, and it stays to be put right.
  await page.route("**/matches/6/score", (r) => r.fulfill({ status: 400, json: { error: { message: "x" } } }), {
    times: 1,
  });
  await panel.getByRole("button", { name: "3 场都没错，保存" }).click();
  await expect(panel.locator(".read-match")).toHaveCount(1);
  await panel.getByRole("button", { name: "1 场都没错，保存" }).click();
  await expect(page.locator(".panel")).toHaveCount(0);
  expect(posts).toEqual([
    ["matches/4/score", { games: [[21, 18]] }],
    ["matches/5/score", { games: [[21, 19]] }],
    ["matches/6/score", { games: [[21, 10]] }],
  ]);
});
