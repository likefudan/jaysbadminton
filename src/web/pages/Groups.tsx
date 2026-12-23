import { useState } from "preact/hooks";
import { useLocation } from "preact-iso";
import { api } from "../api";
import { ask } from "../ask";
import { Card, Empty, Field, Load, Page, SettingRow, useAction } from "../components";
import { GROUP_MESSAGES } from "../groupMessages";
import { useApi } from "../hooks";
import { addMessages, fmtInstant, t, tk } from "../lang";

/**
 * 我的群, 申请创建群 and 建群申请 (Ke Li 2026-12-23, mockups new-group/apply-board): /groups,
 * /groups/apply, /groups/review, /groups/reviewers. On the test site only (src/worker/routes/groups.ts).
 */
addMessages(GROUP_MESSAGES);

type Status = "pending" | "approved" | "rejected";
interface Application {
  id: number;
  groupName: string;
  place: string;
  size: string;
  intro: string;
  status: Status;
  appliedAt: string;
  used: boolean;
}
interface Home {
  email: string;
  role: "super" | "reviewer" | null;
  groups: { slug: string; name: string; pending: boolean }[];
  application: Application | null;
  waiting: number;
}
interface Review extends Application {
  name: string;
  email: string;
  decidedAt: string | null;
  decidedBy: string | null;
  mine: boolean;
}

const SIZES: [string, string][] = [
  ["1-10", tk("10 以下")],
  ["10-30", "10–30"],
  ["30-100", "30–100"],
  ["100+", "100+"],
];
const sizeText = (size: string) => t(SIZES.find(([s]) => s === size)?.[1] ?? size);

const RULES = [
  tk("群里的事由你负责：活动、收款和成员审核。"),
  tk("成员的资料只用来组织打球，不外传，也不拿来做广告。"),
  tk("只收大家分摊的场地费和球费，账目让成员看得到。"),
  tk("发现违规的群，网站可以停用。"),
];

export function Groups(props: { page?: string }) {
  const [home, reload] = useApi<Home>("/api/groups");
  const { route } = useLocation();
  if (home.state === "error" && home.code === "login_required")
    return (
      <Page title={t("我的群")}>
        <Card>
          <p>{t("登录以后，可以看到你在的群，也可以申请创建自己的群。")}</p>
          <a
            class="button block"
            href={`/api/auth/google?next=/groups${props.page ? `/${props.page}` : ""}`}
            rel="external"
          >
            {t("用 Google 登录")}
          </a>
        </Card>
      </Page>
    );
  if (home.state !== "ok")
    return (
      <Page title={t("我的群")}>
        <Load result={home}>{() => null}</Load>
      </Page>
    );
  const me = home.data;
  if (props.page === "apply")
    return (
      <Apply
        email={me.email}
        onDone={() => {
          reload();
          route("/groups", true);
        }}
      />
    );
  if (props.page === "review" && me.role) return <Reviews onDecided={reload} />;
  if (props.page === "reviewers" && me.role === "super") return <Reviewers />;
  return <MyGroups me={me} />;
}

function MyGroups({ me }: { me: Home }) {
  const a = me.application;
  // One at a time: waiting, or approved with the group not made yet.
  const open = a && (a.status === "pending" || (a.status === "approved" && !a.used)) ? a : null;
  return (
    <Page title={t("我的群")} subtitle={me.email}>
      <Card>
        {me.groups.length === 0 && !open && <Empty>{t("你还没有加入任何群")}</Empty>}
        {me.groups.map((g) => (
          <div class="row" key={g.slug}>
            <strong>{g.name}</strong>
            {g.pending && <span class="badge">{t("待审核")}</span>}
          </div>
        ))}
        {open && (
          <div class="row">
            <div>
              <strong>{open.groupName}</strong>
              <p class="muted small">
                {open.status === "pending"
                  ? t("建群申请审核中，有结果会发邮件告诉你。")
                  : t("建群申请已通过。建群的页面还在做，做好后就能在这里建群。")}
              </p>
            </div>
          </div>
        )}
        {a?.status === "rejected" && (
          <p class="muted small">{t("「{name}」的建群申请没有通过，可以修改以后再申请。", { name: a.groupName })}</p>
        )}
        {!open && (
          <a class="button block" href="/groups/apply">
            {t("创建自己的群")}
          </a>
        )}
      </Card>
      {me.role && (
        <Card title={me.role === "super" ? t("超级管理员") : t("审核员")}>
          <SettingRow
            label={t("建群申请")}
            href="/groups/review"
            value={me.waiting ? t("{n} 个待审核", { n: me.waiting }) : ""}
          />
          {me.role === "super" && <SettingRow label={t("审核员")} href="/groups/reviewers" />}
        </Card>
      )}
    </Page>
  );
}

