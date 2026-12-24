// node --test scripts/*.test.mjs : which sites a release goes to (release-plan.mjs).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { MAIN_MOVED, plan, releasedSites } from "./release-plan.mjs";

test("a site whose group moved is never released, not even by name", () => {
  const ids = releasedSites();
  // All four have moved: what is released is the website of all groups.
  assert.deepEqual(ids, ["groups"]);
  assert.deepEqual(plan("all", ids), ids);
  assert.throws(() => plan("jays", ids));
  assert.throws(() => plan("sbbc, groups", ids));
  assert.throws(() => plan("coco", ids));
});

test("the release website leaves out Jay's site too", () => {
  const moved = /"MAIN_SITE_MOVED": "1"/.test(readFileSync("ops/wrangler.jsonc", "utf8"));
  assert.equal(moved, MAIN_MOVED);
});
