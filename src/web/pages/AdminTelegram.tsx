import { useEffect, useState } from "preact/hooks";
import { api } from "../api";
import { Card, Field, Load, typedNumber, useAction } from "../components";
import { type Loaded, useApi } from "../hooks";
import { t, tx } from "../i18n";
import { ask } from "../ask";
import { siteZone } from "../zone";
import { zoneName } from "../zones";

export interface TelegramStatus {
  botReady: boolean;
  botInSettings: boolean;
  botUsername: string;
  connected: boolean;
  chatName: string;
  /** Still with the group's old bot: the link to the website's, and whether the old one has stopped. */
  move?: { link: string; stopped: boolean };
  organizers: boolean;
}

/**
 * Connects the signed-in person's own Telegram (the Owner's, or an organizer's with `organizer`)
 * with a one-time link, and sends a test message. The page loads the status and passes it in, so
 * the guide's checklist on the same page ticks when this connects.
 */
export function TelegramCard(props: {
  base: string;
  organizer?: boolean;
  /** An admin's own chat (with `organizer`): new applications come here too. */
  admin?: boolean;
  status: Loaded<TelegramStatus>;
  reload: () => void;
}) {
  const { status, reload } = props;
  const [waiting, setWaiting] = useState(false);
  const { busy, error, run } = useAction();
  const [sent, setSent] = useState(false);
  const [changingBot, setChangingBot] = useState(false);

  // After opening Telegram, check every few seconds until Start has been tapped (up to the 10 minutes the link is valid).
  useEffect(() => {
    if (!waiting) return;
    const started = Date.now();
    const t = setInterval(async () => {
      const s = await api<TelegramStatus>(`${props.base}/telegram`).catch(() => null);
      if ((s?.connected && !s.move) || Date.now() - started > 600_000) {
        setWaiting(false);
        reload();
      }
    }, 3000);
    return () => clearInterval(t);
  }, [waiting]);

  async function connect() {
    const r = await run(() => api<{ link: string }>(`${props.base}/telegram/connect`, {}));
    if (!r) return;
    setWaiting(true);
    if (!window.open(r.link, "_blank")) location.href = r.link;
  }
  // To the website's bot from the group's old one: Start there is all it takes, with no code to run out.
  function move(link: string) {
    setWaiting(true);
    if (!window.open(link, "_blank")) location.href = link;
  }
  async function test() {
    setSent(false);
    if (await run(() => api(`${props.base}/telegram/test`, {}))) setSent(true);
  }
  async function unlink() {
    const warn = props.organizer
      ? t("断开后，你负责的活动的提醒会改发给群主。继续吗？")
      : t("断开后不再收到任何通知。继续吗？");
    if (!(await ask(warn))) return;
    if (await run(() => api(`${props.base}/telegram/disconnect`, {}))) reload();
  }

  return (
    <Card title={props.organizer ? t("我的 Telegram") : t("Telegram 通知")}>
      <Load result={status}>
        {(s) =>
          !s.botReady || changingBot ? (
            s.botInSettings && !props.organizer ? (
              <BotTokenForm
                base={props.base}
                replacing={s.botReady}
                onSaved={() => {
                  setChangingBot(false);
                  reload();
                }}
              />
            ) : (
              <p class="muted">
                {s.botInSettings
                  ? t("还没有配置机器人，请群主在设置里填上机器人的 token。")
                  : t("还没有配置机器人。请网站维护者在 GitHub secret 里加上 TELEGRAM_BOT_TOKEN 并重新部署。")}
              </p>
            )
          ) : (
            <>
              {s.connected ? (
                <p>
                  {tx("✓ 已连接：{strong}{x}", {
                    strong: <strong>{s.chatName}</strong>,
                    x: s.botUsername && (
                      <span class="muted small">{t("（机器人 @{bot}）", { bot: s.botUsername })}</span>
                    ),
                  })}
                </p>
              ) : (
                <p class="muted">
                  {t("还没有连接。点下面的按钮会打开 Telegram，在机器人对话里点「Start / 开始」即可。")}
                  {props.organizer
                    ? t("连接后，你负责的活动的报名截止、结算和收款提醒{x}会发到这里；没连接时活动的提醒发给群主。", {
                        x: props.admin ? t("，以及新成员的入群申请") : "",
                      })
                    : s.organizers
                      ? t(
                          "你负责的活动的提醒和账单通知、组织者活动的抄送（发起、结算完成、收齐），以及入群申请等全群的通知发到连接的这个账号。",
                        )
                      : t("所有提醒和账单通知只发给连接的这一个账号。")}
                </p>
              )}
              {s.move && (
                <>
                  <p class={s.move.stopped ? "error" : "hint"}>
                    {s.move.stopped
                      ? t("原来的机器人已停用，现在收不到通知。点下面的按钮，在新机器人里点「Start / 开始」就恢复。")
                      : t(
                          "所有的群要共用一个机器人了。点下面的按钮，在新机器人里点「Start / 开始」就换好；换好之前通知照常发到原来的机器人。",
                        )}
                  </p>
                  <button type="button" class="button block" disabled={busy} onClick={() => move(s.move!.link)}>
                    {t("换到新的机器人")}
                  </button>
                </>
              )}
              {waiting && (
                <p class="hint">
                  {s.move ? t("等待你在 Telegram 里点 Start…") : t("等待你在 Telegram 里点 Start…（10 分钟内有效）")}
                </p>
              )}
              {error && <p class="error">{error}</p>}
              {sent && <p class="muted small">{t("已发送，请在 Telegram 里查看。")}</p>}
              <button
                type="button"
                class={`button block ${s.connected ? "secondary" : ""}`}
                disabled={busy}
                onClick={connect}
              >
                {s.connected ? t("换一个 Telegram 账号") : t("连接 Telegram")}
              </button>
              {s.connected && (
                <>
                  <button type="button" class="button secondary block" disabled={busy} onClick={test}>
                    {t("发送测试消息")}
                  </button>
                  <button type="button" class="link-button" disabled={busy} onClick={unlink}>
                    {t("断开连接")}
                  </button>
                </>
              )}
              {s.botInSettings && !props.organizer && (
                <button type="button" class="link-button" disabled={busy} onClick={() => setChangingBot(true)}>
                  {t("更换机器人")}
                </button>
              )}
            </>
          )
        }
      </Load>
    </Card>
  );
}

