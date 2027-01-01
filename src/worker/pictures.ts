import { directory } from "./directory";
import type { Env } from "./env";
import { PHOTOS_KEY } from "./healthKeys";

/*
 * 头像 photos as files (R2 bucket PICTURES), on the website of all groups. They were rows of the
 * directory, and a backup of the directory holds every row in memory several times over while it is
 * made (groupBackup.ts BACKUP_BIG): with some hundred photos it could no longer be made.
 *
 * The photo is the file. The directory's row says whose it is and holds no photo: a new one is written
 * as a file alone (accountAvatar.ts), and a row from before gives its photo up once its file is there
 * with as many bytes (matchPhotos). The website's regular jobs also see that no file outlives its row,
 * however the row went (a new photo, 不用头像, a deleted account). 管理 › 健康 shows how the two stand.
 * A website without the bucket keeps the photo in the row, as before.
 */

const PREFIX = "avatars/";
const key = (id: string) => `${PREFIX}${id}`;
const JPEG = { httpMetadata: { contentType: "image/jpeg" } };

/** A photo's file; false on a website without the bucket, where the row keeps the photo. */
export const keepPhoto = async (site: Env, id: string, bytes: Uint8Array): Promise<boolean> => {
  if (!site.PICTURES) return false;
  await site.PICTURES.put(key(id), bytes, JPEG);
  return true;
};
export const dropPhotos = async (site: Env, ids: string[]): Promise<void> => {
  if (ids.length) await site.PICTURES?.delete(ids.map(key));
};
export async function photoFile(site: Env, id: string): Promise<ArrayBuffer | null> {
  const file = await site.PICTURES?.get(key(id));
  return file ? file.arrayBuffer() : null;
}

const sameBytes = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i]);

/** Whether a photo is there to be shown: its file, or the bytes its row still holds. */
export async function hasPhoto(site: Env, id: string): Promise<boolean> {
  if (await site.PICTURES?.head(key(id))) return true;
  const bytes = await directory(site)
    .prepare("SELECT length(image) AS n FROM account_avatars WHERE id = ?")
    .bind(id)
    .first<number>("n");
  return !!bytes;
}

/** What the last matching found (管理 › 健康). */
export interface PhotosMatched {
  at: string;
  /** Photos in the directory, and files in the bucket once it was done. */
  rows: number;
  files: number;
  /** Files written for rows that had none, and files deleted that had no row. */
  added: number;
  removed: number;
  /** Rows still without a file: more than one turn writes, or a write failed. */
  missing: number;
  /** Rows that still hold their photo (from before the file was the photo), and those without it and without a file. */
  kept?: number;
  lost?: number;
}
const MATCHED = PHOTOS_KEY;
/** Files written in one turn: each is read from the directory first. As many rows give their photo up. */
const ADD_A_TURN = 50;
/** A file this young may belong to a row that is just being written. */
const YOUNG_MS = 3600_000;
/** Files listed in one turn, a thousand a question. */
const PAGES = 100;

/**
 * Makes the files the same as the rows: a row without a file gets one, a file without a row goes.
 * From the website's cron. With more files than one turn lists nothing is deleted that turn.
 */
export async function matchPhotos(site: Env, at = Date.now()): Promise<PhotosMatched | null> {
  const bucket = site.PICTURES;
  if (!bucket || !site.DIRECTORY) return null;
  const db = directory(site);
  const files = new Map<string, { at: number; size: number }>();
  let cursor: string | undefined;
  let whole = false;
  for (let page = 0; page < PAGES; page++) {
    const listed = await bucket.list({ prefix: PREFIX, cursor });
    for (const o of listed.objects) files.set(o.key.slice(PREFIX.length), { at: o.uploaded.getTime(), size: o.size });
    if (!listed.truncated) {
      whole = true;
      break;
    }
    cursor = listed.cursor;
  }
  // The rows after the files: a row written in between has its file already, or gets it below.
  const { results } = await db
    .prepare("SELECT id, length(image) AS bytes FROM account_avatars")
    .all<{ id: string; bytes: number }>();
  const rows = new Set(results.map((r) => r.id));
  const without = whole ? results.filter((r) => !files.has(r.id)) : [];
  const lost = without.filter((r) => !r.bytes).length;
  let added = 0;
  for (const { id } of without.filter((r) => r.bytes).slice(0, ADD_A_TURN)) {
    const row = await db
      .prepare("SELECT image FROM account_avatars WHERE id = ?")
      .bind(id)
      .first<{ image: ArrayBuffer | number[] }>();
    if (!row) continue;
    await bucket.put(key(id), new Uint8Array(row.image), JPEG);
    added++;
  }
  // A row gives its photo up once the file is there and is the same, byte for byte: not one written
  // this turn, which the next turn sees listed. The photo is then the file alone.
  const both = results.filter((r) => r.bytes && files.get(r.id)?.size === r.bytes).slice(0, ADD_A_TURN);
  let given = 0;
  for (const { id, bytes } of both) {
    const [row, file] = await Promise.all([
      db.prepare("SELECT image FROM account_avatars WHERE id = ?").bind(id).first<{ image: ArrayBuffer | number[] }>(),
      photoFile(site, id),
    ]);
    if (!row || !file || !sameBytes(new Uint8Array(row.image), new Uint8Array(file))) continue;
    await db.prepare("UPDATE account_avatars SET image = x'' WHERE id = ? AND length(image) = ?").bind(id, bytes).run();
    given++;
  }
  const extra = whole ? [...files].filter(([id, f]) => !rows.has(id) && at - f.at > YOUNG_MS) : [];
  for (let i = 0; i < extra.length; i += 1000) await bucket.delete(extra.slice(i, i + 1000).map(([id]) => key(id)));
  const found: PhotosMatched = {
    at: new Date(at).toISOString(),
    rows: rows.size,
    files: files.size + added - extra.length,
    added,
    removed: extra.length,
    missing: without.length - added - lost,
    kept: results.filter((r) => r.bytes).length - given,
    lost,
  };
  await db
    .prepare("INSERT INTO site_settings (key, value) VALUES (?1, ?2) ON CONFLICT (key) DO UPDATE SET value = ?2")
    .bind(MATCHED, JSON.stringify(found))
    .run();
  return found;
}

export async function photosMatched(site: Env): Promise<PhotosMatched | null> {
  if (!site.PICTURES || !site.DIRECTORY) return null;
  const value = await directory(site)
    .prepare("SELECT value FROM site_settings WHERE key = ?")
    .bind(MATCHED)
    .first<string>("value");
  try {
    return value ? (JSON.parse(value) as PhotosMatched) : null;
  } catch {
    return null;
  }
}
