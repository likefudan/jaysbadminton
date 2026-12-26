import { type ComponentChildren, toChildArray } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { t } from "./i18n";
import { useMouseDrag } from "./Swipe";

/**
 * Large cards side by side, one at a time: the next one's edge shows and dots under them say how many,
 * so it reads as something to swipe (Ke Li 2026-12-26). Fingers and trackpads scroll it; with a mouse
 * ‹ › float over its sides and it can be dragged; with the keyboard, ← and →. One card alone is
 * shown as it is.
 */
export function Carousel(props: { label: string; children: ComponentChildren }) {
  const slides = toChildArray(props.children);
  const row = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);
  const dragging = useMouseDrag(row);
  // The card it is turning to, while it still scrolls there: a second press goes on from it.
  const aim = useRef<number | null>(null);

  /** Where each card starts, as a scroll position. */
  function stops(el: HTMLElement): number[] {
    const first = (el.firstElementChild as HTMLElement | null)?.offsetLeft ?? 0;
    const max = el.scrollWidth - el.clientWidth;
    return Array.from(el.children, (c) => Math.min((c as HTMLElement).offsetLeft - first, max));
  }
  function measure() {
    const el = row.current;
    if (!el) return;
    const all = stops(el);
    let near = 0;
    for (let i = 1; i < all.length; i++)
      if (Math.abs(all[i]! - el.scrollLeft) < Math.abs(all[near]! - el.scrollLeft) - 1) near = i;
    // At the end the last card is the one shown, though the one before it starts at the same place.
    if (el.scrollLeft >= el.scrollWidth - el.clientWidth - 2) near = all.length - 1;
    if (near === aim.current) aim.current = null;
    setAt(near);
  }
  useEffect(() => {
    measure();
    addEventListener("resize", measure);
    return () => removeEventListener("resize", measure);
  });
  const turn = (by: 1 | -1) => go((aim.current ?? at) + by);
  function go(i: number) {
    const el = row.current;
    if (!el || i < 0 || i >= slides.length) return;
    aim.current = i;
    el.scrollTo({ left: stops(el)[i], behavior: "smooth" });
  }

  if (slides.length < 2) return <>{slides}</>;
  return (
    <div class="car" role="group" aria-roledescription="carousel" aria-label={props.label}>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: a row to scroll; ← and → turn its cards, the mouse drags it */}
      <div
        ref={row}
        class="car-row"
        // biome-ignore lint/a11y/noNoninteractiveTabindex: the keys need it focused, as any row that scrolls is
        tabIndex={0}
        onScroll={measure}
        onKeyDown={(e) => {
          if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
          e.preventDefault();
          turn(e.key === "ArrowRight" ? 1 : -1);
        }}
        {...dragging}
        onPointerDown={(e) => {
          aim.current = null;
          dragging.onPointerDown(e);
        }}
      >
        {slides}
      </div>
      <button
        type="button"
        class="car-arrow prev"
        aria-label={t("上一页")}
        disabled={at === 0}
        onClick={() => turn(-1)}
      >
        ‹
      </button>
      <button
        type="button"
        class="car-arrow next"
        aria-label={t("下一页")}
        disabled={at === slides.length - 1}
        onClick={() => turn(1)}
      >
        ›
      </button>
      <div class="car-dots" aria-hidden="true">
        {slides.map((_, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: the dots are only counted
          <i key={i} class={i === at ? "on" : undefined} />
        ))}
      </div>
    </div>
  );
}
