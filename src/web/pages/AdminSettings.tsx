import { Together } from "../Together";
import { RetireCard, SecurityPage } from "./admin/settings/security";
import { type GeneralSettings, SubPage, done } from "./admin/settings/common";
import { ForwardingCard, MyPaymentCard, PaymentCard, type PaymentProfile } from "./admin/settings/payment";
import { FiguresIcon, GearIcon, JoinIcon, LockIcon, LooksIcon, PayIcon, ToolsIcon } from "./admin/settings/icons";
import {
  DaysCard,
  InviteDaysCard,
  ShareOutCard,
  GlassCard,
  IdleAlertCard,
  JoinCard,
  LeaveCard,
  LikesCard,
  NamesPage,
  PublicPageCard,
  QueueDayCard,
  QueueViewCard,
  ScoresCard,
  VenueMapsCard,
  ShortcutCard,
  SignupCard,
  TagCard,
  ThemeCard,
  ZoneCard,
} from "./admin/settings/general";
import { AiCapCard, AiCard } from "./admin/settings/ai";
import { PointsCard } from "./admin/settings/points";
import { go } from "../base";
import { api } from "../api";
import { Card, Load, SettingRow } from "../components";
import { OwnerOfferCard } from "./AdminOwner";
import { besideRally } from "../AppTabs";
import { signOutGoogle } from "../GoogleAccount";
import { useRally } from "../site";
import { type Loaded, useApi, useWide } from "../hooks";
import type { ComponentChildren } from "preact";
import { BoardsPage } from "./AdminBoards";
import { ExportCard, SheetsCard } from "./AdminExport";
import { AdminGuide, OrganizerGuide } from "./AdminGuide";
import { DunningCard, SettleDeadlineCard, RemindersCard, TelegramCard, type TelegramStatus } from "./AdminTelegram";
import { t, tk } from "../i18n";
import { goDown, goSide, goUp, useOnReturn } from "../adminNav";
import { MasterDetail } from "../MasterDetail";
import { CourtMapsPage, CourtMapsRow, MapIcon } from "./AdminCourtMaps";
import { GroupFiguresPage } from "./Figures";
import { VersionRow, VersionsPage } from "./AdminVersions";
import { GiftIcon, LotteryPage } from "./AdminLottery";
import { GroupLogPage } from "./AdminGroupLog";

const SUBS = [
  "figures",
  "looks",
  "join",
  "pay",
  "advanced",
  "security",
  "sheets",
  "appNames",
  "boards",
  "versions",
  "courtMaps",
  "lottery",
  "tools",
  "log",
  "notify",
  "remind",
  "queue",
  "play",
  "scores",
  "points",
  "maps",
  "export",
  "ai",
  "invite",
  "guide",
] as const;
type Sub = (typeof SUBS)[number];
/** An admin's 设置 has all but 账号与安全. */
const ADMIN_SUBS = SUBS.filter((s) => s !== "security");

/**
 * 设置 (Ke Li 2026-11-05, option B): one menu, each group on its own page, since these are rarely
 * changed. The sub-page is in the address (?sub=, adminNav.ts): Google sign-in comes back to
 * 账号与安全 that way, and the system's back goes up a level. The menu shows each group's current
 * value; it reloads on the way back.
 */
const PARENT: Partial<Record<Sub, Sub>> = {
  sheets: "export",
  log: "advanced",
  notify: "advanced",
  remind: "advanced",
  queue: "advanced",
  play: "advanced",
  scores: "advanced",
  points: "advanced",
  maps: "advanced",
  export: "advanced",
  ai: "advanced",
  invite: "advanced",
  appNames: "looks",
  boards: "looks",
  courtMaps: "tools",
  lottery: "tools",
};

