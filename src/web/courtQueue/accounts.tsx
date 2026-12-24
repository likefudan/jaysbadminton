import { SEARCH_FROM, Search, SheetFrame, matches } from "./common";
import { useLayoutEffect, useRef, useState } from "preact/hooks";
import {
  courtPhase,
  QUEUE_GROUP_MAX,
  type QueueAccount,
  parseAccountList,
  type QueueInfo,
} from "../../shared/courtQueue";
import type { MyEvent } from "../../shared/types";
import { api } from "../api";
import { useAction } from "../components";
import { t } from "../i18n";
import { ask } from "../ask";

export function busyAccounts(q: QueueInfo, now: number, except: number | null): Map<string, number[]> {
  const busy = new Map<string, number[]>();
  for (const c of q.courts) {
    if (c.id === except || courtPhase(c, now).phase === "done") continue;
    for (const a of c.accounts) busy.set(a.toLowerCase(), [...(busy.get(a.toLowerCase()) ?? []), c.court]);
  }
  return busy;
}

export type AccountSort = "az" | "za" | "new";
/** 球馆账号's sort button, tapped round: A→Z, Z→A, newest added first. */
export const SORTS: Record<
  AccountSort,
  { label: () => string; compare: (a: QueueAccount, b: QueueAccount) => number }
> = {
  az: { label: () => "A→Z", compare: (a, b) => byName(a, b) },
  za: { label: () => "Z→A", compare: (a, b) => byName(b, a) },
  new: { label: () => t("最新添加"), compare: (a, b) => b.id - a.id },
};

/** The order last picked in 账号管理, which 登记球场's accounts follow too (Ke Li), kept on this phone. */
export const SORT_KEY = "cq-account-sort";
export function savedSort(): AccountSort {
  try {
    const v = localStorage.getItem(SORT_KEY);
    return v === "za" || v === "new" ? v : "az";
  } catch {
    return "az";
  }
}
export function saveSort(v: AccountSort) {
  try {
    localStorage.setItem(SORT_KEY, v);
  } catch {}
}

/**
 * Free accounts first, in the chosen order; those on a court or queued after them, by court number
 * and then the same order (Ke Li), in 账号管理 and in 登记球场 alike.
 */
export function freeFirst<A extends QueueAccount>(list: A[], inUse: Map<string, number[]>, sort: AccountSort): A[] {
  const order = SORTS[sort].compare;
  const court = (a: A) => Math.min(...(inUse.get(a.username.toLowerCase()) ?? [0]));
  const isOn = (a: A) => inUse.has(a.username.toLowerCase());
  return [
    ...list.filter((a) => !isOn(a)).sort(order),
    ...list.filter(isOn).sort((a, b) => court(a) - court(b) || order(a, b)),
  ];
}

/** Room kept under the accounts box for 保存 and the panel's bottom edge. */
export const BELOW_BOX_PX = 124;

export function PlusIcon() {
  return (
    <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true">
      <path d="M10 4v12M4 10h12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
    </svg>
  );
}

export function SortIcon() {
  return (
    <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
      <path
        d="M6 3v13M6 16l-3-3M6 16l3-3M14 17V4M14 4l-3 3M14 4l3 3"
        fill="none"
        stroke="currentColor"
        stroke-width="1.7"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
    </svg>
  );
}

/** Accounts in alphabetical order, ignoring case (Ke Li). */
export const byName = (a: { username: string }, b: { username: string }) =>
  a.username.localeCompare(b.username, "en", { sensitivity: "base" });

/**
 * The group's accounts: the picked ones in their own highlighted row on top, then all the others
 * in alphabetical order (those already on another court dimmed and marked with it), in a box that
 * scrolls when there are many.
 */
