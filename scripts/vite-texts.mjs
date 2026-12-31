import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * The pages' 繁體 and English, one language to a file: someone reading English downloads no 繁體, and
 * the other way round (Ke Li 2026-12-31). The texts stay as they are written, both languages side by
 * side under their Simplified key (src/web/messages.ts and its like, which the tests and the Worker
 * read whole); the build makes `virtual:texts/<file>/<tw|en>` of each, a plain key → text table
 * (src/web/texts.ts asks for them).
 */
const PREFIX = "virtual:texts/";
const FILES = ["messages", "groupMessages", "adminMessages", "figureMessages"];

/** @returns {Promise<Record<string, { tw: string; en: string }>>} */
async function read(path) {
  // The one thing in these files that is not plain JavaScript is the table's type.
  const TYPE = ": Record<string, { tw: string; en: string }>";
  const source = readFileSync(path, "utf8");
  if (source.split(TYPE).length !== 2) throw new Error(`${path}: one table of texts expected`);
  const js = source.replace(TYPE, "");
  const made = await import(`data:text/javascript;base64,${Buffer.from(js).toString("base64")}`);
  return Object.values(made)[0];
}

/** @returns {import("vite").Plugin} */
export function texts() {
  let root = "";
  return {
    name: "texts-by-language",
    configResolved(config) {
      root = config.root;
    },
    resolveId(id) {
      return id.startsWith(PREFIX) ? `\0${id}` : null;
    },
    async load(id) {
      if (!id.startsWith(`\0${PREFIX}`)) return null;
      const [file, lang] = id.slice(PREFIX.length + 1).split("/");
      if (!FILES.includes(file) || (lang !== "tw" && lang !== "en")) throw new Error(`no such texts: ${id}`);
      const path = resolve(root, `${file}.ts`);
      this.addWatchFile(path);
      const both = await read(path);
      const one = Object.fromEntries(Object.entries(both).map(([key, text]) => [key, text[lang]]));
      return `export default ${JSON.stringify(one)};`;
    },
  };
}
