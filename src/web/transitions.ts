import { inner, SCOPE } from "./base";
import { sportUi } from "./sport";

type Transitioning = Document & {
  startViewTransition?: (update: () => Promise<void>) => {
    finished: Promise<void>;
    ready?: Promise<void>;
    updateCallbackDone?: Promise<void>;
  };
};

/**
 * The bars that stay put while the page changes. A name may be on one element only, and while the
 * router swaps pages both pages' bars can be there: the last one (the page being shown) keeps it.
 */
function nameBars() {
  const named: [string, string][] = [
    [".topbar", "topbar"],
    [".app-tabs:not(.sp-round)", "app-tabs"],
    // 管理 as a round button beside the capsule (SportBar.tsx).
    [".app-tabs.sp-round", "app-round"],
  ];
  for (const [selector, name] of named) {
    const bars = document.querySelectorAll<HTMLElement>(selector);
    bars.forEach((el, i) => {
      el.style.viewTransitionName = i === bars.length - 1 ? name : "none";
    });
  }
}

/**
 * Going from page to page as in an app (Ke Li 2026-11-15): an event's page slides in from the
 * right, other pages cross-fade. A tap on a link to another page of the site, once everything on
 * the page has had its say (a drag that ends on a card is not a tap), is kept from the router
 * (preact-iso) and handed to it inside the browser's view transition instead. Browsers without
 * view transitions, and people who asked for less motion, go as before. Going back is left to
 * the browser: the iPhone's swipe back brings its own animation.
 */
let route: ((url: string) => void) | null = null;
/** The router's own way to go to a page, from inside it (main.tsx). */
export function setRouter(go: (url: string) => void) {
  route = go;
}

/** The pages the tabs open, and the ones before signing in: not "one level down" from anything. */
const TAB_PAGE = /^\/(me(\/(boards|profile))?|admin\/[^/]+|login|register)?\/?$/;

/**
 * The new look's own back button: the page slides away to the right and the one before shows
 * from under it, the reverse of how it came. `go` leaves the page (history.back(), or the router
 * to a tab's page). The iPhone's edge swipe is the system's and brings its own animation.
 */
export function slideBack(go: () => void) {
  const doc = document as Transitioning;
  if (!doc.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) return go();
  const root = document.documentElement;
  const from = location.href;
  root.dataset.nav = "out";
  const done = () => delete root.dataset.nav;
  try {
    nameBars();
    const t = doc.startViewTransition(
      () =>
        new Promise<void>((drawn) => {
          go();
          // history.back() changes the address a moment later; the router then draws the page.
          let tries = 0;
          const wait = () => {
            if (location.href === from && tries++ < 40) return void setTimeout(wait, 10);
            setTimeout(() =>
              setTimeout(() => {
                nameBars();
                drawn();
              }, 0),
            );
          };
          wait();
        }),
    );
    t.ready?.catch(() => {});
    t.updateCallbackDone?.catch(() => {});
    t.finished.then(done, done);
  } catch {
    done();
    go();
  }
}

export function startTransitions() {
  const doc = document as Transitioning;
  if (!doc.startViewTransition) return;
  // Before the router's own listener on the window: this one is added first.
  addEventListener("click", (e) => {
    if (!route || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.composedPath().find((el) => (el as Element).nodeName === "A" && (el as HTMLAnchorElement).href) as
      | HTMLAnchorElement
      | undefined;
    if (!a || a.origin !== location.origin || a.hasAttribute("download") || !/^(_?self)?$/i.test(a.target)) return;
    if ((a.getAttribute("href") ?? "").startsWith("#")) return;
    if (a.pathname === location.pathname || inner(a.pathname).startsWith("/api/")) return;
    // Another group: another site to the browser, as the router leaves it too.
    if (!SCOPE.test(a.pathname)) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    // The tab bar changes the page at once, as an app's does: nothing to animate.
    if (a.closest(".app-tabs")) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const go = route;
    const url = a.href.replace(location.origin, "");
    const root = document.documentElement;
    // The new look: every page one level down slides in, as an event's page does; the tabs' own
    // pages (reached from a link elsewhere) cross-fade.
    root.dataset.nav = (sportUi() ? !TAB_PAGE.test(inner(a.pathname)) : inner(a.pathname).startsWith("/e/"))
      ? "in"
      : "fade";
    const done = () => delete root.dataset.nav;
    try {
      nameBars();
      const t = doc.startViewTransition?.(() => {
        go(url);
        // The router draws the new page in a moment (no frames are drawn while the browser waits here).
        return new Promise<void>((drawn) =>
          setTimeout(() =>
            setTimeout(() => {
              nameBars();
              drawn();
            }, 0),
          ),
        );
      });
      // A transition that can't run (two pages on screen at once) still changes the page: no error.
      t?.ready?.catch(() => {});
      t?.updateCallbackDone?.catch(() => {});
      t?.finished.then(done, done);
    } catch {
      done();
      go(url);
    }
  });
}
