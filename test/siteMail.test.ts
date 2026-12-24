import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SITE_LANGS } from "../src/shared/rules";
import { directory } from "../src/worker/directory";
import worker from "../src/worker/index";
import { sha256 } from "../src/worker/lib/crypto";
import {
  applicationMail,
  decisionMail,
  deletedMail,
  endingMail,
  langOf,
  pinCodeMail,
  renamedMail,
  renameMail,
  stoppedByMail,
  stoppedMail,
} from "../src/worker/siteMail";
import { pinGiven } from "./helpers";

/** What the website emails about itself is written in the language its reader last used it in. */
const ORIGIN = "https://jaysbadminton.test";
const site = {
  ...env,
  SITE_ORIGIN: ORIGIN,
  SUPER_ADMIN_EMAIL: "boss@example.com",
  RESEND_API_KEY: "re_test",
  EMAIL_FROM: "site@example.com",
};
const db = directory(env);
let mails: { to: string[]; subject: string; text: string }[];

async function signIn(name: string, lang?: string) {
  const raw = `raw-${name}`;
  await env.DB.prepare(
    "INSERT OR REPLACE INTO member_sessions (id_hash, google_sub, email, expires_at) VALUES (?, ?, ?, '2099-01-01')",
  )
    .bind(await sha256(raw), `sub-${name}`, `${name}@example.com`)
    .run();
  await pinGiven(db, raw, `${name}@example.com`);
  return async (path: string, body?: unknown, said = lang) => {
    const work: Promise<unknown>[] = [];
    const res = await worker.fetch(
      new Request(ORIGIN + path, {
        method: body === undefined ? "GET" : "POST",
        headers: {
          Cookie: `jb_member=${raw}`,
          Origin: ORIGIN,
          "Content-Type": "application/json",
          ...(said && { "X-Lang": said }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
      site as unknown as typeof env,
      { waitUntil: (p: Promise<unknown>) => void work.push(p) } as unknown as ExecutionContext,
    );
    await Promise.all(work);
    return { status: res.status, data: (await res.json().catch(() => null)) as any };
  };
}
const FORM = {
  groupName: "Weekend Smash",
  slug: "mail-lang",
  theme: "minimal-forest",
  approval: false,
  username: "Erin",
  place: "Sunnyvale",
  size: "10-30",
  intro: "Saturdays",
  agreed: true,
};
const to = (who: string) => mails.filter((m) => m.to[0] === `${who}@example.com`);

describe("the website's emails follow their reader's language", () => {
  beforeEach(async () => {
    await db.batch(
      ["renames", "applications", "memberships", "groups", "accounts", "reviewers"].map((t) =>
        db.prepare(`DELETE FROM ${t}`),
      ),
    );
    mails = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (_, init) => {
      mails.push(JSON.parse(String(init?.body)));
      return Response.json({ id: "1" });
    });
  });
  afterEach(() => void vi.restoreAllMocks());

  it("keeps the language of the last request that said one, and writes to each in theirs", async () => {
    const erin = await signIn("erin", "en");
    const boss = await signIn("boss", "zh-TW");
    const lily = await signIn("lily");
    // Each has been here: the super admin reads 繁體, a reviewer never said, the applicant reads English.
    await boss("/api/groups/manage");
    await boss("/api/groups/reviewers/add", { email: "lily@example.com" });
    await lily("/api/groups/manage");
    expect(await langOf(db, "boss@example.com")).toBe("zh-TW");
    expect(await langOf(db, "LILY@example.com")).toBe("zh-CN");
    expect(await langOf(db, "nobody@example.com")).toBe("zh-CN");

    expect((await erin("/api/groups/apply", FORM)).status).toBe(200);
    expect(await langOf(db, "erin@example.com")).toBe("en");
    expect(to("boss")[0]).toMatchObject({ subject: "建群申請：Weekend Smash" });
    expect(to("boss")[0]!.text).toContain("群號：mail-lang");
    expect(to("lily")[0]).toMatchObject({ subject: "建群申请：Weekend Smash" });
    expect(to("erin")).toEqual([]);

    const { data } = await boss("/api/groups/applications");
    const id = (data.applications ?? data)[0].id;
    expect((await boss(`/api/groups/applications/${id}/approve`, { note: "歡迎" })).status).toBe(200);
    const told = to("erin").at(-1)!;
    expect(told.subject).toBe("Your application to start a group was approved");
    expect(told.text).toContain('"Weekend Smash" was approved and the group is ready');
    expect(told.text).toContain("group ID mail-lang");
    expect(told.text).toContain("The reviewer wrote: 歡迎");
    expect(told.text).toContain(`${ORIGIN}/g/mail-lang`);

    // A request that says no language, or one the website does not speak, changes nothing.
    await erin("/api/groups/home", undefined, "");
    await erin("/api/groups/home", undefined, "fr");
    expect(await langOf(db, "erin@example.com")).toBe("en");
    // They switch: the next email follows.
    await erin("/api/groups/home", undefined, "zh-CN");
    expect((await boss("/api/groups/all/mail-lang/stop", { reason: "測試" })).status).toBe(200);
    expect(to("erin").at(-1)).toMatchObject({ subject: "「Weekend Smash」已停用" });
    await erin("/api/groups/home", undefined, "en");
    expect((await boss("/api/groups/all/mail-lang/resume", {})).status).toBe(200);
    expect(to("erin").at(-1)).toMatchObject({ subject: '"Weekend Smash" is open again' });
  });

  it("says the same in every language: what it is about, the links and the code", () => {
    const link = `${ORIGIN}/somewhere`;
    const all = [
      [
        applicationMail,
        { name: "Erin", email: "e@x.co", group: "G", slug: "g-id", place: "P", size: "10-30", intro: "I", link },
      ],
      [
        decisionMail,
        {
          group: "G",
          approved: true,
          made: { no: "#004", slug: "g-id", link },
          note: "NOTE-9",
          start: link,
          again: link,
        },
      ],
      [decisionMail, { group: "G", approved: true, made: null, note: null, start: link, again: link }],
      [decisionMail, { group: "G", approved: false, made: null, note: "NOTE-9", start: link, again: link }],
      [stoppedMail, { group: "G", stopped: true, reason: "REASON-7", contact: "c@x.co", link, keptDays: 90 }],
      [stoppedMail, { group: "G", stopped: false, reason: null, contact: "c@x.co", link, keptDays: 90 }],
      [endingMail, { group: "G", days: 30, on: "2027-03-24", contact: "c@x.co", link }],
      [deletedMail, { group: "G", contact: "c@x.co" }],
      [stoppedByMail, { group: "G", stopped: true, reason: null, name: "Ann", email: "a@x.co", link }],
      [stoppedByMail, { group: "G", stopped: false, reason: null, name: "Ann", email: "a@x.co", link }],
      [renameMail, { old: "G", next: "H", slug: "g-id", by: "Ann", link }],
      [renamedMail, { old: "G", next: "H", slug: "g-id", approved: true, note: null, link }],
      [renamedMail, { old: "G", next: "H", slug: "g-id", approved: false, note: "NOTE-9", link }],
      [pinCodeMail, { code: "12345678", minutes: 15, link }],
    ] as const;
    for (const [mail, p] of all) {
      const said = SITE_LANGS.map((lang) => (mail[lang] as (p: unknown) => { subject: string; text: string })(p));
      const [cn, tw, en] = said as [(typeof said)[0], (typeof said)[0], (typeof said)[0]];
      for (const m of said) {
        expect(m.subject).not.toMatch(/undefined|null|\[object/);
        expect(m.text).not.toMatch(/undefined|null|\[object/);
      }
      // The same links, names, ids, codes and notes in each.
      const kept = (m: { subject: string; text: string }) =>
        [
          link,
          "g-id",
          "#004",
          "12345678",
          "c@x.co",
          "a@x.co",
          "e@x.co",
          "REASON-7",
          "NOTE-9",
          "2027-03-24",
          "90",
        ].filter((k) => `${m.subject}\n${m.text}`.includes(k));
      expect(kept(tw)).toEqual(kept(cn));
      expect(kept(en)).toEqual(kept(cn));
      // English has no Chinese of its own; 繁體 is not 简体.
      expect(`${en.subject}${en.text}`).not.toMatch(/[\u4e00-\u9fff]/);
      expect(`${tw.subject}${tw.text}`).not.toMatch(/[们这请为说过还没设号创审编网资维护场变码]/);
    }
    expect(
      stoppedByMail.en({ group: "G", stopped: false, reason: null, name: "Ann", email: "a@x.co", link }).text,
    ).toContain('Site admin Ann (a@x.co) opened "G" again.');
  });
});
