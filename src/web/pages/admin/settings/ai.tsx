import { useState } from "preact/hooks";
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
} from "../../../../shared/ai";
import { api } from "../../../api";
import { Card, Field, useAction } from "../../../components";
import { useApi } from "../../../hooks";
import { t, tk, tm } from "../../../i18n";

export const AI_USE_HINT: Record<AiUse, string> = {
  photo: tk("读球馆排队屏幕的照片，要能看图"),
  notes: tk("正式版发布后，把改动写成 Telegram 通知"),
};
export const EFFORT_LABEL: Record<AiEffort, string> = { low: tk("低（快）"), medium: tk("中"), high: tk("高（慢）") };

export interface AiModels {
  /** On Azure: what is deployed; `ready` says its key is set. */
  models: string[];
  ready: boolean;
  /** On Claude Platform: the Claude models it offers; `claudeReady` says its key is set. */
  claudeModels?: string[];
  claudeReady?: boolean;
  /** Providers that didn't answer just now. */
  failed?: string[];
}

export const sameChoice = (a: AiChoice, b: AiChoice) =>
  a.provider === b.provider && a.model === b.model && a.effort === b.effort;

/**
 * AI 模型 (Ke Li): per use a 首选 and a 备选, each on her Azure or on Claude Platform, picked from
 * what is there right now. A saved model that is no longer there still shows, marked, so the menu
 * never hides the setting.
 */
export function AiCard(props: { base: string; initial: Record<AiUse, AiPicks> }) {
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
      {list.state === "error" && <p class="error">{tm(list.message)}</p>}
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
export function AiCapCard(props: { base: string; initial: AiDaily }) {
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
      <button type="button" class="button block" disabled={busy} onClick={save}>
        {saved ? t("已保存") : t("保存")}
      </button>
    </Card>
  );
}
