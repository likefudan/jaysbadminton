import { useEffect, useState } from "preact/hooks";
import { useLocation } from "preact-iso";
import { api } from "../api";
import { ask } from "../ask";
import { checkPassword } from "../../shared/rules";
import { DEFAULT_THEME, THEMES, type ThemeId } from "../../shared/themes";
import { Card, Empty, Field, LinkCard, Load, Page, SettingRow, useAction } from "../components";
import { GROUP_MESSAGES } from "../groupMessages";
import { useApi } from "../hooks";
import { addMessages, fmtInstant, t, tk } from "../lang";

import { signInError } from "./Account";

/**
 * 我的群, 申请创建群 and 建群申请 (Ke Li 2026-12-23, mockups new-group/apply-board): /groups,
 * /groups/apply, /groups/review, /groups/reviewers; 建群 (create-board): /groups/create; every group,
 * for the 超级管理员 to stop one: /groups/all. Only where there is a directory (src/worker/routes/groups.ts).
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
  groups: { slug: string; name: string; pending: boolean; stopped: boolean }[];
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
          {signInError() && (
            <p class="error" role="alert">
              {signInError()}
            </p>
          )}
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
  if (props.page === "create") return <Create me={me} />;
  if (props.page === "all" && me.role === "super") return <AllGroups />;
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
          <SettingRow
            key={g.slug}
            label={g.name}
            href={`/g/${g.slug}/`}
            value={g.stopped ? t("已停用@groups") : g.pending ? t("待审核") : ""}
          />
        ))}
        {open && (
          <div class="row">
            <div>
              <strong>{open.groupName}</strong>
              <p class="muted small">
                {open.status === "pending"
                  ? t("建群申请审核中，有结果会发邮件告诉你。")
                  : t("建群申请已通过，现在就可以建群。")}
              </p>
            </div>
          </div>
        )}
        {open?.status === "approved" && (
          <a class="button block" href="/groups/create">
            {t("去建群")}
          </a>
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
          {me.role === "super" && <SettingRow label={t("所有的群")} href="/groups/all" />}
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

/** What an address could be, from the group's name: "Sunnyvale 周末羽毛球" → "sunnyvale". */
const addressFrom = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 30);

/** What is wrong with an address, asked a moment after the typing stops; undefined until it is known. */
function useAddress(slug: string): string | null | undefined {
  const [known, setKnown] = useState<{ slug: string; problem: string | null }>();
  useEffect(() => {
    if (!slug) return;
    const timer = setTimeout(() => {
      api<{ problem: string | null }>(`/api/groups/address?slug=${encodeURIComponent(slug)}`).then(
        (r) => setKnown({ slug, problem: r.problem }),
        () => {}, // 建群 asks again
      );
    }, 400);
    return () => clearTimeout(timer);
  }, [slug]);
  return known?.slug === slug ? known.problem : undefined;
}

/** 建群, once an application is approved: the group, how one joins and who runs it, then where to go next. */
function Create(props: { me: Home }) {
  const a = props.me.application;
  const [step, setStep] = useState(1);
  const [name, setName] = useState(a?.groupName ?? "");
  const [slug, setSlug] = useState(addressFrom(a?.groupName ?? ""));
  const [theme, setTheme] = useState<ThemeId>(DEFAULT_THEME);
  const [approval, setApproval] = useState(true);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [made, setMade] = useState<{ slug: string; name: string } | null>(null);
  const problem = useAddress(slug);
  const { busy, error, run, setError } = useAction();

  if (made) return <Created {...made} />;
  if (a?.status !== "approved" || a.used)
    return (
      <Page title={t("建群")}>
        <Card>
          <p>{t("要先申请并通过审核才能建群。")}</p>
          <a class="button block" href="/groups">
            {t("我的群")}
          </a>
        </Card>
      </Page>
    );

  async function next(e: Event) {
    e.preventDefault();
    setError("");
    if (step === 1) {
      setStep(2);
      window.scrollTo(0, 0);
      return;
    }
    const wrong = checkPassword(password) ?? (password !== again ? t("两次输入的密码不一致") : null);
    if (wrong) return setError(wrong);
    const group = await run(() =>
      api<{ slug: string; name: string }>("/api/groups/create", { name, slug, theme, approval, username, password }),
    );
    if (!group) return;
    setMade(group);
    window.scrollTo(0, 0);
  }
  const swatch = THEMES.find((x) => x.id === theme)!.swatch;
  return (
    <Page title={step === 1 ? t("你的群") : t("怎么入群")} subtitle={t("第 {n} 步，共 2 步", { n: step })}>
      <form onSubmit={next}>
        {step === 1 ? (
          <>
            <Card>
              <Field label={t("群名称")} value={name} onInput={setName} />
              <Field
                label={t("群的网址")}
                value={slug}
                onInput={(v) => setSlug(v.trim().toLowerCase())}
                hint={
                  problem === null
                    ? t("{address} 可以用。建好后不能再改。", { address: `${location.host}/g/${slug}` })
                    : t("只能用小写英文、数字和中间的 -，建好后不能再改。")
                }
                error={slug ? problem : null}
                verbatim
              />
              <div class="field">
                <span>{t("群的颜色")}</span>
                <div class="group-colours">
                  {THEMES.map((x) => (
                    <button
                      type="button"
                      key={x.id}
                      title={t(x.name)}
                      aria-label={t(x.name)}
                      aria-pressed={x.id === theme}
                      class={x.id === theme ? "swatch on" : "swatch"}
                      style={{ background: `linear-gradient(135deg, ${x.swatch[0]}, ${x.swatch[1]})` }}
                      onClick={() => setTheme(x.id)}
                    />
                  ))}
                </div>
              </div>
            </Card>
            <div class="group-preview" style={{ background: `linear-gradient(135deg, ${swatch[0]}, ${swatch[1]})` }}>
              <i aria-hidden="true">{[...name.trim()][0] ?? ""}</i>
              <strong>{name}</strong>
            </div>
          </>
        ) : (
          <>
            <Card>
              <label class="check">
                <input
                  type="checkbox"
                  checked={approval}
                  onChange={(e) => setApproval((e.target as HTMLInputElement).checked)}
                />
                <span>{t("新成员要群主审核")}</span>
              </label>
              <p class="muted small">{t("关掉的话，有链接的人用 Google 登录就能直接加入。")}</p>
            </Card>
            <Card title={t("你自己")}>
              <Field
                label={t("你在群里的名字")}
                value={username}
                onInput={setUsername}
                hint={t("报名和账单上显示的名字")}
                verbatim
              />
              <Field
                label={t("群主密码")}
                type="password"
                value={password}
                onInput={setPassword}
                hint={t("平时用 Google 登录，不用输密码。改收款方式、删除活动时才要输。")}
                autocomplete="new-password"
              />
              <Field
                label={t("再输一次密码")}
                type="password"
                value={again}
                onInput={setAgain}
                autocomplete="new-password"
              />
            </Card>
          </>
        )}
        {error && (
          <p class="error" role="alert">
            {error}
          </p>
        )}
        <button
          type="submit"
          class="button block"
          disabled={
            busy || !name.trim() || !slug || !!problem || (step === 2 && (!username.trim() || !password || !again))
          }
        >
          {step === 1 ? t("下一步") : busy ? t("建群中…") : t("建群")}
        </button>
        {step === 2 && (
          <button type="button" class="button secondary block" disabled={busy} onClick={() => setStep(1)}>
            {t("上一步")}
          </button>
        )}
      </form>
    </Page>
  );
}

