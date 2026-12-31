// Styles that can never apply: a later rule with the very same selector (or `html.sport` before it, which
// every page has), in the same at-rule or in none, sets the same property. `node scripts/dead-css.mjs --list`
// names them, `--write` takes them out (then `npx biome format --write src/web`). What it removes changes
// no computed style; what a later rule of another selector overrides is not found by it.
import postcss from "postcss";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "../src/web");
const write = process.argv.includes("--write");
const order = [];
for (const top of ["styles.css", "sport.css"]) {
  const text = fs.readFileSync(path.join(root, top), "utf8");
  const parts = [...text.matchAll(/@import "\.\/([^"]+)"/g)].map((m) => m[1]);
  for (const p of parts) order.push(p);
  order.push(top);
}
const files = order.map((f) => ({ f, ast: postcss.parse(fs.readFileSync(path.join(root, f), "utf8"), { from: f }) }));
const ctx = (rule) => {
  const c = [];
  for (let p = rule.parent; p && p.type !== "root"; p = p.parent)
    c.unshift(p.type === "atrule" ? `@${p.name} ${p.params}` : p.selector);
  return c.join(" | ");
};
const norm = (s) =>
  s
    .replace(/\s+/g, " ")
    .replace(/\s*([>+~,])\s*/g, "$1")
    .trim();
const split = (sel) => {
  // top-level commas
  const out = [];
  let d = 0,
    cur = "";
  for (const ch of sel) {
    if (ch === "(" || ch === "[") d++;
    if (ch === ")" || ch === "]") d--;
    if (ch === "," && !d) {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  out.push(cur);
  return out.map(norm);
};
// every (selector, context, prop) → list of {order, decl, important}
const seen = new Map();
let n = 0;
const rules = [];
for (const { f, ast } of files)
  ast.walkRules((rule) => {
    if (rule.parent.type === "atrule" && /keyframes/.test(rule.parent.name)) return;
    rules.push({ f, rule, at: n++, c: ctx(rule), sels: split(rule.selector) });
  });
for (const r of rules)
  for (const s of r.sels) {
    const last = new Map();
    r.rule.each((d) => {
      if (d.type === "decl") last.set(d.prop, d);
    });
    for (const [prop, d] of last) {
      const k = `${s}\u0000${prop}`;
      if (!seen.has(k)) seen.set(k, []);
      seen.get(k).push({ at: r.at, c: r.c, important: d.important, value: d.value });
    }
  }
const risky = /dvh|svh|lvh|env\(|color-mix|-webkit-|image-set|:has\(/;
let dead = 0,
  deadRules = 0;
const per = {};
for (const r of rules) {
  if (/@supports/.test(r.c)) continue;
  const kill = [];
  r.rule.each((d) => {
    if (d.type !== "decl" || d.prop.startsWith("--")) return;
    const over = (s) =>
      [s, `html.sport ${s}`].some((later) =>
        (seen.get(`${later}\u0000${d.prop}`) ?? []).some(
          (o) => o.at > r.at && (o.c === r.c || o.c === "") && (o.important || !d.important) && !risky.test(o.value),
        ),
      );
    if (r.sels.every(over) && !risky.test(r.rule.selector)) kill.push(d);
  });
  if (!kill.length) continue;
  dead += kill.length;
  per[r.f] = (per[r.f] ?? 0) + kill.length;
  if (process.argv.includes("--list"))
    for (const d of kill)
      console.log(
        `${r.f}:${d.source.start.line} ${r.rule.selector.replace(/\s+/g, " ").slice(0, 60)} { ${d.prop}: ${d.value.slice(0, 40)} }`,
      );
  if (write) {
    for (const d of kill) d.remove();
    if (!r.rule.nodes.some((x) => x.type === "decl" || x.type === "rule")) {
      r.rule.remove();
      deadRules++;
    }
  }
}
console.log(dead, "declarations", deadRules, "rules", per);
if (write) for (const { f, ast } of files) fs.writeFileSync(path.join(root, f), ast.toString());
