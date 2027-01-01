import type {
  AccountsAdded,
  GuestChoices,
  LotteryCheers,
  MemberPush,
  MyEventShare,
  MyInvite,
  PushKindsNow,
  PushRemoved,
  Rejoined,
} from "../../shared/types";
import type { PushTest } from "../../shared/rallyTypes";
import type { AvatarSet, MyLottery, Notice, NoticeList, PartnerChoices } from "../../shared/types";
import { noticeOf, noticePicture, noticesKept } from "../notices";
import type { PointsPage } from "../../shared/points";
import { pointsPage } from "../points";
import { buddiesAt } from "../buddies";
import { shareOf } from "../eventShares";
import { inviteDays } from "../joining";
import { inviteLink } from "../../shared/invite";
import { report } from "../report";
import { Hono } from "hono";
import { settle } from "../../shared/settle";
import {
  BOARD_KEYS,
  type BoardKey,
  type LeavePreview,
  type MeResponse,
  type MyBoards,
  type MyEvent,
  type MyEventResponse,
  type MyEventsResponse,
  type MyHistoryEvent,
  type MyPayment,
  type MyRosterEntry,
  type PaymentStatus,
} from "../../shared/types";
import { refundOf, savedInput, toSettleRows } from "../billing";
import { memberProfile, setMemberEmail, setWechatNickname } from "../profile";
import { myBoards, myStats, setExtraSpend, setMyBoard, yearReview } from "../stats";
import { can, eventManager, eventPayee, memberRole, organizersEnabled, ownerId, payeeProfile } from "../organizers";
import { ownerName, payeeName } from "../payees";
import {
  bookedCourts,
  broughtBy,
  closeExpired,
  friendCap,
  friendCount,
  getEvent,
  guestChoices,
  guestCount,
  guestsMissed,
  newcomers,
  removeSignup,
  roster,
  setSignup,
  setStay,
  checkEventStay,
  summaries,
  type EventRow,
  validateFriends,
  validateGuests,
} from "../events";
import type { Env } from "../env";
import { countEventDevice } from "../eventDevices";
import { badRequest, HttpError, readJson, str } from "../http";
import { type MemberRow, renameMember } from "../members";
import { developerMember } from "../developer";
import { assertMayEraseSelf, eraseMember, erasedName } from "../erase";
import { audit, groupAudit } from "../audit";
import { fcmConfigured } from "../fcm";
import {
  endpointOf,
  pushBrought,
  pushGuestLeft,
  pushKinds,
  pushTest,
  pushWelcome,
  setPushKind,
  sendSoon,
  subscribe,
  unsubscribe,
  pageKeys,
} from "../push";
import { googleMember, requireSameOrigin } from "../googleAuth";
import { readCourtPhoto } from "../courtPhoto";
import { avatarOf, avatarsById, faceOf, setAvatarMode, uploadAvatar } from "../avatars";
import { linkBase, siteGreeting } from "../site";
import { announceResults, cheer, memberLottery, optLottery } from "../lottery";
import { readMyScores, readScoreSheet } from "../readScores";
import { answerMatch, deleteMatch, recordMatch, scorePeople, scoreSummary } from "../scores";
import { confirmList, confirmScore, draw, partnerChoices, recordScore, setPartner, tournamentOf } from "../tournament";
import { leaveGroup, leavePreview, rejoin } from "../leaving";
import { errorText, requestLang } from "../errorText";
import {
  eventLikes,
  justPlayed,
  likeCounts,
  likeOpen,
  likeSettings,
  likeSummary,
  putAway,
  putAwayIds,
  setLike,
} from "../likes";
import { zoneOf } from "../zone";
import {
  calorieReadDays,
  caloriesOf,
  canRead,
  deleteCalories,
  myCalories,
  setCalorieBoard,
  shortcutOutdated,
  shortcutSetting,
  startUpload,
} from "../calories";
import {
  addAccount,
  addAccounts,
  clearAccounts,
  queueInfo,
  queueAlways,
  queueLive,
  queueLocked,
  queueOnCard,
  removeAccount,
  removeCourt,
  removeCourts,
  saveCourt,
} from "../courtQueue";
import { venueMapsOn } from "../venueMap";

type Vars = { member: MemberRow };
export const memberRoutes = new Hono<{ Bindings: Env; Variables: Vars }>();

memberRoutes.use("/session/*", async (c, next) => {
  if (c.req.method !== "GET") requireSameOrigin(c);
  const m = await googleMember(c);
  // 已停用: they can still look, pay, cancel and delete what is theirs, but no longer show up in
  // the group (a new name or photo, the 抽奖, the boards, new pushes).
  if (m.status === "inactive" && c.req.method !== "GET" && CLOSED_TO_INACTIVE.test(c.req.path))
    throw badRequest(`你的账号已停用，不能做这个操作。有疑问请联系 ${await ownerName(c.env.DB)}。`);
  c.set("member", m);
  await next();
});
const CLOSED_TO_INACTIVE =
  /\/(avatar|avatar\/mode|rename|wechat|lottery\/cheer|lottery\/opt|calories\/board|boards|push\/subscribe|events\/[^/]+\/calories)$/;

memberRoutes.get("/session/me", async (c) => {
  const m = c.get("member");
  return c.json<MeResponse>({
    id: m.id,
    username: m.username,
    wechatNickname: m.wechat_nickname,
    isOwner: m.is_owner === 1,
    // Not the staging developer login, which has its own switch to the admin pages.
    canAdmin: !(await developerMember(c)) && m.status === "active" && memberRole(c.env, m) !== "member",
    active: m.status === "active",
    ...(m.status === "inactive" && m.left_at && { left: true, rejoinAsked: !!m.rejoin_asked_at }),
    ...(await faceOf(c.env, m)),
    googlePicture: !!m.google_picture,
    greeting: await siteGreeting(c.env),
  });
});

