import { useRef, useState } from "preact/hooks";
import {
  NOTICE_BODY_MAX,
  NOTICE_PICTURES_MAX,
  NOTICE_SHOW_DAYS,
  NOTICE_TITLE_MAX,
  titleLength,
} from "../../shared/notice";
import { toLocal } from "../../shared/time";
import type { AdminNotices, NoticeSent, NoticeSummary } from "../../shared/types";
import { api } from "../api";
import { ask } from "../ask";
import { Card, Load, useAction } from "../components";
import { useApi } from "../hooks";
import { t } from "../i18n";
import { noticeBy, noticeOnTop } from "../Notice";
import { Panel } from "../Panel";
import { shrinkPhoto } from "../photo";
import { Oops } from "../ui/Oops";
import { OptionSwitch } from "./admin/events/form";

/*
 * 发群通知 (Ke Li 2026-12-31), for the Owner and admins: a title, the text with a few formats put on by
 * buttons, up to four pictures, and until what day and minute it stands on top of everyone's 今天 and
 * 活动. Below the form, what was sent and is still kept, each to delete.
 */

/**
 * What the box holds, as the text is kept (shared/notice.ts): a heading is a line after "# ", an item
 * of a list a line after "- ", bold between two ** and **. Anything else in the box is its words alone.
 */
export function noticeMarks(root: Node): string {
  const lines: string[] = [];
  let line = "";
  const end = () => {
    if (line.trim()) lines.push(line.replace(/\*\*\*\*/g, "").trimEnd());
    line = "";
  };
  const walk = (node: Node, bold: boolean, plain: boolean) => {
    if (node.nodeType === 3) {
      const text = (node.textContent ?? "").replace(/\u00a0/g, " ");
      const [, before = "", words = "", after = ""] = /^(\s*)([\s\S]*?)(\s*)$/.exec(text) ?? [];
      line += bold && !plain && words ? `${before}**${words}**${after}` : text;
      return;
    }
    if (!(node instanceof HTMLElement)) return;
    const tag = node.tagName;
    if (tag === "BR") return end();
    const block = /^(DIV|P|H[1-6]|LI|UL|OL|BLOCKQUOTE)$/.test(tag);
    const heading = /^H[1-6]$/.test(tag);
    if (block) end();
    if (heading) line = "# ";
    if (tag === "LI") line = "- ";
    const strong = bold || tag === "B" || tag === "STRONG" || Number(node.style.fontWeight) >= 600;
    for (const child of node.childNodes) walk(child, strong, plain || heading);
    if (block) end();
  };
  walk(root, false, false);
  return lines.join("\n");
}

function Editor(props: { onText: (marks: string) => void; clear: number }) {
  const box = useRef<HTMLDivElement>(null);
  const told = () => box.current && props.onText(noticeMarks(box.current));
  // A button keeps what is picked in the box: it acts on mouse down, before the box would lose it.
  const act = (run: () => void) => (e: Event) => {
    e.preventDefault();
    box.current?.focus();
    run();
    told();
  };
  const heading = () =>
    document.execCommand("formatBlock", false, /^h\d$/i.test(document.queryCommandValue("formatBlock")) ? "div" : "h3");
  return (
    <div class="nt-edit" key={props.clear}>
      <div class="nt-tools">
        <button type="button" onPointerDown={act(() => document.execCommand("bold"))}>
          <b>{t("加粗")}</b>
        </button>
        <button type="button" onPointerDown={act(heading)}>
          {t("小标题")}
        </button>
        <button type="button" onPointerDown={act(() => document.execCommand("insertUnorderedList"))}>
          {t("列表")}
        </button>
      </div>
      {/* biome-ignore lint/a11y/useSemanticElements: a <textarea> holds no bold, heading or list */}
      <div
        ref={box}
        class="nt-box"
        contentEditable
        role="textbox"
        aria-multiline="true"
        aria-label={t("详情")}
        tabIndex={0}
        onInput={told}
        // What is pasted comes as its words alone, never with the page's markup it was copied from.
        onPaste={(e) => {
          e.preventDefault();
          document.execCommand("insertText", false, e.clipboardData?.getData("text/plain") ?? "");
        }}
      />
    </div>
  );
}

