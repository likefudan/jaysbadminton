import { useState } from "preact/hooks";
import { weekStreak } from "../../../shared/streak";
import { t } from "../../lang";
import { Stat } from "../Today";
import { Picker } from "./boards";
import type { HomeGroup } from "./common";
import { type Years, askedOf, dollars, hoursText } from "./mine";

/**
 * 我的数据 on 我的 (Ke Li 2026-12-26: 「把我的数据放到“我的”里面」, and before it 「能合计的合计，不能合计的选了群再显示」):
 * one card for what 活动 had as 我的数据 and 我的 as 今年合计. The numbers over all one's groups, and a small
 * menu in the card to see one group's instead, which then has the weeks in a row too. The choice is kept
 * on the phone.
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
  // A group that hasn't answered is left out of the sum, and the line below then says of how many it is.
  const got = (on ? [on] : mine).map((g) => props.years[g.home]).filter((y) => !!y);
  const any = got.length > 0;
  const came = got.flatMap((y) => y.came);
  const month = came.filter((d) => d.slice(0, 7) === props.today.slice(0, 7)).length;
  const sum = (of: (y: (typeof got)[number]) => number) => got.reduce((n, y) => n + of(y), 0);
  const all = props.groups.filter((g) => !g.member.pending).length;
  return (
    <section class="card rn" aria-label={t("我的数据")}>
      <div class="rn-head">
        <h2>{t("我的数据")}</h2>
        {mine.length > 1 && (
          <Picker
            all
            groups={mine}
            on={on}
            pick={(g) => {
              keep(g?.home ?? "");
              setHome(g?.home ?? "");
            }}
          />
        )}
      </div>
      <div class="rn-tiles">
        <Stat value={any ? month : null} unit={t("次")} label={t("本月出勤")} icon={TICK} />
        <Stat value={any ? sum((y) => y.count) : null} unit={t("次")} label={t("今年出勤")} icon={BARS} />
        {/* No drawing beside these two: a long number needs the tile's whole width. */}
        <Stat value={any ? hoursText(sum((y) => y.hours)) : null} unit="h" label={t("今年时长")} icon={null} />
        <Stat value={any ? dollars(sum((y) => y.cents)) : null} unit="" label={t("今年花费")} icon={null} />
        {on && (
          <Stat value={any ? weekStreak(came, props.today) : null} unit={t("周")} label={t("连续出勤")} icon={FLAME} />
        )}
      </div>
      {!on && all > 1 && any && (
        <p class="muted small">
          {got.length < all
            ? t("{n} 个群的合计，共 {all} 个群", { n: got.length, all })
            : t("{n} 个群的合计", { n: all })}
        </p>
      )}
    </section>
  );
}