export function AccountPicker(props: {
  q: QueueInfo;
  now: number;
  except: number | null;
  picked: string[];
  /** Read off a photo without being sure of the name: marked yellow to check. */
  unsure?: string[];
  onToggle: (name: string) => void;
  /**
   * 球馆账号 listed here (设置 「列在登记球场里」): each account shows its password, and
   * 「＋ 新账号」 adds one in place through this path; the new one comes back through onAdded.
   */
  addPath?: string;
  onAdded?: (name: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const { busy: saving, error, run } = useAction();
  const busy = busyAccounts(props.q, props.now, props.except);
  const list = freeFirst(
    props.q.accounts.filter((a) => !props.picked.includes(a.username) && matches(a.username, query)),
    busy,
    savedSort(),
  );
  // The box reaches down to just above 保存, so a tall phone shows more accounts at once (Ke Li).
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () => {
      const scroller = el.closest(".panel-body");
      const top = el.getBoundingClientRect().top + (scroller?.scrollTop ?? 0);
      el.style.maxHeight = `${Math.max(212, window.innerHeight - top - BELOW_BOX_PX)}px`;
    };
    fit();
    addEventListener("resize", fit);
    return () => removeEventListener("resize", fit);
  }, []);
  const inline = props.addPath !== undefined;
  if (props.q.accounts.length === 0 && !inline) return null;
  const search = props.q.accounts.length > SEARCH_FROM && <Search value={query} onInput={setQuery} />;
  async function add() {
    const name = username.trim();
    if (!name || !(await run(() => api(props.addPath!, { username: name, password })))) return;
    setUsername("");
    setPassword("");
    setAdding(false);
    props.onAdded?.(name);
  }
  return (
    <>
      {/* Four places in one row (Ke Li, option P2); the empty ones dashed. */}
      <div class="cq-picked">
        {props.picked.map((name) => {
          const password = props.q.accounts.find((a) => a.username === name)?.password;
          return (
            <button
              type="button"
              key={name}
              class={props.unsure?.includes(name) ? "chip on cq-pick cq-unsure" : "chip on cq-pick"}
              aria-label={t("取消选择 {name}", { name })}
              onClick={() => props.onToggle(name)}
            >
              <span class="cq-pick-name">✓ {name}</span>
              <span class="cq-pick-x" aria-hidden="true">
                ✕
              </span>
              {password && <small>{password}</small>}
            </button>
          );
        })}
        {Array.from({ length: Math.max(0, QUEUE_GROUP_MAX - props.picked.length) }, (_, k) => (
          <span key={`empty-${k}`} class="cq-slot" aria-hidden="true" />
        ))}
      </div>
      {/* 「＋ 新账号」 beside the search (Ke Li, option A); opened, the row becomes 用户名 | 密码 | ＋ | ✕,
          and ✕ goes back to the search. */}
      {inline && adding ? (
        <form
          class="cq-add cq-add-x"
          onSubmit={(ev) => {
            ev.preventDefault();
            if (!saving) add();
          }}
        >
          <input
            aria-label={t("用户名")}
            placeholder={t("用户名")}
            autocomplete="off"
            autocapitalize="none"
            autocorrect="off"
            spellcheck={false}
            value={username}
            onInput={(ev) => setUsername((ev.target as HTMLInputElement).value)}
          />
          <input
            aria-label={t("密码")}
            placeholder={t("密码")}
            autocomplete="off"
            autocapitalize="none"
            autocorrect="off"
            spellcheck={false}
            value={password}
            onInput={(ev) => setPassword((ev.target as HTMLInputElement).value)}
          />
          <button type="submit" class="cq-add-plus" aria-label={t("添加")} disabled={saving || !username.trim()}>
            <PlusIcon />
          </button>
          <button type="button" class="cq-add-close" aria-label={t("关闭")} onClick={() => setAdding(false)}>
            ✕
          </button>
        </form>
      ) : inline ? (
        <div class="cq-find">
          {search}
          <button type="button" class="cq-new-btn" onClick={() => setAdding(true)}>
            {t("＋ 新账号")}
          </button>
        </div>
      ) : (
        search
      )}
      <div ref={box} class={inline ? "chips cq-chips cq-chips-pw" : "chips cq-chips"}>
        {inline && error && <p class="error">{error}</p>}
        {list.map((a) => {
          const on = busy.get(a.username.toLowerCase());
          const court = on && t("{n}号", { n: on.join("、") });
          return (
            <button
              type="button"
              key={a.id}
              class={on ? "chip cq-busy" : "chip"}
              onClick={() => props.onToggle(a.username)}
            >
              {inline ? (
                <>
                  <span>{a.username}</span>
                  <small>{[a.password, court].filter(Boolean).join(" · ")}</small>
                </>
              ) : (
                <>
                  {a.username}
                  {on && <small>{court}</small>}
                </>
              )}
            </button>
          );
        })}
        {list.length === 0 && query && <p class="muted small">{t("没有找到这个账号")}</p>}
      </div>
    </>
  );
}