/** The Owner pastes the token BotFather gave them; the server checks it with Telegram before keeping it. */
function BotTokenForm(props: { base: string; replacing: boolean; onSaved: () => void }) {
  const [token, setToken] = useState("");
  const { busy, error, run } = useAction();
  async function save() {
    if (props.replacing && !(await ask(t("换成新机器人后，群主和组织者都要重新连接 Telegram。继续吗？")))) return;
    if (await run(() => api(`${props.base}/settings/telegram-bot`, { token }))) props.onSaved();
  }
  return (
    <>
      <p class="muted">
        {t(
          "在 Telegram 里找 @BotFather，发送 /newbot 建一个机器人，把它给的 token 粘贴到这里。之后群主和组织者各自连接这个机器人接收通知。",
        )}
      </p>
      <Field label={t("机器人 token")} value={token} onInput={setToken} verbatim autocomplete="off" />
      {error && <p class="error">{error}</p>}
      <button type="button" class="button block" disabled={busy || !token.trim()} onClick={save}>
        {t("保存机器人")}
      </button>
    </>
  );
}

interface ReminderSettings {
  reminderEnabled: boolean;
  reminderHours: number;
  dunningHour: number;
  weeklyDigest: boolean;
}

export function RemindersCard(props: { base: string }) {
  const [s] = useApi<ReminderSettings>(`${props.base}/settings`);
  return <Load result={s}>{(v) => <RemindersForm base={props.base} initial={v} />}</Load>;
}

function RemindersForm(props: { base: string; initial: ReminderSettings }) {
  const [enabled, setEnabled] = useState(props.initial.reminderEnabled);
  const [hours, setHours] = useState(String(props.initial.reminderHours));
  const [digest, setDigest] = useState(props.initial.weeklyDigest);
  const [saved, setSaved] = useState(false);
  const { busy, error, run } = useAction();
  const save = (body: Partial<ReminderSettings>) => run(() => api(`${props.base}/settings`, body));
  /** A switch is saved as it is turned, like every other one in 设置; refused, it goes back. */
  async function turn(set: (on: boolean) => void, on: boolean, body: Partial<ReminderSettings>) {
    set(on);
    if (!(await save(body))) set(!on);
  }

  return (
    <Card title={t("提醒设置")}>
      <label class="check sw">
        <input
          type="checkbox"
          role="switch"
          aria-checked={enabled}
          checked={enabled}
          disabled={busy}
          onChange={(e) => {
            const on = (e.target as HTMLInputElement).checked;
            void turn(setEnabled, on, { reminderEnabled: on });
          }}
        />
        {t("报名截止前提醒")}
      </label>
      {enabled && (
        <>
          <Field
            label={t("截止前几小时提醒")}
            type="number"
            value={hours}
            onInput={(v) => {
              setHours(v);
              setSaved(false);
            }}
          />
          <button
            type="button"
            class="button block"
            disabled={busy}
            onClick={async () => {
              if (await save({ reminderHours: typedNumber(hours) })) setSaved(true);
            }}
          >
            {saved ? t("已保存") : t("保存")}
          </button>
        </>
      )}
      <label class="check sw">
        <input
          type="checkbox"
          role="switch"
          aria-checked={digest}
          checked={digest}
          disabled={busy}
          onChange={(e) => {
            const on = (e.target as HTMLInputElement).checked;
            void turn(setDigest, on, { weeklyDigest: on });
          }}
        />
        {t("每周一发送健康简报")}
      </label>
      {digest && <p class="muted small">{t("在收款设置的账单提醒时间发送")}</p>}
      {error && <p class="error">{error}</p>}
    </Card>
  );
}

