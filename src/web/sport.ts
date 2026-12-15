import { capApp } from "./native";

/**
 * 运动风 (Ke Li 2026-12-15, 方案 C): the new look, a page at a time. First in the app only; once it
 * is whole it opens for the website too and the old pages go. While it is being built it is on by
 * itself only on the test site, in the app and in a browser alike (Ke Li 2026-12-15: the two are
 * built together and look the same); on the groups' own sites this phone's switch in the app
 * (我的 › 设置) turns it on, so a release of a half-built step changes nothing for anyone.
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

const testSite = () => location.hostname.startsWith("staging.");

/** Decided once as the page loads: the pages and the shell around them are drawn one way or the other. */
const on = typeof document !== "undefined" && (chosen() ?? testSite());
if (on) document.documentElement.classList.add("sport");

export const sportUi = () => on;
/**
 * Where the switch itself is shown (我的 › 设置): in the app, and on the test site in a browser
 * too, where the website's version of the new look is tried before it opens for everyone.
 */
export const sportOffered = () => capApp() || testSite();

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
