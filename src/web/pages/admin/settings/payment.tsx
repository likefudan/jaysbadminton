import type { GroupSettings } from "../../../../shared/types";
import { useState } from "preact/hooks";
import { api } from "../../../api";
import { Card, Field, Load, useAction } from "../../../components";
import { OwnerSecret, useOwnerSecret } from "../../AdminPin";
import { type Loaded, useApi } from "../../../hooks";
import { ForwardingSteps } from "../../AdminGuide";
import { t, tx, fmtInstant } from "../../../i18n";
import { ask } from "../../../ask";
import { Oops } from "../../../ui/Oops";

export interface PaymentProfile {
  venmoUsername: string;
  venmoEmail: string;
  zelleAccount: string;
  /** Bills of their events not paid up yet: a changed Venmo account stays recognized for 60 days. */
  outstandingBills: number;
  /** When the last Venmo email for their account arrived (转发已生效). */
  lastVenmoEmailAt: string | null;
  /** Bills paying into their account out for days with no Venmo email: forwarding may be broken. */
  quietBills: number;
  /** Gmail's forwarding confirmation for their address, kept 24 hours. */
  gmailConfirm: string | null;
  gmailConfirmAt: string | null;
}

/** Where the money goes, as typed: a group's own form and an organizer's ask the same three things. */
function usePayTo(initial: Pick<PaymentProfile, "venmoUsername" | "venmoEmail" | "zelleAccount">) {
  const [typed, setTyped] = useState({
    venmoUsername: initial.venmoUsername,
    venmoEmail: initial.venmoEmail,
    zelleAccount: initial.zelleAccount,
  });
  const set = (key: keyof typeof typed) => (v: string) => setTyped((now) => ({ ...now, [key]: v }));
  return { typed, set };
}
function PayTo(props: { to: ReturnType<typeof usePayTo>; venmoHint: string; zelleHint: string }) {
  const { typed, set } = props.to;
  return (
    <>
      <Field
        label={t("你的 Venmo 用户名")}
        value={typed.venmoUsername}
        onInput={set("venmoUsername")}
        hint={props.venmoHint}
      />
      <Field
        label={t("Venmo 通知邮箱")}
        type="email"
        value={typed.venmoEmail}
        onInput={set("venmoEmail")}
        hint={t("Venmo 账户里登记的、接收收款通知的邮箱。只有发到这个邮箱的 Venmo 收款邮件才会自动对账")}
      />
      <Field
        label={t("你的 Zelle 账号（选填）")}
        value={typed.zelleAccount}
        onInput={set("zelleAccount")}
        hint={props.zelleHint}
      />
    </>
  );
}
const SavePayTo = (props: { busy: boolean; onCancel?: () => void }) => (
  <>
    <button type="submit" class="button block" disabled={props.busy}>
      {t("保存收款设置")}
    </button>
    {props.onCancel && (
      <button class="button secondary block" type="button" onClick={props.onCancel}>
        {t("取消")}
      </button>
    )}
  </>
);

/** 我的收款设置: where members pay for the events this organizer runs. Finalize needs Venmo and its email. */
export function MyPaymentCard(props: { base: string; profile: Loaded<PaymentProfile>; reload: () => void }) {
  const reload = props.reload;
  const [editing, setEditing] = useState(false);
  return (
    <Load result={props.profile}>
      {(p) => {
        // Nothing saved yet: straight to the form. Finalize needs Venmo and its email, so a profile
        // without them (Zelle only) shows what is missing instead.
        const empty = !p.venmoUsername && !p.venmoEmail && !p.zelleAccount;
        if (editing || empty)
          return (
            <MyPaymentForm
              base={props.base}
              initial={p}
              first={empty}
              onDone={() => {
                setEditing(false);
                reload();
              }}
              onCancel={empty ? undefined : () => setEditing(false)}
            />
          );
        return (
          <Card title={t("我的收款设置")}>
            <dl class="kv">
              <dt>Venmo</dt>
              <dd>{p.venmoUsername ? `@${p.venmoUsername}` : t("（未填）")}</dd>
              <dt>{t("通知邮箱")}</dt>
              <dd>{p.venmoEmail || t("（未填）")}</dd>
              <dt>Zelle</dt>
              <dd>{p.zelleAccount || t("（未填）")}</dd>
            </dl>
            {(!p.venmoUsername || !p.venmoEmail) && (
              <p class="error">{t("还没填好 Venmo 用户名和通知邮箱，你的活动不能结算。")}</p>
            )}
            <button type="button" class="link-button" onClick={() => setEditing(true)}>
              {t("修改收款设置")}
            </button>
          </Card>
        );
      }}
    </Load>
  );
}

export function MyPaymentForm(props: {
  base: string;
  initial: PaymentProfile;
  first: boolean;
  onDone: () => void;
  onCancel?: () => void;
}) {
  const to = usePayTo(props.initial);
  const { busy, error, run } = useAction();
  const open = props.initial.outstandingBills;
  async function save(e: Event) {
    e.preventDefault();
    const changed =
      props.initial.venmoUsername && to.typed.venmoUsername.replace(/^@/, "") !== props.initial.venmoUsername;
    const note =
      changed && open > 0 ? t("\n\n你还有 {open} 张账单没收齐：60 天内付到旧账户的钱仍然会自动记账。", { open }) : "";
    if (!props.first && !(await ask(t("修改后，成员付款页上的收款账号会立即改变。确定修改吗？{note}", { note }))))
      return;
    const body = to.typed;
    if (await run(() => api(`${props.base}/payment-profile`, body))) props.onDone();
  }
  return (
    <Card title={t("我的收款设置")}>
      <form onSubmit={save}>
        {props.first && (
          <p class="muted small">
            {t("你负责的活动，成员把钱付到这里。填好 Venmo 用户名和通知邮箱之前，你的活动可以报名，但不能结算。")}
          </p>
        )}
        <PayTo
          to={to}
          venmoHint={t("不用加 @")}
          zelleHint={t("手机号或邮箱，显示在付款页作为备选；Zelle 收款需要你手动标记已付")}
        />
        <Oops error={error} />
        <SavePayTo busy={busy} onCancel={props.onCancel} />
      </form>
    </Card>
  );
}

