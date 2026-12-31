import { useBackCloses } from "./backCloses";
import { t } from "./i18n";
import type { ComponentChildren } from "preact";
import { createPortal } from "preact/compat";
import { useEffect } from "preact/hooks";

/**
 * A sheet: comes up from the bottom over the dimmed page (in the middle on a wide
 * screen). A tap on the dimmed page or Esc closes it, unless `busy`. Drawn on the body itself:
 * inside a bar that blurs what is behind it, "fixed" would mean fixed to the bar.
 */
export function SportSheet(props: { title: string; busy?: boolean; onClose: () => void; children: ComponentChildren }) {
  const close = useClose(props);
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

/** A tap on the dimmed page, the ✕, Esc or the system's back, unless what is on the sheet is being saved. */
function useClose(props: { busy?: boolean; onClose: () => void }) {
  const close = () => !props.busy && props.onClose();
  useBackCloses(close);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [props.busy]);
  return close;
}

/**
 * The sheet with something to fill in (报名, a past event's 自付费用): a second line under its title and
 * a ✕. Within the page, where the pages' form styles reach it; over the page and its tabs.
 */
export function FormSheet(props: {
  title: string;
  sub: ComponentChildren;
  busy?: boolean;
  onClose: () => void;
  class?: string;
  /** The colour of the group it is about. */
  colour?: string;
  children: ComponentChildren;
}) {
  const close = useClose(props);
  return createPortal(
    <>
      <div class="sp-sheet-scrim" aria-hidden="true" onClick={close} />
      <div
        class={props.class ? `ev-edit rs-signup ${props.class}` : "ev-edit rs-signup"}
        role="dialog"
        aria-modal="true"
        aria-label={props.title}
        style={props.colour ? { "--g": props.colour } : undefined}
      >
        <h3 class="sp-sheet-title">
          {props.title}
          <small>{props.sub}</small>
        </h3>
        {props.children}
        <SheetClose disabled={props.busy} onClick={close} />
      </div>
    </>,
    document.querySelector(".page.sp") ?? document.body,
  );
}

/** The ✕ at a sheet's top right (12/24 component standard). */
export function SheetClose(props: { disabled?: boolean; onClick: () => void }) {
  return (
    <button type="button" class="sp-sheet-x" aria-label={t("返回")} disabled={props.disabled} onClick={props.onClick}>
      <svg viewBox="0 0 14 14" width="13" height="13" aria-hidden="true">
        <path d="M2 2l10 10M12 2L2 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
      </svg>
    </button>
  );
}
