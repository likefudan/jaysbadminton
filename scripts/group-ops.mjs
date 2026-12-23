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
  const ask = { action, group: group || "main", ...(name && { name }), ...(at && { at }) };
  const res = await fetch(`${origin}/api/ops/groups`, {
    method: "POST",
    ...signed(ask, groupBackupKey(BACKUP_KEY, process.env.SITE || "staging")),
  });
  const text = await res.text();
  console.log(`${action} ${ask.group}: HTTP ${res.status} ${text}`);
  if (!res.ok) process.exit(1);
  const { weekly } = JSON.parse(text);
  // The first weekly backup comes within a day of the object's first use.
  if (action === "drill" && weekly && Date.now() - Date.parse(weekly) > 8 * 24 * 3600_000) {
    console.log(`::error::The last weekly backup is from ${weekly}`);
    process.exit(1);
  }
}
