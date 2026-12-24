import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import { BASE, go, herePath } from "../base";
import {
  AI_DAILY_CAP_MAX,
  AI_EFFORTS,
  AI_PROVIDER_NAME,
  AI_PROVIDERS,
  AI_SLOT_NAME,
  AI_SLOTS,
  AI_USE_NAME,
  AI_USES,
  type AiChoice,
  type AiDaily,
  type AiEffort,
  type AiPicks,
  type AiProvider,
  type AiSlot,
  type AiUse,
} from "../../shared/ai";
import { SHORTCUT_NAME, SHORTCUT_URL_RE } from "../../shared/calories";
import type { QueueAccountsView } from "../../shared/courtQueue";
import {
  APP_NAME_MAX,
  type Greeting,
  GLASSES,
  type Glass,
  SITE_LANGS,
  type AppNames,
  MAX_AUTO_JOINS_PER_DAY,
  checkAutoJoinCap,
  checkPassword,
} from "../../shared/rules";
import type { LinkResponse, RevokeImpact } from "../../shared/types";
import { STYLES, type ThemeId } from "../../shared/themes";
import { api } from "../api";
import { Card, Field, LinkCard, Load, SettingRow, useAction } from "../components";
import { OwnerSecret, SetPin, useOwnerSecret } from "./AdminPin";
import { OwnerHandCard, OwnerOfferCard } from "./AdminOwner";
import { zoneLabel } from "../zones";
import { ZoneSelect } from "../ZoneSelect";
import { signOutGoogle } from "../GoogleAccount";
import { revokeSummary } from "../organizers";
import { type Loaded, refreshAll, useApi, useWide } from "../hooks";
import { rememberZone, setAppNames, setSiteGlass, setSiteTheme, setSiteTitle, useAppearance, useRally } from "../site";
import { BoardsPage } from "./AdminBoards";
import { ExportCard, SheetsCard } from "./AdminExport";
import { AdminGuide, ForwardingSteps, OrganizerGuide } from "./AdminGuide";
import { DunningCard, SettleDeadlineCard, RemindersCard, TelegramCard, type TelegramStatus } from "./AdminTelegram";
import { LANGS, t, tk, tx, fmtInstant } from "../i18n";
import { goDown, goSide, goUp, useOnReturn } from "../adminNav";
import { MasterDetail } from "../MasterDetail";
import { SubBar } from "../SubBar";
import { CourtMapsPage, CourtMapsRow, MapIcon } from "./AdminCourtMaps";
import { GroupFiguresPage } from "./Figures";
import { VersionRow, VersionsPage } from "./AdminVersions";
import { GiftIcon, LotteryPage } from "./AdminLottery";
import { GroupLogPage, GroupLogRow } from "./AdminGroupLog";
import { ask } from "../ask";
import { groupNo } from "../../shared/groupNumber";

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
  sheets: "advanced",
  log: "advanced",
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
  const top = sub && (PARENT[sub] ?? sub);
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
        <SettingRow
          icon={<MapIcon />}
          label={t("球场图")}
          sub={t("每个球馆的场地号和位置")}
          onClick={() => props.open("courtMaps")}
        />
        <SettingRow
          icon={<GiftIcon />}
          label={t("抽奖")}
          sub={t("发布抽奖、预演、历次抽奖")}
          onClick={() => props.open("lottery")}
        />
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

