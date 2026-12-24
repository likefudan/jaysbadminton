import { sendEmail, site } from "./approvalEmail";
import { directory, type Group, reviewers } from "./directory";
import { now, setSetting } from "./db";
import type { Env } from "./env";
import { groupDb } from "./groupDb";
import { forgetGroup } from "./knownGroups";
import { badRequest } from "./http";
import { superAdmin } from "./manage";

/*
 * 改群名 (Ke Li 2026-12-24): a group on the website of all groups may change its name, and the new one is
 * reviewed like the first was. Until someone above the groups says yes the group keeps the name it has.
 * Its 群号 and its number never change. One new name waits per group: asking again replaces it, and
 * asking for the name it has takes the request back.
 */

export type Rename = {
  id: number;
  group_id: string;
  old_name: string;
  new_name: string;
  asked_by: string;
  asked_email: string | null;
  asked_at: string;
  status: "pending" | "approved" | "rejected";
  decided_at: string | null;
  decided_by: string | null;
  decision_note: string | null;
};
/** One waiting, with its group. */
export type WaitingRename = Rename & { slug: string; number: number | null };

const waitingOf = (db: D1Database, groupId: string) =>
  db.prepare("SELECT * FROM renames WHERE group_id = ? AND status = 'pending'").bind(groupId).first<Rename>();

export async function waitingRenames(db: D1Database): Promise<WaitingRename[]> {
  const { results } = await db
    .prepare(
      `SELECT r.*, g.slug, g.number FROM renames r JOIN groups g ON g.id = r.group_id
       WHERE r.status = 'pending' ORDER BY r.asked_at LIMIT 200`,
    )
    .all<WaitingRename>();
  return results;
}

/** What a group's own code can do about its name (env.RENAMES, groupEnv.ts): it has no directory itself. */
export function renamesOf(env: Env, group: Pick<Group, "id" | "slug">): NonNullable<Env["RENAMES"]> {
  const db = directory(env);
  return {
    waiting: async () => (await waitingOf(db, group.id))?.new_name ?? null,
    async ask(oldName, newName, by) {
      const gone = db.prepare("DELETE FROM renames WHERE group_id = ? AND status = 'pending'").bind(group.id);
      if (newName === oldName) {
        await gone.run();
        return null;
      }
      const [, made] = await db.batch([
        gone,
        db
          .prepare(
            "INSERT INTO renames (group_id, old_name, new_name, asked_by, asked_email, asked_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id",
          )
          .bind(group.id, oldName, newName, by.name, by.email, now()),
      ]);
      const id = (made!.results[0] as { id: number }).id;
      // To everyone who can decide it but who asked.
      return async () => {
        const all = new Set([superAdmin(env), ...(await reviewers(db))]);
        if (by.email) all.delete(by.email.toLowerCase());
        const text = `「${oldName}」（群号 ${group.slug}）的 ${by.name} 申请改群名：\n\n现在的名字：${oldName}\n新名字：${newName}\n\n通过之前，这个群还用现在的名字。去审核：\n${site(env, "/groups/manage/applications")}`;
        await Promise.all(
          [...all].map(
            (to, i) =>
              to &&
              sendEmail(env, {
                to,
                subject: `改群名申请：${oldName} → ${newName}`,
                text,
                key: `group-rename/${id}/${i}`,
              }),
          ),
        );
      };
    },
  };
}

/**
 * Says yes or no to a new name. A yes puts it where the group's pages read it (its own settings) and in
 * the directory, which Rally and 管理 read. `env` is the website's own.
 */
export async function decideRename(
  env: Env,
  id: number,
  yes: boolean,
  by: string,
  note: string | null,
): Promise<WaitingRename> {
  const db = directory(env);
  const r = await db
    .prepare(
      `UPDATE renames SET status = ?, decided_at = ?, decided_by = ?, decision_note = ? WHERE id = ? AND status = 'pending'
       RETURNING *`,
    )
    .bind(yes ? "approved" : "rejected", now(), by, note, id)
    .first<Rename>();
  if (!r) throw badRequest("这个改名申请已经处理过了，或者群主又改了，请刷新页面");
  const g = await db.prepare("SELECT slug, number, old_host FROM groups WHERE id = ?").bind(r.group_id).first<{
    slug: string;
    number: number | null;
    old_host: string | null;
  }>();
  if (yes) {
    await setSetting(groupDb(env.GROUPS!, r.group_id), "site_title", r.new_name).run();
    await db.prepare("UPDATE groups SET name = ? WHERE id = ?").bind(r.new_name, r.group_id).run();
    if (g) forgetGroup(g);
  }
  return { ...r, slug: g?.slug ?? "", number: g?.number ?? null };
}

/** Tells who asked, where they have an address. */
export async function tellAsker(env: Env, r: WaitingRename): Promise<void> {
  if (!r.asked_email) return;
  const yes = r.status === "approved";
  const text = yes
    ? `你们群的新名字「${r.new_name}」审核通过了，现在起各处都显示新名字。群号（${r.slug}）和编号不变。\n\n${site(env, `/g/${r.slug}`)}`
    : `你们群申请的新名字「${r.new_name}」没有通过，群名还是「${r.old_name}」。${r.decision_note ? `\n\n审核的人说：${r.decision_note}` : ""}\n\n可以在群的「设置 › 外观和公共页面 › 名称」里换一个名字再申请。`;
  await sendEmail(env, {
    to: r.asked_email,
    subject: yes ? `群名改好了：${r.new_name}` : `改群名没有通过：${r.new_name}`,
    text,
    key: `group-rename-decided/${r.id}`,
  });
}
