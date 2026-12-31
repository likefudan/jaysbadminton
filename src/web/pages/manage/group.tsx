import { Row } from "../../ui/Row";
import { Oops } from "../../ui/Oops";
import { type At, ROOT, Words, day, dayTime, tabsOf } from "./common";
import { useState } from "preact/hooks";
import { useLocation } from "preact-iso";
import type { Activity, Figures } from "../../../shared/figures";
import { groupNo } from "../../../shared/groupNumber";
import { toLocal } from "../../../shared/time";
import { api, keptAnswer } from "../../api";
import { ask } from "../../ask";
import { useAction } from "../../components";
import { type Loaded, useApi } from "../../hooks";
import { fmtDay, t, tk } from "../../lang";
import { ACTIVITY, GroupFigures, lastAndNext } from "../Figures";
import { deviceZone, zoneLabel } from "../../zones";
import { KEPT_DAYS } from "../../../shared/groupEnd";
import { Head, Nothing, Screen, Tag, Wait } from "../RallyLook";

export interface Note {
  id: number;
  by: string;
  text: string;
  at: string;
  flagged: boolean;
  handled: boolean;
}
export interface GroupDetail {
  slug: string;
  number?: number | null;
  name: string;
  color: string;
  createdAt: string;
  owner: string | null;
  ownerEmail?: string | null;
  timeZone?: string;
  members: number;
  helpers: number;
  activity: Activity;
  /** Null until the group's own jobs have first sent them. */
  figures: Figures | null;
  /** Its AI cost shot up this month and nobody has said 知道了 yet (only for who runs the website). */
  rising?: boolean;
  application: { id: number; at: string; by: string | null } | null;
  stopped: {
    at: string;
    by: string | null;
    reason: string | null;
    /** The day it can be deleted from, the days until then, and whether it can be now. */
    end?: { on: string; daysLeft: number; ready: boolean } | null;
  } | null;
  notes: Note[];
  /** Its own AI limit a day (0: off), or null as every group's, which is `siteCap`. */
  aiCap: number | null;
  siteCap: number;
  /** The address it had as a website of its own, and what is shown there (only for the 超级管理员). */
  oldAddress?: { host: string; mode: "on" | "me" | "off" };
}
export const groupApi = (slug: string) => `/api/groups/all/${encodeURIComponent(slug)}`;

/** The group's name before its page is in: as the list it was opened from has it, else its 群号. */
const nameOf = (slug: string, result: Loaded<GroupDetail>): string =>
  result.state === "ok"
    ? result.data.name
    : (keptAnswer<{ slug: string; name: string }[]>("/api/groups/all")?.find((g) => g.slug === slug)?.name ?? slug);

