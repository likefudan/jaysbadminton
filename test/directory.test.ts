import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import {
  accountFor,
  applications,
  apply,
  createGroup,
  decide,
  directory,
  forgetAccount,
  type GroupMember,
  groupBySlug,
  groupsOf,
  noteMembers,
  slugFree,
  slugProblem,
} from "../src/worker/directory";

const db = directory(env);
beforeEach(async () => {
  await db.batch(["applications", "memberships", "groups", "accounts"].map((t) => db.prepare(`DELETE FROM ${t}`)));
});

const who = (name: string) => ({ provider: "google", sub: `sub-${name}`, email: `${name}@Example.com`, name }) as const;
const account = (name: string) => accountFor(db, who(name));
const BY = "boss@example.com";
const FORM = { groupName: " Sunnyvale  周末羽毛球 ", place: "Sunnyvale", size: "10-30", intro: "每周六下午" };
const GROUP = { name: "Sunnyvale 周末羽毛球", slug: "sv-weekend", theme: "court-coral" };
const approved = async (name: string) => {
  const a = await account(name);
  await decide(db, (await apply(db, a.id, FORM)).id, true, BY);
  return a;
};

describe("the directory of all groups", () => {
  it("knows an account by its provider's number, and follows its email and name", async () => {
    const a = await account("kevin");
    expect(a.email).toBe("kevin@example.com");
    const again = await accountFor(db, { provider: "google", sub: "sub-kevin", email: "new@example.com", name: "K" });
    expect(again).toEqual({ ...a, email: "new@example.com", name: "K" });
    const apple = await accountFor(db, { provider: "apple", sub: "sub-kevin", email: "new@example.com", name: "K" });
    expect(apple.id).not.toBe(a.id);
  });

  it("takes one application at a time, and lists it with who applied", async () => {
    const a = await account("kevin");
    expect((await apply(db, a.id, FORM)).group_name).toBe("Sunnyvale 周末羽毛球");
    await expect(apply(db, a.id, FORM)).rejects.toThrow("你已经有一个建群申请了");
    const [waiting] = await applications(db, "pending");
    expect(waiting).toMatchObject({ name: "kevin", email: "kevin@example.com", size: "10-30" });
    await decide(db, waiting!.id, false, BY);
    await expect(decide(db, waiting!.id, true, BY)).rejects.toThrow("已经处理过了");
    expect(await applications(db, "pending")).toEqual([]);
    expect(await applications(db, "rejected")).toHaveLength(1);
    await apply(db, a.id, FORM); // refused once, may try again
  });

  it.each([
    [{ groupName: " " }, "请填写群名称"],
    [{ groupName: "群".repeat(31) }, "群名称最多 30 个字"],
    [{ place: "" }, "请填写在哪里打球"],
    [{ intro: 5 }, "请介绍一下你的群"],
    [{ size: "2" }, "请选择大概多少人"],
  ])("refuses the application %j", async (part, message) => {
    const a = await account("kevin");
    await expect(apply(db, a.id, { ...FORM, ...part })).rejects.toThrow(message);
  });

  it("lets an approved account make one group, as its Owner", async () => {
    const a = await account("kevin");
    await expect(createGroup(db, a.id, GROUP)).rejects.toThrow("要先申请并通过审核");
    const { id } = await apply(db, a.id, FORM);
    await expect(createGroup(db, a.id, GROUP)).rejects.toThrow("要先申请并通过审核");
    await decide(db, id, true, BY);
    await expect(apply(db, a.id, FORM)).rejects.toThrow("你已经有一个建群申请了");
    const g = await createGroup(db, a.id, GROUP);
    expect(await groupBySlug(db, "sv-weekend")).toEqual(g);
    expect(await groupsOf(db, a.id)).toEqual([{ ...g, role: "owner", pending: 0, has_left: 0 }]);
    await expect(createGroup(db, a.id, { ...GROUP, slug: "second" })).rejects.toThrow("要先申请并通过审核");
    expect(await groupBySlug(db, "second")).toBeNull();
    expect((await applications(db, "approved"))[0]).toMatchObject({ group_id: g.id });
  });

  it("makes one group even when asked twice at once", async () => {
    const a = await approved("kevin");
    const tries = await Promise.allSettled(["one-a", "one-b"].map((slug) => createGroup(db, a.id, { ...GROUP, slug })));
    expect(tries.map((t) => t.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(await groupsOf(db, a.id)).toHaveLength(1);
  });

  it("keeps the approval when the address is taken", async () => {
    await createGroup(db, (await approved("kevin")).id, GROUP);
    const b = await approved("vivian");
    expect(await slugFree(db, "sv-weekend")).toBe(false);
    await expect(createGroup(db, b.id, GROUP)).rejects.toThrow("这个群号已经有人用了");
    expect((await createGroup(db, b.id, { ...GROUP, slug: "early-birds" })).owner_id).toBe(b.id);
  });

  it("checks a group's address", () => {
    for (const ok of ["sv-weekend", "abcd", "a1b2", "sv-2", "x".repeat(30)]) expect(slugProblem(ok), ok).toBeNull();
    for (const bad of [
      "abc",
      "x".repeat(31),
      "-abc",
      "abc-",
      "a--b",
      "Abcd",
      "a_bc",
      "a.bc",
      "群abc",
      "1abc",
      "2026",
      "ab😀cd",
      "",
      "admin",
      "sbbc",
    ])
      expect(slugProblem(bad), bad).not.toBeNull();
  });

  it("follows who is in a group, and forgets an account but not the group it owned", async () => {
    const kevin = await approved("kevin");
    const g = await createGroup(db, kevin.id, GROUP);
    const lily = await account("lily");
    const now = (members: Partial<GroupMember>[]) =>
      noteMembers(db, g.id, {
        name: "新名字",
        theme: "court-blue",
        members: [{ ...who("kevin"), role: "owner", pending: 0 }, ...(members as GroupMember[])],
      });
    await now([{ ...who("lily"), role: "member", pending: 1 }]);
    expect(await groupsOf(db, lily.id)).toMatchObject([{ slug: "sv-weekend", role: "member", pending: 1 }]);
    await now([
      { ...who("lily"), role: "admin", pending: 0 },
      { ...who("newcomer"), role: "member", pending: 0 },
    ]);
    expect(await groupsOf(db, lily.id)).toMatchObject([{ role: "admin", pending: 0, has_left: 0 }]);
    // 退群: listed as having left until the group lets go of them, and back as before when they rejoin.
    await now([
      { ...who("lily"), role: "member", pending: 0, left: 1 },
      { ...who("newcomer"), role: "member", pending: 0 },
    ]);
    expect(await groupsOf(db, lily.id)).toMatchObject([{ role: "member", has_left: 1 }]);
    await now([
      { ...who("lily"), role: "admin", pending: 0 },
      { ...who("newcomer"), role: "member", pending: 0 },
    ]);
    expect(await groupsOf(db, lily.id)).toMatchObject([{ role: "admin", has_left: 0 }]);
    expect(await groupBySlug(db, "sv-weekend")).toMatchObject({
      name: "新名字",
      theme: "court-blue",
      owner_id: kevin.id,
    });
    await now([]);
    expect(await groupsOf(db, lily.id)).toEqual([]);
    // In no group and never applied for one: nothing is kept of them.
    const { results } = await db.prepare("SELECT name FROM accounts").all();
    expect(results).toEqual([{ name: "kevin" }]);

    await forgetAccount(db, kevin.id);
    expect(await groupBySlug(db, "sv-weekend")).toMatchObject({ owner_id: null });
    expect(await applications(db, "approved")).toEqual([]);
    expect(await groupsOf(db, kevin.id)).toEqual([]);
  });

  it("forgets the colours people had picked for their groups (Ke Li 2026-12-28)", async () => {
    const kevin = await approved("kevin");
    const g = await createGroup(db, kevin.id, GROUP);
    await db.prepare("UPDATE memberships SET color = 'teal'").run();
    const [sql] = Object.values(
      import.meta.glob("../migrations-directory/0029_*.sql", { query: "?raw", import: "default", eager: true }),
    ) as string[];
    await db
      .prepare(
        sql!
          .replace(/^--.*$/gm, "")
          .trim()
          .replace(/;$/, ""),
      )
      .run();
    expect(await db.prepare("SELECT account_id, group_id, color FROM memberships").all()).toMatchObject({
      results: [{ account_id: kevin.id, group_id: g.id, color: null }],
    });
  });
});
