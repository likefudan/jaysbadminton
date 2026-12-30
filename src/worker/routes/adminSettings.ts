import { offerTo } from "../ownerChange";
import { Hono } from "hono";
import type { PointsPreview, PointsSettings } from "../../shared/points";
import { BOARD_KEYS, BOARD_NAME, type BoardKey } from "../../shared/types";
import { boardSettings } from "../stats";
import { getSettings, now, setSetting } from "../db";
import { calorieReadDays, readShortcut, shortcutSetting } from "../calories";
import { likeSettings } from "../likes";
import { scoresEnabled } from "../scores";
import { pointsSettings, previewPoints, savePoints } from "../points";
import { venueMapsOn } from "../venueMap";
import { QUEUE_ACCOUNTS_VIEWS, type QueueAccountsView } from "../../shared/courtQueue";
import { syncAllDeadlines } from "../deadlines";
import { friendCap, pastEventDays } from "../events";
import { listReleases } from "../releases";
import { SETTLE_DEADLINE_MAX_HOURS, settleDeadline } from "../settleDeadline";
import { HttpError, badRequest, num, readJson, str } from "../http";
import { ownerConfirms } from "../passwordReset";
import { idleAlertPct, queueAccountsView, queueAlways } from "../courtQueue";
import type { Actor, AdminEnv } from "../access";
import { can, ROLE_TITLE, payeeProfile } from "../organizers";
import { assertAccountFree, outstandingBills, payeeName, readPaymentInput, savePaymentProfile } from "../payees";
import { quietBills } from "../health";
import { siteTitle, SITE_TITLE_MAX, appNameKey, appNames, siteGlass, siteGreeting, siteTheme } from "../site";
import { isGroupTag, tagInTurn } from "../../shared/groupTags";
import { isTheme } from "../../shared/themes";
import { GMAIL_CONFIRM_HOURS } from "../inbound";
import { message, notifySettings } from "../notify";
import { type BotLang, bt } from "../botLang";
import { TABLES, isTable, toCsv } from "../export";
import { currentScript, disableExport, rotateExportKey, sheetsStatus } from "../sheets";
import { type ChatOwner, disconnect, sendToMember, sendToOwner, startBinding, telegramStatus } from "../telegram";
import { groupAudit } from "../audit";
import { aiChoices, aiDaily, aiMenu } from "../ai";
import { readAiPicks } from "../siteSettings";
import { AI_DAILY_CAP_MAX } from "../../shared/ai";
import { autoJoinCap, autoJoinEnabled, inviteDays } from "../joining";
import { isInviteDays } from "../../shared/invite";
import { shareOut } from "../eventShares";
import { leaveDays } from "../leaving";
import { zoneOf } from "../zone";
import {
  APP_NAME_MAX,
  GLASSES,
  GLASS_NAME,
  GREETINGS,
  GREETING_NAME,
  LIKE_HOURS_MAX,
  SITE_LANGS,
  checkAutoJoinCap,
  checkLeaveDays,
  type Glass,
  type Greeting,
} from "../../shared/rules";

/**
 * 设置: the group's settings, 收款账户, Telegram, 版本, export and Google 表格. Mounted under
 * /api/admin/:token like adminEvents.ts.
 */
export const adminSettingsRoutes = new Hono<AdminEnv>();

// 高级设置 › 群积分 (Ke Li 2026-12-30): off until its Owner turns it on, every number theirs to set.
adminSettingsRoutes.get("/settings/points", async (c) => {
  const { on, rules } = await pointsSettings(c.env);
  return c.json<PointsSettings>({ on, rules });
});

adminSettingsRoutes.post("/settings/points/preview", async (c) =>
  c.json<PointsPreview>(await previewPoints(c.env, await readJson(c.req.raw))),
);

