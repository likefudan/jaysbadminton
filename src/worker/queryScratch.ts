import { DurableObject } from "cloudflare:workers";
import { checkSql, QUERY_LINES_MAX, type QueryCell } from "../shared/dataQuery";
import type { Env } from "./env";

/**
 * Where a query the AI wrote is run (dataQuery.ts): an object of its own for each question, with its
 * own SQLite, filled with a copy of what may be asked about and emptied when the answer is read. The
 * query can't reach a group's database from here, nor another group's copy; what it changes or drops
 * is this copy. A query that never ends holds only this object, which Cloudflare resets.
 */
export interface ScratchTable {
  name: string;
  columns: string[];
  rows: QueryCell[][];
}
export type ScratchAnswer =
  | { ok: true; columns: string[]; lines: QueryCell[][]; total: number }
  | { ok: false; error: string };

/** SQLite takes 100 values in a statement here. */
const VALUES_MAX = 100;
const CELL_MAX = 200;
/** If the object is reset in the middle of a query, its copy is still deleted. */
const LEFT_BEHIND_MS = 60_000;

const cell = (v: unknown): QueryCell =>
  typeof v === "number"
    ? v
    : typeof v === "string"
      ? v.slice(0, CELL_MAX)
      : v == null
        ? null
        : String(v).slice(0, CELL_MAX);

export class QueryScratch extends DurableObject<Env> {
  async run(tables: ScratchTable[], asked: string): Promise<ScratchAnswer> {
    const { storage } = this.ctx;
    // Checked here too, whoever calls: with a semicolon, a bracket could close ours and start a statement of its own.
    const sql = checkSql(asked);
    if (!sql) return { ok: false, error: "not a single SELECT" };
    await storage.setAlarm(Date.now() + LEFT_BEHIND_MS);
    try {
      for (const t of tables) {
        storage.sql.exec(`CREATE TABLE ${t.name} (${t.columns.join(", ")})`);
        const per = Math.floor(VALUES_MAX / t.columns.length);
        const one = `(${t.columns.map(() => "?").join(", ")})`;
        for (let i = 0; i < t.rows.length; i += per) {
          const rows = t.rows.slice(i, i + per);
          storage.sql.exec(`INSERT INTO ${t.name} VALUES ${rows.map(() => one).join(", ")}`, ...rows.flat());
        }
      }
      // Inside a sub-query only a SELECT is grammar; the line breaks keep a comment from swallowing the bracket.
      // Even so, all of this is the copy: the worst a query does is spoil its own answer.
      const cursor = storage.sql.exec(`SELECT * FROM (\n${sql}\n) LIMIT ${QUERY_LINES_MAX}`);
      const columns = cursor.columnNames;
      const lines = [...cursor.raw()].map((row) => row.map(cell));
      const total =
        lines.length < QUERY_LINES_MAX
          ? lines.length
          : storage.sql.exec<{ n: number }>(`SELECT count(*) AS n FROM (\n${sql}\n)`).one().n;
      return { ok: true, columns, lines, total };
    } catch (err) {
      return { ok: false, error: (err instanceof Error ? err.message : String(err)).slice(0, 300) };
    } finally {
      await storage.deleteAlarm();
      await storage.deleteAll();
    }
  }

  async alarm(): Promise<void> {
    await this.ctx.storage.deleteAll();
  }
}
