/**
 * The one switch of every page. It turns something on or off at once: `onTurn` saves it, and puts it
 * back when that fails. Inside a <label> its name is the label's; by itself it needs `label`.
 */
export function Switch(props: { on: boolean; onTurn: (on: boolean) => void; disabled?: boolean; label?: string }) {
  return (
    <input
      type="checkbox"
      role="switch"
      aria-label={props.label}
      aria-checked={props.on}
      checked={props.on}
      disabled={props.disabled}
      onChange={(e) => props.onTurn((e.target as HTMLInputElement).checked)}
    />
  );
}