function Form(props: { base: string; info: AdminNotices; onSent: () => void }) {
  const soon = toLocal(new Date(Date.now() + NOTICE_SHOW_DAYS * 86_400_000), props.info.timeZone);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [pictures, setPictures] = useState<string[]>([]);
  const [untilDate, setUntilDate] = useState(soon.date);
  const [untilTime, setUntilTime] = useState("22:00");
  const [push, setPush] = useState(true);
  const [cleared, setCleared] = useState(0);
  const [sent, setSent] = useState(false);
  const { busy, error, run } = useAction();
  const length = titleLength(title);
  async function pick(e: Event) {
    const input = e.target as HTMLInputElement;
    const files = [...(input.files ?? [])].slice(0, NOTICE_PICTURES_MAX - pictures.length);
    input.value = "";
    const more = await run(() => Promise.all(files.map(shrinkPhoto)));
    if (more) setPictures((now) => [...now, ...more].slice(0, NOTICE_PICTURES_MAX));
  }
  async function send() {
    setSent(false);
    const ok = await run(() =>
      api<NoticeSent>(`${props.base}/notices`, { title, body, pictures, untilDate, untilTime, push }),
    );
    if (!ok) return;
    setTitle("");
    setBody("");
    setPictures([]);
    setCleared((n) => n + 1);
    setSent(true);
    props.onSent();
  }
  return (
    <>
      <Card>
        <label class="field">
          <span>
            {t("标题")}
            <small class={length > NOTICE_TITLE_MAX ? "nt-count over" : "nt-count"}>
              {length} / {NOTICE_TITLE_MAX}
            </small>
          </span>
          <input type="text" value={title} onInput={(e) => setTitle((e.target as HTMLInputElement).value)} />
        </label>
        <div class="field">
          <span>{t("详情")}</span>
          <Editor onText={setBody} clear={cleared} />
        </div>
        {props.info.pictures && (
          <div class="field">
            <span>{t("附图")}</span>
            <div class="nt-add">
              {pictures.map((p, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: pictures are only added at the end or taken out
                <span key={i} class="nt-thumb">
                  <img src={`data:image/jpeg;base64,${p}`} alt="" />
                  <button
                    type="button"
                    aria-label={t("去掉这张图片")}
                    onClick={() => setPictures((now) => now.filter((_, j) => j !== i))}
                  >
                    ✕
                  </button>
                </span>
              ))}
              {pictures.length < NOTICE_PICTURES_MAX && (
                <label class={busy ? "nt-plus disabled" : "nt-plus"} aria-label={t("添加图片")}>
                  ＋
                  <input type="file" accept="image/*" multiple hidden disabled={busy} onChange={pick} />
                </label>
              )}
            </div>
          </div>
        )}
      </Card>
      <Card>
        <div class="opt-row">
          <span>{t("显示到")}</span>
          <span class="opt-range nt-until">
            <input
              type="date"
              class="opt-value"
              aria-label={t("日期")}
              value={untilDate}
              onInput={(e) => setUntilDate((e.target as HTMLInputElement).value)}
            />
            <input
              type="time"
              class="opt-value"
              aria-label={t("时间")}
              value={untilTime}
              onInput={(e) => setUntilTime((e.target as HTMLInputElement).value)}
            />
          </span>
        </div>
        <OptionSwitch label={t("同时发推送")} on={push} onOn={setPush} />
      </Card>
      <Oops error={error} />
      {sent && (
        <p class="muted small" role="status">
          {t("已发送")}
        </p>
      )}
      <button
        type="button"
        class="button block"
        disabled={busy || !title.trim() || !body.trim() || length > NOTICE_TITLE_MAX || body.length > NOTICE_BODY_MAX}
        onClick={send}
      >
        {t("发给 {n} 位群友", { n: props.info.members })}
      </button>
    </>
  );
}

function Sent(props: { base: string; notices: NoticeSummary[]; onChange: () => void }) {
  const { busy, error, run } = useAction();
  async function remove(n: NoticeSummary) {
    if (!(await ask(t("删除「{title}」？所有群友都不会再看到它，附图也一起删除。", { title: n.title })))) return;
    if (await run(() => api(`${props.base}/notices/${n.id}/delete`, {}))) props.onChange();
  }
  if (props.notices.length === 0) return null;
  return (
    <>
      <h2 class="sp-sec">{t("发过的通知")}</h2>
      <Card class="nt-sent">
        {props.notices.map((n) => (
          <div key={n.id} class="nt-sent-row">
            <span class="rs-x">
              <strong>{n.title}</strong>
              <small>
                {noticeBy(n)} · {noticeOnTop(n) ? t("显示中") : t("已进历史")}
              </small>
            </span>
            <button type="button" class="button secondary danger" disabled={busy} onClick={() => remove(n)}>
              {t("删除")}
            </button>
          </div>
        ))}
      </Card>
      <Oops error={error} />
    </>
  );
}

/** 发群通知, a page over 管理 › 活动. */
export function NoticesPanel(props: { base: string; onClose: () => void }) {
  const [found, reload] = useApi<AdminNotices>(`${props.base}/notices`);
  return (
    <Panel title={t("发群通知")} label={t("发群通知")} onClose={props.onClose}>
      <Load result={found}>
        {(info) => (
          <>
            <Form base={props.base} info={info} onSent={reload} />
            <Sent base={props.base} notices={info.notices} onChange={reload} />
          </>
        )}
      </Load>
    </Panel>
  );
}
