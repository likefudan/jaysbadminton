// Writes src/worker/groupMigrations.ts, the list of migrations/ that a group's own database runs
// (src/worker/groupDb.ts). Run it after adding a migration; test/groupDb.test.ts fails until then.
import { readdirSync, writeFileSync } from "node:fs";

const files = readdirSync("migrations")
  .filter((f) => f.endsWith(".sql"))
  .sort();
const id = (f) => `m${f.slice(0, 4)}`;
writeFileSync(
  "src/worker/groupMigrations.ts",
  `// Written by scripts/group-migrations.mjs: run it after adding a migration.
${files.map((f) => `import ${id(f)} from "../../migrations/${f}";`).join("\n")}

export const MIGRATIONS: [name: string, sql: string][] = [
${files.map((f) => `  ["${f}", ${id(f)}],`).join("\n")}
];
`,
);