adminSettingsRoutes.post("/settings/points", async (c) => {
  const said = await savePoints(c.env, await readJson(c.req.raw));
  if (said.length) await groupAudit(c.env, c.get("actor"), "settings", null, `修改群积分：${said.join("，")}`);
  return c.json({ ok: true });
});

adminSettingsRoutes.get("/settings", async (c) => {
  // The Owner's own payment settings are theirs (owner): left out for an admin, not shown as empty.
  const s = await getSettings(c.env.DB, ["venmo_username", "venmo_email", "zelle_account", "group_tag"]);
  const tagNow = s.group_tag;
  const payment = can(c.get("actor").role, "owner")
    ? { venmoUsername: s.venmo_username ?? "", venmoEmail: s.venmo_email ?? "", zelleAccount: s.zelle_account ?? "" }
    : {};
  const site = await appNames(c.env);
  return c.json({
    friendCap: await friendCap(c.env),
    pastEventDays: await pastEventDays(c.env),
    calorieReadDays: await calorieReadDays(c.env),
    likes: await likeSettings(c.env),
    idleAlertPct: await idleAlertPct(c.env),
    queueAccountsView: await queueAccountsView(c.env),
    queueAlways: await queueAlways(c.env),
    scoresOn: await scoresEnabled(c.env),
    pointsOn: (await pointsSettings(c.env)).on,
    // Only where the website can draw them.
    ...(c.env.VENUE_MAP && { venueMaps: await venueMapsOn(c.env) }),
    calorieShortcut: await shortcutSetting(c.env),
    ...payment,
    siteTitle: site.title,
    // The zone its dates and clock times are in; its Owner can give it another on the website of all groups.
    timeZone: zoneOf(c.env),
    timeZoneChanges: !!c.env.ZONE,
    timeZoneMine: can(c.get("actor").role, "owner"),
    // The Owner has asked this admin to take the group over (ownerChange.ts).
    ownerOffer: await offerTo(c.env, c.get("actor").memberId),
    // The new name that waits for review, in a group on the website of all groups.
    titleReviewed: !!c.env.RENAMES,
    // What never changes about it there: its 群号 and its number.
    group: c.env.GROUP ? { slug: c.env.GROUP.slug, number: c.env.GROUP.number ?? null } : null,
    titleWaiting: (await c.env.RENAMES?.waiting()) ?? null,
    // Empty until set: the icon then carries Simplified's name, or the site title.
    appNames: site.names,
    theme: await siteTheme(c.env),
    // The colour of the group's mark on event cards: the Owner's pick, and the one its number gives it.
    ...(c.env.GROUP && {
      tag: isGroupTag(tagNow) ? tagNow : null,
      tagInTurn: tagInTurn(c.env.GROUP.number ?? 0),
    }),
    glass: await siteGlass(c.env),
    greeting: await siteGreeting(c.env),
    publicBoards: (await boardSettings(c.env)).public.length,
    autoJoin: await autoJoinEnabled(c.env),
    autoJoinCap: await autoJoinCap(c.env),
    inviteDays: await inviteDays(c.env),
    shareOut: await shareOut(c.env),
    leaveDays: await leaveDays(c.env),
    ...(await notifySettings(c.env)),
    settleDeadlineHours: (await settleDeadline(c.env)).hours,
    ai: await aiChoices(c.env),
    aiDaily: await aiDaily(c.env),
    // The AI and the Shortcut are set for every group at once, in 管理: not changed here.
    aiCentral: !!c.env.SITE_SETTINGS,
  });
});

/**
 * AI 模型's menu: what is deployed on Azure and what Claude Platform offers right now (asked each
 * time the card opens). `ready` says the provider's key is set; a provider that doesn't answer is
 * named in `failed` and the other still shows.
 */
adminSettingsRoutes.get("/settings/ai-models", async (c) => c.json(await aiMenu(c.env)));

/** 补建 and 读取卡路里 in days: up to ten years, so a stray extra digit is still caught. */
const DAYS_SETTING_MAX = 3650;

