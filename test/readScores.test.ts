import { env } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_TZ, toLocal } from "../src/shared/time";
import worker from "../src/worker/index";
import { aiDaily } from "../src/worker/ai";
import { toReadMatches, toReadSheet } from "../src/worker/readScores";
import type { TMatch } from "../src/shared/types";
import { approveMember, Client, createTestEvent, setUpAdmin, signedAs } from "./helpers";

const anon = new Client();
const ORIGIN = "https://test.example";
const HOUR = 3600_000;
const image = btoa(String.fromCharCode(0xff, 0xd8, 0xff, 0xe0, 1, 2, 3));

const post = async (asked: string, body: unknown) => {
  const { path, cookie } = await signedAs(asked);
  const res = await worker.fetch(
    new Request(`${ORIGIN}${path}`, {
      method: "POST",
      headers: { Cookie: cookie, Origin: ORIGIN, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
    { ...env, AZURE_FOUNDRY_API_KEY: "test-key" },
    {} as ExecutionContext,
  );
  return { status: res.status, data: (await res.json()) as any };
};
/** The model answering with `matches`; `seen` gets what it was sent. */
function model(matches: object[], seen: string[] = []) {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_input, init) => {
    seen.push(String(init?.body));
    return Response.json({
      id: "msg_1",
      type: "message",
      role: "assistant",
      model: "m",
      content: [{ type: "text", text: JSON.stringify({ matches }) }],
      stop_reason: "end_turn",
      stop_sequence: null,
      usage: { input_tokens: 500, output_tokens: 80 },
    });
  });
  return seen;
}
afterEach(() => vi.restoreAllMocks());

const p = (player: number | null, written = "x", uncertain = false) => ({ player, written, uncertain });
const g = (a: number, b: number, uncertain = false) => ({ a, b, uncertain });
const people = ["Amy", "Leo", "Cat"].map((name) => ({ id: name.toUpperCase(), name }));

describe("AI 记比分: what the model says, made into a form", () => {
  it("puts the recorder's side first, with their points first", () => {
    const [m] = toReadMatches(
      [{ side_a: [p(3, "小李", true), p(4)], side_b: [p(1), p(2)], games: [g(15, 21)] }],
      people,
    );
    expect(m).toEqual({
      doubles: true,
      partner: { id: "AMY", name: "Amy", said: "x", unsure: false },
      opponents: [
        { id: "LEO", name: "Leo", said: "小李", unsure: true },
        { id: "CAT", name: "Cat", said: "x", unsure: false },
      ],
      games: [[21, 15]],
      unsure: [],
    });
  });

  it("leaves out others' matches, seats nobody twice, and makes a stranger a 路人 to check", () => {
    expect(toReadMatches([{ side_a: [p(2)], side_b: [p(3)], games: [g(21, 1)] }], people)).toEqual([]);
    const [m] = toReadMatches([{ side_a: [p(1), p(2)], side_b: [p(2), p(null, "阿杰")], games: [] }], people);
    expect(m!.opponents).toEqual([null, { id: null, name: "阿杰", said: "阿杰", unsure: true }]);
    // A number that is on no list is nobody.
    expect(toReadMatches([{ side_a: [p(1)], side_b: [p(99)], games: [] }], people)[0]!.opponents).toEqual([null]);
  });

  it("seats whoever told it, when the model left them out, on the side short of a player", () => {
    const raw = [{ side_a: [p(2)], side_b: [p(3), p(4)], games: [g(15, 21)] }];
    expect(toReadMatches(raw, people)).toEqual([]);
    const [m] = toReadMatches(raw, people, true);
    expect([m!.partner!.id, m!.opponents.map((o) => o!.id), m!.games]).toEqual(["AMY", ["LEO", "CAT"], [[15, 21]]]);
    // Two sides of the same size are a match of others.
    expect(toReadMatches([{ side_a: [p(2)], side_b: [p(3)], games: [] }], people, true)).toEqual([]);
  });

  it("keeps only games that can be, and marks a guess or a tie to be checked", () => {
    const games = [g(21, 15, true), g(200, 1), g(20, 20), g(21, 3), g(21, 4)];
    const [m] = toReadMatches([{ side_a: [p(1)], side_b: [p(2)], games }], people);
    expect(m!.games).toEqual([
      [21, 15],
      [20, 20],
      [21, 3],
    ]);
    expect(m!.unsure).toEqual([0, 1]);
    expect(toReadMatches([null, {}, { side_a: "x" }], people)).toEqual([]);
  });

  it("finds a sheet's matches in the draw, either way round, each once", () => {
    const sides = [11, 12, 13].map((id) => ({ id, names: [`${id}`], mine: false }));
    const open = [
      { id: 1, a: 11, b: 12 },
      { id: 2, a: 11, b: 13 },
    ] as TMatch[];
    const row = (team_a: number | null, team_b: number | null, games: object[], uncertain = false) => ({
      team_a,
      team_b,
      uncertain,
      games,
    });
    const read = toReadSheet(
      [
        row(2, 1, [g(21, 15)]),
        row(1, 2, [g(21, 3)]), // the same match again
        row(1, 3, [g(21, 20)]), // can't end like that
        row(2, 3, [g(21, 5)]), // already has a score
        row(null, 3, [g(21, 5)]),
      ],
      { sides },
      open,
      "1x21",
    );
    expect(read).toEqual({
      matches: [
        { id: 1, games: [[15, 21]], unsure: [] },
        { id: 2, games: [[21, 20]], unsure: [0] },
      ],
      left: 3,
    });
  });
});

describe("AI 记比分: the API", () => {
  async function evening() {
    const ctx = await setUpAdmin();
    await ctx.admin.call(`${ctx.base}/settings`, { scoresOn: true });
    const e = await createTestEvent(ctx);
    const [amy, bob, eve] = [
      await approveMember(ctx, "Amy"),
      await approveMember(ctx, "Bob"),
      await approveMember(ctx, "Eve"),
    ];
    for (const m of [amy, bob]) await anon.call(`${m.base}/events/${e.id}/signup`, { friends: [] });
    const end = Date.now() - HOUR;
    await env.DB.prepare("UPDATE events SET status = 'closed', date = ?, start_at = ?, end_at = ? WHERE id = ?")
      .bind(toLocal(new Date(), DEFAULT_TZ).date, new Date(end - HOUR).toISOString(), new Date(end).toISOString(), e.id)
      .run();
    return { ctx, amy, bob, eve, url: (m: { base: string }) => `${m.base}/events/${e.id}/scores/read`, e };
  }

  it("reads a sentence with the names of who played, saves nothing, and counts apart from the photos", async () => {
    const { amy, eve, url, e } = await evening();
    const seen = model([{ side_a: [p(1)], side_b: [p(2, "Bob")], games: [g(21, 15)] }]);
    const r = await post(url(amy), { text: "我 21 比 15 赢了 Bob" });
    expect(r.status).toBe(200);
    expect(r.data.matches[0]).toMatchObject({ doubles: false, opponents: [{ name: "Bob" }], games: [[21, 15]] });
    expect(seen[0]).toContain("1. Amy\\n2. Bob");
    expect(seen[0]).not.toContain("Eve");
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM matches").first<{ n: number }>())!.n).toBe(0);
    expect(await env.DB.prepare("SELECT use, event_id FROM ai_usage").all()).toMatchObject({
      results: [{ use: "scores", event_id: e.id }],
    });
    expect((await aiDaily(env, new Date(), "scores")).used).toBe(1);
    expect((await aiDaily(env)).used).toBe(0);
    // Only who played may ask, and nothing reaches the model for the rest.
    expect((await post(url(eve), { text: "hi" })).status).toBe(400);
    expect((await post(url(amy), { text: " " })).status).toBe(400);
    expect((await post(url(amy), { text: "x".repeat(501) })).status).toBe(400);
    expect((await post(url(amy), { image: "eA==" })).status).toBe(400);
    expect(seen).toHaveLength(1);
  });

  it("takes a photo, and refuses once the day is used up", async () => {
    const { ctx, amy, url } = await evening();
    const seen = model([]);
    expect((await post(url(amy), { image })).data).toEqual({ matches: [] });
    expect(seen[0]).toContain("image/jpeg");
    await ctx.admin.call(`${ctx.base}/settings`, { aiDailyCap: 1 });
    const no = await post(url(amy), { image });
    expect(no.status).toBe(400);
    expect(no.data.error.message).toContain("AI 记比分已经用完");
  });

  it("a 比赛's sheet is read for whoever runs it only", async () => {
    const ctx = await setUpAdmin();
    const e = await createTestEvent(ctx, { kind: "MS", scoring: "1x21" });
    const all = [];
    for (const n of ["Ann", "Bob", "Cat"]) {
      const m = await approveMember(ctx, n);
      all.push(m);
      await anon.call(`${m.base}/events/${e.id}/signup`, { friends: [] });
    }
    const [ann, bob] = all as [(typeof all)[0], (typeof all)[0]];
    await env.DB.prepare("UPDATE members SET is_owner = 0").run();
    await env.DB.prepare("UPDATE members SET is_owner = 1 WHERE id = ?").bind(ann!.id).run();
    await env.DB.prepare("UPDATE events SET status = 'closed' WHERE id = ?").bind(e.id).run();
    const at = `${ann!.base}/events/${e.id}`;
    const seen = model([]);
    expect((await post(`${at}/matches/read`, { image })).data.error.message).toBe("还没有抽签");
    await anon.call(`${at}/list`, {});
    await anon.call(`${at}/draw`, { format: "rr" });
    expect((await post(`${bob!.base}/events/${e.id}/matches/read`, { image })).status).toBe(400);
    expect(seen).toHaveLength(0);
    const tn = (await anon.call(at)).data.event.tournament;
    const nth = (name: string) => tn.sides.findIndex((s: any) => s.names[0] === name) + 1;
    model([{ team_a: nth("Bob"), team_b: nth("Ann"), uncertain: false, games: [g(21, 9)] }]);
    const { data } = await post(`${at}/matches/read`, { image });
    expect(data.left).toBe(0);
    const m = tn.rounds.flat().find((x: any) => x.id === data.matches[0].id);
    const bobIsA = tn.sides.find((s: any) => s.id === m.a).names[0] === "Bob";
    expect(data.matches[0].games).toEqual([bobIsA ? [21, 9] : [9, 21]]);
    // As the page sends it.
    expect((await anon.call(`${at}/matches/${m.id}/score`, { games: data.matches[0].games })).status).toBe(200);
  });
});
