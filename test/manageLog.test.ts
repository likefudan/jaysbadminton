import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { directory } from "../src/worker/directory";
import { LOG_PAGE, log, logged } from "../src/worker/manage";

/** 管理's record is kept whole and read a page at a time, by what it names (the review of 2026-12-24, F9). */
const db = directory(env);
beforeEach(async () => {
  await db.batch([db.prepare("DELETE FROM manage_log"), db.prepare("DELETE FROM accounts")]);
});

describe("管理's record", () => {
  it("is read a page at a time, the latest first, back to its first row", async () => {
    await db.batch(
      Array.from({ length: LOG_PAGE * 2 + 5 }, (_, i) =>
        db
          .prepare("INSERT INTO manage_log (at, by_email, what, subject) VALUES (?, 'boss@example.com', 'stop', ?)")
          .bind(new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString(), `群 ${i + 1}`),
      ),
    );
    const first = await logged(db);
    expect(first).toHaveLength(LOG_PAGE);
    expect(first[0]!.subject).toBe(`群 ${LOG_PAGE * 2 + 5}`);
    const second = await logged(db, { before: first.at(-1)!.id });
    expect(second).toHaveLength(LOG_PAGE);
    expect(second[0]!.id).toBeLessThan(first.at(-1)!.id);
    const third = await logged(db, { before: second.at(-1)!.id });
    expect(third.map((r) => r.subject)).toEqual(["群 5", "群 4", "群 3", "群 2", "群 1"]);
    expect(await logged(db, { before: third.at(-1)!.id })).toEqual([]);
  });

  it("is searched by the group, the person's name or address, and what was written", async () => {
    await db
      .prepare(
        "INSERT INTO accounts (id, provider, sub, email, name, created_at) VALUES ('a1', 'google', 's1', 'lily@example.com', 'Lily Chen', '2026-01-01')",
      )
      .run();
    await log(db, "boss@example.com", "stop", "Sunnyvale 周末", "场地纠纷");
    await log(db, "lily@example.com", "flag", "Milpitas 100%", "群名像球馆");
    await log(db, "boss@example.com", "add_reviewer", "lily@example.com");
    const found = async (find: string) => (await logged(db, { find })).map((r) => r.what);
    expect(await found("sunnyvale")).toEqual(["stop"]);
    expect(await found("纠纷")).toEqual(["stop"]);
    expect(await found("lily@")).toEqual(["add_reviewer", "flag"]);
    expect(await found("Chen")).toEqual(["flag"]);
    expect(await found("  boss ")).toEqual(["add_reviewer", "stop"]);
    // What is typed is looked for as it is: % and _ stand for themselves.
    expect(await found("100%")).toEqual(["flag"]);
    expect(await found("%")).toEqual(["flag"]);
    expect(await found("_")).toEqual([]);
    expect(await found("没有这个")).toEqual([]);
    // Both at once: older rows of what was searched for.
    const all = await logged(db, { find: "lily" });
    expect((await logged(db, { find: "lily", before: all[0]!.id })).map((r) => r.what)).toEqual(["flag"]);
  });
});
