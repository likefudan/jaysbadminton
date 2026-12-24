import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import { useLocation } from "preact-iso";
import { toPacific } from "../../shared/time";
import { api } from "../api";
import { ask } from "../ask";
import { useAction } from "../components";
import { GROUP_MESSAGES } from "../groupMessages";
import { type Loaded, useApi } from "../hooks";
import { addMessages, chosenLang, currentLang, fmtDay, isLang, setLang, t, tk, tm } from "../lang";
import { signInError } from "./Account";
import { type Application, sizeText } from "./Groups";
import "../rally.css";

/**
 * 管理 in Rally (Ke Li 2026-12-24), for the 超级管理员 and the 审核员: /groups/manage, and under it
 * applications[/:id], decided, groups[/:slug], stop/:slug, reviewers and log. It is drawn in Rally's own
 * look (ops/src/hubCss.ts, here rally.css) with its tab bar, since to people it is one of Rally's tabs;
 * language and light/dark are the ones chosen there. Server: src/worker/manage.ts, routes/groups.ts.
 */
addMessages(GROUP_MESSAGES);

const ROOT = "/groups/manage";

interface Home {
  role: "super" | "reviewer";
  rally: boolean;
  pending: number;
  oldest: string | null;
  decided: number;
  groups: number;
  /** The 超级管理员's only. */
  stopped?: number;
  members?: number;
  reviewers?: number;
  flags?: { id: number; text: string; by: string; slug: string; name: string }[];
}
interface Waiting extends Application {
  name: string;
  mine: boolean;
}

// ---- Rally's look ----

const cookie = (name: string) =>
  document.cookie
    .split(/;\s*/)
    .find((c) => c.startsWith(`${name}=`))
    ?.slice(name.length + 1);

/** As Rally's 我的 › 外观 says, else as the phone is. */
function useDark(): boolean {
  const query = matchMedia("(prefers-color-scheme: dark)");
  const [phone, setPhone] = useState(query.matches);
  useEffect(() => {
    const on = () => setPhone(query.matches);
    query.addEventListener?.("change", on);
    return () => query.removeEventListener?.("change", on);
  }, []);
  const mode = cookie("ops-mode");
  return mode === "dark" || (mode !== "light" && phone);
}

/** A list on a phone, a table where there is room for one. */
function useWide(): boolean {
  const query = matchMedia("(min-width: 900px)");
  const [wide, setWide] = useState(query.matches);
  useEffect(() => {
    const on = () => setWide(query.matches);
    query.addEventListener?.("change", on);
    return () => query.removeEventListener?.("change", on);
  }, []);
  return wide;
}

const ICONS = {
  groups:
    "M5.5 3.5H9a2 2 0 0 1 2 2V9a2 2 0 0 1-2 2H5.5a2 2 0 0 1-2-2V5.5a2 2 0 0 1 2-2zM15 3.5h3.5a2 2 0 0 1 2 2V9a2 2 0 0 1-2 2H15a2 2 0 0 1-2-2V5.5a2 2 0 0 1 2-2zM5.5 13H9a2 2 0 0 1 2 2v3.5a2 2 0 0 1-2 2H5.5a2 2 0 0 1-2-2V15a2 2 0 0 1 2-2zM15 13h3.5a2 2 0 0 1 2 2v3.5a2 2 0 0 1-2 2H15a2 2 0 0 1-2-2V15a2 2 0 0 1 2-2z",
  events: "M6.5 5h11a3 3 0 0 1 3 3v9.5a3 3 0 0 1-3 3h-11a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3zM3.5 10h17M8 3v4M16 3v4",
  me: "M16 8.5a4 4 0 1 1-8 0a4 4 0 1 1 8 0M4.5 20.5c1.3-3.7 4.2-5.5 7.5-5.5s6.2 1.8 7.5 5.5",
  manage:
    "M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M18 6a2 2 0 1 1-4 0a2 2 0 1 1 4 0M12 12a2 2 0 1 1-4 0a2 2 0 1 1 4 0M20 18a2 2 0 1 1-4 0a2 2 0 1 1 4 0",
};

/** Rally's tab bar (ops/src/home.ts). On the test site, which has no Rally beside it, only what is there. */
function Tabs({ home }: { home: Home }) {
  const waiting = home.pending + (home.flags?.length ?? 0);
  const tab = (href: string, icon: string, label: string) => (
    <a href={href}>
      <Icon d={icon} />
      <span>{label}</span>
    </a>
  );
  return (
    <nav class="rl-tabs" aria-label={t("主导航")}>
      {tab(home.rally ? "/" : "/groups", ICONS.groups, t("我的群"))}
      {home.rally && tab("/events", ICONS.events, t("活动"))}
      {home.rally && tab("/me", ICONS.me, t("我的"))}
      <a href={ROOT} class="on" aria-current="page">
        <Icon d={ICONS.manage} />
        <span>{t("管理")}</span>
        {waiting > 0 && <i class="rl-dot">{Math.min(waiting, 99)}</i>}
      </a>
    </nav>
  );
}
const Icon = ({ d }: { d: string }) => (
  <svg
    viewBox="0 0 24 24"
    width="24"
    height="24"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path d={d} />
  </svg>
);

