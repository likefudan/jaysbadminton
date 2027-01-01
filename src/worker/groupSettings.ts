import { AI_DAILY_CAP_MAX } from "../shared/ai";
import { QUEUE_ACCOUNTS_VIEWS } from "../shared/courtQueue";
import { isGroupTag } from "../shared/groupTags";
import { isInviteDays } from "../shared/invite";
import { TITLES_EACH } from "../shared/likeTitles";
import {
  GREETINGS,
  GREETING_NAME,
  LIKE_HOURS_MAX,
  checkAutoJoinCap,
  checkLeaveDays,
  type Greeting,
} from "../shared/rules";
import { isTheme } from "../shared/themes";
import { ek } from "../shared/translate";
import { BOARD_KEYS, BOARD_NAME, type BoardKey } from "../shared/types";
import { idleAlertPct, queueAccountsView, queueAlways } from "./courtQueue";
import { calorieReadDays } from "./calories";
import type { Env } from "./env";
import { shareOut } from "./eventShares";
import { friendCap, pastEventDays } from "./events";
import { badRequest, num } from "./http";
import { autoJoinCap, autoJoinEnabled, inviteDays } from "./joining";
import { leaveDays } from "./leaving";
import { scoresEnabled } from "./scores";
import { siteGreeting, siteTheme } from "./site";
import { SETTLE_DEADLINE_MAX_HOURS } from "./settleDeadline";

/**
 * A group's settings that are one value each: what the page calls it, where it is kept, what it may be
 * and how 群操作记录 says it. A new one is a line here, and a card in 设置 (pages/admin/settings/cards.tsx).
 * The few that are more than a value (the name, the icon's names, the AI, the Shortcut) are in
 * routes/adminSettings.ts.
 */
interface Setting<T = unknown> {
  /** Its row in the settings table. */
  key: string;
  /** As sent → as kept; what may not be is refused (badRequest). */
  keep: (v: unknown) => string;
  /** In words, from what is kept. */
  say: (kept: string) => string;
  /** As it is now, for the page; left out where another answer of the page has it. */
  now?: (env: Env) => Promise<T>;
}

/** A whole number between two. An empty box is none (http.ts num), so it is refused too. */
const whole = <T = unknown>(
  key: string,
  [min, max]: [number, number],
  wrong: string,
  say: Setting["say"],
  now?: Setting<T>["now"],
): Setting<T> => ({
  key,
  keep: (v) => {
    const n = num(v);
    if (!Number.isInteger(n) || n < min || n > max) throw badRequest(wrong);
    return String(n);
  },
  say,
  now,
});

/** On or off. */
const toggle = <T = unknown>(key: string, on: string, off: string, now?: Setting<T>["now"]): Setting<T> => ({
  key,
  keep: (v) => (v === true ? "1" : "0"),
  say: (kept) => (kept === "1" ? on : off),
  now,
});

/** One of a few. */
const oneOf = <T = unknown>(
  key: string,
  may: (v: unknown) => boolean,
  wrong: string,
  say: Setting["say"],
  now?: Setting<T>["now"],
): Setting<T> => ({
  key,
  keep: (v) => {
    if (!may(v)) throw badRequest(wrong);
    return String(v ?? "");
  },
  say,
  now,
});

/** A number whose check is shared with the page. */
const checked = <T>(
  key: string,
  check: (n: number) => string | null,
  say: Setting["say"],
  now: Setting<T>["now"],
): Setting<T> => ({
  key,
  keep: (v) => {
    const err = check(num(v));
    if (err) throw badRequest(err);
    return String(num(v));
  },
  say,
  now,
});

const among = (all: readonly unknown[]) => (v: unknown) => all.includes(v);

/** 补建 and 读取卡路里 in days: up to ten years, so a stray extra digit is still caught. */
const DAYS_MAX = 3650;