/** 账单提醒时间 (in 收款设置): the hour bill reminders go out, which the Monday digest also uses. */
export function DunningCard(props: { base: string }) {
  const [s] = useApi<ReminderSettings>(`${props.base}/settings`);
  return <Load result={s}>{(v) => <DunningForm base={props.base} initial={v.dunningHour} />}</Load>;
}

function DunningForm(props: { base: string; initial: number }) {
  const [hour, setHour] = useState(props.initial);
  const [saved, setSaved] = useState(false);
  const { busy, error, run } = useAction();
  async function choose(h: number) {
    const before = hour;
    setHour(h);
    setSaved(false);
    if (await run(() => api(`${props.base}/settings`, { dunningHour: h }))) setSaved(true);
    else setHour(before);
  }
  return (
    <Card title={t("账单提醒")}>
      <label class="field">
        <span>{t("账单提醒时间（{zone}）", { zone: zoneName(siteZone()) })}</span>
        <select value={hour} disabled={busy} onChange={(e) => choose(Number((e.target as HTMLSelectElement).value))}>
          {Array.from({ length: 24 }, (_, h) => (
            <option key={h} value={h}>
              {h}:00
            </option>
          ))}
        </select>
        <small class="muted">{saved ? t("已保存") : t("结算 24 小时后每天这时发，直到收齐。")}</small>
      </label>
      {error && <p class="error">{error}</p>}
    </Card>
  );
}

/**
 * 结算期限 (Ke Li 2026-11-05, 设置 → 收款设置): how long after an event ends its fees must be
 * finalized. Past it the event is archived with nothing billed; 0 (the switch off) never does.
 */
export function SettleDeadlineCard(props: { base: string }) {
  const [s] = useApi<{ settleDeadlineHours: number }>(`${props.base}/settings`);
  return <Load result={s}>{(v) => <SettleDeadlineForm base={props.base} initial={v.settleDeadlineHours} />}</Load>;
}

function SettleDeadlineForm(props: { base: string; initial: number }) {
  const [on, setOn] = useState(props.initial > 0);
  const [hours, setHours] = useState(String(props.initial || 48));
  const [saved, setSaved] = useState(false);
  const { busy, error, run } = useAction();
  async function save(next: boolean, h: string) {
    setSaved(false);
    return run(() => api(`${props.base}/settings`, { settleDeadlineHours: next ? typedNumber(h) : 0 })).then((ok) => {
      if (ok) setSaved(true);
      return !!ok;
    });
  }
  return (
    <Card title={t("结算期限")}>
      <p class="muted small">{t("超过期限没结算的活动自动归档，不出账单。")}</p>
      <label class="check sw">
        <input
          type="checkbox"
          role="switch"
          aria-checked={on}
          checked={on}
          disabled={busy}
          onChange={async (e) => {
            const next = (e.target as HTMLInputElement).checked;
            setOn(next);
            if (!(await save(next, hours))) setOn(!next);
          }}
        />
        {t("超过期限自动归档")}
      </label>
      {on && (
        <>
          <Field
            label={t("活动结束后几小时内必须结算")}
            type="number"
            value={hours}
            onInput={(v) => {
              setHours(v);
              setSaved(false);
            }}
          />
          <button type="button" class="button block" disabled={busy} onClick={() => save(true, hours)}>
            {saved ? t("已保存") : t("保存")}
          </button>
        </>
      )}
      {!on && saved && <p class="muted small">{t("已保存")}</p>}
      {error && <p class="error">{error}</p>}
    </Card>
  );
}
