import { expect, test, type Page } from "@playwright/test";
import { MEMBER_SESSION, openEvent } from "./signIn";

/** 无需收款 on a player's card (the admin side and the API are covered by the unit tests). */
const event = {
  id: 9,
  code: "30-1024",
  date: "2030-10-24",
  startTime: "20:00",
  endTime: "22:30",
  location: "Bintang Badminton Center",
  address: "1234 Main St, Fremont, CA",
  title: "",
  notes: "",
  queueRoundMin: 45,
  noFee: true,
  deadlineAt: "2030-10-23T00:00:00Z",
  status: "closed",
  headcount: 12,
  myFriends: [],
  selfSignedUp: true,
  canEdit: false,
  friendCap: 2,
  organizer: "Arturo",
  runByMe: false,
  managerName: "Arturo",
  ownerName: "Jay",
  payment: null,
  roster: [
    { name: "Ke", friendOf: null, mine: true, absent: false },
    { name: "Arturo", friendOf: null, mine: false, absent: false },
  ],
  queue: null,
  courts: [],
};
const plain = { ...event, id: 10, code: "30-1026", date: "2030-10-26", noFee: false, status: "open" };

async function member(page: Page) {
  await page.route("**/api/auth/session", (route) => route.fulfill({ json: MEMBER_SESSION }));
  await page.route("**/api/m/session/me", (route) =>
    route.fulfill({ json: { id: "M007", username: "Ke", wechatNickname: "ke", active: true, isOwner: false } }),
  );
  for (const path of ["profile", "stats", "push"])
    await page.route(`**/api/m/session/${path}`, (route) =>
      route.fulfill({ status: 503, json: { error: { message: "x" } } }),
    );
}

test("says how the court fee is paid", async ({ page }) => {
  await member(page);
  const card = page.locator(".ev-card");
  await openEvent(page, () => event);
  await expect(card).toContainText("每人自付场地费");
  await page.screenshot({ path: test.info().outputPath("no-fee-member.png"), fullPage: true });
  await openEvent(page, () => plain);
  await expect(card).toContainText("活动后由 Arturo 结算");
});
