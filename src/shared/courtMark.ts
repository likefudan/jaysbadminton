/**
 * The app's mark (Ke Li 2026-12-26): a corner of the badminton court that the event posters carry
 * (CourtLines in pages/Today.tsx: the same court, tilted the same 18°), enlarged until one service box
 * fills the icon, and a shuttle standing in that box, cork down, clear of every line. One drawing for
 * the home-screen icons (scripts/app-icons.mjs), the top bar and the 外观 picker (CourtMark.tsx), in a 512 × 512 box.
 */
export const MARK = {
  /** The court in the poster's own units (200 × 220), before the tilt. */
  frame: { x: 30, y: 10, width: 140, height: 200, rx: 3 },
  /** Centre line (it stops at the short service lines) and the two short service lines. */
  lines: "M100 10v72M100 138v72M30 82h140M30 138h140",
  net: "M30 110h140",
  tilt: "rotate(18 100 110)",
  /** Puts the middle of the far right service box at (310, 225). */
  place: "translate(-317.71 -20.59) scale(4.1)",
  lineWidth: 6.34,
  netWidth: 8.56,
  /** The shuttle: three feather panels with a slit between them, and the cork. */
  shuttle: "translate(310 239.56) scale(1.12)",
  feathers:
    "M-26 22L-66 -78L-62.8 -80.9L-59.6 -83.2L-56.3 -84.9L-53 -86L-49.8 -86.5L-46.4 -86.4L-43.1 -85.7L-39.8 -84.4L-36.4 -82.5L-33 -80L-29.6 -82.9L-26.9 -84.8L-13.3 22ZM-20.2 -87.8L-19.6 -88L-16.2 -88.5L-13 -88.4L-9.7 -87.7L-6.4 -86.4L-3.2 -84.5L0 -82L3.2 -84.5L6.4 -86.4L9.7 -87.7L13 -88.4L16.2 -88.5L19.6 -88L20.2 -87.8L6.2 22L-6.2 22ZM26.9 -84.8L29.6 -82.9L33 -80L36.4 -82.5L39.8 -84.4L43.1 -85.7L46.4 -86.4L49.8 -86.5L53 -86L56.3 -84.9L59.6 -83.2L62.8 -80.9L66 -78L26 22L13.3 22Z",
  cork: "M-30 30H30V40A30 30 0 0 1 -30 40Z",
} as const;

/**
 * The mark as SVG markup, to go inside a 512 × 512 viewBox. `ballClass` names the shuttle, for a page
 * whose stylesheet colours it (the release site and Rally's first page, drawn as text).
 */
export function courtMarkSvg(line: string, ball: string, ballClass?: string): string {
  const f = MARK.frame;
  return (
    `<g transform="${MARK.place}"><g transform="${MARK.tilt}" fill="none" stroke="${line}" stroke-linejoin="round">` +
    `<rect x="${f.x}" y="${f.y}" width="${f.width}" height="${f.height}" rx="${f.rx}" stroke-width="${MARK.lineWidth}"/>` +
    `<path d="${MARK.lines}" stroke-width="${MARK.lineWidth}"/><path d="${MARK.net}" stroke-width="${MARK.netWidth}"/></g></g>` +
    `<g transform="${MARK.shuttle}" fill="${ball}"${ballClass ? ` class="${ballClass}"` : ""}><path d="${MARK.feathers}"/><path d="${MARK.cork}"/></g>`
  );
}

/**
 * A whole icon: the mark on its background, lighter at the top left. `rx` rounds the corners (the
 * favicon and the plain icon); the home-screen files are square and the phone rounds them.
 */
export function appIconSvg(c: { swatch: readonly [string, string]; line: string; ball: string }, rx = 0): string {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><defs>` +
    `<linearGradient id="t" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c.swatch[0]}"/><stop offset="1" stop-color="${c.swatch[1]}"/></linearGradient>` +
    `<clipPath id="c"><rect width="512" height="512" rx="${rx}"/></clipPath></defs>` +
    `<g clip-path="url(#c)"><rect width="512" height="512" fill="url(#t)"/>${courtMarkSvg(c.line, c.ball)}</g></svg>\n`
  );
}
