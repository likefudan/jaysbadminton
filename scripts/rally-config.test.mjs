// node --test scripts/*.test.mjs : Rally's own Worker, made from the release site's settings (rally-config.mjs).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { RALLY_WORKER, rallyConfig } from "./rally-config.mjs";

test("Rally is the release site's code and settings, in a Worker of its own on a route", () => {
  const text = readFileSync("ops/wrangler.jsonc", "utf8");
  const ops = JSON.parse(text.replace(/^\s*\/\/.*$/gm, ""));
  const rally = rallyConfig(text);
  assert.equal(rally.name, RALLY_WORKER);
  assert.notEqual(rally.name, ops.name);
  assert.equal(rally.main, ops.main);
  assert.deepEqual(rally.vars, ops.vars);
  // A route, not the custom domain the release site's Worker keeps; nothing at the release address.
  assert.deepEqual(rally.routes, [{ pattern: "badminton.llmat.dev/*", zone_name: "llmat.dev" }]);
  assert.equal(rally.workers_dev, false);
  // The release site's Durable Object, not one of its own: same signing key, same sign-outs.
  assert.equal(rally.migrations, undefined);
  assert.deepEqual(rally.durable_objects.bindings, [
    { name: "USERS", class_name: "OpsUsers", script_name: "jaysbadminton-ops" },
  ]);
  // The release site keeps both custom domains: badminton.llmat.dev is the DNS record under Rally's route.
  assert.deepEqual(
    ops.routes.map((r) => r.pattern),
    ["badminton.llmat.dev", "badminton-release.llmat.dev"],
  );
});