function Apply(props: { email: string; onDone: () => void }) {
  const [groupName, setGroupName] = useState("");
  const [place, setPlace] = useState("");
  const [size, setSize] = useState("");
  const [intro, setIntro] = useState("");
  const [agreed, setAgreed] = useState(false);
  const { busy, error, run } = useAction();
  async function submit(e: Event) {
    e.preventDefault();
    if (await run(() => api("/api/groups/apply", { groupName, place, size, intro, agreed }))) props.onDone();
  }
  return (
    <Page title={t("申请创建群")} subtitle={t("通过以后，你就是这个群的群主。")}>
      <Card>
        <form onSubmit={submit}>
          <Field label={t("群名称")} value={groupName} onInput={setGroupName} />
          <Field label={t("在哪里打球")} value={place} onInput={setPlace} hint={t("城市和常去的球馆")} />
          <div class="field">
            <span>{t("大概多少人")}</span>
            <div class="seg" role="group" aria-label={t("大概多少人")}>
              {SIZES.map(([s]) => (
                <button
                  type="button"
                  key={s}
                  class={size === s ? "on" : ""}
                  aria-pressed={size === s}
                  onClick={() => setSize(s)}
                >
                  {sizeText(s)}
                </button>
              ))}
            </div>
          </div>
          <label class="field">
            <span>{t("介绍一下你的群")}</span>
            <textarea
              value={intro}
              maxLength={300}
              placeholder={t("比如什么时候打、都是些什么人")}
              onInput={(e) => setIntro((e.target as HTMLTextAreaElement).value)}
            />
          </label>
          <p class="muted small">{t("审批结果会发到 {email}", { email: props.email })}</p>
          <strong>{t("群主须知")}</strong>
          <ul class="muted small">
            {RULES.map((r) => (
              <li key={r}>{t(r)}</li>
            ))}
          </ul>
          <label class="check">
            <input
              type="checkbox"
              checked={agreed}
              onChange={(e) => setAgreed((e.target as HTMLInputElement).checked)}
            />
            <span>{t("我已读过并同意《群主须知》")}</span>
          </label>
          {error && (
            <p class="error" role="alert">
              {error}
            </p>
          )}
          <button type="submit" class="button block" disabled={busy}>
            {busy ? t("提交中…") : t("提交申请")}
          </button>
        </form>
      </Card>
    </Page>
  );
}

const TABS: [Status, string][] = [
  ["pending", tk("待审核")],
  ["approved", tk("已通过")],
  ["rejected", tk("已拒绝@groups")],
];

function Reviews(props: { onDecided: () => void }) {
  const [tab, setTab] = useState<Status>("pending");
  const [list, reload] = useApi<Review[]>(`/api/groups/applications?status=${tab}`);
  const { busy, error, run } = useAction();
  async function decide(a: Review, decision: "approve" | "reject") {
    if (decision === "reject" && !(await ask(t("拒绝「{name}」的建群申请？", { name: a.groupName })))) return;
    await run(() => api(`/api/groups/applications/${a.id}/${decision}`, {}));
    // Also after an error: someone else may have decided it meanwhile.
    reload();
    props.onDecided();
  }
  return (
    <Page title={t("建群申请")} oneColumn>
      <div class="seg" role="group" aria-label={t("建群申请")}>
        {TABS.map(([s, label]) => (
          <button
            type="button"
            key={s}
            class={tab === s ? "on" : ""}
            aria-pressed={tab === s}
            onClick={() => setTab(s)}
          >
            {t(label)}
          </button>
        ))}
      </div>
      {error && (
        <p class="error" role="alert">
          {error}
        </p>
      )}
      <Load result={list}>
        {(all) =>
          all.length === 0 ? (
            <Empty>{t("没有申请")}</Empty>
          ) : (
            <>
              {all.map((a) => (
                <Card key={a.id} title={a.groupName}>
                  <p>
                    {a.name} <span class="muted small">{a.email}</span>
                  </p>
                  <p class="muted small">
                    {a.place} · {t("{size} 人", { size: sizeText(a.size) })} · {fmtInstant(a.appliedAt)}
                  </p>
                  <p>{a.intro}</p>
                  {a.status !== "pending" ? (
                    <p class="muted small">
                      {t("{who} 在 {time} 处理", { who: a.decidedBy ?? "", time: fmtInstant(a.decidedAt!) })}
                    </p>
                  ) : a.mine ? (
                    <p class="muted small">{t("这是你自己的申请，要由别人审核。")}</p>
                  ) : (
                    <div class="actions">
                      <button
                        type="button"
                        class="button secondary"
                        disabled={busy}
                        onClick={() => void decide(a, "reject")}
                      >
                        {t("拒绝")}
                      </button>
                      <button type="button" class="button" disabled={busy} onClick={() => void decide(a, "approve")}>
                        {t("通过")}
                      </button>
                    </div>
                  )}
                </Card>
              ))}
            </>
          )
        }
      </Load>
    </Page>
  );
}

function Reviewers() {
  const [list, reload] = useApi<string[]>("/api/groups/reviewers");
  const [email, setEmail] = useState("");
  const { busy, error, run } = useAction();
  async function add(e: Event) {
    e.preventDefault();
    if (await run(() => api("/api/groups/reviewers/add", { email }))) {
      setEmail("");
      reload();
    }
  }
  async function remove(who: string) {
    if (!(await ask(t("不再让 {email} 当审核员？", { email: who })))) return;
    if (await run(() => api("/api/groups/reviewers/remove", { email: who }))) reload();
  }
  return (
    <Page title={t("审核员")} subtitle={t("只能通过或拒绝建群申请，看不到任何群里的内容。")}>
      <Card>
        <Load result={list}>
          {(all) =>
            all.length === 0 ? (
              <Empty>{t("还没有审核员，申请由你自己处理")}</Empty>
            ) : (
              <>
                {all.map((who) => (
                  <div class="row" key={who}>
                    <span>{who}</span>
                    <button type="button" class="button secondary" disabled={busy} onClick={() => void remove(who)}>
                      {t("移除")}
                    </button>
                  </div>
                ))}
              </>
            )
          }
        </Load>
        <form onSubmit={add}>
          <Field
            label={t("加一位审核员")}
            type="email"
            value={email}
            onInput={setEmail}
            hint={t("填写对方的 Google 邮箱，对方用它登录就能审核")}
            verbatim
          />
          {error && (
            <p class="error" role="alert">
              {error}
            </p>
          )}
          <button type="submit" class="button block" disabled={busy || !email.trim()}>
            {t("添加")}
          </button>
        </form>
      </Card>
    </Page>
  );
}
