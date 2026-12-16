import { standalone } from "./Install";

/**
 * Opened as an app (the iPhone/Android app, or added to the home screen): no pinch or double-tap
 * zoom, as in a native app (Ke Li 2026-12-16). In a browser tab zoom stays, for anyone who needs the
 * text larger; Safari doesn't let a page turn it off there anyway.
 */
export function noZoomInApp() {
  if (!standalone()) return;
  document
    .querySelector('meta[name="viewport"]')
    ?.setAttribute(
      "content",
      "width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover",
    );
  document.documentElement.classList.add("no-zoom");
  // Safari's own pinch events: a home-screen web app may still zoom without this.
  const stop = (e: Event) => e.preventDefault();
  for (const name of ["gesturestart", "gesturechange", "gestureend"])
    document.addEventListener(name, stop, { passive: false });
}
