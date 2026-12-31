import type { CodeSent } from "../../shared/types";
import { render } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { checkPin, PIN_DIGITS } from "../../shared/rules";
import { ApiError, api, setConfirmer } from "../api";
import { Field, useAction } from "../components";
import { t } from "../lang";

/*
 * 管理 PIN (Ke Li 2026-12-24): what is dangerous in 管理 (stopping or opening a group, naming someone,
 * 全站设置) is confirmed with six digits of one's own, asked once in a quarter of an hour on this
 * browser. Nothing in those pages asks for it: the server refuses what needs it (src/worker/managePin.ts),
 * this dialog comes up, and with the PIN given the same call is made again. Whoever has none yet, or forgot
 * it, sets one here with a code sent to their email.
 */

/** The server's two ways of saying so: none set yet, or not given lately. */
const NEEDS = ["pin_needed", "pin_required"];

function PinDialog(props: { first: boolean; done: (given: boolean) => void }) {
  const [setting, setSetting] = useState(props.first);
  const [pin, setPin] = useState("");
  const [sentTo, setSentTo] = useState("");
  const [code, setCode] = useState("");
  const { busy, error, run, setError } = useAction();
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => box.current?.focus(), [setting, sentTo]);
  const digits = (e: Event) => setPin((e.target as HTMLInputElement).value.replace(/\D/g, ""));

  async function give(e: Event) {
    e.preventDefault();
    if (await run(() => api("/api/groups/pin/confirm", { pin }))) props.done(true);
  }
  async function send() {
    const r = await run(() => api<CodeSent>("/api/groups/pin/code", {}));
    if (r) setSentTo(r.sentTo);
  }
  async function save(e: Event) {
    e.preventDefault();
    if (checkPin(pin)) return setError(t("管理 PIN 是 6 位数字"));
    if (await run(() => api("/api/groups/pin/set", { code, pin }))) props.done(true);
  }
  const pinBox = (label: string, hint?: string) => (
    <label class="field">
      <span>{label}</span>
      <input
        ref={box}
        type="password"
        inputMode="numeric"
        maxLength={PIN_DIGITS}
        autocomplete="off"
        value={pin}
        onInput={digits}
      />
      {hint && <small class="muted">{hint}</small>}
    </label>
  );
  const cancel = (
    <button type="button" class="button secondary block" disabled={busy} onClick={() => props.done(false)}>
      {t("取消")}
    </button>
  );
  return (
    <div class="sp-ask pin-ask" role="dialog" aria-modal="true" aria-labelledby="pin-ask-title">
      <h2 id="pin-ask-title">{t("管理 PIN")}</h2>
      {!setting ? (
        <form onSubmit={give}>
          <span class="muted">{t("这个操作要用你的管理 PIN 确认，之后 15 分钟内不用再输。")}</span>
          {pinBox(t("管理 PIN"))}
          {error && <span class="error">{error}</span>}
          <button type="submit" class="button block" disabled={busy || pin.length !== PIN_DIGITS}>
            {t("确定")}
          </button>
          {cancel}
          <button
            type="button"
            class="link-button"
            disabled={busy}
            onClick={() => {
              setPin("");
              setError("");
              setSetting(true);
            }}
          >
            {t("忘了 PIN？")}
          </button>
        </form>
      ) : (
        <form onSubmit={save}>
          <span class="muted">
            {props.first
              ? t(
                  "停用群、任命审核员、改全站设置这类操作要用管理 PIN 确认，你还没有设过。我们把验证码发到你登录用的邮箱，用它设一个 6 位数字的 PIN。",
                )
              : t("我们把验证码发到你登录用的邮箱，用它设一个新的 6 位数字的管理 PIN。")}
          </span>
          {sentTo && (
            <>
              <span class="muted">
                {t("验证码已发到 {email}，15 分钟内有效。没收到的话看一下垃圾邮件。", { email: sentTo })}
              </span>
              <Field label={t("验证码")} value={code} onInput={setCode} verbatim autocomplete="one-time-code" />
              {pinBox(t("新的管理 PIN"), t("6 位数字，只用来确认「管理」里的危险操作"))}
            </>
          )}
          {error && <span class="error">{error}</span>}
          {sentTo ? (
            <button type="submit" class="button block" disabled={busy || !code.trim() || pin.length !== PIN_DIGITS}>
              {t("设好 PIN")}
            </button>
          ) : (
            <button type="button" class="button block" disabled={busy} onClick={send}>
              {t("发送验证码")}
            </button>
          )}
          {cancel}
          {sentTo && (
            <button type="button" class="link-button" disabled={busy} onClick={send}>
              {t("重新发送验证码")}
            </button>
          )}
        </form>
      )}
    </div>
  );
}

/** Asks for the 管理 PIN (or has one set). Resolves to whether the server has it for this browser now. */
export function askManagePin(first: boolean): Promise<boolean> {
  return new Promise((resolve) => {
    const before = document.activeElement as HTMLElement | null;
    const scrim = document.createElement("div");
    scrim.className = "sp-ask-scrim";
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      done(false);
    };
    function done(given: boolean) {
      removeEventListener("keydown", onKey, true);
      render(null, scrim);
      scrim.remove();
      before?.focus?.();
      resolve(given);
    }
    addEventListener("keydown", onKey, true);
    (document.querySelector(".rl") ?? document.body).append(scrim);
    render(<PinDialog first={first} done={done} />, scrim);
  });
}

/** From 管理's pages on: a call the server wants the PIN for brings the dialog up, then is made again. */
export function managePinOn(): void {
  setConfirmer(async (code) => {
    if (!NEEDS.includes(code)) return false;
    if (await askManagePin(code === "pin_needed")) return true;
    throw new ApiError("pin_cancelled", t("没有输入管理 PIN，这个操作没有做。"));
  });
}
