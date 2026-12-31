// Makes the first member of a local database its Owner, Jay, signed in with Google: for local development
// and the browser tests, as a real sign-in needs a Google client and a real group is made in Rally.
//
//   node scripts/seed-owner.mjs [folder of the local database, as in wrangler's --persist-to]
//
// Then open the site with the cookie jb_member=local-owner. Only ever writes to the local database.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

/** The Owner's sign-in in a local database: what the browser holds, and whose it is. */
export const OWNER = { cookie: "local-owner", sub: "google-jay", email: "jay@example.com" };

export function seedOwner(folder) {
  const hash = createHash("sha256").update(OWNER.cookie).digest("hex");
  const now = new Date().toISOString();
  const sql = `
    INSERT INTO members (id, username, wechat_nickname, status, is_owner, requested_at, approved_at, google_sub, google_email)
      VALUES ('M001', 'Jay', 'Jay', 'active', 1, '${now}', '${now}', '${OWNER.sub}', '${OWNER.email}');
    INSERT OR REPLACE INTO settings (key, value) VALUES ('next_member_seq', '1');
    INSERT INTO member_sessions (id_hash, google_sub, email, expires_at)
      VALUES ('${hash}', '${OWNER.sub}', '${OWNER.email}', '2099-01-01T00:00:00.000Z');`;
  execFileSync(
    "npx",
    ["wrangler", "d1", "execute", "DB", "--local", ...(folder ? ["--persist-to", folder] : []), "--command", sql],
    { stdio: ["ignore", "ignore", "inherit"] },
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  seedOwner(process.argv[2]);
  console.log(`Owner Jay is there. Sign in with the cookie jb_member=${OWNER.cookie}`);
}
