import { defineConfig } from "@playwright/test";

/**
 * Browser tests of the main flows against a local Worker with a fresh database
 * (scripts/e2e-server.sh). Run with `npm run test:e2e`; CI runs them before deploying.
 */
export default defineConfig({
  testDir: "e2e",
  // CI splits the files over several machines with --shard; a file is never split.
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: 60_000,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: "http://localhost:8788",
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: "zh-CN",
    timezoneId: "America/Los_Angeles",
    trace: "retain-on-failure",
    // Most specs answer /api/auth/session and /api/public/site themselves, so they ask for pages
    // without those answers written in (src/worker/boot.ts); flows.spec.ts takes the pages as served.
    extraHTTPHeaders: { "X-Plain-Page": "1" },
    // The new look (运动风) is the only one a visitor gets; most specs were written for the old pages,
    // which this machine's address can still ask for (sport.ts oldForTests) until they are deleted, and
    // begin with them. A spec of the new look turns it on.
    storageState: {
      cookies: [],
      origins: [{ origin: "http://localhost:8788", localStorage: [{ name: "ui-sport", value: "0" }] }],
    },
    // A preinstalled Chromium elsewhere (e.g. a sandbox) instead of Playwright's own download.
    launchOptions: process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {},
  },
  webServer: {
    command: "sh scripts/e2e-server.sh",
    url: "http://localhost:8788/api/health",
    timeout: 120_000,
    reuseExistingServer: false,
  },
});
