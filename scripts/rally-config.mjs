// CI helper for a release of Rally, the 总入口 at badminton.llmat.dev (Ke Li 2026-12-24: 「rally需要发布」,
// 「发布网站用独立的」): writes ops/wrangler.rally.json, the release site's configuration (ops/wrangler.jsonc)
// as a Worker of its own. Same code and settings; its own name; reached by a route on badminton.llmat.dev
// (the custom domain stays with the release site's Worker as the DNS record, and the groups' more exact
// routes still come first); the release site's Durable Object (release users, the signing key the groups
// trust, the app's sign-outs) used through script_name, so none of that changes or moves.
// --test writes ops/wrangler.rally-test.json instead, Rally's test site (scripts/sites.mjs): the same code at
// its own address, which follows main. Nothing of production's is in it: a Durable Object of its own (so
// its own signing key and users), and the only website it knows is the test website of all groups there.
// Usage: node scripts/rally-config.mjs [--test]   then   npx wrangler … --config ops/wrangler.rally.json
import { readFileSync, writeFileSync } from "node:fs";
import { TEST_SITE } from "./sites.mjs";

export const RALLY_WORKER = "jaysbadminton-rally";
export const RALLY_CONFIG = "ops/wrangler.rally.json";
export const RALLY_TEST_WORKER = "jaysbadminton-rally-test";
export const RALLY_TEST_CONFIG = "ops/wrangler.rally-test.json";

/** Rally's configuration from the release site's (ops/wrangler.jsonc, whose comments are whole lines). */
export function rallyConfig(text) {
  const ops = JSON.parse(text.replace(/^\s*\/\/.*$/gm, ""));
  const host = new URL(ops.vars.OPS_ORIGIN).host;
  const zone = host.split(".").slice(-2).join(".");
  const { migrations, durable_objects, routes, ...rest } = ops;
  return {
    ...rest,
    $schema: "../node_modules/wrangler/config-schema.json",
    name: RALLY_WORKER,
    workers_dev: false,
    routes: [{ pattern: `${host}/*`, zone_name: zone }],
    durable_objects: {
      bindings: durable_objects.bindings.map((b) => ({ ...b, script_name: ops.name })),
    },
  };
}

/**
 * The test Rally. The custom domain is its address's DNS record and answers whatever the test website of
 * all groups' routes leave, as on badminton.llmat.dev. The release site's address is kept, so that /dev
 * leads there and none of its API is here.
 */
export function rallyTestConfig(text) {
  const ops = JSON.parse(text.replace(/^\s*\/\/.*$/gm, ""));
  const { STAGING_DOMAIN, ...vars } = ops.vars;
  return {
    ...ops,
    $schema: "../node_modules/wrangler/config-schema.json",
    name: RALLY_TEST_WORKER,
    workers_dev: false,
    routes: [{ pattern: TEST_SITE.domain, custom_domain: true }],
    vars: { ...vars, OPS_ORIGIN: `https://${TEST_SITE.domain}`, TEST_GROUPS_DOMAIN: TEST_SITE.domain },
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const test = process.argv.includes("--test");
  const text = readFileSync("ops/wrangler.jsonc", "utf8");
  const [file, config] = test ? [RALLY_TEST_CONFIG, rallyTestConfig(text)] : [RALLY_CONFIG, rallyConfig(text)];
  writeFileSync(file, `${JSON.stringify(config, null, 2)}\n`);
  console.log(`${file}: ${config.name} on ${config.routes[0].pattern}`);
}