adminSettingsRoutes.post("/settings", async (c) => {
  const b = await readJson(c.req.raw);
  const writes = [];
  // 群操作记录: what was set, in words.
  const said: string[] = [];
  // Set where the group's new name went to review instead of being saved.
  let titleWaiting: string | undefined;
  const onOff = (v: unknown) => (v === false ? "关" : "开");
  if (b.friendCap !== undefined) {
    const cap = num(b.friendCap);
    if (!Number.isInteger(cap) || cap < 0 || cap > 10) throw badRequest("带朋友上限请填 0–10");
    writes.push(setSetting(c.env.DB, "friend_cap", String(cap)));
    said.push(`带朋友上限 ${cap}`);
  }
  if (b.pastEventDays !== undefined) {
    const n = num(b.pastEventDays);
    if (!Number.isInteger(n) || n < 1 || n > DAYS_SETTING_MAX) throw badRequest(`补建天数请填 1–${DAYS_SETTING_MAX}`);
    writes.push(setSetting(c.env.DB, "past_event_days", String(n)));
    said.push(`补建已开始的活动 ${n} 天内`);
  }
  if (b.calorieReadDays !== undefined) {
    const n = num(b.calorieReadDays);
    if (!Number.isInteger(n) || n < 1 || n > DAYS_SETTING_MAX)
      throw badRequest(`读取卡路里天数请填 1–${DAYS_SETTING_MAX}`);
    writes.push(setSetting(c.env.DB, "calorie_read_days", String(n)));
    said.push(`活动开始后 ${n} 天内可以读取卡路里`);
  }
  if (b.likeHours !== undefined) {
    const n = num(b.likeHours);
    if (!Number.isInteger(n) || n < 1 || n > LIKE_HOURS_MAX) throw badRequest(`点赞时间请填 1–${LIKE_HOURS_MAX} 小时`);
    writes.push(setSetting(c.env.DB, "like_hours", String(n)));
    said.push(`活动结束后 ${n} 小时内可以点赞`);
  }
  if (b.likePct !== undefined) {
    const n = num(b.likePct);
    if (!Number.isInteger(n) || n < 1 || n > 100) throw badRequest("点赞比例请填 1–100");
    writes.push(setSetting(c.env.DB, "like_pct", String(n)));
    said.push(`每人最多给 ${n}% 的人点赞`);
  }
  if (b.idleAlertPct !== undefined) {
    const n = num(b.idleAlertPct);
    if (!Number.isInteger(n) || n < 0 || n > 100) throw badRequest("空闲账号比例请填 0–100（0 是关闭）");
    writes.push(setSetting(c.env.DB, "idle_alert_pct", String(n)));
    said.push(n ? `空闲账号提醒 ${n}%` : "空闲账号提醒 关");
  }
  if (b.queueAccountsView !== undefined) {
    const v = str(b.queueAccountsView);
    if (!QUEUE_ACCOUNTS_VIEWS.includes(v as QueueAccountsView)) throw badRequest("球馆账号显示方式不对");
    writes.push(setSetting(c.env.DB, "queue_accounts_view", v));
    said.push(v === "tabs" ? "球馆账号 分成两个标签" : "球馆账号 列在登记球场里");
  }
  if (b.scoresOn !== undefined) {
    const on = b.scoresOn === true;
    writes.push(setSetting(c.env.DB, "scores_on", on ? "1" : "0"));
    said.push(on ? "比分记录 开" : "比分记录 关");
  }
  if (b.venueMaps !== undefined) {
    const on = b.venueMaps === true;
    writes.push(setSetting(c.env.DB, "venue_maps_on", on ? "1" : "0"));
    said.push(on ? "活动地图 开" : "活动地图 关");
  }
  if (b.queueAlways !== undefined) {
    const on = b.queueAlways === true;
    writes.push(setSetting(c.env.DB, "queue_always", on ? "1" : "0"));
    said.push(on ? "球场按钮 一直显示" : "球场按钮 只在活动当天显示");
  }
  // 卡路里快捷指令: a new version is a new iCloud link, so both come together (Ke Li: no deploy for it).
  if (b.calorieShortcut !== undefined) {
    if (c.env.SITE_SETTINGS) throw badRequest("卡路里快捷指令由网站统一设置");
    const { url, version: v } = readShortcut(b.calorieShortcut);
    writes.push(setSetting(c.env.DB, "calorie_shortcut_url", url));
    writes.push(setSetting(c.env.DB, "calorie_shortcut_version", String(v)));
    said.push(`卡路里快捷指令 v${v}`);
  }
  // AI 模型: 首选 and 备选 per use, each any name Azure could have deployed or a Claude model on
  // Claude Platform; the menu only offers what is there.
  // On the website of all groups both are the 超级管理员's, in 管理 › 全站设置 (siteSettings.ts).
  if (c.env.SITE_SETTINGS && (b.ai !== undefined || b.aiDailyCap !== undefined))
    throw badRequest("AI 模型和上限由网站统一设置");
  const picked = readAiPicks(b.ai);
  for (const [k, v] of Object.entries(picked.values)) writes.push(setSetting(c.env.DB, k, v));
  said.push(...picked.said);
  // AI 每天上限: photos the whole site may send to a model in a day.
  if (b.aiDailyCap !== undefined) {
    const n = num(b.aiDailyCap);
    if (!Number.isInteger(n) || n < 1 || n > AI_DAILY_CAP_MAX)
      throw badRequest(`AI 每天上限请填 1–${AI_DAILY_CAP_MAX}`);
    writes.push(setSetting(c.env.DB, "ai_daily_cap", String(n)));
    said.push(`AI 识别每天最多 ${n} 次`);
  }
  if (b.siteTitle !== undefined) {
    const t = str(b.siteTitle).trim();
    if (!t) throw badRequest("请填写网站标题");
    if ([...t].length > SITE_TITLE_MAX) throw badRequest(`网站标题最多 ${SITE_TITLE_MAX} 个字`);
    if (c.env.RENAMES) {
      // On the website of all groups a new name is reviewed first (Ke Li 2026-12-24, renames.ts).
      const has = await siteTitle(c.env);
      const me = c.get("actor").memberId;
      const by = me
        ? await c.env.DB.prepare("SELECT username AS name, google_email AS email FROM members WHERE id = ?")
            .bind(me)
            .first<{ name: string; email: string | null }>()
        : null;
      const tell = await c.env.RENAMES.ask(has, t, by ?? { name: "群主", email: null });
      if (tell) {
        titleWaiting = t;
        c.executionCtx.waitUntil(tell().catch((e) => console.error(e)));
        await groupAudit(c.env, c.get("actor"), "settings", null, `申请把群名改成「${t}」，等审核`);
      }
    } else {
      writes.push(setSetting(c.env.DB, "site_title", t));
      said.push(`网站标题「${t}」`);
    }
  }
  if (b.greeting !== undefined) {
    const v = str(b.greeting) as Greeting;
    if (!GREETINGS.includes(v)) throw badRequest("问候语的显示方式不对");
    writes.push(setSetting(c.env.DB, "greeting", v));
    said.push(`我的活动页问候语 ${GREETING_NAME[v]}`);
  }
  if (b.appNames !== undefined) {
    if (typeof b.appNames !== "object" || b.appNames === null) throw badRequest("桌面图标名称格式不对");
    const o = b.appNames as Record<string, unknown>;
    // Only the languages sent: the others keep their names.
    const names = SITE_LANGS.filter((l) => l in o).map((l) => [l, str(o[l]).trim()] as const);
    if (names.some(([, t]) => [...t].length > APP_NAME_MAX)) throw badRequest(`桌面图标名称最多 ${APP_NAME_MAX} 个字`);
    for (const [l, t] of names) writes.push(setSetting(c.env.DB, appNameKey(l), t));
    if (names.length) said.push(`桌面图标名称 ${names.map(([l, t]) => `${l}「${t}」`).join(" ")}`);
  }
  if (b.leaderboardOrder !== undefined) {
    const order = b.leaderboardOrder;
    if (
      !Array.isArray(order) ||
      order.length !== BOARD_KEYS.length ||
      new Set(order).size !== BOARD_KEYS.length ||
      order.some((k) => !BOARD_KEYS.includes(k as BoardKey))
    )
      throw badRequest("排行榜顺序格式不对");
    writes.push(setSetting(c.env.DB, "leaderboard_order", order.join(",")));
    said.push(`排行榜顺序 ${(order as BoardKey[]).map((k) => BOARD_NAME[k]).join("、")}`);
  }
  if (b.leaderboardBoards !== undefined) {
    if (!Array.isArray(b.leaderboardBoards)) throw badRequest("排行榜格式不对");
    const keys = BOARD_KEYS.filter((k) => (b.leaderboardBoards as unknown[]).includes(k));
    writes.push(setSetting(c.env.DB, "leaderboard_boards", keys.join(",")));
    said.push(`首页排行榜 ${keys.length ? keys.map((k) => BOARD_NAME[k]).join("、") : "全关"}`);
  }
  if (b.leaderboardAnon !== undefined) {
    writes.push(setSetting(c.env.DB, "leaderboard_anon", b.leaderboardAnon === true ? "1" : "0"));
    said.push(`排行榜没登录也能看 ${b.leaderboardAnon === true ? "开" : "关"}`);
  }
  if (b.autoJoin !== undefined) {
    writes.push(setSetting(c.env.DB, "auto_join", b.autoJoin === true ? "1" : "0"));
    said.push(`入群不需要审核 ${b.autoJoin === true ? "开" : "关"}`);
  }
  if (b.autoJoinCap !== undefined) {
    const n = num(b.autoJoinCap);
    const err = checkAutoJoinCap(n);
    if (err) throw badRequest(err);
    writes.push(setSetting(c.env.DB, "auto_join_cap", String(n)));
    said.push(`每天最多自动通过 ${n} 人`);
  }
  if (b.inviteDays !== undefined) {
    if (!isInviteDays(b.inviteDays)) throw badRequest("邀请码有效期请选 1、3 或 7 天");
    writes.push(setSetting(c.env.DB, "invite_days", String(b.inviteDays)));
    said.push(`邀请码有效期 ${b.inviteDays} 天`);
  }
  if (typeof b.shareOut === "boolean") {
    writes.push(setSetting(c.env.DB, "share_out", b.shareOut ? "1" : "0"));
    said.push(b.shareOut ? "允许成员把活动分享到群外" : "不允许成员把活动分享到群外");
  }
  if (b.leaveDays !== undefined) {
    const n = num(b.leaveDays);
    const err = checkLeaveDays(n);
    if (err) throw badRequest(err);
    writes.push(setSetting(c.env.DB, "leave_days", String(n)));
    said.push(`退群后 ${n} 天自动归档`);
  }
  if (b.theme !== undefined) {
    if (!isTheme(b.theme)) throw badRequest("没有这个配色");
    writes.push(setSetting(c.env.DB, "theme", b.theme));
    said.push(`默认外观 ${b.theme}`);
  }
  if (b.tag !== undefined) {
    if (b.tag !== null && !isGroupTag(b.tag)) throw badRequest("没有这个颜色");
    writes.push(setSetting(c.env.DB, "group_tag", b.tag ?? ""));
    said.push(`群的标签颜色 ${b.tag ?? "按编号"}`);
  }
  if (b.glass !== undefined) {
    if (!GLASSES.includes(b.glass as Glass)) throw badRequest("没有这个透明度");
    writes.push(setSetting(c.env.DB, "tab_glass", String(b.glass)));
    said.push(`导航栏透明度 ${GLASS_NAME[b.glass as Glass]}`);
  }
  if (b.reminderEnabled !== undefined) {
    writes.push(setSetting(c.env.DB, "reminder_enabled", b.reminderEnabled === false ? "0" : "1"));
    said.push(`截止前提醒 ${onOff(b.reminderEnabled)}`);
  }
  if (b.reminderHours !== undefined) {
    const h = num(b.reminderHours);
    if (!Number.isInteger(h) || h < 1 || h > 72) throw badRequest("截止前提醒请填 1–72 小时");
    writes.push(setSetting(c.env.DB, "reminder_hours", String(h)));
    said.push(`截止前 ${h} 小时提醒`);
  }
  if (b.dunningHour !== undefined) {
    const h = num(b.dunningHour);
    if (!Number.isInteger(h) || h < 0 || h > 23) throw badRequest("账单提醒时间请选 0–23 点");
    writes.push(setSetting(c.env.DB, "dunning_hour", String(h)));
    said.push(`账单提醒 ${h} 点`);
  }
  if (b.settleDeadlineHours !== undefined) {
    const h = num(b.settleDeadlineHours);
    if (!Number.isInteger(h) || h < 0 || h > SETTLE_DEADLINE_MAX_HOURS)
      throw badRequest(`结算期限请填 1–${SETTLE_DEADLINE_MAX_HOURS} 小时`);
    writes.push(setSetting(c.env.DB, "settle_deadline_hours", String(h)));
    // Turned back on: events that ended while it was off get their hours from now, not at once.
    if (h > 0 && (await settleDeadline(c.env)).hours === 0)
      writes.push(setSetting(c.env.DB, "settle_deadline_since", now()));
    said.push(h ? `结算期限 ${h} 小时` : "结算期限 关（不自动归档）");
  }
  if (b.weeklyDigest !== undefined) {
    writes.push(setSetting(c.env.DB, "weekly_digest", b.weeklyDigest === false ? "0" : "1"));
    said.push(`每周简报 ${onOff(b.weeklyDigest)}`);
  }
  if (writes.length) {
    await c.env.DB.batch(writes);
    await groupAudit(c.env, c.get("actor"), "settings", null, `修改设置：${said.join("，")}`);
  }
  if (b.reminderEnabled !== undefined || b.reminderHours !== undefined) await syncAllDeadlines(c.env);
  return c.json({ ok: true, titleWaiting });
});

