/**
 * 运动风 (Ke Li 2026-12-15, 方案 C): the new look, on every site and in the app and a browser alike.
 * It began as a trial each phone turned on for itself; since 2026-12-24 it is what everyone gets
 * (Ke Li: 「全部都默认使用新界面。之前没有启用，现在我们就把它启用了」). 新界面 in 我的 › 设置 still
 * turns it off for this phone, while the old pages are there to go back to.
 */
const KEY = "ui-sport";

function chosen(): boolean | null {
  try {
    const v = localStorage.getItem(KEY);
    return v === "1" ? true : v === "0" ? false : null;
  } catch {
    return null;
  }
}

/** Decided once as the page loads: the pages and the shell around them are drawn one way or the other. */
const on = typeof document !== "undefined" && chosen() !== false;
if (on) document.documentElement.classList.add("sport");

/**
 * An iPhone showing the page with nothing of a browser above it (from the home screen, or in the app):
 * there iOS 26 softly blurs what lies just under the clock, which caught the top half of the first row
 * while the page stood still (Ke Li 2026-12-24: 「如果静止状态它模糊可能不太好，如果是往上滑它有一点模糊的话是 OK
 * 的」). The row starts lower there (sport.css), so only what scrolls up goes through the blur.
 */
function underClock(): boolean {
  const nav = navigator as Navigator & { standalone?: boolean };
  const cap = (window as { Capacitor?: { isNativePlatform?: () => boolean; getPlatform?: () => string } }).Capacitor;
  return nav.standalone === true || (!!cap?.isNativePlatform?.() && cap.getPlatform?.() === "ios");
}
if (on && underClock()) document.documentElement.classList.add("under-clock");

export const sportUi = () => on;

/** This phone's own choice. The page loads afresh in the other look. */
export function setSportUi(next: boolean) {
  try {
    localStorage.setItem(KEY, next ? "1" : "0");
  } catch {
    return; // nowhere to keep the choice: stay as it is
  }
  location.reload();
}

/** Pages drawn since this one loaded: 0 while the first is on its way. */
let shown = 0;
export const notePage = () => void shown++;
/**
 * The page the visit begins on, before anything is drawn. The app (and signing in) opens a group
 * at 我的活动; in the new look the visit begins on 今天 instead.
 */
export const arriving = () => shown === 0;

/** A few quiet colours for the round faces with a letter, the same one for a name every time. */
const FACE_HUES = [18, 345, 215, 150, 265, 40, 190, 95];
export function faceHue(name: string): number {
  let n = 0;
  for (const ch of name) n = (n * 31 + ch.codePointAt(0)!) % 997;
  return FACE_HUES[n % FACE_HUES.length]!;
}