function useSubPages(from: string | undefined, has: readonly Sub[], reload: () => void) {
  // Only the pages this person's 设置 has: an admin given a link to 账号与安全 gets the menu.
  const sub = has.includes(from as Sub) ? (from as Sub) : null;
  const wide = useWide();
  useOnReturn(sub === null, reload);
  const open = (s: Sub | null) => {
    const up = s === null || PARENT[sub ?? ("" as Sub)] === s;
    if (up) goUp({ tab: "settings", sub: s ?? undefined });
    // From the menu beside an open page (wide screens): in its place. A page under a page goes down.
    else if (wide && !PARENT[s]) goSide({ tab: "settings", sub: s });
    else goDown({ tab: "settings", sub: s });
  };
  // The menu row to highlight: the page open, or the one it belongs under.
  const up = (x: Sub): Sub => (PARENT[x] ? up(PARENT[x]!) : x);
  const top = sub && up(sub);
  return [sub, open, top] as const;
}

/**
 * 设置 → 小工具 (Ke Li 2026-11-17, option A): 球场图 and 抽奖 in one group instead of a card each on
 * the menu, for the Owner and admins. Organizers have no menu and only 球场图, so theirs stays a row.
 */
function ToolsSubPage(props: { open: (s: Sub) => void; back: () => void }) {
  return (
    <SubPage title={t("小工具")} back={props.back}>
      <section class="card set-list">
        <SettingRow icon={<MapIcon />} label={t("球场图")} onClick={() => props.open("courtMaps")} />
        <SettingRow icon={<GiftIcon />} label={t("抽奖")} onClick={() => props.open("lottery")} />
      </section>
    </SubPage>
  );
}

/** 设置 → (小工具 →) 球场图, for everyone in the 管理页 (they all create events). */
function CourtMapsSubPage(props: { base: string; back: () => void; backLabel?: string }) {
  return (
    <SubPage title={t("球场图")} back={props.back} backLabel={props.backLabel}>
      <CourtMapsPage base={props.base} />
    </SubPage>
  );
}

/** 设置 → 小工具 → 抽奖, for the Owner and admins. */
function LotterySubPage(props: { base: string; back: () => void }) {
  return (
    <SubPage title={t("抽奖")} back={props.back} backLabel={t("小工具")}>
      <LotteryPage base={props.base} />
    </SubPage>
  );
}

/** 设置 → 群概况, for the Owner and admins: what 管理 in Rally shows of this group. */
function FiguresSubPage(props: { base: string; back: () => void }) {
  return (
    <SubPage title={t("群概况")} back={props.back}>
      <GroupFiguresPage base={props.base} />
    </SubPage>
  );
}

/** 设置 → 版本和更新记录, for everyone in the 管理页. */
function VersionsSubPage(props: { base: string; back: () => void }) {
  return (
    <SubPage title={t("版本和更新记录")} back={props.back}>
      <VersionsPage base={props.base} />
    </SubPage>
  );
}

function SheetsRow(props: { readOnly?: boolean; open: () => void }) {
  return (
    <Card>
      <button type="button" class="menu-row" onClick={props.open}>
        <span>
          <strong>{t("Google 表格同步")}</strong>
          <small>{props.readOnly ? t("看看每天的备份是否正常") : t("每天把数据备份到你自己的 Google 表格")}</small>
        </span>
        <span class="chevron">›</span>
      </button>
    </Card>
  );
}

/**
 * 退出登录, the last thing in 设置. Beside Rally one signs out of the whole account, which is on Rally's
 * 我的 alone (Ke Li 2026-12-28: what is the account's belongs one level up), so a group there has none.
 */
function SignOut(props: { onClick: () => void }) {
  if (besideRally(useRally())) return null;
  return (
    <button type="button" class="button secondary block" onClick={props.onClick}>
      {t("退出登录")}
    </button>
  );
}

/**
 * The row and page that held the group's look. A group of the website of all groups has only its tag's
 * colour there now, so the name says that (Ke Li 2026-12-28); a website that is one group alone keeps its look.
 * Until the settings are here it has a group's name, so that the row does not change its words on the way.
 */
const looksName = (g: GeneralSettings | null): string =>
  !g || g.tagInTurn ? t("标签颜色和公共页面") : t("外观和公共页面");

