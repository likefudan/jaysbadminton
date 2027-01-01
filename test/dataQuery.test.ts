import { env } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import { checkSql } from "../src/shared/dataQuery";
import { DEFAULT_TZ, toLocal } from "../src/shared/time";
import { daysBefore } from "../src/worker/attendance";
import { askQuery, queryCopy, toSql } from "../src/worker/dataQuery";
import type { ScratchTable } from "../src/worker/queryScratch";
import { GOLDEN } from "./dataQueryGolden";
import { Client, approveMember, createTestEvent, setUpAdmin } from "./helpers";

const scratch = () => env.SCRATCH.get(env.SCRATCH.newUniqueId());

describe("查数据: the query", () => {
  it("is one statement that reads, or nothing", () => {
    expect(checkSql(" SELECT 1 ; ")).toBe("SELECT 1");
    expect(checkSql("with a AS (SELECT 1) SELECT * FROM a")).toBe("with a AS (SELECT 1) SELECT * FROM a");
    for (const no of ["", "DROP TABLE members", "SELECT 1; DROP TABLE members", "PRAGMA table_list", 7, null])
      expect(checkSql(no)).toBeNull();
    expect(checkSql(`SELECT ${"1,".repeat(3000)}1`)).toBeNull();
  });

  it("reads the model's answer: a query, or what can't be asked", () => {
    expect(toSql({ can: true, cannot: "", sql: "SELECT name FROM members;", lang: "zh-Hant" })).toEqual({
      sql: "SELECT name FROM members",
      lang: "zh-Hant",
    });
    expect(toSql({ can: false, cannot: " 费用在这里查不了。 ", sql: "", lang: "zh-Hans" })).toEqual({
      cant: "费用在这里查不了。",
    });
    expect(toSql({ can: false, cannot: "", sql: "" })).toBeNull();
    expect(toSql({ can: true, cannot: "", sql: "DELETE FROM members" })).toBeNull();
    expect(toSql(null)).toBeNull();
  });
});

describe("查数据: the copy a query runs on", () => {
  const tables: ScratchTable[] = [
    {
      name: "members",
      columns: ["id", "name"],
      rows: [
        ["a", "Amy"],
        ["b", "Ben"],
      ],
    },
  ];

  it("answers with the lines and how many there are in all, though only 200 are sent", async () => {
    expect(await scratch().run(tables, "SELECT name AS 姓名 FROM members ORDER BY name DESC")).toEqual({
      ok: true,
      columns: ["姓名"],
      lines: [["Ben"], ["Amy"]],
      total: 2,
    });
    const many: ScratchTable[] = [
      { name: "members", columns: ["id", "name"], rows: Array.from({ length: 450 }, (_, i) => [`m${i}`, `M${i}`]) },
    ];
    const got = await scratch().run(many, "SELECT name FROM members");
    expect(got).toMatchObject({ ok: true, total: 450 });
    expect(got.ok && got.lines.length).toBe(200);
  });

  it("lets nothing but a SELECT through, and says what was wrong with one", async () => {
    for (const sql of [
      "DROP TABLE members",
      "SELECT 1) ; DROP TABLE members; SELECT (1",
      "SELECT 1 -- ",
      "SELECT nope FROM members",
      "SELECT load_extension('x')",
    ]) {
      const got = await scratch().run(tables, sql);
      if (sql === "SELECT 1 -- ") expect(got).toMatchObject({ ok: true, total: 1 });
      else expect(got.ok, sql).toBe(false);
    }
    expect(await scratch().run(tables, "SELECT nope FROM members")).toMatchObject({
      error: expect.stringContaining("nope"),
    });
  });

  it("keeps nothing: the next question finds an empty object, and the group's own tables were never there", async () => {
    const one = scratch();
    await one.run(tables, "SELECT 1");
    // The same object again: its tables are gone, so they can be made anew.
    expect(await one.run(tables, "SELECT count(*) AS n FROM members")).toMatchObject({ ok: true, lines: [[2]] });
    expect(await one.run([], "SELECT * FROM registrations")).toMatchObject({ ok: false });
    expect(await one.run([], "SELECT * FROM members")).toMatchObject({ ok: false });
  });

  it("holds members, events and sign-ups in the group's days, and no money, email or like", async () => {
    const anon = new Client();
    const today = toLocal(new Date(), DEFAULT_TZ).date;
    const ctx = await setUpAdmin();
    const amy = await approveMember(ctx, "Amy");
    const ben = await approveMember(ctx, "Ben");
    await env.DB.prepare("UPDATE members SET approved_at = ? WHERE id = ?")
      .bind(new Date(Date.now() - 5 * 86_400_000).toISOString(), ben.id)
      .run();
    const past = await createTestEvent(ctx, { location: "North Gym" });
    await anon.call(`${amy.base}/events/${past.id}/signup`, { friends: ["Guest"] });
    await anon.call(`${ben.base}/events/${past.id}/signup`, { friends: [] });
    const at = new Date(Date.now() - 2 * 86_400_000);
    await env.DB.prepare("UPDATE events SET status = 'closed', date = ?, start_at = ?, end_at = ? WHERE id = ?")
      .bind(daysBefore(today, 2), at.toISOString(), new Date(at.getTime() + 7_200_000).toISOString(), past.id)
      .run();
    await env.DB.prepare("UPDATE registrations SET attended = 0 WHERE event_id = ? AND member_id = ?")
      .bind(past.id, ben.id)
      .run();
    const next = await createTestEvent(ctx, { location: "South Gym" });
    await anon.call(`${ben.base}/events/${next.id}/signup`, { friends: [] });
    const off = await createTestEvent(ctx, { location: "Closed Gym" });
    await env.DB.prepare("UPDATE events SET status = 'cancelled' WHERE id = ?").bind(off.id).run();

    const copy = await queryCopy(env);
    expect(copy.map((t) => [t.name, t.columns])).toEqual([
      ["members", ["id", "name", "joined_on"]],
      ["events", ["id", "date", "weekday", "start_time", "end_time", "venue", "held"]],
      ["signups", ["event_id", "member_id", "guest", "came"]],
    ]);
    // Nothing of an email anywhere in it.
    expect(JSON.stringify(copy)).not.toContain("@gmail.com");
    const ask = async (sql: string) => {
      const got = await scratch().run(copy, sql);
      if (!got.ok) throw new Error(got.error);
      return got.lines;
    };
    expect(await ask("SELECT name, joined_on FROM members WHERE name IN ('Amy','Ben') ORDER BY name")).toEqual([
      ["Amy", today],
      ["Ben", daysBefore(today, 5)],
    ]);
    expect(await ask("SELECT venue, held FROM events ORDER BY date")).toEqual([
      ["North Gym", 1],
      ["South Gym", 0],
    ]);
    // Who joined before yesterday and never played: Ben was marked absent, and his other event is still to come.
    expect(
      await ask(`SELECT m.name FROM members m WHERE m.joined_on < '${daysBefore(today, 1)}' AND m.name IN ('Amy','Ben')
        AND NOT EXISTS (SELECT 1 FROM signups s JOIN events e ON e.id = s.event_id
                        WHERE s.member_id = m.id AND s.guest = 0 AND s.came = 1 AND e.held = 1)`),
    ).toEqual([["Ben"]]);
    expect(await ask(`SELECT guest, came FROM signups WHERE event_id = ${past.id} ORDER BY guest, came`)).toEqual([
      [0, 0],
      [0, 1],
      [1, 1],
    ]);

    // A member can't ask; with no AI model, nobody can.
    expect((await anon.call(`${amy.base}/query/ask`, { text: "谁来得最多" })).status).toBeGreaterThanOrEqual(400);
    expect((await ctx.admin.call(`${ctx.base}/query/ask`, { text: "谁来得最多" })).status).toBe(400);
  });
});

