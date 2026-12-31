import { INVITE_DAYS } from "../../../../shared/invite";
import type { GeneralSettings } from "./common";
import { useState } from "preact/hooks";
import { SHORTCUT_NAME, SHORTCUT_URL_RE } from "../../../../shared/calories";
import type { QueueAccountsView } from "../../../../shared/courtQueue";
import {
  APP_NAME_MAX,
  GLASSES,
  type Glass,
  SITE_LANGS,
  type AppNames,
  MAX_AUTO_JOINS_PER_DAY,
  MAX_LEAVE_DAYS,
  checkAutoJoinCap,
  checkLeaveDays,
} from "../../../../shared/rules";
import { GROUP_TAGS, type GroupTagId } from "../../../../shared/groupTags";
import type { ThemeId } from "../../../../shared/themes";
import { GlassSample, SchemePicker } from "../../../Appearance";
import { api } from "../../../api";
import { Card, Field, SettingRow, typedNumber, useAction } from "../../../components";
import { OwnerSecret } from "../../AdminPin";
import { zoneLabel } from "../../../zones";
import { ZoneSelect } from "../../../ZoneSelect";
import { refreshAll } from "../../../hooks";
import {
  rememberZone,
  setAppNames,
  setSiteGlass,
  setSiteTheme,
  setSiteTitle,
  useAppearance,
  useRally,
} from "../../../site";
import { LANGS, t, tx } from "../../../i18n";
import { groupNo } from "../../../../shared/groupNumber";

/**
 * 公共页面 (Ke Li 2026-11-05, option C): one list like the 设置 menu. 名称 opens the page that holds
 * both the site title and the 桌面图标名称; 排行榜 opens its own page.
 */
export function PublicPageCard(props: { initial: GeneralSettings; openNames: () => void; openBoards: () => void }) {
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
export function NamesPage(props: { base: string; initial: GeneralSettings }) {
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
export function ZoneCard(props: { base: string; initial: string; mine: boolean }) {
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

/**
 * 入群要审核, off = auto-join (Ke Li 2026-11-03): 申请加入 then lets people straight in; the Owner and
 * admins switch it. `on` is the stored autoJoin, the opposite of what the switch shows.
 */
export function JoinCard(props: { base: string; initial: GeneralSettings }) {
  const [on, setOn] = useState(props.initial.autoJoin);
  const [cap, setCap] = useState(String(props.initial.autoJoinCap));
  const [saved, setSaved] = useState(false);
  const { busy, error, run, setError } = useAction();
  async function saveCap() {
    const n = typedNumber(cap);
    const err = checkAutoJoinCap(n);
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
          <strong>{t("入群要审核")}</strong>
          {on && (
            <small>
              {t("任何人都能自己加入并报名。没审核过的新成员要来打过一次球，才能看到球馆账号密码和用拍照登记。")}
            </small>
          )}
        </span>
        <input
          type="checkbox"
          role="switch"
          aria-checked={!on}
          checked={!on}
          disabled={busy}
          onChange={(e) => toggle(!(e.target as HTMLInputElement).checked)}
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
          <button type="button" class="button block" disabled={busy} onClick={saveCap}>
            {saved ? t("已保存") : t("保存")}
          </button>
        </>
      )}
      {error && <p class="error">{error}</p>}
    </Card>
  );
}

/** 退群 (Ke Li 2026-12-26): after how many days someone who left owing nothing is deleted by itself. */
export function LeaveCard(props: { base: string; initial: GeneralSettings }) {
  const [days, setDays] = useState(String(props.initial.leaveDays));
  const [saved, setSaved] = useState(false);
  const { busy, error, run, setError } = useAction();
  async function save() {
    const n = typedNumber(days);
    const err = checkLeaveDays(n);
    if (err) return setError(err);
    if (await run(() => api(`${props.base}/settings`, { leaveDays: n }))) setSaved(true);
  }
  return (
    <Card title={t("退群设置")}>
      <Field
        label={t("退群后几天自动归档")}
        type="number"
        value={days}
        onInput={(v) => {
          setDays(v);
          setSaved(false);
        }}
        hint={t(
          "1–{n}。成员可以自己退群：没有欠款的，到期自动归档（删除资料，名单和账单保留），这之前可以回来；有欠款的不会自动归档，在「成员 › 已退群」等你处理。",
          { n: MAX_LEAVE_DAYS },
        )}
      />
      <button type="button" class="button block" disabled={busy} onClick={save}>
        {saved ? t("已保存") : t("保存")}
      </button>
      {error && <p class="error">{error}</p>}
    </Card>
  );
}

export function SignupCard(props: { base: string; initial: GeneralSettings }) {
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
          if (await run(() => api(`${props.base}/settings`, { friendCap: typedNumber(cap) }))) setSaved(true);
        }}
      >
        {saved ? t("已保存") : t("保存")}
      </button>
    </Card>
  );
}

