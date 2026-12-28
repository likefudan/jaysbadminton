/**
 * 运动风 (Ke Li 2026-12-15, 方案 C): the look of every site, in the app and a browser alike. It began as
 * a trial each phone turned on for itself, became what everyone gets on 2026-12-24, and since
 * 2026-12-28 is the only look (Ke Li: 「把这个选项去掉了，就用新界面」): a phone that had turned it off gets
 * it too. The old pages are still in the code until they are deleted in a second step.
 */
const KEY = "ui-sport";

/** Only the browser tests on this machine can still ask for the old pages, while those are in the code. */
function oldForTests(): boolean {
  try {
    return location.hostname === "localhost" && localStorage.getItem(KEY) === "0";
  } catch {
    return false;
  }
}

/** Decided once as the page loads: the pages and the shell around them are drawn one way or the other. */
const on = typeof document !== "undefined" && !oldForTests();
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
