import { useEffect, useState } from "preact/hooks";
import { useLocation } from "preact-iso";
import type { AiPrices } from "../../shared/ai";
import { type Activity, type AiMonth, type Figures, type FigureUse, spentOn, type Spent } from "../../shared/figures";
import { groupNo } from "../../shared/groupNumber";
import { toLocal } from "../../shared/time";
import { api } from "../api";
import { ask } from "../ask";
import { useAction } from "../components";
import { GROUP_MESSAGES } from "../groupMessages";
import { useApi } from "../hooks";
import { addMessages, fmtDay, t, tk } from "../lang";
import { signInError } from "./Account";
import { ACTIVITY, Estimate, GroupFigures, lastAndNext, many, MonthBars, Share, short, shortDay, usd } from "./Figures";
import { type Application, sizeText } from "./Groups";
import { deviceZone, zoneLabel } from "../zones";
import { KEPT_DAYS } from "../../shared/groupEnd";
import {
  GroupLimit,
  SiteAi,
  SiteLimits,
  SiteNewGroups,
  SitePrices,
  SiteSettings,
  SiteShortcut,
} from "./ManageSettings";
import { Head, Nothing, Oops, Row, Screen, type TabsAt, Tag, Wait } from "./RallyLook";
import { WEBSITE_TZ } from "../zone";
import { ManageHealth } from "./ManageHealth";
import { managePinOn } from "./ManagePin";

/**
 * 管理 in Rally (Ke Li 2026-12-24), for the 超级管理员 and the 审核员: /groups/manage, and under it
 * applications[/:id], decided, groups[/:slug], stop/:slug, ai, reviewers and log. It is drawn in Rally's own
 * look (RallyLook.tsx), since to people it is one of Rally's tabs. Server: src/worker/manage.ts, routes/groups.ts.
 */
addMessages(GROUP_MESSAGES);
managePinOn();

const ROOT = "/groups/manage";
/** 全站管理, one row down from 管理 (Ke Li 2026-12-24). */
const SITE = `${ROOT}/site`;

interface Home {
  /** A 网站管理员 ("admin") sees what the 超级管理员 does, but for who is named and the record. */
  role: "super" | "admin" | "reviewer";
  rally: boolean;
  pending: number;
  oldest: string | null;
  /** New names of groups that wait for review. */
  renames: number;
  decided: number;
  groups: number;
  /** For who runs the website only. */
  stopped?: number;
  members?: number;
  reviewers?: number;
  admins?: number;
  flags?: { id: number; text: string; by: string; slug: string; name: string }[];
  active?: number;
  events?: number;
  /** This month's. */
  ai?: Spent;
  /** Groups whose AI cost shot up. */
  rising?: { slug: string; name: string }[];
  /** How many problems the last check of all groups found (管理 › 健康). */
  trouble?: number;
  /** Stopped for 90 days, their Owners reminded: only the 超级管理员 is told, who alone deletes. */
  deletable?: { slug: string; name: string; stoppedAt: string }[];
  /** The month's AI budget, and whether spending is near it (80%) or over. */
  budget?: { limit: number; level: "near" | "over" | null } | null;
}
const waitingIn = (h: Home) =>
  h.pending + h.renames + (h.flags?.length ?? 0) + (h.rising?.length ?? 0) + (h.deletable?.length ?? 0);
const tabsOf = (h: Home): TabsAt => ({ on: "manage", waiting: waitingIn(h) });
interface Waiting extends Application {
  name: string;
  mine: boolean;
}

