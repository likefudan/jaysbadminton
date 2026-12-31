import type { HomeGroup, RallyMe } from "../../../shared/rallyTypes";
import { MeCard } from "../../Profile";
import { Milestones } from "../../YearReview";
import { t } from "../../lang";
import { type Years, askedOf, dollars, hoursText } from "./mine";

/**
 * The top of Rally's 我的 (Ke Li 2026-12-28: 「Rally 也用同一张卡」): the card a group's 我的 leads with,
 * here with the account on it and this year's numbers over all one's groups. Nothing is picked inside
 * it: one group's own numbers and badges are that group's 我的, a tap on its row below. Someone in one
 * group only has that group's badges here too, as the sum is that group's.
 */
export function MyYear(props: {
  me: RallyMe;
  face: string | null;
  /** 更换头像, once the account's picture is known and there is a group to show it in. */
  onFace?: () => void;
  groups: HomeGroup[];
  years: Years;
  today: string;
}) {
  const mine = askedOf(props.groups);
  // A group that hasn't answered is left out of the sum, and the line below then says of how many it is.
  const got = mine.map((g) => props.years[g.home]).filter((y) => !!y);
  const any = got.length > 0;
  const month = got.flatMap((y) => y.came).filter((d) => d.slice(0, 7) === props.today.slice(0, 7)).length;
  const sum = (of: (y: (typeof got)[number]) => number) => got.reduce((n, y) => n + of(y), 0);
  const all = props.groups.filter((g) => !g.member.pending).length;
  const only = mine.length === 1 && all === 1 ? got[0] : undefined;
  // 最常去的球馆 over all one's groups (Ke Li 2026-12-28): a venue two groups play at counts once, by its
  // name without case, spaces or punctuation, as groups don't write it alike.
  const venues = new Map<string, { name: string; count: number }>();
  for (const v of got.flatMap((y) => y.venues)) {
    const key = v.name.toLowerCase().replace(/[\s\p{P}]/gu, "");
    const had = venues.get(key);
    venues.set(key, { name: had?.name ?? v.name, count: (had?.count ?? 0) + v.count });
  }
  const venue = [...venues.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))[0];
  const tiles = [
    { value: String(sum((y) => y.count)), label: t("次活动") },
    { value: hoursText(sum((y) => y.hours)), label: t("小时在场上") },
    { value: dollars(sum((y) => y.cents)), label: t("今年花费") },
    { value: String(month), label: t("次本月出勤") },
  ];
  return (
    <>
      <MeCard
        name={props.me.email}
        mail
        avatar={props.face}
        under={
          props.onFace && (
            <button type="button" class="link-button me-under" onClick={props.onFace}>
              {t("更换头像")}
            </button>
          )
        }
      >
        {mine.length > 0 && (
          <section class="year-card me-year" aria-label={t("我的数据")}>
            <div class="me-year-head">
              <h3>{t("你的 {year}", { year: props.today.slice(0, 4) })}</h3>
            </div>
            <div class="me-nums">
              {tiles.map((x) => (
                <div key={x.label}>
                  <b>{any ? x.value : "–"}</b>
                  <span>{x.label}</span>
                </div>
              ))}
            </div>
            {venue && (
              <p class="me-venue">
                <b>{venue.name}</b>
                <span>{t("最常去的球馆 · {n} 次", { n: venue.count })}</span>
              </p>
            )}
            {all > 1 && any && (
              <p class="me-sum">
                <span>
                  {got.length < all
                    ? t("{n} 个群的合计，共 {all} 个群", { n: got.length, all })
                    : t("{n} 个群的合计", { n: all })}
                </span>
              </p>
            )}
          </section>
        )}
      </MeCard>
      {only && only.milestones.length > 0 && <Milestones review={only} />}
    </>
  );
}
