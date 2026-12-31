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
import type { ComponentChildren, ComponentType } from "preact";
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

/**
 * The row and page that held the group's look. A group of the website of all groups has only its tag's
 * colour there now, so the name says that (Ke Li 2026-12-28); a website that is one group alone keeps its look.
 * Until the settings are here it has a group's name, so that the row does not change its words on the way.
 */
const looksName = (g: GeneralSettings | null): string =>
  !g || g.tagInTurn ? t("标签颜色和公共页面") : t("外观和公共页面");

function joinValue(g: Loaded<GeneralSettings>) {
  return g.state === "ok" ? (g.data.autoJoin ? t("入群不需要审核") : t("入群要审核")) : null;
}
function telegramValue(s: Loaded<TelegramStatus>) {
  return s.state === "ok" ? (s.data.connected ? t("Telegram 已连接") : t("Telegram 未连接")) : null;
}
const venmoValue = (name: string | undefined) => (name ? `@${name}` : <span class="muted">{t("未填写")}</span>);

type Sub =
  | "figures"
  | "looks"
  | "appNames"
  | "boards"
  | "join"
  | "pay"
  | "tools"
  | "courtMaps"
  | "lottery"
  | "advanced"
  | "invite"
  | "notify"
  | "remind"
  | "queue"
  | "play"
  | "scores"
  | "points"
  | "maps"
  | "ai"
  | "export"
  | "sheets"
  | "log"
  | "security"
  | "guide"
  | "versions";

/** Who has 设置 open, and what the menu and its pages share. */
interface Ctx {
  base: string;
  /** An admin (admin-role.zh.md); otherwise the Owner. */
  admin: boolean;
  viaGoogle: boolean;
  general: Loaded<GeneralSettings>;
  /** The same once it is here. */
  g: GeneralSettings | null;
  telegram: Loaded<TelegramStatus>;
  reloadTelegram: () => void;
  /** An admin's own payment settings; the Owner's come with the group's. */
  profile: Loaded<PaymentProfile>;
  reloadProfile: () => void;
  open: (s: Sub | null) => void;
}

interface PageDef {
  title: (c: Ctx) => string;
  /** The page this one is opened from; none: the menu. */
  under?: Sub;
  icon?: ComponentType;
  /** What its row says it is now. */
  value?: (c: Ctx) => ComponentChildren;
  /** Whether its row is in the menu of 高级设置 (it is unless told otherwise). */
  shown?: (c: Ctx) => boolean;
  /** Only the Owner's: an admin given a link to it gets the menu. */
  owner?: true;
  draw: (c: Ctx) => ComponentChildren;
  /** It draws its own way back and name. */
  whole?: true;
}

/** A page made of the group's settings, asked for anew each time it opens. */
function Fresh(props: { base: string; children: (v: GeneralSettings) => ComponentChildren }) {
  const [s] = useApi<GeneralSettings>(`${props.base}/settings`);
  return <Load result={s}>{props.children}</Load>;
}
const fresh =
  (draw: (v: GeneralSettings, c: Ctx) => ComponentChildren): PageDef["draw"] =>
  (c) => <Fresh base={c.base}>{(v) => draw(v, c)}</Fresh>;
const onOff = (on: boolean | undefined) => (on ? t("开") : t("关"));

/**
 * Every page of 设置 (Ke Li 2026-11-05, option B: one menu, each group on its own page, since these are
 * rarely changed), for the Owner and admins alike. A new page is an entry here: its row in the menu it is
 * under, its name, its way back and its address (?sub=) all come from it. Where the two differ, `admin` says so.
 */
