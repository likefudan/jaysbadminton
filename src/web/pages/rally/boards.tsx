import { useLayoutEffect, useRef, useState } from "preact/hooks";
import type { HomeResponse, Leaderboard } from "../../../shared/types";
import { Leaders } from "../../Boards";
import { useApi } from "../../hooks";
import { t } from "../../lang";
import { sportUi } from "../../sport";
import { Nothing, Screen, type TabsAt, Wait } from "../RallyLook";
import { Race } from "../SportBoards";
import { type HomeGroup, type HomeMe, More, Partial, at, colourOf, initial, named, useGroups } from "./common";
import { lately } from "./sport";

/**
 * 排行榜 as a tab of Rally's own (Ke Li 2026-12-26: the bar is 活动 · 排行榜 · 我的 for everyone, and
 * nobody "enters" a group to see its board): a board is one group's, so the page has a menu of one's
 * groups over it, which opens on the group chosen last (「都可以把它记忆到上一次」).
 */

/** The group whose board was looked at last, by its address. */
const KEPT = "boards-group";
const where = (g: HomeGroup) => new URL(g.home, location.origin).href.replace(/\/$/, "");
function kept(): string | null {
  try {
    return localStorage.getItem(KEPT);
  } catch {
    return null;
  }
}
export function keepBoardsGroup(g: HomeGroup) {
  try {
    localStorage.setItem(KEPT, where(g));
  } catch {
    // nowhere to keep it: the page opens on the group opened most lately
  }
}
/** The one chosen last, else the group opened most lately on this phone, else the first listed. */
export function startWith(groups: HomeGroup[]): HomeGroup | undefined {
  const order = [kept(), ...lately()];
  for (const home of order) {
    const g = groups.find((x) => where(x) === home);
    if (g) return g;
  }
  return groups[0];
}

/** A board's pictures are paths under its group's address, which this page is not below. */
function under(g: HomeGroup, board: Leaderboard): Leaderboard {
  const home = at(g, "");
  return JSON.parse(JSON.stringify(board), (key, value) =>
    key === "avatar" && typeof value === "string" && value.startsWith("/api/") ? home + value : value,
  ) as Leaderboard;
}

export function RallyBoards(props: { me: HomeMe; tabs: TabsAt }) {
  const found = useGroups(props.me.rally);
  return (
    <Screen title={t("排行榜")} tabs={props.tabs} bare>
      <Wait result={found}>
        {({ groups, partial, more }) => {
          const mine = groups.filter((g) => !g.member.pending);
          return (
            <>
              {partial && <Partial />}
              {mine.length ? (
                <Boards groups={mine} />
              ) : (
                <Nothing title={t("还没有排行榜")}>
                  {t("加入一个群之后，这里显示群里的排行榜。")} <a href="/groups/join">{t("加群")}</a>
                </Nothing>
              )}
              {!!more && <More n={more} />}
            </>
          );
        }}
      </Wait>
    </Screen>
  );
}

function Boards({ groups }: { groups: HomeGroup[] }) {
  const [chosen, setChosen] = useState(() => startWith(groups)!);
  // The same group as listed now: the list is asked for again on a refresh.
  const g = groups.find((x) => x.home === chosen.home) ?? groups[0]!;
  const [home] = useApi<HomeResponse>(`${at(g, "")}/api/public/home`);
  const settings = at(g, "/me/profile?boards");
  return (
    <>
      <Picker
        groups={groups}
        on={g}
        pick={(x) => {
          keepBoardsGroup(x);
          setChosen(x);
        }}
      />
      <Wait result={home}>
        {(d) =>
          !d.leaderboard ? (
            <Nothing title={t("这个群还没有排行榜")} />
          ) : sportUi() ? (
            <Race key={g.home} board={under(g, d.leaderboard)} me={g.member.name} settings={settings} away />
          ) : (
            <Leaders key={g.home} board={under(g, d.leaderboard)} />
          )
        }
      </Wait>
    </>
  );
}

/** Whose board: the group's name as a menu of one's groups, drawn as the menu of a group's name is (GroupSwitch.tsx). */
function Picker(props: { groups: HomeGroup[]; on: HomeGroup; pick: (g: HomeGroup) => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  const one = props.groups.length < 2;
  return (
    <div class="group-switch rb-pick" ref={box} style={{ "--g": colourOf(props.on) }}>
      <button
        type="button"
        class="sp-pill sp-group"
        aria-label={t("选择群")}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={one}
        onClick={() => setOpen(!open)}
      >
        <i aria-hidden="true" />
        <span>{named(props.on.name)}</span>
        {!one && (
          <svg class="brand-caret" viewBox="0 0 12 8" width="11" height="8" aria-hidden="true">
            <path d="M1.5 1.5L6 6l4.5-4.5" />
          </svg>
        )}
      </button>
      {open && (
        <div class="group-menu" role="menu" aria-label={t("选择群")}>
          {props.groups.map((g) => {
            const on = g.home === props.on.home;
            return (
              <button
                type="button"
                key={g.home}
                role="menuitemradio"
                aria-checked={on}
                class={on ? "group-menu-row on" : "group-menu-row"}
                onClick={() => {
                  setOpen(false);
                  props.pick(g);
                }}
              >
                <span class="group-menu-face" style={{ background: colourOf(g) }}>
                  {initial(g.name)}
                </span>
                <span class="group-menu-what">
                  <strong>{named(g.name)}</strong>
                </span>
                {on && (
                  <svg class="group-menu-tick" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
                    <path d="M3 8.5l3.2 3.2L13 4.8" />
                  </svg>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
