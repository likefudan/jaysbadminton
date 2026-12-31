import { DurableObject } from "cloudflare:workers";
import { WRITES } from "./db";
import type { Env } from "./env";
import { backupsOn, digest, type Dump, openDump, saveSized, type Size, type Table, type Value } from "./groupBackup";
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
    ctx.blockConcurrencyWhile(async () => {
      this.migrate();
      await this.prepare();
    });
  }

  /** What else has to be done before the first query. */
  protected async prepare(): Promise<void> {}

  /** Brings the tables up to this release, a transaction per file, noted in the table wrangler uses on D1. */
  protected migrate(only?: Set<string>): void {
    const { sql } = this.ctx.storage;
    sql.exec(`CREATE TABLE IF NOT EXISTS d1_migrations (
      id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE,
      applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL)`);
    const done = new Set([...sql.exec("SELECT name FROM d1_migrations")].map((r) => r.name));
    for (const [name, text] of this.migrations()) {
      if (done.has(name) || (only && !only.has(name))) continue;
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

/** While each group has a Worker of its own, that Worker's namespace holds one object, under this name. */
export const ONLY_GROUP = "main";
/** The directory (directory.ts) is one object, under this name; a group's is its id, never this. */
export const DIRECTORY_NAME = "directory";
/** The object the drill of getting data back works on (groupBackup.ts), among the groups' and beside the directory. */
export const DRILL = "drill";
/** Rows read from D1 at once when a site moves: few, as a photo comes over as a long list of numbers. */
const COPY_PAGE = 50;
const quoted = (name: string) => `"${name}"`;
const DAY_MS = 24 * 3600_000;

/** A store that backs itself up every week, and can take a backup back (groupBackup.ts). */
abstract class BackedUpStore extends SqlStore {
  protected async prepare(): Promise<void> {
    const { env, ctx } = this;
    // The first backup within a day, at a time of its own, so that not all groups do it at once.
    if (backupsOn(env) && !this.isDrill() && (await ctx.storage.getAlarm()) === null)
      await ctx.storage.setAlarm(Date.now() + Math.random() * DAY_MS);
  }

  protected tableNames(): string[] {
    return this.ctx.storage.sql
      .exec<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table'")
      .toArray()
      .map((t) => t.name)
      .filter((n) => !/^(sqlite_|_cf_|d1_)/.test(n));
  }

  protected columnsOf(table: string): string[] {
    const { sql } = this.ctx.storage;
    return [...sql.exec<{ name: string }>(`PRAGMA table_info(${quoted(table)})`)].map((c) => c.name);
  }

  /** The other tables a table's foreign keys refer to. */
  private parentsOf(table: string): string[] {
    const { sql } = this.ctx.storage;
    return [...sql.exec<{ table: string }>(`PRAGMA foreign_key_list(${quoted(table)})`)]
      .map((k) => k.table)
      .filter((t) => t !== table);
  }

  /** Puts these rows in place of everything there is. Within a transaction: a row that is missing throws. */
  protected fill(tables: { table: string; columns: string[]; rows: Param[][] }[], counters: Dump["counters"]): void {
    const { sql } = this.ctx.storage;
    sql.exec("PRAGMA defer_foreign_keys = ON");
    const names = this.tableNames();
    for (const table of names) sql.exec(`DELETE FROM ${quoted(table)}`);
    for (const { table, columns, rows } of tables) {
      const insert = `INSERT INTO ${quoted(table)} (${columns.map(quoted).join(", ")}) VALUES (${columns.map(() => "?").join(", ")})`;
      for (const row of rows) sql.exec(insert, ...row);
    }
    for (const { table, rows } of tables) {
      const here = sql.exec<{ n: number }>(`SELECT COUNT(*) AS n FROM ${quoted(table)}`).one().n;
      if (here !== rows.length) throw new Error(`copy: ${table} has ${here} of ${rows.length} rows`);
    }
    for (const c of counters) {
      if (!names.includes(c.name)) continue;
      sql.exec("DELETE FROM sqlite_sequence WHERE name = ?", c.name);
      sql.exec("INSERT INTO sqlite_sequence (name, seq) VALUES (?, ?)", c.name, c.seq);
    }
  }

  // Backups (groupBackup.ts)

  /**
   * Columns a backup leaves empty, by table: what the website makes again by itself when it is missing.
   * A backup holds all its rows in memory several times over while it is made (groupBackup.ts
   * BACKUP_BIG), so what need not be in it is not.
   */
  protected remade(): Record<string, string[]> {
    return {};
  }

  /** Everything in the tables, as of one moment: nothing else runs in between. */
  private dump(): Dump {
    const { sql } = this.ctx.storage;
    const remade = this.remade();
    const tables = this.tableNames().map((table): Table => {
      const columns = this.columnsOf(table);
      const read = columns.map((c) => (remade[table]?.includes(c) ? `NULL AS ${quoted(c)}` : quoted(c)));
      const rows = sql.exec(`SELECT ${read.join(", ")} FROM ${quoted(table)} ORDER BY rowid`).raw();
      return { table, columns, rows: [...rows].map((row) => row.map(toValue)) };
    });
    return {
      migrations: [...sql.exec<Dump["migrations"][0]>("SELECT name, applied_at FROM d1_migrations ORDER BY id")],
      tables,
      counters: [
        ...sql.exec<Dump["counters"][0]>(
          "SELECT name, seq FROM sqlite_sequence WHERE name NOT LIKE 'd1\\_%' ESCAPE '\\' ORDER BY name",
        ),
      ],
    };
  }

  /** Saves a backup file; answers its name. `group` is this object's name, which it doesn't know itself. */
  async backup(group: string): Promise<string> {
    if (!backupsOn(this.env)) throw new Error("backups are off");
    this.ctx.storage.kv.put("group", group);
    const { name, raw, bytes } = await saveSized(this.env, group, this.dump());
    // How big the last one was, whoever asked for it (管理 › 健康).
    this.ctx.storage.kv.put("backup_size", { raw, bytes });
    return name;
  }

  /** Which group this is: the name its backups are kept under. */
  nameIt(group: string): void {
    this.ctx.storage.kv.put("group", group);
  }

  /**
   * The drill's own object holds a copy for a moment and nothing of its own: it has no weekly backup.
   * One it made was a file under its id, which the rehearsal before a release took for a group's.
   */
  private isDrill(): boolean {
    const { id } = this.ctx;
    const { GROUPS, DIRECTORY } = this.env;
    return [GROUPS, DIRECTORY].some((objects) => !!objects && id.equals(objects.idFromName(DRILL)));
  }

  /** Once a week. A failed one is tried again in an hour. */
  async alarm(): Promise<void> {
    const { storage, id } = this.ctx;
    const { GROUPS, DIRECTORY } = this.env;
    // An alarm set before the drill's object was told apart: it ends here.
    if (this.isDrill()) return;
    const only = GROUPS && id.equals(GROUPS.idFromName(ONLY_GROUP)) ? ONLY_GROUP : undefined;
    const directory = DIRECTORY && id.equals(DIRECTORY.idFromName(DIRECTORY_NAME)) ? DIRECTORY_NAME : undefined;
    try {
      const name = await this.backup(only ?? directory ?? storage.kv.get<string>("group") ?? id.toString());
      storage.kv.put("backup", { at: new Date().toISOString(), name });
      await storage.setAlarm(Date.now() + 7 * DAY_MS);
    } catch (err) {
      console.error("weekly backup of a group failed:", err);
      await storage.setAlarm(Date.now() + 3600_000);
    }
  }

  /** When the last weekly backup was made. */
  backupStatus(): { at: string | null } {
    return { at: this.ctx.storage.kv.get<{ at: string }>("backup")?.at ?? null };
  }

  /**
   * For the check of all groups (groupCheck.ts). That it answers at all says its tables are at this
   * release: an object whose migrations fail doesn't start.
   */
  async health(): Promise<{ backupAt: string | null; alarm: number | null; size: Size | null }> {
    const size = this.ctx.storage.kv.get<Size>("backup_size") ?? null;
    return { backupAt: this.backupStatus().at, alarm: await this.ctx.storage.getAlarm(), size };
  }

  digest(): Promise<string> {
    return digest(this.dump());
  }

  /**
   * Puts a backup in place of everything here, all or nothing; answers how many rows it had. The tables
   * are made again as they were when it was taken, then brought up to this release like any others.
   */
  async restore(name: string): Promise<number> {
    if (!backupsOn(this.env)) throw new Error("backups are off");
    const dump = await openDump(this.env, name);
    const known = new Set(this.migrations().map(([migration]) => migration));
    const newer = dump.migrations.filter((m) => !known.has(m.name));
    if (newer.length) throw new Error(`the backup is from a newer release (${newer.map((m) => m.name).join(", ")})`);
    const { storage } = this.ctx;
    const { sql, kv } = storage;
    storage.transactionSync(() => {
      sql.exec("PRAGMA defer_foreign_keys = ON");
      const names = this.tableNames();
      for (const table of names) sql.exec(`DELETE FROM ${quoted(table)}`);
      // A table goes before those it refers to: SQLite can't drop one that would look for a table already gone.
      for (const left = new Set(names); left.size; ) {
        const used = new Set([...left].flatMap((table) => this.parentsOf(table)));
        const table = [...left].find((t) => !used.has(t)) ?? [...left][0]!;
        sql.exec(`DROP TABLE ${quoted(table)}`);
        left.delete(table);
      }
      sql.exec("DELETE FROM d1_migrations");
      this.migrate(new Set(dump.migrations.map((m) => m.name)));
      this.fill(
        dump.tables.map((t) => ({ ...t, rows: t.rows.map((row) => row.map(fromValue)) })),
        dump.counters,
      );
      for (const m of dump.migrations)
        sql.exec("UPDATE d1_migrations SET applied_at = ? WHERE name = ?", m.applied_at, m.name);
      this.migrate();
      // It has its data: what D1 holds must not come over it (prepare()).
      if (!kv.get("copied")) kv.put("copied", new Date().toISOString());
    });
    return dump.tables.reduce((n, t) => n + t.rows.length, 0);
  }

  /** Where Cloudflare's record of every change is now. */
  bookmark(): Promise<string> {
    return this.ctx.storage.getCurrentBookmark();
  }

  /** Everything goes back to how it was at the bookmark, once the object restarts. */
  async rewind(bookmark: string): Promise<void> {
    await this.ctx.storage.onNextSessionRestoreBookmark(bookmark);
  }

  /** The same for a moment in the last 30 days. */
  async rewindTo(at: string): Promise<void> {
    const time = Date.parse(at);
    if (!(time < Date.now())) throw new Error(`not a time in the past: ${at}`);
    const copied = this.ctx.storage.kv.get<string>("copied");
    // Before that there was nothing here, and prepare() would copy D1 again.
    if (copied && time <= Date.parse(copied)) throw new Error(`its data only starts at ${copied}`);
    await this.rewind(await this.ctx.storage.getBookmarkForTime(time));
  }

  restart(): Promise<void> {
    this.ctx.abort("restarting");
    return Promise.resolve();
  }

  /** For the drill: every row gone. */
  empty(): void {
    this.ctx.storage.transactionSync(() => this.fill([], []));
  }

  /** For the drill, and a group that could not be made: nothing left at all, until the object restarts. */
  async wipe(): Promise<void> {
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }
}

/** One per group, named by the group's id. */
export class GroupStore extends BackedUpStore {
  protected migrations() {
    return MIGRATIONS;
  }

  protected async prepare(): Promise<void> {
    const { env, ctx } = this;
    await super.prepare();
    if (env.DB_STORE !== "do" || !env.GROUPS || !ctx.id.equals(env.GROUPS.idFromName(ONLY_GROUP))) return;
    if (env.DB_COPY === "1" && !ctx.storage.kv.get("copied")) await this.copyFrom(env.DB);
  }

  /**
   * Takes over a site that ran on D1, once: every table's rows as they are there, all or nothing. D1 is
   * only read, so the site can go back to it (without what was changed since). It must have run the same
   * migrations, and nothing may write to it meanwhile.
   */
  async copyFrom(d1: D1Database): Promise<void> {
    const tables: { table: string; columns: string[]; rows: Param[][] }[] = [];
    for (const table of this.tableNames()) {
      const list = this.columnsOf(table);
      const page = d1.prepare(
        `SELECT rowid AS _row, ${list.map(quoted).join(", ")} FROM ${quoted(table)} WHERE rowid > ? ORDER BY rowid LIMIT ?`,
      );
      const rows: Param[][] = [];
      for (let last = -1; ; ) {
        const { results } = await page.bind(last, COPY_PAGE).all<Record<string, unknown>>();
        for (const r of results) rows.push(list.map((c) => toParam(r[c])));
        if (results.length < COPY_PAGE) break;
        last = results.at(-1)!._row as number;
      }
      const there = await d1.prepare(`SELECT COUNT(*) AS n FROM ${quoted(table)}`).first<number>("n");
      if (there !== rows.length) throw new Error(`copy: ${table} has ${there} rows, read ${rows.length}`);
      tables.push({ table, columns: list, rows });
    }
    // The highest number each table ever gave out, so that a deleted row's is not given out again.
    const { results: counters } = await d1
      .prepare("SELECT name, seq FROM sqlite_sequence")
      .all<{ name: string; seq: number }>();

    this.ctx.storage.transactionSync(() => {
      this.fill(tables, counters);
      this.ctx.storage.kv.put("copied", new Date().toISOString());
    });
    console.log("copied from D1:", tables.map((t) => `${t.table} ${t.rows.length}`).join(", "));
  }
}

/** The one directory of all groups (directory.ts). */
export class DirectoryStore extends BackedUpStore {
  protected migrations() {
    return DIRECTORY_MIGRATIONS;
  }

  /**
   * The street maps on the events' cards are drawn from the public map (venueMap.ts): a map that is
   * missing is drawn again at the next turn of the website's jobs, and until then its card shows the
   * court's lines. Some tens of KB each, they were most of what a backup of the directory would hold.
   */
  protected remade() {
    return { venue_maps: ["svg"] };
  }
}

function toValue(value: SqlStorageValue): Value {
  if (!(value instanceof ArrayBuffer)) return value;
  return { base64: Buffer.from(value).toString("base64") };
}

function fromValue(value: Value): Param {
  if (value === null || typeof value !== "object") return value;
  return new Uint8Array(Buffer.from(value.base64, "base64")).buffer;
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
const READ = /^\s*SELECT\b/i;

async function send(ns: DurableObjectNamespace<SqlStore>, group: string, queries: Query[]): Promise<D1Result[]> {
  // As D1 does: a read is tried again when the object was just restarting (a deploy); a write never is,
  // as it may have been done.
  const reads = queries.every((q) => READ.test(q.sql));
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
/**
 * How many writes this isolate has sent to each object, by its id: what was read of one before a
 * write to it, through whichever groupDb(), may no longer hold (db.ts keeps the settings it read).
 */
const writesTo = new Map<string, number>();

export function groupDb(ns: DurableObjectNamespace<SqlStore>, group: string): D1Database {
  const id = ns.idFromName(group).toString();
  const run = (queries: Query[]) => {
    if (!queries.every((q) => READ.test(q.sql))) writesTo.set(id, (writesTo.get(id) ?? 0) + 1);
    return send(ns, group, queries);
  };
  const db = {
    get [WRITES]() {
      return writesTo.get(id) ?? 0;
    },
    prepare: (sql: string) => new Statement(run, { sql, params: [] }),
    batch: async (statements: Statement[]) => run(statements.map((s) => s.query)),
  };
  return db as unknown as D1Database;
}

export function withStore(env: Env): Env {
  if (env.DB_STORE !== "do" || !env.GROUPS) return env;
  return { ...env, DB: groupDb(env.GROUPS, ONLY_GROUP) };
}
