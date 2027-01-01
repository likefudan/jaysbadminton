import { env } from "cloudflare:workers";
import { beforeEach } from "vitest";
import { withStore } from "../src/worker/groupDb";

// TEST_STORE=do: the tests' own queries go where the Worker's do. The object makes its tables itself.
if (env.DB_STORE === "do") env.DB = withStore(env).DB;
// What applyD1Migrations does, without importing "cloudflare:test" into every test file.
else for (const m of env.TEST_MIGRATIONS) await env.DB.batch(m.queries.map((q) => env.DB.prepare(q)));

const TABLES = [
  "payment_diagnostics",
  "calorie_uploads",
  "calories",
  "release_notices",
  "telegram_langs",
  "telegram_moves",
  "push_outbox",
  "push_subscriptions",
  "push_old_address",
  "push_address",
  "put_away",
  "like_titles",
  "notices",
  "event_devices",
  "event_audit",
  "payment_aliases",
  "payment_profiles",
  "telegram_bindings",
  "member_sessions",
  "oauth_states",
  "notification_log",
  "email_log",
  "inbound_payments",
  "payment_receipts",
  "payments",
  "settlements",
  "registrations",
  "ai_usage",
  "court_map_history",
  "court_map_photos",
  "court_maps",
  "queue_photos",
  "queue_courts",
  "queue_accounts",
  "queue_credits",
  "lottery_watchers",
  "lottery_winners",
  "lottery_entries",
  "lottery_excluded",
  "lottery_optouts",
  "board_optouts",
  "t_matches",
  "t_sides",
  "t_pairs",
  "match_players",
  "matches",
  "lotteries",
  "likes",
  "extra_spend",
  "member_avatars",
  "events",
  "locations",
  "admin_sessions",
  "members",
];

// No test reaches the real network: a call that no test answers itself fails at once and says where it
// was going, instead of depending on the runner's connection (or hanging with it).
globalThis.fetch = async (input) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  throw new Error(`a test reached for the network: ${url}`);
};

// `TEST_CLOCK=2027-01-01T07:59:00Z npm test` runs every test as if it started then (new year, the
// minutes before midnight, the days the clocks change): for finding tests that pass only on some days.
// Durable Object alarms keep the real time, so the tests that wait for one to go off (groupJobs,
// groupRelease) fail under it and say nothing about the date.
if (env.TEST_CLOCK) {
  const Real = Date;
  const ahead = Real.parse(env.TEST_CLOCK) - Real.now();
  if (Number.isNaN(ahead)) throw new Error(`TEST_CLOCK is not a time: ${env.TEST_CLOCK}`);
  globalThis.Date = class extends Real {
    constructor(...args: unknown[]) {
      // @ts-expect-error Date's overloads, passed on as given
      super(...(args.length ? args : [Real.now() + ahead]));
    }
    static override now() {
      return Real.now() + ahead;
    }
  } as DateConstructor;
}

// Start every test from the freshly migrated state.
beforeEach(async () => {
  await env.DB.batch([
    ...TABLES.map((t) => env.DB.prepare(`DELETE FROM ${t}`)),
    env.DB.prepare("DELETE FROM settings WHERE key != 'next_member_seq'"),
    env.DB.prepare("UPDATE settings SET value = '0' WHERE key = 'next_member_seq'"),
  ]);
});
