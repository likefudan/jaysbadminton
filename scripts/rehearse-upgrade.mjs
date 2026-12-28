// Before a release of the website of all groups: brings the newest backup of the directory and of the
// groups back on a local server that runs the code about to be released. Bringing a backup back creates
// the tables as they were when it was made, loads its rows and then runs every newer migration
// (GroupStore.restore), which is what each group's object does at its first request after a release.
// So a migration that fails on a group's real rows stops the release here, with nothing changed.
//
// The files are opened with the website's key in this script and sealed again with a key made for this
// one run; the local server never has the real one. What is printed is a group's id, how many rows it
// has and what failed: never a row. Everything it wrote is deleted at the end.
//
// Only a failed upgrade ends the script with an error. Files that cannot be listed, fetched or opened
// are a warning, and so is a local server that does not start: the release goes on, and the check
// after it (check-groups.mjs) still opens every group.
//
// Usage: SITE=groups CONFIG=wrangler.groups.json BACKUP_KEY=… CLOUDFLARE_ACCOUNT_ID=… CLOUDFLARE_API_TOKEN=…
//          node scripts/rehearse-upgrade.mjs
import { execFileSync, spawn } from "node:child_process";
import { createCipheriv, createHash, randomBytes } from "node:crypto";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { signed } from "./group-ops.mjs";
import { groupBackupKey, openGroupBackup } from "./open-group-backup.mjs";

/** As saveDump() names them: <group>/<time>.json.gz.enc. */
const FILE = /^([a-z0-9-]{1,64})\/\d{8}T\d{6}(?:\.\d+)?Z\.json\.gz\.enc$/;
const DIRECTORY = "directory";
/**
 * An object's own id, which a store that was never told its name saves its backup under (GroupStore
 * alarm): not a group. The drill's object once left such a file, with the directory's tables, and
 * bringing it back as a group stopped two releases.
 */
const UNNAMED = /^[0-9a-f]{64}$/;
/** The groups rehearsed in one release: the largest, as most rows meet most of a migration. */
export const AT_MOST = 50;

/**
 * The newest file of each group among a bucket's objects ({ key, size }): the directory first, then the
 * groups from the largest, `atMost` of them. `left` is how many groups were not taken.
 */
export function newest(objects, atMost = AT_MOST) {
  const last = new Map();
  for (const { key, size } of objects) {
    const group = FILE.exec(key)?.[1];
    // The names begin with the time, so the greatest is the newest.
    if (group && !UNNAMED.test(group) && !(last.get(group)?.key > key))
      last.set(group, { group, key, size: size ?? 0 });
  }
  const directory = last.get(DIRECTORY);
  last.delete(DIRECTORY);
  const groups = [...last.values()].sort((a, b) => b.size - a.size || (a.group < b.group ? -1 : 1));
  return {
    files: [...(directory ? [directory] : []), ...groups.slice(0, atMost)],
    left: Math.max(0, groups.length - atMost),
  };
}

/** A file as seal() in src/worker/groupBackup.ts makes it: iv, then AES-256-GCM of the gzipped JSON, bound to its name. */
export function sealGroupBackup(json, name, key) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", createHash("sha256").update(`file:${key}`).digest(), iv);
  cipher.setAAD(Buffer.from(name));
  return Buffer.concat([iv, cipher.update(gzipSync(Buffer.from(json))), cipher.final(), cipher.getAuthTag()]);
}

/** What a failed step is called in the log: its message without anything a row could have put there. */
export const plain = (text) => String(text).replace(/\s+/g, " ").slice(0, 300);

const warn = (text) => console.log(`::warning::Upgrade rehearsal: ${text}`);