/** 天数: how far back an already-started event may be created, and how long 读取卡路里 stays open (Ke Li). */
/** 空闲账号提醒 (Ke Li): the share of an event's hall accounts sitting idle that sets it off; 0 = off. */
export function IdleAlertCard(props: { base: string; initial: GeneralSettings }) {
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
          if (await run(() => api(`${props.base}/settings`, { idleAlertPct: typedNumber(pct) }))) setSaved(true);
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
export function QueueViewCard(props: { base: string; initial: GeneralSettings }) {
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
export function QueueDayCard(props: { base: string; initial: GeneralSettings }) {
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

/**
 * 邀请码有效期 (Ke Li 2026-12-26: 「群主可以在高级设置里面设置…时间限制是多少」): how long each day's
 * invite code and QR code go on working. For the codes made from now on.
 */
export function InviteDaysCard(props: { base: string; initial: GeneralSettings }) {
  const [days, setDays] = useState(props.initial.inviteDays);
  const { busy, error, run } = useAction();
  async function pick(n: number) {
    const was = days;
    setDays(n);
    if (!(await run(() => api(`${props.base}/settings`, { inviteDays: n })))) setDays(was);
  }
  return (
    <Card title={t("邀请码有效期")}>
      <p class="muted small">{t("邀请码和二维码每天换一个新的。每个码出来以后还能用几天：")}</p>
      <div class="seg" role="group" aria-label={t("邀请码有效期")}>
        {INVITE_DAYS.map((n) => (
          <button key={n} type="button" class={days === n ? "on" : ""} disabled={busy} onClick={() => pick(n)}>
            {t("{n} 天", { n })}
          </button>
        ))}
      </div>
      <p class="muted small">{t("改了以后只影响新出的码，已经发出去的按原来的日期到期。")}</p>
      {error && <p class="error">{error}</p>}
    </Card>
  );
}

/**
 * 成员可以把活动分享到群外 (Ke Li 2026-12-26): on, anyone in the group can pass one event on to
 * people outside by its own link; off, events are for the group only.
 */
export function ShareOutCard(props: { base: string; initial: GeneralSettings }) {
  const [on, setOn] = useState(props.initial.shareOut);
  const { busy, error, run } = useAction();
  async function toggle(v: boolean) {
    setOn(v);
    if (!(await run(() => api(`${props.base}/settings`, { shareOut: v })))) setOn(!v);
  }
  return (
    <Card title={t("分享活动")}>
      <label class="switch-card plain">
        <span>
          <strong>{t("成员可以把活动分享到群外")}</strong>
          <small>
            {on
              ? t("拿到链接的人只能看到那一场的时间、球馆和人数，并可以由此申请入群。活动结束后链接失效。")
              : t("活动只有群里的人能看到；已经发出去的活动链接都打不开。")}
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

export function DaysCard(props: { base: string; initial: GeneralSettings }) {
  // What is saved now, so putting a value back after a save still sends it.
  const [init, setInit] = useState({ past: props.initial.pastEventDays, kcal: props.initial.calorieReadDays });
  const [past, setPast] = useState(String(init.past));
  const [kcal, setKcal] = useState(String(init.kcal));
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
            ...(past !== String(init.past) && { pastEventDays: typedNumber(past) }),
            ...(kcal !== String(init.kcal) && { calorieReadDays: typedNumber(kcal) }),
          };
          if (await run(() => api(`${props.base}/settings`, body))) {
            setInit({ past: Number(past), kcal: Number(kcal) });
            setSaved(true);
          }
        }}
      >
        {saved ? t("已保存") : t("保存")}
      </button>
    </Card>
  );
}

/** 点赞 (Ke Li 2026-11-11): how long after an event, and what share of the players each may like. */
export function LikesCard(props: { base: string; initial: GeneralSettings }) {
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
            ...(hours !== String(init.hours) && { likeHours: typedNumber(hours) }),
            ...(pct !== String(init.pct) && { likePct: typedNumber(pct) }),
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
export function ScoresCard(props: { base: string; initial: GeneralSettings }) {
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
              "打开后，来打球的人可以在活动卡片下记录单打、双打比分；对方有一人确认就算数。关闭后卡片上不再显示比分。",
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

/** 活动地图 (Ke Li 2026-12-30): off until turned on here; off, the cards keep their court lines. */
export function VenueMapsCard(props: { base: string; initial: boolean }) {
  const [on, setOn] = useState(props.initial);
  const { busy, error, run } = useAction();
  async function toggle(v: boolean) {
    setOn(v);
    if (!(await run(() => api(`${props.base}/settings`, { venueMaps: v })))) setOn(!v);
  }
  return (
    <Card title={t("活动地图")}>
      <label class="switch-card plain">
        <span>
          <strong>{t("活动卡片显示球馆附近地图")}</strong>
          <small>{t("新地址的地图要过一会儿才画好。")}</small>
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
export function ShortcutCard(props: { base: string; initial: GeneralSettings }) {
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

/** 网站默认外观: what everyone sees unless they pick their own look; saved at once. */
export function ThemeCard(props: { base: string }) {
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
      <section class="card theme-card">
        <SchemePicker value={a.site} onPick={choose} />
      </section>
      {a.mine && <p class="set-foot">{t("（你自己选了别的外观，所以这里换了你看不到变化。）")}</p>}
      {error && <p class="error">{error}</p>}
    </>
  );
}

/**
 * 群的标签颜色 (Ke Li 2026-12-28: 「就让群主自己来设颜色」): the colour of the group's mark on its events'
 * cards in everyone's 活动, the edge and the tag with its name. One of the tag colours, which are apart
 * from the looks above; until picked, the one the group's number gives it. Saved at once.
 */
export function TagCard(props: { base: string; name: string; initial: GroupTagId | null; inTurn: GroupTagId }) {
  const [tag, setTag] = useState(props.initial);
  const { error, run } = useAction();
  const now = tag ?? props.inTurn;
  async function pick(id: GroupTagId) {
    const was = tag;
    setTag(id);
    if (!(await run(() => api(`${props.base}/settings`, { tag: id })))) setTag(was);
  }
  return (
    <>
      <h3 class="set-head">{t("群的标签颜色")}</h3>
      <section class="card tag-card">
        <p class="tag-sample" style={{ "--g": GROUP_TAGS.find((c) => c.id === now)!.hex }}>
          <span class="g-tag">{props.name}</span>
        </p>
        <div class="group-colours" role="group" aria-label={t("群的标签颜色")}>
          {GROUP_TAGS.map((c) => (
            <button
              type="button"
              key={c.id}
              title={t(c.name)}
              aria-label={t(c.name)}
              aria-pressed={c.id === now}
              class={c.id === now ? "swatch on" : "swatch"}
              style={{ background: c.hex }}
              onClick={() => pick(c.id)}
            />
          ))}
        </div>
      </section>
      <p class="set-foot">{t("活动卡片、分享图片和群的图标都用这个颜色，所有人看到的都一样。")}</p>
      {error && <p class="error">{error}</p>}
    </>
  );
}

/**
 * 导航栏透明度 (Ke Li 2026-11-19): how see-through the app's floating tab bar is, one choice for the
 * whole group. Saved at once; the sample shows it over the colours of an event card.
 */
export function GlassCard(props: { base: string; initial: Glass }) {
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
        <GlassSample glass={glass} />
        <div class="seg" role="group" aria-label={t("导航栏透明度")}>
          {GLASSES.map((g) => (
            <button key={g} type="button" class={g === glass ? "on" : ""} disabled={busy} onClick={() => pick(g)}>
              {names[g]}
            </button>
          ))}
        </div>
        {error && <p class="error">{error}</p>}
      </section>
    </>
  );
}
