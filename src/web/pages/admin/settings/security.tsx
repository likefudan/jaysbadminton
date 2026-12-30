import { SubPage } from "./common";
import { useState } from "preact/hooks";
import { BASE, go, herePath } from "../../../base";
import { checkPassword } from "../../../../shared/rules";
import type { LinkResponse, RevokeImpact } from "../../../../shared/types";
import { Together } from "../../../Together";
import { api } from "../../../api";
import { Card, Field, LinkCard, Load, useAction } from "../../../components";
import { OwnerSecret, SetPin, useOwnerSecret } from "../../AdminPin";
import { OwnerHandCard } from "../../AdminOwner";
import { revokeSummary } from "../../../organizers";
import { refreshAll, useApi } from "../../../hooks";
import { t, tk, tx } from "../../../i18n";
import { ask } from "../../../ask";

/**
 * 账号与安全 (Owner only). After 重新生成管理链接 the old link is dead, so the way back opens 设置 on
 * the new one instead of reloading with the old.
 */
export function SecurityPage(props: { base: string; viaGoogle: boolean; back: () => void }) {
  const [newPath, setNewPath] = useState("");
  const secret = useOwnerSecret();
  return (
    <SubPage title={t("账号与安全")} back={newPath ? () => go(`${newPath}?tab=settings`) : props.back}>
      <Together
        paths={[
          "/api/auth/session",
          `${props.base}/settings/google`,
          ...(secret.inGroup ? [`${props.base}/owner-change`] : []),
        ]}
      >
        <GoogleAdminCard base={props.base} viaGoogle={props.viaGoogle} />
        {secret.inGroup ? <PinCard base={props.base} /> : <PasswordCard base={props.base} />}
        {secret.inGroup && <OwnerHandCard base={props.base} />}
        <AdminLinkCard base={props.base} onRotated={setNewPath} />
        <ResetAll base={props.base} />
      </Together>
    </SubPage>
  );
}

/**
 * 安全 PIN, in a group on the website of all groups: whether there is one, and setting it, the first time
 * or anew, with a code sent to the Owner's email. No box for the old one: the code is what proves who asks.
 */
export function PinCard(props: { base: string }) {
  const secret = useOwnerSecret();
  const [setting, setSetting] = useState(false);
  const [done, setDone] = useState(false);
  const pin = done ? "set" : secret.pin;
  return (
    <Card title={t("安全 PIN")}>
      <p class="muted">
        {t("6 位数字，只在改收款账户、永久删除这类危险操作时用来确认是你本人。它不是登录密码：进这个群用你的账号。")}
      </p>
      {setting ? (
        <SetPin
          base={props.base}
          first={pin === "none"}
          back={() => setSetting(false)}
          onDone={() => {
            setDone(true);
            setSetting(false);
            refreshAll();
          }}
        />
      ) : (
        <>
          <p>
            {done
              ? t("PIN 设好了。")
              : pin === "set"
                ? t("已经设置。")
                : pin === "none"
                  ? t("还没有设置。")
                  : t("这个群还在用搬来之前的群主密码做确认。设了 PIN 之后，就只用 PIN。")}
          </p>
          <button type="button" class="button secondary block" onClick={() => setSetting(true)}>
            {pin === "set" ? t("重设 PIN") : t("设置 PIN")}
          </button>
        </>
      )}
    </Card>
  );
}

export function PasswordCard(props: { base: string }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const pw = useAction();
  const [forgot, setForgot] = useState(false);
  async function changePassword(e: Event) {
    e.preventDefault();
    const err = checkPassword(next) ?? (next !== again ? t("两次输入的新密码不一致") : null);
    if (err) return pw.setError(err);
    if (await pw.run(() => api(`${props.base}/settings/password`, { current, next }))) location.reload();
  }
  if (forgot) return <ForgotPassword base={props.base} back={() => setForgot(false)} />;
  return (
    <Card title={t("修改群主密码")}>
      <form onSubmit={changePassword}>
        <Field
          label={t("当前密码")}
          type="password"
          value={current}
          onInput={setCurrent}
          autocomplete="current-password"
        />
        <Field label={t("新密码")} type="password" value={next} onInput={setNext} autocomplete="new-password" />
        <Field
          label={t("再输一次新密码")}
          type="password"
          value={again}
          onInput={setAgain}
          autocomplete="new-password"
        />
        {pw.error && <p class="error">{pw.error}</p>}
        <button type="submit" class="button block" disabled={pw.busy}>
          {t("保存新密码")}
        </button>
        <p class="muted small">
          {BASE
            ? t("修改后所有设备都会退出登录。")
            : t("修改后所有设备都会退出登录。忘记密码时，改 GitHub 里的 ADMIN_PASSWORD 并重新部署即可重置。")}
        </p>
      </form>
      {BASE && (
        <button type="button" class="link-button" onClick={() => setForgot(true)}>
          {t("忘记当前密码")}
        </button>
      )}
    </Card>
  );
}

