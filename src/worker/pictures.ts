import { directory } from "./directory";
import type { Env } from "./env";

/*
 * 头像 photos as files (R2 bucket PICTURES), on the website of all groups. They were rows of the
 * directory, and a backup of the directory holds every row in memory several times over while it is
 * made (groupBackup.ts BACKUP_BIG): with some hundred photos it could no longer be made.
 *
 * First step, this one: a photo is kept in both places. The directory's row is still the one that is
 * shown; the file is written beside it, and the website's regular jobs make the files the same as the
 * rows (matchPhotos), so the photos from before get their files and no file outlives its row, however
 * the row went (a new photo, 不用头像, a deleted account). 管理 › 健康 shows whether the two agree.
 * Later steps: show the file, then keep no photo in the directory.
 */

const PREFIX = "avatars/";
const key = (id: string) => `${PREFIX}${id}`;
const JPEG = { httpMetadata: { contentType: "image/jpeg" } };

/** A photo's file, beside its row. A website without the bucket keeps rows alone, as before. */
export const keepPhoto = async (site: Env, id: string, bytes: Uint8Array): Promise<void> => {
  await site.PICTURES?.put(key(id), bytes, JPEG);
};
export const dropPhotos = async (site: Env, ids: string[]): Promise<void> => {
  if (ids.length) await site.PICTURES?.delete(ids.map(key));
};
export async function photoFile(site: Env, id: string): Promise<ArrayBuffer | null> {
  const file = await site.PICTURES?.get(key(id));
  return file ? file.arrayBuffer() : null;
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
}
const MATCHED = "photos_matched";
/** Files written in one turn: each is read from the directory first. */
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
  const files = new Map<string, number>();
  let cursor: string | undefined;
  let whole = false;
  for (let page = 0; page < PAGES; page++) {
    const listed = await bucket.list({ prefix: PREFIX, cursor });
    for (const o of listed.objects) files.set(o.key.slice(PREFIX.length), o.uploaded.getTime());
    if (!listed.truncated) {
      whole = true;
      break;
    }
    cursor = listed.cursor;
  }
  // The rows after the files: a row written in between has its file already, or gets it below.
  const { results } = await db.prepare("SELECT id FROM account_avatars").all<{ id: string }>();
  const rows = new Set(results.map((r) => r.id));
  const without = whole ? results.filter((r) => !files.has(r.id)) : [];
  let added = 0;
  for (const { id } of without.slice(0, ADD_A_TURN)) {
    const row = await db
      .prepare("SELECT image FROM account_avatars WHERE id = ?")
      .bind(id)
      .first<{ image: ArrayBuffer | number[] }>();
    if (!row) continue;
    await bucket.put(key(id), new Uint8Array(row.image), JPEG);
    added++;
  }
  const extra = whole ? [...files].filter(([id, uploaded]) => !rows.has(id) && at - uploaded > YOUNG_MS) : [];
  for (let i = 0; i < extra.length; i += 1000) await bucket.delete(extra.slice(i, i + 1000).map(([id]) => key(id)));
  const found: PhotosMatched = {
    at: new Date(at).toISOString(),
    rows: rows.size,
    files: files.size + added - extra.length,
    added,
    removed: extra.length,
    missing: without.length - added,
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