// 头像: a photo cropped and shrunk on the phone, or back to the Google picture, or none.
memberRoutes.post("/session/avatar", async (c) => {
  const body = await readJson(c.req.raw);
  const m = c.get("member");
  // The account's, one for every group, and no copy here (accountAvatar.ts); the group's own where no
  // account stands behind the member, as on a website of one group.
  if (await c.env.ACCOUNT_AVATAR?.set(m, { image: body.image })) {
    await setAvatarMode(c.env, m, "google");
    return c.json<AvatarSet>({ avatar: await avatarOf(c.env, m) });
  }
  return c.json<AvatarSet>({ avatar: await uploadAvatar(c.env, m, body.image) });
});
memberRoutes.post("/session/avatar/mode", async (c) => {
  const body = await readJson(c.req.raw);
  if (body.mode !== "google" && body.mode !== "none") throw badRequest("请选择头像");
  await c.env.ACCOUNT_AVATAR?.set(c.get("member"), { mode: body.mode });
  await setAvatarMode(c.env, c.get("member"), body.mode);
  return c.json({ ok: true });
});

// 抽奖 (Ke Li 2026-11-16): the one under way, if any; looking counts as watching. Once the last draw
// has landed, the first to look sends the winners' notices (the cron does it otherwise).
memberRoutes.get("/session/lottery", async (c) => {
  const lottery = await memberLottery(c.env, c.get("member").id);
  if (lottery?.status === "drawn" && lottery.seed) {
    const work = announceResults(c.env)
      .then((sent) => sent && sendSoon(c))
      .catch((err) => console.error("lottery notices failed:", err));
    try {
      c.executionCtx.waitUntil(work);
    } catch {
      // No execution context (a direct call in tests): the promise still runs.
    }
  }
  return c.json<MyLottery>({ lottery });
});
memberRoutes.post("/session/lottery/cheer", async (c) =>
  c.json<LotteryCheers>(await cheer(c.env, c.get("member").id, (await readJson(c.req.raw)).n)),
);

memberRoutes.post("/session/lottery/opt", async (c) => {
  await optLottery(c.env, c.get("member").id, (await readJson(c.req.raw)).out === true);
  return c.json<MyLottery>({ lottery: await memberLottery(c.env, c.get("member").id) });
});

memberRoutes.get("/session/stats", async (c) => c.json(await myStats(c.env, c.get("member").id)));
// 自付费用: what they paid themselves for one event in 我的花费 (cents, 0 clears). Theirs alone.
memberRoutes.post("/session/stats/extra", async (c) => {
  const body = await readJson(c.req.raw);
  await setExtraSpend(c.env, c.get("member").id, Number(body.eventId), Number(body.cents));
  return c.json({ ok: true });
});

// 年度回顾: their own year, ?year= for an earlier one.
memberRoutes.get("/session/year", async (c) =>
  c.json(await yearReview(c.env, c.get("member").id, Number(c.req.query("year")) || undefined)),
);

// 个人信息: basics and the activity map; the admin's note never appears here.
memberRoutes.get("/session/profile", async (c) => c.json(await memberProfile(c.env, c.get("member"))));

memberRoutes.post("/session/email", async (c) => {
  const body = await readJson(c.req.raw);
  await setMemberEmail(c.env, c.get("member"), str(body.email));
  return c.json({ ok: true });
});

memberRoutes.post("/session/wechat", async (c) => {
  const body = await readJson(c.req.raw);
  await setWechatNickname(c.env, c.get("member"), str(body.wechatNickname));
  return c.json({ ok: true });
});

memberRoutes.post("/session/rename", async (c) => {
  const body = await readJson(c.req.raw);
  await renameMember(c.env, c.get("member"), str(body.username));
  return c.json({ ok: true });
});

// 删除账号: the member's own choice, asked twice on the page. Everything about them goes
// (erase.ts); the same Google account can apply again as a new member.
memberRoutes.post("/session/account/delete", async (c) => {
  const m = c.get("member");
  const body = await readJson(c.req.raw);
  if (body.confirm !== true) throw badRequest("请先确认要删除账号");
  await assertMayEraseSelf(c.env, m);
  if (await eraseMember(c.env, m))
    await groupAudit(c.env, { memberId: m.id }, "delete", m.id, `${erasedName(m)} 自己删除了账号`);
  return c.json({ ok: true });
});

// 退群 (leaving.ts): what it would do, then the leaving itself, asked twice on the page; and back again
// before the group has let go of them.
memberRoutes.get("/session/leave", async (c) => {
  const p = await leavePreview(c.env, c.get("member"));
  const refused = p.refused && errorText(requestLang(c.req.header("X-Lang")), p.refused);
  return c.json<LeavePreview>({ ...p, refused }, 200, { "Cache-Control": "no-store" });
});
memberRoutes.post("/session/leave", async (c) => {
  const body = await readJson(c.req.raw);
  if (body.confirm !== true) throw badRequest("请先确认要退群");
  return c.json({ ok: true, ...(await leaveGroup(c.env, c.get("member"))) });
});
memberRoutes.post("/session/rejoin", async (c) =>
  c.json<Rejoined & { ok: true }>({ ok: true, ...(await rejoin(c.env, c.get("member"))) }),
);

// 举报 under 设置 › 隐私: by email to the Owner and the site maintainer (report.ts).
memberRoutes.post("/session/report", async (c) => {
  const body = await readJson(c.req.raw);
  await report(c.env, c.get("member"), body.about, body.text);
  return c.json({ ok: true });
});