/** The group settings both the Owner and admins change, by sub-page. */
function GroupSubPage(props: {
  base: string;
  sub: "looks" | "join" | "appNames" | "boards";
  /** The 外观和公共页面 page's name here. */
  looks: string;
  open: (s: Sub | null) => void;
}) {
  if (props.sub === "boards")
    return (
      <SubPage title={t("排行榜")} back={() => props.open("looks")} backLabel={props.looks}>
        <BoardsPage base={props.base} />
      </SubPage>
    );
  return <SettingsSubPage base={props.base} sub={props.sub} looks={props.looks} open={props.open} />;
}

/** The group sub-pages built on the general settings. */
function SettingsSubPage(props: {
  base: string;
  sub: "looks" | "join" | "appNames";
  looks: string;
  open: (s: Sub | null) => void;
}) {
  const [s] = useApi<GeneralSettings>(`${props.base}/settings`);
  if (props.sub === "appNames")
    return (
      <SubPage title={t("名称")} back={() => props.open("looks")} backLabel={props.looks}>
        <Load result={s}>{(v) => <NamesPage base={props.base} initial={v} />}</Load>
      </SubPage>
    );
  if (props.sub === "looks")
    return (
      <SubPage title={props.looks} back={() => props.open(null)}>
        <Load result={s}>
          {(v) => (
            <>
              {/* A group of the website of all groups has one colour, its tag's: the look and the tab
                  bar's glass are each person's own, under 我的 › 外观 (Ke Li 2026-12-28). A website that
                  is one group alone keeps its Owner's. */}
              {v.tagInTurn ? (
                <TagCard base={props.base} name={v.siteTitle} initial={v.tag ?? null} inTurn={v.tagInTurn} />
              ) : (
                <>
                  <ThemeCard base={props.base} />
                  <GlassCard base={props.base} initial={v.glass} />
                </>
              )}
              <PublicPageCard
                initial={v}
                openNames={() => props.open("appNames")}
                openBoards={() => props.open("boards")}
              />
              {v.timeZoneChanges && v.timeZone && (
                <ZoneCard base={props.base} initial={v.timeZone} mine={!!v.timeZoneMine} />
              )}
            </>
          )}
        </Load>
      </SubPage>
    );
  return (
    <SubPage title={t("入群和报名")} back={() => props.open(null)}>
      <Load result={s}>
        {(v) => (
          <>
            <JoinCard base={props.base} initial={v} />
            <LeaveCard base={props.base} initial={v} />
            <SignupCard base={props.base} initial={v} />
          </>
        )}
      </Load>
    </SubPage>
  );
}

const ADVANCED = ["notify", "remind", "queue", "play", "scores", "points", "maps", "export", "ai", "invite"] as const;
type Adv = (typeof ADVANCED)[number];
const isAdv = (s: Sub | null): s is Adv => ADVANCED.includes(s as Adv);

/**
 * 高级设置 (12/25, page rearrangement): a menu like 设置's own, one row a subject, in place of fifteen
 * cards down one page. The AI row is only for a site that sets its own (not on the website of all groups).
 */
function AdvancedMenu(props: {
  base: string;
  organizer?: boolean;
  /** The settings as the menu above has them. */
  general: Loaded<GeneralSettings>;
  telegram: Loaded<TelegramStatus>;
  open: (s: Sub) => void;
}) {
  const [s] = useApi<GeneralSettings>(`${props.base}/settings`);
  const v = s.state === "ok" ? s.data : null;
  // Which rows there are is the website's and never changes, so the menu above knows it already; only
  // the values wait for the fresh answer. Opened straight from a link, the rows are a group's until it
  // is here: a row that came in later pushed the ones below it down (Ke Li 2026-12-30).
  const rows = v ?? (props.general.state === "ok" ? props.general.data : null);
  const row = (sub: Sub, label: string, value?: ComponentChildren) => (
    <SettingRow label={label} value={value} onClick={() => props.open(sub)} />
  );
  return (
    <section class="card set-list bare">
      {/* How people join is the Owner's and the admins' to set, like 入群设置. */}
      {!props.organizer && row("invite", t("邀请和分享"), v && t("{n} 天", { n: v.inviteDays }))}
      {row("notify", t("通知"), telegramValue(props.telegram))}
      {row("remind", t("提醒设置"))}
      {row("queue", t("球场排队"))}
      {row("play", t("活动和点赞"), v && t("补建 {n} 天", { n: v.pastEventDays }))}
      {row("scores", t("比分记录"), v && (v.scoresOn ? t("开") : t("关")))}
      {row("points", t("群积分"), v && (v.pointsOn ? t("开") : t("关")))}
      {/* `organizer` here is an admin, who may turn it on as the Owner may. */}
      {(!rows || rows.venueMaps !== undefined) && row("maps", t("活动地图"), v && (v.venueMaps ? t("开") : t("关")))}
      {rows && !rows.aiCentral && row("ai", t("AI 和快捷指令"))}
      {row("export", t("导出数据"))}
      {row("log", t("群操作记录"))}
    </section>
  );
}

