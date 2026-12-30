import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { type BoardState, boardState, servesFromRight } from "../shared/scoreboard";
import { SCORINGS, type Scoring } from "../shared/tournament";
import { Card } from "./components";
import { t } from "./i18n";
import { Panel } from "./Panel";

/**
 * 计分板 (Ke Li 2026-12-30, A 「正倒一样大」): the phone on its side is the court seen from the umpire's
 * chair, a colour each half; a tap on a half is a point for it. Every number stands twice, upright for
 * who keeps the score and upside down for the players once the phone is tipped towards them. Counted
 * and kept on this phone alone; a match of a 比赛 is sent when it is over, by the same call as a typed score.
 */

const COLOURS = ["red", "green", "blue", "yellow", "white"] as const;
type Colour = (typeof COLOURS)[number];
/** What a side without a name is called. */
const teamOf = (c: Colour) =>
  ({ red: t("红队"), green: t("绿队"), blue: t("蓝队"), yellow: t("黄队"), white: t("白队") })[c];

interface Saved {
  /** Empty: called by its colour. */
  names: [string, string];
  colours: [Colour, Colour];
  scoring: Scoring;
  first: 0 | 1;
  /** Who won each rally so far. */
  rallies: (0 | 1)[];
  /** The first side is on the right half. */
  flip: boolean;
  /** The changing of ends seen to: how many rallies had been played then. */
  seen: number;
}
const FRESH: Saved = {
  names: ["", ""],
  colours: ["red", "green"],
  scoring: "3x21",
  first: 0,
  rallies: [],
  flip: false,
  seen: 0,
};
/** What a new match keeps: the sides and the way of scoring. */
const anew = (s: Saved): Saved => ({ ...s, rallies: [], flip: false, seen: 0 });

const isSide = (v: unknown): v is 0 | 1 => v === 0 || v === 1;
function load(key: string): Saved {
  try {
    const s = { ...FRESH, ...JSON.parse(localStorage.getItem(key) ?? "{}") } as Saved;
    const fine =
      SCORINGS.includes(s.scoring) &&
      isSide(s.first) &&
      Array.isArray(s.rallies) &&
      s.rallies.every(isSide) &&
      [0, 1].every((i) => typeof s.names[i] === "string" && COLOURS.includes(s.colours[i]!));
    return fine ? s : FRESH;
  } catch {
    return FRESH;
  }
}
/** Kept at every tap: a call, or the phone put away, loses nothing. */
function useSaved(key: string, start?: (s: Saved) => Saved) {
  const [s, set] = useState(() => (start ? start(load(key)) : load(key)));
  const put = (next: Saved | null) => {
    try {
      if (next) localStorage.setItem(key, JSON.stringify(next));
      else localStorage.removeItem(key);
    } catch {
      // no storage: it lasts as long as the page
    }
    if (next) set(next);
  };
  return [s, put] as const;
}

const called = (s: Saved, side: 0 | 1) => s.names[side].trim() || teamOf(s.colours[side]);
const stateOf = (s: Saved) => boardState(s.rallies, s.scoring, s.first);

