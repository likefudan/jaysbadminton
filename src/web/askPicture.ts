import type { Session } from "../shared/types";
import { useEffect } from "preact/hooks";
import { useApi } from "./hooks";
import { capApp } from "./native";
import { inWeChat } from "./WeChat";

const ASKED = "picture-asked";
const AGAIN_MS = 7 * 86400_000;
const BACK = /^(\/g\/[a-z0-9-]+)?\/(me|groups(\/[\w-]+){0,3}|e\/[\w-]+)(\?[\w=&-]*)?$/;

/**
 * Someone signed in with Google whose sign-in knows no picture (it was made before Rally's home page
 * passed the picture on, Ke Li 2026-12-28): the page goes by Google once and comes straight back,
 * with nothing shown and nobody signing in again (/api/auth/google?quiet=1). At most once a week
 * on a device, as Google may have nothing to say: signed out there, or the account has no picture.
 * Not in the app or WeChat, whose web views Google turns away.
 */
function askPicture() {
  if (capApp() || inWeChat()) return;
  const here = location.pathname + location.search;
  // Only from a page that a sign-in may come back to (safeNext in googleAuth.ts).
  if (!BACK.test(here)) return;
  try {
    if (Date.now() - Number(localStorage.getItem(ASKED) ?? 0) < AGAIN_MS) return;
    localStorage.setItem(ASKED, String(Date.now()));
  } catch {
    // Nowhere to remember that it asked: then it does not ask, or it would on every page.
    return;
  }
  location.replace(`/api/auth/google?quiet=1&next=${encodeURIComponent(here)}`);
}

/**
 * Where 用 Google 头像 leads when no picture is known: the same trip to Google, which may show its
 * page this time, and back here. Null where Google turns the web view away.
 */
export function pictureLink(): string | null {
  if (capApp() || inWeChat()) return null;
  const here = location.pathname + location.search;
  return `/api/auth/google?quiet=show&next=${encodeURIComponent(BACK.test(here) ? here : "/groups/me")}`;
}

/** On every page, Rally's and a group's: asks as above when the session's answer says to. */
export function useAskPicture() {
  const [session] = useApi<Session>("/api/auth/session");
  const ask = session.state === "ok" && !!session.data.askPicture;
  useEffect(() => {
    if (ask) askPicture();
  }, [ask]);
}
