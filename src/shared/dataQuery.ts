/**
 * 查数据 (Ke Li 2027-01-01): the Owner or an admin asks a question about their group in a sentence.
 * The AI sees the question and the names of the columns, and writes one SELECT; it never sees a member
 * or an answer. The SELECT runs on a copy made for this one question (worker/queryScratch.ts), holding
 * only what may be asked about, and the copy is thrown away: whatever the query does, the group's own
 * database is not touched. Shared by the route and the page.
 */
export const QUERY_TEXT_MAX = 200;
/** Lines of an answer that are sent to the page; `total` says how many there are. */
export const QUERY_LINES_MAX = 200;
/** The longest query taken from the model. */
export const QUERY_SQL_MAX = 4000;

export type QueryCell = string | number | null;

export interface QueryAnswer {
  /** How it was worked out, in plain words: a second reading of the query, not the words of whoever wrote it. */
  how: string;
  /** The query itself, for whoever wants to check. */
  sql: string;
  columns: string[];
  /** The first QUERY_LINES_MAX lines. */
  lines: QueryCell[][];
  /** How many lines the answer has in all. */
  total: number;
}

/** What /query/ask answers: the lines, or why this can't be asked here. */
export type QueryReply = { answer: QueryAnswer; cant: "" } | { answer: null; cant: string };

/**
 * A query as it may be run: one statement that reads. null for anything else. The copy is what keeps
 * the group's data safe; this only turns away what could never be an answer.
 */
export function checkSql(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const sql = v.trim().replace(/;\s*$/, "").trim();
  if (!sql || sql.length > QUERY_SQL_MAX || sql.includes(";")) return null;
  return /^(select|with)\b/i.test(sql) ? sql : null;
}
