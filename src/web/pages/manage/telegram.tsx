import { Row } from "../../ui/Row";
import { api } from "../../api";
import { ask } from "../../ask";
import { useAction } from "../../components";
import { useApi } from "../../hooks";
import { t } from "../../lang";
import { dayTime } from "./common";
import { Head, Nothing, Screen, type TabsAt, Wait } from "../RallyLook";
import { Oops } from "../../ui/Oops";

/**
 * 管理 › Telegram 机器人, for the 超级管理员 (Ke Li 2026-12-29, 「都换成同一个 bot」): the groups that still
 * have a bot of their own. Each one's old bot asks whoever it writes to to press Start at the website's,
 * and is switched off once they have. Numbers of chats only. Server: src/worker/telegram.ts (askToMove).
 */
interface Moving {
  slug: string;
  name: string;
  stopped: boolean;
  ownBot: boolean;
  botUsername: string;
  chats: number;
  moved: number;
  asked: number;
  failed: number;
  askedAt: string | null;
}
interface Said {
  lang: string;
  text: string;
}
interface Bots {
  bot: string;
  groups: Moving[];
  /** Groups whose numbers could not be read just now. */
  unread?: number;
  ask: Said[];
  stop: Said[];
}

export function ManageTelegram(props: { tabs: TabsAt; back: [string, string] }) {
  const [result, again] = useApi<Bots>("/api/groups/telegram");
  const { busy, error, run } = useAction();
  const act = async (g: Moving, what: "ask" | "stop", sure: string) => {
    if (!(await ask(sure))) return;
    await run(() => api(`/api/groups/all/${encodeURIComponent(g.slug)}/telegram/${what}`, {}));
    again();
  };
  return (
    <Screen title={t("Telegram 机器人")} back={props.back} tabs={props.tabs}>
      <Wait result={result}>
        {(b) => {
          const unread = !!b.unread && (
            <p class="error">{t("有 {n} 个群暂时读不到，过一会儿再打开这一页。", { n: b.unread })}</p>
          );
          if (!b.groups.length)
            return unread || <Nothing title={t("都换好了")}>{t("所有的群都在用网站共用的机器人。")}</Nothing>;
          return (
            <>
              <p class="muted small rl-note">
                {t(
                  "这些群还连着自己的老机器人。发消息后，每个人点一下按钮就换到共用的 @{bot}；没换的人仍由老机器人发通知，直到你停用它。",
                  { bot: b.bot },
                )}
              </p>
              {unread}
              <Oops error={error} />
              {b.groups.map((g) => {
                const left = g.chats - g.moved;
                return (
                  <div key={g.slug}>
                    <Head title={g.stopped ? t("{name}（已停用）", { name: g.name }) : g.name} />
                    <div class="card set-list bare">
                      {g.ownBot && g.botUsername && <Row label={t("老机器人")} value={`@${g.botUsername}`} />}
                      {!g.ownBot && <Row label={t("老机器人")} value={t("已停用@bot")} />}
                      <Row label={t("连着 Telegram 的人")} value={t("{n} 位", { n: g.chats })} />
                      <Row label={t("已换到共用机器人")} value={t("{n} 位", { n: g.moved })} />
                      {g.askedAt && (
                        <Row
                          label={t("没换的人里，已发消息")}
                          sub={t("最近一次 {time}", { time: dayTime(g.askedAt) })}
                          value={t("{n} 位", { n: g.asked })}
                        />
                      )}
                      {g.failed > 0 && <Row bad label={t("消息没发到")} value={t("{n} 位", { n: g.failed })} />}
                    </div>
                    {g.ownBot && !g.stopped && left > 0 && (
                      <button
                        type="button"
                        class="button block"
                        disabled={busy}
                        onClick={() =>
                          act(
                            g,
                            "ask",
                            t("老机器人现在给「{name}」还没换的 {n} 位发消息，请他们换到共用机器人。发送吗？", {
                              name: g.name,
                              n: left,
                            }),
                          )
                        }
                      >
                        {g.askedAt
                          ? t("再发一次给没换的 {n} 位", { n: left })
                          : t("发消息请 {n} 位换过去", { n: left })}
                      </button>
                    )}
                    {g.ownBot && (
                      <button
                        type="button"
                        class="button secondary block"
                        disabled={busy}
                        onClick={() =>
                          act(
                            g,
                            "stop",
                            left > 0 && !g.stopped
                              ? t(
                                  "「{name}」还有 {n} 位没换。停用后老机器人最后告诉他们一次，之后他们收不到通知，直到在新机器人里点开始。停用后不能恢复。继续吗？",
                                  { name: g.name, n: left },
                                )
                              : t("停用「{name}」的老机器人？停用后不能恢复。", { name: g.name }),
                          )
                        }
                      >
                        {t("停用老机器人")}
                      </button>
                    )}
                  </div>
                );
              })}
              <Head title={t("老机器人发的消息")} />
              {b.ask.map((s) => (
                <div class="card" key={s.lang}>
                  <p class="muted small">{s.lang}</p>
                  <p style={{ whiteSpace: "pre-wrap" }}>{s.text}</p>
                </div>
              ))}
              <Head title={t("停用时，对还没换的人说")} />
              {b.stop.map((s) => (
                <div class="card" key={s.lang}>
                  <p class="muted small">{s.lang}</p>
                  <p style={{ whiteSpace: "pre-wrap" }}>{s.text}</p>
                </div>
              ))}
            </>
          );
        }}
      </Wait>
    </Screen>
  );
}