export function OneGroup({ home, reload, slug }: At & { slug: string }) {
  const [result, again] = useApi<GroupDetail>(groupApi(slug));
  const { busy, error, run } = useAction();
  const boss = home.role !== "reviewer";
  const act = async (path: string, body: object = {}) => {
    const done = await run(() => api(path, body));
    again();
    reload();
    return !!done;
  };
  return (
    <Screen title={nameOf(slug, result)} back={[`${ROOT}/groups`, t("所有的群")]} tabs={tabsOf(home)}>
      <Wait result={result}>
        {(g) => (
          <>
            <div
              class={g.stopped ? "rl-hero off" : "rl-hero g-face"}
              style={g.stopped ? { "--acc": "#77777d" } : { "--g": g.color }}
            >
              <b>{g.stopped ? t("已停用@groups") : t(ACTIVITY[g.activity])}</b>
              {g.stopped && (
                <small>
                  {g.stopped.by
                    ? t("{date} 由 {who} 停用", { date: day(g.stopped.at), who: g.stopped.by })
                    : t("{date} 停用", { date: day(g.stopped.at) })}
                  {g.stopped.reason && ` · ${g.stopped.reason}`}
                </small>
              )}
              {g.stopped?.end && (
                <small>
                  {g.stopped.end.ready
                    ? t("停用已满 {n} 天，群主已收到提醒，可以删除了", { n: KEPT_DAYS })
                    : g.stopped.end.daysLeft > 0
                      ? t("资料保留到 {date}（还有 {n} 天），之后可以删除", {
                          date: day(g.stopped.end.on),
                          n: g.stopped.end.daysLeft,
                        })
                      : t("停用已满 {n} 天，等最后一次提醒发出满 7 天后可以删除", { n: KEPT_DAYS })}
                </small>
              )}
              {g.figures && <small>{lastAndNext(g.figures)}</small>}
              <small>{t("{date} 建群", { date: fmtDay(toLocal(g.createdAt, deviceZone()).date) })}</small>
              <small>
                {g.number != null && `${groupNo(g.number)} · `}
                {location.host}/g/{g.slug}
              </small>
            </div>
            {g.rising && (
              <section class="card" role="status">
                <p>
                  <b>{t("AI 花销突然变多")}</b>
                </p>
                <p class="muted">{t("这个月的 AI 花销比上个月多一倍以上。看过了点「知道了」，这个月不再提醒。")}</p>
                <button
                  type="button"
                  class="button secondary block"
                  disabled={busy}
                  onClick={() => act(`${groupApi(slug)}/rising-seen`)}
                >
                  {t("知道了")}
                </button>
              </section>
            )}
            {g.figures ? (
              <>
                <GroupFigures f={g.figures} />
                {g.stopped && <p class="muted small rl-note">{t("这些是停用以前的数字。")}</p>}
              </>
            ) : (
              <Nothing title={t("数字还没算好")}>{!g.stopped && t("新的群要等一会儿，过一小时再来看。")}</Nothing>
            )}
            <Head title={t("群的资料")} />
            <div class="card set-list bare">
              <Row label={t("群主")} value={g.owner ?? t("没有群主")} />
              {g.ownerEmail && <Row label={t("群主邮箱")} value={g.ownerEmail} />}
              <Row label={t("管理员和组织者")} value={t("{n} 位", { n: g.helpers })} />
              {g.timeZone && <Row label={t("时区")} value={zoneLabel(g.timeZone)} />}
              {g.application && (
                <Row
                  label={t("当初的申请")}
                  value={t("{date} 由 {who} 通过", { date: day(g.application.at), who: g.application.by ?? "" })}
                  href={`${ROOT}/applications/${g.application.id}`}
                />
              )}
            </div>
            <Oops error={error} />
            <Notes g={g} boss={boss} busy={busy} act={act} />
            {boss && (
              <>
                <Head title={t("管理")} />
                <div class="card set-list bare">
                  <Row
                    label={t("AI 上限")}
                    value={
                      g.aiCap === 0
                        ? t("已关掉 AI")
                        : g.aiCap
                          ? t("每天 {n} 张，单独设的", { n: g.aiCap })
                          : t("每天 {n} 张", { n: g.siteCap })
                    }
                    href={`${ROOT}/limit/${g.slug}`}
                  />
                  {g.stopped ? (
                    <Row
                      label={t("恢复这个群")}
                      disabled={busy}
                      onClick={async () => {
                        if (await ask(t("恢复「{name}」？", { name: g.name }))) await act(`${groupApi(slug)}/resume`);
                      }}
                    />
                  ) : (
                    <Row bad label={t("停用这个群")} href={`${ROOT}/stop/${g.slug}`} />
                  )}
                  {home.role === "super" && <Row label={t("指定新群主")} href={`${ROOT}/owner/${g.slug}`} />}
                  {home.role === "super" && g.stopped?.end?.ready && (
                    <Row bad label={t("永久删除这个群")} href={`${ROOT}/delete/${g.slug}`} />
                  )}
                </div>
                {g.oldAddress && (
                  <div class="card">
                    <label class="field">
                      <span>{t("老网址 {host} 显示", { host: g.oldAddress.host })}</span>
                      <select
                        value={g.oldAddress.mode}
                        disabled={busy}
                        onChange={(e) =>
                          void act(`${groupApi(slug)}/old-address`, { mode: (e.target as HTMLSelectElement).value })
                        }
                      >
                        <option value="on">{t("Rally 和所有的群")}</option>
                        <option value="me">{t("只有我看到 Rally，其他人照旧")}</option>
                        <option value="off">{t("只有这个群，和以前一样")}</option>
                      </select>
                    </label>
                    <p class="muted small">{t("改了以后半分钟内生效，不用发布。")}</p>
                  </div>
                )}
              </>
            )}
            <p class="rl-lock">
              {t(
                "这里不显示：成员名单、每个人的出勤、收款和账单、球馆账号密码。要看这些，得先是这个群的成员或管理员。",
              )}
            </p>
          </>
        )}
      </Wait>
    </Screen>
  );
}