/** 收款设置已修改's lines: 「Venmo 通知邮箱：old → new」, in the chat's language. */
const changeLines = (l: BotLang, changes: string[][]) =>
  changes
    .map(([k, a, z]) => `${bt(l, k!)}：${a || bt(l, "（空）")} → ${z || bt(l, "（空）")}`)
    .map((line) => (l === "en" ? line.replace("：", ": ") : line))
    .join("\n");

/**
 * 收款设置: where members' money goes. Changed rarely, so it needs the admin password, and every
 * change is reported to the Owner's Telegram in case it was not them.
 */
adminSettingsRoutes.post("/settings/payment", async (c) => {
  const b = await readJson(c.req.raw);
  await ownerConfirms(c.env, str(b.password));
  const { venmo, mail, zelle } = readPaymentInput(b);
  // Never an organizer's account, current or recent: payments into it would be taken as the Owner's.
  // The Owner's own change takes effect at once, as before (no 60-day alias).
  await assertAccountFree(c.env.DB, null, { venmo, mail, zelle });

  const before = await getSettings(c.env.DB, ["venmo_username", "venmo_email", "zelle_account"]);
  await c.env.DB.batch([
    setSetting(c.env.DB, "venmo_username", venmo),
    setSetting(c.env.DB, "venmo_email", mail),
    setSetting(c.env.DB, "zelle_account", zelle),
  ]);
  const changes = [
    ["Venmo", before.venmo_username ? `@${before.venmo_username}` : "", venmo ? `@${venmo}` : ""],
    ["Venmo 通知邮箱", before.venmo_email ?? "", mail],
    ["Zelle", before.zelle_account ?? "", zelle],
  ].filter(([, a, z]) => a !== z);
  if (changes.length) {
    await sendToOwner(c.env, (l) =>
      message(
        l,
        bt(l, "🔐 收款设置已修改\n{lines}\n\n如果不是你本人操作，请立刻修改群主密码。", {
          lines: changeLines(l, changes),
        }),
      ),
    );
    await groupAudit(
      c.env,
      c.get("actor"),
      "settings",
      null,
      `修改群主的收款设置：${changes.map(([k]) => k).join("、")}`,
    );
  }
  return c.json({ ok: true });
});

