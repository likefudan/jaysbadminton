import type { SettingsSaved, SheetsScript, TelegramLink } from "../../shared/types";
import type { PaymentProfile, SheetsState, TelegramStatus } from "../../shared/types";
import type { AiMenu } from "../../shared/ai";
import type { GroupSettings, TitlesPlan } from "../../shared/types";
import { readSettings, settingsNow } from "../groupSettings";
import { offerTo } from "../ownerChange";
import { Hono } from "hono";
import type { PointsPreview, PointsSettings } from "../../shared/points";
import { boardSettings } from "../stats";
import { getSettings, now, setSetting } from "../db";
import { readShortcut, shortcutSetting } from "../calories";
import { changeTitles, likeSettings } from "../likes";
import { pointsSettings, previewPoints, savePoints } from "../points";
import { venueMapsOn } from "../venueMap";
import { syncAllDeadlines } from "../deadlines";
import { listReleases } from "../releases";
import { settleDeadline } from "../settleDeadline";
import { HttpError, badRequest, num, readJson, str } from "../http";
import { ownerConfirms } from "../passwordReset";
import type { Actor, AdminEnv } from "../access";
import { can, ROLE_TITLE, payeeProfile } from "../organizers";
import { assertAccountFree, outstandingBills, payeeName, readPaymentInput, savePaymentProfile } from "../payees";
import { quietBills } from "../health";
import { siteTitle, SITE_TITLE_MAX, appNameKey, appNames } from "../site";
import { isGroupTag, tagInTurn } from "../../shared/groupTags";
import { GMAIL_CONFIRM_HOURS } from "../inbound";
import { message, notifySettings } from "../notify";
import { type BotLang, bt } from "../botLang";
import { TABLES, isTable, toCsv } from "../export";
import { currentScript, disableExport, rotateExportKey, sheetsStatus } from "../sheets";
import { type ChatOwner, disconnect, sendToMember, sendToOwner, startBinding, telegramStatus } from "../telegram";
import { groupAudit } from "../audit";
import { aiChoices, aiDaily, aiEnabled, aiMenu } from "../ai";
import { askTitles } from "../askTitles";
import { readAiPicks } from "../siteSettings";
import { zoneOf } from "../zone";
import { APP_NAME_MAX, SITE_LANGS } from "../../shared/rules";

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
  const answer: GroupSettings = {
    ...(await settingsNow(c.env)),
    likes: { ...(await likeSettings(c.env)), ask: aiEnabled(c.env) },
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
    // The colour of the group's mark on event cards: the Owner's pick, and the one its number gives it.
    ...(c.env.GROUP && {
      tag: isGroupTag(tagNow) ? tagNow : null,
      tagInTurn: tagInTurn(c.env.GROUP.number ?? 0),
    }),
    publicBoards: (await boardSettings(c.env)).public.length,
    ...(await notifySettings(c.env)),
    settleDeadlineHours: (await settleDeadline(c.env)).hours,
    ai: await aiChoices(c.env),
    aiDaily: await aiDaily(c.env),
    // The AI and the Shortcut are set for every group at once, in 管理: not changed here.
    aiCentral: !!c.env.SITE_SETTINGS,
  };
  return c.json(answer);
});

/**
 * AI 模型's menu: what is deployed on Azure and what Claude Platform offers right now (asked each
 * time the card opens). `ready` says the provider's key is set; a provider that doesn't answer is
 * named in `failed` and the other still shows.
 */
adminSettingsRoutes.get("/settings/ai-models", async (c) => c.json<AiMenu>(await aiMenu(c.env)));

/** 说一句话改称号: the changes the sentence asks for, to be confirmed; nothing is saved (askTitles.ts). */
adminSettingsRoutes.post("/settings/titles/ask", async (c) =>
  c.json<TitlesPlan>(await askTitles(c.env, await readJson(c.req.raw))),
);

adminSettingsRoutes.post("/settings", async (c) => {
  const b = await readJson(c.req.raw);
  const writes = [];
  // 群操作记录: what was set, in words.
  const said: string[] = [];
  // Set where the group's new name went to review instead of being saved.
  let titleWaiting: string | undefined;
  // Those that are one value each (groupSettings.ts), then the few that are more.
  const plain = readSettings(b);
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
  // 称号: the group's own, and ours stopped (likes.ts).
  const titles = await changeTitles(c.env, b.likeTitles);
  if (titles) {
    writes.push(setSetting(c.env.DB, "like_titles", titles.kept));
    said.push(...titles.said);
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
  // 结算期限 turned back on: events that ended while it was off get their hours from now, not at once.
  if (num(b.settleDeadlineHours) > 0 && (await settleDeadline(c.env)).hours === 0)
    writes.push(setSetting(c.env.DB, "settle_deadline_since", now()));
  writes.push(...plain.kept.map(([key, value]) => setSetting(c.env.DB, key, value)));
  said.unshift(...plain.said);
  if (writes.length) {
    await c.env.DB.batch(writes);
    await groupAudit(c.env, c.get("actor"), "settings", null, `修改设置：${said.join("，")}`);
  }
  if (b.reminderEnabled !== undefined || b.reminderHours !== undefined) await syncAllDeadlines(c.env);
  return c.json<SettingsSaved & { ok: true }>({ ok: true, titleWaiting });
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
    return c.json<PaymentProfile>({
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
  return c.json<PaymentProfile>({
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

adminSettingsRoutes.get("/telegram", async (c) =>
  c.json<TelegramStatus>(await telegramStatus(c.env, chatOwner(c.get("actor")))),
);

/** Returns the t.me link that binds the caller's chat; tapping Start there completes it. */
adminSettingsRoutes.post("/telegram/connect", async (c) =>
  c.json<TelegramLink>({ link: await startBinding(c.env, chatOwner(c.get("actor"))) }),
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
  c.json<SheetsState>({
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
  return c.json<SheetsScript>({ script });
});

adminSettingsRoutes.post("/sheets/disable", async (c) => {
  await disableExport(c.env);
  await groupAudit(c.env, c.get("actor"), "settings", null, "关闭 Google 表格同步");
  return c.json({ ok: true });
});