/** A second-level page under 设置: the way back and its name. */
function SubPage(props: { title: string; back: () => void; backLabel?: string; children: ComponentChildren }) {
  return (
    <>
      <SubBar back={props.back} label={props.backLabel ?? t("设置")} title={props.title} />
      {props.children}
    </>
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

/** The group settings both the Owner and admins change, by sub-page. */
function GroupSubPage(props: {
  base: string;
  sub: "looks" | "join" | "appNames" | "boards";
  open: (s: Sub | null) => void;
}) {
  if (props.sub === "boards")
    return (
      <SubPage title={t("排行榜")} back={() => props.open("looks")} backLabel={t("外观和公共页面")}>
        <BoardsPage base={props.base} />
      </SubPage>
    );
  return <SettingsSubPage base={props.base} sub={props.sub} open={props.open} />;
}

/** The group sub-pages built on the general settings. */
function SettingsSubPage(props: { base: string; sub: "looks" | "join" | "appNames"; open: (s: Sub | null) => void }) {
  const [s] = useApi<GeneralSettings>(`${props.base}/settings`);
  if (props.sub === "appNames")
    return (
      <SubPage title={t("名称")} back={() => props.open("looks")} backLabel={t("外观和公共页面")}>
        <Load result={s}>{(v) => <NamesPage base={props.base} initial={v} />}</Load>
      </SubPage>
    );
  if (props.sub === "looks")
    return (
      <SubPage title={t("外观和公共页面")} back={() => props.open(null)}>
        <ThemeCard base={props.base} />
        <Load result={s}>
          {(v) => (
            <>
              <GlassCard base={props.base} initial={v.glass} />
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
            <SignupCard base={props.base} initial={v} />
          </>
        )}
      </Load>
    </SubPage>
  );
}

/** 高级设置's group cards after Telegram: 群操作记录, reminders, Sheets, export, AI, calories, past events. */
function AdvancedCards(props: { base: string; readOnlySheets?: boolean; openSheets: () => void; openLog: () => void }) {
  const [s] = useApi<GeneralSettings>(`${props.base}/settings`);
  return (
    <>
      <GroupLogRow open={props.openLog} />
      <RemindersCard base={props.base} />
      <SheetsRow readOnly={props.readOnlySheets} open={props.openSheets} />
      <ExportCard base={props.base} />
      <Load result={s}>
        {(v) => (
          <>
            <IdleAlertCard base={props.base} initial={v} />
            <QueueViewCard base={props.base} initial={v} />
            <QueueDayCard base={props.base} initial={v} />
            {/* On the website of all groups both are set for every group, in Rally's 管理. */}
            {!v.aiCentral && <AiCard base={props.base} initial={v.ai} />}
            {!v.aiCentral && <AiCapCard base={props.base} initial={v.aiDaily} />}
            {!v.aiCentral && <ShortcutCard base={props.base} initial={v} />}
            <DaysCard base={props.base} initial={v} />
            <LikesCard base={props.base} initial={v} />
            <ScoresCard base={props.base} initial={v} />
          </>
        )}
      </Load>
    </>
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
      return <GroupSubPage key={sub} base={props.base} sub={sub} open={open} />;
    if (sub === "log")
      return (
        <SubPage title={t("群操作记录")} back={() => open("advanced")} backLabel={t("高级设置")}>
          <GroupLogPage base={props.base} />
        </SubPage>
      );
    if (sub === "sheets")
      return (
        <SubPage title={t("Google 表格同步")} back={() => open("advanced")} backLabel={t("高级设置")}>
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
          <TelegramCard base={props.base} status={telegram} reload={reloadTelegram} />
          <AdvancedCards base={props.base} openSheets={() => open("sheets")} openLog={() => open("log")} />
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
          label={t("外观和公共页面")}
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
      <AdminGuide base={props.base} telegram={telegram} go={open} />
      <button type="button" class="button secondary block" onClick={logout}>
        {t("退出登录")}
      </button>
    </MasterDetail>
  );
}

/**
 * 账号与安全 (Owner only). After 重新生成管理链接 the old link is dead, so the way back opens 设置 on
 * the new one instead of reloading with the old.
 */
function SecurityPage(props: { base: string; viaGoogle: boolean; back: () => void }) {
  const [newPath, setNewPath] = useState("");
  const secret = useOwnerSecret();
  return (
    <SubPage title={t("账号与安全")} back={newPath ? () => go(`${newPath}?tab=settings`) : props.back}>
      <GoogleAdminCard base={props.base} viaGoogle={props.viaGoogle} />
      {secret.inGroup ? <PinCard base={props.base} /> : <PasswordCard base={props.base} />}
      {secret.inGroup && <OwnerHandCard base={props.base} />}
      <AdminLinkCard base={props.base} onRotated={setNewPath} />
      <ResetAll base={props.base} />
    </SubPage>
  );
}

/**
 * 安全 PIN, in a group on the website of all groups: whether there is one, and setting it, the first time
 * or anew, with a code sent to the Owner's email. No box for the old one: the code is what proves who asks.
 */
function PinCard(props: { base: string }) {
  const secret = useOwnerSecret();
  const [setting, setSetting] = useState(false);
  const [done, setDone] = useState(false);
  const pin = done ? "set" : secret.pin;
  return (
    <Card title={t("安全 PIN")}>
      <p class="muted">
        {t("6 位数字，只在改收款账户、永久删除这类危险操作时用来确认是你本人。它不是登录密码：进这个群用你的账号。")}
      </p>
      {setting ? (
        <SetPin
          base={props.base}
          first={pin === "none"}
          back={() => setSetting(false)}
          onDone={() => {
            setDone(true);
            setSetting(false);
            refreshAll();
          }}
        />
      ) : (
        <>
          <p>
            {done
              ? t("PIN 设好了。")
              : pin === "set"
                ? t("已经设置。")
                : pin === "none"
                  ? t("还没有设置。")
                  : t("这个群还在用搬来之前的群主密码做确认。设了 PIN 之后，就只用 PIN。")}
          </p>
          <button type="button" class="button secondary block" onClick={() => setSetting(true)}>
            {pin === "set" ? t("重设 PIN") : t("设置 PIN")}
          </button>
        </>
      )}
    </Card>
  );
}

function PasswordCard(props: { base: string }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const pw = useAction();
  const [forgot, setForgot] = useState(false);
  async function changePassword(e: Event) {
    e.preventDefault();
    const err = checkPassword(next) ?? (next !== again ? t("两次输入的新密码不一致") : null);
    if (err) return pw.setError(err);
    if (await pw.run(() => api(`${props.base}/settings/password`, { current, next }))) location.reload();
  }
  if (forgot) return <ForgotPassword base={props.base} back={() => setForgot(false)} />;
  return (
    <Card title={t("修改群主密码")}>
      <form onSubmit={changePassword}>
        <Field
          label={t("当前密码")}
          type="password"
          value={current}
          onInput={setCurrent}
          autocomplete="current-password"
        />
        <Field label={t("新密码")} type="password" value={next} onInput={setNext} autocomplete="new-password" />
        <Field
          label={t("再输一次新密码")}
          type="password"
          value={again}
          onInput={setAgain}
          autocomplete="new-password"
        />
        {pw.error && <p class="error">{pw.error}</p>}
        <button type="submit" class="button block" disabled={pw.busy}>
          {t("保存新密码")}
        </button>
        <p class="muted small">
          {BASE
            ? t("修改后所有设备都会退出登录。")
            : t("修改后所有设备都会退出登录。忘记密码时，改 GitHub 里的 ADMIN_PASSWORD 并重新部署即可重置。")}
        </p>
      </form>
      {BASE && (
        <button type="button" class="link-button" onClick={() => setForgot(true)}>
          {t("忘记当前密码")}
        </button>
      )}
    </Card>
  );
}

/** A group under /g/: the Owner's inbox stands in for the password they forgot (src/worker/passwordReset.ts). */
function ForgotPassword(props: { base: string; back: () => void }) {
  const [sentTo, setSentTo] = useState("");
  const [code, setCode] = useState("");
  const [next, setNext] = useState("");
  const { busy, error, run, setError } = useAction();
  async function send() {
    const r = await run(() => api<{ sentTo: string }>(`${props.base}/settings/password/code`, {}));
    if (r) setSentTo(r.sentTo);
  }
  async function save(e: Event) {
    e.preventDefault();
    const err = checkPassword(next);
    if (err) return setError(err);
    if (await run(() => api(`${props.base}/settings/password/reset`, { code, next }))) location.reload();
  }
  return (
    <Card title={t("重设群主密码")}>
      {sentTo ? (
        <form onSubmit={save}>
          <p class="muted">{t("验证码已发到 {email}，15 分钟内有效。没收到的话看一下垃圾邮件。", { email: sentTo })}</p>
          <Field label={t("验证码")} value={code} onInput={setCode} verbatim autocomplete="one-time-code" />
          <Field label={t("新密码")} type="password" value={next} onInput={setNext} autocomplete="new-password" />
          {error && <p class="error">{error}</p>}
          <button type="submit" class="button block" disabled={busy || !code.trim()}>
            {t("保存新密码")}
          </button>
          <button type="button" class="link-button" disabled={busy} onClick={send}>
            {t("重新发送验证码")}
          </button>
        </form>
      ) : (
        <>
          <p class="muted">{t("我们会把验证码发到你登录用的邮箱，用它设一个新密码。")}</p>
          {error && <p class="error">{error}</p>}
          <button type="button" class="button block" disabled={busy} onClick={send}>
            {t("发送验证码")}
          </button>
        </>
      )}
      <button type="button" class="link-button" disabled={busy} onClick={props.back}>
        {t("返回")}
      </button>
    </Card>
  );
}

function AdminLinkCard(props: { base: string; onRotated: (path: string) => void }) {
  const [newAdmin, setNewAdmin] = useState("");
  const link = useAction();
  async function rotate() {
    if (!(await ask(t("重新生成后，当前管理链接立即失效。继续吗？")))) return;
    const r = await link.run(() => api<LinkResponse>(`${props.base}/settings/rotate-admin`, {}));
    if (r) {
      setNewAdmin(r.link);
      props.onRotated(new URL(r.link).pathname);
    }
  }
  return (
    <Card title={t("管理链接")}>
      {newAdmin ? (
        <>
          <LinkCard title={t("新的管理链接")} link={newAdmin} note={t("旧链接已失效，请收藏新链接。")} />
          <a class="button block" href={new URL(newAdmin).pathname}>
            {t("打开新链接")}
          </a>
        </>
      ) : (
        <>
          <p class="muted">{t("怀疑管理链接泄露时，重新生成一个。")}</p>
          {link.error && <p class="error">{link.error}</p>}
          <button type="button" class="button secondary block" disabled={link.busy} onClick={rotate}>
            {t("重新生成管理链接")}
          </button>
        </>
      )}
    </Card>
  );
}

const icon = (d: ComponentChildren) => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
    {d}
  </svg>
);
const LooksIcon = () =>
  icon(
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 3a9 9 0 0 0 0 18z" fill="currentColor" />
    </>,
  );
const JoinIcon = () =>
  icon(
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5M18 8v6M15 11h6" />
    </>,
  );
const PayIcon = () =>
  icon(
    <>
      <rect x="3" y="6" width="18" height="13" rx="2" />
      <path d="M3 10h18M7 15h4" />
    </>,
  );
const GearIcon = () =>
  icon(
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1" />
    </>,
  );
const ToolsIcon = () =>
  icon(
    <>
      <rect x="3.5" y="3.5" width="7" height="7" rx="1.8" />
      <rect x="13.5" y="3.5" width="7" height="7" rx="1.8" />
      <rect x="3.5" y="13.5" width="7" height="7" rx="1.8" />
      <path d="M17 13.5v7M13.5 17h7" />
    </>,
  );
const FiguresIcon = () => icon(<path d="M5 20v-7M12 20V5M19 20v-10" />);
const LockIcon = () =>
  icon(
    <>
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </>,
  );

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
    <>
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
      <button type="button" class="button secondary block" onClick={() => signOutGoogle().catch(() => go("/login"))}>
        {t("退出登录")}
      </button>
    </>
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
      return <GroupSubPage key={sub} base={props.base} sub={sub} open={open} />;
    if (sub === "log")
      return (
        <SubPage title={t("群操作记录")} back={() => open("advanced")} backLabel={t("高级设置")}>
          <GroupLogPage base={props.base} />
        </SubPage>
      );
    if (sub === "sheets")
      return (
        <SubPage title={t("Google 表格同步")} back={() => open("advanced")} backLabel={t("高级设置")}>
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
          <TelegramCard base={props.base} organizer admin status={telegram} reload={reloadTelegram} />
          <AdvancedCards
            base={props.base}
            readOnlySheets
            openSheets={() => open("sheets")}
            openLog={() => open("log")}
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
          label={t("外观和公共页面")}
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
      <OrganizerGuide
        admin
        go={open}
        payment={done(profile, (d) => !!d.venmoUsername && !!d.venmoEmail)}
        forwarding={done(profile, (d) => !!d.lastVenmoEmailAt)}
        telegram={done(telegram, (d) => (d.botReady ? d.connected : null))}
      />
      <RetireCard base={props.base} title={tk("管理员")} />
      <button type="button" class="button secondary block" onClick={() => signOutGoogle().catch(() => go("/login"))}>
        {t("退出登录")}
      </button>
    </MasterDetail>
  );
}

/** A checklist step's state: undefined while loading; a status that failed to load counts as not done. */
function done<T, R>(loaded: Loaded<T>, test: (data: T) => R): R | false | undefined {
  if (loaded.state === "ok") return test(loaded.data);
  return loaded.state === "error" ? false : undefined;
}

interface PaymentProfile {
  venmoUsername: string;
  venmoEmail: string;
  zelleAccount: string;
  /** Bills of their events not paid up yet: a changed Venmo account stays recognized for 60 days. */
  outstandingBills: number;
  /** When the last Venmo email for their account arrived (转发已生效). */
  lastVenmoEmailAt: string | null;
  /** Bills paying into their account out for days with no Venmo email: forwarding may be broken. */
  quietBills: number;
  /** Gmail's forwarding confirmation for their address, kept 24 hours. */
  gmailConfirm: string | null;
  gmailConfirmAt: string | null;
}

/** 我的收款设置: where members pay for the events this organizer runs. Finalize needs Venmo and its email. */
function MyPaymentCard(props: { base: string; profile: Loaded<PaymentProfile>; reload: () => void }) {
  const reload = props.reload;
  const [editing, setEditing] = useState(false);
  return (
    <Load result={props.profile}>
      {(p) => {
        // Nothing saved yet: straight to the form. Finalize needs Venmo and its email, so a profile
        // without them (Zelle only) shows what is missing instead.
        const empty = !p.venmoUsername && !p.venmoEmail && !p.zelleAccount;
        if (editing || empty)
          return (
            <MyPaymentForm
              base={props.base}
              initial={p}
              first={empty}
              onDone={() => {
                setEditing(false);
                reload();
              }}
              onCancel={empty ? undefined : () => setEditing(false)}
            />
          );
        return (
          <Card title={t("我的收款设置")}>
            <dl class="kv">
              <dt>Venmo</dt>
              <dd>{p.venmoUsername ? `@${p.venmoUsername}` : t("（未填）")}</dd>
              <dt>{t("通知邮箱")}</dt>
              <dd>{p.venmoEmail || t("（未填）")}</dd>
              <dt>Zelle</dt>
              <dd>{p.zelleAccount || t("（未填）")}</dd>
            </dl>
            {!p.venmoUsername || !p.venmoEmail ? (
              <p class="error">{t("还没填好 Venmo 用户名和通知邮箱，你的活动不能结算。")}</p>
            ) : (
              <p class="muted small">{t("你负责的活动，成员的钱付到这里。")}</p>
            )}
            <button type="button" class="link-button" onClick={() => setEditing(true)}>
              {t("修改收款设置")}
            </button>
          </Card>
        );
      }}
    </Load>
  );
}

function MyPaymentForm(props: {
  base: string;
  initial: PaymentProfile;
  first: boolean;
  onDone: () => void;
  onCancel?: () => void;
}) {
  const [venmo, setVenmo] = useState(props.initial.venmoUsername);
  const [venmoEmail, setVenmoEmail] = useState(props.initial.venmoEmail);
  const [zelle, setZelle] = useState(props.initial.zelleAccount);
  const { busy, error, run } = useAction();
  const open = props.initial.outstandingBills;
  async function save(e: Event) {
    e.preventDefault();
    const changed = props.initial.venmoUsername && venmo.replace(/^@/, "") !== props.initial.venmoUsername;
    const note =
      changed && open > 0 ? t("\n\n你还有 {open} 张账单没收齐：60 天内付到旧账户的钱仍然会自动记账。", { open }) : "";
    if (!props.first && !(await ask(t("修改后，成员付款页上的收款账号会立即改变。确定修改吗？{note}", { note }))))
      return;
    const body = { venmoUsername: venmo, venmoEmail, zelleAccount: zelle };
    if (await run(() => api(`${props.base}/payment-profile`, body))) props.onDone();
  }
  return (
    <Card title={t("我的收款设置")}>
      <form onSubmit={save}>
        {props.first && (
          <p class="muted small">
            {t("你负责的活动，成员把钱付到这里。填好 Venmo 用户名和通知邮箱之前，你的活动可以报名，但不能结算。")}
          </p>
        )}
        <Field label={t("你的 Venmo 用户名")} value={venmo} onInput={setVenmo} hint={t("不用加 @")} />
        <Field
          label={t("Venmo 通知邮箱")}
          type="email"
          value={venmoEmail}
          onInput={setVenmoEmail}
          hint={t("Venmo 账户里登记的、接收收款通知的邮箱。只有发到这个邮箱的 Venmo 收款邮件才会自动对账")}
        />
        <Field
          label={t("你的 Zelle 账号（选填）")}
          value={zelle}
          onInput={setZelle}
          hint={t("手机号或邮箱，显示在付款页作为备选；Zelle 收款需要你手动标记已付")}
        />
        {error && <p class="error">{error}</p>}
        <button type="submit" class="button block" disabled={busy}>
          {t("保存收款设置")}
        </button>
        {props.onCancel && (
          <button class="button secondary block" type="button" onClick={props.onCancel}>
            {t("取消")}
          </button>
        )}
      </form>
    </Card>
  );
}

/** Venmo 邮件转发: the same Gmail filter the Owner sets up, pointed at the one forwarding address. */
function ForwardingCard(props: { profile: PaymentProfile | null }) {
  const p = props.profile;
  return (
    <Card title={t("Venmo 邮件转发")}>
      <p class="small">
        {t(
          "系统读取 Venmo 发给你的收款通知邮件，按备注里的付款编号自动记账。你的邮箱密码系统拿不到，只是把 Venmo 的邮件转发过来；和羽毛球无关的收款会被忽略，不会保存。没设好转发的话，成员付款后要你手动标记已付。",
        )}
      </p>
      <ForwardingSteps
        otherMail
        test={tx(
          "{b}：设好以后，成员用 Venmo 付你负责的活动的账单时，账单会自动变成已付；没变的话，先看「收款 › 待确认」里有没有这笔，再检查上面几步；实在对不上，可以在活动的账单里手动标记已付。",
          { b: <b>{t("测试")}</b> },
        )}
        confirm={t(
          "Gmail 会往这个地址发一封确认邮件，里面有确认码。系统收到后会显示在下面（保留 24 小时），连了 Telegram 的话也会发给你。把确认码填回 Gmail，或打开里面的确认链接。",
        )}
      />
      {p?.gmailConfirm && (
        <div class="status-line">
          {tx("{b}（{x} 收到）：", { b: <b>{t("Gmail 转发确认邮件")}</b>, x: fmtInstant(p.gmailConfirmAt ?? "") })}
          <pre class="gmail-confirm">{p.gmailConfirm}</pre>
        </div>
      )}
      {p && (
        <div class="status-line">
          <b>{t("转发状态：")}</b>
          {p.lastVenmoEmailAt
            ? t("已生效（最近一封在 {fmtInstant} 收到）", { fmtInstant: fmtInstant(p.lastVenmoEmailAt) })
            : t("还没收到你的 Venmo 账户的邮件")}
          {p.quietBills > 0 && (
            <p class="error">
              {tx(
                "有 {x} 笔账单发出好几天了，却一直没收到你的 Venmo 邮件。如果有人已经用 Venmo 付过款，说明转发可能断了：请按上面的步骤检查 Gmail 的转发地址和过滤器。",
                { x: p.quietBills },
              )}
            </p>
          )}
        </div>
      )}
    </Card>
  );
}

/** 不再当组织者: the same as being revoked, by oneself; afterwards the admin page is closed to them. */
function RetireCard(props: { base: string; title?: string }) {
  const title = t(props.title ?? tk("组织者"));
  const { busy, error, run } = useAction();
  async function retire() {
    const preview = await run(() => api<{ events: RevokeImpact[] }>(`${props.base}/organizer/retire`));
    if (!preview) return;
    if (
      !(await ask(
        t("确定不再当{title}？{revokeSummary}\n\n之后你就进不了管理页了，想再当{title}要请群主重新任命。", {
          title,
          revokeSummary: revokeSummary(preview.events, true),
        }),
      ))
    )
      return;
    if (await run(() => api(`${props.base}/organizer/retire`, {}))) go("/me");
  }
  return (
    <Card title={t("不再当{title}", { title })}>
      <p class="muted small">{t("你负责的活动会交给群主。已经结算的活动，成员的钱仍然付到你的账户，直到收齐。")}</p>
      {error && <p class="error">{error}</p>}
      <button type="button" class="button danger block" disabled={busy} onClick={retire}>
        {t("不再当{title}", { title })}
      </button>
    </Card>
  );
}

// The server checks this exact phrase, so it stays Chinese in every language.
const RESET_PHRASE = tk("清空所有数据");

/** Wipes the site back to first-time setup; asks twice, then for the phrase and the password. */
function ResetAll(props: { base: string }) {
  const secret = useOwnerSecret();
  const [open, setOpen] = useState(false);
  const [phrase, setPhrase] = useState("");
  const [password, setPassword] = useState("");
  const { busy, error, run } = useAction();

  async function start() {
    if (await ask(t("清空后，所有成员、活动、报名、付款记录和设置都会被删除，网站回到初次设置状态。确定要继续吗？")))
      setOpen(true);
  }
  async function submit(e: Event) {
    e.preventDefault();
    if (!(await ask(t("最后确认：真的清空所有数据？")))) return;
    if (await run(() => api(`${props.base}/settings/reset`, { confirm: phrase, password }))) go("/admin");
  }

  return (
    <Card title={t("危险操作")}>
      {!open ? (
        <>
          <p class="muted small">
            {secret.pin
              ? t("把这个群清空成刚建好的样子：只留下你这位群主、群名、颜色和安全 PIN。")
              : t("把网站重置成全新状态。只保留群主密码，清空后用它在 /admin 重新做初次设置。")}
          </p>
          <button type="button" class="button danger block" onClick={start}>
            {t("清空所有数据")}
          </button>
        </>
      ) : (
        <form onSubmit={submit}>
          <p class="error">{t("所有成员、活动、报名、付款记录、设置都会被删除，管理链接和所有成员链接都会失效。")}</p>
          <Field label={t("请输入「{phrase}」", { phrase: RESET_PHRASE })} value={phrase} onInput={setPhrase} />
          <OwnerSecret base={props.base} value={password} onInput={setPassword} />
          {error && <p class="error">{error}</p>}
          <button type="submit" class="button danger block" disabled={busy || phrase !== RESET_PHRASE || !password}>
            {t("确认清空")}
          </button>
          <button class="button secondary block" type="button" onClick={() => setOpen(false)}>
            {t("取消")}
          </button>
        </form>
      )}
    </Card>
  );
}

interface GeneralSettings {
  siteTitle: string;
  /** In a group on the website of all groups a new name is reviewed; the one that waits, if any. */
  titleReviewed?: boolean;
  titleWaiting?: string | null;
  /** There: its 群号 and its number, which never change. */
  group?: { slug: string; number: number | null } | null;
  /** The zone the group's dates and clock times are in, and whether its Owner can give it another. */
  timeZone?: string;
  timeZoneChanges?: boolean;
  timeZoneMine?: boolean;
  /** For the admin the Owner has asked to take the group over: who asks, and until when. */
  ownerOffer?: { from: string; until: string } | null;
  glass: Glass;
  greeting: Greeting;
  appNames: AppNames;
  publicBoards: number;
  autoJoin: boolean;
  autoJoinCap: number;
  friendCap: number;
  pastEventDays: number;
  calorieReadDays: number;
  likes: { hours: number; pct: number };
  idleAlertPct: number;
  queueAccountsView: QueueAccountsView;
  queueAlways: boolean;
  scoresOn: boolean;
  calorieShortcut: { url: string; version: number };
  ai: Record<AiUse, AiPicks>;
  aiDaily: AiDaily;
  aiCentral?: boolean;
  venmoUsername: string;
  venmoEmail: string;
  zelleAccount: string;
}

/**
 * 公共页面 (Ke Li 2026-11-05, option C): one list like the 设置 menu. 名称 opens the page that holds
 * both the site title and the 桌面图标名称; 排行榜 opens its own page.
 */
function PublicPageCard(props: { initial: GeneralSettings; openNames: () => void; openBoards: () => void }) {
  const n = props.initial.publicBoards;
  return (
    <>
      <h3 class="set-head">{t("公共页面")}</h3>
      <section class="card set-list bare">
        <SettingRow label={t("名称")} value={props.initial.siteTitle} onClick={props.openNames} />
        <SettingRow label={t("排行榜")} value={n ? t("公开 {n} 个", { n }) : t("不公开")} onClick={props.openBoards} />
      </section>
    </>
  );
}

/**
 * 名称, under 外观和公共页面: the site title and the 桌面图标名称 (Ke Li 2026-11-04) in each language,
 * saved together. Android won't let anyone rename the icon and iPhone only while adding, so the Owner
 * or an admin picks short ones here. The visitor's language picks the name; one not set uses
 * Simplified's, then the site title.
 */
function NamesPage(props: { base: string; initial: GeneralSettings }) {
  const [title, setTitle] = useState(props.initial.siteTitle);
  const [names, setNames] = useState(props.initial.appNames);
  const rally = useRally();
  // What the site holds as far as this page knows: the last load or save.
  const [stored, setStored] = useState({ title: props.initial.siteTitle, names: props.initial.appNames });
  const [saved, setSaved] = useState(false);
  const [waiting, setWaiting] = useState(props.initial.titleWaiting ?? null);
  const { busy, error, run, setError } = useAction();
  const fallback = names["zh-CN"].trim() || title.trim();
  /** Takes the new name back: asking for the name the group has is how (src/worker/renames.ts). */
  async function keep() {
    if (!(await run(() => api(`${props.base}/settings`, { siteTitle: stored.title })))) return;
    setWaiting(null);
    setTitle(stored.title);
  }
  async function save() {
    const tt = title.trim();
    if (!tt) return setError(t("请填写网站标题"));
    const v = Object.fromEntries(SITE_LANGS.map((l) => [l, names[l].trim()])) as AppNames;
    if (SITE_LANGS.some((l) => [...v[l]].length > APP_NAME_MAX))
      return setError(t("桌面图标名称最多 {n} 个字", { n: APP_NAME_MAX }));
    // Only what changed here, so a name another admin saved meanwhile stays.
    const changed = Object.fromEntries(SITE_LANGS.filter((l) => v[l] !== stored.names[l]).map((l) => [l, v[l]]));
    const body: Record<string, unknown> = {};
    if (tt !== stored.title) body.siteTitle = tt;
    if (Object.keys(changed).length) body.appNames = changed;
    const done = Object.keys(body).length
      ? await run(() => api<{ titleWaiting?: string }>(`${props.base}/settings`, body))
      : {};
    if (!done) return;
    // A new name that went to review: the group keeps the one it has until someone says yes.
    const kept = props.initial.titleReviewed && tt !== stored.title;
    if (kept) {
      setWaiting(done.titleWaiting ?? null);
      setTitle(stored.title);
    }
    const now = { title: kept ? stored.title : tt, names: { ...stored.names, ...changed } };
    setStored(now);
    setSiteTitle(now.title);
    setAppNames(now.names);
    setSaved(true);
  }
  const edited = () => setSaved(false);
  return (
    <>
      <h3 class="set-head">{t("网站标题")}</h3>
      <section class="card set-list bare">
        <div class="set-item">
          <input
            class="set-input"
            type="text"
            aria-label={t("网站标题")}
            value={title}
            onInput={(e) => {
              setTitle((e.target as HTMLInputElement).value);
              edited();
            }}
          />
        </div>
      </section>
      {props.initial.titleReviewed && (
        <>
          <p class="set-foot">
            {waiting
              ? t("新名字「{name}」正在审核，通过之前还用现在的名字。", { name: waiting })
              : t("改群名要审核，通过之前还用现在的名字。群号和编号不会变。")}
          </p>
          {props.initial.group && (
            <p class="set-foot">
              {props.initial.group.number === null
                ? t("群号 {slug}", { slug: props.initial.group.slug })
                : t("编号 {no} · 群号 {slug}", {
                    no: groupNo(props.initial.group.number),
                    slug: props.initial.group.slug,
                  })}
            </p>
          )}
          {waiting && (
            <button type="button" class="link-button" disabled={busy} onClick={keep}>
              {t("撤回这次改名")}
            </button>
          )}
        </>
      )}
      {/* Beside Rally the app on a home screen is Rally (Install.tsx), so these names label nothing:
          the names kept stay as they are, and are shown again where a group is a website of its own. */}
      {!rally && (
        <>
          <h3 class="set-head">{t("桌面图标名称")}</h3>
          <section class="card set-list bare">
            {SITE_LANGS.map((l) => (
              <label class="set-item set-row" key={l}>
                <span class="set-label">{LANGS.find((x) => x.id === l)?.name}</span>
                <input
                  class="set-value-input"
                  type="text"
                  value={names[l]}
                  placeholder={l === "zh-CN" ? title.trim() : fallback}
                  onInput={(e) => {
                    setNames({ ...names, [l]: (e.target as HTMLInputElement).value });
                    edited();
                  }}
                />
              </label>
            ))}
          </section>
          <p class="set-foot">{t("最多 {n} 个字。已添加的图标要删掉重新添加才会变。", { n: APP_NAME_MAX })}</p>
        </>
      )}
      {error && <p class="error">{error}</p>}
      <button type="button" class="button block" disabled={busy} onClick={save}>
        {saved ? t("已保存") : t("保存")}
      </button>
    </>
  );
}

/**
 * 时区 of a group on the website of all groups (Ke Li 2026-12-24: 每群一个时区，群主可改). Everyone who
 * manages the group reads it; its Owner gives it another with the 安全 PIN, and every event keeps its
 * date and clock times.
 */
function ZoneCard(props: { base: string; initial: string; mine: boolean }) {
  const [has, setHas] = useState(props.initial);
  const [next, setNext] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const { busy, error, run } = useAction();
  async function save(e: Event) {
    e.preventDefault();
    const done = await run(() =>
      api<{ timeZone: string }>(`${props.base}/settings/time-zone`, { timeZone: next, password }),
    );
    if (!done) return;
    // This device shows the new zone at once; the others learn it when they next open the group.
    rememberZone(done.timeZone);
    setHas(done.timeZone);
    setNext(null);
    setPassword("");
    refreshAll();
  }
  return (
    <>
      <h3 class="set-head">{t("时区")}</h3>
      <section class="card set-list bare">
        <div class="set-item set-row">
          <span class="set-label">{zoneLabel(has)}</span>
          {props.mine && next === null && (
            <button type="button" class="link-button" onClick={() => setNext(has)}>
              {t("修改")}
            </button>
          )}
        </div>
      </section>
      <p class="set-foot">{t("活动的日期和时间都按这个时区，和大家手机所在的时区无关。")}</p>
      {next !== null && (
        <Card title={t("修改时区")}>
          <form onSubmit={save}>
            <ZoneSelect value={next} onChange={setNext} label={t("新的时区")} />
            <p class="muted small">
              {t("改了以后，所有活动的日期和钟点都不变（原来写晚上 7 点的还是晚上 7 点），只是换成新时区的时间。")}
            </p>
            <OwnerSecret base={props.base} value={password} onInput={setPassword} />
            {error && <p class="error">{error}</p>}
            <button type="submit" class="button block" disabled={busy || !password || next === has}>
              {t("保存时区")}
            </button>
            <button class="button secondary block" type="button" onClick={() => setNext(null)}>
              {t("取消")}
            </button>
          </form>
        </Card>
      )}
    </>
  );
}

/** 入群不需要审核 (Ke Li 2026-11-03): 申请加入 lets people straight in; the Owner and admins switch it. */
function JoinCard(props: { base: string; initial: GeneralSettings }) {
  const [on, setOn] = useState(props.initial.autoJoin);
  const [cap, setCap] = useState(String(props.initial.autoJoinCap));
  const [saved, setSaved] = useState(false);
  const { busy, error, run, setError } = useAction();
  async function saveCap() {
    const n = Number(cap);
    const err = cap.trim() === "" ? checkAutoJoinCap(Number.NaN) : checkAutoJoinCap(n);
    if (err) return setError(err);
    if (await run(() => api(`${props.base}/settings`, { autoJoinCap: n }))) setSaved(true);
  }
  async function toggle(v: boolean) {
    setOn(v);
    if (!(await run(() => api(`${props.base}/settings`, { autoJoin: v })))) setOn(!v);
  }
  return (
    <Card title={t("入群设置")}>
      <label class="switch-card plain">
        <span>
          <strong>{t("入群不需要审核")}</strong>
          <small>{t("打开后，申请加入的人直接成为成员，不用审核")}</small>
          {on && (
            <small>
              {t("任何人都能自己加入并报名。没审核过的新成员要来打过一次球，才能看到球馆账号密码和用拍照登记。")}
            </small>
          )}
        </span>
        <input
          type="checkbox"
          role="switch"
          aria-checked={on}
          checked={on}
          disabled={busy}
          onChange={(e) => toggle((e.target as HTMLInputElement).checked)}
        />
      </label>
      {on && (
        <>
          <Field
            label={t("每天最多自动通过几人")}
            type="number"
            value={cap}
            onInput={(v) => {
              setCap(v);
              setSaved(false);
            }}
            hint={t("1–{n}，超过的申请要在「成员」里审核", { n: MAX_AUTO_JOINS_PER_DAY })}
          />
          <button type="button" class="button secondary block" disabled={busy} onClick={saveCap}>
            {saved ? t("已保存") : t("保存")}
          </button>
        </>
      )}
      {error && <p class="error">{error}</p>}
    </Card>
  );
}

function SignupCard(props: { base: string; initial: GeneralSettings }) {
  const [cap, setCap] = useState(String(props.initial.friendCap));
  const [saved, setSaved] = useState(false);
  const { busy, error, run } = useAction();
  return (
    <Card title={t("报名设置")}>
      <Field
        label={t("每人最多带几个朋友")}
        type="number"
        value={cap}
        onInput={(v) => {
          setCap(v);
          setSaved(false);
        }}
      />
      {error && <p class="error">{error}</p>}
      <button
        type="button"
        class="button secondary block"
        disabled={busy}
        onClick={async () => {
          if (await run(() => api(`${props.base}/settings`, { friendCap: Number(cap) }))) setSaved(true);
        }}
      >
        {saved ? t("已保存") : t("保存")}
      </button>
    </Card>
  );
}

/** 天数: how far back an already-started event may be created, and how long 读取卡路里 stays open (Ke Li). */
/** 空闲账号提醒 (Ke Li): the share of an event's hall accounts sitting idle that sets it off; 0 = off. */
function IdleAlertCard(props: { base: string; initial: GeneralSettings }) {
  const [pct, setPct] = useState(String(props.initial.idleAlertPct));
  const [saved, setSaved] = useState(false);
  const { busy, error, run } = useAction();
  return (
    <Card title={t("空闲账号提醒")}>
      <Field
        label={t("空闲账号达到多少 % 时提醒")}
        type="number"
        value={pct}
        onInput={(v) => {
          setPct(v);
          setSaved(false);
        }}
      />
      <p class="muted small">
        {t("活动进行中，登记的球馆账号里没在打、也没在排队的达到这个比例，球场页面上就会显示黄色提示。填 0 关闭。")}
      </p>
      {error && <p class="error">{error}</p>}
      <button
        type="button"
        class="button secondary block"
        disabled={busy}
        onClick={async () => {
          if (await run(() => api(`${props.base}/settings`, { idleAlertPct: Number(pct) }))) setSaved(true);
        }}
      >
        {saved ? t("已保存") : t("保存")}
      </button>
    </Card>
  );
}

/**
 * 球馆账号显示方式 (Ke Li 2026-11-07: both built, chosen here): inside 登记球场, either each account
 * with its password and 「＋ 新账号」 in the list, or two tabs, 登记球场 and 球馆账号.
 */
function QueueViewCard(props: { base: string; initial: GeneralSettings }) {
  const [view, setView] = useState(props.initial.queueAccountsView);
  const { busy, error, run } = useAction();
  async function pick(v: QueueAccountsView) {
    const was = view;
    setView(v);
    if (!(await run(() => api(`${props.base}/settings`, { queueAccountsView: v })))) setView(was);
  }
  return (
    <Card title={t("球馆账号显示方式")}>
      <div class="seg" role="group" aria-label={t("球馆账号显示方式")}>
        <button type="button" class={view === "list" ? "on" : ""} disabled={busy} onClick={() => pick("list")}>
          {t("列在登记球场里")}
        </button>
        <button type="button" class={view === "tabs" ? "on" : ""} disabled={busy} onClick={() => pick("tabs")}>
          {t("分成两个标签")}
        </button>
      </div>
      <p class="muted small">
        {view === "list"
          ? t(
              "登记球场时，每个账号下面直接显示密码，没有的账号点「＋ 新账号」添加；删除和批量添加在右上角「账号管理」。",
            )
          : t("登记球场的页面顶部分成「登记球场」和「球馆账号」两个标签，账号和密码在第二个标签里。")}
      </p>
      {error && <p class="error">{error}</p>}
    </Card>
  );
}

/**
 * 球场按钮 (Ke Li 2026-11-12): event cards carry 登记球场 / 账号管理 only on the event's own day, so
 * the other cards stay short; 一直显示 is for trying the queue out on any day.
 */
function QueueDayCard(props: { base: string; initial: GeneralSettings }) {
  const [always, setAlways] = useState(props.initial.queueAlways);
  const { busy, error, run } = useAction();
  async function pick(v: boolean) {
    const was = always;
    setAlways(v);
    if (!(await run(() => api(`${props.base}/settings`, { queueAlways: v })))) setAlways(was);
  }
  return (
    <Card title={t("活动卡片上的球场按钮")}>
      <div class="seg" role="group" aria-label={t("活动卡片上的球场按钮")}>
        <button type="button" class={always ? "" : "on"} disabled={busy} onClick={() => pick(false)}>
          {t("只在活动当天")}
        </button>
        <button type="button" class={always ? "on" : ""} disabled={busy} onClick={() => pick(true)}>
          {t("一直显示")}
        </button>
      </div>
      {error && <p class="error">{error}</p>}
    </Card>
  );
}

function DaysCard(props: { base: string; initial: GeneralSettings }) {
  const [past, setPast] = useState(String(props.initial.pastEventDays));
  const [kcal, setKcal] = useState(String(props.initial.calorieReadDays));
  const [saved, setSaved] = useState(false);
  const { busy, error, run } = useAction();
  return (
    <Card title={t("补建活动和卡路里")}>
      <Field
        label={t("可以补建多少天前开始的活动")}
        type="number"
        value={past}
        onInput={(v) => {
          setPast(v);
          setSaved(false);
        }}
      />
      <Field
        label={t("活动开始后多少天内可以读取卡路里")}
        type="number"
        value={kcal}
        onInput={(v) => {
          setKcal(v);
          setSaved(false);
        }}
      />
      {error && <p class="error">{error}</p>}
      <button
        type="button"
        class="button secondary block"
        disabled={busy}
        onClick={async () => {
          // Only what changed, so 群操作记录 names just that.
          const body = {
            ...(past !== String(props.initial.pastEventDays) && { pastEventDays: Number(past) }),
            ...(kcal !== String(props.initial.calorieReadDays) && { calorieReadDays: Number(kcal) }),
          };
          if (await run(() => api(`${props.base}/settings`, body))) setSaved(true);
        }}
      >
        {saved ? t("已保存") : t("保存")}
      </button>
    </Card>
  );
}

/** 点赞 (Ke Li 2026-11-11): how long after an event, and what share of the players each may like. */
function LikesCard(props: { base: string; initial: GeneralSettings }) {
  // What is saved now, so putting a value back after a save still sends it.
  const [init, setInit] = useState(props.initial.likes);
  const [hours, setHours] = useState(String(init.hours));
  const [pct, setPct] = useState(String(init.pct));
  const [saved, setSaved] = useState(false);
  const { busy, error, run } = useAction();
  const edit = (set: (v: string) => void) => (v: string) => {
    set(v);
    setSaved(false);
  };
  return (
    <Card title={t("点赞")}>
      <Field label={t("活动结束后多少小时内可以点赞")} type="number" value={hours} onInput={edit(setHours)} />
      <Field label={t("每人最多给百分之几的人点赞（%）")} type="number" value={pct} onInput={edit(setPct)} />
      <p class="muted small">
        {t("按到场人数算，向上取整。比如 10 人、15% 就是每人 2 个，20 人是 3 个。自己不能给自己点赞。")}
      </p>
      {error && <p class="error">{error}</p>}
      <button
        type="button"
        class="button secondary block"
        disabled={busy}
        onClick={async () => {
          const body = {
            ...(hours !== String(init.hours) && { likeHours: Number(hours) }),
            ...(pct !== String(init.pct) && { likePct: Number(pct) }),
          };
          if (await run(() => api(`${props.base}/settings`, body))) {
            setInit({ hours: Number(hours), pct: Number(pct) });
            setSaved(true);
          }
        }}
      >
        {saved ? t("已保存") : t("保存")}
      </button>
    </Card>
  );
}

/** 比分 (Ke Li 2026-11-21): off until turned on here; off hides it from every card. */
function ScoresCard(props: { base: string; initial: GeneralSettings }) {
  const [on, setOn] = useState(props.initial.scoresOn);
  const { busy, error, run } = useAction();
  async function toggle(v: boolean) {
    setOn(v);
    if (!(await run(() => api(`${props.base}/settings`, { scoresOn: v })))) setOn(!v);
  }
  return (
    <Card title={t("比分")}>
      <label class="switch-card plain">
        <span>
          <strong>{t("记录比分")}</strong>
          <small>
            {t(
              "打开后，来打球的人可以在活动卡片下记录单打、双打比分；场上的群友都确认后才算数。关闭后卡片上不再显示比分。",
            )}
          </small>
        </span>
        <input
          type="checkbox"
          role="switch"
          aria-checked={on}
          checked={on}
          disabled={busy}
          onChange={(e) => toggle((e.target as HTMLInputElement).checked)}
        />
      </label>
      {error && <p class="error">{error}</p>}
    </Card>
  );
}

/**
 * 卡路里快捷指令: the iCloud link members install and the version it sends, so a new Shortcut needs
 * no deploy (Ke Li). Members whose last upload came from an older version are asked to update.
 */
function ShortcutCard(props: { base: string; initial: GeneralSettings }) {
  const [url, setUrl] = useState(props.initial.calorieShortcut.url);
  const [version, setVersion] = useState(String(props.initial.calorieShortcut.version));
  const [saved, setSaved] = useState(false);
  const { busy, error, run } = useAction();
  const edit = (set: (v: string) => void) => (v: string) => {
    set(v);
    setSaved(false);
  };
  return (
    <Card title={t("卡路里快捷指令")}>
      <p class="muted small">
        {tx(
          "快捷指令的名字必须是「{x}」。改了快捷指令以后：把发送的 v 加一，重新分享拿到新的 iCloud 链接，两样一起填在这里。用旧版本读取过的人，活动卡片上会提示更新。",
          { x: SHORTCUT_NAME },
        )}
      </p>
      <Field label={t("iCloud 链接")} type="url" verbatim value={url} onInput={edit(setUrl)} />
      <Field label={t("版本号（快捷指令发送的 v）")} type="number" value={version} onInput={edit(setVersion)} />
      {error && <p class="error">{error}</p>}
      <button
        type="button"
        class="button secondary block"
        disabled={busy || !SHORTCUT_URL_RE.test(url.trim())}
        onClick={async () => {
          const body = { calorieShortcut: { url: url.trim(), version: Number(version) } };
          if (await run(() => api(`${props.base}/settings`, body))) setSaved(true);
        }}
      >
        {saved ? t("已保存") : t("保存")}
      </button>
    </Card>
  );
}

const AI_USE_HINT: Record<AiUse, string> = {
  photo: tk("读球馆排队屏幕的照片，要能看图"),
  notes: tk("正式版发布后，把改动写成 Telegram 通知"),
};
const EFFORT_LABEL: Record<AiEffort, string> = { low: tk("低（快）"), medium: tk("中"), high: tk("高（慢）") };

interface AiModels {
  /** On Azure: what is deployed; `ready` says its key is set. */
  models: string[];
  ready: boolean;
  /** On Claude Platform: the Claude models it offers; `claudeReady` says its key is set. */
  claudeModels?: string[];
  claudeReady?: boolean;
  /** Providers that didn't answer just now. */
  failed?: string[];
}

const sameChoice = (a: AiChoice, b: AiChoice) =>
  a.provider === b.provider && a.model === b.model && a.effort === b.effort;

/**
 * AI 模型 (Ke Li): per use a 首选 and a 备选, each on her Azure or on Claude Platform, picked from
 * what is there right now. A saved model that is no longer there still shows, marked, so the menu
 * never hides the setting.
 */
function AiCard(props: { base: string; initial: Record<AiUse, AiPicks> }) {
  const [list] = useApi<AiModels>(`${props.base}/settings/ai-models`);
  const [pick, setPick] = useState(props.initial);
  // What the server has: only changes from it are sent, so 群操作记录 names just those.
  const [stored, setStored] = useState(props.initial);
  const [saved, setSaved] = useState(false);
  const { busy, error, run } = useAction();
  const data = list.state === "ok" ? list.data : null;
  const ready = (p: AiProvider) => !!(p === "azure" ? data?.ready : data?.claudeReady);
  const modelsOn = (p: AiProvider) => (p === "azure" ? (data?.models ?? []) : (data?.claudeModels ?? []));
  const set = (use: AiUse, slot: AiSlot, part: Partial<AiChoice>) => {
    setPick((p) => ({ ...p, [use]: { ...p[use], [slot]: { ...p[use][slot], ...part } } }));
    setSaved(false);
  };
  const setProvider = (use: AiUse, slot: AiSlot, provider: AiProvider) => {
    const models = modelsOn(provider);
    const now = pick[use][slot].model;
    // Keep the model when the other provider has it too, else Sonnet, else the first offered.
    const model = models.includes(now)
      ? now
      : models.includes("claude-sonnet-5-5")
        ? "claude-sonnet-5-5"
        : (models[0] ?? now);
    set(use, slot, { provider, model });
  };
  return (
    <Card title={t("AI 模型")}>
      {data && !data.ready && !data.claudeReady && (
        <p class="muted small">
          {t("还没有设置 Azure 或 Claude Platform 的 key：拍照登记暂时用不了，发版说明直接列改动标题。")}
        </p>
      )}
      {data?.failed?.map((p) => (
        <p key={p} class="error">
          {t("{p} 暂时查不到模型，请稍后再试", { p })}
        </p>
      ))}
      {list.state === "error" && <p class="error">{list.message}</p>}
      {AI_USES.map((use) => (
        <div key={use} class="ai-model">
          <strong>{t(AI_USE_NAME[use])}</strong>
          <small class="muted">{t(AI_USE_HINT[use])}</small>
          {AI_SLOTS.map((slot) => {
            const c = pick[use][slot];
            const models = modelsOn(c.provider);
            const options = models.includes(c.model) ? models : [c.model, ...models];
            return (
              <div key={slot} class="ai-slot">
                <span class="ai-slot-name">{t(AI_SLOT_NAME[slot])}</span>
                <div class="inline">
                  <label class="field">
                    <span>{t("平台")}</span>
                    <select
                      value={c.provider}
                      disabled={!data}
                      onChange={(e) => setProvider(use, slot, (e.target as HTMLSelectElement).value as AiProvider)}
                    >
                      {AI_PROVIDERS.map((p) => (
                        <option key={p} value={p} disabled={!ready(p) && p !== c.provider}>
                          {ready(p) || !data ? AI_PROVIDER_NAME[p] : t("{p}（没有 key）", { p: AI_PROVIDER_NAME[p] })}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label class="field">
                    <span>{t("思考强度")}</span>
                    <select
                      value={c.effort}
                      onChange={(e) => set(use, slot, { effort: (e.target as HTMLSelectElement).value as AiEffort })}
                    >
                      {AI_EFFORTS.map((x) => (
                        <option key={x} value={x}>
                          {t(EFFORT_LABEL[x])}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label class="field ai-slot-model">
                    <span>{t("模型")}</span>
                    <select
                      value={c.model}
                      disabled={!data}
                      onChange={(e) => set(use, slot, { model: (e.target as HTMLSelectElement).value })}
                    >
                      {options.map((m) => (
                        <option key={m} value={m}>
                          {data && !models.includes(m) ? t("{m}（未部署）", { m }) : m}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </div>
            );
          })}
        </div>
      ))}
      <p class="muted small">{t("首选出错时自动改用备选。Kimi、DeepSeek 等模型没有思考强度，选了也不起作用。")}</p>
      {error && <p class="error">{error}</p>}
      <button
        type="button"
        class="button secondary block"
        disabled={busy}
        onClick={async () => {
          const ai = Object.fromEntries(
            AI_USES.flatMap((u) => {
              const changed = AI_SLOTS.filter((slot) => !sameChoice(pick[u][slot], stored[u][slot]));
              return changed.length ? [[u, Object.fromEntries(changed.map((slot) => [slot, pick[u][slot]]))]] : [];
            }),
          );
          if (await run(() => api(`${props.base}/settings`, { ai }))) {
            setStored(pick);
            setSaved(true);
          }
        }}
      >
        {saved ? t("已保存") : t("保存")}
      </button>
    </Card>
  );
}

/** AI 每天上限: how many photos the whole site may send to a model in a day, and today's count. */
function AiCapCard(props: { base: string; initial: AiDaily }) {
  const [cap, setCap] = useState(String(props.initial.cap));
  const [saved, setSaved] = useState(false);
  const { busy, error, run, setError } = useAction();
  async function save() {
    const n = Number(cap);
    if (cap.trim() === "" || !Number.isInteger(n) || n < 1 || n > AI_DAILY_CAP_MAX)
      return setError(t("请填 1–{n} 的整数", { n: AI_DAILY_CAP_MAX }));
    if (await run(() => api(`${props.base}/settings`, { aiDailyCap: n }))) setSaved(true);
  }
  return (
    <Card title={t("AI 每天上限")}>
      <Field
        label={t("全站每天最多识别几张照片")}
        type="number"
        value={cap}
        onInput={(v) => {
          setCap(v);
          setSaved(false);
        }}
        hint={t("拍照登记和球场图一起算，到了上限当天改为手动填写。今天已用 {n} 张", { n: props.initial.used })}
      />
      {error && <p class="error">{error}</p>}
      <button type="button" class="button secondary block" disabled={busy} onClick={save}>
        {saved ? t("已保存") : t("保存")}
      </button>
    </Card>
  );
}

/**
 * 收款设置: where members' money goes. Shown read-only; changing it needs the admin password,
 * and every change is reported to the Owner's Telegram.
 */
function PaymentCard(props: { base: string }) {
  const secret = useOwnerSecret();
  const [s, reload] = useApi<GeneralSettings>(`${props.base}/settings`);
  const [editing, setEditing] = useState(false);
  return (
    <Load result={s}>
      {(v) => {
        const empty = !v.venmoUsername;
        if (editing || empty) {
          return (
            <PaymentForm
              base={props.base}
              initial={v}
              first={empty}
              onDone={() => {
                setEditing(false);
                reload();
              }}
              onCancel={empty ? undefined : () => setEditing(false)}
            />
          );
        }
        return (
          <Card title={t("收款账户")}>
            <dl class="kv">
              <dt>Venmo</dt>
              <dd>@{v.venmoUsername}</dd>
              <dt>{t("通知邮箱")}</dt>
              <dd>{v.venmoEmail}</dd>
              <dt>Zelle</dt>
              <dd>{v.zelleAccount || t("（未填）")}</dd>
            </dl>
            <button type="button" class="link-button" onClick={() => setEditing(true)}>
              {secret.pin ? t("🔒 修改收款账户（需要安全 PIN）") : t("🔒 修改收款账户（需要群主密码）")}
            </button>
          </Card>
        );
      }}
    </Load>
  );
}

function PaymentForm(props: {
  base: string;
  initial: GeneralSettings;
  first: boolean;
  onDone: () => void;
  onCancel?: () => void;
}) {
  const secret = useOwnerSecret();
  const [venmo, setVenmo] = useState(props.initial.venmoUsername);
  const [venmoEmail, setVenmoEmail] = useState(props.initial.venmoEmail);
  const [zelle, setZelle] = useState(props.initial.zelleAccount);
  const [password, setPassword] = useState("");
  const { busy, error, run } = useAction();
  async function save(e: Event) {
    e.preventDefault();
    if (!props.first && !(await ask(t("修改后，成员付款页上的收款账号会立即改变。确定修改吗？")))) return;
    const body = { venmoUsername: venmo, venmoEmail, zelleAccount: zelle, password };
    if (await run(() => api(`${props.base}/settings/payment`, body))) props.onDone();
  }
  return (
    <Card title={t("收款账户")}>
      <form onSubmit={save}>
        {props.first && <p class="muted small">{t("成员付款时用的账号，一般只需要设置一次。")}</p>}
        <Field label={t("你的 Venmo 用户名")} value={venmo} onInput={setVenmo} hint={t("不用加 @，例如 JayVenmo")} />
        <Field
          label={t("Venmo 通知邮箱")}
          type="email"
          value={venmoEmail}
          onInput={setVenmoEmail}
          hint={t("Venmo 账户里登记的、接收收款通知的邮箱。只有发到这个邮箱的 Venmo 收款邮件才会自动对账")}
        />
        <Field
          label={t("你的 Zelle 账号（选填）")}
          value={zelle}
          onInput={setZelle}
          hint={t("手机号或邮箱，显示在付款页作为备选")}
        />
        <OwnerSecret
          base={props.base}
          value={password}
          onInput={setPassword}
          hint={
            secret.pin ? t("为防止误改，保存收款设置需要输入安全 PIN") : t("为防止误改，保存收款设置需要输入群主密码")
          }
        />
        {error && <p class="error">{error}</p>}
        <button type="submit" class="button block" disabled={busy || !password}>
          {t("保存收款设置")}
        </button>
        {props.onCancel && (
          <button class="button secondary block" type="button" onClick={props.onCancel}>
            {t("取消")}
          </button>
        )}
      </form>
    </Card>
  );
}

/** 网站默认外观: what everyone sees unless they pick their own look; saved at once. */
function ThemeCard(props: { base: string }) {
  const a = useAppearance();
  const { error, run } = useAction();
  async function choose(id: ThemeId) {
    const before = a.site;
    setSiteTheme(id);
    if (!(await run(() => api(`${props.base}/settings`, { theme: id })))) setSiteTheme(before);
  }
  return (
    <>
      <h3 class="set-head">{t("默认外观")}</h3>
      <section class="card set-list bare">
        {STYLES.map((s) => (
          <div key={s.id} class="set-item theme-line">
            <span class="theme-label">{t(s.name)}</span>
            {s.accents.map((x) => {
              const id = `${s.id}-${x.id}` as ThemeId;
              return (
                <button
                  key={id}
                  type="button"
                  title={t(x.name)}
                  aria-label={`${t(s.name)} ${t(x.name)}`}
                  class={id === a.site ? "swatch on" : "swatch"}
                  style={{ background: `linear-gradient(135deg, ${x.swatch[0]}, ${x.swatch[1]})` }}
                  onClick={() => choose(id)}
                />
              );
            })}
          </div>
        ))}
      </section>
      {a.mine && <p class="set-foot">{t("（你自己选了别的外观，所以这里换了你看不到变化。）")}</p>}
      {error && <p class="error">{error}</p>}
    </>
  );
}

/**
 * 导航栏透明度 (Ke Li 2026-11-19): how see-through the app's floating tab bar is, one choice for the
 * whole group. Saved at once; the sample shows it over the colours of an event card.
 */
function GlassCard(props: { base: string; initial: Glass }) {
  const [glass, setGlass] = useState<Glass>(props.initial);
  const { busy, error, run } = useAction();
  const names: Record<Glass, string> = { 1: t("最透明"), 2: t("透明"), 3: t("半透明"), 4: t("磨砂") };
  async function pick(g: Glass) {
    const was = glass;
    setGlass(g);
    setSiteGlass(g);
    if (!(await run(() => api(`${props.base}/settings`, { glass: g })))) {
      setGlass(was);
      setSiteGlass(was);
    }
  }
  return (
    <>
      <h3 class="set-head">{t("导航栏透明度")}</h3>
      <section class="card">
        <div class="glass-sample" aria-hidden="true">
          <span class="glass-sample-text">11/21 20:00</span>
          <span class="glass-sample-bar" data-glass={glass}>
            <span class="on">{t("活动")}</span>
            <span>{t("排行榜")}</span>
            <span>{t("我的")}</span>
          </span>
        </div>
        <div class="seg" role="group" aria-label={t("导航栏透明度")}>
          {GLASSES.map((g) => (
            <button key={g} type="button" class={g === glass ? "on" : ""} disabled={busy} onClick={() => pick(g)}>
              {names[g]}
            </button>
          ))}
        </div>
        <p class="muted small">{t("加到主屏幕的 App 底部的导航栏。全群统一，每个人看到的都一样。")}</p>
        {error && <p class="error">{error}</p>}
      </section>
    </>
  );
}

/**
 * 用 Google 登录管理页: binds the Google account signed in on this browser to the Owner. One account
 * is one person, so an account that already belongs to a member can't be bound.
 */
function GoogleAdminCard(props: { base: string; viaGoogle: boolean }) {
  type State = { bound: string | null; current: { email: string; holder: string | null; isOwner: boolean } | null };
  const [res, reload] = useApi<State>(`${props.base}/settings/google`);
  const { busy, error, run } = useAction();
  const signIn = () => go(`/api/auth/google?next=${encodeURIComponent(`${herePath()}?tab=settings&sub=security`)}`);
  async function bind() {
    if (await run(() => api(`${props.base}/settings/google/bind`, {}))) reload();
  }
  async function unbind() {
    if (!(await ask(t("解除后不能再用这个 Google 账号进入管理页（管理链接和密码照常可用）。继续吗？")))) return;
    if (!(await run(() => api(`${props.base}/settings/google/unbind`, {})))) return;
    if (props.viaGoogle) go("/admin");
    else reload();
  }
  return (
    <Card title={t("用 Google 登录管理页")}>
      <Load result={res}>
        {(g) =>
          g.bound !== null ? (
            <>
              <p>
                {tx("已绑定 {strong}。用这个账号登录后，在首页或 /admin 就能直接进入管理页，不用链接和密码。", {
                  strong: <strong>{g.bound || t("Google 账号")}</strong>,
                })}
              </p>
              {error && <p class="error">{error}</p>}
              <button type="button" class="button secondary block" disabled={busy} onClick={unbind}>
                {t("解除绑定")}
              </button>
            </>
          ) : (
            <>
              <p class="muted">
                {t("绑定一个 Google 账号（只能一个），以后用它登录就能直接进入管理页。管理链接和密码仍然可用。")}
              </p>
              {g.current?.holder ? (
                <p class="error">
                  {tx("当前登录的 {x} 已经属于成员「{x2}」，一个 Google 账号只能对应一个人。请换一个账号。", {
                    x: g.current.email,
                    x2: g.current.holder,
                  })}
                </p>
              ) : g.current ? (
                <p>{t("当前浏览器登录的 Google 账号：{email}", { email: g.current.email })}</p>
              ) : null}
              {error && <p class="error">{error}</p>}
              {g.current && !g.current.holder ? (
                <button type="button" class="button block" disabled={busy} onClick={bind}>
                  {tx("绑定 {x}", { x: g.current.email })}
                </button>
              ) : (
                <button type="button" class="button secondary block" onClick={signIn}>
                  {g.current ? t("换一个 Google 账号") : t("先登录 Google")}
                </button>
              )}
              <p class="muted small">{t("请给这个 Google 账号开启两步验证：绑定后它就是进入管理页的钥匙。")}</p>
            </>
          )
        }
      </Load>
    </Card>
  );
}