memberRoutes.get("/session/events", async (c) => {
  const m = c.get("member");
  // 我的活动: every event they signed up for or were billed for (cancelled ones left out), plus the
  // open ones they can still join; newest first.
  const { results } = await c.env.DB.prepare(
    `SELECT * FROM events WHERE status != 'cancelled' AND (status = 'open'
       OR id IN (SELECT event_id FROM registrations WHERE member_id = ?1 OR paid_by = ?1)
       OR id IN (SELECT event_id FROM payments WHERE member_id = ?1))
     ORDER BY start_at DESC`,
  )
    .bind(m.id)
    .all<EventRow>();
  const [mine, likeCfg] = await Promise.all([myRows(c.env, m), likeSettings(c.env)]);
  const generalCap = await friendCap(c.env);

  // 历史活动: over and paid up. Kept light (no roster or bill breakdown) so years of history stay
  // within the per-request query budget; the event's own page (/e/:code) has the full card.
  const ended = new Date().toISOString();
  // 刚打完: one they played a little while ago stays among the current ones (MyEvent.justPlayed).
  const played = (e: EventRow) =>
    m.status === "active" && mine.regsOf(e.id).some((r) => r.friend_index === 0 && r.attended === 1);
  const isHistory = (e: EventRow) =>
    (e.status === "finalized" || e.status === "settled") &&
    e.end_at <= ended &&
    !(played(e) && justPlayed(e, likeCfg.hours) && !mine.putAway.has(e.id)) &&
    // Brought by someone (带群友): over once whoever brought them has paid.
    (mine.payOf(e.id)?.status ?? mine.broughtOf(e.id)?.status ?? "paid") === "paid";
  const history: MyHistoryEvent[] = results.filter(isHistory).map((e) => {
    const rows = mine.regsOf(e.id);
    return {
      id: e.id,
      code: e.code,
      date: e.date,
      title: e.title,
      location: e.location,
      amountCents: mine.payOf(e.id)?.amount_due_cents ?? null,
      attended: rows.some((r) => r.friend_index === 0 && r.attended === 1),
      friends: rows.filter((r) => r.friend_index > 0).length + mine.guestsOf(e.id).length,
      paidBy: mine.broughtOf(e.id)?.username ?? null,
      kcal: mine.kcalOf(e.id),
      likes: mine.likesOf(e.id)?.received ?? 0,
      likeOpen:
        m.status === "active" &&
        rows.some((r) => r.friend_index === 0 && r.attended === 1) &&
        likeOpen(e, likeCfg.hours),
      // A free 比赛 cost nothing: 每人自付场地费 is not said of it.
      noFee: e.no_fee === 1 && !e.kind,
      unsettled: e.unsettled === 1,
    };
  });

  return c.json<MyEventsResponse>({
    events: await myEvents(
      c.env,
      m,
      results.filter((e) => !isHistory(e)),
      mine,
      generalCap,
    ),
    history,
    friendCap: generalCap,
  });
});

/**
 * One event as it shows on 我的活动, for its own page (/e/:code): the same card, roster and bill,
 * history included (an event over and paid up still shows who came and what they paid). One they
 * are not on still gets the card (no roster, no bill, 你没有报名), so the page keeps the new look.
 * null only when cancelled: the page shows the public card.
 */
memberRoutes.get("/session/events/:id", async (c) => {
  const m = c.get("member");
  const id = Number(c.req.param("id"));
  if (!Number.isInteger(id)) throw new HttpError(404, "event_not_found", "找不到这个活动");
  const row = await getEvent(c.env, id);
  const list =
    row.status === "cancelled"
      ? []
      : await myEvents(c.env, m, [row], await myRows(c.env, m, id), await friendCap(c.env), true);
  const event = list[0];
  if (!event) return c.json<MyEventResponse>({ event: null });
  // What the large card shows besides, here as on 今天 (hub.ts); it does without either.
  const [map, buddies] = await Promise.all([
    venueMapsOn(c.env)
      .then((on) => (on ? c.env.VENUE_MAP?.(event.address) : undefined))
      .catch((err) => {
        console.error("looking up the venue's map failed:", err);
        return undefined;
      }),
    row.end_at > new Date().toISOString() ? buddiesAt(c.env, m.id, [id]) : null,
  ]);
  return c.json<MyEventResponse>({
    event: { ...event, ...(map && { map }), ...(buddies?.has(id) && { buddies: buddies.get(id) }) },
  });
});

type MyRows = Awaited<ReturnType<typeof myRows>>;

/** The member's own sign-ups and bills (all of them, or one event's), read once and looked up per event. */
async function myRows(env: Env, m: MemberRow, eventId?: number) {
  const only = eventId === undefined ? "" : " AND event_id = ?";
  const args = eventId === undefined ? [m.id] : [m.id, eventId];
  const [pays, regs, guests, brought, kcal, likes, putAway] = await Promise.all([
    env.DB.prepare(`SELECT * FROM payments WHERE member_id = ?${only}`)
      .bind(...args)
      .all<{
        event_id: number;
        amount_due_cents: number;
        amount_paid_cents: number;
        refunded_cents: number;
        payment_code: string;
        status: PaymentStatus;
      }>(),
    env.DB.prepare(`SELECT event_id, friend_index, friend_name, attended FROM registrations WHERE member_id = ?${only}`)
      .bind(...args)
      .all<{ event_id: number; friend_index: number; friend_name: string | null; attended: number }>(),
    // 带群友: the group members they bring and pay for, in the order they were added.
    env.DB.prepare(
      `SELECT r.event_id, r.member_id, m.username FROM registrations r JOIN members m ON m.id = r.member_id
       WHERE r.paid_by = ?${only.replace("event_id", "r.event_id")} ORDER BY r.id`,
    )
      .bind(...args)
      .all<{ event_id: number; member_id: string; username: string }>(),
    // …and whoever brought them, with that person's bill once there is one.
    env.DB.prepare(
      `SELECT r.event_id, r.paid_by, m.username, p.status FROM registrations r JOIN members m ON m.id = r.paid_by
       LEFT JOIN payments p ON p.event_id = r.event_id AND p.member_id = r.paid_by
       WHERE r.member_id = ? AND r.friend_index = 0 AND r.paid_by IS NOT NULL${only.replace("event_id", "r.event_id")}`,
    )
      .bind(...args)
      .all<{ event_id: number; paid_by: string; username: string; status: PaymentStatus | null }>(),
    caloriesOf(env, m.id, eventId === undefined ? undefined : [eventId]),
    likeCounts(env, m.id, eventId === undefined ? undefined : [eventId]),
    putAwayIds(env, m.id),
  ]);
  return {
    payOf: (id: number) => pays.results.find((p) => p.event_id === id),
    regsOf: (id: number) => regs.results.filter((r) => r.event_id === id),
    guestsOf: (id: number) => guests.results.filter((r) => r.event_id === id),
    broughtOf: (id: number) => brought.results.find((r) => r.event_id === id),
    kcalOf: (id: number) => kcal.get(id) ?? null,
    likesOf: (id: number) => likes.get(id),
    /** 收起: the 刚打完 ones they put away themselves. */
    putAway,
  };
}

