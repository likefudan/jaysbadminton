import { useState } from "preact/hooks";
import { AI_SLOTS, AI_USES, type AiChoice, type AiPicks, type AiProvider, type AiSlot, type AiUse } from "../shared/ai";
import { api } from "./api";
import { useAction } from "./components";
import { useApi } from "./hooks";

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
 * AI 模型, a group's or the whole website's: the picks being made, what each provider has right now, and
 * saving them. `settings`: where they are kept. `prefer`: the model taken with another provider that
 * has not the one picked before; without it, the first offered.
 */
export function useAiPicks(settings: string, initial: Record<AiUse, AiPicks>, prefer?: string) {
  const [list] = useApi<AiModels>(`${settings}/ai-models`);
  const [pick, setPick] = useState(initial);
  // What the server has: only changes from it are sent, so the log names just those.
  const [stored, setStored] = useState(initial);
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
    // Keep the model where the other provider has it too.
    const now = pick[use][slot].model;
    const model = [now, prefer].find((m) => m && models.includes(m)) ?? models[0] ?? now;
    set(use, slot, { provider, model });
  };
  const save = async () => {
    const ai = Object.fromEntries(
      AI_USES.flatMap((u) => {
        const changed = AI_SLOTS.filter((slot) => !sameChoice(pick[u][slot], stored[u][slot]));
        return changed.length ? [[u, Object.fromEntries(changed.map((slot) => [slot, pick[u][slot]]))]] : [];
      }),
    );
    if (await run(() => api(settings, { ai }))) {
      setStored(pick);
      setSaved(true);
    }
  };
  return { list, data, pick, ready, modelsOn, set, setProvider, save, saved, busy, error };
}