function Screen(props: {
  title: string;
  /** Where ‹ leads, and that page's name. */
  back?: [href: string, label: string];
  home?: Home;
  wide?: boolean;
  children: ComponentChildren;
}) {
  const dark = useDark();
  useEffect(() => {
    document.title = `${props.title} · Rally`;
  }, [props.title]);
  return (
    <div class={`rl${dark ? " rl-night" : ""}`}>
      <main class={props.wide ? "rl-wrap rl-wide" : "rl-wrap"}>
        {props.back && (
          <a class="rl-back" href={props.back[0]}>
            ‹ {props.back[1]}
          </a>
        )}
        <h1>{props.title}</h1>
        {props.children}
      </main>
      {props.home && <Tabs home={props.home} />}
    </div>
  );
}

const Head = (props: { title: string; end?: ComponentChildren }) => (
  <div class="rl-head">
    <h2>{props.title}</h2>
    {props.end && <small>{props.end}</small>}
  </div>
);
/** One line of a list: what it is, more about it below, its value at the end; ‹href› makes it a link. */
function Row(props: {
  label: string;
  sub?: ComponentChildren;
  end?: ComponentChildren;
  href?: string;
  onClick?: () => void;
  bad?: boolean;
  disabled?: boolean;
}) {
  const inside = (
    <>
      <span class="rl-what">
        {props.label}
        {props.sub && <small>{props.sub}</small>}
      </span>
      <span class="rl-end">
        {props.end}
        {(props.href || props.onClick) && <i aria-hidden="true">›</i>}
      </span>
    </>
  );
  const cls = props.bad ? "rl-row bad" : "rl-row";
  if (props.href)
    return (
      <a class={cls} href={props.href}>
        {inside}
      </a>
    );
  if (props.onClick)
    return (
      <button type="button" class={cls} disabled={props.disabled} onClick={props.onClick}>
        {inside}
      </button>
    );
  return <div class={cls}>{inside}</div>;
}
const Tag = (props: { tone?: "red" | "amber"; children: ComponentChildren }) => (
  <span class={`rl-tag ${props.tone ?? ""}`}>{props.children}</span>
);
const Oops = ({ error }: { error?: string }) =>
  error ? (
    <p class="rl-error" role="alert">
      {error}
    </p>
  ) : null;
function Wait<T>(props: { result: Loaded<T>; children: (data: T) => ComponentChildren }) {
  const r = props.result;
  if (r.state === "loading") return <p class="rl-note">{t("加载中…")}</p>;
  if (r.state === "error") return <Oops error={tm(r.message)} />;
  return <>{props.children(r.data)}</>;
}
const Nothing = (props: { title: string; children?: ComponentChildren }) => (
  <div class="rl-empty">
    <b>{props.title}</b>
    {props.children && <p>{props.children}</p>}
  </div>
);
function Words(props: { label: string; value: string; onInput: (v: string) => void; plain?: boolean }) {
  return (
    <label class={props.plain ? "rl-field plain" : "rl-field"}>
      {props.label}
      <textarea
        rows={2}
        maxLength={300}
        value={props.value}
        onInput={(e) => props.onInput((e.target as HTMLTextAreaElement).value)}
      />
    </label>
  );
}

const people = (size: string) => (size === "1-10" ? t("10 人以下") : t("{size} 人", { size: sizeText(size) }));
/** "12/21", with the year when it is not this one. */
function day(iso: string): string {
  const [y, m, d] = toPacific(iso).date.split("-").map(Number);
  const now = toPacific(new Date().toISOString()).date.slice(0, 4);
  return String(y) === now ? `${m}/${d}` : `${y}/${m}/${d}`;
}
const dayTime = (iso: string) => `${day(iso)} ${toPacific(iso).time}`;
function waited(iso: string): string {
  const hours = Math.floor((Date.now() - Date.parse(iso)) / 3_600_000);
  if (hours < 1) return t("不到 1 小时");
  return hours < 24 ? t("{n} 小时", { n: hours }) : t("{n} 天", { n: Math.floor(hours / 24) });
}
/** Thousands with a comma: 3,460. */
const many = (n: number) => n.toLocaleString("en-US");

// ---- The pages ----

