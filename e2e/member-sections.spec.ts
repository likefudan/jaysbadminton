import { expect, test, type Page } from "@playwright/test";
import { MEMBER_SESSION, openEvent } from "./signIn";

const base = {
  startTime: "20:30",
  endTime: "22:30",
  location: "Synergy",
  address: "",
  title: "",
  deadlineAt: "2030-01-01T00:00:00Z",
  headcount: 3,
  myFriends: [] as string[] | null,
  selfSignedUp: true,
  canEdit: false,
  friendCap: 2,
  organizer: null,
  runByMe: false,
  managerName: "Jay",
  ownerName: "Jay",
  payment: null as object | null,
  roster: null,
};
const bill = (status: string) => ({
  amountCents: 1200,
  paidCents: status === "paid" ? 1200 : 0,
  refundCents: 0,
  status,
  code: "X",
  shares: [],
  payeeName: "Jay",
  venmoUsername: "jay",
  zelleAccount: "",
});
const ev = (id: number, date: string, title: string, o: object) => ({ ...base, id, code: `E${id}`, date, title, ...o });

const events = [
  // Newest first, as the server sends them.
  ev(6, "2030-11-10", "提前结清", { status: "settled", payment: bill("paid") }),
  ev(5, "2030-11-03", "还能报名", { status: "open", myFriends: null, selfSignedUp: false, canEdit: true }),
  ev(4, "2030-10-27", "已报名", {
    status: "open",
    canEdit: true,
    myFriends: ["朋友"],
    roster: [
      { name: "Ke", friendOf: null, mine: true, absent: false },
      { name: "Ke的朋友1", friendOf: "Ke", mine: true, absent: false },
      { name: "arturo", friendOf: null, mine: false, absent: false },
    ],
  }),
  ev(3, "2030-10-20", "已截止", { status: "closed" }),
  ev(2, "2030-10-13", "待付款", { status: "finalized", payment: bill("unpaid") }),
];

async function memberEvents(page: Page) {
  await page.route("**/api/auth/session", (route) => route.fulfill({ json: MEMBER_SESSION }));
  await page.route("**/api/m/session/me", (route) =>
    route.fulfill({ json: { id: "M007", username: "Ke", wechatNickname: "ke", active: true, isOwner: false } }),
  );
  for (const path of ["profile", "stats", "push"])
    await page.route(`**/api/m/session/${path}`, (route) =>
      route.fulfill({ status: 503, json: { error: { message: "x" } } }),
    );
  await page.route("**/api/m/session/events", (route) =>
    route.fulfill({
      json: {
        events,
        history: [],
        friendCap: 2,
      },
    }),
  );
}

/** 活动: the next event they are on, what is owed, then what they are on and what they could join. */
test("活动 puts each event where it belongs", async ({ page }) => {
  await memberEvents(page);
  await page.goto("/me");
  // Closed to sign-ups, but they are on it and it is the soonest.
  await expect(page.locator(".sp-poster")).toContainText("已截止 · Synergy");
  await expect(page.locator("h2.sp-sec")).toHaveText(["我报名的", "可以报名"]);
  await expect(page.locator("main")).toContainText("待付款");
  // Paid before it was played: nothing left to do.
  await expect(page.locator("main")).not.toContainText("提前结清");
});

test("an event's card is coloured by where one stands with it, and says so", async ({ page }) => {
  await memberEvents(page);
  const card = page.locator(".ev-card");
  // Their own in the accent colour until billed (closed ones too), one they could join in the light one, billed ones plain.
  for (const [title, tone, chip] of [
    ["已报名", "hero", "已报名"],
    ["还能报名", "soft", null],
    ["已截止", "hero", "已报名（已截止）"],
    ["待付款", "plain", "已报名（待付款）"],
  ] as const) {
    await openEvent(page, () => events.find((e) => e.title === title)!);
    await expect(card).toHaveClass(new RegExp(`tone-${tone}`));
    // Their own ones say so with a tick.
    if (chip) await expect(card.locator(".sp-chip")).toHaveText(chip);
    await expect(card.locator(".sp-chip svg")).toHaveCount(chip ? 1 : 0);
  }
});