/** 球馆账号's top-bar buttons (sort, 批量添加) and the state they set, shared by its panel and its tab. */
export function useAccountsBar() {
  const [sort, setSortState] = useState<AccountSort>(savedSort);
  const [batch, setBatch] = useState(false);
  const setSort = (v: AccountSort) => {
    saveSort(v);
    setSortState(v);
  };
  return { sort, setSort, batch, setBatch };
}
export type AccountsBar = ReturnType<typeof useAccountsBar>;

export function AccountsActions(props: { q: QueueInfo; bar: AccountsBar }) {
  const bar = props.bar;
  return (
    <>
      {/* Sorting sits in the top bar too, so the list starts right under the add row (Ke Li). */}
      {props.q.accounts.length > 1 && (
        <button
          type="button"
          class="cq-sort-icon"
          aria-label={t("排序：{by}", { by: SORTS[bar.sort].label() })}
          title={SORTS[bar.sort].label()}
          onClick={() => bar.setSort(bar.sort === "az" ? "za" : bar.sort === "za" ? "new" : "az")}
        >
          <SortIcon />
        </button>
      )}
      <button type="button" aria-expanded={bar.batch} onClick={() => bar.setBatch(!bar.batch)}>
        {t("批量添加")}
      </button>
    </>
  );
}

/** 球馆账号: everyone's hall accounts for this event; add your own, take off the ones you added. */
export function AccountsSheet(props: {
  base: string;
  e: MyEvent;
  q: QueueInfo;
  onClose: () => void;
  onChange: () => void;
}) {
  const bar = useAccountsBar();
  return (
    <SheetFrame
      title={t("球馆账号（{n}）", { n: props.q.accounts.length })}
      label={t("球馆账号")}
      onClose={props.onClose}
      action={<AccountsActions q={props.q} bar={bar} />}
    >
      <AccountsList base={props.base} e={props.e} q={props.q} bar={bar} onChange={props.onChange} />
    </SheetFrame>
  );
}