/**
 * The 我的活动 cards for these events, in order; events they are not on and can't join are left out,
 * unless `all` (an event's own page, which shows its card either way).
 */
async function myEvents(
  env: Env,
  m: MemberRow,
  results: EventRow[],
  mine: MyRows,
  generalCap: number,
  all = false,
): Promise<MyEvent[]> {
  // Where each event's money goes: its payee's accounts, looked up once per payee.
  const payees = new Map<string | null, Promise<{ name: string; venmo: string; zelle: string }>>();
  const payTo = (id: string | null) => {
    let p = payees.get(id);
    if (!p) {
      p = Promise.all([payeeName(env.DB, id), payeeProfile(env.DB, id)]).then(([name, profile]) => ({
        name,
        venmo: profile?.venmoUsername ?? "",
        zelle: profile?.zelleAccount ?? "",
      }));
      payees.set(id, p);
    }
    return p;
  };
  const rowOf = new Map(results.map((e) => [e.id, e]));
  // 组织：the organizer's name on the events they run; nothing on the Owner's, as before.
  // Only while the feature is on: with it off, nobody is shown as running an event (as before).
  const named = organizersEnabled(env);
  const owner = named ? await ownerId(env.DB) : null;
  const organizers = new Map<string, Promise<string>>();
  const organizerOf = async (e: EventRow) => {
    if (!named) return null;
    const id = await eventManager(env.DB, e);
    // Nobody on the Owner's, and not on one's own (an organizer looking at the events they run).
    if (!id || id === owner || id === m.id) return null;
    if (!organizers.has(id)) organizers.set(id, payeeName(env.DB, id));
    return organizers.get(id)!;
  };
  // Members see people by name, the Owner's included (Ke Li: names, not 群主).
  const ownerLabel = await ownerName(env.DB);
  const managers = new Map<string | null, Promise<string>>();
  const managerOf = async (e: EventRow) => {
    const id = await eventManager(env.DB, e);
    if (!managers.has(id)) managers.set(id, payeeName(env.DB, id));
    return managers.get(id)!;
  };
  // 谁会来's faces (Ke Li 2026-12-28): read once, and only when a list is shown at all.
  let faces: Promise<Map<string, string | null>> | null = null;
  const [list, readDays, shortcut, likeCfg, always] = await Promise.all([
    summaries(env, results),
    calorieReadDays(env),
    shortcutSetting(env),
    likeSettings(env),
    queueAlways(env),
  ]);
  // The events side by side: each needs a few reads of its own (roster, bill, queue, likes).
  const built = await Promise.all(
    list.map(async (e): Promise<MyEvent | null> => {
      const row = rowOf.get(e.id)!;
      const runs = await runsEvent(env, m, row);
      const rows = mine.regsOf(e.id);
      // 刚打完, unless they put it away themselves (收起).
      const fresh =
        m.status === "active" &&
        rows.some((r) => r.friend_index === 0 && r.attended === 1) &&
        justPlayed(row, likeCfg.hours);
      const friends = rows.filter((r) => r.friend_index > 0).sort((a, b) => a.friend_index - b.friend_index);
      const guests = mine.guestsOf(e.id);
      const brought = mine.broughtOf(e.id);
      const pay = mine.payOf(e.id);
      const selfOn = rows.some((r) => r.friend_index === 0);
      // On the list in any way: themselves, or friends or group members under them.
      const onIt = rows.length > 0 || guests.length > 0;
      // Events they are not on are only offered while open, and never to a disabled member.
      if (!all && !onIt && !pay && (e.status !== "open" || m.status !== "active")) return null;
      const settled = e.status === "finalized" || e.status === "settled";
      // One roster read serves both the bill breakdown and the list of who is coming.
      const people = onIt || (pay && settled) ? await roster(env, e.id) : [];
      let payment: MyPayment | null = null;
      if (pay && settled) {
        const input = await savedInput(env, e.id);
        const bill = input ? settle(toSettleRows(people), input).bills.find((b) => b.memberId === m.id) : undefined;
        const to = await payTo(await eventPayee(env.DB, row));
        payment = {
          amountCents: pay.amount_due_cents,
          paidCents: pay.amount_paid_cents,
          refundCents: refundOf(pay),
          status: pay.status,
          code: pay.payment_code,
          shares: bill?.shares ?? [],
          payeeName: to.name,
          venmoUsername: to.venmo,
          zelleAccount: to.zelle,
        };
      }
      // Who else is coming: only for members on the list themselves (the public pages show a count).
      let names: MyRosterEntry[] | null = null;
      if (selfOn) {
        faces ??= avatarsById(env);
        const [face, firsts] = await Promise.all([faces, newcomers(env, row)]);
        names = people.map((r) => ({
          name: r.name,
          // Their own photo, else their Google picture, as on the 排行榜; a friend by name has none.
          avatar: r.friendIndex === 0 ? (face.get(r.memberId) ?? null) : null,
          // A group member someone brought shows who did, except to themselves (they see 我).
          friendOf: r.friendIndex > 0 ? r.memberName : r.memberId !== m.id ? r.paidByName : null,
          mine: r.memberId === m.id || r.paidBy === m.id,
          absent: settled && !r.attended,
          first: r.friendIndex === 0 && firsts.has(r.memberId),
          arrive: r.arrive,
          leave: r.leave,
        }));
      }
      return {
        ...e,
        myFriends: onIt ? friends.map((f) => f.friend_name ?? "") : null,
        myGuests: guests.map((g) => ({ id: g.member_id, name: g.username })),
        broughtBy: brought
          ? { name: brought.username, billed: settled && brought.status !== null, paid: brought.status === "paid" }
          : null,
        selfSignedUp: selfOn,
        myStay: (() => {
          const own = people.find((r) => r.memberId === m.id && r.friendIndex === 0);
          return { arrive: own?.arrive ?? null, leave: own?.leave ?? null };
        })(),
        canEdit: m.status === "active" && (e.status === "open" || (runs && e.status === "closed")),
        friendCap: runs ? MANAGER_FRIEND_MAX : generalCap,
        organizer: await organizerOf(row),
        runByMe: runs && named,
        managerName: await managerOf(row),
        ownerName: ownerLabel,
        payment,
        roster: names,
        // 球场排队: for everyone playing (friends' hosts too) and whoever runs it.
        queue:
          (onIt || runs) && queueOnCard(row, always, zoneOf(env))
            ? await queueInfo(env, row, m.id, managesQueue(env, m), runs || memberRole(env, m) !== "member")
            : null,
        courts: onIt || runs ? bookedCourts(row) : [],
        kcal: mine.kcalOf(e.id),
        kcalOpen: canRead(row, selfOn, readDays),
        kcalUpdate: canRead(row, selfOn, readDays) && shortcutOutdated(m.calorie_shortcut_v, shortcut.version),
        kcalInstall: canRead(row, selfOn, readDays) ? shortcut.url : "",
        justPlayed: fresh && !mine.putAway.has(e.id),
        likes: await likeSummary(
          env,
          row,
          m.id,
          m.status === "active" && rows.some((r) => r.friend_index === 0 && r.attended === 1),
          mine.likesOf(e.id),
          likeCfg,
        ),
        // A 比赛 has its own matches: 比分 is for the ones people make up as they play.
        scores: row.kind
          ? null
          : await scoreSummary(
              env,
              row,
              m,
              selfOn,
              rows.some((r) => r.friend_index === 0 && r.attended === 1),
            ),
        tournament: row.kind ? await myTournament(env, m, row, onIt) : null,
      };
    }),
  );
  return built.filter((e): e is MyEvent => e !== null);
}