const PAGES: Record<Sub, PageDef> = {
  // 群概况: what 管理 in Rally shows of this group.
  figures: { title: () => t("群概况"), icon: FiguresIcon, draw: (c) => <GroupFiguresPage base={c.base} /> },
  looks: {
    title: (c) => looksName(c.g),
    icon: LooksIcon,
    value: (c) => c.g?.siteTitle,
    draw: fresh((v, c) => (
      <>
        {/* A group of the website of all groups has one colour, its tag's: the look and the tab
            bar's glass are each person's own, under 我的 › 外观 (Ke Li 2026-12-28). A website that
            is one group alone keeps its Owner's. */}
        {v.tagInTurn ? (
          <TagCard base={c.base} name={v.siteTitle} initial={v.tag ?? null} inTurn={v.tagInTurn} />
        ) : (
          <>
            <ThemeCard base={c.base} />
            <GlassCard base={c.base} initial={v.glass} />
          </>
        )}
        <PublicPageCard initial={v} openNames={() => c.open("appNames")} openBoards={() => c.open("boards")} />
        {v.timeZoneChanges && v.timeZone && <ZoneCard base={c.base} initial={v.timeZone} mine={!!v.timeZoneMine} />}
      </>
    )),
  },
  appNames: {
    title: () => t("名称"),
    under: "looks",
    draw: fresh((v, c) => <NamesPage base={c.base} initial={v} />),
  },
  boards: { title: () => t("排行榜"), under: "looks", draw: (c) => <BoardsPage base={c.base} /> },
  join: {
    title: () => t("入群和报名"),
    icon: JoinIcon,
    value: (c) => joinValue(c.general),
    draw: fresh((v, c) => (
      <>
        <JoinCard base={c.base} initial={v} />
        <LeaveCard base={c.base} initial={v} />
        <SignupCard base={c.base} initial={v} />
      </>
    )),
  },
  pay: {
    title: () => t("收款设置"),
    icon: PayIcon,
    value: (c) =>
      c.admin
        ? c.profile.state === "ok" && venmoValue(c.profile.data.venmoUsername ?? undefined)
        : c.g && venmoValue(c.g.venmoUsername),
    draw: (c) => (
      <>
        {c.admin ? (
          <>
            <MyPaymentCard base={c.base} profile={c.profile} reload={c.reloadProfile} />
            <ForwardingCard profile={c.profile.state === "ok" ? c.profile.data : null} />
          </>
        ) : (
          <PaymentCard base={c.base} />
        )}
        <SettleDeadlineCard base={c.base} />
        <DunningCard base={c.base} />
      </>
    ),
  },
  // 小工具 (Ke Li 2026-11-17, option A): 球场图 and 抽奖 in one group instead of a card each on the menu.
  tools: {
    title: () => t("小工具"),
    icon: ToolsIcon,
    value: () => t("球场图 · 抽奖"),
    draw: (c) => (
      <section class="card set-list">
        <SettingRow icon={<MapIcon />} label={t("球场图")} onClick={() => c.open("courtMaps")} />
        <SettingRow icon={<GiftIcon />} label={t("抽奖")} onClick={() => c.open("lottery")} />
      </section>
    ),
  },
  courtMaps: { title: () => t("球场图"), under: "tools", draw: (c) => <CourtMapsPage base={c.base} /> },
  lottery: { title: () => t("抽奖"), under: "tools", draw: (c) => <LotteryPage base={c.base} /> },
  advanced: {
    title: () => t("高级设置"),
    icon: GearIcon,
    value: (c) => telegramValue(c.telegram),
    draw: (c) => <AdvancedMenu {...c} />,
  },
  // Under 高级设置, in the order of its menu.
  invite: {
    title: () => t("邀请和分享"),
    under: "advanced",
    // How people join is the Owner's to set there.
    shown: (c) => !c.admin,
    value: (c) => c.g && t("{n} 天", { n: c.g.inviteDays }),
    draw: fresh((v, c) => (
      <>
        <InviteDaysCard base={c.base} initial={v} />
        <ShareOutCard base={c.base} initial={v} />
      </>
    )),
  },
  notify: {
    title: () => t("通知"),
    under: "advanced",
    value: (c) => telegramValue(c.telegram),
    draw: (c) => (
      <TelegramCard base={c.base} organizer={c.admin} admin={c.admin} status={c.telegram} reload={c.reloadTelegram} />
    ),
  },
  remind: { title: () => t("提醒设置"), under: "advanced", draw: (c) => <RemindersCard base={c.base} /> },
  queue: {
    title: () => t("球场排队"),
    under: "advanced",
    draw: fresh((v, c) => (
      <>
        <IdleAlertCard base={c.base} initial={v} />
        <QueueViewCard base={c.base} initial={v} />
        <QueueDayCard base={c.base} initial={v} />
      </>
    )),
  },
  play: {
    title: () => t("活动和点赞"),
    under: "advanced",
    value: (c) => c.g && t("补建 {n} 天", { n: c.g.pastEventDays }),
    draw: fresh((v, c) => (
      <>
        <DaysCard base={c.base} initial={v} />
        <LikesCard base={c.base} initial={v} />
      </>
    )),
  },
  scores: {
    title: () => t("比分记录"),
    under: "advanced",
    value: (c) => c.g && onOff(c.g.scoresOn),
    draw: fresh((v, c) => <ScoresCard base={c.base} initial={v} />),
  },
  points: {
    title: () => t("群积分"),
    under: "advanced",
    value: (c) => c.g && onOff(c.g.pointsOn),
    // An admin reads the rules; they are the Owner's to set.
    draw: (c) => <PointsCard base={c.base} readOnly={c.admin} />,
  },
  maps: {
    title: () => t("活动地图"),
    under: "advanced",
    // Only where the website can draw them; until the settings are here, as a group's are.
    shown: (c) => !c.g || c.g.venueMaps !== undefined,
    value: (c) => c.g && onOff(c.g.venueMaps),
    draw: fresh((v, c) => v.venueMaps !== undefined && <VenueMapsCard base={c.base} initial={v.venueMaps} />),
  },
  ai: {
    title: () => t("AI 和快捷指令"),
    under: "advanced",
    // Only for a site that sets its own (not on the website of all groups).
    shown: (c) => !!c.g && !c.g.aiCentral,
    draw: fresh((v, c) => (
      <>
        <AiCard base={c.base} initial={v.ai} />
        <AiCapCard base={c.base} initial={v.aiDaily} />
        <ShortcutCard base={c.base} initial={v} />
      </>
    )),
  },
  export: {
    title: () => t("导出数据"),
    under: "advanced",
    draw: (c) => (
      <>
        <ExportCard base={c.base} />
        <SheetsRow readOnly={c.admin} open={() => c.open("sheets")} />
      </>
    ),
  },
  sheets: {
    title: () => t("Google 表格同步"),
    under: "export",
    draw: (c) => <SheetsCard base={c.base} readOnly={c.admin} />,
  },
  log: { title: () => t("群操作记录"), under: "advanced", draw: (c) => <GroupLogPage base={c.base} /> },
  security: {
    title: () => t("账号与安全"),
    icon: LockIcon,
    owner: true,
    whole: true,
    draw: (c) => <SecurityPage base={c.base} viaGoogle={c.viaGoogle} back={() => c.open(null)} />,
  },
  guide: {
    title: (c) => (c.admin ? t("给管理员的说明") : t("使用指南")),
    draw: (c) =>
      c.admin ? (
        <OrganizerGuide
          admin
          go={c.open}
          payment={done(c.profile, (d) => !!d.venmoUsername && !!d.venmoEmail)}
          forwarding={done(c.profile, (d) => !!d.lastVenmoEmailAt)}
          telegram={done(c.telegram, (d) => (d.botReady ? d.connected : null))}
        />
      ) : (
        <AdminGuide base={c.base} telegram={c.telegram} go={c.open} />
      ),
  },
  versions: { title: () => t("版本和更新记录"), draw: (c) => <VersionsPage base={c.base} /> },
};
const SUBS = Object.keys(PAGES) as Sub[];
const ADMIN_SUBS = SUBS.filter((s) => !PAGES[s].owner);