/** The accounts: add one, 批量添加, the list with 删除, 清空 (in the 球馆账号 panel or tab). */
export function AccountsList(props: {
  base: string;
  e: MyEvent;
  q: QueueInfo;
  bar: AccountsBar;
  onChange: () => void;
}) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const { busy, error, run } = useAction();
  const path = `${props.base}/events/${props.e.id}/queue/accounts`;
  const inUse = busyAccounts(props.q, Date.now(), null);
  // No search box (Ke Li, option S3): typing a 用户名 narrows the list, which also shows a repeat.
  const found = props.q.accounts.filter((a) => matches(a.username, username));
  const shown = freeFirst(found, inUse, props.bar.sort);
  // The list on screen follows what the card last fetched, so it updates as accounts come and go.
  async function add() {
    if (await run(() => api(path, { username, password }))) {
      setUsername("");
      setPassword("");
      props.onChange();
    }
  }
  async function remove(id: number, name: string) {
    if (!(await ask(t("删除账号 {name}？", { name })))) return;
    if (await run(() => api(`${path}/${id}/remove`, {}))) props.onChange();
  }
  async function clear() {
    if (!(await ask(t("清空这场的全部 {n} 个球馆账号？已登记的球场不受影响。", { n: props.q.accounts.length }))))
      return;
    if (await run(() => api(`${path}/clear`, {}))) props.onChange();
  }
  return (
    <>
      {/* One row (Ke Li, option F): the two boxes and ＋; 批量添加 is up in the top bar. */}
      <form
        class="cq-add"
        onSubmit={(ev) => {
          ev.preventDefault();
          if (!busy && username.trim()) add();
        }}
      >
        <input
          aria-label={t("用户名")}
          placeholder={t("用户名")}
          autocomplete="off"
          autocapitalize="none"
          autocorrect="off"
          spellcheck={false}
          value={username}
          onInput={(ev) => setUsername((ev.target as HTMLInputElement).value)}
        />
        <input
          aria-label={t("密码")}
          placeholder={t("密码")}
          autocomplete="off"
          autocapitalize="none"
          autocorrect="off"
          spellcheck={false}
          value={password}
          onInput={(ev) => setPassword((ev.target as HTMLInputElement).value)}
        />
        <button type="submit" class="cq-add-plus" aria-label={t("添加")} disabled={busy || !username.trim()}>
          <PlusIcon />
        </button>
      </form>
      {error && <p class="error">{error}</p>}
      {props.bar.batch && <BatchAdd path={`${path}/batch`} q={props.q} onDone={props.onChange} />}
      {props.q.locked && <p class="muted small">{t("来打过一次球、这场结算之后，才能看到别人填的密码。")}</p>}
      {shown.length > 0 && (
        <ul class="cq-accounts">
          {shown.map((a) => {
            const on = inUse.get(a.username.toLowerCase());
            return (
              <li key={a.id} class={on ? "on" : undefined}>
                <span class="cq-account">
                  {a.password ? `${a.username} · ${a.password}` : a.username}
                  {on && <small class="cq-on">{t("{n}号", { n: on.join("、") })}</small>}
                </span>
                <span class="muted small">
                  {t("{name} 提供", { name: a.addedBy })}
                  {(a.mine || props.e.runByMe || props.q.manage) && (
                    <button type="button" class="text-button" disabled={busy} onClick={() => remove(a.id, a.username)}>
                      {t("删除")}
                    </button>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {props.q.manage && props.q.accounts.length > 0 && (
        <button type="button" class="button danger cq-clear" disabled={busy} onClick={clear}>
          {t("清空全部账号")}
        </button>
      )}
    </>
  );
}

/**
 * 批量添加: paste a list, "Alice cat12" or numbered "1. Alice cat12", one account per line
 * ("Court …" lines and, in a numbered list, a group note above are skipped). It is read here exactly as typed, and the preview says what will be added, what is
 * already on the event and which lines couldn't be read, before anything is saved.
 */
export function BatchAdd(props: { path: string; q: QueueInfo; onDone: () => void }) {
  const [text, setText] = useState("");
  const [result, setResult] = useState<{ added: number; skipped: string[] } | null>(null);
  const { busy, error, run } = useAction();
  const { accounts, bad } = parseAccountList(text);
  const have = new Set(props.q.accounts.map((a) => a.username.toLowerCase()));
  const fresh = accounts.filter((a) => !have.has(a.username.toLowerCase()));
  const dup = accounts.filter((a) => have.has(a.username.toLowerCase()));
  async function save() {
    const r = await run(() => api<{ added: number; skipped: string[] }>(props.path, { accounts: fresh }));
    if (r) {
      setResult(r);
      setText("");
      props.onDone();
    }
  }
  return (
    <div class="cq-batch">
      <label class="field">
        <span>{t("粘贴账号列表，每行「用户名 密码」")}</span>
        <textarea
          rows={6}
          value={text}
          placeholder={"Court 1\nAlice cat12\nbob dog7"}
          autocapitalize="none"
          autocorrect="off"
          spellcheck={false}
          onInput={(ev) => {
            setText((ev.target as HTMLTextAreaElement).value);
            setResult(null);
          }}
        />
      </label>
      {text.trim() && (
        <div class="cq-batch-preview">
          <p>
            <strong>{t("会添加 {n} 个", { n: fresh.length })}</strong>
            {fresh.length > 0 && <span class="muted small"> {fresh.map((a) => a.username).join("、")}</span>}
          </p>
          {dup.length > 0 && (
            <p class="muted small">
              {t("已经有了，跳过 {n} 个：{names}", { n: dup.length, names: dup.map((a) => a.username).join("、") })}
            </p>
          )}
          {bad.length > 0 && (
            <div class="cq-unsure-note small">
              {t("这些行看不懂，没有添加：")}
              {bad.map((line) => (
                <div key={line}>{line}</div>
              ))}
            </div>
          )}
        </div>
      )}
      {result && <p class="muted small">{t("已添加 {n} 个账号", { n: result.added })}</p>}
      {error && <p class="error">{error}</p>}
      <button type="button" class="button block" disabled={busy || fresh.length === 0} onClick={save}>
        {t("添加 {n} 个账号", { n: fresh.length })}
      </button>
    </div>
  );
}