/** 小工具 › 计分板: who plays and to how many, then the board. */
export function ScoreTool(props: { onClose: () => void }) {
  const [s, put] = useSaved("scoreboard");
  const [on, setOn] = useState(false);
  const state = stateOf(s);
  const going = s.rallies.length > 0 && state.winner === null;
  const games = s.scoring[0]!;
  const to = s.scoring.slice(2);
  const pick = <T extends string | number>(label: string, now: T, options: [T, string][], choose: (v: T) => void) => (
    <div class="seg" role="group" aria-label={label}>
      {options.map(([v, text]) => (
        <button type="button" key={v} aria-pressed={v === now} onClick={() => choose(v)}>
          {text}
        </button>
      ))}
    </div>
  );
  /** The other side's colour changes places with it, so the two never look alike. */
  const paint = (side: 0 | 1, c: Colour) => {
    const colours: Saved["colours"] = [...s.colours];
    const other = side === 0 ? 1 : 0;
    if (colours[other] === c) colours[other] = colours[side];
    colours[side] = c;
    put({ ...s, colours });
  };
  return (
    <Panel title={t("计分板")} label={t("计分板")} onClose={props.onClose}>
      <Card>
        <div class="sb-setup">
          {([0, 1] as const).map((side) => (
            <div key={side} class="sb-team">
              <label class="field">
                <span>{side === 0 ? t("左边") : t("右边")}</span>
                <input
                  type="text"
                  maxLength={20}
                  value={s.names[side]}
                  placeholder={teamOf(s.colours[side])}
                  onInput={(e) => {
                    const names: Saved["names"] = [...s.names];
                    names[side] = (e.target as HTMLInputElement).value;
                    put({ ...s, names });
                  }}
                />
              </label>
              <div class="sb-colours" role="group" aria-label={t("颜色")}>
                {COLOURS.map((c) => (
                  <button
                    type="button"
                    key={c}
                    data-c={c}
                    aria-label={teamOf(c)}
                    aria-pressed={s.colours[side] === c}
                    onClick={() => paint(side, c)}
                  />
                ))}
              </div>
            </div>
          ))}
          {/* A match under way is counted by the rules it began with. */}
          {!going && (
            <>
              <h4>{t("怎么计分")}</h4>
              {pick(
                t("怎么计分"),
                games,
                [
                  ["3", t("三局两胜")],
                  ["1", t("一局")],
                ],
                (v) => put(anew({ ...s, scoring: `${v}x${to}` as Scoring })),
              )}
              {pick(
                t("怎么计分"),
                to,
                [
                  ["21", t("{n} 分", { n: 21 })],
                  ["15", t("{n} 分", { n: 15 })],
                ],
                (v) => put(anew({ ...s, scoring: `${games}x${v}` as Scoring })),
              )}
              <h4>{t("先发球")}</h4>
              {pick(
                t("先发球"),
                s.first,
                [
                  [0, called(s, 0)],
                  [1, called(s, 1)],
                ],
                (first) => put(anew({ ...s, first })),
              )}
            </>
          )}
          <button
            type="button"
            class="button block"
            onClick={() => {
              if (!going) put(anew(s));
              setOn(true);
            }}
          >
            {going ? t("接着记 {score}", { score: state.game.join(" : ") }) : t("开始计分")}
          </button>
          {going && (
            <button type="button" class="button secondary block" onClick={() => put(anew(s))}>
              {t("重新开始一场")}
            </button>
          )}
          <p class="muted small">{t("只存在这台手机上，不上传。")}</p>
        </div>
      </Card>
      {on && (
        <Board
          s={s}
          put={put}
          onClose={() => setOn(false)}
          over={[
            [t("完成"), () => setOn(false)],
            [t("再来一场"), () => put(anew(s))],
          ]}
        />
      )}
    </Panel>
  );
}

/** The board for one match of a 比赛: its sides and scoring come with it, and the result is sent from it. */
export function MatchBoard(props: {
  id: string;
  names: readonly [string, string];
  scoring: Scoring;
  onClose: () => void;
  onDone: (games: [number, number][]) => Promise<boolean>;
}) {
  const [s, put] = useSaved(`scoreboard:${props.id}`, (old) => ({
    ...(old.scoring === props.scoring ? old : anew(old)),
    names: [...props.names],
    scoring: props.scoring,
  }));
  return (
    <Board
      s={s}
      put={put}
      onClose={props.onClose}
      over={[
        [t("提交比分"), async () => void ((await props.onDone(stateOf(s).done)) && put(null))],
        [t("退出计分板"), props.onClose],
      ]}
    />
  );
}

/** The phone's angle: 90 and 270 are its two ways of lying on its side. */
const angle = () => screen.orientation?.angle ?? (window as { orientation?: number }).orientation ?? 0;