describe("查数据: a question, from the model to the answer", () => {
  afterEach(() => vi.restoreAllMocks());
  /** The model answering with these in turn; `seen` gets what it was sent. */
  function model(answers: object[], seen: string[] = []) {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (_input, init) => {
      seen.push(String(init?.body));
      return Response.json({
        id: "msg_1",
        type: "message",
        role: "assistant",
        model: "m",
        content: [{ type: "text", text: JSON.stringify(answers[seen.length - 1]) }],
        stop_reason: "end_turn",
        stop_sequence: null,
        usage: { input_tokens: 500, output_tokens: 80 },
      });
    });
    return seen;
  }
  const withAi = { ...env, AZURE_FOUNDRY_API_KEY: "test-key" };

  it("runs the query, asks once more when it fails, and has it read back; the model never sees a member", async () => {
    const ctx = await setUpAdmin();
    await approveMember(ctx, "Zed");
    const sql = "SELECT name AS 姓名 FROM members WHERE name LIKE '%Zed%'";
    const seen = model([
      { can: true, cannot: "", sql: "SELECT nickname FROM members", lang: "zh-Hans" },
      { can: true, cannot: "", sql, lang: "zh-Hans" },
      { how: "列出名字里有 Zed 的成员。" },
    ]);
    expect(await askQuery(withAi, { text: "名字里有 Zed 的有几个？" })).toEqual({
      cant: "",
      answer: { how: "列出名字里有 Zed 的成员。", sql, columns: ["姓名"], lines: [["Zed"]], total: 1 },
    });
    expect(seen).toHaveLength(3);
    // The second try is told the error, which names the column; the read-back gets the query and not the question.
    expect(seen[1]).toContain("nickname");
    expect(seen[2]).toContain("LIKE '%Zed%'");
    expect(seen[2]).not.toContain("有几个");
    // No member's name or email went out, but for the word the owner typed.
    for (const body of seen) {
      expect(body).not.toContain("Jay");
      expect(body).not.toContain("@gmail.com");
    }
  });

  it("says what can't be asked, and gives up on a query that fails twice", async () => {
    await setUpAdmin();
    model([{ can: false, cannot: "费用在这里查不了。", sql: "", lang: "zh-Hans" }]);
    expect(await askQuery(withAi, { text: "谁欠钱最多" })).toEqual({ answer: null, cant: "费用在这里查不了。" });
    vi.restoreAllMocks();
    const bad = { can: true, cannot: "", sql: "SELECT amount FROM payments", lang: "zh-Hans" };
    const seen = model([bad, bad]);
    await expect(askQuery(withAi, { text: "谁来得最多" })).rejects.toMatchObject({ status: 502 });
    expect(seen).toHaveLength(2);
    // Without somewhere apart to run it, it isn't offered at all.
    await expect(askQuery({ ...withAi, SCRATCH: undefined }, { text: "谁来得最多" })).rejects.toMatchObject({
      status: 400,
    });
  });
});

/*
 * Questions with answers known beforehand, on a small group written out by hand (dataQueryGolden.ts).
 * Here each question's own query is run, which holds the tables and the counting rules in place; the
 * same questions are what a model is tried on before it, or the instructions, are changed.
 */
describe("查数据: the questions with known answers", () => {
  for (const g of GOLDEN.questions)
    it(g.question, async () => {
      const got = await scratch().run(GOLDEN.tables, g.sql);
      if (!got.ok) throw new Error(got.error);
      expect(got.total).toBe(g.total);
      if (g.lines) expect(got.lines).toEqual(g.lines);
    });
});