/** One page of 高级设置. */
function AdvancedPage(props: {
  base: string;
  sub: Adv;
  organizer?: boolean;
  telegram: Loaded<TelegramStatus>;
  reloadTelegram: () => void;
  open: (s: Sub) => void;
}) {
  const [s] = useApi<GeneralSettings>(`${props.base}/settings`);
  const { base, sub } = props;
  const title = {
    notify: t("通知"),
    remind: t("提醒设置"),
    queue: t("球场排队"),
    play: t("活动和点赞"),
    scores: t("比分记录"),
    points: t("群积分"),
    maps: t("活动地图"),
    export: t("导出数据"),
    ai: t("AI 和快捷指令"),
    invite: t("邀请码有效期"),
  }[sub];
  const loaded = (draw: (v: GeneralSettings) => ComponentChildren) => <Load result={s}>{draw}</Load>;
  return (
    <SubPage title={title} back={() => props.open("advanced")} backLabel={t("高级设置")}>
      {sub === "notify" && (
        <TelegramCard
          base={base}
          organizer={props.organizer}
          admin={props.organizer}
          status={props.telegram}
          reload={props.reloadTelegram}
        />
      )}
      {sub === "remind" && <RemindersCard base={base} />}
      {sub === "queue" &&
        loaded((v) => (
          <>
            <IdleAlertCard base={base} initial={v} />
            <QueueViewCard base={base} initial={v} />
            <QueueDayCard base={base} initial={v} />
          </>
        ))}
      {sub === "play" &&
        loaded((v) => (
          <>
            <DaysCard base={base} initial={v} />
            <LikesCard base={base} initial={v} />
          </>
        ))}
      {sub === "scores" && loaded((v) => <ScoresCard base={base} initial={v} />)}
      {/* An admin (`organizer` here) reads the rules; they are the Owner's to set. */}
      {sub === "points" && <PointsCard base={base} readOnly={props.organizer} />}
      {sub === "maps" &&
        loaded((v) => v.venueMaps !== undefined && <VenueMapsCard base={base} initial={v.venueMaps} />)}
      {sub === "invite" &&
        loaded((v) => (
          <>
            <InviteDaysCard base={base} initial={v} />
            <ShareOutCard base={base} initial={v} />
          </>
        ))}
      {sub === "ai" &&
        loaded((v) => (
          <>
            <AiCard base={base} initial={v.ai} />
            <AiCapCard base={base} initial={v.aiDaily} />
            <ShortcutCard base={base} initial={v} />
          </>
        ))}
      {sub === "export" && (
        <>
          <ExportCard base={base} />
          <SheetsRow readOnly={props.organizer} open={() => props.open("sheets")} />
        </>
      )}
    </SubPage>
  );
}

function joinValue(g: Loaded<GeneralSettings>) {
  return g.state === "ok" ? (g.data.autoJoin ? t("入群不需要审核") : t("入群要审核")) : null;
}
function telegramValue(s: Loaded<TelegramStatus>) {
  return s.state === "ok" ? (s.data.connected ? t("Telegram 已连接") : t("Telegram 未连接")) : null;
}
const venmoValue = (name: string | undefined) => (name ? `@${name}` : <span class="muted">{t("未填写")}</span>);