/** Keeps the screen on while the board shows, where the browser can. */
function useAwake() {
  useEffect(() => {
    let lock: WakeLockSentinel | undefined;
    let gone = false;
    const hold = async () => {
      if (document.hidden) return;
      try {
        const got = await navigator.wakeLock?.request("screen");
        if (gone) void got?.release();
        else lock = got;
      } catch {
        // battery saver, or not allowed here
      }
    };
    void hold();
    // Let go by the browser when the page is hidden.
    document.addEventListener("visibilitychange", hold);
    return () => {
      gone = true;
      document.removeEventListener("visibilitychange", hold);
      void lock?.release();
    };
  }, []);
}

type Act = [label: string, run: () => void];

function Board(props: { s: Saved; put: (s: Saved) => void; onClose: () => void; over: Act[] }) {
  const { s, put } = props;
  const now = useRef(s);
  now.current = s;
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  // Held upright (or with the phone's rotation locked) the board lies on its side. `up`: the phone was
  // turned end for end while locked, so that the words stand on their feet again.
  const [up, setUp] = useState(false);
  const [menu, setMenu] = useState(false);
  const [hit, setHit] = useState<{ side: 0 | 1; n: number } | null>(null);
  const last = useRef(0);
  useAwake();

  const state = stateOf(s);
  const played = s.rallies.length;
  const asks = state.ends !== null && s.seen !== played;

  // A phone turned end for end shows the page upright again, which would undo the turn: the two sides
  // stay on the halves of the phone they were on, and so end up where the players now are.
  const lay = useRef<number | null>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const place = () => {
      setSize({ w: el.clientWidth, h: el.clientHeight });
      if (el.clientHeight > el.clientWidth) return;
      const a = angle();
      const was = lay.current;
      lay.current = a;
      if (was === null || Math.abs(a - was) !== 180) return;
      const cur = now.current;
      put({ ...cur, flip: !cur.flip, seen: cur.rallies.length });
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(el);
    // Turned from one side straight to the other the size stays the same.
    screen.orientation?.addEventListener?.("change", place);
    addEventListener("orientationchange", place);
    return () => {
      ro.disconnect();
      screen.orientation?.removeEventListener?.("change", place);
      removeEventListener("orientationchange", place);
    };
  }, []);

  const side = size.h > size.w;
  const [w, h] = side ? [size.h, size.w] : [size.w, size.h];
  const order: [0 | 1, 0 | 1] = s.flip !== (side && up) ? [1, 0] : [0, 1];
  // Over: the last game's score stays up.
  const shown = state.winner !== null ? state.done[state.done.length - 1]! : state.game;
  /** A score as the halves behind it stand. */
  const read = (g: [number, number]) => `${g[order[0]]} : ${g[order[1]]}`;
  const past = state.winner !== null ? state.done.slice(0, -1) : state.done;

  /** One finger, one point: a second touch right after is a slip. */
  const point = (by: 0 | 1) => {
    const at = Date.now();
    if (at - last.current < 350) return;
    last.current = at;
    setHit({ side: by, n: played });
    put({ ...s, rallies: [...s.rallies, by] });
  };
  const undo = () => put({ ...s, rallies: s.rallies.slice(0, -1), seen: 0 });
  const act = (run: () => void) => () => {
    last.current = Date.now(); // the button's second tap would land on the half under it
    setMenu(false);
    run();
  };
  const swap = () => put({ ...s, flip: !s.flip, seen: played });

  const say = menu
    ? {
        title: t("暂停"),
        big: "",
        acts: [
          [t("接着记"), () => {}],
          ...(played === 0 ? [[t("换发球方"), () => put({ ...s, first: s.first === 0 ? 1 : 0 })] as Act] : []),
          [t("退出计分板"), props.onClose],
          ...(played > 0 ? [[t("从头开始"), () => put(anew(s))] as Act] : []),
        ] as Act[],
      }
    : state.winner !== null
      ? {
          title: t("{name}赢了", { name: called(s, state.winner) }),
          big: state.done.map(read).join("　"),
          acts: [...props.over, [t("撤回上一分"), undo]] as Act[],
        }
      : asks
        ? {
            title: endsTitle(s, state),
            big: read(state.ends!.after === "game" ? state.done[state.done.length - 1]! : state.game),
            acts: [
              [
                t("手机转半圈"),
                () => {
                  setUp(side && !up);
                  put({ ...s, seen: played });
                },
              ],
              [t("屏幕上换边"), swap],
              [t("撤回上一分"), undo],
            ] as Act[],
          }
        : null;

  return (
    <Panel title={t("计分板")} label={t("计分板")} class="sb" onClose={props.onClose}>
      <div class="sb-box" ref={box}>
        <div
          class={side ? "sb-board on-side" : "sb-board"}
          style={{
            width: `${w}px`,
            height: `${h}px`,
            // As tall as two fit above each other, and no wider than two digits have room for.
            "--n": `${Math.min(h * 0.385, (w - 84) * 0.36).toFixed(1)}px`,
            transform: `translate(-50%, -50%) rotate(${(side ? 90 : 0) + (side && up ? 180 : 0)}deg)`,
          }}
        >
          <div class="sb-halves" inert={say !== null}>
            {order.map((who, i) => (
              <button
                type="button"
                key={who}
                class="sb-half"
                data-c={s.colours[who]}
                style={{ order: i === 0 ? 0 : 2 }}
                aria-label={[
                  t("{name} {n} 分，点一下加一分", { name: called(s, who), n: shown[who] }),
                  state.server === who && state.winner === null ? t("{name}发球", { name: called(s, who) }) : "",
                ]
                  .filter(Boolean)
                  .join(" · ")}
                onClick={() => point(who)}
              >
                {hit?.side === who && <i key={hit.n} class="sb-hit" />}
                {["down", "up"].map((way) => (
                  <span key={way} class={`sb-${way}`} aria-hidden="true">
                    <b>{shown[who]}</b>
                    <span>
                      <em>{called(s, who)}</em>
                      {past.length > 0 && <small>{past.map((g) => g[who]).join(" · ")}</small>}
                    </span>
                  </span>
                ))}
                {state.server === who && state.winner === null && (
                  // The players face each other: the right-hand court of the left side is the near one.
                  <Shuttle near={servesFromRight(shown[who]) === (i === 0)} left={i === 0} />
                )}
              </button>
            ))}
            <div class="sb-mid">
              <button type="button" aria-label={t("更多")} onClick={() => setMenu(true)}>
                <Icon d="M5 12h.01M12 12h.01M19 12h.01" width={4} />
              </button>
              <button type="button" class="sb-undo" disabled={played === 0} onClick={undo}>
                <Icon d="M8 6 4 10l4 4M4 10h10a5 5 0 0 1 0 10h-3" />
                {t("撤回")}
              </button>
              <button type="button" onClick={swap}>
                <Icon d="M4 9h15l-4-4M20 15H5l4 4" />
                {t("换边")}
              </button>
            </div>
          </div>
          {say && (
            <div class="sb-say">
              <div role="alertdialog" aria-label={say.title}>
                <h3>{say.title}</h3>
                {say.big && <p>{say.big}</p>}
                <div>
                  {say.acts.map(([label, run], i) => (
                    <button
                      type="button"
                      key={label}
                      class={i === 0 ? "button" : "button secondary"}
                      onClick={act(run)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </Panel>
  );
}

const endsTitle = (s: Saved, state: BoardState) =>
  state.ends?.after === "game"
    ? t("第 {n} 局{name}赢，换场地", { n: state.done.length, name: called(s, state.ends.by) })
    : t("到 {n} 分了，换场地", { n: state.ends?.at ?? 0 });

const Icon = (props: { d: string; width?: number }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d={props.d} stroke-width={props.width ?? 2} />
  </svg>
);

/** By the net, in the court served from. */
const Shuttle = (props: { near: boolean; left: boolean }) => (
  <svg
    class={`sb-shuttle ${props.near ? "near" : "far"} ${props.left ? "left" : "right"}`}
    viewBox="0 0 24 24"
    aria-hidden="true"
  >
    <path d="M3 5 7 3l2.500 1L12 2.500 14.500 4 17 3l4 2-5.500 11h-7zM8.300 17h7.400a3.700 3.700 0 0 1-7.400 0z" />
  </svg>
);