export function Manage(props: { section?: string; id?: string }) {
  const [home, reload] = useApi<Home>("/api/groups/manage");
  // Rally's own language, without changing what this browser keeps for the groups' pages.
  useEffect(() => {
    const lang = cookie("ops-lang");
    if (isLang(lang) && lang !== chosenLang()) setLang(lang, false);
  }, []);
  const { path } = useLocation();
  useEffect(() => window.scrollTo(0, 0), [path]);

  if (home.state !== "ok") {
    const signIn = home.state === "error" && home.code === "login_required";
    return (
      <Screen title={t("管理")}>
        {signIn ? (
          <div class="rl-card">
            <p>{t("登录以后才能管理。")}</p>
            <Oops error={signInError()} />
            <a class="rl-big" href={`/api/auth/google?next=${path}`} rel="external">
              {t("用 Google 登录")}
            </a>
          </div>
        ) : home.state === "error" && home.code === "forbidden" ? (
          <Nothing title={t("这里只有超级管理员和审核员能看。")} />
        ) : (
          <Wait result={home}>{() => null}</Wait>
        )}
      </Screen>
    );
  }
  const at = { home: home.data, reload };
  const boss = home.data.role === "super";
  const { section, id } = props;
  if (section === "applications") return id ? <OneApplication key={id} {...at} id={id} /> : <Applications {...at} />;
  if (section === "decided") return <Decided {...at} />;
  if (section === "groups") return id ? <OneGroup key={id} {...at} slug={id} /> : <AllGroups {...at} />;
  if (section === "stop" && id && boss) return <Stop key={id} {...at} slug={id} />;
  if (section === "reviewers" && boss) return <Reviewers {...at} />;
  if (section === "log" && boss) return <Log {...at} />;
  return boss ? <BossHome {...at} /> : <ReviewerHome {...at} />;
}
interface At {
  home: Home;
  /** After something changed that the first page or the number on the tab shows. */
  reload: () => void;
}

function BossHome({ home }: At) {
  const flags = home.flags ?? [];
  const waiting = home.pending + flags.length;
  return (
    <Screen title={t("管理")} home={home}>
      {waiting === 0 ? (
        <Nothing title={t("没有要处理的事")}>{t("有新的建群申请，会发邮件给你，这里也会显示。")}</Nothing>
      ) : (
        <>
          <Head title={t("要处理的")} end={t("{n} 件", { n: waiting })} />
          <div class="rl-list">
            {home.pending > 0 && (
              <Row
                label={t("建群申请")}
                sub={home.oldest && t("最早的等了 {time}", { time: waited(home.oldest) })}
                end={<Tag tone="red">{home.pending}</Tag>}
                href={`${ROOT}/applications`}
              />
            )}
            {flags.map((f) => (
              <Row
                key={f.id}
                label={t("审核员标记的群")}
                sub={t("「{name}」：{text}", { name: f.name, text: f.text })}
                href={`${ROOT}/groups/${f.slug}`}
              />
            ))}
          </div>
        </>
      )}
      <Head title={t("总览")} />
      <div class="rl-nums">
        <div>
          <b>{many(home.groups)}</b>
          <small>{home.stopped ? t("个群，{n} 个已停用", { n: home.stopped }) : t("个群")}</small>
        </div>
        <div>
          <b>{many(home.members ?? 0)}</b>
          <small>{t("位成员")}</small>
        </div>
      </div>
      <div class="rl-list">
        <Row label={t("所有的群")} end={many(home.groups)} href={`${ROOT}/groups`} />
        <Row label={t("建群申请")} href={`${ROOT}/applications`} />
        <Row label={t("审核员")} end={t("{n} 位", { n: home.reviewers ?? 0 })} href={`${ROOT}/reviewers`} />
        <Row label={t("操作记录")} href={`${ROOT}/log`} />
      </div>
    </Screen>
  );
}

function ReviewerHome({ home, reload }: At) {
  return (
    <Screen title={t("管理")} home={home}>
      {home.pending === 0 ? (
        <Nothing title={t("没有要处理的事")}>{t("有新的建群申请，会发邮件给你，这里也会显示。")}</Nothing>
      ) : (
        <>
          <Head
            title={t("待审核")}
            end={<a href={`${ROOT}/applications`}>{t("{n} 个 · 全部 ›", { n: home.pending })}</a>}
          />
          <WaitingList reload={reload} first={3} />
        </>
      )}
      <div class="rl-list">
        <Row label={t("所有的群")} end={many(home.groups)} href={`${ROOT}/groups`} />
        <Row label={t("我审核过的")} end={home.decided} href={`${ROOT}/decided?by=me`} />
      </div>
    </Screen>
  );
}

const MINE = tk("这是你自己的申请，要由别人审核。");

