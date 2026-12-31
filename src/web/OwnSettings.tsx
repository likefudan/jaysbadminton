import { Row } from "./ui/Row";
import { useState } from "preact/hooks";
import { AppearanceSheet } from "./Appearance";
import { LANGS, SYSTEM, t, useLangChoice } from "./i18n";
import { switchLang } from "./texts";

/**
 * 外观 and 语言 as rows of a list under 我的 (Ke Li 2026-12-24: the top bar keeps neither for someone
 * signed in; 「我的」 is where one's own settings and account are, in a group as in Rally).
 */
export function LooksRow() {
  const [looks, setLooks] = useState(false);
  return (
    <>
      <Row label={t("外观")} onClick={() => setLooks(true)} />
      {looks && <AppearanceSheet onClose={() => setLooks(false)} />}
    </>
  );
}

export function LanguageRow() {
  const lang = useLangChoice();
  return (
    <Row
      label={t("语言")}
      value={LANGS.find((l) => l.id === lang)?.name ?? t("跟随系统")}
      panel={(close) => (
        <div class="lang-picks" role="radiogroup" aria-label={t("语言")}>
          <button
            type="button"
            role="radio"
            aria-checked={lang === SYSTEM}
            class={lang === SYSTEM ? "button" : "button secondary"}
            onClick={() => {
              close();
              void switchLang(SYSTEM);
            }}
          >
            {t("跟随系统")}
          </button>
          {LANGS.map((l) => (
            <button
              type="button"
              role="radio"
              aria-checked={l.id === lang}
              key={l.id}
              class={l.id === lang ? "button" : "button secondary"}
              lang={l.id}
              onClick={() => {
                close();
                void switchLang(l.id);
              }}
            >
              {l.name}
            </button>
          ))}
        </div>
      )}
    />
  );
}