/**
 * 我的收款设置 (`self`): where the money of the events someone runs goes. The Owner's stay in
 * settings, behind the password (/settings/payment above); this is an organizer's own.
 */
adminSettingsRoutes.get("/payment-profile", async (c) => {
  const actor = c.get("actor");
  const me = actor.memberId;
  if (actor.role === "owner") {
    const p = await payeeProfile(c.env.DB, me);
    return c.json({
      venmoUsername: p?.venmoUsername ?? "",
      venmoEmail: p?.venmoEmail ?? "",
      zelleAccount: p?.zelleAccount ?? "",
      outstandingBills: me ? await outstandingBills(c.env.DB, me) : 0,
      lastVenmoEmailAt: null,
      quietBills: 0,
      gmailConfirm: null,
      gmailConfirmAt: null,
    });
  }
  // The saved row as is (payeeProfile drops one with only an email, which still counts as taken).
  const p = await c.env.DB.prepare(
    `SELECT venmo_username, venmo_email, zelle_account, email_last_at,
       CASE WHEN gmail_confirm_at > ?2 THEN gmail_confirm END AS gmail_confirm,
       CASE WHEN gmail_confirm_at > ?2 THEN gmail_confirm_at END AS gmail_confirm_at
     FROM payment_profiles WHERE member_id = ?1`,
  )
    .bind(me, new Date(Date.now() - GMAIL_CONFIRM_HOURS * 3600_000).toISOString())
    .first<Record<string, string | null>>();
  return c.json({
    venmoUsername: p?.venmo_username ?? "",
    venmoEmail: p?.venmo_email ?? "",
    zelleAccount: p?.zelle_account ?? "",
    // Changing the Venmo account now keeps the old one recognized for a while (the page warns).
    outstandingBills: me ? await outstandingBills(c.env.DB, me) : 0,
    // Their own forwarding: 转发已生效 once a Venmo email for their account arrived, and Gmail's
    // confirmation code for 24 hours (design §6.3).
    lastVenmoEmailAt: p?.email_last_at ?? null,
    quietBills: me && p?.venmo_username ? await quietBills(c.env, me, p.email_last_at ?? null) : 0,
    gmailConfirm: p?.gmail_confirm ?? null,
    gmailConfirmAt: p?.gmail_confirm_at ?? null,
  });
});

