import type { CourtMapHistory, RehearsalAnnounced } from "../../shared/types";
import type { CourtMapListing, LotteryHistory } from "../../shared/types";
import { aiEnabled } from "../ai";
import {
  courtMapHistory,
  courtMapPastVenues,
  courtMapVenues,
  dropCourtMapRead,
  sendCourtMapPhoto,
  removeCourtMap,
  saveCourtMap,
  venueOf,
} from "../courtMap";
import { Hono } from "hono";
import {
  adminLottery,
  cancelLottery,
  excludeLottery,
  createLottery,
  editLottery,
  hideLottery,
  lockLottery,
  announceRehearsal,
  lotteryHistory,
  rehearseLottery,
} from "../lottery";
import { num, readJson } from "../http";
import type { AdminEnv } from "../access";
import { can } from "../organizers";
import { sendSoon } from "../push";
import { groupAudit } from "../audit";
import type { AdminNotices, NoticeSent } from "../../shared/types";
import { deleteNotice, noticePicturesOn, noticesKept, sendNotice } from "../notices";
import { zoneNow } from "../zone";

/** 设置 › 小工具: 球场图 and 抽奖. Mounted under /api/admin/:token like adminEvents.ts. */
export const adminToolRoutes = new Hono<AdminEnv>();

// 设置 → 球场图 (Ke Li 2026-11-15: 在设置里管理): each venue's one plan, read from a photo, put right
// by hand, replaced or removed; what was replaced is kept 30 days. Event cards only show it.
adminToolRoutes.get("/court-maps", async (c) => {
  const venues = await courtMapVenues(c.env);
  return c.json<CourtMapListing>({
    venues,
    // 添加球馆 offers the venues of earlier events that are not on the list.
    past: await courtMapPastVenues(c.env, venues),
    // 拍照 is for the Owner and admins; organizers draw and change plans by hand.
    photo: aiEnabled(c.env) && can(c.get("actor").role, "group"),
  });
});

// The photo is read in the background; GET /court-maps says what came of it.
adminToolRoutes.post("/court-maps/photo", async (c) => {
  await sendCourtMapPhoto(c.env, c.get("actor"), await readJson(c.req.raw));
  return c.json({ ok: true });
});

adminToolRoutes.post("/court-maps/photo/drop", async (c) => {
  await dropCourtMapRead(c.env, venueOf(await readJson(c.req.raw)));
  return c.json({ ok: true });
});

adminToolRoutes.post("/court-maps/save", async (c) => {
  const b = await readJson(c.req.raw);
  const venue = venueOf(b);
  // The Owner's member id is always there once the site is set up; the plan only records it.
  await saveCourtMap(c.env, venue, c.get("actor").memberId ?? "", b);
  await groupAudit(c.env, c.get("actor"), "settings", null, `保存「${venue.location}」的球场图`);
  return c.json({ ok: true });
});

adminToolRoutes.post("/court-maps/remove", async (c) => {
  const venue = venueOf(await readJson(c.req.raw));
  await removeCourtMap(c.env, venue);
  await groupAudit(c.env, c.get("actor"), "settings", null, `删除「${venue.location}」的球场图`);
  return c.json({ ok: true });
});

// 设置 → 抽奖 (Ke Li 2026-11-16): the Owner and admins set one up, 预演 it and publish it; it draws itself.
adminToolRoutes.get("/lottery", async (c) =>
  c.json(await adminLottery(c.env, Number(c.req.query("size") ?? 100), can(c.get("actor").role, "owner"))),
);

adminToolRoutes.get("/lottery/history", async (c) => c.json<LotteryHistory>({ history: await lotteryHistory(c.env) }));

adminToolRoutes.post("/lottery", async (c) => {
  const l = await createLottery(c.env, c.get("actor"), await readJson(c.req.raw));
  await groupAudit(c.env, c.get("actor"), "settings", null, `公布抽奖「${l.title}」（前 ${l.pool_size} 名）`);
  sendSoon(c);
  return c.json({ ok: true });
});

adminToolRoutes.post("/lottery/rehearse", async (c) => {
  const r = await rehearseLottery(c.env, c.get("actor"), await readJson(c.req.raw));
  await groupAudit(c.env, c.get("actor"), "settings", null, `预演抽奖「${r.view.title}」`);
  return c.json(r);
});

// The 预演's own push and Telegram message, asked for by the page once its last draw has landed.
adminToolRoutes.post("/lottery/rehearse/announce", async (c) => {
  const r = await announceRehearsal(c.env, c.get("actor"), await readJson(c.req.raw));
  sendSoon(c);
  return c.json<RehearsalAnnounced>(r);
});

adminToolRoutes.post("/lottery/:id/edit", async (c) => {
  await editLottery(c.env, num(c.req.param("id")), await readJson(c.req.raw));
  await groupAudit(c.env, c.get("actor"), "settings", null, "修改抽奖");
  return c.json({ ok: true });
});

adminToolRoutes.post("/lottery/:id/exclude", async (c) => {
  const l = await excludeLottery(c.env, num(c.req.param("id")), await readJson(c.req.raw));
  await groupAudit(c.env, c.get("actor"), "settings", null, `修改抽奖「${l.title}」不参加的人`);
  return c.json({ ok: true });
});

adminToolRoutes.post("/lottery/:id/cancel", async (c) => {
  const l = await cancelLottery(c.env, num(c.req.param("id")));
  await groupAudit(c.env, c.get("actor"), "settings", null, `取消抽奖「${l.title}」`);
  return c.json({ ok: true });
});

for (const locked of [true, false])
  adminToolRoutes.post(`/lottery/:id/${locked ? "lock" : "unlock"}`, async (c) => {
    const l = await lockLottery(c.env, num(c.req.param("id")), locked);
    await groupAudit(c.env, c.get("actor"), "settings", null, `${locked ? "锁定" : "解锁"}抽奖「${l.title}」`);
    return c.json({ ok: true });
  });

adminToolRoutes.post("/lottery/:id/hide", async (c) => {
  const l = await hideLottery(c.env, num(c.req.param("id")));
  await groupAudit(c.env, c.get("actor"), "settings", null, `从我的活动收起抽奖「${l.title}」`);
  return c.json({ ok: true });
});

adminToolRoutes.post("/court-maps/history", async (c) =>
  c.json<CourtMapHistory>({ history: await courtMapHistory(c.env, venueOf(await readJson(c.req.raw))) }),
);

/** 群通知 (notices.ts): what was sent and is still kept, and what the form needs. */
adminToolRoutes.get("/notices", async (c) => {
  const members = await c.env.DB.prepare(
    "SELECT COUNT(*) AS n FROM members WHERE status = 'active' AND deleted_at IS NULL",
  ).first<number>("n");
  return c.json<AdminNotices>({
    notices: await noticesKept(c.env),
    pictures: noticePicturesOn(c.env),
    members: members ?? 0,
    timeZone: await zoneNow(c.env),
  });
});

adminToolRoutes.post("/notices", async (c) => {
  const { notice, pushed } = await sendNotice(c.env, c.get("actor"), await readJson(c.req.raw));
  await groupAudit(c.env, c.get("actor"), "notice", null, `发了群通知「${notice.title}」`);
  if (pushed) sendSoon(c);
  return c.json<NoticeSent>({ notice });
});

adminToolRoutes.post("/notices/:id/delete", async (c) => {
  const title = await deleteNotice(c.env, c.req.param("id"));
  await groupAudit(c.env, c.get("actor"), "notice", null, `删除了群通知「${title}」`);
  return c.json({ ok: true });
});
