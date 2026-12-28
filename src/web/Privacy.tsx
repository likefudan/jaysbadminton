import { useEffect, useState } from "preact/hooks";
import { go } from "./base";
import { api } from "./api";
import { SectionTitle, SettingRow, useAction } from "./components";
import { t } from "./i18n";
import { MyBoardsCard } from "./MyBoards";
import { forgetOfflineData } from "./offline";
import { Panel } from "./Panel";
import { ask } from "./ask";
import { endSignIn } from "./GoogleAccount";
import { besideRally } from "./site";

/**
 * 设置 › 隐私 (Ke Li 2026-11-21): a page of its own for what decides what others see of them and
 * what the site keeps: 参加的排行榜, then 隐私政策 and 删除账号. Privacy switches added later go here.
 * 「我的上榜设置 ›」 under the boards opens it straight away (startOpen).
 */
export function PrivacyRow(props: {
  base: string;
  active: boolean;
  startOpen?: boolean;
  onChange?: () => void;
  /**
   * A group's 我的 beside Rally holds only what is this group's (Ke Li 2026-12-28): the boards, one's
   * data here and a report are rows of their own, and 隐私政策 is read on Rally's 我的.
   */
  apart?: boolean;
}) {
  const [open, setOpen] = useState(false);
  // Opened after 设置 has mounted, so its panel goes on top of 设置's rather than under it.
  useEffect(() => {
    if (props.startOpen) setOpen(true);
  }, []);
  const remove = (close: () => void) => (
    <DeleteAccountForm
      what={
        t(
          "删除后，你的登录、名字、头像、邮箱、昵称、卡路里、点赞和自付费用记录都会删掉，不能恢复。以前活动的名单和账单会留着，但只显示为「已删除成员」。以后想回来，要重新申请加入。",
        ) + (besideRally() ? t("这里只删除你在这个群里的资料；要删除整个账号，请到 Rally约球「我的」›「账号」。") : "")
      }
      remove={() => api(`${props.base}/account/delete`, { confirm: true })}
      signOut={() => endSignIn()}
      after={() => go("/")}
      close={close}
    />
  );
  if (props.apart)
    return (
      <>
        {props.active && <SettingRow label={t("参加哪些排行榜")} onClick={() => setOpen(true)} />}
        <SettingRow label={t("删除我在这个群的资料")} panel={remove} />
        <SettingRow label={t("举报不当内容")} panel={(close) => <ReportForm base={props.base} close={close} />} />
        {open && props.active && (
          <Panel title={t("参加哪些排行榜")} label={t("参加哪些排行榜")} onClose={() => setOpen(false)}>
            <MyBoardsCard base={props.base} onChange={props.onChange} />
          </Panel>
        )}
      </>
    );
  return (
    <>
      <SettingRow icon={<LockIcon />} label={t("隐私")} onClick={() => setOpen(true)} />
      {open && (
        <Panel title={t("隐私")} label={t("隐私")} onClose={() => setOpen(false)}>
          {props.active && (
            <>
              <SectionTitle>{t("参加的排行榜")}</SectionTitle>
              <MyBoardsCard base={props.base} onChange={props.onChange} />
            </>
          )}
          <SectionTitle>{t("其他")}</SectionTitle>
          <section class="card set-list">
            <SettingRow icon={<DocIcon />} label={t("隐私政策")} href="/privacy" />
            <SettingRow icon={<TrashIcon />} label={t("删除账号")} panel={remove} />
            <SettingRow
              icon={<FlagIcon />}
              label={t("举报不当内容")}
              panel={(close) => <ReportForm base={props.base} close={close} />}
            />
          </section>
        </Panel>
      )}
    </>
  );
}

/** What a report can be about; the same keys as the server's (src/worker/report.ts). */
const REPORT_ABOUT = ["member", "event", "group", "other"] as const;
const REPORT_MAX = 500;
const aboutLabel = (k: (typeof REPORT_ABOUT)[number]) =>
  ({
    member: t("成员的名字、昵称或头像"),
    event: t("活动或球场排队里的内容"),
    group: t("这个群或群主"),
    other: t("其他内容"),
  })[k];

