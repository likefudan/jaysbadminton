import { useState } from "preact/hooks";
import type { BoardKey, HomeResponse, Leaderboard, MeResponse, RankEntry } from "../../shared/types";
import { Avatar } from "../Avatar";
import { BOARDS, type Period, listOf, valueText } from "../Boards";
import { Empty, Load, Page } from "../components";
import { useApi } from "../hooks";
import { t } from "../i18n";
import { buzz } from "../native";

/**
 * 排行榜 in the new look (方案 C, Ke Li 2026-12-15): the same boards as the podium ones
 * (Boards.tsx), drawn as a race. First place on a dark card with a big 1, everyone after as a
 * bar as long as their share of first place's count, the member's own row in the group's colour.
 */
export function SportBoards() {
  const [home] = useApi<HomeResponse>("/api/public/home");
  const [me] = useApi<MeResponse>("/api/m/session/me");
  return (
    <Page title={t("排行榜")} bare oneColumn>
      <Load result={home}>
        {(d) =>
          d.leaderboard ? (
            <Race board={d.leaderboard} me={me.state === "ok" ? me.data.username : null} />
          ) : (
            <Empty>{t("这段时间还没有人上榜")}</Empty>
          )
        }
      </Load>
    </Page>
  );
}

function Race(props: { board: Leaderboard; me: string | null }) {
  const keys = props.board.boards;
  const [tab, setTab] = useState<BoardKey>(keys[0]!);
  const [period, setPeriod] = useState<Period>("month");
  const key = keys.includes(tab) ? tab : keys[0]!;
  const list = listOf(props.board, key, period);
  const unit = t(BOARDS[key].unit);
  const first = list[0];
  const mine = props.me ? list.find((x) => x.name === props.me) : undefined;
  const pick = (f: () => void) => () => {
    buzz();
    f();
  };
  return (
    <div class="sp-race">
      <div class="sp-seg" role="group">
        {(["month", "year"] as const).map((p) => (
          <button type="button" key={p} aria-pressed={p === period} onClick={pick(() => setPeriod(p))}>
            {p === "year"
              ? t("{year} 年", { year: props.board.year })
              : t("{year} 年 {month} 月", { year: props.board.year, month: props.board.month })}
          </button>
        ))}
      </div>
      <div class="sp-chips" role="tablist">
        {keys.map((k) => (
          <button type="button" role="tab" key={k} aria-selected={k === key} onClick={pick(() => setTab(k))}>
            {t(BOARDS[k].label)}
          </button>
        ))}
      </div>
      {!first ? (
        <Empty>{key === "calories" ? t("还没有人加入能量榜") : t("这段时间还没有人上榜")}</Empty>
      ) : (
        <>
          <div class={first.name === props.me ? "sp-first mine" : "sp-first"}>
            <Face e={first} size={52} />
            <span class="sp-first-who">
              <small class="sp-first-rank">{t("第 {n} 名", { n: 1 })}</small>
              <b>{first.name}</b>
            </span>
            {/* The number, as big as it can be: never read as a place (Ke Li 2026-12-17). */}
            <span class="sp-first-value">
              {valueText(key, first.value)}
              {unit && <small> {unit}</small>}
            </span>
          </div>
          {list.length > 1 && (
            <ol class="sp-bars">
              {list.slice(1).map((e) => (
                <li key={e.name} class={e.name === props.me ? "mine" : ""}>
                  <span class="sp-bar-rank">
                    {e.rank}
                    {period === "month" && <Moved e={e} />}
                  </span>
                  <Face e={e} size={30} />
                  <span class="sp-bar-name">{e.name}</span>
                  <span class="sp-bar" aria-hidden="true">
                    <i style={{ width: `${Math.max(6, Math.round((e.value / first.value) * 100))}%` }} />
                  </span>
                  <span class="sp-bar-value">
                    {valueText(key, e.value)}
                    {unit && <small> {unit}</small>}
                  </span>
                </li>
              ))}
            </ol>
          )}
          {mine && (
            <p class="sp-mine-rank">
              {mine.rank === 1 ? t("你现在是第 1 名") : t("你现在排第 {n} 名", { n: mine.rank })}
              {period === "month" && mine.prev != null && mine.prev !== mine.rank && (
                <small>
                  {mine.prev > mine.rank
                    ? t("比上个月同期前进 {n} 名", { n: mine.prev - mine.rank })
                    : t("比上个月同期后退 {n} 名", { n: mine.rank - mine.prev })}
                </small>
              )}
            </p>
          )}
        </>
      )}
      <p class="sp-race-desc">
        {key === "progress" && period === "month" ? t("比上个月同期多来了几次") : t(BOARDS[key].desc)}
      </p>
      <p class="sp-race-mine">
        <a href="/me/profile?boards">{t("我的上榜设置 ›")}</a>
      </p>
    </div>
  );
}

/**
 * 名次变化: a small arrow and how many places up or down against the same days of last month.
 * Nothing when they stand where they stood, were not on the board then, or the board isn't compared.
 */
function Moved(props: { e: RankEntry }) {
  const { prev, rank } = props.e;
  if (prev == null || prev === rank) return null;
  const up = prev > rank;
  return (
    <small class={up ? "up" : "down"}>
      <span aria-hidden="true">{up ? "↑" : "↓"}</span>
      <span class="sr-only">{up ? t("前进") : t("后退")}</span>
      {Math.abs(prev - rank)}
    </small>
  );
}

/** Their 头像, or the first letter of the name on the group's colour when they have none. */
function Face(props: { e: RankEntry; size: number }) {
  return props.e.avatar ? (
    <Avatar src={props.e.avatar} size={props.size} class="sp-face" />
  ) : (
    <span
      class="sp-face letter"
      style={{ width: `${props.size}px`, height: `${props.size}px`, fontSize: `${Math.round(props.size * 0.42)}px` }}
      aria-hidden="true"
    >
      {[...props.e.name][0]?.toUpperCase()}
    </span>
  );
}
