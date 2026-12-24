// node --test scripts/*.test.mjs : Rally's own Worker, made from the release site's settings (rally-config.mjs).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { RALLY_TEST_WORKER, RALLY_WORKER, rallyConfig, rallyTestConfig } from "./rally-config.mjs";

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

test("Rally's test site has nothing of production's: its own address, users and key, and one website", () => {
  const text = readFileSync("ops/wrangler.jsonc", "utf8");
  const ops = JSON.parse(text.replace(/^\s*\/\/.*$/gm, ""));
  const rally = rallyTestConfig(text);
  assert.equal(rally.name, RALLY_TEST_WORKER);
  assert.equal(rally.main, ops.main);
  assert.deepEqual(rally.routes, [{ pattern: "badminton-staging.llmat.dev", custom_domain: true }]);
  assert.equal(rally.vars.OPS_ORIGIN, "https://badminton-staging.llmat.dev");
  assert.equal(rally.vars.TEST_GROUPS_DOMAIN, "badminton-staging.llmat.dev");
  assert.equal(rally.vars.STAGING_DOMAIN, undefined);
  // /dev leads to the release site; none of its API is at the test address.
  assert.equal(rally.vars.RELEASE_ORIGIN, ops.vars.RELEASE_ORIGIN);
  assert.equal(rally.vars.RELEASE_MOVED, "1");
  // A Durable Object of its own, made by its own migration: no script_name.
  assert.deepEqual(rally.durable_objects, ops.durable_objects);
  assert.deepEqual(rally.migrations, ops.migrations);
});
