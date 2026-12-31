import { Row } from "../ui/Row";
import { Oops } from "../ui/Oops";
import { Log, Reviewers } from "./manage/people";
import { Delete, NewOwner, OneGroup, Stop } from "./manage/group";
import { type At, type Home, ROOT, SITE, day, tabsOf, waited, waitingIn } from "./manage/common";
import { Applications, Decided, OneApplication, RenameList, WaitingList } from "./manage/applications";
import { Announce } from "./manage/announce";
import { AiUse, AllGroups } from "./manage/groups";
import { useEffect } from "preact/hooks";
import { useLocation } from "preact-iso";
import { GROUP_MESSAGES } from "../groupMessages";
import { useApi } from "../hooks";
import { addMessages, t, tk } from "../lang";
import { signInError } from "./Account";
import { many, usd } from "./Figures";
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
import { Head, Nothing, Screen, type TabsAt, Tag, Wait } from "./RallyLook";
import { ManageDevices } from "./manage/devices";
import { ManageTelegram } from "./manage/telegram";
import { ManageHealth } from "./ManageHealth";
import { managePinOn } from "./ManagePin";
import { useGroups } from "./rally/common";

/**
 * 管理 in Rally (Ke Li 2026-12-24), for the 超级管理员 and the 审核员: /groups/manage, and under it
 * applications[/:id], decided, groups[/:slug], stop/:slug, ai, reviewers and log. It is drawn in Rally's own
 * look (RallyLook.tsx), since to people it is one of Rally's tabs. Server: src/worker/manage.ts, routes/groups.ts.
 */
addMessages(GROUP_MESSAGES);
managePinOn();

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
  // How many wait to be let in, per group: each group's own answer, as Rally's other pages have it.
  const homes = useGroups(false);
  const waits = (slug: string) =>
    (homes.state === "ok" && homes.data.groups.find((g) => g.home === `/g/${slug}`)?.member.waiting) || 0;
  // One group and nothing above the groups: a list of one row is only a step in the way (Ke Li
  // 2026-12-28), so 管理 is that group's. Replaced, so that going back does not land here again.
  const runs = mine.state === "ok" ? mine.data.groups.filter((g) => g.role in RUNS && !g.pending && !g.stopped) : [];
  const only = mine.state === "ok" && runs.length === 1 && !mine.data.role ? runs[0]! : null;
  useEffect(() => {
    if (only) location.replace(`/g/${only.slug}/admin/google`);
  }, [only?.slug]);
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
  const run = runs;
  if (only)
    return (
      <Screen title={t("管理")}>
        <Wait result={{ state: "loading" }}>{() => null}</Wait>
      </Screen>
    );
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
              <Row
                key={g.slug}
                label={g.name}
                sub={
                  waits(g.slug) > 0
                    ? `${t(RUNS[g.role]!)} · ${t("{n} 人待审核", { n: waits(g.slug) })}`
                    : t(RUNS[g.role]!)
                }
                value={waits(g.slug) > 0 && <Tag tone="red">{waits(g.slug)}</Tag>}
                href={`/g/${g.slug}/admin/google`}
              />
            ))}
          </div>
        </>
      )}
      {me.role && (
        <>
          <Head title="Rally" />
          <div class="card set-list bare">
            <Row label={t("全站管理")} value={me.waiting > 0 && <Tag tone="red">{me.waiting}</Tag>} href={SITE} />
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
  if (section === "devices" && boss) return <ManageDevices tabs={tabsOf(home.data)} back={[SITE, t("全站管理")]} />;
  if (section === "telegram" && top) return <ManageTelegram tabs={tabsOf(home.data)} back={[SITE, t("全站管理")]} />;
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
                value={<Tag tone="red">{home.pending}</Tag>}
                href={`${ROOT}/applications`}
              />
            )}
            {home.renames > 0 && (
              <Row label={t("改群名申请")} value={<Tag tone="red">{home.renames}</Tag>} href={`${ROOT}/applications`} />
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
        <Row label={t("所有的群")} value={many(home.groups)} href={`${ROOT}/groups`} />
        <Row label={t("AI 用量")} value={home.ai && usd(home.ai.cost)} href={`${ROOT}/ai`} />
        <Row label={t("建群申请")} href={`${ROOT}/applications`} />
        {home.role === "super" && (
          <>
            <Row
              label={t("网站管理员和审核员")}
              value={t("{n} 位", { n: (home.admins ?? 0) + (home.reviewers ?? 0) })}
              href={`${ROOT}/reviewers`}
            />
            <Row label={t("操作记录")} href={`${ROOT}/log`} />
            <Row label={t("给群主发公告")} href={`${ROOT}/announce`} />
            <Row label={t("Telegram 机器人")} href={`${ROOT}/telegram`} />
          </>
        )}
        <Row label={t("全站设置")} href={`${ROOT}/settings`} />
        <Row
          label={t("健康")}
          bad={!!home.trouble}
          value={home.trouble ? t("{n} 个问题", { n: home.trouble }) : undefined}
          href={`${ROOT}/health`}
        />
        <Row label={t("系统和浏览器")} href={`${ROOT}/devices`} />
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
        <Row label={t("所有的群")} value={many(home.groups)} href={`${ROOT}/groups`} />
        <Row label={t("我审核过的")} value={home.decided} href={`${ROOT}/decided?by=me`} />
      </div>
    </Screen>
  );
}