async function main() {
  const { SITE: site = "groups", CONFIG, BACKUP_KEY, CLOUDFLARE_ACCOUNT_ID: account } = process.env;
  const token = process.env.CLOUDFLARE_API_TOKEN;
  const bucket = process.env.BUCKET || `jaysbadminton-${site}`;
  const port = Number(process.env.PORT || 8797);
  if (!BACKUP_KEY || !account || !token)
    throw new Error("BACKUP_KEY, CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN are needed");
  const config = CONFIG ? ["--config", CONFIG] : [];
  // R2_API: a stand-in for Cloudflare's, to try this script with made-up backups.
  const api = process.env.R2_API || "https://api.cloudflare.com/client/v4";
  const r2 = `${api}/accounts/${account}/r2/buckets/${bucket}/objects`;
  const headers = { Authorization: `Bearer ${token}` };

  // 1. What the bucket holds.
  let files;
  try {
    const objects = [];
    for (let cursor = ""; ; ) {
      const res = await fetch(`${r2}?per_page=1000${cursor && `&cursor=${encodeURIComponent(cursor)}`}`, { headers });
      const page = await res.json();
      if (!res.ok || !page.success) throw new Error(`HTTP ${res.status}`);
      objects.push(...page.result);
      cursor = page.result_info?.is_truncated ? page.result_info.cursor : "";
      if (!cursor) break;
    }
    const found = newest(objects);
    files = found.files;
    if (found.left) console.log(`${found.left} smaller groups are left out: ${AT_MOST} are rehearsed in one release`);
  } catch (err) {
    return warn(`the backups of ${bucket} could not be listed (${plain(err.message)}); nothing was rehearsed`);
  }
  if (!files.length) return console.log(`No backup in ${bucket} yet: nothing to rehearse`);

  // 2. Each file, opened with the website's key and sealed again for this run only.
  const real = groupBackupKey(BACKUP_KEY, site);
  const key = randomBytes(32).toString("base64url");
  const dir = ".wrangler/rehearsal";
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(`${dir}/files`, { recursive: true });
  const wrangler = (...args) => execFileSync("npx", ["wrangler", ...args], { stdio: ["ignore", "pipe", "pipe"] });
  let server;
  let failed = 0;
  try {
    const ready = [];
    for (const [i, file] of files.entries()) {
      try {
        const res = await fetch(`${r2}/${encodeURIComponent(file.key)}`, { headers });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = openGroupBackup(Buffer.from(await res.arrayBuffer()), file.key, real);
        const dump = JSON.parse(json);
        const path = `${dir}/files/${i}.enc`;
        writeFileSync(path, sealGroupBackup(json, file.key, key));
        wrangler(
          "r2",
          "object",
          "put",
          `${bucket}/${file.key}`,
          "--file",
          path,
          "--local",
          "--persist-to",
          dir,
          ...config,
        );
        ready.push({ ...file, migrations: dump.migrations.length });
      } catch (err) {
        warn(`the backup of ${file.group} could not be fetched or opened (${plain(err.message)}); it is left out`);
      }
    }
    if (!ready.length) return;

    // 3. A local server with the code of this release, and nothing of the real website but these files.
    writeFileSync(`${dir}/vars`, `GROUP_BACKUP_KEY=${key}\nTOKEN_KEY=${key}\nADMIN_PASSWORD=${key}\n`, { mode: 0o600 });
    const origin = `http://127.0.0.1:${port}`;
    try {
      wrangler("d1", "migrations", "apply", "DB", "--local", "--persist-to", dir, ...config);
      const args = ["wrangler", "dev", ...config, "--local", "--port", String(port), "--ip", "127.0.0.1"];
      args.push("--persist-to", dir, "--env-file", `${dir}/vars`, "--show-interactive-dev-session=false");
      server = spawn("npx", args, { stdio: "ignore", detached: true });
      const until = Date.now() + 120_000;
      for (;;) {
        const up = await fetch(`${origin}/api/health`).then(
          (r) => r.ok,
          () => false,
        );
        if (up) break;
        if (Date.now() > until || server.exitCode !== null) throw new Error("it did not answer in two minutes");
        await new Promise((r) => setTimeout(r, 1000));
      }
    } catch (err) {
      return warn(`the local server did not start (${plain(err.message)}); nothing was rehearsed`);
    }

    // 4. The directory first, then each group: its tables as they were, its rows, then the new migrations.
    const post = async (ask) => {
      const res = await fetch(`${origin}/api/ops/groups`, { method: "POST", ...signed(ask, key) });
      const text = await res.text();
      return { ok: res.ok, status: res.status, text, json: res.ok ? JSON.parse(text) : null };
    };
    let done = 0;
    for (const file of ready) {
      const res = await post({ action: "restore", group: file.group, name: file.key });
      if (res.ok) {
        done++;
        console.log(`${file.group}: ${res.json.rows} rows, upgraded from ${file.migrations} migrations`);
      } else {
        failed++;
        let said = res.text;
        try {
          said = JSON.parse(res.text).error;
        } catch {}
        console.log(
          `::error::Upgrade rehearsal: ${file.group} did not come through: HTTP ${res.status} ${plain(said)}`,
        );
      }
    }
    // 5. Every group the directory lists opens under this code, as the check after a release asks.
    if (ready[0].group === DIRECTORY && !failed) {
      const check = await post({ action: "check", group: DIRECTORY });
      const broken = check.ok ? check.json.problems.filter((p) => p.what === "upgrade") : [];
      // Only the groups rehearsed here have their rows: the others open empty, which is no test of them.
      const here = new Set(ready.map((f) => f.group));
      for (const p of broken.filter((p) => here.has(p.group))) {
        failed++;
        console.log(`::error::Upgrade rehearsal: ${p.group} does not open after the upgrade: ${plain(p.detail)}`);
      }
      if (!check.ok) warn(`the check of all groups did not answer (HTTP ${check.status})`);
    }
    console.log(`Upgrade rehearsal: ${done} of ${ready.length} came through`);
  } finally {
    if (server?.pid) {
      try {
        process.kill(-server.pid, "SIGTERM");
      } catch {}
    }
    rmSync(dir, { recursive: true, force: true });
  }
  if (failed) {
    console.log(
      "::error::The release stops here: a migration fails on the real rows of the groups above. Nothing was changed.",
    );
    process.exit(1);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