/**
 * Whoever runs the event (本场负责人: the Owner on theirs, an organizer on theirs) signing up from
 * their own member page follows the same rules as 我的报名 on the admin page: no friend cap, and
 * changes allowed after the deadline until Finalize. On someone else's event they are a player
 * like anyone else (the Owner can still change any list from the admin page).
 */
const runsEvent = async (env: Env, m: MemberRow, e: EventRow) =>
  // An organizer only while they are one and the feature is on; not money, so the flag may gate it.
  memberRole(env, m) !== "member" && (await eventManager(env.DB, e)) === m.id;
const MANAGER_FRIEND_MAX = 20;

async function openEventFor(c: { env: Env; get: (k: "member") => MemberRow }, id: string) {
  const m = c.get("member");
  if (m.status !== "active") throw badRequest(`你的账号已停用，不能报名。有疑问请联系 ${await ownerName(c.env.DB)}。`);
  await closeExpired(c.env);
  const e = await getEvent(c.env, Number(id));
  const runs = await runsEvent(c.env, m, e);
  if (runs && e.status === "closed") return { e, runs };
  if (e.status !== "open")
    throw badRequest(runs ? "已经结算，不能再改自己的报名；需要调整请在管理页直接改名单" : "报名已截止，不能再修改");
  return { e, runs };
}

/**
 * 分享: this event's own link for people outside the group (eventShares.ts), for anyone in the group
 * while sign-up is open. `share` null: no such link here, the page shares the event's own address.
 */
memberRoutes.get("/session/events/:id/share", async (c) => {
  const m = c.get("member");
  if (m.status !== "active") throw badRequest("你的账号已停用，不能分享活动");
  return c.json<MyEventShare>({ share: await shareOf(c.env, await getEvent(c.env, Number(c.req.param("id")))) });
});

/**
 * 分享 of the group itself, from its own pages: the invite code of today and the join address with it
 * in (Ke Li 2026-12-26: 「所有在群里面的人他都能够分享」), the same code Rally's 邀请 gives. At the address
 * a group had before too, where Rally's pages are not. `invite` null: a website of one group, which
 * shares its own address.
 */
memberRoutes.get("/session/invite", async (c) => {
  const m = c.get("member");
  if (!c.env.INVITES) return c.json<MyInvite>({ invite: null });
  if (m.status !== "active") throw badRequest("你的账号已停用，不能邀请别人");
  if (c.env.GROUP?.suspended) throw badRequest("这个群已经停用，不能邀请别人");
  const invite = await c.env.INVITES.today(await inviteDays(c.env));
  return c.json<MyInvite>({ invite: { ...invite, link: inviteLink(new URL(c.env.SITE_ORIGIN).origin, invite.code) } });
});

