// Writes src/worker/groupMigrations.ts: the migrations/ that a group's own database runs, and the
// migrations-directory/ of the directory of all groups (src/worker/groupDb.ts). Run it after adding a migration; test/groupDb.test.ts fails until then.
import { readdirSync, writeFileSync } from "node:fs";

const list = (dir, letter) =>
  readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .map((file) => ({ file, id: letter + file.slice(0, 4), path: `../../${dir}/${file}` }));
const group = list("migrations", "m");
const directory = list("migrations-directory", "d");
const entries = (files) => files.map((f) => `  ["${f.file}", ${f.id}],`).join("\n");
writeFileSync(
  "src/worker/groupMigrations.ts",
  `// Written by scripts/group-migrations.mjs: run it after adding a migration.
${[...directory, ...group].map((f) => `import ${f.id} from "${f.path}";`).join("\n")}

export type Migration = [name: string, sql: string];

export const MIGRATIONS: Migration[] = [
${entries(group)}
];

export const DIRECTORY_MIGRATIONS: Migration[] = [
${entries(directory)}
];
`,
);
