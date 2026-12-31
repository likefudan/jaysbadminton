import { t } from "../lang";

/**
 * 保存 under what was typed, which reads 已保存 once it is (until the next change: the page's `saved`).
 * Without `onSave` it submits the form it is in. Switches have none: they save as they are turned.
 */
export function SaveButton(props: {
  busy: boolean;
  saved: boolean;
  onSave?: () => void;
  disabled?: boolean;
  /** The white one some cards still have. */
  quiet?: boolean;
}) {
  return (
    <button
      type={props.onSave ? "button" : "submit"}
      class={props.quiet ? "button secondary block" : "button block"}
      disabled={props.busy || props.disabled}
      onClick={props.onSave}
    >
      {props.saved ? t("已保存") : t("保存")}
    </button>
  );
}