memberRoutes.post("/session/events/:id/signup", async (c) => {
  const { e, runs } = await openEventFor(c, c.req.param("id"));
  const body = await readJson(c.req.raw);
  const m = c.get("member");
  // Brought by someone (带群友): they're on the list already and can't change it or bring anyone.
  const by = await broughtBy(c.env, e.id, m.id);
  if (by) throw badRequest(`${await payeeName(c.env.DB, by)} 已经带你报名了。要自己报名，请先点「我不去了」`);
  const [cap, keep] = await Promise.all([runs ? null : friendCap(c.env), friendCount(c.env, e.id, m.id)]);
  // Left out (a page from before 带群友): the group members they bring stay as they are, and count.
  const guests = body.guests === undefined ? undefined : await validateGuests(c.env, e.id, m.id, body.guests);
  const friends = validateFriends(
    body.friends ?? [],
    cap,
    keep,
    guests?.length ?? (await guestCount(c.env, e.id, m.id)),
  );
  // 在场时间: left out by a page from before it, they keep what they had.
  const stay =
    body.arrive === undefined && body.leave === undefined
      ? null
      : checkEventStay(e, body.arrive, body.leave, zoneOf(c.env));
  // A new sign-up, not a change to one: counted for the event's 「系统」 card, by kind of system only.
  const fresh = !(await c.env.DB.prepare(
    "SELECT 1 FROM registrations WHERE event_id = ? AND member_id = ? AND friend_index = 0",
  )
    .bind(e.id, m.id)
    .first());
  const { added, removed, missed } = await setSignup(
    c.env,
    e.id,
    m.id,
    friends,
    false,
    guests,
    runs ? ["open", "closed"] : ["open"],
  );
  if (fresh) await countEventDevice(c.env, e.id, c.req.header("User-Agent"), "signed");
  if (stay) await setStay(c.env, e.id, m.id, stay);
  const pushed = await Promise.all([
    ...added.map((g) => pushBrought(c.env, e, g, m.id, m.id, true)),
    ...removed.map((g) => pushBrought(c.env, e, g, m.id, m.id, false)),
  ]);
  // 比赛, doubles: whom they play with; left out keeps it as it is.
  if (body.partner !== undefined)
    pushed.push(await setPartner(c.env, m, e, typeof body.partner === "string" && body.partner ? body.partner : null));
  if (pushed.some(Boolean)) sendSoon(c);
  if (missed.length > 0) throw guestsMissed(missed);
  return c.json({ ok: true });
});

/** 取消报名, with their friends and the group members they bring; 我不去了 for someone brought. */
memberRoutes.post("/session/events/:id/cancel", async (c) => {
  const { e } = await openEventFor(c, c.req.param("id"));
  const m = c.get("member");
  const { guests, paidBy } = await removeSignup(c.env, e.id, m.id);
  const pushed = await Promise.all([
    ...guests.map((g) => pushBrought(c.env, e, g, m.id, m.id, false)),
    ...(paidBy ? [pushGuestLeft(c.env, e, paidBy, m.id)] : []),
  ]);
  if (pushed.some(Boolean)) sendSoon(c);
  return c.json({ ok: true });
});

/**
 * 选群友: the members they could bring to this event, by name: everyone active but themselves,
 * with why someone can't be picked (on the list already, or brought by someone else).
 */
memberRoutes.get("/session/events/:id/guests", async (c) => {
  const { e } = await openEventFor(c, c.req.param("id"));
  return c.json<GuestChoices>({ members: await guestChoices(c.env, e.id, c.get("member").id) });
});

/** 点赞: who else played and whom they liked; then a tap gives or takes back one. */
memberRoutes.get("/session/events/:id/likes", async (c) => {
  const e = await getEvent(c.env, Number(c.req.param("id")));
  return c.json(await eventLikes(c.env, c.get("member"), e));
});
memberRoutes.post("/session/events/:id/likes", async (c) => {
  const e = await getEvent(c.env, Number(c.req.param("id")));
  const body = await readJson(c.req.raw);
  await setLike(c.env, c.get("member"), e, body.to, body.on === true, body.title);
  return c.json(await eventLikes(c.env, c.get("member"), e));
});

/** 收起: put a 刚打完 event away into 历史活动. */
memberRoutes.post("/session/events/:id/put-away", async (c) => {
  const e = await getEvent(c.env, Number(c.req.param("id")));
  await putAway(c.env, c.get("member"), e);
  return c.json({ ok: true });
});

/** 比分: who can be picked; record a match; confirm or reject one; take back one's own. */
memberRoutes.get("/session/events/:id/scores/people", async (c) => {
  const e = await getEvent(c.env, Number(c.req.param("id")));
  return c.json(await scorePeople(c.env, c.get("member"), e));
});
memberRoutes.post("/session/events/:id/scores", async (c) => {
  const e = await getEvent(c.env, Number(c.req.param("id")));
  const id = await recordMatch(c.env, c.get("member"), e, await readJson(c.req.raw));
  sendSoon(c);
  return c.json({ id });
});
/** AI 记比分: { text } or { image } → what was read, for the person to check; nothing is saved. */
memberRoutes.post("/session/events/:id/scores/read", async (c) => {
  const e = await getEvent(c.env, Number(c.req.param("id")));
  return c.json(await readMyScores(c.env, c.get("member"), e, await readJson(c.req.raw)));
});
memberRoutes.post("/session/events/:id/scores/:match/answer", async (c) => {
  const e = await getEvent(c.env, Number(c.req.param("id")));
  const body = await readJson(c.req.raw);
  await answerMatch(c.env, c.get("member"), e, Number(c.req.param("match")), body.ok === true);
  sendSoon(c);
  return c.json({ ok: true });
});
memberRoutes.post("/session/events/:id/scores/:match/delete", async (c) => {
  const e = await getEvent(c.env, Number(c.req.param("id")));
  await deleteMatch(c.env, c.get("member"), e, Number(c.req.param("match")));
  return c.json({ ok: true });
});

/**
 * 比赛: whoever runs the event, and the Owner and admins on anyone's, draw and settle scores, from the
 * same page the players use.
 */
const runsTournament = async (env: Env, m: MemberRow, e: EventRow) =>
  m.status === "active" && (can(memberRole(env, m), "group") || (await runsEvent(env, m, e)));

const myTournament = async (env: Env, m: MemberRow, e: EventRow, onIt: boolean) => {
  const manages = await runsTournament(env, m, e);
  return tournamentOf(env, e, m.id, onIt || manages, manages);
};