adminSettingsRoutes.post("/payment-profile", async (c) => {
  const actor = c.get("actor");
  if (actor.role === "owner" || !actor.memberId)
    throw badRequest("群主的收款设置请在「设置 › 收款设置」里修改（需要群主密码）");
  const { changes } = await savePaymentProfile(c.env, actor.memberId, readPaymentInput(await readJson(c.req.raw)));
  if (changes.length) {
    // The Owner hears of it, as of their own, and so does the organizer or admin, in case it wasn't them.
    const name = await payeeName(c.env.DB, actor.memberId);
    await sendToOwner(c.env, (l) =>
      message(
        l,
        bt(l, "🔐 {title} {name} 的收款设置已修改\n{lines}", {
          title: bt(l, ROLE_TITLE[actor.role]),
          name,
          lines: changeLines(l, changes),
        }),
      ),
    );
    await sendToMember(c.env, actor.memberId, (l) =>
      message(
        l,
        bt(l, "🔐 你的收款设置已修改\n{lines}\n\n如果不是你本人操作，请马上告诉群主。", {
          lines: changeLines(l, changes),
        }),
      ),
    );
  }
  return c.json({ ok: true });
});

// ---- Telegram: each person's own chat (the Owner's in settings, an organizer's in telegram_bindings) ----