/** 设置 for the Owner: the menu, 使用指南 and 退出登录; everything else one level down. */
export function Settings(props: { base: string; sub?: string; viaGoogle: boolean }) {
  const [general, reloadGeneral] = useApi<GeneralSettings>(`${props.base}/settings`);
  // Shared by the Telegram card and 使用指南's checklist.
  const [telegram, reloadTelegram] = useApi<TelegramStatus>(`${props.base}/telegram`);
  const [sub, open, top] = useSubPages(props.sub, SUBS, () => {
    reloadGeneral();
    reloadTelegram();
  });
  const home = () => open(null);

  async function logout() {
    if (props.viaGoogle) {
      await signOutGoogle().catch(() => go("/login"));
      return;
    }
    await api(`${props.base}/logout`, {}).catch(() => undefined);
    location.reload();
  }

  const detail = (() => {
    if (sub === "looks" || sub === "join" || sub === "appNames" || sub === "boards")
      return (
        <GroupSubPage
          key={sub}
          base={props.base}
          sub={sub}
          looks={looksName(general.state === "ok" ? general.data : null)}
          open={open}
        />
      );
    if (sub === "log")
      return (
        <SubPage title={t("群操作记录")} back={() => open("advanced")} backLabel={t("高级设置")}>
          <GroupLogPage base={props.base} />
        </SubPage>
      );
    if (sub === "sheets")
      return (
        <SubPage title={t("Google 表格同步")} back={() => open("export")} backLabel={t("导出数据")}>
          <SheetsCard base={props.base} />
        </SubPage>
      );
    if (sub === "pay")
      return (
        <SubPage title={t("收款设置")} back={home}>
          <PaymentCard base={props.base} />
          <SettleDeadlineCard base={props.base} />
          <DunningCard base={props.base} />
        </SubPage>
      );
    if (sub === "advanced")
      return (
        <SubPage title={t("高级设置")} back={home}>
          <AdvancedMenu base={props.base} general={general} telegram={telegram} open={open} />
        </SubPage>
      );
    if (isAdv(sub))
      return (
        <AdvancedPage
          key={sub}
          base={props.base}
          sub={sub}
          telegram={telegram}
          reloadTelegram={reloadTelegram}
          open={open}
        />
      );
    if (sub === "guide")
      return (
        <SubPage title={t("使用指南")} back={home}>
          <AdminGuide base={props.base} telegram={telegram} go={open} />
        </SubPage>
      );
    if (sub === "security") return <SecurityPage base={props.base} viaGoogle={props.viaGoogle} back={home} />;
    if (sub === "figures") return <FiguresSubPage base={props.base} back={home} />;
    if (sub === "versions") return <VersionsSubPage base={props.base} back={home} />;
    if (sub === "tools") return <ToolsSubPage open={open} back={home} />;
    if (sub === "courtMaps")
      return <CourtMapsSubPage base={props.base} back={() => open("tools")} backLabel={t("小工具")} />;
    if (sub === "lottery") return <LotterySubPage base={props.base} back={() => open("tools")} />;

    return null;
  })();
  const g = general.state === "ok" ? general.data : null;
  return (
    <MasterDetail detail={detail} empty={t("在左边选一项设置")}>
      <section class="card set-list">
        <SettingRow
          icon={<FiguresIcon />}
          label={t("群概况")}
          current={top === "figures"}
          onClick={() => open("figures")}
        />
        <SettingRow
          icon={<LooksIcon />}
          label={looksName(g)}
          value={g?.siteTitle}
          current={top === "looks"}
          onClick={() => open("looks")}
        />
        <SettingRow
          icon={<JoinIcon />}
          label={t("入群和报名")}
          value={joinValue(general)}
          current={top === "join"}
          onClick={() => open("join")}
        />
        <SettingRow
          icon={<PayIcon />}
          label={t("收款设置")}
          value={g && venmoValue(g.venmoUsername)}
          current={top === "pay"}
          onClick={() => open("pay")}
        />
        <SettingRow
          icon={<ToolsIcon />}
          label={t("小工具")}
          value={t("球场图 · 抽奖")}
          current={top === "tools"}
          onClick={() => open("tools")}
        />
        <SettingRow
          icon={<GearIcon />}
          label={t("高级设置")}
          value={telegramValue(telegram)}
          current={top === "advanced"}
          onClick={() => open("advanced")}
        />
        <SettingRow
          icon={<LockIcon />}
          label={t("账号与安全")}
          current={top === "security"}
          onClick={() => open("security")}
        />
      </section>
      <VersionRow base={props.base} current={top === "versions"} onClick={() => open("versions")} />
      {/* 使用指南 is a row and a page of its own (12/25): the menu stays one screen. */}
      <section class="card set-list bare">
        <SettingRow label={t("使用指南")} current={top === "guide"} onClick={() => open("guide")} />
      </section>
      <SignOut onClick={logout} />
    </MasterDetail>
  );
}