export const SETTINGS = {
  friendCap: whole("friend_cap", [0, 10], ek("带朋友上限请填 0–10"), (n) => `带朋友上限 ${n}`, friendCap),
  pastEventDays: whole(
    "past_event_days",
    [1, DAYS_MAX],
    ek(`补建天数请填 1–${DAYS_MAX}`),
    (n) => `补建已开始的活动 ${n} 天内`,
    pastEventDays,
  ),
  calorieReadDays: whole(
    "calorie_read_days",
    [1, DAYS_MAX],
    ek(`读取卡路里天数请填 1–${DAYS_MAX}`),
    (n) => `活动开始后 ${n} 天内可以读取卡路里`,
    calorieReadDays,
  ),
  likeHours: whole(
    "like_hours",
    [1, LIKE_HOURS_MAX],
    ek(`点赞时间请填 1–${LIKE_HOURS_MAX} 小时`),
    (n) => `活动结束后 ${n} 小时内可以点赞`,
  ),
  likePct: whole("like_pct", [1, 100], ek("点赞比例请填 1–100"), (n) => `每人最多给 ${n}% 的人点赞`),
  likeTitleMax: oneOf(
    "like_title_max",
    among(TITLES_EACH),
    ek("一个赞可以带 1 到 3 个称号"),
    (n) => `一个赞可以带 ${n} 个称号`,
  ),
  idleAlertPct: whole(
    "idle_alert_pct",
    [0, 100],
    ek("空闲账号比例请填 0–100（0 是关闭）"),
    (n) => (n === "0" ? "空闲账号提醒 关" : `空闲账号提醒 ${n}%`),
    idleAlertPct,
  ),
  queueAccountsView: oneOf(
    "queue_accounts_view",
    among(QUEUE_ACCOUNTS_VIEWS),
    ek("球馆账号显示方式不对"),
    (v) => (v === "tabs" ? "球馆账号 分成两个标签" : "球馆账号 列在登记球场里"),
    queueAccountsView,
  ),
  scoresOn: toggle("scores_on", "比分记录 开", "比分记录 关", scoresEnabled),
  // Its value is sent only where the website can draw maps (routes/adminSettings.ts).
  venueMaps: toggle("venue_maps_on", "活动地图 开", "活动地图 关"),
  queueAlways: toggle("queue_always", "球场按钮 一直显示", "球场按钮 只在活动当天显示", queueAlways),
  aiDailyCap: whole(
    "ai_daily_cap",
    [1, AI_DAILY_CAP_MAX],
    ek(`AI 每天上限请填 1–${AI_DAILY_CAP_MAX}`),
    (n) => `AI 识别每天最多 ${n} 次`,
  ),
  greeting: oneOf(
    "greeting",
    among(GREETINGS),
    ek("问候语的显示方式不对"),
    (v) => `我的活动页问候语 ${GREETING_NAME[v as Greeting]}`,
    siteGreeting,
  ),
  leaderboardOrder: {
    key: "leaderboard_order",
    keep: (v) => {
      if (
        !Array.isArray(v) ||
        v.length !== BOARD_KEYS.length ||
        new Set(v).size !== BOARD_KEYS.length ||
        v.some((k) => !BOARD_KEYS.includes(k as BoardKey))
      )
        throw badRequest("排行榜顺序格式不对");
      return v.join(",");
    },
    say: (kept) => `排行榜顺序 ${boardNames(kept)}`,
  },
  leaderboardBoards: {
    key: "leaderboard_boards",
    keep: (v) => {
      if (!Array.isArray(v)) throw badRequest("排行榜格式不对");
      return BOARD_KEYS.filter((k) => v.includes(k)).join(",");
    },
    say: (kept) => `首页排行榜 ${kept ? boardNames(kept) : "全关"}`,
  },
  leaderboardAnon: toggle("leaderboard_anon", "排行榜没登录也能看 开", "排行榜没登录也能看 关"),
  autoJoin: toggle("auto_join", "入群不需要审核 开", "入群不需要审核 关", autoJoinEnabled),
  autoJoinCap: checked("auto_join_cap", checkAutoJoinCap, (n) => `每天最多自动通过 ${n} 人`, autoJoinCap),
  inviteDays: oneOf(
    "invite_days",
    isInviteDays,
    ek("邀请码有效期请选 1、3 或 7 天"),
    (n) => `邀请码有效期 ${n} 天`,
    inviteDays,
  ),
  shareOut: toggle("share_out", "允许成员把活动分享到群外", "不允许成员把活动分享到群外", shareOut),
  leaveDays: checked("leave_days", checkLeaveDays, (n) => `退群后 ${n} 天自动归档`, leaveDays),
  theme: oneOf("theme", isTheme, ek("没有这个配色"), (v) => `默认外观 ${v}`, siteTheme),
  // null: back to the colour its number gives it.
  tag: oneOf(
    "group_tag",
    (v) => v === null || isGroupTag(v),
    ek("没有这个颜色"),
    (v) => `群的标签颜色 ${v || "按编号"}`,
  ),
  reminderEnabled: toggle("reminder_enabled", "截止前提醒 开", "截止前提醒 关"),
  reminderHours: whole("reminder_hours", [1, 72], ek("截止前提醒请填 1–72 小时"), (n) => `截止前 ${n} 小时提醒`),
  dunningHour: whole("dunning_hour", [0, 23], ek("账单提醒时间请选 0–23 点"), (n) => `账单提醒 ${n} 点`),
  settleDeadlineHours: whole(
    "settle_deadline_hours",
    [0, SETTLE_DEADLINE_MAX_HOURS],
    ek(`结算期限请填 1–${SETTLE_DEADLINE_MAX_HOURS} 小时`),
    (n) => (n === "0" ? "结算期限 关（不自动归档）" : `结算期限 ${n} 小时`),
  ),
  weeklyDigest: toggle("weekly_digest", "每周简报 开", "每周简报 关"),
} satisfies Record<string, Setting>;

const boardNames = (kept: string) =>
  kept
    .split(",")
    .map((k) => BOARD_NAME[k as BoardKey])
    .join("、");

const ALL = Object.entries(SETTINGS) as [string, Setting][];

/** What of `sent` is to be kept, and what 群操作记录 says of it. Nothing is written if one is refused. */
export function readSettings(sent: Record<string, unknown>) {
  const kept: [key: string, value: string][] = [];
  const said: string[] = [];
  for (const [name, s] of ALL) {
    if (sent[name] === undefined) continue;
    const value = s.keep(sent[name]);
    kept.push([s.key, value]);
    said.push(s.say(value));
  }
  return { kept, said };
}

type All = typeof SETTINGS;
type Read<S> = S extends Setting<infer T> ? T : never;
/** The settings that are read here, each as its `now` gives it: the page's type is checked against this. */
export type SettingsNow = { [K in keyof All as unknown extends Read<All[K]> ? never : K]: Read<All[K]> };

/** As they all are now. */
export async function settingsNow(env: Env): Promise<SettingsNow> {
  const has = ALL.filter(([, s]) => s.now);
  const values = await Promise.all(has.map(([, s]) => s.now!(env)));
  return Object.fromEntries(has.map(([name], i) => [name, values[i]])) as SettingsNow;
}
