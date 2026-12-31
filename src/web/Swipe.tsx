import { useRef } from "preact/hooks";

/**
 * A row that scrolls sideways, dragged with the mouse: what its element takes (fingers and trackpads
 * scroll it themselves). While dragged it has the class `dragging`.
 */
export function useMouseDrag(row: { current: HTMLElement | null }) {
  const moved = useRef(false);
  function drag(e: PointerEvent) {
    const el = row.current;
    if (!el || e.pointerType !== "mouse" || e.button !== 0) return;
    const x0 = e.clientX;
    const left0 = el.scrollLeft;
    moved.current = false;
    const move = (m: PointerEvent) => {
      const dx = m.clientX - x0;
      if (!moved.current && Math.abs(dx) < 5) return;
      if (!moved.current) {
        moved.current = true;
        el.classList.add("dragging");
      }
      el.scrollLeft = left0 - dx;
    };
    const up = () => {
      el.classList.remove("dragging");
      // The click that follows this pointerup (if any) is swallowed below; forget the drag after it.
      setTimeout(() => {
        moved.current = false;
      });
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", up);
    };
    addEventListener("pointermove", move);
    addEventListener("pointerup", up);
  }
  return {
    onPointerDown: drag,
    onDragStart: (e: Event) => e.preventDefault(),
    onClickCapture: (e: Event) => {
      // A drag that ends on a card isn't a tap on it.
      if (moved.current) {
        e.preventDefault();
        e.stopPropagation();
      }
    },
  };
}