/** The applications waiting, the oldest first, each to approve here or look into. */
function WaitingList(props: { reload: () => void; first?: number }) {
  const [list, again] = useApi<Waiting[]>("/api/groups/applications");
  const { busy, error, run } = useAction();
  async function approve(a: Waiting) {
    if (!(await ask(t("通过「{name}」的建群申请？", { name: a.groupName })))) return;
    await run(() => api(`/api/groups/applications/${a.id}/approve`, {}));
    // Also after an error: someone else may have decided it meanwhile.
    again();
    props.reload();
  }
  return (
    <>
      <Oops error={error} />
      <Wait result={list}>
        {(all) =>
          all.length === 0 ? (
            <Nothing title={t("没有申请")} />
          ) : (
            all.slice(0, props.first).map((a) => (
              <article class="rl-card" key={a.id}>
                <h3>{a.groupName}</h3>
                <p>{a.name}</p>
                <p class="muted">
                  {a.place} · {people(a.size)} · {t("等了 {time}", { time: waited(a.appliedAt) })}
                </p>
                <p>{a.intro}</p>
                {a.mine && <p class="muted">{t(MINE)}</p>}
                <div class="rl-two">
                  <a href={`${ROOT}/applications/${a.id}`}>{t("看详情")}</a>
                  {!a.mine && (
                    <button type="button" class="yes" disabled={busy} onClick={() => void approve(a)}>
                      {t("通过")}
                    </button>
                  )}
                </div>
              </article>
            ))
          )
        }
      </Wait>
    </>
  );
}

const Both = (props: { home: Home; on: "applications" | "decided" }) => (
  <nav class="rl-seg" aria-label={t("建群申请")}>
    <a href={`${ROOT}/applications`} aria-current={props.on === "applications" ? "page" : undefined}>
      {t("待审核")} {props.home.pending || ""}
    </a>
    <a href={`${ROOT}/decided`} aria-current={props.on === "decided" ? "page" : undefined}>
      {t("审核过的")}
    </a>
  </nav>
);

function Applications({ home, reload }: At) {
  return (
    <Screen title={t("建群申请")} back={[ROOT, t("管理")]} home={home}>
      <Both home={home} on="applications" />
      <WaitingList reload={reload} />
    </Screen>
  );
}

interface Done {
  id: number;
  groupName: string;
  status: "approved" | "rejected";
  name: string;
  decidedAt: string;
  decidedBy: string | null;
  note: string | null;
  slug: string | null;
}
function Decided({ home }: At) {
  const { query } = useLocation();
  const mine = query.by === "me";
  const [list] = useApi<Done[]>(`/api/groups/applications/decided${mine ? "?by=me" : ""}`);
  const about = (a: Done) => ({ name: a.name, date: day(a.decidedAt), who: a.decidedBy ?? "" });
  return (
    <Screen title={mine ? t("我审核过的") : t("建群申请")} back={[ROOT, t("管理")]} home={home}>
      {!mine && <Both home={home} on="decided" />}
      <Wait result={list}>
        {(all) => {
          const yes = all.filter((a) => a.status === "approved");
          const no = all.filter((a) => a.status === "rejected");
          return (
            <>
              {all.length === 0 && <Nothing title={t("没有申请")} />}
              {yes.length > 0 && (
                <>
                  <Head title={t("已通过@manage")} />
                  <div class="rl-list">
                    {yes.map((a) => (
                      <Row
                        key={a.id}
                        label={a.groupName}
                        sub={t("{name} · {date} 由 {who} 通过", about(a))}
                        end={a.slug ? t("已建群") : <Tag tone="amber">{t("还没建群")}</Tag>}
                        href={a.slug ? `${ROOT}/groups/${a.slug}` : `${ROOT}/applications/${a.id}`}
                      />
                    ))}
                  </div>
                </>
              )}
              {no.length > 0 && (
                <>
                  <Head title={t("已拒绝@manage")} />
                  <div class="rl-list">
                    {no.map((a) => (
                      <Row
                        key={a.id}
                        label={a.groupName}
                        sub={t("{name} · {date} 由 {who} 拒绝", about(a))}
                        href={`${ROOT}/applications/${a.id}`}
                      />
                    ))}
                  </div>
                </>
              )}
            </>
          );
        }}
      </Wait>
    </Screen>
  );
}