/** What the two roles wrote about a group. A 审核员 flags it for the 超级管理员, who handles that or notes something down. */
export function Notes(props: {
  g: GroupDetail;
  boss: boolean;
  busy: boolean;
  act: (path: string, body?: object) => Promise<boolean>;
}) {
  const { g, boss, busy, act } = props;
  const [text, setText] = useState("");
  async function add(e: Event) {
    e.preventDefault();
    if (await act(`${groupApi(g.slug)}/note`, { text, flagged: !boss })) setText("");
  }
  return (
    <>
      <Head title={boss || g.notes.length ? t("标记和备注") : t("觉得有问题？")} />
      {g.notes.length > 0 && (
        <div class="card set-list bare">
          {g.notes.map((n) => (
            <div class="rl-row" key={n.id}>
              <span class="rl-what">
                {n.text}
                <small>
                  {t(n.flagged ? tk("{who} 标记") : tk("{who} 备注"), { who: n.by })} · {dayTime(n.at)}
                </small>
              </span>
              {n.flagged &&
                (n.handled ? (
                  <Tag>{t("已处理@manage")}</Tag>
                ) : boss ? (
                  <button
                    type="button"
                    class="button secondary rl-small"
                    disabled={busy}
                    onClick={() => void act(`/api/groups/notes/${n.id}/handled`)}
                  >
                    {t("处理好了")}
                  </button>
                ) : (
                  <Tag tone="red">{t("待处理")}</Tag>
                ))}
            </div>
          ))}
        </div>
      )}
      <form class="card" onSubmit={add}>
        <p class="muted">
          {boss
            ? t("只有超级管理员、网站管理员和审核员看得到。")
            : t("标记后，超级管理员和网站管理员会在「要处理的」里看到。")}
        </p>
        <Words label={boss ? t("写一条备注") : t("说一下原因")} value={text} onInput={setText} />
        <button type="submit" class="button block" disabled={busy || !text.trim()}>
          {boss ? t("记下来") : t("标记这个群")}
        </button>
      </form>
    </>
  );
}

export function Stop({ home, reload, slug }: At & { slug: string }) {
  const [result] = useApi<GroupDetail>(groupApi(slug));
  const [reason, setReason] = useState("");
  const { busy, error, run } = useAction();
  const { route } = useLocation();
  const back = `${ROOT}/groups/${slug}`;
  async function stop(e: Event) {
    e.preventDefault();
    if (!(await run(() => api(`${groupApi(slug)}/stop`, { reason })))) return;
    reload();
    route(back, true);
  }
  const name = nameOf(slug, result);
  return (
    <Screen title={t("停用「{name}」？", { name })} back={[back, name]} tabs={tabsOf(home)}>
      <Wait result={result}>
        {(g) => (
          <form onSubmit={stop}>
            <div class="card">
              <p>{t("停用后：")}</p>
              <ul>
                <li>{t("{n} 位成员打不开这个群，也收不到通知", { n: g.members })}</li>
                <li>{t("不再自动提醒、催款")}</li>
                <li>
                  {t("资料都留着，可以恢复；一直不恢复，满 {n} 天后由超级管理员确认删除，之前会提醒群主导出", {
                    n: KEPT_DAYS,
                  })}
                </li>
              </ul>
              {g.figures && <p class="muted">{t("还有 {n} 场没结束的活动。", { n: g.figures.going })}</p>}
              <Words label={t("原因（会告诉群主）")} value={reason} onInput={setReason} />
            </div>
            <Oops error={error} />
            <button type="submit" class="button block danger" disabled={busy || !reason.trim()}>
              {t("停用这个群")}
            </button>
            <a class="button secondary block" href={back}>
              {t("先不停用")}
            </a>
          </form>
        )}
      </Wait>
    </Screen>
  );
}

/**
 * 永久删除: a group stopped for 90 days whose Owner was reminded (Ke Li 2026-12-24: 你确认后删). Only the
 * 超级管理员, with the 管理 PIN, and the 群号 typed again: nothing brings it back.
 */
