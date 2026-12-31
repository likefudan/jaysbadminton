import { Hono } from "hono";
import type { Env } from "./env";
import { DIRECTORY_NAME, DRILL, type GroupStore, ONLY_GROUP } from "./groupDb";
import { hmac, sha256 } from "./lib/crypto";

/*
 * Backups of the groups' Durable Objects (groupDb.ts). Two of them, like D1's:
 * - Cloudflare keeps every change for 30 days: rewind() goes back to a moment.
 * - Each object writes a file of all its rows to the private R2 bucket BACKUPS once a week, which holds
 *   when the object itself is lost. Files are deleted after 90 days (the bucket's lifecycle rule).
 *   They are encrypted with GROUP_BACKUP_KEY, which CI derives from the GitHub secret BACKUP_KEY;
 *   scripts/open-group-backup.mjs opens one without the Worker.
 * CI asks for a backup, a restore, the drill or the check of all groups (groupCheck.ts) at
 * /api/ops/groups, with a request signed by that key.
 */

export type Value = string | number | null | { base64: string };
export interface Table {
  table: string;
  columns: string[];
  rows: Value[][];
}
export interface Dump {
  /** The migrations the rows were written under, in order, and when each ran. */
  migrations: { name: string; applied_at: string }[];
  tables: Table[];
  /** The highest number each table gave out (sqlite_sequence). */
  counters: { name: string; seq: number }[];
}

export type BackupEnv = Env & Required<Pick<Env, "GROUPS" | "BACKUPS" | "GROUP_BACKUP_KEY">>;
export const backupsOn = (env: Env): env is BackupEnv => !!(env.GROUPS && env.BACKUPS && env.GROUP_BACKUP_KEY);

const enc = new TextEncoder();
const through = async (bytes: Uint8Array, stream: ReadableWritablePair<Uint8Array, BufferSource>) =>
  new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());

async function fileKey(secret: string): Promise<CryptoKey> {
  const raw = await crypto.subtle.digest("SHA-256", enc.encode(`file:${secret}`));
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}

/**
 * A backup's size (管理 › 健康). `raw` is the rows as text, before they are packed: that is what the
 * making of a backup holds in memory, several times over.
 */
export interface Size {
  raw: number;
  bytes: number;
}
/**
 * Above this much text the check of all groups says so (groupCheck.ts). A backup holds its rows about
 * eight times while it is made and read back (the rows, their text, the bytes, packed, sealed, and the
 * same again on the way back), and a Worker has 128 MB: near 16 MB of text it would fail. Reckoned
 * from the code, not measured.
 */
export const BACKUP_BIG = 8_000_000;

/** iv (12 bytes) || AES-256-GCM of the gzipped JSON, bound to the file's name. */
export const seal = async (dump: Dump, name: string, secret: string): Promise<Uint8Array> =>
  (await pack(dump, name, secret)).file;

async function pack(dump: Dump, name: string, secret: string): Promise<{ file: Uint8Array; raw: number }> {
  const text = enc.encode(JSON.stringify(dump));
  const raw = text.length;
  const zipped = await through(text, new CompressionStream("gzip"));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const algorithm = { name: "AES-GCM", iv, additionalData: enc.encode(name) };
  const sealed = new Uint8Array(await crypto.subtle.encrypt(algorithm, await fileKey(secret), zipped));
  const file = new Uint8Array(iv.length + sealed.length);
  file.set(iv);
  file.set(sealed, iv.length);
  return { file, raw };
}

export async function unseal(file: Uint8Array, name: string, secret: string): Promise<Dump> {
  const algorithm = { name: "AES-GCM", iv: file.slice(0, 12), additionalData: enc.encode(name) };
  const zipped = await crypto.subtle.decrypt(algorithm, await fileKey(secret), file.slice(12));
  const json = await through(new Uint8Array(zipped), new DecompressionStream("gzip"));
  return JSON.parse(new TextDecoder().decode(json)) as Dump;
}