interface Detail extends Waiting {
  email?: string;
  decidedAt: string | null;
  decidedBy: string | null;
  note: string | null;
  slug: string | null;
  applicant: { since: string; joined: number; owns: number; before: number; refused: number };
}
function OneApplication({ home, reload, id }: At & { id: string }) {
  const [result, again] = useApi<Detail>(`/api/groups/applications/${encodeURIComponent(id)}`);
  const [note, setNote] = useState("");
  const { busy, error, run } = useAction();
  async function decide(a: Detail, what: "approve" | "reject") {
    const sure = what === "approve" ? tk("通过「{name}」的建群申请？") : tk("拒绝「{name}」的建群申请？");
    if (!(await ask(t(sure, { name: a.groupName })))) return;
    await run(() => api(`/api/groups/applications/${a.id}/${what}`, { note }));
    again();
    reload();
  }
  return (
    <Screen
      title={result.state === "ok" ? result.data.groupName : t("建群申请")}
      back={[`${ROOT}/applications`, t("建群申请")]}
      home={home}
    >
      <Wait result={result}>
        {(a) => (
          <>
            <div class="rl-card">
              <p>{a.intro}</p>
            </div>
            <div class="rl-list">
              <Row label={t("常打的地方")} end={a.place} />
              <Row label={t("大概人数")} end={people(a.size)} />
              <Row label={t("申请时间")} end={dayTime(a.appliedAt)} />
            </div>
            <Head title={t("申请人")} />
            <div class="rl-list">
              <Row label={a.name} sub={a.email} />
              <Row
                label={t("在 Rally 上")}
                end={t("{date} 起，加入了 {n} 个群", { date: day(a.applicant.since), n: a.applicant.joined })}
              />
              <Row
                label={t("以前的申请")}
                end={
                  a.applicant.before
                    ? t("{n} 次，{no} 次没通过", { n: a.applicant.before, no: a.applicant.refused })
                    : t("没有")
                }
              />
              <Row
                label={t("现在做群主的群")}
                end={a.applicant.owns ? t("{n} 个", { n: a.applicant.owns }) : t("没有")}
              />
            </div>
            <Oops error={error} />
            {a.status !== "pending" ? (
              <>
                <Head title={t("处理结果")} />
                <div class="rl-list">
                  <Row
                    label={t(a.status === "approved" ? tk("{date} 由 {who} 通过") : tk("{date} 由 {who} 拒绝"), {
                      date: a.decidedAt ? day(a.decidedAt) : "",
                      who: a.decidedBy ?? "",
                    })}
                  />
                  {a.note && <Row label={t("写给申请人的话")} sub={a.note} />}
                  {a.slug && <Row label={t("看这个群")} href={`${ROOT}/groups/${a.slug}`} />}
                </div>
              </>
            ) : a.mine ? (
              <p class="rl-note">{t(MINE)}</p>
            ) : (
              <>
                <Words plain label={t("写给申请人的话（可以不写）")} value={note} onInput={setNote} />
                <div class="rl-two">
                  <button type="button" class="no" disabled={busy} onClick={() => void decide(a, "reject")}>
                    {t("拒绝")}
                  </button>
                  <button type="button" class="yes" disabled={busy} onClick={() => void decide(a, "approve")}>
                    {t("通过")}
                  </button>
                </div>
              </>
            )}
          </>
        )}
      </Wait>
    </Screen>
  );
}

interface OneOfAll {
  slug: string;
  name: string;
  color: string;
  place: string | null;
  owner: string | null;
  ownerEmail?: string | null;
  members: number;
  createdAt: string;
  stopped: boolean;
}
type Sort = "members" | "created" | "name";
const SORTS: [Sort, string][] = [
  ["members", tk("人数@manage")],
  ["created", tk("建群时间")],
  ["name", tk("名字@manage")],
];
const ORDER: Record<Sort, (a: OneOfAll, b: OneOfAll) => number> = {
  members: (a, b) => b.members - a.members,
  created: (a, b) => b.createdAt.localeCompare(a.createdAt),
  name: (a, b) => a.name.localeCompare(b.name, currentLang()),
};
const KINDS: [string, string, (g: OneOfAll) => boolean][] = [
  ["all", tk("全部@manage"), () => true],
  ["running", tk("使用中"), (g) => !g.stopped],
  ["stopped", tk("已停用@groups"), (g) => g.stopped],
  ["ownerless", tk("没有群主"), (g) => !g.owner],
];
const AT_A_TIME = 20;
/** How the list was left, for coming back to it from a group. */
let left = { find: "", kind: "all", sort: "members" as Sort, shown: AT_A_TIME };

