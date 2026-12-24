// CI helper: after the release site (ops/wrangler.jsonc, badminton-release.llmat.dev) or Rally (--rally,
// ops/wrangler.rally.json, badminton.llmat.dev) deploys, push its secrets from the GitHub secrets that are
// set. OPS_SESSION_KEY signs its login cookies; each Worker makes its own here once and never replaces it
// (a new one only signs people out, so it needs no backup). Rally starts no releases: no GitHub token.
// --rally-test is Rally's test site (ops/wrangler.rally-test.json, rally-config.mjs --test).
// Usage: node scripts/sync-ops-secrets.mjs [--rally | --rally-test]
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const test = process.argv.includes("--rally-test");
const rally = test || process.argv.includes("--rally");
const config = test ? "ops/wrangler.rally-test.json" : rally ? "ops/wrangler.rally.json" : "ops/wrangler.jsonc";
const wrangler = (...args) => execFileSync("npx", ["wrangler", ...args, "--config", config], { encoding: "utf8" });

const existing = new Set(JSON.parse(wrangler("secret", "list", "--format", "json")).map((s) => s.name));
const secrets = {};
const optional = ["TELEGRAM_DEV_BOT_TOKEN", "TELEGRAM_DEV_CHAT_ID"];
for (const name of [
  ...(rally ? [] : ["OPS_GITHUB_TOKEN"]),
  "OPS_EMAIL",
  "GOOGLE_CLIENT_ID",
  "GOOGLE_CLIENT_SECRET",
  ...optional,
]) {
  if (process.env[name]) secrets[name] = process.env[name].trim();
  else if (!existing.has(name) && !optional.includes(name))
    console.log(`::warning::GitHub secret ${name} is not set: ${rally ? "Rally" : "the release site"} waits for it`);
}
if (!existing.has("OPS_SESSION_KEY")) secrets.OPS_SESSION_KEY = randomBytes(32).toString("base64url");

const dir = mkdtempSync(join(tmpdir(), "ops-secrets-"));
try {
  const file = join(dir, "secrets.json");
  writeFileSync(file, JSON.stringify(secrets), { mode: 0o600 });
  if (Object.keys(secrets).length) wrangler("secret", "bulk", file);
  console.log(`${rally ? "Rally" : "Release site"} secrets: ${Object.keys(secrets).join(", ") || "none to change"}`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
