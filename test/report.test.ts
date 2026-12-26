import { env } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MAINTAINER_CONTACT } from "../src/shared/contact";
import type { Env } from "../src/worker/env";
import { eraseMember } from "../src/worker/erase";
import type { MemberRow } from "../src/worker/members";
import { REPORTS_A_DAY, report, reportKey } from "../src/worker/report";
import { approveMember, setUpAdmin } from "./helpers";

/** 举报: an email to the Owner and the site maintainer, nothing of it kept (src/worker/report.ts). */
const mailEnv = { ...env, RESEND_API_KEY: "re_test", EMAIL_FROM: "site@example.com" } as unknown as Env;
const member = (id: string) => env.DB.prepare("SELECT * FROM members WHERE id = ?").bind(id).first<MemberRow>();
const kept = (id: string) =>
  env.DB.prepare("SELECT value FROM settings WHERE key = ?").bind(reportKey(id)).first<string>("value");

async function people() {
  const ctx = await setUpAdmin();
  const alice = await approveMember(ctx, "Alice");
  const owen = await approveMember(ctx, "Owen");
  await env.DB.batch([
    env.DB.prepare("UPDATE members SET is_owner = 0"),
    env.DB.prepare("UPDATE members SET is_owner = 1, google_email = 'owen@example.com' WHERE id = ?").bind(owen.id),
  ]);
  return { alice: (await member(alice.id))!, owen: (await member(owen.id))! };
}
type Sent = { to: string[]; text: string };
const mailed = () => vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({ id: "e" }));
const sentTo = (spy: ReturnType<typeof mailed>): Sent[] =>
  spy.mock.calls.map(([, init]) => JSON.parse((init as RequestInit).body as string) as Sent);

describe("举报", () => {
  afterEach(() => vi.restoreAllMocks());

  it("goes to the Owner and the maintainer with who said it and what, and keeps only a count", async () => {
    const { alice } = await people();
    const spy = mailed();
    await report(mailEnv, alice, "member", "  有人的头像不合适  ");
    const mails = sentTo(spy);
    expect(mails.flatMap((m) => m.to).sort()).toEqual([MAINTAINER_CONTACT, "owen@example.com"].sort());
    expect(mails[0]!.text).toContain("Alice");
    expect(mails[0]!.text).toContain("有人的头像不合适");
    expect(await kept(alice.id)).toMatch(/^\d{4}-\d\d-\d\d:1$/);
    // The group's record, which its staff read, doesn't say who reported.
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM group_audit WHERE detail LIKE '%举报%'").first("n")).toBe(0);
    // Deleted with the member.
    await eraseMember(env as unknown as Env, alice);
    expect(await kept(alice.id)).toBeNull();
  });

  it("about the group or its Owner goes to the maintainer alone, as does the Owner's own report", async () => {
    const { alice, owen } = await people();
    const spy = mailed();
    await report(mailEnv, alice, "group", "群主乱收费");
    await report(mailEnv, owen, "member", "有人冒名");
    expect(sentTo(spy).map((m) => m.to)).toEqual([[MAINTAINER_CONTACT], [MAINTAINER_CONTACT]]);
  });

  it("refuses an empty or unknown one, more than a day's worth, and says so when no email went out", async () => {
    const { alice, owen } = await people();
    const spy = mailed();
    await expect(report(mailEnv, alice, "member", " ")).rejects.toThrow("请写下哪里不合适");
    await expect(report(mailEnv, alice, "nothing", "x")).rejects.toThrow("请选择举报的是什么");
    await expect(report(mailEnv, alice, "other", "x".repeat(501))).rejects.toThrow("不要超过");
    expect(spy).not.toHaveBeenCalled();
    for (let i = 0; i < REPORTS_A_DAY; i++) await report(mailEnv, alice, "other", "又一次");
    await expect(report(mailEnv, alice, "other", "再一次")).rejects.toThrow("次数已满");
    // No email set up on this website: not a report that looks sent.
    await expect(report(env as unknown as Env, owen, "other", "x")).rejects.toThrow("没有发出去");
  });
});
