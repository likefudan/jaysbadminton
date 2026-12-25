import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import {
  LANG_KEY,
  SYSTEM,
  activate,
  chosenLang,
  isLang,
  langChoice,
  listeners,
  lookup,
  setLang,
  systemChanged,
  type Lang,
  type LangChoice,
} from "./lang";

export * from "./lang";

// A choice made in another tab of this browser.
addEventListener("storage", (e) => {
  if (e.key !== LANG_KEY) return;
  const to = isLang(e.newValue) ? e.newValue : SYSTEM;
  if (to !== langChoice()) setLang(to, false);
});
addEventListener("languagechange", systemChanged);

/** The visitor's choice, for the switch. */
export function useLang(): Lang {
  const [l, setL] = useState(chosenLang);
  useEffect(() => {
    listeners.add(setL);
    setL(chosenLang()); // in case it changed between render and now
    return () => void listeners.delete(setL);
  }, []);
  return l;
}

/** What is picked in the switch: a language, or 跟随系统. */
export function useLangChoice(): LangChoice {
  useLang();
  return langChoice();
}

/** Sets the language the page renders in (main.tsx, before rendering the page). */
export function useActiveLang(): Lang {
  return activate(useLang());
}

/** Like t(), for placeholders that are elements (a <strong>, a link). */
export function tx(zh: string, vars: Record<string, ComponentChildren>): ComponentChildren[] {
  return lookup(zh)
    .split(/(\{\w+\})/)
    .map((part) => {
      const k = /^\{(\w+)\}$/.exec(part)?.[1];
      return k && k in vars ? vars[k] : part;
    });
}
