import { Oops } from "../../ui/Oops";
import { type At, SITE, dayTime, tabsOf } from "./common";
import { useState } from "preact/hooks";
import { api } from "../../api";
import { ask } from "../../ask";
import { useAction } from "../../components";
import { useApi } from "../../hooks";
import { t, tk } from "../../lang";
import { Head, Screen, Wait } from "../RallyLook";

/** A long detail (an announcement's words) as its beginning: the whole is on the page it came from. */
export const brief = (words: string) => (words.length > 120 ? `${words.slice(0, 120)}…` : words);

type To = { email: string; groups: string; result: "sent" | "failed" | "unknown" | "none" };
const RESULT = {
  sent: tk("已发出"),
  failed: tk("没发出去"),
  unknown: tk("不确定，发送中断了"),
  none: tk("没有可用的邮箱，没发"),
};

/** Who one announcement went to, fetched when the list is opened: the addresses are not sent with the page. */
function SentTo({ id }: { id: number }) {
  const [to, setTo] = useState<To[] | null>(null);
  const { error, run } = useAction();
  async function open(e: Event) {
    if (!(e.currentTarget as HTMLDetailsElement).open || to) return;
    const list = await run(() => api<To[]>(`/api/groups/announce/${id}`));
    if (list) setTo(list);
  }
  return (
    <details class="rl-to" onToggle={open}>
      <summary>{t("发给了谁")}</summary>
      <Oops error={error} />
      {to && (
        <>
          <p class="muted">
            {t("{sent} 位已发出，{other} 位没有。「已发出」是邮件服务已经接收，不代表对方已读。", {
              sent: to.filter((r) => r.result === "sent").length,
              other: to.filter((r) => r.result !== "sent").length,
            })}
          </p>
          <ul>
            {to.map((r) => (
              <li key={r.email + r.groups}>
                <span class="rl-to-who">{r.email || t("（没有邮箱）")}</span>
                <span class="muted">
                  {r.groups} · {t(RESULT[r.result] ?? RESULT.unknown)}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </details>
  );
}

/** As the server has them (src/worker/announce.ts). */
export const SUBJECT_MAX = 100;
export const TEXT_MAX = 4000;
/**
 * 给群主发公告: an email to every group's Owner, written by the 超级管理员 (the review of 2026-12-24,
 * F6). It can't be taken back, so the page says how many it reaches and asks once more.
 */
export function Announce({ home }: At) {
  const [result, again] = useApi<{
    owners: number;
    none: string[];
    past: { id: number; at: string; subject: string; text: string | null; listed: number }[];
  }>("/api/groups/announce");
  const [subject, setSubject] = useState("");
  const [text, setText] = useState("");
  const [sent, setSent] = useState<{ to: number; sent: number } | null>(null);
  const { busy, error, run } = useAction();
  return (
    <Screen title={t("给群主发公告")} back={[SITE, t("全站管理")]} tabs={tabsOf(home)}>
      <Wait result={result}>
        {(a) => {
          async function send(e: Event) {
            e.preventDefault();
            if (!(await ask(t("发给 {n} 位群主？发出去就收不回来。", { n: a.owners })))) return;
            const done = await run(() => api<{ to: number; sent: number }>("/api/groups/announce", { subject, text }));
            if (!done) return;
            setSent(done);
            setSubject("");
            setText("");
            again();
          }
          return (
            <>
              <form class="card" onSubmit={send}>
                <p class="muted">
                  {t("用邮件发给每个群的群主，一共 {n} 位，你自己也会收到一份。内容照你写的发，不会翻译。", {
                    n: a.owners,
                  })}
                </p>
                {a.none.length > 0 && (
                  <p class="muted">{t("这些群的群主没有可用的邮箱，收不到：{names}", { names: a.none.join("、") })}</p>
                )}
                <label class="field">
                  <span>{t("标题")}</span>
                  <input
                    type="text"
                    value={subject}
                    maxLength={SUBJECT_MAX}
                    onInput={(e) => setSubject((e.target as HTMLInputElement).value)}
                  />
                </label>
                <label class="field">
                  <span>{t("内容")}</span>
                  <textarea
                    rows={8}
                    value={text}
                    maxLength={TEXT_MAX}
                    onInput={(e) => setText((e.target as HTMLTextAreaElement).value)}
                  />
                </label>
                <Oops error={error} />
                {sent && (
                  <p role="status">
                    {sent.sent === sent.to
                      ? t("已发给 {n} 位群主。", { n: sent.to })
                      : t("{n} 位群主里有 {failed} 位没有发出去，可以在「健康」里看邮件是否正常。", {
                          n: sent.to,
                          failed: sent.to - sent.sent,
                        })}
                  </p>
                )}
                <button
                  type="submit"
                  class="button block"
                  disabled={busy || !subject.trim() || !text.trim() || a.owners === 0}
                >
                  {t("发送")}
                </button>
              </form>
              {a.past.length > 0 && (
                <>
                  <Head title={t("发过的公告")} />
                  {a.past.map((p) => (
                    <div class="card rl-past" key={p.id}>
                      <h3>{p.subject}</h3>
                      <p class="muted">{dayTime(p.at)}</p>
                      <p class="rl-said rl-lines">{p.text}</p>
                      {p.listed > 0 ? (
                        <SentTo id={p.id} />
                      ) : (
                        <p class="muted">{t("这封公告发出时还没有记录收件人。")}</p>
                      )}
                    </div>
                  ))}
                </>
              )}
            </>
          );
        }}
      </Wait>
    </Screen>
  );
}
