import { go } from "./base";
import { api } from "./api";
import { forgetOfflineData } from "./offline";
import { stopPush } from "./pushCore";
import { besideRally } from "./site";

/**
 * Ends the sign-in on the server: Rally's own first where it is at this address (it has one of its own,
 * and must still see its cookie), then this website's. `everywhere`: every device's, not only this one's.
 */
export async function endSignIn(everywhere = false, rally = besideRally()): Promise<void> {
  if (rally) await fetch(`/logout?own=1${everywhere ? "&all=1" : ""}`, { method: "POST" }).catch(() => {});
  await api("/api/auth/logout", everywhere ? { everywhere: true } : {});
}

/**
 * Ends the Google session (and push), then goes to 登录.
 * `everywhere`: on every device (退出所有设备).
 */
export async function signOutGoogle(everywhere = false, rally = besideRally()): Promise<void> {
  // While still signed in, so the server knows whose browser it was.
  await stopPush();
  try {
    await endSignIn(everywhere, rally);
  } finally {
    await forgetOfflineData();
  }
  go("/login");
}
