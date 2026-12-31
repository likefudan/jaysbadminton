import type { ComponentChildren } from "preact";
import type { Loaded } from "../../../hooks";
import { t } from "../../../i18n";
import { SubBar } from "../../../SubBar";

/** A second-level page under 设置: the way back and its name. */
export function SubPage(props: { title: string; back: () => void; backLabel?: string; children: ComponentChildren }) {
  return (
    <>
      <SubBar back={props.back} label={props.backLabel ?? t("设置")} title={props.title} />
      {props.children}
    </>
  );
}

/** A checklist step's state: undefined while loading; a status that failed to load counts as not done. */
export function done<T, R>(loaded: Loaded<T>, test: (data: T) => R): R | false | undefined {
  if (loaded.state === "ok") return test(loaded.data);
  return loaded.state === "error" ? false : undefined;
}
