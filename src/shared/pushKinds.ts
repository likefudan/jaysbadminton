/**
 * 推送通知 by kind (Ke Li 2026-12-29: 「把这些推送消息分门别类，然后让每一个身份的人他能够进行一次选择」).
 * Each member sees the kinds their role gets and may turn any of them off, per group; all are on until
 * they do. A push whose kind is not listed here (推送已开启, 测试通知, 比分, 抽奖, 退群后的欠款) has no switch.
 */
export const PUSH_KINDS = [
  // Everyone.
  { id: "event", label: "新活动", sub: "谁发起了新活动", who: "all" },
  { id: "start", label: "开打前 10 分钟", sub: "你报了名的活动快开始了", who: "all" },
  { id: "bill", label: "我的账单", sub: "费用出来了，要付多少、付给谁", who: "all" },
  { id: "roster", label: "报名变动", sub: "别人改了你的报名，活动取消或恢复", who: "all" },
  { id: "notice", label: "群通知", sub: "群主或管理员发了通知", who: "all" },
  // Whoever runs events: organizers, admins and the Owner, each for their own events.
  { id: "deadline", label: "报名截止", sub: "你负责的活动截止了，共多少人来", who: "staff" },
  { id: "settle", label: "结算提醒", sub: "你负责的活动结束了，还没结算", who: "staff" },
  { id: "money", label: "收款", sub: "费用收齐了，或有付款需要你确认", who: "staff" },
  // Admins and the Owner.
  { id: "join", label: "入群申请", sub: "有人申请入群，或直接加入了", who: "admin" },
  // The Owner.
  { id: "staff", label: "管理员和组织者变动", sub: "任命、撤销，或有人自己不当了", who: "owner" },
] as const;

export type PushKind = (typeof PUSH_KINDS)[number]["id"];
export const isPushKind = (id: unknown): id is PushKind => PUSH_KINDS.some((k) => k.id === id);

/** The kinds someone of this role gets, in the order the page lists them. */
export function pushKindsFor(role: "owner" | "admin" | "organizer" | "member"): PushKind[] {
  const reach = { member: ["all"], organizer: ["all", "staff"], admin: ["all", "staff", "admin"] };
  return PUSH_KINDS.filter((k) => role === "owner" || (reach[role] as string[]).includes(k.who)).map((k) => k.id);
}

/**
 * The kind (above) each row of push_outbox belongs to, by its `kind` column: the three ways a list
 * changes share one switch.
 */
export const OUTBOX_KIND: Record<string, PushKind> = {
  event: "event",
  start: "start",
  bill: "bill",
  roster: "roster",
  cancel: "roster",
  restore: "roster",
  notice: "notice",
  deadline: "deadline",
  settle: "settle",
  money: "money",
  join: "join",
  staff: "staff",
};
