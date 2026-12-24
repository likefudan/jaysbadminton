import { tk } from "./lang";

/** The tables one can download as CSV (src/worker/export.ts), and what each is called. */
export const EXPORT_FILES = [
  ["events", tk("活动")],
  ["registrations", tk("报名")],
  ["settlements", tk("结算")],
  ["payments", tk("应付款")],
  ["receipts", tk("付款明细")],
  ["members", tk("成员")],
  ["inbound", tk("待确认收款")],
  ["locations", tk("场馆")],
] as const;