/** Writes the file and reads it back: what the bucket holds opens, and is the same data. */
export const saveDump = async (env: BackupEnv, group: string, dump: Dump): Promise<string> =>
  (await saveSized(env, group, dump)).name;

/** The same, and how big it was. */
export async function saveSized(env: BackupEnv, group: string, dump: Dump): Promise<Size & { name: string }> {
  const name = `${group}/${new Date().toISOString().replace(/[-:]/g, "")}.json.gz.enc`;
  const { file, raw } = await pack(dump, name, env.GROUP_BACKUP_KEY);
  await env.BACKUPS.put(name, file);
  if ((await digest(await openDump(env, name))) !== (await digest(dump)))
    throw new Error(`backup ${name} does not hold what was saved`);
  return { name, raw, bytes: file.length };
}

export async function openDump(env: BackupEnv, name: string): Promise<Dump> {
  const file = await env.BACKUPS.get(name);
  if (!file) throw new Error(`no backup ${name}`);
  return unseal(new Uint8Array(await file.arrayBuffer()), name, env.GROUP_BACKUP_KEY);
}

/** Two dumps with the same rows, counters and tables have the same one. */
export const digest = ({ tables, counters }: Dump) => sha256(JSON.stringify([tables, counters]));

type Stub = DurableObjectStub<GroupStore>;
/** The object called `name` where `group` is kept: the directory's are apart from the groups'. */
const stubOf = (env: BackupEnv, group: string, name = group): Stub => {
  const objects = group === DIRECTORY_NAME && env.DIRECTORY ? env.DIRECTORY : env.GROUPS;
  return objects.get(objects.idFromName(name), { locationHint: "wnam" }) as Stub;
};

/** Restarts the object; the call itself always fails, as the object is gone. */
const restart = (stub: Stub) => stub.restart().catch(() => {});

/**
 * Backs `group` up and brings the backup back in an object of its own, three times: from the file, by
 * going back in time after everything was deleted, and from the file again after that. Throws at the
 * first step whose data is not exactly the backup's. Going back in time does not exist on a local
 * server, so tests leave it out.
 */
export async function drill(env: BackupEnv, group: string, timeTravel = true) {
  const { at: weekly } = await stubOf(env, group).backupStatus();
  const name = await stubOf(env, group).backup(group);
  const want = await digest(await openDump(env, name));
  const same = async (step: string) => {
    if ((await stubOf(env, group, DRILL).digest()) !== want)
      throw new Error(`drill: ${step} does not give the backup back`);
  };
  const lose = async () => {
    await stubOf(env, group, DRILL).empty();
    if ((await stubOf(env, group, DRILL).digest()) === want) throw new Error("drill: nothing was deleted");
  };
  try {
    const rows = await stubOf(env, group, DRILL).restore(name);
    await same("the file");
    if (timeTravel) {
      const before = await stubOf(env, group, DRILL).bookmark();
      await lose();
      await stubOf(env, group, DRILL).rewind(before);
      await restart(stubOf(env, group, DRILL));
      await same("going back in time");
    }
    await lose();
    await stubOf(env, group, DRILL).restore(name);
    await same("the file after a loss");
    return { name, rows, timeTravel, weekly };
  } finally {
    await stubOf(env, group, DRILL).wipe();
    await restart(stubOf(env, group, DRILL));
  }
}

const GROUP = /^[a-z0-9-]{1,64}$/;
/** A signed request is good for this long. */
const SIGNED_MS = 5 * 60_000;

