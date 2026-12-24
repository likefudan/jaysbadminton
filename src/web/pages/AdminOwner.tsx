import { useState } from "preact/hooks";
import { api } from "../api";
import { ask } from "../ask";
import { Card, Load, useAction } from "../components";
import { refreshAll, useApi } from "../hooks";
import { fmtInstant, t } from "../i18n";
import { OwnerSecret } from "./AdminPin";

/*
 * 更换群主 (Ke Li 2026-12-24): the Owner asks one of the admins, with the 安全 PIN, and nothing changes
 * until that admin accepts on their own 设置 page. The Owner is an admin from then on.
 */

interface View {
  admins: { id: string; name: string }[];
  offer: { to: { id: string; name: string }; at: string; until: string } | null;
}

/** The Owner's card, under 账号与安全. */
export function OwnerHandCard(props: { base: string }) {
  const [result, reload] = useApi<View>(`${props.base}/owner-change`);
  return (
    <Card title={t("把群交给别人")}>
      <Load result={result}>{(v) => <Hand base={props.base} view={v} reload={reload} />}</Load>
    </Card>
  );
}

function Hand(props: { base: string; view: View; reload: () => void }) {
  const [open, setOpen] = useState(false);
  const [to, setTo] = useState(props.view.admins[0]?.id ?? "");
  const [password, setPassword] = useState("");
  const { busy, error, run } = useAction();
  const { admins, offer } = props.view;
  const name = admins.find((a) => a.id === to)?.name ?? "";
  async function send(e: Event) {
    e.preventDefault();
    if (!(await run(() => api(`${props.base}/owner-change/offer`, { to, password })))) return;
    setOpen(false);
    setPassword("");
    props.reload();
  }
  async function withdraw() {
    if (await run(() => api(`${props.base}/owner-change/withdraw`, {}))) props.reload();
  }
  if (offer)
    return (
      <>
        <p>{t("已经请 {name} 来当群主，等对方接受。", { name: offer.to.name })}</p>
        <p class="muted small">
          {t("对方接受之前什么都不会变。邀请到 {until} 为止。", { until: fmtInstant(offer.until) })}
        </p>
        {error && <p class="error">{error}</p>}
        <button type="button" class="button secondary block" disabled={busy} onClick={withdraw}>
          {t("撤回邀请")}
        </button>
      </>
    );
  if (!open)
    return (
      <>
        <p class="muted">{t("不再管这个群的时候，可以请一位管理员来当群主。对方接受以后才生效，你会变成管理员。")}</p>
        {admins.length === 0 ? (
          <p class="muted small">{t("群只能交给一位管理员。请先在「成员」里把接手的人设为管理员。")}</p>
        ) : (
          <button type="button" class="button secondary block" onClick={() => setOpen(true)}>
            {t("选一位管理员")}
          </button>
        )}
      </>
    );
  return (
    <form onSubmit={send}>
      <label class="field">
        <span>{t("交给谁")}</span>
        <select value={to} onChange={(e) => setTo((e.target as HTMLSelectElement).value)}>
          {admins.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </label>
      <ul class="muted small">
        <li>{t("{name} 接受以后才生效，在那之前你可以撤回。", { name })}</li>
        <li>{t("你会变成管理员：你负责的活动、你收的钱、你的收款设置和 Telegram 都不变。")}</li>
        <li>{t("任命管理员、改时区、清空数据、永久删除这些只有群主能做的事，以后由 {name} 来做。", { name })}</li>
        <li>{t("现在的安全 PIN 会作废，{name} 要设一个新的。", { name })}</li>
      </ul>
      <OwnerSecret base={props.base} value={password} onInput={setPassword} />
      {error && <p class="error">{error}</p>}
      <button type="submit" class="button block" disabled={busy || !to || !password}>
        {t("请 {name} 来当群主", { name })}
      </button>
      <button type="button" class="button secondary block" onClick={() => setOpen(false)}>
        {t("取消")}
      </button>
    </form>
  );
}

/** On the 设置 page of the admin who is asked: accept, or not. */
export function OwnerOfferCard(props: { base: string; offer: { from: string; until: string } }) {
  const { busy, error, run } = useAction();
  const { from, until } = props.offer;
  async function accept() {
    if (!(await ask(t("接受以后，你就是这个群的群主，{from} 变成管理员。确定接受？", { from })))) return;
    if (!(await run(() => api(`${props.base}/owner-change/accept`, {})))) return;
    // The Owner's pages are other pages: start over on them.
    window.location.reload();
  }
  async function decline() {
    if (await run(() => api(`${props.base}/owner-change/decline`, {}))) refreshAll();
  }
  return (
    <Card title={t("{from} 想请你来当群主", { from })}>
      <ul class="muted small">
        <li>{t("接受以后你就是群主：任命管理员、改时区、清空数据、永久删除这些只有群主能做的事由你来做。")}</li>
        <li>{t("{from} 会变成管理员，{from} 负责的活动和收的钱不变。", { from })}</li>
        <li>{t("你的活动、收款设置和 Telegram 都不变。")}</li>
        <li>{t("原来的安全 PIN 会作废，接受后请在「账号与安全」里设一个新的。")}</li>
      </ul>
      <p class="muted small">{t("你不接受，什么都不会变。邀请到 {until} 为止。", { until: fmtInstant(until) })}</p>
      {error && <p class="error">{error}</p>}
      <button type="button" class="button block" disabled={busy} onClick={accept}>
        {t("接受，当群主")}
      </button>
      <button type="button" class="button secondary block" disabled={busy} onClick={decline}>
        {t("不接受")}
      </button>
    </Card>
  );
}
