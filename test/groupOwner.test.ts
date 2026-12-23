import { env } from "cloudflare:workers";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { checkPassword } from "../src/worker/auth";
import { accountFor, apply, decide, directory, suspendGroup } from "../src/worker/directory";
import type { Env } from "../src/worker/env";
import { withStore } from "../src/worker/groupDb";
import { groupEnv, mailEnv } from "../src/worker/groupEnv";
import { makeGroup } from "../src/worker/newGroup";
import { resetPassword, sendResetCode } from "../src/worker/passwordReset";

/** What a group's Owner has under /g/ in place of a website maintainer: a way back in, an address for receipts. */
const site = withStore({ ...env, RESEND_API_KEY: "key", EMAIL_FROM: "x@x.co" } as unknown as Env);
const db = directory(env);
let group: Env;
let mails: { to: string[]; text: string }[] = [];

beforeAll(async () => {
  await db.batch(["applications", "memberships", "groups", "accounts"].map((t) => db.prepare(`DELETE FROM ${t}`)));
  const a = await accountFor(db, { provider: "google", sub: "o", email: "owner@x.co", name: "O" });
  await decide(
    db,
    (await apply(db, a.id, { groupName: "g", place: "x", size: "10-30", intro: "x" })).id,
    true,
    "b@x.co",
  );
  const body = {
    name: "G",
    slug: "my-group",
    theme: "minimal-coral",
    username: "Owner",
    password: "the-first-password-1",
  };
  group = await groupEnv(site, await makeGroup(site, a, body));
});
beforeEach(async () => {
  mails = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
    mails.push(JSON.parse(String(init?.body)));
    return Response.json({});
  });
  await group.DB.prepare("DELETE FROM settings WHERE key = 'admin_reset_sent'").run();
});
afterEach(() => vi.restoreAllMocks());
const codeSent = () => /验证码是 (\d{8})/.exec(mails.at(-1)!.text)![1]!;

describe("忘记群主密码 in a group", () => {
  it("emails the Owner a code that sets a new password once", async () => {
    expect(await sendResetCode(group)).toBe("o***@x.co");
    expect(mails).toHaveLength(1);
    expect(mails[0]!.to).toEqual(["owner@x.co"]);
    await expect(sendResetCode(group)).rejects.toThrow("等一分钟");
    await resetPassword(group, codeSent(), "another-password-2");
    expect(await checkPassword(group, "the-first-password-1")).toBe(false);
    expect(await checkPassword(group, "another-password-2")).toBe(true);
    await expect(resetPassword(group, codeSent(), "third-password-3")).rejects.toThrow("失效");
  });

  it("takes five guesses, even all at once, and no old code", async () => {
    await sendResetCode(group);
    const code = codeSent();
    const wrong = code === "00000000" ? "11111111" : "00000000";
    const guesses = await Promise.allSettled(
      Array.from({ length: 8 }, () => resetPassword(group, wrong, "x-password-4")),
    );
    expect(guesses.filter((g) => String((g as PromiseRejectedResult).reason).includes("不对"))).toHaveLength(5);
    await expect(resetPassword(group, code, "x-password-4")).rejects.toThrow("失效");
    await group.DB.prepare("DELETE FROM settings WHERE key = 'admin_reset_sent'").run();
    await sendResetCode(group);
    await group.DB.prepare("UPDATE settings SET value = '2020-01-01' WHERE key = 'admin_reset_until'").run();
    await expect(resetPassword(group, codeSent(), "x-password-4")).rejects.toThrow("失效");
    expect(await checkPassword(group, "another-password-2")).toBe(true);
  });

  it("is only for groups under /g/", async () => {
    await expect(sendResetCode(site)).rejects.toThrow("找不到");
    await expect(resetPassword(site, "1", "x-password-4")).rejects.toThrow("找不到");
  });
});

describe("a forwarded receipt", () => {
  it("goes to the group its address names, or to the website's own", async () => {
    const to = async (address: string) => (await mailEnv(site, address))?.GROUP?.slug;
    expect(await to("venmo+my-group@x.co")).toBe("my-group");
    expect(await to("Venmo+MY-GROUP@x.co")).toBe("my-group");
    expect((await mailEnv(site, "venmo@x.co"))?.GROUP).toBeUndefined();
    expect(await mailEnv(site, "venmo@x.co")).not.toBeNull();
    expect(await mailEnv(site, "venmo+nobody@x.co")).toBeNull();
    expect(await mailEnv(site, "venmo+@x.co")).toBeNull();
    await suspendGroup(db, "my-group", true);
    expect(await mailEnv(site, "venmo+my-group@x.co")).toBeNull();
    await suspendGroup(db, "my-group", false);
    // A website of its own has no groups to look among.
    const alone = { ...site, DIRECTORY: undefined } as Env;
    expect(await mailEnv(alone, "venmo+my-group@x.co")).toBe(alone);
  });
});
