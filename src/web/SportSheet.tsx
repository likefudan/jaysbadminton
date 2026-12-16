import type { ComponentChildren } from "preact";
import { createPortal } from "preact/compat";
import { useEffect } from "preact/hooks";

/**
 * The new look's sheet: comes up from the bottom over the dimmed page (in the middle on a wide
 * screen). A tap on the dimmed page or Esc closes it, unless `busy`. Drawn on the body itself:
 * inside a bar that blurs what is behind it, "fixed" would mean fixed to the bar.
 */
export function SportSheet(props: { title: string; busy?: boolean; onClose: () => void; children: ComponentChildren }) {
  const close = () => !props.busy && props.onClose();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [props.busy]);
  return createPortal(
    <>
      <div class="sp-sheet-scrim" aria-hidden="true" onClick={close} />
      <div class="sp-bsheet" role="dialog" aria-modal="true" aria-label={props.title}>
        <h3 class="sp-sheet-title">{props.title}</h3>
        {props.children}
      </div>
    </>,
    document.body,
  );
}