/** The one page that is open, with its name and the way back to what it was opened from. */
function OpenPage(props: { c: Ctx; sub: Sub }) {
  const { c } = props;
  const p = PAGES[props.sub];
  if (p.whole) return <>{p.draw(c)}</>;
  return (
    <SubPage title={p.title(c)} back={() => c.open(p.under ?? null)} backLabel={p.under && PAGES[p.under].title(c)}>
      {p.draw(c)}
    </SubPage>
  );
}

/**
 * Which page is open is in the address (?sub=, adminNav.ts): Google sign-in comes back to 账号与安全 that
 * way, and the system's back goes up a level. The menu shows each group's current value; it reloads on the
 * way back.
 */
function useSubPages(from: string | undefined, has: readonly Sub[], reload: () => void) {
  // Only the pages this person's 设置 has: an admin given a link to 账号与安全 gets the menu.
  const sub = has.includes(from as Sub) ? (from as Sub) : null;
  const wide = useWide();
  useOnReturn(sub === null, reload);
  const open = (s: Sub | null) => {
    const up = s === null || (!!sub && PAGES[sub].under === s);
    if (up) goUp({ tab: "settings", sub: s ?? undefined });
    // From the menu beside an open page (wide screens): in its place. A page under a page goes down.
    else if (wide && !PAGES[s].under) goSide({ tab: "settings", sub: s });
    else goDown({ tab: "settings", sub: s });
  };
  // The menu row to highlight: the page open, or the one it belongs under.
  const up = (x: Sub): Sub => (PAGES[x].under ? up(PAGES[x].under) : x);
  const top = sub && up(sub);
  return [sub, open, top] as const;
}

/**
 * 高级设置 (12/25, page rearrangement): a menu like 设置's own, one row a subject, in place of fifteen
 * cards down one page.
 */