/** A group under /g/: the Owner's inbox stands in for the password they forgot (src/worker/passwordReset.ts). */
export function ForgotPassword(props: { base: string; back: () => void }) {
  const [sentTo, setSentTo] = useState("");
  const [code, setCode] = useState("");
  const [next, setNext] = useState("");
  const { busy, error, run, setError } = useAction();
  async function send() {
    const r = await run(() => api<{ sentTo: string }>(`${props.base}/settings/password/code`, {}));
    if (r) setSentTo(r.sentTo);
  }
  async function save(e: Event) {
    e.preventDefault();
    const err = checkPassword(next);
    if (err) return setError(err);
    if (await run(() => api(`${props.base}/settings/password/reset`, { code, next }))) location.reload();
  }
  return (
    <Card title={t("重设群主密码")}>
      {sentTo ? (
        <form onSubmit={save}>
          <p class="muted">{t("验证码已发到 {email}，15 分钟内有效。没收到的话看一下垃圾邮件。", { email: sentTo })}</p>
          <Field label={t("验证码")} value={code} onInput={setCode} verbatim autocomplete="one-time-code" />
          <Field label={t("新密码")} type="password" value={next} onInput={setNext} autocomplete="new-password" />
          {error && <p class="error">{error}</p>}
          <button type="submit" class="button block" disabled={busy || !code.trim()}>
            {t("保存新密码")}
          </button>
          <button type="button" class="link-button" disabled={busy} onClick={send}>
            {t("重新发送验证码")}
          </button>
        </form>
      ) : (
        <>
          <p class="muted">{t("我们会把验证码发到你登录用的邮箱，用它设一个新密码。")}</p>
          {error && <p class="error">{error}</p>}
          <button type="button" class="button block" disabled={busy} onClick={send}>
            {t("发送验证码")}
          </button>
        </>
      )}
      <button type="button" class="link-button" disabled={busy} onClick={props.back}>
        {t("返回")}
      </button>
    </Card>
  );
}

export function AdminLinkCard(props: { base: string; onRotated: (path: string) => void }) {
  const [newAdmin, setNewAdmin] = useState("");
  const link = useAction();
  async function rotate() {
    if (!(await ask(t("重新生成后，当前管理链接立即失效。继续吗？")))) return;
    const r = await link.run(() => api<LinkResponse>(`${props.base}/settings/rotate-admin`, {}));
    if (r) {
      setNewAdmin(r.link);
      props.onRotated(new URL(r.link).pathname);
    }
  }
  return (
    <Card title={t("管理链接")}>
      {newAdmin ? (
        <>
          <LinkCard title={t("新的管理链接")} link={newAdmin} note={t("旧链接已失效，请收藏新链接。")} />
          <a class="button block" href={new URL(newAdmin).pathname}>
            {t("打开新链接")}
          </a>
        </>
      ) : (
        <>
          {link.error && <p class="error">{link.error}</p>}
          <button type="button" class="button secondary block" disabled={link.busy} onClick={rotate}>
            {t("重新生成管理链接")}
          </button>
        </>
      )}
    </Card>
  );
}

/** 不再当组织者: the same as being revoked, by oneself; afterwards the admin page is closed to them. */
export function RetireCard(props: { base: string; title?: string }) {
  const title = t(props.title ?? tk("组织者"));
  const { busy, error, run } = useAction();
  async function retire() {
    const preview = await run(() => api<{ events: RevokeImpact[] }>(`${props.base}/organizer/retire`));
    if (!preview) return;
    if (
      !(await ask(
        t("确定不再当{title}？{revokeSummary}\n\n之后你就进不了管理页了，想再当{title}要请群主重新任命。", {
          title,
          revokeSummary: revokeSummary(preview.events, true),
        }),
      ))
    )
      return;
    if (await run(() => api(`${props.base}/organizer/retire`, {}))) go("/me");
  }
  return (
    <Card title={t("不再当{title}", { title })}>
      <p class="muted small">{t("你负责的活动会交给群主。已经结算的活动，成员的钱仍然付到你的账户，直到收齐。")}</p>
      {error && <p class="error">{error}</p>}
      <button type="button" class="button danger block" disabled={busy} onClick={retire}>
        {t("不再当{title}", { title })}
      </button>
    </Card>
  );
}

// The server checks this exact phrase, so it stays Chinese in every language.
export const RESET_PHRASE = tk("清空所有数据");

