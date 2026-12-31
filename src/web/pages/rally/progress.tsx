import type { HomeGroup } from "../../../shared/rallyTypes";
import { weekStreak } from "../../../shared/streak";
import { t } from "../../lang";
import { askedOf, useYears } from "./mine";

/**
 * 我的进度 on 今天 (Ke Li 2026-12-30): this month's and this year's 出勤 and the weeks in a row over all one's
 * groups, as 我的 counts them. No badge to reach and no goal here (Ke Li, the same day: everyone plays for
 * something else); the badges are on each group's 我的.
 */
export function Progress({ groups, today }: { groups: HomeGroup[]; today: string }) {
  const years = useYears(groups, false);
  const came = askedOf(groups).flatMap((g) => years[g.home]?.came ?? []);
  // Nothing to say before the first time, nor until a group has answered.
  if (came.length === 0) return null;
  const since = (start: string) => came.filter((d) => d.startsWith(start)).length;
  const tiles = [
    { value: since(today.slice(0, 7)), unit: t("次"), label: t("本月出勤") },
    { value: weekStreak(came, today), unit: t("周"), label: t("连续出勤") },
    { value: since(today.slice(0, 4)), unit: t("次"), label: t("今年出勤") },
  ];
  return (
    <section class="card td-prog" aria-label={t("我的进度")}>
      <div class="td-prog-nums">
        {tiles.map((x) => (
          <div key={x.label}>
            <b>
              {x.value}
              <small>{x.unit}</small>
            </b>
            <span>{x.label}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
