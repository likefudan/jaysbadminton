import { Row } from "../../ui/Row";
import { Oops } from "../../ui/Oops";
import { brief } from "./announce";
import { type At, SITE, dayTime, tabsOf } from "./common";
import { useEffect, useState } from "preact/hooks";
import { api } from "../../api";
import { ask } from "../../ask";
import { useAction } from "../../components";
import { useApi } from "../../hooks";
import { t, tk } from "../../lang";
import { Nothing, Screen, Wait } from "../RallyLook";

export interface Reviewer {
  email: string;
  role: "reviewer" | "admin";
  name: string;
  decided: number;
}
export const ROLE = { admin: tk("网站管理员"), reviewer: tk("审核员") };
export function Reviewers({ home, reload }: At) {
  const [list, again] = useApi<Reviewer[]>("/api/groups/reviewers");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Reviewer["role"]>("reviewer");
  const { busy, error, run } = useAction();
  const change = async (what: "add" | "remove", who: string) => {
    const done = await run(() => api(`/api/groups/reviewers/${what}`, { email: who, role }));
    again();
    reload();
    return !!done;
  };
  async function add(e: Event) {
    e.preventDefault();
    if (await change("add", email)) setEmail("");
  }
  return (
    <Screen title={t("网站管理员和审核员")} back={[SITE, t("全站管理")]} tabs={tabsOf(home)}>
      <Wait result={list}>
        {(all) =>
          all.length === 0 ? (
            <Nothing title={t("还没有任命别人，所有的事由你自己处理")} />
          ) : (
            <div class="card set-list bare">
              {all.map((r) => (
                <div class="rl-row" key={r.email}>
                  <span class="rl-what">
                    {r.name}
                    <small>
                      {t(ROLE[r.role])} · {r.email} ·{" "}
                      {r.decided ? t("审核过 {n} 个", { n: r.decided }) : t("还没审核过")}
                    </small>
                  </span>
                  <button
                    type="button"
                    class="button secondary rl-small"
                    disabled={busy}
                    onClick={async () => {
                      if (
                        await ask(
                          r.role === "admin"
                            ? t("不再让 {email} 当网站管理员？", { email: r.email })
                            : t("不再让 {email} 当审核员？", { email: r.email }),
                        )
                      )
                        await change("remove", r.email);
                    }}
                  >
                    {t("移除")}
                  </button>
                </div>
              ))}
            </div>
          )
        }
      </Wait>
      {list.state !== "loading" && (
        <form class="card" onSubmit={add}>
          <h3>{t("任命一位")}</h3>
          <div class="seg" role="group" aria-label={t("角色")}>
            {(["reviewer", "admin"] as const).map((r) => (
              <button type="button" key={r} aria-pressed={role === r} onClick={() => setRole(r)}>
                {t(ROLE[r])}
              </button>
            ))}
          </div>
          <label class="field">
            <span>{t("Google 邮箱")}</span>
            <input
              type="email"
              value={email}
              autocapitalize="none"
              onInput={(e) => setEmail((e.target as HTMLInputElement).value)}
            />
          </label>
          <Oops error={error} />
          <button type="submit" class="button block" disabled={busy || !email.trim()}>
            {t("添加")}
          </button>
        </form>
      )}
      <p class="muted small rl-note">
        {t("审核员能通过或拒绝建群申请，能看每个群的概况、标记有问题的群。看不到成员名单和收款，也不能停用群。")}
      </p>
      <p class="muted small rl-note">
        {t(
          "网站管理员有审核员的全部权限，还能改全站设置、停用和恢复群，停用时会发邮件告诉你。不能删除任何数据，也不能任命别人。已经任命的人，再任命一次就换成新的角色。",
        )}
      </p>
    </Screen>
  );
}