/**
 * 设置 for an organizer (design §10.2): their own payment settings with the Venmo forwarding steps,
 * their Telegram, and 不再当组织者. The group's settings, export and passwords stay the Owner's.
 */
export function OrganizerSettings(props: { base: string; sub?: string }) {
  // Their 设置 has no menu, only this one page below it.
  if (props.sub === "versions") return <VersionsSubPage base={props.base} back={() => goUp({ tab: "settings" })} />;
  if (props.sub === "courtMaps") return <CourtMapsSubPage base={props.base} back={() => goUp({ tab: "settings" })} />;
  return <OrganizerSettingsPage base={props.base} />;
}

function OrganizerSettingsPage(props: { base: string }) {
  // One read for both cards, so saving the payment settings refreshes the forwarding status too.
  const [profile, reload] = useApi<PaymentProfile>(`${props.base}/payment-profile`);
  const p = profile.state === "ok" ? profile.data : null;
  // Shared with 给组织者的说明 the same way, so connecting Telegram ticks its step.
  const [telegram, reloadTelegram] = useApi<TelegramStatus>(`${props.base}/telegram`);
  return (
    <Together paths={[]} known={profile.state !== "loading" && telegram.state !== "loading"}>
      <MyPaymentCard base={props.base} profile={profile} reload={reload} />
      <ForwardingCard profile={p} />
      <TelegramCard base={props.base} organizer status={telegram} reload={reloadTelegram} />
      <CourtMapsRow onClick={() => goDown({ tab: "settings", sub: "courtMaps" })} />
      <VersionRow base={props.base} onClick={() => goDown({ tab: "settings", sub: "versions" })} />
      <OrganizerGuide
        payment={done(profile, (d) => !!d.venmoUsername && !!d.venmoEmail)}
        forwarding={done(profile, (d) => !!d.lastVenmoEmailAt)}
        telegram={done(telegram, (d) => (d.botReady ? d.connected : null))}
      />
      <RetireCard base={props.base} />
      <SignOut onClick={() => signOutGoogle().catch(() => go("/login"))} />
    </Together>
  );
}

/**
 * 设置 for an admin (admin-role.zh.md): the setup checklist, then the same menu as the Owner's without
 * 账号与安全. 收款设置 holds their own payment settings and the Venmo forwarding; 高级设置 their own
 * Telegram, the group's reminders, export and the Sheets status. The password, admin link, backup
 * key, the Owner's Google sign-in and payment settings, and 清空数据 stay the Owner's.
 */
