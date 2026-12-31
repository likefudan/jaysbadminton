import { type Lang, type LangChoice, type OtherLang, addTexts, chosenLang, langOf, setLang } from "./lang";

/**
 * The pages' 繁體 and English, each in files of its own (scripts/vite-texts.ts): a reader downloads the
 * one language they read, and the other only on switching to it (Ke Li 2026-12-31: 「切换的时候才下载
 * 别的，允许切换的时候慢一些」). Simplified is in the code, and downloads nothing.
 */
type Table = Promise<{ default: Record<string, string> }>;
const FILES = {
  /** The member and public pages (messages.ts): every visit. */
  member: { "zh-TW": () => import("virtual:texts/messages/tw"), en: () => import("virtual:texts/messages/en") },
  /** Rally's pages and 管理 (groupMessages.ts). */
  group: {
    "zh-TW": () => import("virtual:texts/groupMessages/tw"),
    en: () => import("virtual:texts/groupMessages/en"),
  },
  /** A group's 管理页 (adminMessages.ts). */
  admin: {
    "zh-TW": () => import("virtual:texts/adminMessages/tw"),
    en: () => import("virtual:texts/adminMessages/en"),
  },
  /** 群概况, in 设置 and in 管理 (figureMessages.ts). */
  figures: {
    "zh-TW": () => import("virtual:texts/figureMessages/tw"),
    en: () => import("virtual:texts/figureMessages/en"),
  },
} satisfies Record<string, Record<OtherLang, () => Table>>;
export type Texts = keyof typeof FILES;

/** What the pages opened so far show: asked for again in the language switched to. */
const used = new Set<Texts>(["member"]);
/** Each file asked for, by "name/lang"; one that failed is forgotten, to be asked for again. */
const asked = new Map<string, Promise<void>>();
/** Here, or tried and not to be had now (the network went): the page in Simplified is better than none. */
const settled = new Set<string>();

function one(name: Texts, lang: OtherLang): Promise<void> {
  const key = `${name}/${lang}`;
  let p = asked.get(key);
  if (!p) {
    p = FILES[name][lang]().then(
      // The member pages' texts may arrive after a page's own: a text in both keeps the page's.
      (m) => addTexts(lang, m.default, name === "member"),
      () => void asked.delete(key),
    );
    void p.then(() => settled.add(key));
    asked.set(key, p);
  }
  return p;
}

const all = (names: Iterable<Texts>, lang: Lang): Promise<unknown> =>
  lang === "zh-CN" ? Promise.resolve() : Promise.all([...names].map((n) => one(n, lang)));

/** Every text the pages opened so far show, in this language. Never fails: what can't be had stays Simplified. */
export const textsIn = (lang: Lang) => all(used, lang);

/** Whether a page can be drawn in this language: its texts are here, or were tried. */
export const haveTexts = (lang: Lang) => lang === "zh-CN" || [...used].every((n) => settled.has(`${n}/${lang}`));

/**
 * The texts of pages about to be drawn (their code is on its way, main.tsx), in the language read now.
 * They count as used only once here, so the page on screen stays until then.
 */
export async function bring(...names: Texts[]): Promise<void> {
  await all(names, chosenLang());
  for (const n of names) used.add(n);
  // The language changed meanwhile: the page waits for these in the new one (main.tsx Localized).
  void textsIn(chosenLang());
}

/** A language picked: the page stays as it is until the new language's texts are here, then changes whole. */
export async function switchLang(to: LangChoice) {
  await textsIn(langOf(to));
  setLang(to);
}