/** Wipes the site back to first-time setup; asks twice, then for the phrase and the password. */
export function ResetAll(props: { base: string }) {
  const secret = useOwnerSecret();
  const [open, setOpen] = useState(false);
  const [phrase, setPhrase] = useState("");
  const [password, setPassword] = useState("");
  const { busy, error, run } = useAction();

  async function start() {
    if (await ask(t("清空后，所有成员、活动、报名、付款记录和设置都会被删除，网站回到初次设置状态。确定要继续吗？")))
      setOpen(true);
  }
  async function submit(e: Event) {
    e.preventDefault();
    if (!(await ask(t("最后确认：真的清空所有数据？")))) return;
    if (await run(() => api(`${props.base}/settings/reset`, { confirm: phrase, password }))) go("/admin");
  }

  return (
    <Card title={t("危险操作")}>
      {!open ? (
        <>
          <p class="muted small">
            {secret.pin
              ? t("把这个群清空成刚建好的样子：只留下你这位群主、群名、颜色和安全 PIN。")
              : t("把网站重置成全新状态。只保留群主密码，清空后用它在 /admin 重新做初次设置。")}
          </p>
          <button type="button" class="button danger block" onClick={start}>
            {t("清空所有数据")}
          </button>
        </>
      ) : (
        <form onSubmit={submit}>
          <p class="error">{t("所有成员、活动、报名、付款记录、设置都会被删除，管理链接和所有成员链接都会失效。")}</p>
          <Field label={t("请输入「{phrase}」", { phrase: RESET_PHRASE })} value={phrase} onInput={setPhrase} />
          <OwnerSecret base={props.base} value={password} onInput={setPassword} />
          {error && <p class="error">{error}</p>}
          <button type="submit" class="button danger block" disabled={busy || phrase !== RESET_PHRASE || !password}>
            {t("确认清空")}
          </button>
          <button class="button secondary block" type="button" onClick={() => setOpen(false)}>
            {t("取消")}
          </button>
        </form>
      )}
    </Card>
  );
}

/**
 * 用 Google 登录管理页: binds the Google account signed in on this browser to the Owner. One account
 * is one person, so an account that already belongs to a member can't be bound.
 */
export function GoogleAdminCard(props: { base: string; viaGoogle: boolean }) {
  type State = { bound: string | null; current: { email: string; holder: string | null; isOwner: boolean } | null };
  const [res, reload] = useApi<State>(`${props.base}/settings/google`);
  const { busy, error, run } = useAction();
  const signIn = () => go(`/api/auth/google?next=${encodeURIComponent(`${herePath()}?tab=settings&sub=security`)}`);
  async function bind() {
    if (await run(() => api(`${props.base}/settings/google/bind`, {}))) reload();
  }
  async function unbind() {
    if (!(await ask(t("解除后不能再用这个 Google 账号进入管理页（管理链接和密码照常可用）。继续吗？")))) return;
    if (!(await run(() => api(`${props.base}/settings/google/unbind`, {})))) return;
    if (props.viaGoogle) go("/admin");
    else reload();
  }
  return (
    <Card title={t("用 Google 登录管理页")}>
      <Load result={res}>
        {(g) =>
          g.bound !== null ? (
            <>
              <p>
                {tx("已绑定 {strong}。用这个账号登录后，在首页或 /admin 就能直接进入管理页，不用链接和密码。", {
                  strong: <strong>{g.bound || t("Google 账号")}</strong>,
                })}
              </p>
              {error && <p class="error">{error}</p>}
              <button type="button" class="button secondary block" disabled={busy} onClick={unbind}>
                {t("解除绑定")}
              </button>
            </>
          ) : (
            <>
              <p class="muted">
                {t("绑定一个 Google 账号（只能一个），以后用它登录就能直接进入管理页。管理链接和密码仍然可用。")}
              </p>
              {g.current?.holder ? (
                <p class="error">
                  {tx("当前登录的 {x} 已经属于成员「{x2}」，一个 Google 账号只能对应一个人。请换一个账号。", {
                    x: g.current.email,
                    x2: g.current.holder,
                  })}
                </p>
              ) : g.current ? (
                <p>{t("当前浏览器登录的 Google 账号：{email}", { email: g.current.email })}</p>
              ) : null}
              {error && <p class="error">{error}</p>}
              {g.current && !g.current.holder ? (
                <button type="button" class="button block" disabled={busy} onClick={bind}>
                  {tx("绑定 {x}", { x: g.current.email })}
                </button>
              ) : (
                <button type="button" class="button secondary block" onClick={signIn}>
                  {g.current ? t("换一个 Google 账号") : t("先登录 Google")}
                </button>
              )}
              <p class="muted small">{t("请给这个 Google 账号开启两步验证：绑定后它就是进入管理页的钥匙。")}</p>
            </>
          )
        }
      </Load>
    </Card>
  );
}
