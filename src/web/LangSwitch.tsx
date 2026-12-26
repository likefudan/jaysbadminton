import { useLayoutEffect, useRef, useState } from "preact/hooks";
import { LANGS, type LangChoice, SYSTEM, setLang, t, useLang, useLangChoice } from "./i18n";
import { useRally } from "./site";

/** A language picked on any page. Rally's sign-in page follows the same choice, which it keeps itself. */
export function pickLang(to: LangChoice, rally: boolean) {
  if (rally) void fetch(`/lang/${to}`).catch(() => {});
  setLang(to);
}

/**
 * The language button at the end of the top bar, signed in or not, on a group's pages and Rally's
 * (Ke Li 2026-12-26: 「语言切换还是像以前那样放在右上角」): a 文A icon, the same in every language,
 * opening a short menu: 跟随系统 and the three.
 */
export function LangSwitch() {
  const lang = useLang();
  const choice = useLangChoice();
  const rally = useRally();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  const now = LANGS.find((l) => l.id === lang)!;
  return (
    <div class="lang-switch" ref={box}>
      <button
        type="button"
        class="lang-btn"
        aria-label={t("语言：{name}", { name: now.name })}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="currentColor">
          <text x="1" y="13" font-size="12" font-weight="600">
            文
          </text>
          <text x="12.5" y="21.5" font-size="12" font-weight="700" font-family="var(--font)">
            A
          </text>
        </svg>
      </button>
      {open && (
        <div class="lang-menu" role="menu">
          <button
            type="button"
            role="menuitemradio"
            aria-checked={choice === SYSTEM}
            class={choice === SYSTEM ? "on" : ""}
            onClick={() => {
              setOpen(false);
              pickLang(SYSTEM, rally);
            }}
          >
            {t("跟随系统")}
          </button>
          {LANGS.map((l) => (
            <button
              type="button"
              role="menuitemradio"
              aria-checked={l.id === choice}
              key={l.id}
              class={l.id === choice ? "on" : ""}
              lang={l.id}
              onClick={() => {
                setOpen(false);
                pickLang(l.id, rally);
              }}
            >
              {l.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
