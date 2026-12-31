import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import { api } from "../../../api";
import { Card, Field, typedNumber, useAction } from "../../../components";
import { Oops } from "../../../ui/Oops";
import { SaveButton } from "../../../ui/SaveButton";
import { Switch } from "../../../ui/Switch";
import type { GeneralSettings } from "./common";

/**
 * The cards of 设置: most settings are one of these three. `name` is the setting's own on the server
 * (SETTINGS in src/worker/groupSettings.ts), and what it is now comes with the page.
 */
type Name = Extract<keyof GeneralSettings, string> | "likeHours" | "likePct";

/** Something chosen saves at once, and goes back to what it was when that fails. */
function useSetting<T>(base: string, name: Name, initial: T) {
  const [value, setValue] = useState(initial);
  const { busy, error, run } = useAction();
  async function save(v: T) {
    const was = value;
    setValue(v);
    if (!(await run(() => api(`${base}/settings`, { [name]: v })))) setValue(was);
  }
  return { value, busy, error, save };
}

/** On or off. `note` says more of it, by what it is now. */
export function SwitchCard(props: {
  base: string;
  name: Name;
  initial: boolean;
  title: string;
  label: string;
  note: (on: boolean) => string;
}) {
  const s = useSetting(props.base, props.name, props.initial);
  return (
    <Card title={props.title}>
      <label class="switch-card plain">
        <span>
          <strong>{props.label}</strong>
          <small>{props.note(s.value)}</small>
        </span>
        <Switch on={s.value} disabled={s.busy} onTurn={s.save} />
      </label>
      <Oops error={s.error} />
    </Card>
  );
}

/** One of a few, side by side. */
export function ChoiceCard<T extends string | number | boolean>(props: {
  base: string;
  name: Name;
  initial: T;
  title: string;
  choices: [value: T, label: string][];
  before?: string;
  note?: (value: T) => string;
}) {
  const s = useSetting(props.base, props.name, props.initial);
  return (
    <Card title={props.title}>
      {props.before && <p class="muted small">{props.before}</p>}
      <div class="seg" role="group" aria-label={props.title}>
        {props.choices.map(([v, label]) => (
          <button
            key={String(v)}
            type="button"
            class={s.value === v ? "on" : ""}
            disabled={s.busy}
            onClick={() => s.save(v)}
          >
            {label}
          </button>
        ))}
      </div>
      {props.note && <p class="muted small">{props.note(s.value)}</p>}
      <Oops error={s.error} />
    </Card>
  );
}

/** One number or more, typed and saved together: only those that changed are sent, so 群操作记录 names just them. */
export function NumbersCard(props: {
  base: string;
  title: string;
  numbers: {
    name: Name;
    initial: number;
    label: string;
    hint?: string;
    /** What is wrong with it, before it is sent (NaN: the box is empty). */
    check?: (n: number) => string | null;
  }[];
  note?: ComponentChildren;
  quiet?: boolean;
}) {
  // What is saved now, so putting a value back after a save still sends it.
  const [kept, setKept] = useState(() => props.numbers.map((n) => String(n.initial)));
  const [typed, setTyped] = useState(kept);
  const [saved, setSaved] = useState(false);
  const { busy, error, run, setError } = useAction();
  async function save() {
    const wrong = props.numbers.map((n, i) => n.check?.(typedNumber(typed[i]!))).find(Boolean);
    if (wrong) return setError(wrong);
    const body = Object.fromEntries(
      props.numbers.flatMap((n, i) => (typed[i] === kept[i] ? [] : [[n.name, typedNumber(typed[i]!)]])),
    );
    if (await run(() => api(`${props.base}/settings`, body))) {
      setKept(typed);
      setSaved(true);
    }
  }
  return (
    <Card title={props.title}>
      {props.numbers.map((n, i) => (
        <Field
          key={n.name}
          label={n.label}
          type="number"
          value={typed[i]!}
          onInput={(v) => {
            setTyped(typed.map((was, at) => (at === i ? v : was)));
            setSaved(false);
          }}
          hint={n.hint}
        />
      ))}
      {props.note && <p class="muted small">{props.note}</p>}
      <Oops error={error} />
      <SaveButton busy={busy} saved={saved} quiet={props.quiet} onSave={save} />
    </Card>
  );
}
