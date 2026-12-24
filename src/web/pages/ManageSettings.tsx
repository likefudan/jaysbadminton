import { useState } from "preact/hooks";
import { useLocation } from "preact-iso";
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
  type AiEffort,
  type AiPicks,
  type AiProvider,
  type AiSlot,
  type AiUse,
} from "../../shared/ai";
import { SHORTCUT_URL_RE } from "../../shared/calories";
import { api } from "../api";
import { useAction } from "../components";
import { useApi } from "../hooks";
import { t, tk } from "../lang";
import { many, usd } from "./Figures";
import { Oops, Row, Screen, type TabsAt, Wait } from "./RallyLook";

/**
 * 管理 › 全站设置 (Ke Li 2026-12-24), the 超级管理员's: what is set once for every group. AI 模型 and the AI limit
 * moved here from each group's own 设置; a group's own limit is changed on its page in 管理 (GroupLimit).
 * Server: src/worker/siteSettings.ts, routes/groups.ts.
 */
const ROOT = "/groups/manage";
/** 全站管理, one row down from 管理 (Ke Li 2026-12-24). */
const SITE = `${ROOT}/site`;
const HERE = `${ROOT}/settings`;

interface Site {
  ai: Record<AiUse, AiPicks>;
  /** Photos a day for each group. */
  cap: number;
  /** US$ a month, or null with none. */
  budget: number | null;
  /** The 卡路里 Shortcut every group's members install. */
  shortcut: { url: string; version: number };
  /** Each model with a price, the site's own or the list's. */
  prices: {
    model: string;
    input: number;
    output: number;
    own: boolean;
    list: { input: number; output: number } | null;
  }[];
  /** What a group made from now on starts with. */
  newGroups: { pastEventDays: number; friendCap: number; scoresOn: boolean; likeHours: number; likePct: number };
  /** Groups that are open, and how many have a limit of their own. */
  groups: number;
  own: number;
}
interface Page {
  tabs: TabsAt;
  /** After a change the first page shows. */
  reload: () => void;
}

const EFFORT_LABEL: Record<AiEffort, string> = { low: tk("低（快）"), medium: tk("中"), high: tk("高（慢）") };
const USE_TITLE: Record<AiUse, string> = { photo: tk("拍照登记和球场图"), notes: tk("发版说明") };
const choiceText = (c: AiChoice) => `${AI_PROVIDER_NAME[c.provider]} · ${c.model}`;

export function SiteSettings({ tabs }: Page) {
  const [site] = useApi<Site>("/api/groups/settings");
  return (
    <Screen title={t("全站设置")} back={[SITE, t("全站管理")]} tabs={tabs}>
      <Wait result={site}>
        {(s) => (
          <>
            <div class="card set-list bare">
              <Row label={t("AI 模型")} sub={choiceText(s.ai.photo.primary)} href={`${HERE}/ai`} />
              <Row
                label={t("AI 上限和预算")}
                sub={[
                  t("每群每天 {n} 张", { n: many(s.cap) }),
                  s.budget ? t("每月 {money}", { money: usd(s.budget) }) : t("没有设预算"),
                ].join(" · ")}
                href={`${HERE}/limits`}
              />
              <Row
                label={t("模型单价")}
                sub={
                  s.prices.some((p) => p.own)
                    ? t("{n} 个模型用自己填的单价", { n: s.prices.filter((p) => p.own).length })
                    : t("都按公开价估算")
                }
                href={`${HERE}/prices`}
              />
            </div>
            <div class="card set-list bare">
              <Row
                label={t("卡路里快捷指令")}
                end={t("版本 {n}", { n: s.shortcut.version })}
                href={`${HERE}/shortcut`}
              />
              <Row
                label={t("新群默认设置")}
                sub={t("补建 {days} 天内 · 带朋友上限 {cap}", {
                  days: s.newGroups.pastEventDays,
                  cap: s.newGroups.friendCap,
                })}
                href={`${HERE}/new-groups`}
              />
            </div>
            <p class="muted small rl-note">{t("这里改了，所有的群一起变。各群自己的设置还在各群的管理页里。")}</p>
          </>
        )}
      </Wait>
    </Screen>
  );
}