/**
 * 举报不当内容 (Ke Li 2026-12-26): what is wrong, in a few words, sent to the group's Owner and the site
 * maintainer; about the group or its Owner, to the maintainer alone. The same form on the web and in the app.
 */
function ReportForm(props: { base: string; close: () => void }) {
  const { busy, error, run } = useAction();
  const [about, setAbout] = useState<(typeof REPORT_ABOUT)[number]>("member");
  const [text, setText] = useState("");
  const [sent, setSent] = useState(false);
  if (sent)
    return (
      <div>
        <p>{t("已经发出去了。群主和网站维护者会尽快查看处理。")}</p>
        <button class="button secondary" type="button" onClick={props.close}>
          {t("好")}
        </button>
      </div>
    );
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (await run(() => api(`${props.base}/report`, { about, text }))) setSent(true);
      }}
    >
      <p class="muted small">
        {t(
          "看到不合适的名字、头像或其他内容，可以在这里告诉群主和网站维护者，邮件里会带上你的名字。举报这个群或群主时，只发给网站维护者。",
        )}
      </p>
      <label class="field">
        <span>{t("举报的是")}</span>
        <select value={about} onChange={(e) => setAbout((e.target as HTMLSelectElement).value as typeof about)}>
          {REPORT_ABOUT.map((k) => (
            <option key={k} value={k}>
              {aboutLabel(k)}
            </option>
          ))}
        </select>
      </label>
      <label class="field">
        <span>{t("哪里不合适")}</span>
        <textarea
          value={text}
          maxLength={REPORT_MAX}
          required
          placeholder={t("比如是谁的名字或头像、哪一场活动")}
          onInput={(e) => setText((e.target as HTMLTextAreaElement).value)}
        />
      </label>
      {error && <p class="error">{error}</p>}
      <div class="inline">
        <button type="submit" class="button" disabled={busy || !text.trim()}>
          {t("发送")}
        </button>
        <button class="button secondary" type="button" onClick={props.close}>
          {t("取消")}
        </button>
      </div>
    </form>
  );
}

/**
 * 删除账号: told what goes, then asked once more before anything happens. One form for a group's own
 * 删除账号 and for the whole account's under Rally's 我的 (pages/rally/me.tsx): `what` says what goes,
 * `remove` does it, `signOut` ends the sign-in, `after` leaves the page.
 */
export function DeleteAccountForm(props: {
  what: string;
  remove: () => Promise<unknown>;
  after: () => void | Promise<void>;
  /** Ends the sign-in the deletion leaves behind: this browser's, or every device's for the whole account. */
  signOut: () => Promise<void>;
  close: () => void;
}) {
  const { busy, error, run } = useAction();
  async function remove() {
    if (!(await ask(t("确定删除账号？删除后不能恢复。")))) return;
    if (!(await run(props.remove))) return;
    try {
      await props.signOut();
    } catch {
      /* the account is gone either way */
    }
    await forgetOfflineData();
    await props.after();
  }
  return (
    <div>
      <p class="muted small">{props.what}</p>
      {error && <p class="error">{error}</p>}
      <div class="inline">
        <button type="button" class="button danger" disabled={busy} onClick={remove}>
          {t("删除账号")}
        </button>
        <button class="button secondary" type="button" onClick={props.close}>
          {t("取消")}
        </button>
      </div>
    </div>
  );
}

const TrashIcon = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
    <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6" />
  </svg>
);
const FlagIcon = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
    <path d="M6 21V4M6 4h11l-2 4 2 4H6" />
  </svg>
);
const LockIcon = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
    <rect x="5" y="11" width="14" height="9" rx="2" />
    <path d="M8 11V8a4 4 0 0 1 8 0v3" />
  </svg>
);
const DocIcon = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
    <path d="M7 3h7l4 4v14H7zM14 3v4h4M10 12h5M10 16h5" />
  </svg>
);
