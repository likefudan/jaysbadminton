// Draws every icon file from the one mark in src/shared/courtMark.ts, so the home-screen icons, the
// favicons, the share pictures' logo and the iPhone app's icon can't drift apart from the top bar's.
//   - src/web/public/: the usual icons, in the default scheme's colours (shared/themes.ts DEFAULT_THEME)
//   - src/web/public/favicon-staging.svg: the test site's, violet on purpose
//   - src/web/public/site-icons/<colour>/: for a site whose sites.json entry has "icon": "<colour>"
//   - ios-app/…/AppIcon.appiconset/AppIcon-512@2x.png: the iPhone app's (1024 px, no transparency)
// Usage (needs Playwright's Chromium; Node 22.18+ reads the .ts files as they are):
//   node scripts/app-icons.mjs
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";
import { appIconSvg } from "../src/shared/courtMark.ts";
import { DEFAULT_THEME, themeById } from "../src/shared/themes.ts";

const root = new URL("..", import.meta.url).pathname;
const pub = `${root}src/web/public`;
const white = (a, b) => ({ swatch: [a, b], line: "#ffffff", ball: "#ffffff" });
/** The colours of a site with an icon of its own, as they were under the old drawing. */
const SITES = {
  blue: white("#8db8ec", "#4a7fc4"),
  green: white("#8fd0a2", "#46a066"),
  purple: white("#c4a5c8", "#916a96"),
};
const STAGING = white("#9b8af5", "#6552bd");

// PW_CHROMIUM_PATH: a Chromium already on the machine, as for the e2e tests.
const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined });
async function shot(svg, size, file, jpeg = false) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  const src = `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
  await page.setContent(
    `<html><body style="margin:0;background:transparent"><img width="${size}" height="${size}" src="${src}"></body></html>`,
  );
  await page.waitForTimeout(100);
  await page.screenshot({
    path: file,
    omitBackground: !jpeg,
    type: jpeg ? "jpeg" : "png",
    quality: jpeg ? 90 : undefined,
  });
  await page.close();
}

/** One site's files: rounded where the file is shown as it is, square where the phone rounds it. */
async function set(dir, colours) {
  mkdirSync(dir, { recursive: true });
  const round = appIconSvg(colours, 112);
  const square = appIconSvg(colours);
  writeFileSync(`${dir}/icon.svg`, round);
  writeFileSync(`${dir}/favicon.svg`, round);
  await shot(round, 192, `${dir}/icon-192.png`);
  await shot(round, 512, `${dir}/icon-512.png`);
  await shot(square, 512, `${dir}/icon-maskable-512.png`);
  await shot(square, 180, `${dir}/apple-touch-icon.png`);
  await shot(square, 600, `${dir}/og-image.jpg`, true);
  return square;
}

const square = await set(pub, themeById(DEFAULT_THEME));
writeFileSync(`${pub}/favicon-staging.svg`, appIconSvg(STAGING, 112));
for (const [name, colours] of Object.entries(SITES)) await set(`${pub}/site-icons/${name}`, colours);

// The App Store refuses an icon with transparency, so this one is drawn on an opaque page.
const page = await browser.newPage({ viewport: { width: 1024, height: 1024 } });
await page.setContent(
  `<html><body style="margin:0;background:#0b0c10"><img width="1024" height="1024" src="data:image/svg+xml;base64,${Buffer.from(square).toString("base64")}"></body></html>`,
);
await page.waitForTimeout(100);
await page.screenshot({
  path: `${root}ios-app/ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png`,
  omitBackground: false,
});
await browser.close();
