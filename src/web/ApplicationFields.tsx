import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import { Oops } from "./ui/Oops";
import { MESSAGE_MAX, checkUsername } from "../shared/rules";
import { Field } from "./components";
import { t, tm } from "./i18n";

/** The Google sign-up's application form: two names and an optional note. */
export function ApplicationFields(props: {
  username: string;
  setUsername: (v: string) => void;
  nickname: string;
  setNickname: (v: string) => void;
  message: string;
  setMessage: (v: string) => void;
}) {
  return (
    <>
      <Field
        label={t("用户名")}
        value={props.username}
        onInput={props.setUsername}
        hint={t("报名名单上显示的名字，不能和别人重复")}
        error={props.username.trim() ? tm(checkUsername(props.username) ?? "") : null}
        autocomplete="nickname"
      />
      <Field
        label={t("昵称")}
        value={props.nickname}
        onInput={props.setNickname}
        hint={t("请填写你在微信、WhatsApp 等聊天软件上的名字，方便群主审批和认识你")}
      />
      <label class="field">
        <span>{t("给群主的留言（选填）")}</span>
        <textarea
          value={props.message}
          maxLength={MESSAGE_MAX}
          placeholder={t("比如谁介绍你来的")}
          onInput={(e) => props.setMessage((e.target as HTMLTextAreaElement).value)}
        />
      </label>
    </>
  );
}

/** What someone says of themselves when they join a group, as the server takes it. */
export interface Joining {
  username: string;
  wechatNickname: string;
  message: string;
}

/** Joining a group, by its invite code or by an event's link: the same names, asked in the same way. */
export function JoinForm(props: {
  /** Over the names: which group it is. */
  children?: ComponentChildren;
  button: string;
  note: string;
  busy: boolean;
  error: string;
  onJoin: (as: Joining) => void;
}) {
  const [username, setUsername] = useState("");
  const [nickname, setNickname] = useState("");
  const [message, setMessage] = useState("");
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        props.onJoin({ username, wechatNickname: nickname, message });
      }}
    >
      <div class="card">
        {props.children}
        <ApplicationFields
          username={username}
          setUsername={setUsername}
          nickname={nickname}
          setNickname={setNickname}
          message={message}
          setMessage={setMessage}
        />
        <Oops error={props.error} />
        <button class="button block" type="submit" disabled={props.busy || !username.trim() || !nickname.trim()}>
          {props.button}
        </button>
        <p class="muted small">{props.note}</p>
      </div>
    </form>
  );
}