export function AdminRoleSettings(props: { base: string; sub?: string }) {
  const [profile, reload] = useApi<PaymentProfile>(`${props.base}/payment-profile`);
  const p = profile.state === "ok" ? profile.data : null;
  const [telegram, reloadTelegram] = useApi<TelegramStatus>(`${props.base}/telegram`);
  const [general, reloadGeneral] = useApi<GeneralSettings>(`${props.base}/settings`);
  const [sub, open, top] = useSubPages(props.sub, ADMIN_SUBS, () => {
    reloadGeneral();
    reloadTelegram();
  });
  const home = () => open(null);

  const detail = (() => {
    if (sub === "looks" || sub === "join" || sub === "appNames" || sub === "boards")
      return (
        <GroupSubPage
          key={sub}
          base={props.base}
          sub={sub}
          looks={looksName(general.state === "ok" ? general.data : null)}
          open={open}
        />
      );
    if (sub === "log")
      return (
        <SubPage title={t("群操作记录")} back={() => open("advanced")} backLabel={t("高级设置")}>
          <GroupLogPage base={props.base} />
        </SubPage>
      );
    if (sub === "sheets")
      return (
        <SubPage title={t("Google 表格同步")} back={() => open("export")} backLabel={t("导出数据")}>
          <SheetsCard base={props.base} readOnly />
        </SubPage>
      );
    if (sub === "pay")
      return (
        <SubPage title={t("收款设置")} back={home}>
          <MyPaymentCard base={props.base} profile={profile} reload={reload} />
          <ForwardingCard profile={p} />
          <SettleDeadlineCard base={props.base} />
          <DunningCard base={props.base} />
        </SubPage>
      );
    if (sub === "advanced")
      return (
        <SubPage title={t("高级设置")} back={home}>
          <AdvancedMenu base={props.base} organizer general={general} telegram={telegram} open={open} />
        </SubPage>
      );
    if (isAdv(sub))
      return (
        <AdvancedPage
          key={sub}
          base={props.base}
          sub={sub}
          organizer
          telegram={telegram}
          reloadTelegram={reloadTelegram}
          open={open}
        />
      );
    if (sub === "guide")
      return (
        <SubPage title={t("给管理员的说明")} back={home}>
          <OrganizerGuide
            admin
            go={open}
            payment={done(profile, (d) => !!d.venmoUsername && !!d.venmoEmail)}
            forwarding={done(profile, (d) => !!d.lastVenmoEmailAt)}
            telegram={done(telegram, (d) => (d.botReady ? d.connected : null))}
          />
        </SubPage>
      );
    if (sub === "figures") return <FiguresSubPage base={props.base} back={home} />;
    if (sub === "versions") return <VersionsSubPage base={props.base} back={home} />;
    if (sub === "tools") return <ToolsSubPage open={open} back={home} />;
    if (sub === "courtMaps")
      return <CourtMapsSubPage base={props.base} back={() => open("tools")} backLabel={t("小工具")} />;
    if (sub === "lottery") return <LotterySubPage base={props.base} back={() => open("tools")} />;

    return null;
  })();
  const g = general.state === "ok" ? general.data : null;
  return (
    <MasterDetail detail={detail} empty={t("在左边选一项设置")}>
      {/* The offer comes first when there is one, so the rows wait to know. */}
      <Together paths={[]} known={general.state !== "loading"}>
        {g?.ownerOffer && <OwnerOfferCard base={props.base} offer={g.ownerOffer} />}
        <section class="card set-list">
          <SettingRow
            icon={<FiguresIcon />}
            label={t("群概况")}
            current={top === "figures"}
            onClick={() => open("figures")}
          />
          <SettingRow
            icon={<PayIcon />}
            label={t("收款设置")}
            value={p && venmoValue(p.venmoUsername ?? undefined)}
            current={top === "pay"}
            onClick={() => open("pay")}
          />
          <SettingRow
            icon={<LooksIcon />}
            label={looksName(g)}
            value={g?.siteTitle}
            current={top === "looks"}
            onClick={() => open("looks")}
          />
          <SettingRow
            icon={<JoinIcon />}
            label={t("入群和报名")}
            value={joinValue(general)}
            current={top === "join"}
            onClick={() => open("join")}
          />
          <SettingRow
            icon={<ToolsIcon />}
            label={t("小工具")}
            value={t("球场图 · 抽奖")}
            current={top === "tools"}
            onClick={() => open("tools")}
          />
          <SettingRow
            icon={<GearIcon />}
            label={t("高级设置")}
            value={telegramValue(telegram)}
            current={top === "advanced"}
            onClick={() => open("advanced")}
          />
        </section>
        <VersionRow base={props.base} current={top === "versions"} onClick={() => open("versions")} />
        <section class="card set-list bare">
          <SettingRow label={t("给管理员的说明")} current={top === "guide"} onClick={() => open("guide")} />
        </section>
        <RetireCard base={props.base} title={tk("管理员")} />
        <SignOut onClick={() => signOutGoogle().catch(() => go("/login"))} />
      </Together>
    </MasterDetail>
  );
}
