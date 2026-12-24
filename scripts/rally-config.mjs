// CI helper for a release of Rally, the 总入口 at badminton.llmat.dev (Ke Li 2026-12-24: 「rally需要发布」,
// 「发布网站用独立的」): writes ops/wrangler.rally.json, the release site's configuration (ops/wrangler.jsonc)
// as a Worker of its own. Same code and settings; its own name; reached by a route on badminton.llmat.dev
// (the custom domain stays with the release site's Worker as the DNS record, and the groups' more exact
// routes still come first); the release site's Durable Object (release users, the signing key the groups
// trust, the app's sign-outs) used through script_name, so none of that changes or moves.
// Usage: node scripts/rally-config.mjs   then   npx wrangler … --config ops/wrangler.rally.json
import { readFileSync, writeFileSync } from "node:fs";

export const RALLY_WORKER = "jaysbadminton-rally";
export const RALLY_CONFIG = "ops/wrangler.rally.json";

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

if (import.meta.url === `file://${process.argv[1]}`) {
  const config = rallyConfig(readFileSync("ops/wrangler.jsonc", "utf8"));
  writeFileSync(RALLY_CONFIG, `${JSON.stringify(config, null, 2)}\n`);
  console.log(`${RALLY_CONFIG}: ${config.name} on ${config.routes[0].pattern}`);
}
