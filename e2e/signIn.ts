import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";

/** What /api/auth/session says to a member signed in with Google, for specs that answer the API themselves. */
export const MEMBER_SESSION = {
  enabled: true,
  signedIn: true,
  email: "dan@example.com",
  hasMember: true,
  pending: false,
  role: "member",
};

/** The Owner's sign-in in the test server's database (scripts/seed-owner.mjs). */
export const OWNER = "local-owner";

/** From here on this browser is signed in with the Google account the cookie stands for. */
export const signIn = (page: Page, cookie: string) =>
  page.context().addCookies([{ name: "jb_member", value: cookie, url: "http://localhost:8788" }]);

/** Runs SQL on the test server's database. */
export const sql = (command: string) =>
  execFileSync(
    "npx",
    ["wrangler", "d1", "execute", "DB", "--local", "--persist-to", ".wrangler/e2e", "--command", command],
    { stdio: "ignore" },
  );

/**
 * A sign-in with the Google account `sub`, written straight into the test server's database (the local
 * server has no Google client; the OAuth exchange itself is covered by the unit tests).
 */
export function googleSession(sub: string, email: string, extraSql = ""): string {
  const token = randomUUID();
  const hash = createHash("sha256").update(token).digest("hex");
  const expires = new Date(Date.now() + 86400e3).toISOString();
  sql(
    `${extraSql}INSERT INTO member_sessions (id_hash, google_sub, email, expires_at) VALUES ('${hash}', '${sub}', '${email}', '${expires}')`,
  );
  return token;
}

/** Opens the page of an event these specs made up, as the member it is an answer for; `ev` is read afresh each time. */
export async function openEvent(page: Page, ev: () => { id: number; code: string }) {
  const { id, code } = ev();
  await page.route(`**/api/public/events/${code}`, (route) => route.fulfill({ json: ev() }));
  await page.route(`**/api/m/session/events/${id}`, (route) => route.fulfill({ json: { event: ev() } }));
  await page.goto(`/e/${code}`);
}
