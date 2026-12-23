// Opens a backup file a group's Durable Object made (src/worker/groupBackup.ts), without the Worker, on
// your own computer. Prints JSON: every table with its columns and rows.
//   npx wrangler r2 object get jaysbadminton-staging-groups/<group>/<time>.json.gz.enc --remote --file backup.enc
//   BACKUP_KEY='…' node scripts/open-group-backup.mjs staging <group>/<time>.json.gz.enc backup.enc > backup.json
import { createDecipheriv, createHash, createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";

/** The key one website's groups are backed up with (its secret GROUP_BACKUP_KEY). */
export const groupBackupKey = (backupKey, site) =>
  createHmac("sha256", backupKey).update(`group-backups:${site}`).digest("base64url");

/** The JSON in a file; `name` is what it is called in the bucket. Throws for another key or name. */
export function openGroupBackup(file, name, key) {
  const aes = createHash("sha256").update(`file:${key}`).digest();
  const decipher = createDecipheriv("aes-256-gcm", aes, file.subarray(0, 12));
  decipher.setAAD(Buffer.from(name));
  decipher.setAuthTag(file.subarray(-16));
  return gunzipSync(Buffer.concat([decipher.update(file.subarray(12, -16)), decipher.final()])).toString("utf8");
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [site, name, path] = process.argv.slice(2);
  if (!path || !process.env.BACKUP_KEY)
    throw new Error("usage: BACKUP_KEY=… node scripts/open-group-backup.mjs <site> <name in the bucket> <file>");
  process.stdout.write(openGroupBackup(readFileSync(path), name, groupBackupKey(process.env.BACKUP_KEY, site)));
}
