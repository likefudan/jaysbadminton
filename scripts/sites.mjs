// The websites site-config.mjs can make a Worker for: those in sites.json (production, released by Ke Li),
// and the test website of all groups, which follows main (CI deploy-test-rally) and is in no release.
import { readFileSync } from "node:fs";

/**
 * Rally's test site (Ke Li 2026-12-24: 「我希望测试站能够完整测试rally正式站的功能」): built exactly as
 * badminton.llmat.dev is, the website of all groups on routes in front of Rally (rally-config.mjs --test),
 * with a database, groups and sign-ins of its own.
 */
export const TEST_SITE = {
  id: "groups-test",
  domain: "badminton-staging.llmat.dev",
  name: "Rally约球 测试站",
  groups: true,
  hub: true,
  test: true,
};

export const siteNamed = (id) =>
  [...JSON.parse(readFileSync(new URL("../sites.json", import.meta.url), "utf8")), TEST_SITE].find((s) => s.id === id);