function AllGroups({ home }: At) {
  const [list] = useApi<OneOfAll[]>("/api/groups/all");
  const [view, setView] = useState(left);
  const change = (part: Partial<typeof left>) => {
    left = { ...view, shown: AT_A_TIME, ...part };
    setView(left);
  };
  const wide = useWide();
  const { route } = useLocation();
  return (
    <Screen title={t("所有的群")} back={[ROOT, t("管理")]} home={home} wide>
      <Wait result={list}>
        {(all) => {
          const words = view.find.trim().toLowerCase().split(/\s+/).filter(Boolean);
          const found = all.filter((g) => {
            const text = [g.name, g.slug, g.place, g.owner, g.ownerEmail].join(" ").toLowerCase();
            return words.every((w) => text.includes(w));
          });
          const kind = KINDS.find(([k]) => k === view.kind) ?? KINDS[0]!;
          const rows = found.filter(kind[2]).sort(ORDER[view.sort]);
          const page = rows.slice(0, view.shown);
          return (
            <>
              <input
                type="search"
                class="rl-find"
                placeholder={t("搜群名、群主、地方")}
                aria-label={t("搜群名、群主、地方")}
                value={view.find}
                onInput={(e) => change({ find: (e.target as HTMLInputElement).value })}
              />
              <div class="rl-chips">
                {KINDS.map(([k, label, test]) => {
                  const n = found.filter(test).length;
                  return k === "all" || k === view.kind || n > 0 ? (
                    <button type="button" key={k} aria-pressed={k === view.kind} onClick={() => change({ kind: k })}>
                      {t(label)} <em>{n}</em>
                    </button>
                  ) : null;
                })}
              </div>
              <div class="rl-sort">
                <span>{words.length ? t("找到 {n} 个群", { n: rows.length }) : t("{n} 个群", { n: rows.length })}</span>
                <label>
                  {t("排序")}{" "}
                  <select
                    value={view.sort}
                    onChange={(e) => change({ sort: (e.target as HTMLSelectElement).value as Sort })}
                  >
                    {SORTS.map(([s, label]) => (
                      <option key={s} value={s}>
                        {t(label)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              {page.length === 0 ? (
                <Nothing title={all.length ? t("没有找到群") : t("还没有群")} />
              ) : wide ? (
                <table class="rl-table">
                  <thead>
                    <tr>
                      <th>{t("群@manage")}</th>
                      <th>{t("群主")}</th>
                      <th>{t("常打的地方")}</th>
                      <th class="r">{t("人数@manage")}</th>
                      <th class="r">{t("建群时间")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {page.map((g) => (
                      <tr key={g.slug} onClick={() => route(`${ROOT}/groups/${g.slug}`)}>
                        <td>
                          <a href={`${ROOT}/groups/${g.slug}`} onClick={(e) => e.stopPropagation()}>
                            {g.name}
                          </a>{" "}
                          {g.stopped && <Tag tone="red">{t("已停用@groups")}</Tag>}
                        </td>
                        <td>{g.owner ?? t("没有群主")}</td>
                        <td>{g.place ?? "—"}</td>
                        <td class="r">{many(g.members)}</td>
                        <td class="r">{day(g.createdAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <div class="rl-list">
                  {page.map((g) => (
                    <GroupRow key={g.slug} g={g} sort={view.sort} />
                  ))}
                </div>
              )}
              {rows.length > view.shown && (
                <button type="button" class="rl-more" onClick={() => change({ shown: view.shown + AT_A_TIME })}>
                  {t("再看 {n} 个", { n: Math.min(AT_A_TIME, rows.length - view.shown) })}
                </button>
              )}
            </>
          );
        }}
      </Wait>
    </Screen>
  );
}

/** The number at the end follows the order. */
function GroupRow({ g, sort }: { g: OneOfAll; sort: Sort }) {
  return (
    <a class="rl-group" href={`${ROOT}/groups/${g.slug}`}>
      <span class="rl-face" style={{ "--acc": g.color }} aria-hidden="true">
        {[...g.name.trim()][0] ?? ""}
      </span>
      <span class="rl-name">
        <b>{g.name}</b>
        <small>{[g.owner ?? t("没有群主"), g.place].filter(Boolean).join(" · ")}</small>
      </span>
      {g.stopped && <Tag tone="red">{t("已停用@groups")}</Tag>}
      <span class="rl-num">
        {sort === "created" ? day(g.createdAt) : many(g.members)}
        <small>{sort === "created" ? t("建群日") : t("人@manage")}</small>
      </span>
    </a>
  );
}

interface Note {
  id: number;
  by: string;
  text: string;
  at: string;
  flagged: boolean;
  handled: boolean;
}
interface GroupDetail {
  slug: string;
  name: string;
  color: string;
  createdAt: string;
  owner: string | null;
  ownerEmail?: string | null;
  members: number;
  helpers: number;
  application: { id: number; at: string; by: string | null } | null;
  stopped: { at: string; by: string | null; reason: string | null } | null;
  notes: Note[];
}
const groupApi = (slug: string) => `/api/groups/all/${encodeURIComponent(slug)}`;

function OneGroup({ home, reload, slug }: At & { slug: string }) {
  const [result, again] = useApi<GroupDetail>(groupApi(slug));
  const { busy, error, run } = useAction();
  const boss = home.role === "super";
  const act = async (path: string, body: object = {}) => {
    const done = await run(() => api(path, body));
    again();
    reload();
    return !!done;
  };
  return (
    <Screen
      title={result.state === "ok" ? result.data.name : t("所有的群")}
      back={[`${ROOT}/groups`, t("所有的群")]}
      home={home}
    >
      <Wait result={result}>
        {(g) => (
          <>
            <div class={g.stopped ? "rl-hero off" : "rl-hero"} style={{ "--acc": g.stopped ? "#77777d" : g.color }}>
              <b>{g.stopped ? t("已停用@groups") : t("使用中")}</b>
              {g.stopped && (
                <small>
                  {g.stopped.by
                    ? t("{date} 由 {who} 停用", { date: day(g.stopped.at), who: g.stopped.by })
                    : t("{date} 停用", { date: day(g.stopped.at) })}
                  {g.stopped.reason && ` · ${g.stopped.reason}`}
                </small>
              )}
              <small>{t("{date} 建群", { date: fmtDay(toPacific(g.createdAt).date) })}</small>
              <small>
                {location.host}/g/{g.slug}
              </small>
            </div>
            <div class="rl-nums">
              <div>
                <b>{many(g.members)}</b>
                <small>{t("位成员")}</small>
              </div>
              <div>
                <b>{g.helpers}</b>
                <small>{t("位管理员和组织者")}</small>
              </div>
            </div>
            <Head title={t("群的资料")} />
            <div class="rl-list">
              <Row label={t("群主")} end={g.owner ?? t("没有群主")} />
              {g.ownerEmail && <Row label={t("群主邮箱")} end={g.ownerEmail} />}
              {g.application && (
                <Row
                  label={t("当初的申请")}
                  end={t("{date} 由 {who} 通过", { date: day(g.application.at), who: g.application.by ?? "" })}
                  href={`${ROOT}/applications/${g.application.id}`}
                />
              )}
            </div>
            <Oops error={error} />
            <Notes g={g} boss={boss} busy={busy} act={act} />
            {boss && (
              <>
                <Head title={t("管理")} />
                <div class="rl-list">
                  {g.stopped ? (
                    <Row
                      label={t("恢复这个群")}
                      disabled={busy}
                      onClick={async () => {
                        if (await ask(t("恢复「{name}」？", { name: g.name }))) await act(`${groupApi(slug)}/resume`);
                      }}
                    />
                  ) : (
                    <Row bad label={t("停用这个群")} href={`${ROOT}/stop/${g.slug}`} />
                  )}
                </div>
              </>
            )}
            <p class="rl-lock">
              {t(
                "这里不显示：成员名单、每个人的出勤、收款和账单、球馆账号密码。要看这些，得先是这个群的成员或管理员。",
              )}
            </p>
          </>
        )}
      </Wait>
    </Screen>
  );
}

/** What the two roles wrote about a group. A 审核员 flags it for the 超级管理员, who handles that or notes something down. */
function Notes(props: {
  g: GroupDetail;
  boss: boolean;
  busy: boolean;
  act: (path: string, body?: object) => Promise<boolean>;
}) {
  const { g, boss, busy, act } = props;
  const [text, setText] = useState("");
  async function add(e: Event) {
    e.preventDefault();
    if (await act(`${groupApi(g.slug)}/note`, { text, flagged: !boss })) setText("");
  }
  return (
    <>
      <Head title={boss || g.notes.length ? t("标记和备注") : t("觉得有问题？")} />
      {g.notes.length > 0 && (
        <div class="rl-list">
          {g.notes.map((n) => (
            <div class="rl-row" key={n.id}>
              <span class="rl-what">
                {n.text}
                <small>
                  {t(n.flagged ? tk("{who} 标记") : tk("{who} 备注"), { who: n.by })} · {dayTime(n.at)}
                </small>
              </span>
              {n.flagged &&
                (n.handled ? (
                  <Tag>{t("已处理@manage")}</Tag>
                ) : boss ? (
                  <button
                    type="button"
                    class="rl-small"
                    disabled={busy}
                    onClick={() => void act(`/api/groups/notes/${n.id}/handled`)}
                  >
                    {t("处理好了")}
                  </button>
                ) : (
                  <Tag tone="red">{t("待处理")}</Tag>
                ))}
            </div>
          ))}
        </div>
      )}
      <form class="rl-card" onSubmit={add}>
        <p class="muted">
          {boss ? t("只有超级管理员和审核员看得到。") : t("标记后，超级管理员会在「要处理的」里看到。")}
        </p>
        <Words label={boss ? t("写一条备注") : t("说一下原因")} value={text} onInput={setText} />
        <button type="submit" class="rl-big" disabled={busy || !text.trim()}>
          {boss ? t("记下来") : t("标记这个群")}
        </button>
      </form>
    </>
  );
}

function Stop({ home, reload, slug }: At & { slug: string }) {
  const [result] = useApi<GroupDetail>(groupApi(slug));
  const [reason, setReason] = useState("");
  const { busy, error, run } = useAction();
  const { route } = useLocation();
  const back = `${ROOT}/groups/${slug}`;
  async function stop(e: Event) {
    e.preventDefault();
    if (!(await run(() => api(`${groupApi(slug)}/stop`, { reason })))) return;
    reload();
    route(back, true);
  }
  const name = result.state === "ok" ? result.data.name : slug;
  return (
    <Screen title={t("停用「{name}」？", { name })} back={[back, name]} home={home}>
      <Wait result={result}>
        {(g) => (
          <form onSubmit={stop}>
            <div class="rl-card">
              <p>{t("停用后：")}</p>
              <ul>
                <li>{t("{n} 位成员打不开这个群，也收不到通知", { n: g.members })}</li>
                <li>{t("不再自动提醒、催款")}</li>
                <li>{t("所有资料都留着，随时可以恢复")}</li>
              </ul>
              <Words label={t("原因（会告诉群主）")} value={reason} onInput={setReason} />
            </div>
            <Oops error={error} />
            <button type="submit" class="rl-big bad" disabled={busy || !reason.trim()}>
              {t("停用这个群")}
            </button>
            <a class="rl-more" href={back}>
              {t("先不停用")}
            </a>
          </form>
        )}
      </Wait>
    </Screen>
  );
}

interface Reviewer {
  email: string;
  name: string;
  decided: number;
}
function Reviewers({ home, reload }: At) {
  const [list, again] = useApi<Reviewer[]>("/api/groups/reviewers");
  const [email, setEmail] = useState("");
  const { busy, error, run } = useAction();
  const change = async (what: "add" | "remove", who: string) => {
    const done = await run(() => api(`/api/groups/reviewers/${what}`, { email: who }));
    again();
    reload();
    return !!done;
  };
  async function add(e: Event) {
    e.preventDefault();
    if (await change("add", email)) setEmail("");
  }
  return (
    <Screen title={t("审核员")} back={[ROOT, t("管理")]} home={home}>
      <Wait result={list}>
        {(all) =>
          all.length === 0 ? (
            <Nothing title={t("还没有审核员，申请由你自己处理")} />
          ) : (
            <div class="rl-list">
              {all.map((r) => (
                <div class="rl-row" key={r.email}>
                  <span class="rl-what">
                    {r.name}
                    <small>
                      {r.email} · {r.decided ? t("审核过 {n} 个", { n: r.decided }) : t("还没审核过")}
                    </small>
                  </span>
                  <button
                    type="button"
                    class="rl-small"
                    disabled={busy}
                    onClick={async () => {
                      if (await ask(t("不再让 {email} 当审核员？", { email: r.email })))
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
      <form class="rl-card" onSubmit={add}>
        <h3>{t("添加审核员")}</h3>
        <label class="rl-field">
          {t("Google 邮箱")}
          <input
            type="email"
            value={email}
            autocapitalize="none"
            onInput={(e) => setEmail((e.target as HTMLInputElement).value)}
          />
        </label>
        <Oops error={error} />
        <button type="submit" class="rl-big" disabled={busy || !email.trim()}>
          {t("添加")}
        </button>
      </form>
      <p class="rl-note">
        {t("审核员能通过或拒绝建群申请，能看每个群的概况、标记有问题的群。看不到成员名单和收款，也不能停用群。")}
      </p>
    </Screen>
  );
}

const DID: Record<string, string> = {
  approve: tk("{who} 通过了「{name}」"),
  reject: tk("{who} 拒绝了「{name}」"),
  stop: tk("{who} 停用了「{name}」"),
  resume: tk("{who} 恢复了「{name}」"),
  flag: tk("{who} 标记了「{name}」"),
  note: tk("{who} 给「{name}」写了备注"),
  handled: tk("{who} 处理了「{name}」的标记"),
  add_reviewer: tk("{who} 请 {name} 当审核员"),
  remove_reviewer: tk("{who} 不再让 {name} 当审核员"),
};
function Log({ home }: At) {
  const [list] =
    useApi<{ id: number; at: string; by: string; what: string; subject: string; detail: string | null }[]>(
      "/api/groups/log",
    );
  return (
    <Screen title={t("操作记录")} back={[ROOT, t("管理")]} home={home}>
      <Wait result={list}>
        {(all) =>
          all.length === 0 ? (
            <Nothing title={t("还没有操作记录")} />
          ) : (
            <div class="rl-list">
              {all.map((l) => (
                <Row
                  key={l.id}
                  label={t(DID[l.what] ?? "", { who: l.by, name: l.subject })}
                  sub={[dayTime(l.at), l.detail].filter(Boolean).join(" · ")}
                />
              ))}
            </div>
          )
        }
      </Wait>
    </Screen>
  );
}
