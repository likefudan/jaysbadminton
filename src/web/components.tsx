import { useAskPicture } from "./askPicture";
import { appWidgets } from "./native";
import type { AccessibleInputHTMLAttributes, ComponentChildren, HTMLInputTypeAttribute } from "preact";
import { useEffect, useState } from "preact/hooks";
import type { Loaded } from "./hooks";
import { fmtInstant, t, tm } from "./i18n";
import { type PageProps, SportPage } from "./SportShell";
import { WidgetFeed } from "./WidgetFeed";
import { Oops } from "./ui/Oops";

/** Every page, in its shell (SportShell.tsx). */
export function Page(props: PageProps) {
  // A sign-in that knows no picture gets it from Google once (askPicture.ts).
  useAskPicture();
  return (
    <>
      {appWidgets() && <WidgetFeed />}
      <SportPage {...props} />
    </>
  );
}

export function Card(props: { title?: string; class?: string; children: ComponentChildren }) {
  return (
    <section class={props.class ? `card ${props.class}` : "card"}>
      {props.title && <h2>{props.title}</h2>}
      {props.children}
    </section>
  );
}

/** A heading above a group of cards, with an optional link on the right. */
export function SectionTitle(props: { children: ComponentChildren; more?: ComponentChildren }) {
  return (
    <h2 class="section-title">
      <span>{props.children}</span>
      {props.more}
    </h2>
  );
}

export function Empty(props: { children: ComponentChildren }) {
  return <p class="empty">{props.children}</p>;
}

export function Load<T>(props: { result: Loaded<T>; children: (data: T) => ComponentChildren }) {
  const r = props.result;
  if (r.state === "loading")
    // Grey shapes of what is coming, as apps show; the words stay for screen readers.
    return (
      <div class="sp-skel" role="status" aria-label={t("加载中…")}>
        <i />
        <i />
        <i />
      </div>
    );
  if (r.state === "error") return <Oops error={r.message} />;
  return <>{props.children(r.data)}</>;
}

/** The number typed in a box. An empty box is none (NaN, which the server refuses), not the 0 Number("") gives. */
export const typedNumber = (v: string) => (v.trim() === "" ? Number.NaN : Number(v));

export function Field(props: {
  label: string;
  value: string;
  onInput: (v: string) => void;
  type?: HTMLInputTypeAttribute;
  hint?: string;
  /** Shown under the box in red as they type, in place of the hint. */
  error?: string | null;
  autocomplete?: string;
  /** Typed exactly as is (usernames, passwords): no capital first letter or autocorrect on phones. */
  verbatim?: boolean;
}) {
  const verbatim = props.verbatim ? ({ autocapitalize: "none", autocorrect: "off", spellcheck: false } as const) : {};
  return (
    <label class="field">
      <span>{props.label}</span>
      <input
        // Preact 11 types <input> as a union keyed on `type`, which a variable `type` can't satisfy.
        {...({ type: props.type ?? "text" } as AccessibleInputHTMLAttributes)}
        value={props.value}
        autocomplete={props.autocomplete}
        {...verbatim}
        onInput={(e) => props.onInput((e.target as HTMLInputElement).value)}
      />
      {props.error ? (
        <small class="error">{props.error}</small>
      ) : (
        props.hint && <small class="muted">{props.hint}</small>
      )}
    </label>
  );
}

/** Runs an async action with a busy flag and a user-facing error message. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function run<T>(fn: () => Promise<T>): Promise<T | undefined> {
    setBusy(true);
    setError("");
    try {
      return await fn();
    } catch (e) {
      setError((e as Error).message);
      return undefined;
    } finally {
      setBusy(false);
    }
  }
  return { busy, error: tm(error), run, setError };
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // WeChat's browser often blocks the clipboard API; fall back to a selected textarea.
    const ta = document.createElement("textarea");
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  }
}

export function CopyButton(props: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      class="button secondary"
      type="button"
      onClick={async () => {
        if (await copyText(props.text)) {
          setDone(true);
          setTimeout(() => setDone(false), 2000);
        }
      }}
    >
      {done ? t("已复制") : (props.label ?? t("复制"))}
    </button>
  );
}

/** A link plus its QR code, for sending to someone over WeChat. */
export function LinkCard(props: { title: string; link: string; note?: string }) {
  const [qr, setQr] = useState("");
  useEffect(() => {
    // Loaded on demand: only the admin pages show QR codes.
    import("qrcode")
      .then((QRCode) => QRCode.toDataURL(props.link, { width: 480, margin: 1 }))
      .then(setQr, () => setQr(""));
  }, [props.link]);
  return (
    <div class="linkcard">
      <strong>{props.title}</strong>
      {props.note && <p class="muted">{props.note}</p>}
      {qr && <img class="qr" src={qr} alt={t("二维码")} />}
      <p class="muted small">{t("长按二维码可保存图片")}</p>
      <code class="link">{props.link}</code>
      <CopyButton text={props.link} label={t("复制链接")} />
    </div>
  );
}

/** 操作记录: when, who, and what they did. */
export const AuditLines = (props: { entries: { id: number; at: string; actor: string; detail: string }[] }) => (
  <ul class="audit">
    {props.entries.map((a) => (
      <li key={a.id}>
        <small class="muted">
          {fmtInstant(a.at)} · {a.actor}
        </small>
        <div>{a.detail}</div>
      </li>
    ))}
  </ul>
);