/** Venmo 邮件转发: the same Gmail filter the Owner sets up, pointed at the one forwarding address. */
export function ForwardingCard(props: { profile: PaymentProfile | null }) {
  const p = props.profile;
  return (
    <Card title={t("Venmo 邮件转发")}>
      <p class="small">
        {t(
          "系统读取 Venmo 发给你的收款通知邮件，按备注里的付款编号自动记账。你的邮箱密码系统拿不到，只是把 Venmo 的邮件转发过来；和羽毛球无关的收款会被忽略，不会保存。没设好转发的话，成员付款后要你手动标记已付。",
        )}
      </p>
      <ForwardingSteps
        otherMail
        test={tx(
          "{b}：设好以后，成员用 Venmo 付你负责的活动的账单时，账单会自动变成已付；没变的话，先看「收款 › 待确认」里有没有这笔，再检查上面几步；实在对不上，可以在活动的账单里手动标记已付。",
          { b: <b>{t("测试")}</b> },
        )}
        confirm={t(
          "Gmail 会往这个地址发一封确认邮件，里面有确认码。系统收到后会显示在下面（保留 24 小时），连了 Telegram 的话也会发给你。把确认码填回 Gmail，或打开里面的确认链接。",
        )}
      />
      {p?.gmailConfirm && (
        <div class="status-line">
          {tx("{b}（{x} 收到）：", { b: <b>{t("Gmail 转发确认邮件")}</b>, x: fmtInstant(p.gmailConfirmAt ?? "") })}
          <pre class="gmail-confirm">{p.gmailConfirm}</pre>
        </div>
      )}
      {p && (
        <div class="status-line">
          <b>{t("转发状态：")}</b>
          {p.lastVenmoEmailAt
            ? t("已生效（最近一封在 {fmtInstant} 收到）", { fmtInstant: fmtInstant(p.lastVenmoEmailAt) })
            : t("还没收到你的 Venmo 账户的邮件")}
          {p.quietBills > 0 && (
            <p class="error">
              {tx(
                "有 {x} 笔账单发出好几天了，却一直没收到你的 Venmo 邮件。如果有人已经用 Venmo 付过款，说明转发可能断了：请按上面的步骤检查 Gmail 的转发地址和过滤器。",
                { x: p.quietBills },
              )}
            </p>
          )}
        </div>
      )}
    </Card>
  );
}

/**
 * 收款设置: where members' money goes. Shown read-only; changing it needs the admin password,
 * and every change is reported to the Owner's Telegram.
 */
export function PaymentCard(props: { base: string }) {
  const secret = useOwnerSecret();
  const [s, reload] = useApi<GroupSettings>(`${props.base}/settings`);
  const [editing, setEditing] = useState(false);
  return (
    <Load result={s}>
      {(v) => {
        const empty = !v.venmoUsername;
        if (editing || empty) {
          return (
            <PaymentForm
              base={props.base}
              initial={v}
              first={empty}
              onDone={() => {
                setEditing(false);
                reload();
              }}
              onCancel={empty ? undefined : () => setEditing(false)}
            />
          );
        }
        return (
          <Card title={t("收款账户")}>
            <dl class="kv">
              <dt>Venmo</dt>
              <dd>@{v.venmoUsername}</dd>
              <dt>{t("通知邮箱")}</dt>
              <dd>{v.venmoEmail}</dd>
              <dt>Zelle</dt>
              <dd>{v.zelleAccount || t("（未填）")}</dd>
            </dl>
            <button type="button" class="link-button" onClick={() => setEditing(true)}>
              {secret.pin ? t("🔒 修改收款账户（需要安全 PIN）") : t("🔒 修改收款账户（需要群主密码）")}
            </button>
          </Card>
        );
      }}
    </Load>
  );
}

export function PaymentForm(props: {
  base: string;
  initial: GroupSettings;
  first: boolean;
  onDone: () => void;
  onCancel?: () => void;
}) {
  const secret = useOwnerSecret();
  // Only the Owner is sent these, and only the Owner comes here.
  const { venmoUsername = "", venmoEmail = "", zelleAccount = "" } = props.initial;
  const to = usePayTo({ venmoUsername, venmoEmail, zelleAccount });
  const [password, setPassword] = useState("");
  const { busy, error, run } = useAction();
  async function save(e: Event) {
    e.preventDefault();
    if (!props.first && !(await ask(t("修改后，成员付款页上的收款账号会立即改变。确定修改吗？")))) return;
    const body = { ...to.typed, password };
    if (await run(() => api(`${props.base}/settings/payment`, body))) props.onDone();
  }
  return (
    <Card title={t("收款账户")}>
      <form onSubmit={save}>
        <PayTo to={to} venmoHint={t("不用加 @，例如 JayVenmo")} zelleHint={t("手机号或邮箱，显示在付款页作为备选")} />
        <OwnerSecret
          base={props.base}
          value={password}
          onInput={setPassword}
          hint={
            secret.pin ? t("为防止误改，保存收款设置需要输入安全 PIN") : t("为防止误改，保存收款设置需要输入群主密码")
          }
        />
        <Oops error={error} />
        <SavePayTo busy={busy || !password} onCancel={props.onCancel} />
      </form>
    </Card>
  );
}
