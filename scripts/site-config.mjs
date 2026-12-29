// CI helper for the extra sites in sites.json (each group's own site, apart from Jay's production
// and the test site), and for Rally's test site (scripts/sites.mjs): writes wrangler.<id>.json, production's configuration with that site's own
// Worker, D1 database (found, or created on its first deploy), domain and name. Every later wrangler
// command for the site takes --config wrangler.<id>.json.
// Usage: node scripts/site-config.mjs <id>
import { execFileSync } from "node:child_process";
import { appendFileSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { siteNamed } from "./sites.mjs";
import { keptAddresses } from "./worker-routes.mjs";

const id = process.argv[2];
const site = siteNamed(id);
if (!site) throw new Error(`site ${id} is not in sites.json`);

const name = `jaysbadminton-${id}`;
const wrangler = (...args) => execFileSync("npx", ["wrangler", ...args], { encoding: "utf8" });
// A database made before 2026-12-25 is in US East, where Cloudflare put it; scripts/move-d1.mjs copies it
// to <name>-wnam in US West, and that copy is the site's database from then on (a D1 database cannot
// change region or name). A new site's is made in US West under its plain name.
const find = () => {
  const all = JSON.parse(wrangler("d1", "list", "--json"));
  return all.find((db) => db.name === `${name}-wnam`) ?? all.find((db) => db.name === name);
};
let db = find();
if (!db) {
  console.log(`Creating D1 database ${name}`);
  wrangler("d1", "create", name, "--location", "wnam");
  db = find();
}
if (!db) throw new Error(`D1 database ${name} not found after create`);

// wrangler.jsonc only has whole-line comments.
const base = JSON.parse(readFileSync("wrangler.jsonc", "utf8").replace(/^\s*\/\/.*$/gm, ""));
const staging = base.env.staging;
delete base.env;
const config = {
  ...base,
  name,
  d1_databases: [{ ...base.d1_databases[0], database_name: db.name, database_id: db.uuid }],
  vars: { ...base.vars, SITE_ORIGIN: `https://${site.domain}`, SITE_ID: id, SITE_NAME: site.name },
  routes: [{ pattern: site.domain, custom_domain: true }],
};
// "groups": true is the website of all groups (src/worker/groupEnv.ts), each in its own Durable Object, with
// the directory and the backups' bucket the test site has. Its address is the 总入口's (ops/), which stays
// behind it: these paths come here first, every other one goes on to the 总入口. /login is not
// among them on purpose: it is the 总入口's own.
if (site.groups === true) {
  const zone = site.domain.split(".").slice(-2).join(".");
  // /j/<code>: the join address an invitation's QR code holds; /e/<token>: an event's share link
  // (src/shared/invite.ts).
  // A pattern with no * matches the path only when nothing follows it, a query included: the pages ask
  // for /manifest.webmanifest?lang=…, which went on to the 总入口, was answered 401, and Android's Chrome
  // could no longer install the app. So an address that may be asked with a query ends in *.
  const pages = ["/g/*", "/groups*", "/j", "/j/*", "/e/*", "/privacy*", "/terms*", "/owner-terms*"];
  const files = ["/assets/*", "/splash/*", "/site-icons/*", "/theme-init.js*", "/favicon*", "/icon*"];
  files.push("/apple-touch-icon.png*", "/og-image.jpg*", "/manifest.webmanifest*", "/sw.js*");
  const api = ["/api/auth/*", "/api/public/*", "/api/groups*", "/api/hub/*", "/api/telegram/webhook*", "/api/health*"];
  api.push("/api/csp-report*", "/api/ops/groups*", "/api/release-notice*");
  // What crawlers and the phones' app links ask of the address: the groups' to answer, as their pages are.
  // The 总入口 keeps the rest of /.well-known/ (its keys).
  files.push("/robots.txt*", "/.well-known/assetlinks.json*", "/.well-known/apple-app-site-association*");
  config.routes = [...pages, ...files, ...api].map((p) => ({ pattern: site.domain + p, zone_name: zone }));
  // The groups that had a website of their own are open there too.
  for (const host of await keptAddresses(site.domain, name))
    config.routes.push({ pattern: `${host}/*`, zone_name: zone });
  // There a group's icons are at the root, in its own colour: the Worker's to answer, not a file's.
  const icons = readdirSync("src/web/public/site-icons/blue").map((f) => `/${f}`);
  config.assets = { ...config.assets, run_worker_first: [...config.assets.run_worker_first, ...icons] };
  config.durable_objects = staging.durable_objects;
  config.migrations = staging.migrations;
  config.r2_buckets = [{ binding: "BACKUPS", bucket_name: name }];
}
// 总入口 (src/worker/hub.ts): only for the sites whose group was let in, "hub": true.
if (site.hub !== true) delete config.vars.HUB_ORIGIN;
// Rally's test site (scripts/sites.mjs): the test Rally at its own address is its 总入口, and it says it is
// a test site as staging.jaysbadminton.llmat.dev does (purple icon, not indexed, 开发者登录).
if (site.test === true) {
  config.vars.HUB_ORIGIN = `https://${site.domain}`;
  config.vars.ENVIRONMENT = "staging";
}
// wrangler.jsonc runs production's Worker in US East, next to Jay's database. These sites' databases
// are in US West (WNAM), where their members are: their Workers run wherever the visitor is.
config.placement = { mode: "off" };
// The AI sponsor thanked in the footer is production's unless the site lists its own: "sponsor": null for
// none, or { "name": …, "url": … }.
if ("sponsor" in site) {
  delete config.vars.SPONSOR_NAME;
  delete config.vars.SPONSOR_URL;
  if (site.sponsor?.name) config.vars.SPONSOR_NAME = site.sponsor.name;
  if (site.sponsor?.url) config.vars.SPONSOR_URL = site.sponsor.url;
}
// Its own icon colour, "icon": "blue": the Worker serves the icons in public/site-icons/blue/ under the
// usual names (scripts/app-icons.mjs makes them), so those paths go through the Worker first.
if (site.icon) {
  if (!/^[a-z0-9-]+$/.test(site.icon)) throw new Error(`site ${id}: bad icon ${site.icon}`);
  const files = readdirSync(`src/web/public/site-icons/${site.icon}`);
  config.vars.SITE_ICON = site.icon;
  config.assets = {
    ...config.assets,
    run_worker_first: [...config.assets.run_worker_first, ...files.map((f) => `/${f}`)],
  };
}
writeFileSync(`wrangler.${id}.json`, JSON.stringify(config, null, 2));
// The smoke test and the release notice in the later CI steps check this site.
if (process.env.GITHUB_ENV)
  appendFileSync(process.env.GITHUB_ENV, `SITE_ORIGIN=https://${site.domain}\nGROUPS_SITE=${site.groups === true}\n`);
console.log(`Using Worker ${name}, D1 database ${db.name} (${db.uuid}), https://${site.domain}`);
