import type { PointsKey } from "../shared/points";
import { tk } from "./lang";

/** 群积分's numbers by name, the same on 排行榜's 怎么得分 and in 高级设置 › 群积分. */
export const PLAY_ROWS: [PointsKey, string][] = [
  ["visit1", tk("每周第 1 次来")],
  ["visit2", tk("每周第 2 次来")],
  ["visit3", tk("每周第 3 次来")],
  ["visitMore", tk("第 4 次起，每次")],
];
export const HELP_ROWS: [PointsKey, string][] = [
  ["run", tk("开活动")],
  ["queue", tk("帮忙排队")],
  ["friend", tk("带朋友来")],
  ["liked", tk("收到赞")],
];
export const SKILL_ROWS: [PointsKey, string][] = [
  ["match", tk("打一场记分的球")],
  ["win", tk("赢了再加")],
];
export const HIGH_ROW: [PointsKey, string] = ["high", tk("水平新高（每月最多一次）")];