/** Whose chat the caller manages: null for the Owner. */
function chatOwner(actor: Actor): ChatOwner {
  if (actor.role === "owner") return null;
  if (!actor.memberId) throw new HttpError(403, "forbidden", "没有权限做这个操作");
  return actor.memberId;
}

/** 设置 → 版本和更新记录: this site's version and releases, for everyone in the 管理页. */
adminSettingsRoutes.get("/releases", async (c) => c.json(await listReleases(c.env)));

adminSettingsRoutes.get("/telegram", async (c) => c.json(await telegramStatus(c.env, chatOwner(c.get("actor")))));

/** Returns the t.me link that binds the caller's chat; tapping Start there completes it. */
adminSettingsRoutes.post("/telegram/connect", async (c) =>
  c.json({ link: await startBinding(c.env, chatOwner(c.get("actor"))) }),
);

adminSettingsRoutes.post("/telegram/test", async (c) => {
  const who = chatOwner(c.get("actor"));
  const text = (l: BotLang) => message(l, bt(l, "🏸 测试消息：通知工作正常。"), "这一段是可以复制到微信的文字。");
  const ok = who === null ? await sendToOwner(c.env, text) : await sendToMember(c.env, who, text);
  if (!ok) throw badRequest("发送失败：请先连接 Telegram，或检查机器人是否被停用");
  return c.json({ ok: true });
});