interface AiModels {
  models: string[];
  ready: boolean;
  claudeModels?: string[];
  claudeReady?: boolean;
  failed?: string[];
}
const sameChoice = (a: AiChoice, b: AiChoice) =>
  a.provider === b.provider && a.model === b.model && a.effort === b.effort;

/** AI 模型: per use a 首选 and a 备选, picked from what the providers have right now. */
export function SiteAi({ tabs }: Page) {
  const [site] = useApi<Site>("/api/groups/settings");
  return (
    <Screen title={t("AI 模型")} back={[HERE, t("全站设置")]} tabs={tabs}>
      <Wait result={site}>{(s) => <AiForm site={s} />}</Wait>
    </Screen>
  );
}
function AiForm({ site }: { site: Site }) {
  const [list] = useApi<AiModels>("/api/groups/settings/ai-models");
  const [pick, setPick] = useState(site.ai);
  // Only what changed is sent, so 操作记录 names just that.
  const [stored, setStored] = useState(site.ai);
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
    // Keep the model where the other provider has it too, else the first it offers.
    set(use, slot, { provider, model: models.includes(now) ? now : (models[0] ?? now) });
  };
  const value = (e: Event) => (e.target as HTMLSelectElement).value;
  async function save() {
    const ai = Object.fromEntries(
      AI_USES.flatMap((u) => {
        const changed = AI_SLOTS.filter((slot) => !sameChoice(pick[u][slot], stored[u][slot]));
        return changed.length ? [[u, Object.fromEntries(changed.map((slot) => [slot, pick[u][slot]]))]] : [];
      }),
    );
    if (await run(() => api("/api/groups/settings", { ai }))) {
      setStored(pick);
      setSaved(true);
    }
  }
  return (
    <>
      {data?.failed?.map((p) => (
        <Oops key={p} error={t("{p} 暂时查不到模型，请稍后再试", { p })} />
      ))}
      {list.state === "error" && <Oops error={list.message} />}
      {AI_USES.map((use) => (
        <div key={use} class="card">
          <h3>{t(USE_TITLE[use])}</h3>
          {AI_SLOTS.map((slot) => {
            const c = pick[use][slot];
            const models = modelsOn(c.provider);
            const options = models.includes(c.model) ? models : [c.model, ...models];
            const name = `${t(AI_USE_NAME[use])} ${t(AI_SLOT_NAME[slot])}`;
            return (
              <div key={slot} class="field">
                <span>{t(AI_SLOT_NAME[slot])}</span>
                <div class="rl-selects">
                  <select
                    aria-label={`${name} ${t("平台")}`}
                    value={c.provider}
                    disabled={!data}
                    onChange={(e) => setProvider(use, slot, value(e) as AiProvider)}
                  >
                    {AI_PROVIDERS.map((p) => (
                      <option key={p} value={p} disabled={!ready(p) && p !== c.provider}>
                        {ready(p) || !data ? AI_PROVIDER_NAME[p] : t("{p}（没有 key）", { p: AI_PROVIDER_NAME[p] })}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label={`${name} ${t("思考强度")}`}
                    value={c.effort}
                    onChange={(e) => set(use, slot, { effort: value(e) as AiEffort })}
                  >
                    {AI_EFFORTS.map((x) => (
                      <option key={x} value={x}>
                        {t(EFFORT_LABEL[x])}
                      </option>
                    ))}
                  </select>
                  <select
                    class="whole"
                    aria-label={`${name} ${t("模型")}`}
                    value={c.model}
                    disabled={!data}
                    onChange={(e) => set(use, slot, { model: value(e) })}
                  >
                    {options.map((m) => (
                      <option key={m} value={m}>
                        {data && !models.includes(m) ? t("{m}（未部署）", { m }) : m}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            );
          })}
        </div>
      ))}
      <Oops error={error} />
      <button type="button" class="button block" disabled={busy} onClick={save}>
        {saved ? t("已保存") : t("保存")}
      </button>
      <p class="muted small rl-note">
        {t("首选出错时自动改用备选。改了以后，{n} 个群都用新的模型，一分钟内生效。", { n: many(site.groups) })}
      </p>
    </>
  );
}

const wholeNumber = (text: string, min: number, max: number): number | null => {
  const n = Number(text);
  return text.trim() !== "" && Number.isInteger(n) && n >= min && n <= max ? n : null;
};
function Number_(props: { label: string; value: string; onInput: (v: string) => void; hint?: string }) {
  return (
    <label class="field">
      <span>{props.label}</span>
      <input
        type="number"
        inputMode="numeric"
        value={props.value}
        onInput={(e) => props.onInput((e.target as HTMLInputElement).value)}
      />
      {props.hint && <small>{props.hint}</small>}
    </label>
  );
}

/** AI 上限和预算: photos a day for each group, and the month's budget, which only warns. */
export function SiteLimits({ tabs, reload }: Page) {
  const [site] = useApi<Site>("/api/groups/settings");
  return (
    <Screen title={t("AI 上限和预算")} back={[HERE, t("全站设置")]} tabs={tabs}>
      <Wait result={site}>{(s) => <LimitsForm site={s} reload={reload} />}</Wait>
    </Screen>
  );
}
function LimitsForm({ site, reload }: { site: Site; reload: () => void }) {
  const [cap, setCap] = useState(String(site.cap));
  const [budget, setBudget] = useState(site.budget ? String(site.budget) : "");
  const [saved, setSaved] = useState(false);
  const { busy, error, run, setError } = useAction();
  const typed = (set: (v: string) => void) => (v: string) => {
    set(v);
    setSaved(false);
  };
  async function save(e: Event) {
    e.preventDefault();
    const n = wholeNumber(cap, 1, AI_DAILY_CAP_MAX);
    if (n === null) return setError(t("每天上限请填 1–{n} 的整数", { n: AI_DAILY_CAP_MAX }));
    const money = budget.trim() === "" ? 0 : wholeNumber(budget, 1, 100_000);
    if (money === null) return setError(t("每月预算请填整数，不设就留空"));
    if (await run(() => api("/api/groups/settings", { cap: n, budget: money }))) {
      setSaved(true);
      reload();
    }
  }
  return (
    <form onSubmit={save}>
      <div class="card">
        <Number_
          label={t("每个群每天最多识别几张照片")}
          value={cap}
          onInput={typed(setCap)}
          hint={t("拍照登记和球场图一起算。到了上限，那个群当天改为手动填写。")}
        />
        <Number_
          label={t("每月预算（美元）")}
          value={budget}
          onInput={typed(setBudget)}
          hint={t("全站花到 80% 和 100% 时在「管理」里提醒你。不会自动停掉任何群。")}
        />
      </div>
      <Oops error={error} />
      <button type="submit" class="button block" disabled={busy}>
        {saved ? t("已保存") : t("保存")}
      </button>
      <p class="muted small rl-note">
        {site.own > 0
          ? t("{n} 个群有单独设的上限，不跟着这里变。在那个群的页面里改。", { n: site.own })
          : t("某个群要多一点、少一点或者关掉 AI，在那个群的页面里单独设。")}
      </p>
    </form>
  );
}

/** 卡路里快捷指令: the iCloud link members install and the version it sends, one for every group. */
export function SiteShortcut({ tabs }: Page) {
  const [site] = useApi<Site>("/api/groups/settings");
  return (
    <Screen title={t("卡路里快捷指令")} back={[HERE, t("全站设置")]} tabs={tabs}>
      <Wait result={site}>{(s) => <ShortcutForm site={s} />}</Wait>
    </Screen>
  );
}
function ShortcutForm({ site }: { site: Site }) {
  const [url, setUrl] = useState(site.shortcut.url);
  const [version, setVersion] = useState(String(site.shortcut.version));
  const [saved, setSaved] = useState(false);
  const { busy, error, run, setError } = useAction();
  const typed = (set: (v: string) => void) => (v: string) => {
    set(v);
    setSaved(false);
  };
  async function save(e: Event) {
    e.preventDefault();
    const n = wholeNumber(version, 1, 999);
    if (n === null) return setError(t("版本号请填 1–999"));
    if (!SHORTCUT_URL_RE.test(url.trim()))
      return setError(t("请填 iCloud 快捷指令链接（https://www.icloud.com/shortcuts/…）"));
    if (await run(() => api("/api/groups/settings", { shortcut: { url: url.trim(), version: n } }))) setSaved(true);
  }
  return (
    <form onSubmit={save}>
      <div class="card">
        <label class="field">
          <span>{t("iCloud 链接")}</span>
          <input
            type="url"
            value={url}
            autocapitalize="none"
            onInput={(e) => typed(setUrl)((e.target as HTMLInputElement).value)}
          />
        </label>
        <Number_ label={t("版本号")} value={version} onInput={typed(setVersion)} />
      </div>
      <Oops error={error} />
      <button type="submit" class="button block" disabled={busy}>
        {saved ? t("已保存") : t("保存")}
      </button>
      <p class="muted small rl-note">
        {t("快捷指令更新后，把新的 iCloud 链接和版本号一起填在这里。所有群的成员下次读取卡路里时，会提示安装新版。")}
      </p>
    </form>
  );
}

type How = "site" | "own" | "off";
/** One group's AI limit: as every group's, a number of its own, or the AI off. */
export function GroupLimit(props: Page & { slug: string }) {
  const at = `/api/groups/all/${encodeURIComponent(props.slug)}`;
  const [group] = useApi<{ name: string; aiCap: number | null; siteCap: number }>(at);
  const back = `${ROOT}/groups/${props.slug}`;
  const name = group.state === "ok" ? group.data.name : props.slug;
  return (
    <Screen title={t("AI 上限")} sub={name} back={[back, name]} tabs={props.tabs}>
      <Wait result={group}>{(g) => <GroupLimitForm {...g} at={at} back={back} />}</Wait>
    </Screen>
  );
}
function GroupLimitForm(props: { aiCap: number | null; siteCap: number; at: string; back: string }) {
  const [how, setHow] = useState<How>(props.aiCap === null ? "site" : props.aiCap === 0 ? "off" : "own");
  const [own, setOwn] = useState(String(props.aiCap || props.siteCap));
  const { busy, error, run, setError } = useAction();
  const { route } = useLocation();
  const HOW: [How, string][] = [
    ["site", tk("跟全站一样")],
    ["own", tk("单独设")],
    ["off", tk("关掉 AI")],
  ];
  async function save(e: Event) {
    e.preventDefault();
    const n = how === "own" ? wholeNumber(own, 1, AI_DAILY_CAP_MAX) : how === "off" ? 0 : null;
    if (how === "own" && n === null) return setError(t("每天上限请填 1–{n} 的整数", { n: AI_DAILY_CAP_MAX }));
    if (await run(() => api(`${props.at}/ai-cap`, { cap: n }))) route(props.back, true);
  }
  return (
    <form onSubmit={save}>
      <div class="card">
        <div class="seg" role="group" aria-label={t("AI 上限")}>
          {HOW.map(([h, label]) => (
            <button type="button" key={h} aria-pressed={how === h} onClick={() => setHow(h)}>
              {t(label)}
            </button>
          ))}
        </div>
        {how === "site" && <p class="muted">{t("每天最多 {n} 张，全站设置改了它也跟着变。", { n: props.siteCap })}</p>}
        {how === "own" && <Number_ label={t("这个群每天最多识别几张照片")} value={own} onInput={setOwn} />}
        {how === "off" && <p class="muted">{t("这个群不能用拍照登记和识别球场图，其他功能照常。")}</p>}
      </div>
      <Oops error={error} />
      <button type="submit" class="button block" disabled={busy}>
        {t("保存")}
      </button>
      <p class="muted small rl-note">{t("群主和管理员在「群概况」里看得到这个上限，但不能改。一分钟内生效。")}</p>
    </form>
  );
}

interface PriceRow {
  model: string;
  input: string;
  output: string;
}
const amount = (text: string): number | null => {
  const n = Number(text);
  return text.trim() !== "" && Number.isFinite(n) && n >= 0 && n <= 10_000 ? n : null;
};

/**
 * 模型单价: what a million tokens cost on each model, which the AI 花销 everywhere is worked out with. The
 * list's prices are Claude's public ones; a model without one (GPT, Grok…) shows tokens only until it
 * gets one here, and one billed differently can be given the bill's price.
 */
export function SitePrices({ tabs, reload }: Page) {
  const [site] = useApi<Site>("/api/groups/settings");
  return (
    <Screen title={t("模型单价")} back={[HERE, t("全站设置")]} tabs={tabs}>
      <Wait result={site}>{(s) => <PricesForm site={s} reload={reload} />}</Wait>
    </Screen>
  );
}
function PricesForm({ site, reload }: { site: Site; reload: () => void }) {
  const [rows, setRows] = useState<PriceRow[]>(
    site.prices.filter((p) => p.own).map((p) => ({ model: p.model, input: String(p.input), output: String(p.output) })),
  );
  const [saved, setSaved] = useState(false);
  const { busy, error, run, setError } = useAction();
  const change = (next: PriceRow[]) => {
    setRows(next);
    setSaved(false);
  };
  const set = (i: number, part: Partial<PriceRow>) => change(rows.map((r, j) => (j === i ? { ...r, ...part } : r)));
  // Those the site has no price of its own for go by the list.
  const listed = site.prices.filter((p) => p.list && !rows.some((r) => r.model.trim() === p.model));
  async function save(e: Event) {
    e.preventDefault();
    const prices: { model: string; input: number; output: number }[] = [];
    for (const r of rows) {
      const input = amount(r.input);
      const output = amount(r.output);
      if (!r.model.trim()) return setError(t("请填模型的名字"));
      if (input === null || output === null) return setError(t("单价请填 0–10000 的数"));
      prices.push({ model: r.model.trim(), input, output });
    }
    if (await run(() => api("/api/groups/settings", { prices }))) {
      setSaved(true);
      reload();
    }
  }
  return (
    <form onSubmit={save}>
      <p class="muted small rl-note">
        {t("每百万 token 的美元价，输入和输出分开。AI 花销都按这里的单价估算，实际以账单为准。")}
      </p>
      {rows.map((r, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: rows are typed into in place and have no other name yet
        <div class="card rl-price" key={i}>
          <label class="field">
            <span>{t("模型")}</span>
            <input
              type="text"
              value={r.model}
              autocapitalize="off"
              autocomplete="off"
              spellcheck={false}
              placeholder="gpt-5"
              onInput={(e) => set(i, { model: (e.target as HTMLInputElement).value })}
            />
          </label>
          <div class="rl-price-two">
            <label class="field">
              <span>{t("输入")}</span>
              <input
                type="number"
                inputMode="decimal"
                step="any"
                min="0"
                value={r.input}
                onInput={(e) => set(i, { input: (e.target as HTMLInputElement).value })}
              />
            </label>
            <label class="field">
              <span>{t("输出")}</span>
              <input
                type="number"
                inputMode="decimal"
                step="any"
                min="0"
                value={r.output}
                onInput={(e) => set(i, { output: (e.target as HTMLInputElement).value })}
              />
            </label>
          </div>
          <button type="button" class="rl-price-del" onClick={() => change(rows.filter((_, j) => j !== i))}>
            {site.prices.find((p) => p.model === r.model.trim())?.list ? t("改回公开价") : t("删除")}
          </button>
        </div>
      ))}
      <button
        type="button"
        class="button secondary block"
        onClick={() => change([...rows, { model: "", input: "", output: "" }])}
      >
        {t("添加一个模型的单价")}
      </button>
      <Oops error={error} />
      <button type="submit" class="button block" disabled={busy}>
        {saved ? t("已保存") : t("保存")}
      </button>
      {listed.length > 0 && (
        <>
          <h2 class="section-title">{t("按公开价算的模型")}</h2>
          <div class="card set-list bare">
            {listed.map((p) => (
              <Row
                key={p.model}
                label={p.model}
                sub={t("输入 {input} · 输出 {output}", { input: `$${p.input}`, output: `$${p.output}` })}
                end={t("改")}
                onClick={() => change([...rows, { model: p.model, input: String(p.input), output: String(p.output) }])}
              />
            ))}
          </div>
        </>
      )}
    </form>
  );
}

/**
 * 新群默认设置: what a group made from now on starts with in its own 设置. Its Owner changes it there as
 * before, and groups that exist already are not touched.
 */
export function SiteNewGroups({ tabs, reload }: Page) {
  const [site] = useApi<Site>("/api/groups/settings");
  return (
    <Screen title={t("新群默认设置")} back={[HERE, t("全站设置")]} tabs={tabs}>
      <Wait result={site}>{(s) => <NewGroupsForm site={s} reload={reload} />}</Wait>
    </Screen>
  );
}
function NewGroupsForm({ site, reload }: { site: Site; reload: () => void }) {
  const [days, setDays] = useState(String(site.newGroups.pastEventDays));
  const [cap, setCap] = useState(String(site.newGroups.friendCap));
  const [scores, setScores] = useState(site.newGroups.scoresOn);
  const [hours, setHours] = useState(String(site.newGroups.likeHours));
  const [pct, setPct] = useState(String(site.newGroups.likePct));
  const [saved, setSaved] = useState(false);
  const { busy, error, run, setError } = useAction();
  const typed = (set: (v: string) => void) => (v: string) => {
    set(v);
    setSaved(false);
  };
  async function save(e: Event) {
    e.preventDefault();
    const pastEventDays = wholeNumber(days, 1, 3650);
    if (pastEventDays === null) return setError(t("补建天数请填 1–3650"));
    const friendCap = wholeNumber(cap, 0, 10);
    if (friendCap === null) return setError(t("带朋友上限请填 0–10"));
    const likeHours = wholeNumber(hours, 1, 720);
    if (likeHours === null) return setError(t("点赞时间请填 1–720 小时"));
    const likePct = wholeNumber(pct, 1, 100);
    if (likePct === null) return setError(t("点赞比例请填 1–100"));
    const newGroups = { pastEventDays, friendCap, scoresOn: scores, likeHours, likePct };
    if (await run(() => api("/api/groups/settings", { newGroups }))) {
      setSaved(true);
      reload();
    }
  }
  return (
    <form onSubmit={save}>
      <div class="card">
        <Number_
          label={t("可以补建几天内已经开始的活动")}
          value={days}
          onInput={typed(setDays)}
          hint={t("群主和管理员补建以前打过的活动时，最早能补到多少天以前。")}
        />
        <Number_
          label={t("每人每场最多带几位朋友")}
          value={cap}
          onInput={typed(setCap)}
          hint={t("填 0 就是不能带朋友。")}
        />
        <Number_ label={t("活动结束后几小时内可以点赞")} value={hours} onInput={typed(setHours)} />
        <Number_ label={t("每人最多给百分之几的球友点赞")} value={pct} onInput={typed(setPct)} />
      </div>
      <div class="rl-switches">
        <label class="switch-card">
          <span>
            <strong>{t("比分记录")}</strong>
            <small>{t("新群一建好就打开比分记录。")}</small>
          </span>
          <input
            type="checkbox"
            role="switch"
            aria-checked={scores}
            checked={scores}
            onChange={() => {
              setScores(!scores);
              setSaved(false);
            }}
          />
        </label>
      </div>
      <Oops error={error} />
      <button type="submit" class="button block" disabled={busy}>
        {saved ? t("已保存") : t("保存")}
      </button>
      <p class="muted small rl-note">
        {t(
          "只对以后新建的群有效，已经有的群不变。每个群的群主照样可以在自己群的设置里改。入群要不要审核，由申请建群的人在申请时选。",
        )}
      </p>
    </form>
  );
}
