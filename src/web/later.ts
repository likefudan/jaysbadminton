import { h, type ComponentType } from "preact";
import { useEffect, useState } from "preact/hooks";

/**
 * Pages most visitors never open download when first opened: the 管理页 with its texts (over half
 * of all the code), and the privacy policy and terms. After a new release the old files are gone,
 * so a page left open since before it fails to fetch them: load the site afresh, once.
 */
export function later<T>(load: () => Promise<T>): () => Promise<T> {
  return () =>
    load().catch((err) => {
      // Offline: a reload cannot fetch a new release; let callers show the page without this chunk.
      if (navigator.onLine === false) throw err;
      const KEY = "reloaded-for-code";
      let last = 0;
      try {
        last = Number(sessionStorage.getItem(KEY)) || 0;
        if (Date.now() - last > 60_000) sessionStorage.setItem(KEY, String(Date.now()));
      } catch {
        last = Date.now(); // no storage to remember the reload in: don't risk reloading for ever
      }
      if (Date.now() - last > 60_000) location.reload();
      throw err;
    });
}

/**
 * The page once its code is here, nothing until then. Not preact-iso's lazy(): a route that
 * suspends keeps the page before it on screen as well, and going back through the 管理页's own
 * levels left two of them showing.
 */
export function page<M, P>(load: () => Promise<M>, pick: (m: M) => ComponentType<P>) {
  let Loaded: ComponentType<P> | null = null;
  return function Page(props: P) {
    const [, redraw] = useState(0);
    useEffect(() => {
      if (!Loaded)
        void load().then(
          (m) => {
            Loaded = pick(m);
            redraw((n) => n + 1);
          },
          () => {}, // later() is reloading the site
        );
    }, []);
    return Loaded ? h(Loaded as ComponentType<object>, props as object) : null;
  };
}
