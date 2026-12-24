import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { accountFor, apply, createGroup, decide, directory } from "../src/worker/directory";
import type { Env } from "../src/worker/env";
import worker from "../src/worker/index";
import { sha256 } from "../src/worker/lib/crypto";

/** 管理 PIN: what is dangerous in 管理 asks for it, once in a quarter of an hour (src/worker/managePin.ts). */
const ORIGIN = "https://jaysbadminton.test";
const site = {
  ...env,
  SITE_ORIGIN: ORIGIN,
  SUPER_ADMIN_EMAIL: "boss@example.com",
  RESEND_API_KEY: "re_test",
  EMAIL_FROM: "x@x.co",
} as Env;
const db = directory(env);

/** Signed in, and nothing more: no PIN given. `browser` tells one sign-in of an account from another. */
async function signIn(email: string, browser = "a") {
  const raw = `pin-${browser}-${email}`;
  await env.DB.prepare(
    "INSERT OR REPLACE INTO member_sessions (id_hash, google_sub, email, expires_at) VALUES (?, ?, ?, '2099-01-01')",
  )
    .bind(await sha256(raw), `sub-${email}`, email)
    .run();
  return async (path: string, body?: unknown) => {
    const work: Promise<unknown>[] = [];
    const res = await worker.fetch(
      new Request(`${ORIGIN}/api/groups${path}`, {
        method: body === undefined ? "GET" : "POST",
        headers: { Cookie: `jb_member=${raw}`, Origin: ORIGIN, "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
      site as unknown as typeof env,
      { waitUntil: (p: Promise<unknown>) => void work.push(p) } as unknown as ExecutionContext,
    );
    await Promise.all(work);
    return { status: res.status, data: (await res.json()) as any };
  };
}

let mails: { to: string[]; subject: string; text: string }[] = [];
beforeEach(async () => {
  mails = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    if (String(input) !== "https://api.resend.com/emails") throw new Error(`unexpected fetch ${String(input)}`);
    mails.push(JSON.parse(String(init?.body)));
    return Response.json({ id: "1" });
  });
  await db.batch(
    [
      "manage_confirmed",
      "manage_pins",
      "manage_log",
      "reviewers",
      "applications",
      "memberships",
      "groups",
      "accounts",
    ].map((t) => db.prepare(`DELETE FROM ${t}`)),
  );
  const a = await accountFor(db, { provider: "google", sub: "o", email: "owner@x.co", name: "o" });
  await decide(db, (await apply(db, a.id, { groupName: "g", place: "x", size: "10-30", intro: "x" })).id, true, "b");
  await createGroup(db, a.id, { name: "North", slug: "north", theme: "minimal-coral" });
});
afterEach(() => vi.restoreAllMocks());

const codeSent = () => /验证码是 (\d{8})/.exec(mails.at(-1)!.text)![1]!;
/** Sets the PIN on this browser with a code from the email. */
async function setPin(as: Awaited<ReturnType<typeof signIn>>, pin: string) {
  expect((await as("/pin/code", {})).status).toBe(200);
  expect((await as("/pin/set", { code: codeSent(), pin })).status).toBe(200);
}

describe("管理 PIN", () => {
  it("is asked for by what is dangerous, and not by the rest", async () => {
    const boss = await signIn("boss@example.com");
    expect((await boss("/pin")).data).toEqual({ set: false, confirmed: false, minutes: 15 });
    // Stopping a group, naming someone, 全站设置 and one group's limit: none without it.
    for (const [path, body] of [
      ["/all/north/stop", { reason: "x" }],
      ["/reviewers/add", { email: "lily@example.com" }],
      ["/settings", { cap: 20 }],
      ["/all/north/ai-cap", { cap: 5 }],
    ] as const) {
      const r = await boss(path, body);
      expect(r.status).toBe(400);
      expect(r.data.error.code).toBe("pin_needed");
    }
    expect(await db.prepare("SELECT suspended_at FROM groups WHERE slug = 'north'").first("suspended_at")).toBeNull();
    expect((await boss("/all/north")).status).toBe(200);
    // Reading, and deciding applications, go on as before.
    expect((await boss("/all")).status).toBe(200);
    expect((await boss("/applications")).status).toBe(200);
    expect((await boss("/log")).status).toBe(200);
  });

  it("is set with a code sent to one's own address, and then holds for this browser", async () => {
    const boss = await signIn("boss@example.com");
    expect((await boss("/pin/code", {})).data).toEqual({ sentTo: "b***@example.com" });
    expect(mails).toHaveLength(1);
    expect(mails[0]!.to).toEqual(["boss@example.com"]);
    // A second code at once is refused; a wrong code, and a PIN that is not six digits, set nothing.
    expect((await boss("/pin/code", {})).status).toBe(429);
    expect((await boss("/pin/set", { code: "00000000", pin: "135790" })).data.error.message).toBe("验证码不对");
    expect((await boss("/pin/set", { code: codeSent(), pin: "1357" })).status).toBe(400);
    expect((await boss("/pin")).data.set).toBe(false);
    expect((await boss("/pin/set", { code: codeSent(), pin: "135790" })).status).toBe(200);
    expect((await boss("/pin")).data).toMatchObject({ set: true, confirmed: true });
    // The code is good once.
    expect((await boss("/pin/set", { code: codeSent(), pin: "246802" })).status).toBe(400);
    expect((await boss("/all/north/stop", { reason: "三个月没有活动" })).status).toBe(200);
    expect((await boss("/log")).data.map((l: any) => l.what)).toEqual(expect.arrayContaining(["pin", "stop"]));
  });

  it("is asked again on another browser, and after a quarter of an hour", async () => {
    const boss = await signIn("boss@example.com");
    await setPin(boss, "135790");
    const phone = await signIn("boss@example.com", "phone");
    const r = await phone("/settings", { cap: 20 });
    expect(r.status).toBe(401);
    expect(r.data.error.code).toBe("pin_required");
    expect((await phone("/pin/confirm", { pin: "000000" })).data.error.message).toBe("管理 PIN 不对");
    expect((await phone("/pin/confirm", { pin: "135790" })).status).toBe(200);
    expect((await phone("/settings", { cap: 20 })).status).toBe(200);
    // Sixteen minutes on.
    await db
      .prepare("UPDATE manage_confirmed SET until = ?")
      .bind(new Date(Date.now() - 60_000).toISOString())
      .run();
    expect((await boss("/settings", { cap: 21 })).data.error.code).toBe("pin_required");
    expect((await boss("/pin")).data).toMatchObject({ set: true, confirmed: false });
  });

  it("locks after five wrong ones in a row, and a code by email sets a new one", async () => {
    const boss = await signIn("boss@example.com");
    await setPin(boss, "135790");
    await db.prepare("DELETE FROM manage_confirmed").run();
    for (let i = 0; i < 5; i++) expect((await boss("/pin/confirm", { pin: "111111" })).status).toBe(401);
    // Now even the right one is refused.
    expect((await boss("/pin/confirm", { pin: "135790" })).status).toBe(429);
    await db.prepare("UPDATE manage_pins SET code_sent = NULL").run();
    await setPin(boss, "246802");
    expect((await boss("/pin")).data).toMatchObject({ set: true, confirmed: true });
    // The new one counts everywhere: another browser that had given the old one gives the new one.
    const phone = await signIn("boss@example.com", "phone");
    expect((await phone("/pin/confirm", { pin: "135790" })).status).toBe(401);
    expect((await phone("/pin/confirm", { pin: "246802" })).status).toBe(200);
  });

  it("is each person's own, and only of those who run the website", async () => {
    const boss = await signIn("boss@example.com");
    await setPin(boss, "135790");
    expect((await boss("/reviewers/add", { email: "ann@example.com", role: "admin" })).status).toBe(200);
    expect((await boss("/reviewers/add", { email: "lily@example.com" })).status).toBe(200);
    const ann = await signIn("ann@example.com");
    // A 网站管理员 has none yet, and the 超级管理员's is not theirs.
    expect((await ann("/all/north/stop", { reason: "x" })).data.error.code).toBe("pin_needed");
    expect((await ann("/pin/confirm", { pin: "135790" })).data.error.code).toBe("pin_needed");
    await setPin(ann, "112233");
    expect(mails.at(-1)!.to).toEqual(["ann@example.com"]);
    expect((await ann("/all/north/stop", { reason: "x" })).status).toBe(200);
    // No longer a 网站管理员, theirs is gone: named again, they set a new one.
    expect((await boss("/reviewers/remove", { email: "ann@example.com" })).status).toBe(200);
    expect(await db.prepare("SELECT count(*) AS n FROM manage_pins WHERE email = 'ann@example.com'").first("n")).toBe(
      0,
    );
    expect((await ann("/pin")).status).toBe(403);
    // A 审核员 does nothing that needs one, and has none; nor anyone else.
    const lily = await signIn("lily@example.com");
    expect((await lily("/pin")).status).toBe(403);
    expect((await lily("/pin/code", {})).status).toBe(403);
    expect((await (await signIn("kevin@example.com"))("/pin/code", {})).status).toBe(403);
    expect(mails.every((m) => m.to[0] !== "lily@example.com")).toBe(true);
  });
});
