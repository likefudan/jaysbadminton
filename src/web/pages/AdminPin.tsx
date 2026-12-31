import type { CodeSent } from "../../shared/types";
import type { Session } from "../../shared/types";
import { useState } from "preact/hooks";
import { checkPin, PIN_DIGITS } from "../../shared/rules";
import { api } from "../api";
import { BASE } from "../base";
import { Field, useAction } from "../components";
import { refreshAll, useApi } from "../hooks";
import { t } from "../i18n";
import { Oops } from "../ui/Oops";

/*
 * What confirms a dangerous action (收款账户, deleting for good). On a website of its own that is the
 * 群主密码. In a group on the website of all groups it is the 安全 PIN (Ke Li 2026-12-24): six digits used
 * for nothing else, and not called a password, as the Owner signs in with their account. A group made in
 * one step has none at first: its Owner sets it right where it is first asked, with a code sent to their
 * email, and sets a forgotten one anew the same way (src/worker/passwordReset.ts). A group that moved
 * here goes on with the 群主密码 of its old website until its Owner sets a PIN in 账号与安全.
 */

/** What the session says of the group's PIN to its Owner (src/worker/auth.ts pinState). */

/** Whether this is such a group, and what its Owner's session says of the PIN. */
export function useOwnerSecret(): { inGroup: boolean; pin?: "none" | "set" } {
  const [session] = useApi<Session>("/api/auth/session");
  return { inGroup: !!BASE, pin: BASE && session.state === "ok" ? session.data.pin : undefined };
}

/** The box for it inside a form, which sends `value` as its `password`. `base`: the admin API's address. */
export function OwnerSecret(props: { base: string; value: string; onInput: (v: string) => void; hint?: string }) {
  const [session] = useApi<Session>("/api/auth/session");
  const [made, setMade] = useState(false);
  const [anew, setAnew] = useState(false);
  const pin = made ? "set" : session.state === "ok" ? session.data.pin : undefined;
  if (!BASE || (!pin && !anew))
    return (
      <Field
        label={t("群主密码")}
        type="password"
        value={props.value}
        onInput={props.onInput}
        autocomplete="current-password"
        hint={props.hint}
      />
    );
  const none = pin === "none";
  if (none || anew)
    return (
      <SetPin
        base={props.base}
        first={none}
        back={none ? undefined : () => setAnew(false)}
        onDone={(pin) => {
          setMade(true);
          setAnew(false);
          props.onInput(pin);
          refreshAll();
        }}
      />
    );
  return (
    <>
      <PinField label={t("安全 PIN")} value={props.value} onInput={props.onInput} hint={props.hint} />
      {made ? (
        <p class="muted small">{t("PIN 设好了，已经替你填上。")}</p>
      ) : (
        <button type="button" class="link-button" onClick={() => setAnew(true)}>
          {t("忘了 PIN？")}
        </button>
      )}
    </>
  );
}

function PinField(props: { label: string; value: string; onInput: (v: string) => void; hint?: string }) {
  return (
    <label class="field">
      <span>{props.label}</span>
      <input
        type="password"
        inputMode="numeric"
        maxLength={PIN_DIGITS}
        autocomplete="off"
        value={props.value}
        onInput={(e) => props.onInput((e.target as HTMLInputElement).value.replace(/\D/g, ""))}
      />
      {props.hint && <small class="muted">{props.hint}</small>}
    </label>
  );
}

/**
 * Sets the PIN with a code sent to the Owner's email: the first one, or a new one for one forgotten. No
 * form of its own, as it stands inside the form of what is being confirmed.
 */
export function SetPin(props: { base: string; first: boolean; onDone: (pin: string) => void; back?: () => void }) {
  const [sentTo, setSentTo] = useState("");
  const [code, setCode] = useState("");
  const [next, setNext] = useState("");
  const { busy, error, run, setError } = useAction();
  async function send() {
    const r = await run(() => api<CodeSent>(`${props.base}/settings/password/code`, {}));
    if (r) setSentTo(r.sentTo);
  }
  async function save() {
    const wrong = checkPin(next);
    if (wrong) return setError(t(wrong));
    if (await run(() => api(`${props.base}/settings/password/reset`, { code, next }))) props.onDone(next);
  }
  return (
    <div class="pin-set">
      <p class="muted">
        {props.first
          ? t("这类操作要用安全 PIN 确认，你还没有设过。我们把验证码发到你登录用的邮箱，用它设一个 6 位数字的 PIN。")
          : t("我们把验证码发到你登录用的邮箱，用它设一个新的 6 位数字的 PIN。")}
      </p>
      {sentTo && (
        <>
          <p class="muted">{t("验证码已发到 {email}，15 分钟内有效。没收到的话看一下垃圾邮件。", { email: sentTo })}</p>
          <Field label={t("验证码")} value={code} onInput={setCode} verbatim autocomplete="one-time-code" />
          <PinField label={t("新的安全 PIN")} value={next} onInput={setNext} hint={t("6 位数字，只用来确认危险操作")} />
        </>
      )}
      <Oops error={error} />
      {sentTo ? (
        <>
          <button type="button" class="button block" disabled={busy || !code.trim() || !next} onClick={save}>
            {t("设好 PIN")}
          </button>
          <button type="button" class="link-button" disabled={busy} onClick={send}>
            {t("重新发送验证码")}
          </button>
        </>
      ) : (
        <button type="button" class="button block" disabled={busy} onClick={send}>
          {t("发送验证码")}
        </button>
      )}
      {props.back && (
        <button type="button" class="link-button" disabled={busy} onClick={props.back}>
          {t("返回")}
        </button>
      )}
    </div>
  );
}
