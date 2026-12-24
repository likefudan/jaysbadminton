// node --test scripts/*.test.mjs : which sites a release goes to (release-plan.mjs).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { MAIN_MOVED, plan, releasedSites } from "./release-plan.mjs";

test("a site whose group moved is never released, not even by name", () => {
  const ids = releasedSites();
  assert.deepEqual(ids, ["sbbc", "groups"]);
  assert.deepEqual(plan("all", ids), ids);
  assert.throws(() => plan("jays, sbbc", ids));
  assert.throws(() => plan("coco", ids));
});

test("the release website leaves out Jay's site too", () => {
  const moved = /"MAIN_SITE_MOVED": "1"/.test(readFileSync("ops/wrangler.jsonc", "utf8"));
  assert.equal(moved, MAIN_MOVED);
});
