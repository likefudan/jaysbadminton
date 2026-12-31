import type { Rejoined } from "../shared/types";
import { useState } from "preact/hooks";
import type { LeavePreview, MeResponse } from "../shared/types";
import { dollars } from "../shared/settle";
import { api } from "./api";
import { ask } from "./ask";
import { Load, useAction } from "./components";
import { refreshAll, useApi } from "./hooks";
import { t } from "./i18n";
import { Oops } from "./ui/Oops";

/*
 * 退群 (Ke Li 2026-12-26), as the member sees it: the page that says what leaving does before it is
 * done, and what someone who left sees where the group's pages used to be. The rules are the server's
 * (src/worker/leaving.ts).
 */

const md = (date: string) => {
  const [, month, day] = date.split("-").map(Number);
  return `${month}/${day}`;
};
const days = (list: LeavePreview["cancels"]) => list.map((e) => `${md(e.date)} ${e.title}`).join("、");

/** What leaving `group` would do, and the button that does it. `base`: the member's own api in that group. */
export function LeaveForm(props: { base: string; group: string; close: () => void; onLeft: () => void }) {
  const [found] = useApi<LeavePreview>(`${props.base}/leave`);
  const { busy, error, run } = useAction();
  async function leave() {
    if (!(await ask(t("确定退出「{name}」吗？", { name: props.group })))) return;
    if (!(await run(() => api(`${props.base}/leave`, { confirm: true })))) return;
    refreshAll();
    props.onLeft();
  }
  return (
    <Load result={found}>
      {(p) =>
        p.refused ? (
          <div>
            <Oops error={p.refused} />
            <button class="button secondary block" type="button" onClick={props.close}>
              {t("关闭")}
            </button>
          </div>
        ) : (
          <div class="leave">
            <ul class="leave-what">
              <li>{t("退群马上生效：你看不到这个群的活动，也不再收到它的通知。")}</li>
              {p.cancels.length > 0 && (
                <li>{t("你在这些活动的报名会取消，带的朋友也一起：{list}", { list: days(p.cancels) })}</li>
              )}
              {p.stays.length > 0 && (
                <li>
                  {t("这些活动已经截止报名或还在收款，你仍在名单上，费用照常算：{list}", { list: days(p.stays) })}
                </li>
              )}
              {p.staff && <li>{t("你的管理员或组织者身份会同时取消。")}</li>}
              {p.owingCents > 0 ? (
                <li>
                  <strong>
                    {t(
                      "你还有 {amount} 没付清。退群后这笔费用会一直显示在「我的」里，每周提醒你一次，付清之前不会消失。",
                      { amount: `$${dollars(p.owingCents)}` },
                    )}
                  </strong>
                </li>
              ) : (
                <li>
                  {t(
                    "{days} 天后，你在这个群的资料会自动删除，以前活动的名单和账单只显示为「已删除成员」。这之前想回来，可以直接重新加入，记录都还在。",
                    { days: p.days },
                  )}
                </li>
              )}
            </ul>
            <Oops error={error} />
            <div class="inline">
              <button type="button" class="button danger" disabled={busy} onClick={leave}>
                {t("确认退群")}
              </button>
              <button class="button secondary" type="button" onClick={props.close}>
                {t("取消")}
              </button>
            </div>
          </div>
        )
      }
    </Load>
  );
}

/** 重新加入, for someone who left and has not been deleted yet. Back at once, or asked of whoever runs the group. */
export function Rejoin(props: { base: string; asked: boolean; onBack?: () => void }) {
  const [asked, setAsked] = useState(props.asked);
  const { busy, error, run } = useAction();
  async function rejoin() {
    let back = false;
    const ok = await run(async () => {
      back = (await api<Rejoined>(`${props.base}/rejoin`, {})).back;
    });
    if (!ok) return;
    if (!back) return setAsked(true);
    refreshAll();
    props.onBack?.();
  }
  return (
    <>
      {asked ? (
        <p class="muted small" role="status">
          {t("已申请重新加入，等这个群的管理员同意。")}
        </p>
      ) : (
        <button type="button" class="button secondary" disabled={busy} onClick={rejoin}>
          {t("重新加入")}
        </button>
      )}
      <Oops error={error} />
    </>
  );
}

/** On the group's own pages, in place of 「你的账号已停用」: they left by themselves and may come back. */
export function LeftNotice(props: { base: string; me: MeResponse }) {
  return (
    <div class="hint left-notice">
      <p>{t("你已退出这个群，不能再报名活动。如果还有没付清的费用，可以在下面继续付款。")}</p>
      <Rejoin base={props.base} asked={!!props.me.rejoinAsked} />
    </div>
  );
}
