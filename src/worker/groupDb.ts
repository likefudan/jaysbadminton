import { DurableObject } from "cloudflare:workers";
import type { Env } from "./env";
import { DIRECTORY_MIGRATIONS, type Migration, MIGRATIONS } from "./groupMigrations";

/*
 * A group's database as a Durable Object with its own SQLite, for when every group has one (a new
 * group then needs no deploy). GroupStore holds the data; groupDb() is what the rest of the code sees:
 * the part of D1's API it uses (prepare/bind/all/first/run and batch), so the same code runs on both.
 * Every answer follows D1's: errors start with "D1_ERROR:", blobs come back as arrays of bytes, a
 * batch is one transaction. The unit tests run on both stores (vitest.config.ts, TEST_STORE=do).
 */

type Param = string | number | null | ArrayBuffer;
interface Query {
  sql: string;
  params: Param[];
}
type Answer = { ok: true; results: D1Result[] } | { ok: false; error: string };

abstract class SqlStore extends DurableObject<Env> {
  protected abstract migrations(): Migration[];

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // Before the first query after a deploy. A failed step throws: the object restarts and tries again
    // on the next request, with the steps before it kept.
    ctx.blockConcurrencyWhile(async () => this.migrate());
  }

  /** Brings the tables up to this release, a transaction per file, noted in the table wrangler uses on D1. */
  private migrate(): void {
    const { sql } = this.ctx.storage;
    sql.exec(`CREATE TABLE IF NOT EXISTS d1_migrations (
      id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE,
      applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL)`);
    const done = new Set([...sql.exec("SELECT name FROM d1_migrations")].map((r) => r.name));
    for (const [name, text] of this.migrations()) {
      if (done.has(name)) continue;
      this.ctx.storage.transactionSync(() => {
        sql.exec(text);
        sql.exec("INSERT INTO d1_migrations (name) VALUES (?)", name);
      });
    }
  }

  /** Runs the queries in order in one transaction. An SQL error is an answer, not an exception of the object. */
  query(queries: Query[]): Answer {
    try {
      return { ok: true, results: this.ctx.storage.transactionSync(() => queries.map((q) => this.one(q))) };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  }

  private one({ sql, params }: Query): D1Result {
    const { sql: db } = this.ctx.storage;
    const counts = () =>
      db.exec<{ n: number; id: number }>("SELECT total_changes() AS n, last_insert_rowid() AS id").one();
    const before = counts();
    const start = Date.now();
    const cursor = db.exec(sql, ...params);
    const results = cursor.toArray().map((row) => {
      for (const key in row) {
        const value = row[key];
        if (value instanceof ArrayBuffer) (row as Record<string, unknown>)[key] = [...new Uint8Array(value)];
      }
      return row;
    });
    const after = counts();
    return {
      success: true,
      results,
      meta: {
        duration: Date.now() - start,
        changes: after.n - before.n,
        last_row_id: after.id,
        changed_db: after.n !== before.n,
        size_after: db.databaseSize,
        rows_read: cursor.rowsRead,
        rows_written: cursor.rowsWritten,
      },
    };
  }
}

/** One per group, named by the group's id. */
export class GroupStore extends SqlStore {
  protected migrations() {
    return MIGRATIONS;
  }
}

/** The one directory of all groups (directory.ts). */
export class DirectoryStore extends SqlStore {
  protected migrations() {
    return DIRECTORY_MIGRATIONS;
  }
}

function toParam(value: unknown): Param {
  if (value === null || typeof value === "string" || typeof value === "number") return value;
  if (typeof value === "boolean") return value ? 1 : 0;
  if (value instanceof ArrayBuffer) return value;
  if (ArrayBuffer.isView(value))
    return new Uint8Array(value.buffer, value.byteOffset, value.byteLength).slice().buffer as ArrayBuffer;
  if (Array.isArray(value)) return new Uint8Array(value).buffer;
  throw new Error(`D1_TYPE_ERROR: Type '${typeof value}' not supported for value '${String(value)}'`);
}

const READ_TRIES = 3;

async function send(ns: DurableObjectNamespace<SqlStore>, group: string, queries: Query[]): Promise<D1Result[]> {
  // As D1 does: a read is tried again when the object was just restarting (a deploy); a write never is,
  // as it may have been done.
  const reads = queries.every((q) => /^\s*SELECT\b/i.test(q.sql));
  for (let tries = 1; ; tries++) {
    let answer: Answer;
    try {
      // A new stub each time: one that failed stays broken. The place counts only when a group is made.
      const stub = ns.get(ns.idFromName(group), { locationHint: "wnam" });
      answer = (await stub.query(queries)) as Answer;
    } catch (err) {
      if (!reads || tries === READ_TRIES || !(err as { retryable?: boolean }).retryable) throw err;
      await new Promise((resolve) => setTimeout(resolve, 50 * tries));
      continue;
    }
    if (!answer.ok) throw new Error(`D1_ERROR: ${answer.error}`);
    return answer.results;
  }
}

class Statement {
  constructor(
    private readonly send: (queries: Query[]) => Promise<D1Result[]>,
    readonly query: Query,
  ) {}

  bind(...values: unknown[]): Statement {
    return new Statement(this.send, { sql: this.query.sql, params: values.map(toParam) });
  }

  async all(): Promise<D1Result> {
    return (await this.send([this.query]))[0]!;
  }

  run(): Promise<D1Result> {
    return this.all();
  }

  async first(column?: string): Promise<unknown> {
    const row = (await this.all()).results[0] as Record<string, unknown> | undefined;
    if (!row) return null;
    if (column === undefined) return row;
    if (!(column in row)) throw new Error(`D1_COLUMN_NOTFOUND: Column not found (${column})`);
    return row[column];
  }
}

/** An object's database, with the part of D1's API this code uses. */
export function groupDb(ns: DurableObjectNamespace<SqlStore>, group: string): D1Database {
  const run = (queries: Query[]) => send(ns, group, queries);
  const db = {
    prepare: (sql: string) => new Statement(run, { sql, params: [] }),
    batch: async (statements: Statement[]) => run(statements.map((s) => s.query)),
  };
  return db as unknown as D1Database;
}

/** While each group has a Worker of its own, that Worker's namespace holds one object, under this name. */
const ONLY_GROUP = "main";

/** The environment with the database this site runs on: its D1, or its group's object with DB_STORE "do". */
export function withStore(env: Env): Env {
  if (env.DB_STORE !== "do" || !env.GROUPS) return env;
  return { ...env, DB: groupDb(env.GROUPS, ONLY_GROUP) };
}
