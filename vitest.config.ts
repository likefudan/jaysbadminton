import { defineConfig } from "vitest/config";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-pool-workers";

export default defineConfig({
  plugins: [
    cloudflareTest(async () => ({
      wrangler: { configPath: "./wrangler.jsonc" },
      miniflare: {
        // Two more databases for checking a migration against data from before it: one with an Owner
        // and events, one for a site not set up yet.
        d1Databases: { MIGRATION_DB: "migration-test", MIGRATION_DB_EMPTY: "migration-test-empty" },
        // Each group's own database and the directory of all groups (src/worker/groupDb.ts); no deployed
        // site has them yet.
        durableObjects: {
          GROUPS: { className: "GroupStore", useSQLite: true },
          DIRECTORY: { className: "DirectoryStore", useSQLite: true },
          SCRATCH: { className: "QueryScratch", useSQLite: true },
        },
        r2Buckets: ["BACKUPS", "PICTURES"],
        bindings: {
          GROUP_BACKUP_KEY: "test-backup-key",
          // `TEST_STORE=do npm test` runs every test on that store instead of D1. CI runs both.
          DB_STORE: process.env.TEST_STORE ?? "d1",
          TEST_MIGRATIONS: await readD1Migrations("./migrations"),
          // An hour to run the tests at instead of now (test/setup.ts).
          TEST_CLOCK: process.env.TEST_CLOCK ?? "",
          TOKEN_KEY: "test-token-key",
          ADMIN_PASSWORD: "initial-password",
          TELEGRAM_BOT_TOKEN: "test-bot-token",
          // As in production, whatever a local .dev.vars says; tests that need it on pass their own env.
          ORGANIZERS: "0",
        },
      },
    })),
  ],
  test: {
    include: ["test/**/*.test.ts"],
    setupFiles: ["./test/setup.ts"],
    // A busy CI runner can take several times longer than usual; 5 s failed good runs on main.
    testTimeout: 15_000,
    // test/oneWay.test.ts reads the style sheets; without this they come as empty files.
    css: true,
    // Every test file loads the Worker afresh; bundling these two big packages into one file each
    // (the Anthropic SDK is hundreds of small modules) saves each file about two seconds.
    deps: { optimizer: { ssr: { enabled: true, include: ["@anthropic-ai/sdk", "pinyin-pro"] } } },
  },
});
