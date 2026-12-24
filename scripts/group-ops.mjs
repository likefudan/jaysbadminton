// Asks a website whose groups are in Durable Objects for a backup, a restore or the drill
// (src/worker/groupBackup.ts). From the workflow Group backups; needs BACKUP_KEY.
// Usage: SITE_ORIGIN=… ACTION=drill|backup|restore|rewind GROUP=main [NAME=<backup>] [AT=<time>] node scripts/group-ops.mjs
import { createHash, createHmac } from "node:crypto";
import { groupBackupKey } from "./open-group-backup.mjs";

/** The headers and body the Worker takes for the next minutes. */
export function signed(ask, key, now = Date.now()) {
  const body = JSON.stringify({ ...ask, until: now + 4 * 60_000 });
  const secret = createHash("sha256").update(key).digest(); // as hmac() in src/worker/lib/crypto.ts
  return { body, headers: { "X-Signature": createHmac("sha256", secret).update(`ops:${body}`).digest("hex") } };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { SITE_ORIGIN: origin, ACTION: action = "drill", GROUP: group, NAME: name, AT: at, BACKUP_KEY } = process.env;
  if (!origin || !BACKUP_KEY) throw new Error("SITE_ORIGIN and BACKUP_KEY are needed");
  const key = groupBackupKey(BACKUP_KEY, process.env.SITE || "staging");
  const post = async (ask) => {
    const res = await fetch(`${origin}/api/ops/groups`, { method: "POST", ...signed(ask, key) });
    return { ok: res.ok, status: res.status, text: await res.text() };
  };
  // The weekly rehearsal on the website of all groups: the directory and the groups whose turn it is,
  // one request each, all of them tried before any failure ends the job.
  const every = action === "drill" && group === "all";
  let groups = [group || "main"];
  if (every) {
    const list = await post({ action: "drill-list", group: "directory" });
    if (!list.ok) {
      console.log(`drill-list: HTTP ${list.status} ${list.text}`);
      process.exit(1);
    }
    groups = JSON.parse(list.text).groups;
    console.log(`drill: ${groups.length} to rehearse`);
  }
  let failed = 0;
  for (const g of groups) {
    const res = await post({ action, group: g, ...(name && { name }), ...(at && { at }) });
    console.log(`${action} ${g}: HTTP ${res.status} ${res.text}`);
    if (!res.ok) {
      failed++;
      if (every) console.log(`::error::The rehearsal of ${g} failed`);
      continue;
    }
    const { weekly } = JSON.parse(res.text);
    // The first weekly backup comes within a day of the object's first use.
    if (action === "drill" && weekly && Date.now() - Date.parse(weekly) > 8 * 24 * 3600_000) {
      console.log(`::error::The last weekly backup of ${g} is from ${weekly}`);
      failed++;
    }
  }
  if (failed) process.exit(1);
}