adminSettingsRoutes.post("/telegram/disconnect", async (c) => {
  await disconnect(c.env, chatOwner(c.get("actor")));
  return c.json({ ok: true });
});

// ---- Export ----

adminSettingsRoutes.get("/export/:file", async (c) => {
  const m = /^([a-z]+)\.csv$/.exec(c.req.param("file"));
  if (!m || !isTable(m[1]!)) throw badRequest("没有这个表");
  // From a stopped group only its Owner takes the data along.
  if (c.env.GROUP?.suspended && !can(c.get("actor").role, "owner"))
    throw new HttpError(403, "group_stopped", "这个群已经停用，有问题请联系网站维护者");
  const t = await TABLES[m[1]!].build(c.env);
  const name = `${t.title}-${new Date().toISOString().slice(0, 10)}.csv`;
  const csv = toCsv(t);
  await groupAudit(c.env, c.get("actor"), "export", null, `导出「${t.title}」`);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${m[1]}.csv"; filename*=UTF-8''${encodeURIComponent(name)}`,
    },
  });
});

/** Only the Owner gets the script: it carries the export key, which reads out the whole group. */
adminSettingsRoutes.get("/sheets", async (c) =>
  c.json({
    ...(await sheetsStatus(c.env)),
    ...(can(c.get("actor").role, "owner")
      ? await currentScript(c.env)
      : { script: null, keyLost: (await currentScript(c.env)).keyLost }),
  }),
);

/** 开启同步 / 重新生成密钥: either way a fresh key, so a leaked script stops working. */
adminSettingsRoutes.post("/sheets/enable", async (c) => {
  const script = await rotateExportKey(c.env);
  await groupAudit(c.env, c.get("actor"), "settings", null, "开启 Google 表格同步（生成新的同步密钥）");
  return c.json({ script });
});

adminSettingsRoutes.post("/sheets/disable", async (c) => {
  await disableExport(c.env);
  await groupAudit(c.env, c.get("actor"), "settings", null, "关闭 Google 表格同步");
  return c.json({ ok: true });
});
