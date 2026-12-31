import { useLayoutEffect, useRef } from "preact/hooks";

/** What lies over the page with a history entry of its own (a Panel, a sheet), the last on top. */
type Layer = { mark: string; back: () => void; popped: boolean };
const layers: Layer[] = [];

/** Resolves once the history.back() of a layer just closed has arrived; null when none is on its way. */
let leaving: Promise<void> | null = null;

/**
 * Runs `go`, which moves through or rewrites the history, once no closed layer's own entry is still
 * being taken off: at once as a rule. history.back() only arrives a moment later, so a step taken
 * right after 完成 (新建活动: 完成 on 标题和备注, then 创建活动 answered before the back arrived) rewrote
 * the panel's entry instead of the page's, and the back then led away from the page just opened.
 */
export function afterPanels(go: () => void) {
  if (leaving) void leaving.then(() => afterPanels(go));
  else go();
}

// The system's back arrived: whatever lies above the entry we are on now goes, the top one first.
function onPop() {
  const at = layers.findIndex((l) => l.mark === history.state?.panel);
  for (const l of layers.slice(at + 1).reverse()) {
    l.popped = true;
    l.back();
  }
}

/**
 * The system's back (Android's back button, the iPhone's edge swipe, in Safari and in the home-screen
 * app alike) closes what is open over the page instead of leaving the page: a history entry of its
 * own while it is open, taken off again when it closes another way. `onBack` may leave it open (a
 * sheet that is saving); its entry is spent all the same.
 */
export function useBackCloses(onBack: () => void) {
  const back = useRef(onBack);
  back.current = onBack;
  // Before paint, with the layer's own keys (Panel.tsx).
  useLayoutEffect(() => {
    const mark = `panel-${Date.now()}-${Math.random()}`;
    const me: Layer = { mark, back: () => back.current(), popped: false };
    if (!layers.length) addEventListener("popstate", onPop);
    layers.push(me);
    history.pushState({ ...(history.state ?? {}), panel: mark }, "");
    return () => {
      layers.splice(layers.indexOf(me), 1);
      if (!layers.length) removeEventListener("popstate", onPop);
      // Closed with 返回, ✕ or Esc: take our entry off again. Not if a link inside moved on.
      if (me.popped || history.state?.panel !== mark) return;
      const before = leaving;
      const gone = new Promise<void>((done) => {
        // The timer is for a back that never arrives (the page being left); nothing waits for long.
        const timer = setTimeout(arrived, 1000);
        function arrived() {
          clearTimeout(timer);
          removeEventListener("popstate", arrived);
          done();
        }
        addEventListener("popstate", arrived);
      }).then(() => before ?? undefined);
      leaving = gone;
      void gone.then(() => {
        if (leaving === gone) leaving = null;
      });
      history.back();
    };
  }, []);
}