export const DID: Record<string, string> = {
  approve: tk("{who} 通过了「{name}」"),
  reject: tk("{who} 拒绝了「{name}」"),
  rename: tk("{who} 通过了改群名「{name}」"),
  keep_name: tk("{who} 没通过改群名「{name}」"),
  stop: tk("{who} 停用了「{name}」"),
  resume: tk("{who} 恢复了「{name}」"),
  delete: tk("{who} 永久删除了「{name}」"),
  owner: tk("{who} 给「{name}」指定了新群主"),
  flag: tk("{who} 标记了「{name}」"),
  note: tk("{who} 给「{name}」写了备注"),
  handled: tk("{who} 处理了「{name}」的标记"),
  add_reviewer: tk("{who} 请 {name} 当审核员"),
  remove_reviewer: tk("{who} 不再让 {name} 当审核员"),
  add_admin: tk("{who} 请 {name} 当网站管理员"),
  remove_admin: tk("{who} 不再让 {name} 当网站管理员"),
  ai_models: tk("{who} 改了 AI 模型"),
  ai_cap: tk("{who} 改了 AI 上限"),
  ai_prices: tk("{who} 改了模型单价"),
  new_groups: tk("{who} 改了新群默认设置"),
  ai_budget: tk("{who} 改了 AI 预算"),
  group_cap: tk("{who} 改了「{name}」的 AI 上限"),
  old_address: tk("{who} 改了「{name}」老网址显示什么"),
  bot_ask: tk("{who} 请「{name}」里连着老 Telegram 机器人的人换到共用的"),
  bot_stop: tk("{who} 停用了「{name}」自己的 Telegram 机器人"),
  shortcut: tk("{who} 换了卡路里快捷指令"),
  pin: tk("{who} 设了新的管理 PIN"),
  announce: tk("{who} 给所有群主发了公告「{name}」"),
};
export type Logged = { id: number; at: string; by: string; what: string; subject: string; detail: string | null };
/** As many as one answer holds (LOG_PAGE in src/worker/manage.ts): a full one may have older ones after it. */
export const LOG_PAGE = 100;
export function Log({ home }: At) {
  const [typed, setTyped] = useState("");
  const [find, setFind] = useState("");
  // Asked for once the typing stops, not with every letter.
  useEffect(() => {
    const wait = setTimeout(() => setFind(typed.trim()), 300);
    return () => clearTimeout(wait);
  }, [typed]);
  const path = `/api/groups/log${find ? `?find=${encodeURIComponent(find)}` : ""}`;
  const [list] = useApi<Logged[]>(path);
  // The older pages asked for so far, of this search.
  const [older, setOlder] = useState<{ of: string; rows: Logged[]; whole: boolean }>({
    of: path,
    rows: [],
    whole: false,
  });
  const { busy, error, run } = useAction();
  return (
    <Screen title={t("操作记录")} back={[SITE, t("全站管理")]} tabs={tabsOf(home)}>
      <input
        type="search"
        class="rl-find"
        placeholder={t("搜群名、人名、邮箱")}
        aria-label={t("搜群名、人名、邮箱")}
        value={typed}
        onInput={(e) => setTyped((e.target as HTMLInputElement).value)}
      />
      <Wait result={list}>
        {(first) => {
          const more = older.of === path ? older : { of: path, rows: [], whole: false };
          const all = [...first, ...more.rows];
          const next = async () => {
            const sep = find ? "&" : "?";
            const rows = await run(() => api<Logged[]>(`${path}${sep}before=${all[all.length - 1]!.id}`));
            if (rows) setOlder({ of: path, rows: [...more.rows, ...rows], whole: rows.length < LOG_PAGE });
          };
          return all.length === 0 ? (
            <Nothing title={find ? t("没有找到这样的记录") : t("还没有操作记录")} />
          ) : (
            <>
              <div class="card set-list bare">
                {all.map((l) => (
                  <Row
                    key={l.id}
                    label={t(DID[l.what] ?? "", { who: l.by, name: l.subject })}
                    sub={[dayTime(l.at), l.detail && brief(l.detail)].filter(Boolean).join(" · ")}
                  />
                ))}
              </div>
              {error && <p class="error">{error}</p>}
              {(more.rows.length ? !more.whole : first.length >= LOG_PAGE) && (
                <button type="button" class="button secondary block" disabled={busy} onClick={next}>
                  {t("更早的记录")}
                </button>
              )}
            </>
          );
        }}
      </Wait>
    </Screen>
  );
}
