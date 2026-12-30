import { MILESTONES } from "../../../shared/milestones";
import { weekStreak } from "../../../shared/streak";
import { t } from "../../lang";
import { type HomeGroup, named } from "./common";
import { askedOf, useYears } from "./mine";

const TIERS = MILESTONES.find((m) => m.key === "attendance")!.tiers;

/**
 * 我的进度 on 今天 (Ke Li 2026-12-30): this month's and this year's 出勤 and the weeks in a row over all one's
 * groups, and the 出勤 badge one is nearest to, which is a group's own. All of it is what 我的 shows already.
 */
export function Progress({ groups, today }: { groups: HomeGroup[]; today: string }) {
  const years = useYears(groups, false);
  const got = askedOf(groups).flatMap((g) => (years[g.home] ? [{ g, y: years[g.home]! }] : []));
  const came = got.flatMap(({ y }) => y.came);
  // Nothing to say before the first time, nor until a group has answered.
  if (came.length === 0) return null;
  const since = (start: string) => came.filter((d) => d.startsWith(start)).length;
  const next = got
    .flatMap(({ g, y }) => {
      const value = y.milestones.find((m) => m.key === "attendance")?.value ?? 0;
      const goal = TIERS.find((tier) => tier > value);
      return value > 0 && goal ? [{ g, value, goal, left: goal - value }] : [];
    })
    .sort((a, b) => a.left - b.left)[0];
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
      {next && (
        <>
          <div class="td-prog-bar" aria-hidden="true">
            <i style={{ width: `${(next.value / next.goal) * 100}%` }} />
          </div>
          <p>
            <span>{t("{name} 出勤里程碑", { name: named(next.g.name) })}</span>
            <span>{t("{n} / {goal}，还差 {left} 次", { n: next.value, goal: next.goal, left: next.left })}</span>
          </p>
        </>
      )}
    </section>
  );
}