export function Delete({ home, reload, slug }: At & { slug: string }) {
  const [result] = useApi<GroupDetail>(groupApi(slug));
  const [confirm, setConfirm] = useState("");
  const { busy, error, run } = useAction();
  const { route } = useLocation();
  const back = `${ROOT}/groups/${slug}`;
  async function remove(e: Event) {
    e.preventDefault();
    if (!(await run(() => api(`${groupApi(slug)}/delete`, { confirm: confirm.trim() })))) return;
    reload();
    route(`${ROOT}/groups`, true);
  }
  const name = nameOf(slug, result);
  return (
    <Screen title={t("永久删除「{name}」？", { name })} back={[back, name]} tabs={tabsOf(home)}>
      <Wait result={result}>
        {(g) => (
          <form onSubmit={remove}>
            <div class="card">
              <p>{t("删除后找不回来：")}</p>
              <ul>
                <li>{t("这个群的成员、活动、报名、账单和设置全部删除")}</li>
                <li>{t("它的备份也一起删除")}</li>
                <li>{t("{n} 位成员的群组里不再有它", { n: g.members })}</li>
                <li>{t("群号 {slug} 和编号不会再给别的群", { slug: g.slug })}</li>
              </ul>
              <p class="muted">{t("群主会收到一封邮件，说这个群已经删除。")}</p>
              <label class="field">
                <span>{t("输入群号 {slug} 确认", { slug: g.slug })}</span>
                <input
                  value={confirm}
                  autocomplete="off"
                  autocapitalize="off"
                  onInput={(e) => setConfirm((e.target as HTMLInputElement).value)}
                />
              </label>
            </div>
            <Oops error={error} />
            <button type="submit" class="button block danger" disabled={busy || confirm.trim() !== g.slug}>
              {t("永久删除这个群")}
            </button>
            <a class="button secondary block" href={back}>
              {t("先不删除")}
            </a>
          </form>
        )}
      </Wait>
    </Screen>
  );
}

/**
 * 指定新群主 (only the 超级管理员): for a group whose Owner cannot be reached. The new Owner is named by the
 * email of their account and has to be one of the group's admins, so no list of members is shown here.
 */
export function NewOwner({ home, reload, slug }: At & { slug: string }) {
  const [result] = useApi<GroupDetail>(groupApi(slug));
  const [email, setEmail] = useState("");
  const [done, setDone] = useState("");
  const { busy, error, run } = useAction();
  const back = `${ROOT}/groups/${slug}`;
  async function name(e: Event) {
    e.preventDefault();
    const changed = await run(() => api<{ owner: string }>(`${groupApi(slug)}/owner`, { email: email.trim() }));
    if (!changed) return;
    setDone(changed.owner);
    reload();
  }
  const group = nameOf(slug, result);
  return (
    <Screen title={t("指定新群主")} back={[back, group]} tabs={tabsOf(home)}>
      <Wait result={result}>
        {(g) =>
          done ? (
            <>
              <div class="card">
                <p>{t("「{group}」的群主现在是 {name}。", { group: g.name, name: done })}</p>
                <p class="muted">{t("新旧两位群主都收到了邮件。")}</p>
              </div>
              <a class="button secondary block" href={back}>
                {t("回到这个群")}
              </a>
            </>
          ) : (
            <form onSubmit={name}>
              <div class="card">
                <p>
                  {t(
                    "群主自己可以在群的「设置 › 账号与安全」里把群交给一位管理员。这里是群主联系不上时用的：你指定后马上生效，不用对方接受。",
                  )}
                </p>
                <ul>
                  <li>{t("新群主得是这个群现在的管理员")}</li>
                  <li>{t("原来的群主变成管理员，负责的活动和收的钱不变")}</li>
                  <li>{t("这个群的安全 PIN 作废，由新群主重新设置")}</li>
                </ul>
                {g.owner && <p class="muted">{t("现在的群主：{name}", { name: g.owner })}</p>}
                <label class="field">
                  <span>{t("新群主账号的邮箱")}</span>
                  <input
                    type="email"
                    value={email}
                    autocomplete="off"
                    autocapitalize="off"
                    onInput={(e) => setEmail((e.target as HTMLInputElement).value)}
                  />
                </label>
              </div>
              <Oops error={error} />
              <button type="submit" class="button block" disabled={busy || !email.trim()}>
                {t("指定为群主")}
              </button>
              <a class="button secondary block" href={back}>
                {t("取消")}
              </a>
            </form>
          )
        }
      </Wait>
    </Screen>
  );
}
