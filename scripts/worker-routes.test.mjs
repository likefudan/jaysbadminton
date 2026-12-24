// node --test scripts/*.test.mjs : which routes are the groups' old addresses (worker-routes.mjs).
import assert from "node:assert/strict";
import { test } from "node:test";
import { oldAddresses } from "./worker-routes.mjs";

test("only whole-host routes of the Worker itself", () => {
  const routes = [
    { pattern: "sbbc.example.com/*", script: "groups" },
    { pattern: "all.example.com/g/*", script: "groups" },
    { pattern: "all.example.com/groups*", script: "groups" },
    { pattern: "other.example.com/*", script: "another" },
    { pattern: "*.example.com/*", script: "groups" },
  ];
  assert.deepEqual(oldAddresses(routes, "groups"), ["sbbc.example.com"]);
});
