import { KIND_ZH, type Kind } from "../shared/tournament";
import { t } from "./lang";

/** What a 比赛 is of, behind a cup: 混双. An ordinary event has no such mark, so the
 * two are told apart. A tag before its name on a low card, a `chip` on the large one. */
export const KindTag = ({ kind, chip }: { kind: Kind; chip?: boolean }) => (
  <span class={chip ? "sp-chip sp-kind" : "kind-tag"}>
    <svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true">
      <path
        fill="none"
        stroke="currentColor"
        stroke-width="2.4"
        stroke-linecap="round"
        stroke-linejoin="round"
        d="M8 4h8v5a4 4 0 0 1-8 0zM8 5H4.5v1A3.5 3.5 0 0 0 8 9.5M16 5h3.5v1A3.5 3.5 0 0 1 16 9.5M12 13v4M8.5 20h7"
      />
    </svg>
    {t(KIND_ZH[kind])}
  </span>
);
