import { t } from "./lang";
import { allZones, COMMON_ZONES, zoneLabel } from "./zones";

/** A form's field for a group's time zone: the common ones first, then every zone the browser knows. */
export function ZoneSelect(props: { value: string; onChange: (tz: string) => void; label?: string; hint?: string }) {
  const all = allZones();
  const common = COMMON_ZONES.filter((z) => all.includes(z));
  // What the group has is always in the list, also where this browser does not know it.
  const rest = [...new Set([...all, props.value])].filter((z) => !common.includes(z)).sort();
  return (
    <label class="field">
      <span>{props.label ?? t("时区")}</span>
      <select value={props.value} onChange={(e) => props.onChange((e.target as HTMLSelectElement).value)}>
        <optgroup label={t("常用时区")}>
          {common.map((z) => (
            <option key={z} value={z}>
              {zoneLabel(z)}
            </option>
          ))}
        </optgroup>
        <optgroup label={t("其他时区")}>
          {rest.map((z) => (
            <option key={z} value={z}>
              {zoneLabel(z)}
            </option>
          ))}
        </optgroup>
      </select>
      {props.hint && <small class="muted">{props.hint}</small>}
    </label>
  );
}
