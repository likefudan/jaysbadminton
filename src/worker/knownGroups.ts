import type { Group } from "./directory";

/*
 * What an isolate remembers of the groups it was asked for, so that not every request asks the directory.
 * A group it found is gone by for a minute; a 群号 that is no group for less, as one may be made any moment.
 * The isolate that makes, stops or opens a group forgets it at once (forgetGroup); the others look again
 * when their minute is up.
 */
const KNOWN_MS = 60_000;
const MISSING_MS = 10_000;
/** Anyone can ask for any address: beyond this many, what is out of date is dropped, then all of it. */
const AT_MOST = 5000;

const known = new Map<string, { group: Group | null; until: number }>();

/** `key` is a 群号, or "//" and the address a group had before. */
export async function knownGroup(key: string, find: () => Promise<Group | null>): Promise<Group | null> {
  const at = Date.now();
  const hit = known.get(key);
  if (hit && hit.until > at) return hit.group;
  const group = await find();
  if (known.size >= AT_MOST) {
    for (const [k, v] of known) if (v.until <= at) known.delete(k);
    if (known.size >= AT_MOST) known.clear();
  }
  known.set(key, { group, until: at + (group ? KNOWN_MS : MISSING_MS) });
  return group;
}

/** After a group was made, stopped, opened or renamed: the next request for it asks the directory. */
export function forgetGroup(group: { slug: string; old_host?: string | null }) {
  known.delete(group.slug);
  if (group.old_host) known.delete(`//${group.old_host}`);
}

/** How many are remembered, for the tests. */
export const knownCount = () => known.size;