/** The members one could name as a partner. */
memberRoutes.get("/session/events/:id/partners", async (c) => {
  const { e } = await openEventFor(c, c.req.param("id"));
  return c.json<PartnerChoices>({ members: await partnerChoices(c.env, e, c.get("member")) });
});
memberRoutes.post("/session/events/:id/draw", async (c) => {
  await closeExpired(c.env);
  const m = c.get("member");
  const e = await getEvent(c.env, Number(c.req.param("id")));
  if (!(await runsTournament(c.env, m, e))) throw badRequest("只有组织者可以抽签");
  const { format } = await readJson(c.req.raw);
  await draw(c.env, e, format);
  await audit(c.env, e.id, m.id, "draw", e.drawn_at ? "重新抽签" : "随机抽签");
  return c.json({ ok: true });
});
memberRoutes.post("/session/events/:id/list", async (c) => {
  await closeExpired(c.env);
  const m = c.get("member");
  const e = await getEvent(c.env, Number(c.req.param("id")));
  if (!(await runsTournament(c.env, m, e))) throw badRequest("只有组织者可以确认名单");
  const { left, pushed } = await confirmList(c.env, e);
  await audit(c.env, e.id, m.id, "confirm_list", left ? `确认比赛名单，${left} 没有搭档，移出名单` : "确认比赛名单");
  if (pushed) sendSoon(c);
  return c.json({ ok: true });
});
/** 拍计分纸: several matches read at once for whoever runs it; each is then sent as its own score. */
memberRoutes.post("/session/events/:id/matches/read", async (c) => {
  const e = await getEvent(c.env, Number(c.req.param("id")));
  const tn = await myTournament(c.env, c.get("member"), e, false);
  return c.json(await readScoreSheet(c.env, e, tn, await readJson(c.req.raw)));
});
memberRoutes.post("/session/events/:id/matches/:match/score", async (c) => {
  const m = c.get("member");
  if (m.status !== "active") throw badRequest("你的账号已停用");
  const e = await getEvent(c.env, Number(c.req.param("id")));
  const body = await readJson(c.req.raw);
  const manages = await runsTournament(c.env, m, e);
  if (await recordScore(c.env, m, e, Number(c.req.param("match")), body, manages)) sendSoon(c);
  return c.json({ ok: true });
});
memberRoutes.post("/session/events/:id/matches/:match/confirm", async (c) => {
  const m = c.get("member");
  if (m.status !== "active") throw badRequest("你的账号已停用");
  const e = await getEvent(c.env, Number(c.req.param("id")));
  const body = await readJson(c.req.raw);
  await confirmScore(c.env, m, e, Number(c.req.param("match")), body, await runsTournament(c.env, m, e));
  return c.json({ ok: true });
});

/** 球场排队 批量删除 and 清空账号 are for the Owner and admins (群主、管理员). */
const managesQueue = (env: Env, m: MemberRow) => can(memberRole(env, m), "group");

/** 球场排队 changes: players on the event (or whoever runs it), while the feature is on for it. */
async function queueEventFor(c: { env: Env; get: (k: "member") => MemberRow }, id: string) {
  const m = c.get("member");
  if (m.status !== "active") throw badRequest(`你的账号已停用。有疑问请联系 ${await ownerName(c.env.DB)}。`);
  const e = await getEvent(c.env, Number(id));
  if (!queueLive(e)) throw badRequest("这个活动没有开球场排队，或者已经结束了");
  const runs = await runsEvent(c.env, m, e);
  const on = await c.env.DB.prepare("SELECT 1 FROM registrations WHERE event_id = ? AND member_id = ? LIMIT 1")
    .bind(e.id, m.id)
    .first();
  if (!on && !runs) throw badRequest("报名了这个活动才能登记球场");
  return { e, m, runs };
}

memberRoutes.post("/session/events/:id/queue/accounts", async (c) => {
  const { e, m } = await queueEventFor(c, c.req.param("id"));
  await addAccount(c.env, e, m.id, await readJson(c.req.raw));
  return c.json({ ok: true });
});

memberRoutes.post("/session/events/:id/queue/accounts/batch", async (c) => {
  const { e, m } = await queueEventFor(c, c.req.param("id"));
  return c.json<AccountsAdded>(await addAccounts(c.env, e, m.id, await readJson(c.req.raw)));
});

// 清空: the Owner and admins take off every account on the event at once (Ke Li).
memberRoutes.post("/session/events/:id/queue/accounts/clear", async (c) => {
  const { e, m } = await queueEventFor(c, c.req.param("id"));
  if (!managesQueue(c.env, m)) throw badRequest("只有群主和管理员可以清空账号");
  return c.json({ removed: await clearAccounts(c.env, e) });
});

memberRoutes.post("/session/events/:id/queue/accounts/:aid/remove", async (c) => {
  const { e, m, runs } = await queueEventFor(c, c.req.param("id"));
  // Anyone's account: the Owner, admins and whoever runs this event (Ke Li).
  await removeAccount(c.env, e, m.id, runs || managesQueue(c.env, m), Number(c.req.param("aid")));
  return c.json({ ok: true });
});

memberRoutes.post("/session/events/:id/queue/courts", async (c) => {
  const { e, m } = await queueEventFor(c, c.req.param("id"));
  await saveCourt(c.env, e, m.id, await readJson(c.req.raw));
  return c.json({ ok: true });
});

// 拍照登记: read a photo of the hall's screen; the answer fills the form, nothing is saved as a court.
memberRoutes.post("/session/events/:id/queue/photo", async (c) => {
  const { e, m, runs } = await queueEventFor(c, c.req.param("id"));
  if (!runs && memberRole(c.env, m) === "member" && (await queueLocked(c.env, m.id)))
    throw badRequest("来打过一次球之后才能用拍照登记，这次请手动填写");
  return c.json(await readCourtPhoto(c.env, e, m.id, await readJson(c.req.raw)));
});

