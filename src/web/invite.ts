import { typedInvite } from "../shared/invite";

/*
 * The invite code someone came with (a scanned or tapped join address), kept for this tab while they
 * sign in or register, so nobody scans twice (Ke Li 2026-12-26). Gone once it is used or given up.
 */
const KEY = "rally-invite";

export function keepInvite(code: string): void {
  try {
    sessionStorage.setItem(KEY, code);
  } catch {
    /* a browser that keeps nothing: they type the code after signing in */
  }
}

export function keptInvite(): string | null {
  try {
    return typedInvite(sessionStorage.getItem(KEY) ?? "");
  } catch {
    return null;
  }
}

export function dropInvite(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* nothing was kept */
  }
}