function Words(props: { label: string; value: string; onInput: (v: string) => void }) {
  return (
    <label class="field">
      <span>{props.label}</span>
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
// When something was done, by the clock of whoever reads it: the groups are in zones of their own, and
// so are the people above them. Only the AI month stays the website's (Pacific time).
const day = (iso: string) => shortDay(toLocal(iso, deviceZone()).date);
const dayTime = (iso: string) => `${day(iso)} ${toLocal(iso, deviceZone()).time}`;
function waited(iso: string): string {
  const hours = Math.floor((Date.now() - Date.parse(iso)) / 3_600_000);
  if (hours < 1) return t("不到 1 小时");
  return hours < 24 ? t("{n} 小时", { n: hours }) : t("{n} 天", { n: Math.floor(hours / 24) });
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

// ---- The pages ----

/**
 * 管理 is one place (Ke Li 2026-12-24, 方案 B): the groups this person runs, each leading to its own
 * 管理, and one row to 全站管理 for who has a role above the groups. A group's 设置 ends with the same two
 * (AdminBeyond.tsx), so it is the same wherever it is opened.
 */
interface Mine {
  role: Home["role"] | null;
  rally: boolean;
  waiting: number;
  manages: boolean;
  groups: { slug: string; name: string; role: string; pending: boolean; stopped: boolean }[];
}
const RUNS: Record<string, string> = { owner: tk("群主"), admin: tk("管理员"), organizer: tk("组织者") };
function MineHome() {
  const [mine] = useApi<Mine>("/api/groups");
  if (mine.state === "error" && mine.code === "login_required")
    return (
      <Screen title={t("管理")}>
        <div class="card">
          <p>{t("登录以后才能管理。")}</p>
          <Oops error={signInError()} />
          <a class="button block" href={`/api/auth/google?next=${ROOT}`} rel="external">
            {t("用 Google 登录")}
          </a>
        </div>
      </Screen>
    );
  if (mine.state !== "ok")
    return (
      <Screen title={t("管理")}>
        <Wait result={mine}>{() => null}</Wait>
      </Screen>
    );
  const me = mine.data;
  const run = me.groups.filter((g) => g.role in RUNS && !g.pending && !g.stopped);
  const tabs: TabsAt = { on: "manage", waiting: me.role || me.manages ? me.waiting : null };
  return (
    <Screen title={t("管理")} tabs={tabs}>
      {run.length === 0 && !me.role && (
        <Nothing title={t("你还没有要管理的群")}>{t("当了群主、管理员或组织者以后，那个群会出现在这里。")}</Nothing>
      )}
      {run.length > 0 && (
        <>
          <Head title={t("我管理的群")} />
          <div class="card set-list bare">
            {run.map((g) => (
              <Row key={g.slug} label={g.name} sub={t(RUNS[g.role]!)} href={`/g/${g.slug}/admin/google`} />
            ))}
          </div>
        </>
      )}
      {me.role && (
        <>
          <Head title="Rally" />
          <div class="card set-list bare">
            <Row
              label={t("全站管理")}
              sub={t("建群申请、所有的群、全站设置")}
              end={me.waiting > 0 && <Tag tone="red">{me.waiting}</Tag>}
              href={SITE}
            />
          </div>
        </>
      )}
    </Screen>
  );
}

export function Manage(props: { section?: string; id?: string }) {
  return props.section ? <SiteManage {...props} /> : <MineHome />;
}

function SiteManage(props: { section?: string; id?: string }) {
  const [home, reload] = useApi<Home>("/api/groups/manage");
  const { path } = useLocation();
  useEffect(() => window.scrollTo(0, 0), [path]);

  if (home.state !== "ok") {
    const signIn = home.state === "error" && home.code === "login_required";
    return (
      <Screen title={t("管理")}>
        {signIn ? (
          <div class="card">
            <p>{t("登录以后才能管理。")}</p>
            <Oops error={signInError()} />
            <a class="button block" href={`/api/auth/google?next=${path}`} rel="external">
              {t("用 Google 登录")}
            </a>
          </div>
        ) : home.state === "error" && home.code === "forbidden" ? (
          <Nothing title={t("这里只有超级管理员、网站管理员和审核员能看。")} />
        ) : (
          <Wait result={home}>{() => null}</Wait>
        )}
      </Screen>
    );
  }
  const at = { home: home.data, reload };
  const boss = home.data.role !== "reviewer";
  const top = home.data.role === "super";
  const { section, id } = props;
  if (section === "applications") return id ? <OneApplication key={id} {...at} id={id} /> : <Applications {...at} />;
  if (section === "decided") return <Decided {...at} />;
  if (section === "groups") return id ? <OneGroup key={id} {...at} slug={id} /> : <AllGroups {...at} />;
  if (section === "stop" && id && boss) return <Stop key={id} {...at} slug={id} />;
  if (section === "delete" && id && top) return <Delete key={id} {...at} slug={id} />;
  if (section === "owner" && id && top) return <NewOwner key={id} {...at} slug={id} />;
  if (section === "ai" && boss) return <AiUse {...at} />;
  if (section === "reviewers" && top) return <Reviewers {...at} />;
  if (section === "log" && top) return <Log {...at} />;
  if (section === "announce" && top) return <Announce {...at} />;
  if (section === "health" && boss)
    return (
      <ManageHealth
        tabs={tabsOf(home.data)}
        back={[SITE, t("全站管理")]}
        groupAt={(slug) => `${ROOT}/groups/${slug}`}
      />
    );
  if (section === "settings" && boss) {
    const page = { tabs: tabsOf(home.data), reload };
    return id === "ai" ? (
      <SiteAi {...page} />
    ) : id === "limits" ? (
      <SiteLimits {...page} />
    ) : id === "prices" ? (
      <SitePrices {...page} />
    ) : id === "new-groups" ? (
      <SiteNewGroups {...page} />
    ) : id === "shortcut" ? (
      <SiteShortcut {...page} />
    ) : (
      <SiteSettings {...page} />
    );
  }
  if (section === "limit" && id && boss)
    return <GroupLimit key={id} tabs={tabsOf(home.data)} reload={reload} slug={id} />;
  return boss ? <BossHome {...at} /> : <ReviewerHome {...at} />;
}
interface At {
  home: Home;
  /** After something changed that the first page or the number on the tab shows. */
  reload: () => void;
}

function BossHome({ home }: At) {
  const flags = home.flags ?? [];
  const waiting = waitingIn(home);
  return (
    <Screen title={t("全站管理")} back={[ROOT, t("管理")]} tabs={tabsOf(home)}>
      {waiting === 0 ? (
        <Nothing title={t("没有要处理的事")}>{t("有新的建群申请，会发邮件给你，这里也会显示。")}</Nothing>
      ) : (
        <>
          <Head title={t("要处理的")} end={t("{n} 件", { n: waiting })} />
          <div class="card set-list bare">
            {home.pending > 0 && (
              <Row
                label={t("建群申请")}
                sub={home.oldest && t("最早的等了 {time}", { time: waited(home.oldest) })}
                end={<Tag tone="red">{home.pending}</Tag>}
                href={`${ROOT}/applications`}
              />
            )}
            {home.renames > 0 && (
              <Row label={t("改群名申请")} end={<Tag tone="red">{home.renames}</Tag>} href={`${ROOT}/applications`} />
            )}
            {flags.map((f) => (
              <Row
                key={f.id}
                label={t("审核员标记的群")}
                sub={t("「{name}」：{text}", { name: f.name, text: f.text })}
                href={`${ROOT}/groups/${f.slug}`}
              />
            ))}
            {home.rising?.map((g) => (
              <Row
                key={g.slug}
                label={t("AI 花销突然变多")}
                sub={t("「{name}」比上个月多一倍以上", { name: g.name })}
                href={`${ROOT}/groups/${g.slug}`}
              />
            ))}
            {home.deletable?.map((g) => (
              <Row
                key={g.slug}
                label={t("停用满 {n} 天，可以删除", { n: KEPT_DAYS })}
                sub={t("「{name}」{date} 停用", { name: g.name, date: day(g.stoppedAt) })}
                href={`${ROOT}/groups/${g.slug}`}
              />
            ))}
          </div>
        </>
      )}
      {home.budget?.level && (
        <div class="card set-list bare">
          <Row
            bad={home.budget.level === "over"}
            label={home.budget.level === "over" ? t("本月 AI 花销超过预算了") : t("本月 AI 花销快到预算了")}
            sub={t("已花 {spent}，预算 {limit}", { spent: usd(home.ai?.cost ?? null), limit: usd(home.budget.limit) })}
            href={`${ROOT}/ai`}
          />
        </div>
      )}
      <Head title={t("总览")} />
      <div class="rl-nums">
        <div>
          <b>{many(home.groups)}</b>
          <small>{t("个群，{n} 个活跃", { n: many(home.active ?? 0) })}</small>
        </div>
        <div>
          <b>{many(home.members ?? 0)}</b>
          <small>{t("位成员")}</small>
        </div>
        <div>
          <b>{many(home.events ?? 0)}</b>
          <small>{t("场活动，近 30 天")}</small>
        </div>
        <div>
          <b>{usd(home.ai?.cost ?? null)}</b>
          <small>{t("本月 AI")}</small>
        </div>
      </div>
      <div class="card set-list bare">
        <Row label={t("所有的群")} end={many(home.groups)} href={`${ROOT}/groups`} />
        <Row label={t("AI 用量")} end={home.ai && usd(home.ai.cost)} href={`${ROOT}/ai`} />
        <Row label={t("建群申请")} href={`${ROOT}/applications`} />
        {home.role === "super" && (
          <>
            <Row
              label={t("网站管理员和审核员")}
              end={t("{n} 位", { n: (home.admins ?? 0) + (home.reviewers ?? 0) })}
              href={`${ROOT}/reviewers`}
            />
            <Row label={t("操作记录")} href={`${ROOT}/log`} />
            <Row label={t("给群主发公告")} href={`${ROOT}/announce`} />
          </>
        )}
        <Row label={t("全站设置")} href={`${ROOT}/settings`} />
        <Row
          label={t("健康")}
          bad={!!home.trouble}
          end={home.trouble ? t("{n} 个问题", { n: home.trouble }) : undefined}
          href={`${ROOT}/health`}
        />
      </div>
    </Screen>
  );
}

function ReviewerHome({ home, reload }: At) {
  return (
    <Screen title={t("全站管理")} back={[ROOT, t("管理")]} tabs={tabsOf(home)}>
      {home.pending + home.renames === 0 ? (
        <Nothing title={t("没有要处理的事")}>{t("有新的建群申请，会发邮件给你，这里也会显示。")}</Nothing>
      ) : (
        <>
          <Head
            title={t("待审核")}
            end={<a href={`${ROOT}/applications`}>{t("{n} 个 · 全部 ›", { n: home.pending + home.renames })}</a>}
          />
          {home.renames > 0 && <RenameList reload={reload} />}
          {home.pending > 0 && <WaitingList reload={reload} first={3} />}
        </>
      )}
      <div class="card set-list bare">
        <Row label={t("所有的群")} end={many(home.groups)} href={`${ROOT}/groups`} />
        <Row label={t("我审核过的")} end={home.decided} href={`${ROOT}/decided?by=me`} />
      </div>
    </Screen>
  );
}

const MINE = tk("这是你自己的申请，要由别人审核。");

/** An application that says all the group needs has its group made by the approval. */
const sureToApprove = (a: Application) =>
  a.groupSlug ? tk("通过「{name}」的建群申请？通过后群马上建好。") : tk("通过「{name}」的建群申请？");

/** The applications waiting, the oldest first, each to approve here or look into. */
function WaitingList(props: { reload: () => void; first?: number }) {
  const [list, again] = useApi<Waiting[]>("/api/groups/applications");
  const { busy, error, run } = useAction();
  async function approve(a: Waiting) {
    if (!(await ask(t(sureToApprove(a), { name: a.groupName })))) return;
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
              <article class="card" key={a.id}>
                <h3>{a.groupName}</h3>
                <p>{a.name}</p>
                <p class="muted">
                  {a.groupSlug && `${a.groupSlug} · `}
                  {a.place} · {people(a.size)} · {t("等了 {time}", { time: waited(a.appliedAt) })}
                </p>
                <p>{a.intro}</p>
                {a.mine && <p class="muted">{t(MINE)}</p>}
                <div class="rl-two">
                  <a class="button secondary" href={`${ROOT}/applications/${a.id}`}>
                    {t("看详情")}
                  </a>
                  {!a.mine && (
                    <button type="button" class="button" disabled={busy} onClick={() => void approve(a)}>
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

interface NewName {
  id: number;
  slug: string;
  number: number | null;
  oldName: string;
  newName: string;
  askedBy: string;
  askedAt: string;
  mine: boolean;
}
/**
 * 改群名 (Ke Li 2026-12-24): the new names that wait, each to let through or not. The group keeps the name
 * it has until then; its 群号 and number stay whatever is decided.
 */
function RenameList(props: { reload: () => void }) {
  const [list, again] = useApi<NewName[]>("/api/groups/renames");
  const { busy, error, run } = useAction();
  async function decide(r: NewName, yes: boolean) {
    const sure = yes
      ? t("把「{old}」改名为「{name}」？通过后各处马上显示新名字。", { old: r.oldName, name: r.newName })
      : t("不让「{old}」改名为「{name}」？这个群继续用现在的名字。", { old: r.oldName, name: r.newName });
    if (!(await ask(sure))) return;
    await run(() => api(`/api/groups/renames/${r.id}/${yes ? "approve" : "reject"}`, {}));
    // Also after an error: someone else may have decided it meanwhile.
    again();
    props.reload();
  }
  return (
    <>
      <Oops error={error} />
      <Wait result={list}>
        {(all) =>
          all.map((r) => (
            <article class="card" key={r.id}>
              <p class="muted">{t("改群名")}</p>
              <h3>
                {r.oldName} → {r.newName}
              </h3>
              <p class="muted">
                {r.number !== null && `${groupNo(r.number)} · `}
                {r.slug} · {r.askedBy} · {t("等了 {time}", { time: waited(r.askedAt) })}
              </p>
              {r.mine && <p class="muted">{t("这是你自己群的改名申请，要由别人审核。")}</p>}
              <div class="rl-two">
                {r.mine ? (
                  <a class="button secondary" href={`${ROOT}/groups/${r.slug}`}>
                    {t("看这个群")}
                  </a>
                ) : (
                  <>
                    <button
                      type="button"
                      class="button secondary"
                      disabled={busy}
                      onClick={() => void decide(r, false)}
                    >
                      {t("不通过")}
                    </button>
                    <button type="button" class="button" disabled={busy} onClick={() => void decide(r, true)}>
                      {t("通过")}
                    </button>
                  </>
                )}
              </div>
            </article>
          ))
        }
      </Wait>
    </>
  );
}

const Both = (props: { home: Home; on: "applications" | "decided" }) => (
  <nav class="rl-seg" aria-label={t("建群申请")}>
    <a href={`${ROOT}/applications`} aria-current={props.on === "applications" ? "page" : undefined}>
      {t("待审核")} {props.home.pending + props.home.renames || ""}
    </a>
    <a href={`${ROOT}/decided`} aria-current={props.on === "decided" ? "page" : undefined}>
      {t("审核过的")}
    </a>
  </nav>
);

function Applications({ home, reload }: At) {
  return (
    <Screen title={t("建群申请")} back={[SITE, t("全站管理")]} tabs={tabsOf(home)}>
      <Both home={home} on="applications" />
      {home.renames > 0 && <RenameList reload={reload} />}
      {(home.pending > 0 || home.renames === 0) && <WaitingList reload={reload} />}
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
    <Screen title={mine ? t("我审核过的") : t("建群申请")} back={[SITE, t("全站管理")]} tabs={tabsOf(home)}>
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
                  <div class="card set-list bare">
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
                  <div class="card set-list bare">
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
  /** The group it made, where it made one. */
  slug: string | null;
  number?: number | null;
  nearby: OneOfAll[];
  applicant: { since: string; joined: number; owns: number; before: number; refused: number };
}
function OneApplication({ home, reload, id }: At & { id: string }) {
  const [result, again] = useApi<Detail>(`/api/groups/applications/${encodeURIComponent(id)}`);
  const [note, setNote] = useState("");
  const { busy, error, run } = useAction();
  async function decide(a: Detail, what: "approve" | "reject") {
    const sure = what === "approve" ? sureToApprove(a) : tk("拒绝「{name}」的建群申请？");
    if (!(await ask(t(sure, { name: a.groupName })))) return;
    await run(() => api(`/api/groups/applications/${a.id}/${what}`, { note }));
    again();
    reload();
  }
  return (
    <Screen
      title={result.state === "ok" ? result.data.groupName : t("建群申请")}
      back={[`${ROOT}/applications`, t("建群申请")]}
      tabs={tabsOf(home)}
    >
      <Wait result={result}>
        {(a) => (
          <>
            <div class="card">
              <p>{a.intro}</p>
            </div>
            <div class="card set-list bare">
              {a.groupSlug && (
                <>
                  <Row label={t("群号")} end={a.groupSlug} />
                  <Row label={t("新成员")} end={a.approval === false ? t("直接加入") : t("要群主审核")} />
                  <Row label={t("群主在群里的名字")} end={a.username ?? ""} />
                </>
              )}
              <Row label={t("常打的地方")} end={a.place} />
              {a.timeZone && <Row label={t("时区")} end={zoneLabel(a.timeZone)} />}
              <Row label={t("大概人数")} end={people(a.size)} />
              <Row label={t("申请时间")} end={dayTime(a.appliedAt)} />
            </div>
            <Head title={t("申请人")} />
            <div class="card set-list bare">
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
            {a.nearby.length > 0 && (
              <>
                <Head title={t("附近的群")} />
                <div class="card set-list bare">
                  {a.nearby.map((g) => (
                    <GroupRow key={g.slug} g={g} />
                  ))}
                </div>
              </>
            )}
            <Oops error={error} />
            {a.status !== "pending" ? (
              <>
                <Head title={t("处理结果")} />
                <div class="card set-list bare">
                  <Row
                    label={t(a.status === "approved" ? tk("{date} 由 {who} 通过") : tk("{date} 由 {who} 拒绝"), {
                      date: a.decidedAt ? day(a.decidedAt) : "",
                      who: a.decidedBy ?? "",
                    })}
                  />
                  {a.note && <Row label={t("写给申请人的话")} sub={a.note} />}
                  {a.slug && (
                    <Row
                      label={t("看这个群")}
                      end={a.number == null ? undefined : groupNo(a.number)}
                      href={`${ROOT}/groups/${a.slug}`}
                    />
                  )}
                </div>
              </>
            ) : a.mine ? (
              <p class="muted small rl-note">{t(MINE)}</p>
            ) : (
              <>
                <Words label={t("写给申请人的话（可以不写）")} value={note} onInput={setNote} />
                <div class="rl-two">
                  <button
                    type="button"
                    class="button secondary danger"
                    disabled={busy}
                    onClick={() => void decide(a, "reject")}
                  >
                    {t("拒绝")}
                  </button>
                  <button type="button" class="button" disabled={busy} onClick={() => void decide(a, "approve")}>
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
  number?: number | null;
  name: string;
  color: string;
  place?: string | null;
  owner?: string | null;
  ownerEmail?: string | null;
  members: number;
  createdAt?: string;
  stopped?: boolean;
  activity: Activity;
  last: string | null;
  next: string | null;
  /** In the last 30 days. */
  events: number;
  venues: Figures["venues"];
  /** This month's cost, US$; null when no model it used has a price. */
  ai: number | null;
}
/** The city they play in most, else the venue, else what the application said. */
const where = (g: OneOfAll) => g.venues[0]?.city || g.venues[0]?.name || g.place || "";

type Sort = "recent" | "members" | "ai" | "created";
const SORTS: [Sort, string][] = [
  ["recent", tk("最近活动")],
  ["members", tk("人数@manage")],
  ["ai", tk("AI 花销")],
  ["created", tk("建群时间")],
];
const newest = (a: OneOfAll, b: OneOfAll) => (b.createdAt ?? "").localeCompare(a.createdAt ?? "");
const ORDER: Record<Sort, (a: OneOfAll, b: OneOfAll) => number> = {
  recent: (a, b) => (b.last ?? "").localeCompare(a.last ?? "") || newest(a, b),
  members: (a, b) => b.members - a.members,
  ai: (a, b) => (b.ai ?? -1) - (a.ai ?? -1),
  created: newest,
};
const going = (what: Activity) => (g: OneOfAll) => !g.stopped && g.activity === what;
const KINDS: [string, string, (g: OneOfAll) => boolean][] = [
  ["all", tk("全部@manage"), () => true],
  ["active", ACTIVITY.active, going("active")],
  ["quiet", ACTIVITY.quiet, going("quiet")],
  ["idle", ACTIVITY.idle, going("idle")],
  ["stopped", tk("已停用@groups"), (g) => !!g.stopped],
  ["ownerless", tk("没有群主"), (g) => !g.owner],
];
/** Green 活跃, amber 安静, grey 久没活动, red 已停用. */
function State({ g }: { g: OneOfAll }) {
  const label = g.stopped ? t("已停用@groups") : t(ACTIVITY[g.activity]);
  return <i class={`rl-state ${g.stopped ? "stopped" : g.activity}`} role="img" aria-label={label} title={label} />;
}
const AT_A_TIME = 20;
/** How the list was left, for coming back to it from a group. */
let left = { find: "", kind: "all", sort: "recent" as Sort, shown: AT_A_TIME };

function AllGroups({ home }: At) {
  const [list] = useApi<OneOfAll[]>("/api/groups/all");
  const [view, setView] = useState(left);
  const change = (part: Partial<typeof left>) => {
    left = { ...view, shown: AT_A_TIME, ...part };
    setView(left);
  };
  const wide = useWide();
  const { route } = useLocation();
  const by = (sort: Sort, label: string) => (
    <button type="button" aria-pressed={view.sort === sort} onClick={() => change({ sort })}>
      {label}
      {view.sort === sort && " ↓"}
    </button>
  );
  return (
    <Screen title={t("所有的群")} back={[SITE, t("全站管理")]} tabs={tabsOf(home)} wide>
      <Wait result={list}>
        {(all) => {
          const words = view.find.trim().toLowerCase().split(/\s+/).filter(Boolean);
          const found = all.filter((g) => {
            const text = [g.name, g.slug, g.place, g.owner, g.ownerEmail, ...g.venues.flatMap((v) => [v.name, v.city])]
              .join(" ")
              .toLowerCase();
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
                placeholder={t("搜群名、群主、球馆")}
                aria-label={t("搜群名、群主、球馆")}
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
                      <th class="r">{by("members", t("成员@manage"))}</th>
                      <th class="r">{t("近 30 天活动")}</th>
                      <th>{t("常打的地方")}</th>
                      <th class="r">{by("recent", t("上次活动"))}</th>
                      <th class="r">{by("ai", t("本月 AI"))}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {page.map((g) => (
                      <tr key={g.slug} onClick={() => route(`${ROOT}/groups/${g.slug}`)}>
                        <td>
                          <State g={g} />
                          <a href={`${ROOT}/groups/${g.slug}`} onClick={(e) => e.stopPropagation()}>
                            {g.name}
                          </a>
                        </td>
                        <td>{g.owner ?? t("没有群主")}</td>
                        <td class="r">{many(g.members)}</td>
                        <td class="r">{g.events}</td>
                        <td>{where(g) || "—"}</td>
                        <td class="r">{g.last ? shortDay(g.last) : "—"}</td>
                        <td class="r">{usd(g.ai)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <div class="card set-list bare">
                  {page.map((g) => (
                    <GroupRow key={g.slug} g={g} sort={view.sort} />
                  ))}
                </div>
              )}
              {rows.length > view.shown && (
                <button
                  type="button"
                  class="button secondary block"
                  onClick={() => change({ shown: view.shown + AT_A_TIME })}
                >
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

/** The number at the end follows the order; without one, the line says when they last played. */
function GroupRow({ g, sort }: { g: OneOfAll; sort?: Sort }) {
  const end: Record<Sort, [string, string]> = {
    recent: [g.last ? shortDay(g.last) : "—", t("上次活动")],
    members: [many(g.members), t("人@manage")],
    ai: [usd(g.ai), t("本月 AI")],
    created: [g.createdAt ? day(g.createdAt) : "", t("建群日")],
  };
  const about = sort === "recent" || sort === "created" ? where(g) : lastAndNext({ last: g.last, next: null });
  return (
    <a class="rl-group" href={`${ROOT}/groups/${g.slug}`}>
      <span class="rl-face" style={{ "--acc": g.color }} aria-hidden="true">
        {[...g.name.trim()][0] ?? ""}
      </span>
      <span class="rl-name">
        <b>{g.name}</b>
        <small>
          <State g={g} />
          {[
            g.number != null && groupNo(g.number),
            sort !== "members" && t("{size} 人", { size: many(g.members) }),
            about,
          ]
            .filter(Boolean)
            .join(" · ")}
        </small>
      </span>
      {sort && (
        <span class="rl-num">
          {end[sort][0]}
          <small>{end[sort][1]}</small>
        </span>
      )}
    </a>
  );
}

const USE: Record<FigureUse, string> = { photo: tk("拍照登记"), map: tk("球场图"), notes: tk("发版说明") };
/** AI 用量 of all groups together, for the 超级管理员. */
function AiUse({ home }: At) {
  const [result] = useApi<{
    months: AiMonth[];
    groups: ({ slug: string; name: string; color: string } & Spent)[];
    prices?: AiPrices;
  }>("/api/groups/ai");
  return (
    <Screen title={t("AI 用量")} back={[SITE, t("全站管理")]} tabs={tabsOf(home)}>
      <Wait result={result}>
        {({ months, groups, prices }) => {
          const now = months.find((m) => m.month === toLocal(new Date(), WEBSITE_TZ).date.slice(0, 7));
          const spent = spentOn(now?.used ?? [], prices);
          if (!months.some((m) => m.used.length)) return <Nothing title={t("还没有用过 AI")} />;
          const uses = (Object.keys(USE) as FigureUse[])
            .map((use) => ({
              use,
              ...spentOn(
                (now?.used ?? []).filter((u) => u.use === use),
                prices,
              ),
            }))
            .filter((u) => u.tokens > 0);
          // Shown as money, but as tokens where a model has no price.
          const worth = (s: Spent) => (s.cost === null ? t("{n} token", { n: short(s.tokens) }) : usd(s.cost));
          return (
            <>
              <div class="fg">
                <div class="fg-card">
                  <b class="rl-sum">{usd(spent.cost)}</b>
                  <p>
                    {[
                      t("本月到今天"),
                      t("识别了 {n} 张照片", { n: many(now?.photos ?? 0) }),
                      t("{n} token", { n: short(spent.tokens) }),
                    ].join(" · ")}
                  </p>
                  <MonthBars ai={months} prices={prices} />
                </div>
              </div>
              {uses.length > 0 && (
                <>
                  <Head title={t("用在哪里")} />
                  <div class="fg">
                    <div class="fg-card">
                      {uses.map((u) => (
                        <Share
                          key={u.use}
                          name={t(USE[u.use])}
                          value={worth(u)}
                          part={spent.cost ? (u.cost ?? 0) / spent.cost : u.tokens / spent.tokens}
                        />
                      ))}
                    </div>
                  </div>
                </>
              )}
              {groups.length > 0 && (
                <>
                  <Head title={t("哪些群用得多")} />
                  <div class="card set-list bare">
                    {groups.slice(0, 10).map((g) => (
                      <Row key={g.slug} label={g.name} end={worth(g)} href={`${ROOT}/groups/${g.slug}`} />
                    ))}
                  </div>
                </>
              )}
              <Estimate spent={spent} />
            </>
          );
        }}
      </Wait>
    </Screen>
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
  number?: number | null;
  name: string;
  color: string;
  createdAt: string;
  owner: string | null;
  ownerEmail?: string | null;
  timeZone?: string;
  members: number;
  helpers: number;
  activity: Activity;
  /** Null until the group's own jobs have first sent them. */
  figures: Figures | null;
  /** Its AI cost shot up this month and nobody has said 知道了 yet (only for who runs the website). */
  rising?: boolean;
  application: { id: number; at: string; by: string | null } | null;
  stopped: {
    at: string;
    by: string | null;
    reason: string | null;
    /** The day it can be deleted from, the days until then, and whether it can be now. */
    end?: { on: string; daysLeft: number; ready: boolean } | null;
  } | null;
  notes: Note[];
  /** Its own AI limit a day (0: off), or null as every group's, which is `siteCap`. */
  aiCap: number | null;
  siteCap: number;
}
const groupApi = (slug: string) => `/api/groups/all/${encodeURIComponent(slug)}`;

function OneGroup({ home, reload, slug }: At & { slug: string }) {
  const [result, again] = useApi<GroupDetail>(groupApi(slug));
  const { busy, error, run } = useAction();
  const boss = home.role !== "reviewer";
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
      tabs={tabsOf(home)}
    >
      <Wait result={result}>
        {(g) => (
          <>
            <div class={g.stopped ? "rl-hero off" : "rl-hero"} style={{ "--acc": g.stopped ? "#77777d" : g.color }}>
              <b>{g.stopped ? t("已停用@groups") : t(ACTIVITY[g.activity])}</b>
              {g.stopped && (
                <small>
                  {g.stopped.by
                    ? t("{date} 由 {who} 停用", { date: day(g.stopped.at), who: g.stopped.by })
                    : t("{date} 停用", { date: day(g.stopped.at) })}
                  {g.stopped.reason && ` · ${g.stopped.reason}`}
                </small>
              )}
              {g.stopped?.end && (
                <small>
                  {g.stopped.end.ready
                    ? t("停用已满 {n} 天，群主已收到提醒，可以删除了", { n: KEPT_DAYS })
                    : g.stopped.end.daysLeft > 0
                      ? t("资料保留到 {date}（还有 {n} 天），之后可以删除", {
                          date: day(g.stopped.end.on),
                          n: g.stopped.end.daysLeft,
                        })
                      : t("停用已满 {n} 天，等最后一次提醒发出满 7 天后可以删除", { n: KEPT_DAYS })}
                </small>
              )}
              {g.figures && <small>{lastAndNext(g.figures)}</small>}
              <small>{t("{date} 建群", { date: fmtDay(toLocal(g.createdAt, deviceZone()).date) })}</small>
              <small>
                {g.number != null && `${groupNo(g.number)} · `}
                {location.host}/g/{g.slug}
              </small>
            </div>
            {g.rising && (
              <section class="card" role="status">
                <p>
                  <b>{t("AI 花销突然变多")}</b>
                </p>
                <p class="muted">{t("这个月的 AI 花销比上个月多一倍以上。看过了点「知道了」，这个月不再提醒。")}</p>
                <button
                  type="button"
                  class="button secondary block"
                  disabled={busy}
                  onClick={() => act(`${groupApi(slug)}/rising-seen`)}
                >
                  {t("知道了")}
                </button>
              </section>
            )}
            {g.figures ? (
              <>
                <GroupFigures f={g.figures} />
                {g.stopped && <p class="muted small rl-note">{t("这些是停用以前的数字。")}</p>}
              </>
            ) : (
              <Nothing title={t("数字还没算好")}>{!g.stopped && t("新的群要等一会儿，过一小时再来看。")}</Nothing>
            )}
            <Head title={t("群的资料")} />
            <div class="card set-list bare">
              <Row label={t("群主")} end={g.owner ?? t("没有群主")} />
              {g.ownerEmail && <Row label={t("群主邮箱")} end={g.ownerEmail} />}
              <Row label={t("管理员和组织者")} end={t("{n} 位", { n: g.helpers })} />
              {g.timeZone && <Row label={t("时区")} end={zoneLabel(g.timeZone)} />}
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
                <div class="card set-list bare">
                  <Row
                    label={t("AI 上限")}
                    end={
                      g.aiCap === 0
                        ? t("已关掉 AI")
                        : g.aiCap
                          ? t("每天 {n} 张，单独设的", { n: g.aiCap })
                          : t("每天 {n} 张", { n: g.siteCap })
                    }
                    href={`${ROOT}/limit/${g.slug}`}
                  />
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
                  {home.role === "super" && <Row label={t("指定新群主")} href={`${ROOT}/owner/${g.slug}`} />}
                  {home.role === "super" && g.stopped?.end?.ready && (
                    <Row bad label={t("永久删除这个群")} href={`${ROOT}/delete/${g.slug}`} />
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
        <div class="card set-list bare">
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
                    class="button secondary rl-small"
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
      <form class="card" onSubmit={add}>
        <p class="muted">
          {boss
            ? t("只有超级管理员、网站管理员和审核员看得到。")
            : t("标记后，超级管理员和网站管理员会在「要处理的」里看到。")}
        </p>
        <Words label={boss ? t("写一条备注") : t("说一下原因")} value={text} onInput={setText} />
        <button type="submit" class="button block" disabled={busy || !text.trim()}>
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
    <Screen title={t("停用「{name}」？", { name })} back={[back, name]} tabs={tabsOf(home)}>
      <Wait result={result}>
        {(g) => (
          <form onSubmit={stop}>
            <div class="card">
              <p>{t("停用后：")}</p>
              <ul>
                <li>{t("{n} 位成员打不开这个群，也收不到通知", { n: g.members })}</li>
                <li>{t("不再自动提醒、催款")}</li>
                <li>
                  {t("资料都留着，可以恢复；一直不恢复，满 {n} 天后由超级管理员确认删除，之前会提醒群主导出", {
                    n: KEPT_DAYS,
                  })}
                </li>
              </ul>
              {g.figures && (
                <p class="muted">
                  {t("还有 {n} 场没结束的活动，{bills} 笔没付的账单。", {
                    n: g.figures.going,
                    bills: g.figures.unpaid,
                  })}
                </p>
              )}
              <Words label={t("原因（会告诉群主）")} value={reason} onInput={setReason} />
            </div>
            <Oops error={error} />
            <button type="submit" class="button block danger" disabled={busy || !reason.trim()}>
              {t("停用这个群")}
            </button>
            <a class="button secondary block" href={back}>
              {t("先不停用")}
            </a>
          </form>
        )}
      </Wait>
    </Screen>
  );
}

/**
 * 永久删除: a group stopped for 90 days whose Owner was reminded (Ke Li 2026-12-24: 你确认后删). Only the
 * 超级管理员, with the 管理 PIN, and the 群号 typed again: nothing brings it back.
 */
function Delete({ home, reload, slug }: At & { slug: string }) {
  const [result] = useApi<GroupDetail>(groupApi(slug));
  const [confirm, setConfirm] = useState("");
  const { busy, error, run } = useAction();
  const { route } = useLocation();
  const back = `${ROOT}/groups/${slug}`;
  async function remove(e: Event) {
    e.preventDefault();
    if (!(await run(() => api(`${groupApi(slug)}/delete`, { confirm: confirm.trim() })))) return;
    reload();
    route(`${ROOT}/groups`, true);
  }
  const name = result.state === "ok" ? result.data.name : slug;
  return (
    <Screen title={t("永久删除「{name}」？", { name })} back={[back, name]} tabs={tabsOf(home)}>
      <Wait result={result}>
        {(g) => (
          <form onSubmit={remove}>
            <div class="card">
              <p>{t("删除后找不回来：")}</p>
              <ul>
                <li>{t("这个群的成员、活动、报名、账单和设置全部删除")}</li>
                <li>{t("它的备份也一起删除")}</li>
                <li>{t("{n} 位成员的群组里不再有它", { n: g.members })}</li>
                <li>{t("群号 {slug} 和编号不会再给别的群", { slug: g.slug })}</li>
              </ul>
              <p class="muted">{t("群主会收到一封邮件，说这个群已经删除。")}</p>
              <label class="field">
                <span>{t("输入群号 {slug} 确认", { slug: g.slug })}</span>
                <input
                  value={confirm}
                  autocomplete="off"
                  autocapitalize="off"
                  onInput={(e) => setConfirm((e.target as HTMLInputElement).value)}
                />
              </label>
            </div>
            <Oops error={error} />
            <button type="submit" class="button block danger" disabled={busy || confirm.trim() !== g.slug}>
              {t("永久删除这个群")}
            </button>
            <a class="button secondary block" href={back}>
              {t("先不删除")}
            </a>
          </form>
        )}
      </Wait>
    </Screen>
  );
}

/**
 * 指定新群主 (only the 超级管理员): for a group whose Owner cannot be reached. The new Owner is named by the
 * email of their account and has to be one of the group's admins, so no list of members is shown here.
 */
function NewOwner({ home, reload, slug }: At & { slug: string }) {
  const [result] = useApi<GroupDetail>(groupApi(slug));
  const [email, setEmail] = useState("");
  const [done, setDone] = useState("");
  const { busy, error, run } = useAction();
  const back = `${ROOT}/groups/${slug}`;
  async function name(e: Event) {
    e.preventDefault();
    const changed = await run(() => api<{ owner: string }>(`${groupApi(slug)}/owner`, { email: email.trim() }));
    if (!changed) return;
    setDone(changed.owner);
    reload();
  }
  const group = result.state === "ok" ? result.data.name : slug;
  return (
    <Screen title={t("指定新群主")} back={[back, group]} tabs={tabsOf(home)}>
      <Wait result={result}>
        {(g) =>
          done ? (
            <>
              <div class="card">
                <p>{t("「{group}」的群主现在是 {name}。", { group: g.name, name: done })}</p>
                <p class="muted">{t("新旧两位群主都收到了邮件。")}</p>
              </div>
              <a class="button secondary block" href={back}>
                {t("回到这个群")}
              </a>
            </>
          ) : (
            <form onSubmit={name}>
              <div class="card">
                <p>
                  {t(
                    "群主自己可以在群的「设置 › 账号与安全」里把群交给一位管理员。这里是群主联系不上时用的：你指定后马上生效，不用对方接受。",
                  )}
                </p>
                <ul>
                  <li>{t("新群主得是这个群现在的管理员")}</li>
                  <li>{t("原来的群主变成管理员，负责的活动和收的钱不变")}</li>
                  <li>{t("这个群的安全 PIN 作废，由新群主重新设置")}</li>
                </ul>
                {g.owner && <p class="muted">{t("现在的群主：{name}", { name: g.owner })}</p>}
                <label class="field">
                  <span>{t("新群主账号的邮箱")}</span>
                  <input
                    type="email"
                    value={email}
                    autocomplete="off"
                    autocapitalize="off"
                    onInput={(e) => setEmail((e.target as HTMLInputElement).value)}
                  />
                </label>
              </div>
              <Oops error={error} />
              <button type="submit" class="button block" disabled={busy || !email.trim()}>
                {t("指定为群主")}
              </button>
              <a class="button secondary block" href={back}>
                {t("取消")}
              </a>
            </form>
          )
        }
      </Wait>
    </Screen>
  );
}

interface Reviewer {
  email: string;
  role: "reviewer" | "admin";
  name: string;
  decided: number;
}
const ROLE = { admin: tk("网站管理员"), reviewer: tk("审核员") };
function Reviewers({ home, reload }: At) {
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

/** A long detail (an announcement's words) as its beginning: the whole is on the page it came from. */
const brief = (words: string) => (words.length > 120 ? `${words.slice(0, 120)}…` : words);

/** As the server has them (src/worker/announce.ts). */
const SUBJECT_MAX = 100;
const TEXT_MAX = 4000;
/**
 * 给群主发公告: an email to every group's Owner, written by the 超级管理员 (the review of 2026-12-24,
 * F6). It can't be taken back, so the page says how many it reaches and asks once more.
 */
function Announce({ home }: At) {
  const [result, again] = useApi<{
    owners: number;
    past: { id: number; at: string; subject: string; text: string | null }[];
  }>("/api/groups/announce");
  const [subject, setSubject] = useState("");
  const [text, setText] = useState("");
  const [sent, setSent] = useState<{ to: number; sent: number } | null>(null);
  const { busy, error, run } = useAction();
  return (
    <Screen title={t("给群主发公告")} back={[SITE, t("全站管理")]} tabs={tabsOf(home)}>
      <Wait result={result}>
        {(a) => {
          async function send(e: Event) {
            e.preventDefault();
            if (!(await ask(t("发给 {n} 位群主？发出去就收不回来。", { n: a.owners })))) return;
            const done = await run(() => api<{ to: number; sent: number }>("/api/groups/announce", { subject, text }));
            if (!done) return;
            setSent(done);
            setSubject("");
            setText("");
            again();
          }
          return (
            <>
              <form class="card" onSubmit={send}>
                <p class="muted">
                  {t("用邮件发给每个群的群主，一共 {n} 位，你自己也会收到一份。内容照你写的发，不会翻译。", {
                    n: a.owners,
                  })}
                </p>
                <label class="field">
                  <span>{t("标题")}</span>
                  <input
                    type="text"
                    value={subject}
                    maxLength={SUBJECT_MAX}
                    onInput={(e) => setSubject((e.target as HTMLInputElement).value)}
                  />
                </label>
                <label class="field">
                  <span>{t("内容")}</span>
                  <textarea
                    rows={8}
                    value={text}
                    maxLength={TEXT_MAX}
                    onInput={(e) => setText((e.target as HTMLTextAreaElement).value)}
                  />
                </label>
                <Oops error={error} />
                {sent && (
                  <p role="status">
                    {sent.sent === sent.to
                      ? t("已发给 {n} 位群主。", { n: sent.to })
                      : t("{n} 位群主里有 {failed} 位没有发出去，可以在「健康」里看邮件是否正常。", {
                          n: sent.to,
                          failed: sent.to - sent.sent,
                        })}
                  </p>
                )}
                <button
                  type="submit"
                  class="button block"
                  disabled={busy || !subject.trim() || !text.trim() || a.owners === 0}
                >
                  {t("发送")}
                </button>
              </form>
              {a.past.length > 0 && (
                <>
                  <Head title={t("发过的公告")} />
                  {a.past.map((p) => (
                    <div class="card rl-past" key={p.id}>
                      <h3>{p.subject}</h3>
                      <p class="muted">{dayTime(p.at)}</p>
                      <p class="rl-said rl-lines">{p.text}</p>
                    </div>
                  ))}
                </>
              )}
            </>
          );
        }}
      </Wait>
    </Screen>
  );
}

const DID: Record<string, string> = {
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
  shortcut: tk("{who} 换了卡路里快捷指令"),
  pin: tk("{who} 设了新的管理 PIN"),
  announce: tk("{who} 给所有群主发了公告「{name}」"),
};
type Logged = { id: number; at: string; by: string; what: string; subject: string; detail: string | null };
/** As many as one answer holds (LOG_PAGE in src/worker/manage.ts): a full one may have older ones after it. */
const LOG_PAGE = 100;
function Log({ home }: At) {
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