function AdvancedMenu(props: Ctx) {
  const [s] = useApi<GeneralSettings>(`${props.base}/settings`);
  // Which rows there are is the website's and never changes, so the menu above knows it already; only
  // the values wait for the fresh answer. Opened straight from a link, the rows are a group's until it
  // is here: a row that came in later pushed the ones below it down (Ke Li 2026-12-30).
  const now: Ctx = { ...props, g: s.state === "ok" ? s.data : null };
  const rows: Ctx = now.g ? now : props;
  return (
    <section class="card set-list bare">
      {SUBS.filter((x) => PAGES[x].under === "advanced" && (PAGES[x].shown?.(rows) ?? true)).map((x) => (
        <SettingRow key={x} label={PAGES[x].title(now)} value={PAGES[x].value?.(now)} onClick={() => props.open(x)} />
      ))}
    </section>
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

/** 设置's menu, in its two orders: an admin's own payment settings come before the group's. */
const OWNER_MENU: Sub[] = ["figures", "looks", "join", "pay", "tools", "advanced", "security"];
const ADMIN_MENU: Sub[] = ["figures", "pay", "looks", "join", "tools", "advanced"];

/**
 * 设置 for the Owner and for an admin (`admin`): the menu, 使用指南 and 退出登录; everything else one level
 * down. An admin's is the Owner's without 账号与安全: the password, admin link, backup key, the Owner's Google
 * sign-in and payment settings, and 清空数据 stay the Owner's. Theirs has 不再当管理员.
 */
export function Settings(props: { base: string; sub?: string; admin?: boolean; viaGoogle?: boolean }) {
  const { base } = props;
  const admin = !!props.admin;
  const [general, reloadGeneral] = useApi<GeneralSettings>(`${base}/settings`);
  // Shared by the Telegram card and the guide's checklist, as is the payment profile.
  const [telegram, reloadTelegram] = useApi<TelegramStatus>(`${base}/telegram`);
  const [profile, reloadProfile] = useApi<PaymentProfile>(admin ? `${base}/payment-profile` : "");
  const [sub, open, top] = useSubPages(props.sub, admin ? ADMIN_SUBS : SUBS, () => {
    reloadGeneral();
    reloadTelegram();
  });
  const g = general.state === "ok" ? general.data : null;
  const viaGoogle = admin || !!props.viaGoogle;
  const c: Ctx = { base, admin, viaGoogle, general, g, telegram, reloadTelegram, profile, reloadProfile, open };

  async function logout() {
    if (viaGoogle) {
      await signOutGoogle().catch(() => go("/login"));
      return;
    }
    await api(`${base}/logout`, {}).catch(() => undefined);
    location.reload();
  }

  const menu = (
    <>
      <section class="card set-list">
        {(admin ? ADMIN_MENU : OWNER_MENU).map((x) => {
          const Icon = PAGES[x].icon!;
          return (
            <SettingRow
              key={x}
              icon={<Icon />}
              label={PAGES[x].title(c)}
              value={PAGES[x].value?.(c)}
              current={top === x}
              onClick={() => open(x)}
            />
          );
        })}
      </section>
      <VersionRow base={base} current={top === "versions"} onClick={() => open("versions")} />
      {/* The guide is a row and a page of its own (12/25): the menu stays one screen. */}
      <section class="card set-list bare">
        <SettingRow label={PAGES.guide.title(c)} current={top === "guide"} onClick={() => open("guide")} />
      </section>
      {admin && <RetireCard base={base} title={tk("管理员")} />}
      <SignOut onClick={logout} />
    </>
  );
  return (
    <MasterDetail detail={sub && <OpenPage key={sub} c={c} sub={sub} />} empty={t("在左边选一项设置")}>
      {admin ? (
        // The Owner's offer of the group comes first when there is one, so the rows wait to know.
        <Together paths={[]} known={general.state !== "loading"}>
          {g?.ownerOffer && <OwnerOfferCard base={base} offer={g.ownerOffer} />}
          {menu}
        </Together>
      ) : (
        menu
      )}
    </MasterDetail>
  );
}

/**
 * 设置 for an organizer (design §10.2): their own payment settings with the Venmo forwarding steps,
 * their Telegram, and 不再当组织者. The group's settings, export and passwords stay the Owner's.
 */
export function OrganizerSettings(props: { base: string; sub?: string }) {
  const up = () => goUp({ tab: "settings" });
  // Their 设置 has no menu, only this one page below it.
  if (props.sub === "versions")
    return (
      <SubPage title={t("版本和更新记录")} back={up}>
        <VersionsPage base={props.base} />
      </SubPage>
    );
  if (props.sub === "courtMaps")
    return (
      <SubPage title={t("球场图")} back={up}>
        <CourtMapsPage base={props.base} />
      </SubPage>
    );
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
