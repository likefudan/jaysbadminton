import { type At, SITE, dayTime, tabsOf } from "./common";
import { useState } from "preact/hooks";
import { api } from "../../api";
import { ask } from "../../ask";
import { useAction } from "../../components";
import { useApi } from "../../hooks";
import { t } from "../../lang";
import { Head, Oops, Screen, Wait } from "../RallyLook";

/** A long detail (an announcement's words) as its beginning: the whole is on the page it came from. */
export const brief = (words: string) => (words.length > 120 ? `${words.slice(0, 120)}…` : words);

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
    past: { id: number; at: string; subject: string; text: string | null }[];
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
