import { useLocation } from "preact-iso";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { go, ownKey } from "./base";
import { api } from "./api";
import { useApi } from "./hooks";
import { useAppTabs } from "./AppTabs";
import { forgetOfflineData } from "./offline";
import { stopPush } from "./Push";
import { t, tm } from "./i18n";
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
 * Ends the Google session (and a half-done link to a member page, and push), then goes to 登录.
 * `everywhere`: on every device (退出所有设备).
 */
export async function signOutGoogle(everywhere = false, rally = besideRally()): Promise<void> {
  // While still signed in, so the server knows whose browser it was.
  await stopPush();
  try {
    await endSignIn(everywhere, rally);
  } finally {
    sessionStorage.removeItem(ownKey("google-link-member"));
    await forgetOfflineData();
  }
  go("/login");
}

/** Shows the avatar received from the verified Google profile, with a fallback. */
export function GoogleAccount(props: { onAppearance: () => void; onShown?: (shown: boolean) => void }) {
  const [session] = useApi<{ signedIn: boolean; email: string | null; picture: string | null; role?: string }>(
    "/api/auth/session",
  );
  const { path } = useLocation();
  const administrative = path === "/admin" || path.startsWith("/admin/");
  const [failedPicture, setFailedPicture] = useState<string | null>(null);
  const tabs = useAppTabs();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (!open) return;
    function outside(e: PointerEvent) {
      if (!container.current?.contains(e.target as Node)) setOpen(false);
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpen(false);
        trigger.current?.focus();
      }
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);
  const shown = session.state === "ok" && session.data.signedIn && !!session.data.email;
  useEffect(() => props.onShown?.(shown), [shown]);
  if (session.state !== "ok" || !session.data.signedIn || !session.data.email) return null;
  const email = session.data.email;
  // In the home-screen app the 管理 tab at the bottom does the switching (Ke Li 2026-11-14).
  const canManage = !!session.data.role && session.data.role !== "member" && !tabs?.includes("manage");
  async function logout() {
    setBusy(true);
    setError("");
    try {
      await signOutGoogle();
    } catch (e) {
      setError(e instanceof Error ? tm(e.message) : t("退出失败，请重试"));
      setBusy(false);
    }
  }
  return (
    <div class="google-account" ref={container}>
      <button
        type="button"
        ref={trigger}
        class="google-account-trigger"
        aria-label={t("Google 账号：{email}", { email })}
        title={t("已登录 Google：{email}", { email })}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {session.data.picture && failedPicture !== session.data.picture ? (
          <img
            class="google-account-avatar"
            src={session.data.picture}
            alt={t("Google 账号头像")}
            referrerPolicy="no-referrer"
            onError={() => setFailedPicture(session.data.picture)}
          />
        ) : (
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
            <path
              fill="#4285F4"
              d="M21.6 12.23c0-.71-.06-1.39-.18-2.05H12v3.88h5.38a4.6 4.6 0 0 1-2 3.02v2.51h3.24c1.9-1.75 2.98-4.33 2.98-7.36Z"
            />
            <path
              fill="#34A853"
              d="M12 22c2.7 0 4.96-.9 6.62-2.41l-3.24-2.51c-.9.6-2.04.97-3.38.97-2.6 0-4.8-1.76-5.59-4.13H3.06v2.59A10 10 0 0 0 12 22Z"
            />
            <path
              fill="#FBBC05"
              d="M6.41 13.92A6 6 0 0 1 6.1 12c0-.67.11-1.31.31-1.92V7.49H3.06A10 10 0 0 0 2 12c0 1.61.39 3.14 1.06 4.51l3.35-2.59Z"
            />
            <path
              fill="#EA4335"
              d="M12 5.95c1.47 0 2.79.51 3.82 1.5l2.87-2.87A9.6 9.6 0 0 0 12 2a10 10 0 0 0-8.94 5.49l3.35 2.59C7.2 7.71 9.4 5.95 12 5.95Z"
            />
          </svg>
        )}
        <span class="google-account-status" aria-hidden="true" />
      </button>
      {open && (
        <section class="google-account-panel" aria-label={t("Google 账号信息")}>
          <p class="google-account-label">{t("已登录 Google")}</p>
          <p class="google-account-email">{email}</p>
          {canManage && <p class="small muted">{administrative ? t("当前：管理员视图") : t("当前：普通成员视图")}</p>}
          {/* 切换 left the top bar for the menu's first row (Ke Li 2026-11-13); it takes the place
                of 管理页 and 我的活动 for those who have both views. */}
          {canManage ? (
            <a class="button block" href={administrative ? "/me" : "/admin/google"} onClick={() => setOpen(false)}>
              {administrative ? t("切换为普通成员") : t("切换为管理员")}
            </a>
          ) : (
            !tabs?.includes("events") && (
              <a class="button secondary block" href="/me" onClick={() => setOpen(false)}>
                {t("我的活动")}
              </a>
            )
          )}
          {/* In the home-screen app the tabs at the bottom are the only way around (Ke Li 2026-11-17). */}
          {!tabs?.includes("me") && (
            <a class="button secondary block" href="/me/profile" onClick={() => setOpen(false)}>
              {t("个人信息")}
            </a>
          )}
          <button
            type="button"
            class="button secondary block"
            onClick={() => {
              setOpen(false);
              props.onAppearance();
            }}
          >
            {t("外观")}
          </button>
          <button type="button" class="button secondary block" disabled={busy} onClick={logout}>
            {busy ? t("正在退出…") : t("退出登录")}
          </button>
          {error && (
            <p class="error" role="alert">
              {error}
            </p>
          )}
        </section>
      )}
    </div>
  );
}
