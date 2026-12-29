import { useEffect, useState } from "preact/hooks";
import { api } from "../../api";
import { useAction } from "../../components";
import { t } from "../../lang";

const MAX = 1000;

/**
 * What this device says of itself, in the words of the 设备信息 page (public/device.js, which that page
 * and this form share: one list). Loaded when the form opens; a browser that can't load it still says
 * what it calls itself.
 */
function useDeviceInfo(): string {
  const [info, setInfo] = useState("");
  useEffect(() => {
    const read = () => (window as { deviceInfo?: () => string }).deviceInfo?.() ?? "";
    const plain = () => setInfo(read() || `User-Agent: ${navigator.userAgent}`);
    if (read()) return plain();
    const script = document.createElement("script");
    script.src = "/device.js";
    script.onload = plain;
    script.onerror = plain;
    document.head.append(script);
  }, []);
  return info;
}

/**
 * 问题反馈 under 我的 (Ke Li 2026-12-29): what went wrong, sent by email to the site maintainer and kept
 * nowhere on the website (src/worker/feedback.ts). The device's own words go along only while the switch
 * is on, and are all on the page before anything is sent. The same form on the web and in the app.
 */
export function FeedbackForm(props: { email: string; close: () => void }) {
  const { busy, error, run } = useAction();
  const [text, setText] = useState("");
  const [withDevice, setWithDevice] = useState(true);
  const [sent, setSent] = useState(false);
  const device = useDeviceInfo();
  if (sent)
    return (
      <section class="card">
        <p>{t("已经发出去了，谢谢。网站维护者会通过邮件回复你。")}</p>
        <button class="button secondary" type="button" onClick={props.close}>
          {t("好")}
        </button>
      </section>
    );
  return (
    <form
      class="fb-form"
      onSubmit={async (e) => {
        e.preventDefault();
        if (await run(() => api("/api/groups/feedback", { text, device: withDevice ? device : "" }))) setSent(true);
      }}
    >
      <section class="card">
        <label class="field">
          <span>{t("哪里有问题？")}</span>
          <textarea
            value={text}
            maxLength={MAX}
            required
            rows={5}
            placeholder={t("比如哪一页、点了什么、看到了什么")}
            onInput={(e) => setText(e.currentTarget.value)}
          />
        </label>
        <p class="muted small">
          {t("发给网站维护者，不发给群主。会带上你的名字和邮箱 {email}，方便回复你。网站不保存反馈的内容。", {
            email: props.email,
          })}
        </p>
      </section>
      <section class="card">
        <div class="board-opts">
          <label class="board-opt">
            <strong>{t("附上设备信息")}</strong>
            <input
              type="checkbox"
              role="switch"
              aria-checked={withDevice}
              checked={withDevice}
              onChange={(e) => setWithDevice(e.currentTarget.checked)}
            />
          </label>
        </div>
        {withDevice && <pre class="fb-device">{device}</pre>}
        <p class="muted small">
          {withDevice
            ? t("上面就是会一起发出去的全部内容，只说明你的手机和浏览器是哪一种，帮我们找出问题。")
            : t("不附设备信息，只发你写的内容。")}
        </p>
      </section>
      {error && <p class="error">{error}</p>}
      <button type="submit" class="button block" disabled={busy || !text.trim()}>
        {t("发送")}
      </button>
    </form>
  );
}
