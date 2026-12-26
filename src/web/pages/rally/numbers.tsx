import { useState } from "preact/hooks";
import { weekStreak } from "../../../shared/streak";
import { t } from "../../lang";
import { Stat } from "../Today";
import { Picker } from "./boards";
import type { HomeGroup } from "./common";
import { type Years, askedOf, hoursText } from "./mine";

/**
 * 我的数据 on 活动 (Ke Li 2026-12-26: 「能合计的合计，不能合计的选了群再显示」): three numbers over all one's
 * groups, and a small menu in the card to see one group's instead, which then has the weeks in a row too.
 * The menu changes only this card, never the events below, and the choice is kept on the phone.
 */
const KEPT = "numbers-group";
function kept(): string {
  try {
    return localStorage.getItem(KEPT) ?? "";
  } catch {
    return "";
  }
}
function keep(home: string) {
  try {
    localStorage.setItem(KEPT, home);
  } catch {
    // nowhere to keep it: the card opens on 全部群
  }
}

const TICK = <path d="M5 12.5l4.5 4.5L19 7.5" />;
const BARS = <path d="M5 20V11M12 20V4M19 20v-6" />;
const FLAME = (
  <path d="M12 3c1 3.5 4.5 5 4.5 9.2A4.5 4.5 0 0 1 12 17a4.5 4.5 0 0 1-4.5-4.800c0-1.700.8-2.700 1.700-3.700.3 1.300 1 2 1.800 2.200C10.500 8 11 5.500 12 3zM7.500 20.500h9" />
);

export function MyNumbers(props: { groups: HomeGroup[]; years: Years; today: string }) {
  const [home, setHome] = useState(kept);
  const mine = askedOf(props.groups);
  if (mine.length === 0) return null;
  const on = mine.find((g) => g.home === home) ?? null;
  const read = (on ? [on] : mine).map((g) => props.years[g.home]);
  // A dash until every group asked has answered: half a sum would read as the whole.
  const got = read.every((y) => !!y) ? read.map((y) => y!) : null;
  const came = got?.flatMap((y) => y.came);
  const month = came?.filter((d) => d.slice(0, 7) === props.today.slice(0, 7)).length;
  const year = came?.filter((d) => d.slice(0, 4) === props.today.slice(0, 4)).length;
  const hours = got && hoursText(got.reduce((n, y) => n + y.hours, 0));
  return (
    <section class="card rn" aria-label={t("我的数据")}>
      <div class="rn-head">
        <h2>{t("我的数据")}</h2>
        <Picker
          all
          groups={mine}
          on={on}
          pick={(g) => {
            keep(g?.home ?? "");
            setHome(g?.home ?? "");
          }}
        />
      </div>
      <div class="sp-trio">
        <Stat value={month} unit={t("次")} label={t("本月出勤")} icon={TICK} />
        {on ? (
          <Stat value={came && weekStreak(came, props.today)} unit={t("周")} label={t("连续出勤")} icon={FLAME} />
        ) : (
          <Stat value={hours} unit="h" label={t("今年时长")} icon={null} />
        )}
        <Stat value={year} unit={t("次")} label={t("今年出勤")} icon={BARS} />
      </div>
    </section>
  );
}