function Created(props: { slug: string; name: string }) {
  const at = `/g/${props.slug}`;
  const admin = `${at}/admin/google?tab=`;
  return (
    <Page title={t("{name} 建好了", { name: props.name })} subtitle={t("把邀请发到你的微信群，大家扫码就能加入。")}>
      <Card>
        <LinkCard title={t("邀请加入")} link={`${location.origin}${at}`} />
      </Card>
      <Card title={t("接下来")}>
        <SettingRow
          label={t("填收款方式")}
          sub={t("Venmo / Zelle，不收钱的活动可以不填")}
          href={`${admin}settings&sub=pay`}
        />
        <SettingRow label={t("建第一场活动")} sub={t("时间、地点、人数上限")} href={`${admin}events&event=new`} />
        <SettingRow
          label={t("连接 Telegram")}
          sub={t("报名截止、催款这些提醒会发到那里")}
          href={`${admin}settings&sub=advanced`}
        />
        <SettingRow label={t("请人帮忙管理")} sub={t("成员加入后，可以指定管理员、组织者")} href={`${admin}members`} />
      </Card>
      <a class="button block" href={`${at}/me`}>
        {t("进入我的群")}
      </a>
    </Page>
  );
}

interface OneOfAll {
  slug: string;
  name: string;
  owner: string | null;
  ownerEmail: string | null;
  members: number;
  createdAt: string;
  stopped: boolean;
}

function AllGroups() {
  const [list, reload] = useApi<OneOfAll[]>("/api/groups/all");
  const { busy, error, run } = useAction();
  async function set(g: OneOfAll, what: "stop" | "resume") {
    const sure = t("停用「{name}」？群里的人会打不开它，资料都留着，随时可以恢复。", { name: g.name });
    if (what === "stop" && !(await ask(sure))) return;
    await run(() => api(`/api/groups/all/${g.slug}/${what}`, {}));
    reload();
  }
  return (
    <Page title={t("所有的群")} subtitle={t("停用或恢复一分钟内生效。")} oneColumn>
      {error && (
        <p class="error" role="alert">
          {error}
        </p>
      )}
      <Load result={list}>
        {(all) =>
          all.length === 0 ? (
            <Empty>{t("还没有群")}</Empty>
          ) : (
            <Card>
              {all.map((g) => (
                <div class="row" key={g.slug}>
                  <div>
                    <strong>{g.name}</strong> {g.stopped && <span class="badge">{t("已停用@groups")}</span>}
                    <p class="muted small">
                      /g/{g.slug} · {t("{n} 位成员", { n: g.members })} · {fmtInstant(g.createdAt)}
                    </p>
                    <p class="muted small">
                      {g.owner
                        ? t("群主 {name}（{email}）", { name: g.owner, email: g.ownerEmail ?? "" })
                        : t("没有群主")}
                    </p>
                  </div>
                  <button
                    type="button"
                    class="button secondary"
                    disabled={busy}
                    onClick={() => void set(g, g.stopped ? "resume" : "stop")}
                  >
                    {g.stopped ? t("恢复@groups") : t("停用@groups")}
                  </button>
                </div>
              ))}
            </Card>
          )
        }
      </Load>
    </Page>
  );
}
