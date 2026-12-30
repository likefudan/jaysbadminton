import { useEffect, useState } from "preact/hooks";
import { api } from "../../api";
import { useAction } from "../../components";
import { t } from "../../lang";
import { shrinkPhoto } from "../../photo";

const MAX = 1000;
/** As the server takes them (FEEDBACK_SHOTS in src/worker/feedback.ts). */
const SHOTS = 4;

/**
 * What this device says of itself, in the words of the 设备信息 page (public/device.js, which that page
 * and this form share: one list). Loaded when the form opens; a browser that can't load it still says
 * what it calls itself.
 */
function useDeviceInfo(): string {
  const [info, setInfo] = useState("");
  useEffect(() => {
    // The app tells its version a moment later: then the words come once more.
    const read = () =>
      (window as { deviceInfo?: (again?: (more: string) => void) => string }).deviceInfo?.(setInfo) ?? "";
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
  // Screenshots, if they add any: shrunk here, sent with the email, kept nowhere (Ke Li 2026-12-30).
  const [shots, setShots] = useState<string[]>([]);
  const [shotError, setShotError] = useState(false);
  async function pick(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const files = [...(input.files ?? [])];
    input.value = "";
    setShotError(false);
    // Each as it is read; what is over the few an email takes is left out.
    for (const file of files) {
      try {
        const shot = await shrinkPhoto(file);
        setShots((had) => (had.length < SHOTS ? [...had, shot] : had));
      } catch {
        setShotError(true);
      }
    }
  }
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
        if (
          await run(() => api("/api/groups/feedback", { text, device: withDevice ? device : "", screenshots: shots }))
        )
          setSent(true);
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
          {t("发给网站维护者，会附上你的名字。回复会寄到你登录的邮箱 {email}。", {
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
        {/* Few small words (Ke Li 2026-12-30): off, the switch says it all. */}
        {withDevice && <p class="muted small">{t("发出去的就是上面这些。")}</p>}
      </section>
      <section class="card">
        <div class="fb-shot">
          <strong>
            {t("截图")}
            <small>{t("可选")}</small>
          </strong>
          {shots.length < SHOTS && (
            <label class="button secondary">
              <input type="file" accept="image/*" multiple onChange={pick} />
              {t("添加截图")}
            </label>
          )}
        </div>
        {shots.length > 0 && (
          <ul class="fb-shots">
            {shots.map((shot, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: a few pictures, told apart by their place
              <li key={i}>
                <img src={`data:image/jpeg;base64,${shot}`} alt={t("截图 {n}", { n: i + 1 })} />
                <button
                  type="button"
                  aria-label={t("去掉截图 {n}", { n: i + 1 })}
                  onClick={() => setShots(shots.filter((_, at) => at !== i))}
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
        )}
        {shotError && <p class="error">{t("这张图片读不出来，请换一张。")}</p>}
        <p class="muted small">{t("最多 {n} 张，作为邮件附件发给网站维护者，网站不保存。", { n: SHOTS })}</p>
      </section>
      {error && <p class="error">{error}</p>}
      <button type="submit" class="button block" disabled={busy || !text.trim()}>
        {t("发送")}
      </button>
    </form>
  );
}