// 批量删除: the Owner and admins clear several courts at once (Ke Li); others remove them one by one.
memberRoutes.post("/session/events/:id/queue/courts/remove", async (c) => {
  const { e, m } = await queueEventFor(c, c.req.param("id"));
  if (!managesQueue(c.env, m)) throw badRequest("只有群主和管理员可以批量删除");
  return c.json({ removed: await removeCourts(c.env, e, await readJson(c.req.raw)) });
});

memberRoutes.post("/session/events/:id/queue/courts/:cid/remove", async (c) => {
  const { e } = await queueEventFor(c, c.req.param("id"));
  await removeCourt(c.env, e, Number(c.req.param("cid")));
  return c.json({ ok: true });
});

// 卡路里: 读取 hands the Shortcut a one-time code for this event; 个人信息 shows the totals and the
// 卡路里榜 choice.
memberRoutes.post("/session/events/:id/calories", async (c) => {
  const e = await getEvent(c.env, Number(c.req.param("id")));
  return c.json(await startUpload(c.env, c.get("member"), e, linkBase(c.env, c.req.url)));
});

memberRoutes.get("/session/calories", async (c) => c.json(await myCalories(c.env, c.get("member"))));

// Deleting: one event's number ({id}, or {code} from an older page) or all of them ({all: true}).
memberRoutes.post("/session/calories/delete", async (c) => {
  const body = await readJson(c.req.raw);
  if (Number.isSafeInteger(body.id) && (body.id as number) > 0)
    await deleteCalories(c.env, c.get("member"), { id: body.id as number });
  else if (typeof body.code === "string") await deleteCalories(c.env, c.get("member"), { code: body.code });
  else if (body.all === true) await deleteCalories(c.env, c.get("member"));
  else throw badRequest("要删除哪一场？");
  return c.json({ ok: true });
});

// 积分 on 排行榜: the ranking, where the member's own points come from, and the group's rules.
memberRoutes.get("/session/points", async (c) => c.json<PointsPage>(await pointsPage(c.env, c.get("member"))));

// 排行榜参加开关: one switch per board; 能量's is the same as 我的卡路里's 加入能量榜.
memberRoutes.get("/session/boards", async (c) => c.json<MyBoards>(await myBoards(c.env, c.get("member"))));

memberRoutes.post("/session/boards", async (c) => {
  const body = await readJson(c.req.raw);
  if (!["points", ...BOARD_KEYS].includes(body.board as string) || typeof body.on !== "boolean")
    throw badRequest("哪个排行榜？");
  await setMyBoard(c.env, c.get("member"), body.board as BoardKey | "points", body.on);
  return c.json<MyBoards>(await myBoards(c.env, c.get("member")));
});

memberRoutes.post("/session/calories/board", async (c) => {
  const body = await readJson(c.req.raw);
  await setCalorieBoard(c.env, c.get("member"), body.on === true);
  return c.json({ ok: true });
});

// 推送通知: the browser asks for the site's public key, then hands over its subscription.
// (A phone app hands over `{ fcmToken }` instead, where `app` says the site can push to apps.)
memberRoutes.get("/session/push", async (c) =>
  c.json<MemberPush>({
    publicKey: (await pageKeys(c.env)).publicKey,
    app: fcmConfigured(c.env),
    kinds: await pushKinds(c.env, c.get("member")),
  }),
);

// 接收哪些通知: one kind on or off for this member, on every device (pushKinds.ts).
memberRoutes.post("/session/push/kinds", async (c) => {
  const body = await readJson(c.req.raw);
  await setPushKind(c.env, c.get("member"), body.kind, body.on === true);
  return c.json<PushKindsNow>({ kinds: await pushKinds(c.env, c.get("member")) });
});

memberRoutes.post("/session/push/subscribe", async (c) => {
  const body = await readJson(c.req.raw);
  const endpoint = await subscribe(c.env, c.get("member").id, body);
  // Turned on just now (not the page re-syncing): one push so they see it works.
  if (body.welcome === true) {
    await pushWelcome(c.env, c.get("member").id, endpoint, "/me");
    sendSoon(c, endpoint);
  }
  return c.json({ ok: true });
});

// 发送测试通知: to this browser or app only, and the answer says whether the push service took it.
memberRoutes.post("/session/push/test", async (c) => {
  const endpoint = endpointOf(await readJson(c.req.raw));
  return c.json<PushTest>(await pushTest(c.env, c.get("member").id, endpoint, "/me"));
});

memberRoutes.post("/session/push/unsubscribe", async (c) => {
  const removed = await unsubscribe(c.env, c.get("member").id, endpointOf(await readJson(c.req.raw)));
  return c.json<PushRemoved & { ok: true }>({ ok: true, removed });
});

/*
 * 群通知 (notices.ts), for members in good standing alone (Ke Li 2026-12-31): whoever waits to be let
 * in, was 停用 or left is told there is none, as anyone outside the group is by the sign-in above.
 */
const inGoodStanding = (m: MemberRow) => {
  if (m.status !== "active" || m.deleted_at) throw new HttpError(404, "not_found", "这条通知已经不在了");
};
memberRoutes.get("/session/notices", async (c) => {
  const m = c.get("member");
  return c.json<NoticeList>({ notices: m.status === "active" && !m.deleted_at ? await noticesKept(c.env) : [] }, 200, {
    "Cache-Control": "no-store",
  });
});
memberRoutes.get("/session/notices/:id", async (c) => {
  inGoodStanding(c.get("member"));
  return c.json<Notice>(await noticeOf(c.env, c.req.param("id")), 200, { "Cache-Control": "no-store" });
});
memberRoutes.get("/session/notices/:id/pictures/:n", async (c) => {
  inGoodStanding(c.get("member"));
  // How long a browser may keep it is said where every answer's is (index.ts).
  return c.body(await noticePicture(c.env, c.req.param("id"), c.req.param("n")), 200, {
    "Content-Type": "image/jpeg",
  });
});
