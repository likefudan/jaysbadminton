import type { TitleName } from "../shared/likeTitles";
import { t } from "./i18n";
import { currentLang } from "./lang";

/**
 * A 称号 in the page's language: one of ours from the texts, a group's own as its Owner gave it (in
 * Simplified Chinese where they gave no other).
 */
export function titleText(x: TitleName): string {
  if (x.builtin) return t(x.zh);
  const lang = currentLang();
  return (lang === "en" ? x.en : lang === "zh-TW" ? x.tw : null) || x.zh;
}