/** `signature` is the HMAC of the body, which says until when it is good. */
export async function opsRequest(env: BackupEnv, body: string, signature: string) {
  const want = await hmac(`ops:${body}`, env.GROUP_BACKUP_KEY);
  const [a, b] = [enc.encode(want), enc.encode(signature)];
  if (a.length !== b.length || !crypto.subtle.timingSafeEqual(a, b)) return null;
  const ask = JSON.parse(body) as {
    action: string;
    group?: string;
    name?: string;
    at?: string;
    slug?: string;
    title?: string;
    icon?: string;
    hash?: string;
    key?: string;
    old?: import("./newGroup").OldAddress;
    until: number;
  };
  const left = ask.until - Date.now();
  return left > 0 && left <= SIGNED_MS ? ask : null;
}

/** Most is a line; who is signed in at a group's old address (newGroup.ts, OldAddress) can be some hundred. */
const MAX_ASK = 2_000_000;

export const opsRoutes = new Hono<{ Bindings: Env }>();

opsRoutes.post("/groups", async (c) => {
  const env = c.env;
  if (!backupsOn(env)) return c.json({ error: "off" }, 404);
  if (Number(c.req.header("Content-Length") ?? Infinity) > MAX_ASK) return c.json({ error: "too long" }, 413);
  const ask = await opsRequest(env, await c.req.text(), c.req.header("X-Signature") ?? "");
  if (!ask) return c.json({ error: "not signed" }, 403);
  const group = ask.group ?? ONLY_GROUP;
  if (!GROUP.test(group) || group === DRILL) return c.json({ error: "no such group" }, 400);
  const stub = stubOf(env, group);
  try {
    // Every group at once (groupCheck.ts). Loaded here, as the directory's code needs this file.
    if (ask.action === "check") {
      // Kept for 管理 › 健康 as well as answered (siteHealth.ts); what is kept is cut, the answer is whole.
      const { checkGroups } = await import("./groupCheck");
      const found = await checkGroups(env);
      const { keepCheck } = await import("./siteHealth");
      await keepCheck(env, found).catch((err) => console.error("keeping the check failed:", err));
      return c.json(found);
    }
    // Whose turn the weekly rehearsal is: the script then asks for each one's drill, one request each.
    if (ask.action === "drill-list") {
      const { drillList } = await import("./groupCheck");
      return c.json({ groups: await drillList(env) });
    }
    if (ask.action === "drill") {
      // How it went is kept for 管理 › 健康, for the groups' website (a test site has no directory).
      const keep = async (ok: boolean) => {
        if (!env.DIRECTORY) return;
        const { keepDrill } = await import("./siteHealth");
        await keepDrill(env, group, ok).catch((err) => console.error("keeping the drill failed:", err));
      };
      try {
        const done = await drill(env, group);
        await keep(true);
        return c.json(done);
      } catch (err) {
        await keep(false);
        throw err;
      }
    }
    if (ask.action === "backup") return c.json({ name: await stub.backup(group) });
    if (ask.action === "restore" && ask.name) {
      // Opened before anything else, so a wrong name changes nothing.
      await openDump(env, ask.name);
      const before = await stub.backup(group);
      return c.json({ before, rows: await stub.restore(ask.name) });
    }
    if (ask.action === "rewind" && ask.at) {
      const before = await stub.backup(group);
      await stub.rewindTo(ask.at);
      await restart(stub);
      return c.json({ before });
    }
    // A website of one group moves here (scripts/move-group.mjs). Loaded here: these use most of the Worker.
    if (ask.action === "adopt" && ask.name && ask.slug && ask.title) {
      const { adoptGroup } = await import("./newGroup");
      return c.json(await adoptGroup(env, { id: group, slug: ask.slug, name: ask.title, file: ask.name }));
    }
    if (ask.action === "finish" || ask.action === "disown") {
      const { disownGroup, finishAdopted } = await import("./newGroup");
      return c.json(await (ask.action === "finish" ? finishAdopted(env, group, ask) : disownGroup(env, group)));
    }
    return c.json({ error: "unknown action" }, 400);
  } catch (err) {
    console.error("group backup:", err);
    // Only the holder of the key sees this.
    return c.json({ error: err instanceof Error ? err.message : String(err) }, 500);
  }
});
