/**
 * 邀请码 (Ke Li 2026-12-26): what joins a group. Eight letters and digits without the ones that are
 * read wrong (0 and O, 1, I and L), typed in either case, shown as K7MP-4XQ9. The QR code holds the
 * same code inside the website's one join address, so scanning and typing are the same thing.
 */
export const INVITE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export const INVITE_LENGTH = 8;

/** 邀请码有效期, set by the group's Owner or an admin in 高级设置: how many days after its own a code still works. */
export const INVITE_DAYS = [1, 3, 7] as const;
export const DEFAULT_INVITE_DAYS = 3;
export const isInviteDays = (n: unknown): n is (typeof INVITE_DAYS)[number] =>
  INVITE_DAYS.includes(n as (typeof INVITE_DAYS)[number]);

/** Wrong codes one account may type in an hour before it has to wait. */
export const INVITE_TRIES_PER_HOUR = 10;

const WHOLE = new RegExp(`^[${INVITE_ALPHABET}]{${INVITE_LENGTH}}$`);

/** A code as it was typed or pasted (spaces, a dash, small letters), or null when it can't be one. */
export function typedInvite(text: string): string | null {
  const code = text.replace(/[\s-]/g, "").toUpperCase();
  return WHOLE.test(code) ? code : null;
}

export const shownInvite = (code: string) => (code ? `${code.slice(0, 4)}-${code.slice(4)}` : "");

/** The join address with the code in it: what the QR code and 复制邀请 hold. */
export const inviteLink = (origin: string, code: string) => `${origin}/j/${shownInvite(code)}`;

/** The code in a scanned or pasted join address of this website, or null. */
export function scannedInvite(text: string, origin: string): string | null {
  let u: URL;
  try {
    u = new URL(text.trim());
  } catch {
    return null;
  }
  if (u.origin !== origin) return null;
  const at = /^\/j\/([A-Za-z0-9-]+)\/?$/.exec(u.pathname);
  return at ? typedInvite(at[1]!) : null;
}
