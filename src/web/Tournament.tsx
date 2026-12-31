import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import {
  ENDED_ZH,
  type Ended,
  FORMAT_HOW,
  FORMAT_ZH,
  type Format,
  formatsFor,
  gamesOf,
  groupKnockout,
  KIND_RULE,
  KIND_ZH,
  matchCount,
  matchWinner,
  mayBeFewer,
  playersPerSide,
  SCORING_ZH,
  upNext,
  validPartial,
} from "../shared/tournament";
import { usd } from "../shared/settle";
import { BracketWide } from "./BracketWide";
import { places, PosterPanel } from "./ChampionPoster";
import { Bracket, isBye, roundName } from "./Bracket";
import type { Standing } from "../shared/tournament";
import type { GuestChoice, MyEvent, TMatch, Tournament, TSide } from "../shared/types";
import { api } from "./api";
import { ask } from "./ask";
import { Card, Load, useAction } from "./components";
import { MatchBoard } from "./heavy";
import { useApi } from "./hooks";
import { t } from "./i18n";
import { fmtAhead, fmtDeadline } from "./lang";
import { clock } from "./Stay";
import { buzz } from "./native";
import { Panel } from "./Panel";
import { SheetPanel } from "./ReadScores";
import { ShareGlyph } from "./ShareCard";
import { WhoFace } from "./pages/Member";
import { faceHue, sportUi } from "./sport";

/** 混双 · 一男一女，或两位女生: the one line that says who may enter. */
export const kindLine = (kind: Tournament["kind"]) => `${t(KIND_ZH[kind])} · ${t(KIND_RULE[kind])}`;

/** Every match there is to play, a 轮空 not being one. */
const matchesOf = (tn: Tournament) =>
  [...tn.rounds.flat(), ...tn.knockout.flat(), ...tn.consolation.flat()].filter((m) => !isBye(m));

/**
 * 比赛 under an event's card (Ke Li 2026-12-30, 浅色版), which itself says what is played and how far it
 * is (Stage): a card each for the sides before the draw, and the table and the matches after it. Scores are recorded and
 * confirmed from a match's own row.
 */
export function TournamentPart(props: { base: string; e: MyEvent; onChange: () => void }) {
  const tn = props.e.tournament;
  const [open, setOpen] = useState<number | null>(null);
  const [show, setShow] = useState<"wide" | "poster" | "sheet" | null>(null);
  if (!tn || props.e.status === "cancelled") return null;
  const group = tn.rounds.flat();
  const all = matchesOf(tn);
  const groupsOver = group.every((m) => m.state === "done");
  const inGroups = tn.knockout.length > 0 && group.length > 0;
  // Which draw a match is of, where a list has matches of several.
  const stageOf = (m: TMatch): string => {
    const g = tn.rounds.findIndex((r) => r.includes(m));
    if (g >= 0) {
      const round = t("第 {n} 轮", { n: g + 1 });
      const own = tn.tables.findIndex((table) => table.some((r) => r.side === m.a));
      return inGroups ? `${t("{x} 组", { x: "ABCD"[own] ?? "" })} · ${round}` : round;
    }
    const k = tn.knockout.findIndex((r) => r.includes(m));
    return k >= 0 ? roundName(tn.knockout.length - k) : t("安慰赛");
  };
  const order = upNext(all.filter((m) => m.state === "open" && m.a !== null && m.b !== null));
  const over = tn.podium !== null;
  const url = `${props.base}/events/${props.e.id}`;
  const sides = new Map(tn.sides.map((s) => [s.id, s]));
  const mine = all.find((m) => m.mine && m.canConfirm) ?? all.find((m) => m.mine && m.state === "open");
  // Their own next match stands out in 现在 / 接下来 when it is there.
  const next = mine && !order.now.includes(mine) && !order.next.includes(mine) ? mine : undefined;
  const match = all.find((m) => m.id === open);
  const row = (m: TMatch) => <MatchRow key={m.id} m={m} sides={sides} onOpen={() => setOpen(m.id)} />;
  const bracket = (
    <section class="tn-box tn-ko">
      <h4>
        {t("淘汰赛")}
        <button type="button" onClick={() => setShow("wide")}>
          {t("横屏大图")}
        </button>
      </h4>
      <Bracket rounds={tn.knockout} sides={sides} folds open={(m) => setOpen(m.id)} />
    </section>
  );
  return (
    <div class="tn">
      {tn.podium && <Places tn={tn} sides={sides} onPoster={() => setShow("poster")} />}
      {/* The old look's card has no room for it. */}
      {!sportUi() && (
        <div class="tn-head">
          <p>{[t(KIND_ZH[tn.kind]), ...contestFacts(props.e, tn)].join(" · ")}</p>
          <Stage e={props.e} tn={tn} />
        </div>
      )}
      {!tn.drawn && <Timeline e={props.e} tn={tn} />}
      {!tn.drawn && <Entries url={url} tn={tn} onChange={props.onChange} />}
      {tn.drawn && (
        <>
          {next && (
            <section class="tn-box tn-next">
              <h4>{next.canConfirm ? t("等你确认") : t("你的下一场")}</h4>
              {row(next)}
            </section>
          )}
          <Coming title={t("现在")} matches={order.now} sides={sides} stageOf={stageOf} onOpen={setOpen} />
          <Coming title={t("接下来")} matches={order.next} sides={sides} stageOf={stageOf} onOpen={setOpen} />
          {tn.ai && all.some((m) => m.canRecord && m.state !== "done") && (
            <button type="button" class="button secondary block" onClick={() => setShow("sheet")}>
              {t("拍计分纸，一次记几场")}
            </button>
          )}
          {tn.knockout.length > 0 && (groupsOver || over) && bracket}
          {tn.consolation.length > 0 && (
            <section class="tn-box tn-ko">
              <h4>
                {t("安慰赛")}
                <small>{t("第一场就输的队在这里接着打")}</small>
              </h4>
              <Bracket rounds={tn.consolation} sides={sides} folds open={(m) => setOpen(m.id)} />
            </section>
          )}
          {tn.tables.map((table, i) => (
            <Table
              key={i}
              title={tn.knockout.length > 0 ? t("{x} 组", { x: "ABCD"[i] ?? "" }) : t("积分表")}
              to={inGroups ? goesTo(i, tn.tables.length, tn.knockout.length) : null}
              table={table}
              sides={sides}
            />
          ))}
          {tn.knockout.length > 0 && !(groupsOver || over) && bracket}
          {group.length > 0 && (
            <details class="tn-box tn-fold">
              <summary>
                {inGroups ? t("小组赛全部 {n} 场", { n: group.length }) : t("全部 {n} 场", { n: group.length })}
              </summary>
              {tn.rounds.map((round, i) => (
                <div key={i}>
                  <h4>{t("第 {n} 轮", { n: i + 1 })}</h4>
                  {round.map(row)}
                </div>
              ))}
            </details>
          )}
          {tn.canRedraw && <DrawButton url={url} tn={tn} again onChange={props.onChange} />}
        </>
      )}
      {show === "wide" && (
        <BracketWide title={props.e.title || props.e.location} tn={tn} sides={sides} onClose={() => setShow(null)} />
      )}
      {show === "poster" && tn.podium && (
        <PosterPanel e={props.e} tn={tn} sides={sides} onClose={() => setShow(null)} />
      )}
      {show === "sheet" && (
        <SheetPanel
          url={url}
          tn={tn}
          matches={all}
          nameOf={(id) => nameOf(sides.get(id ?? -1))}
          onClose={(saved) => {
            setShow(null);
            if (saved) props.onChange();
          }}
        />
      )}
      {match && (
        <MatchPanel
          url={url}
          tn={tn}
          m={match}
          sides={sides}
          onClose={(saved) => {
            setOpen(null);
            if (saved) props.onChange();
          }}
        />
      )}
    </div>
  );
}

/** The header's steps, which one it is at, and what it says in large. */
function progress(tn: Tournament, open: boolean, done: number, total: number) {
  const left = (round: TMatch[]) => round.some((m) => m.state !== "done" && !isBye(m));
  const inKo = tn.knockout.findIndex(left);
  const groupsLeft = tn.rounds.flat().filter((m) => m.state !== "done").length;
  if (tn.drawn && tn.format !== "rr") {
    const before = tn.format === "groups" ? [t("抽签"), t("小组赛")] : [t("抽签")];
    const steps = [...before, ...tn.knockout.map((_, i) => roundName(tn.knockout.length - i))];
    if (tn.podium)
      return { steps, at: steps.length, stage: tn.consolation.some(left) ? t("安慰赛进行中") : t("比赛结束") };
    // Not on the event: the matches aren't sent, so how far it is isn't known.
    if (tn.knockout.length === 0) return { steps: [], at: 0, stage: t("比赛中") };
    if (groupsLeft > 0) {
      const all = tn.rounds.flat().length;
      return { steps, at: 1, stage: t("小组赛 {done} / {total} 场", { done: all - groupsLeft, total: all }) };
    }
    return { steps, at: before.length + Math.max(0, inKo), stage: roundName(tn.knockout.length - Math.max(0, inKo)) };
  }
  const steps = [t("报名"), t("名单"), t("抽签"), t("比赛")];
  if (tn.podium) return { steps, at: 4, stage: t("比赛结束") };
  if (tn.drawn)
    return { steps, at: 3, stage: total > 0 ? t("已打 {done} / {total} 场", { done, total }) : t("比赛中") };
  if (open) return { steps, at: 0, stage: t("报名中") };
  return tn.confirmed ? { steps, at: 2, stage: t("等待抽签") } : { steps, at: 1, stage: t("等待确认名单") };
}

/** 4 队 · 循环赛 · 一局 21 分 · 每人 $20: how it is played, on the event's card. */
export function contestFacts(e: MyEvent, tn: Tournament): string[] {
  return [
    tn.count > 0 ? t("{n} 队", { n: tn.count }) : "",
    tn.format ? t(FORMAT_ZH[tn.format]) : "",
    t(SCORING_ZH[tn.scoring]),
    e.entryFeeCents ? t("每人 {amount}", { amount: usd(e.entryFeeCents).replace(/\.00$/, "") }) : "",
  ].filter(Boolean);
}

/** How far it is, in large, and the steps from sign-up to the final, on the event's card. */
export function Stage({ e, tn }: { e: MyEvent; tn: Tournament }) {
  const all = matchesOf(tn);
  const done = all.filter((m) => m.state === "done").length;
  const { steps, at, stage } = progress(tn, e.status === "open", done, all.length);
  return (
    <span class="tn-stage-now">
      <b>{stage}</b>
      <ol class="tn-steps">
        {steps.map((s, i) => (
          <li key={s} class={i < at ? "done" : i === at ? "now" : ""} aria-current={i === at ? "step" : undefined}>
            {s}
          </li>
        ))}
      </ol>
    </span>
  );
}

const nameOf = (s: TSide | undefined) => s?.names.join(" / ") ?? "";

/** The one or two players' 头像, the letter of a name where there is none, as in 谁会来. */
const TeamFaces = ({ s }: { s: TSide }) => (
  <span class="tn-faces" aria-hidden="true">
    {s.names.map((name, i) => (
      <span key={i} style={{ "--h": faceHue(name) }}>
        <WhoFace r={{ name, avatar: s.faces?.[i] ?? null }} />
      </span>
    ))}
  </span>
);

/** A side wherever it stands in a list: faces, names, and 我 on one's own. */
const Team = ({ s }: { s: TSide | undefined }) =>
  s ? (
    <span class="tn-team">
      <TeamFaces s={s} />
      <span>{nameOf(s)}</span>
      {s.mine && <em class="tn-me">{t("我")}</em>}
    </span>
  ) : null;

/** On top once it is decided: 冠、亚、季军, 安慰赛's champion, and the poster. */
function Places(props: { tn: Tournament; sides: Map<number, TSide>; onPoster: () => void }) {
  const p = places(props.tn)!;
  const name = (id: number) => nameOf(props.sides.get(id));
  const first = props.sides.get(p.first);
  const rows = [
    [t("亚军"), [p.second]],
    [t("季军"), p.third],
    [t("安慰赛冠军"), p.consolation === null ? [] : [p.consolation]],
  ] as const;
  return (
    <div class="tn-champ">
      {first && <TeamFaces s={first} />}
      <div>
        <small>{t("冠军")}</small>
        <b>{name(p.first)}</b>
      </div>
      <button type="button" aria-label={t("冠军海报")} title={t("冠军海报")} onClick={props.onPoster}>
        <ShareGlyph />
      </button>
      <dl>
        {rows.map(
          ([what, who]) =>
            who.length > 0 && (
              <div key={what}>
                <dt>{what}</dt>
                {who.map((id) => (
                  <dd key={id}>{name(id)}</dd>
                ))}
              </div>
            ),
        )}
      </dl>
    </div>
  );
}

/** When sign-up closes, when the list is final, and when and where it is played (Ke Li 2026-12-30). */
function Timeline(props: { e: MyEvent; tn: Tournament }) {
  const { e, tn } = props;
  const closed = e.status !== "open";
  const rows = [
    { done: closed, what: t("报名截止"), when: fmtDeadline(e.deadlineAt) },
    {
      done: tn.confirmed,
      what: t("确认名单"),
      when: tn.confirmed ? t("已确认") : t("报名截止后由 {name} 确认", { name: e.managerName }),
      note: playersPerSide(tn.kind) === 2 && !tn.confirmed ? t("没有搭档的人随机配对，落单的人不参加、不收费") : null,
    },
    {
      done: false,
      what: t("比赛"),
      when: fmtAhead(e.date),
      more: `${clock(e.startTime)}–${clock(e.endTime)} · ${e.location}`,
    },
  ];
  const now = rows.findIndex((r) => !r.done);
  return (
    <ol class="tn-box tn-time" aria-label={t("时间安排")}>
      {rows.map((r, i) => (
        <li key={r.what} class={r.done ? "done" : i === now ? "now" : ""}>
          <b>{r.what}</b>
          <span>
            {r.when}
            {r.more && <em>{r.more}</em>}
            {r.note && <small>{r.note}</small>}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** Before the draw: who may enter, who is in, and 确认名单, then 随机抽签, for whoever runs it. */
function Entries(props: { url: string; tn: Tournament; onChange: () => void }) {
  const { tn } = props;
  return (
    <>
      <p class="tn-rule">{kindLine(tn.kind)}</p>
      {(tn.sides.length > 0 || tn.waiting.length > 0) && (
        <section class="tn-box">
          <h4>{tn.confirmed ? t("名单已确认，共 {n} 队", { n: tn.count }) : t("已报名 {n} 队", { n: tn.count })}</h4>
          {tn.sides.map((s) => (
            <p key={s.id} class={s.mine ? "tn-entry mine" : "tn-entry"}>
              <Team s={s} />
            </p>
          ))}
          {tn.waiting.map((name, i) => (
            <p key={`w${i}`} class="tn-entry">
              {name}
              <small>{t("等搭档")}</small>
            </p>
          ))}
        </section>
      )}
      {tn.canConfirm && <ConfirmList url={props.url} tn={tn} onChange={props.onChange} />}
      {tn.canDraw && <DrawButton url={props.url} tn={tn} onChange={props.onChange} />}
    </>
  );
}

function ConfirmList(props: { url: string; tn: Tournament; onChange: () => void }) {
  const { busy, error, run } = useAction();
  const { tn } = props;
  async function confirm() {
    const question = [
      t("确认名单，共 {n} 队？", { n: tn.count }),
      tn.waiting.length > 1 ? t("没有搭档的人会随机配对。") : "",
      tn.leftOut ? t("{name} 落单，会从名单上拿掉，不收费。", { name: tn.leftOut }) : "",
      t("名单上的人都会收到通知。"),
    ];
    if (!(await ask(question.filter(Boolean).join("\n")))) return;
    if ((await run(() => api(`${props.url}/list`, {}))) === undefined) return;
    buzz();
    props.onChange();
  }
  return (
    <>
      {error && <p class="error">{error}</p>}
      <button type="button" class="button block" disabled={busy} onClick={confirm}>
        {t("确认名单")}
      </button>
    </>
  );
}

function DrawButton(props: { url: string; tn: Tournament; again?: boolean; onChange: () => void }) {
  const { busy, error, run } = useAction();
  const [picking, setPicking] = useState(false);
  const n = props.tn.count;
  const formats = formatsFor(n);
  // With more than one way to play it, a panel to pick from; else a question.
  async function start() {
    if (formats.length > 1) return setPicking(true);
    const question = props.again
      ? t("重新随机抽签？现在的对阵会全部换掉。")
      : t("{n} 队打循环赛，一共 {m} 场。现在抽签吗？", { n, m: matchCount("rr", n) });
    if (await ask(question)) await draw();
  }
  async function draw(format?: Format) {
    if ((await run(() => api(`${props.url}/draw`, { format }))) === undefined) return;
    setPicking(false);
    buzz();
    props.onChange();
  }
  return (
    <>
      {error && <p class="error">{error}</p>}
      <button
        type="button"
        class={props.again ? "button secondary block" : "button block"}
        disabled={busy}
        onClick={start}
      >
        {props.again ? t("重新抽签") : t("随机抽签")}
      </button>
      {picking && (
        <DrawPanel
          {...props}
          formats={formats}
          busy={busy}
          error={error}
          onDraw={draw}
          onClose={() => setPicking(false)}
        />
      )}
    </>
  );
}

/** 赛制: how this many sides can play it, the recommended way picked. */
function DrawPanel(props: {
  tn: Tournament;
  again?: boolean;
  formats: Format[];
  busy: boolean;
  error: string;
  onDraw: (f: Format) => void;
  onClose: () => void;
}) {
  const n = props.tn.count;
  const [format, setFormat] = useState<Format>(props.formats[0]!);
  return (
    <Panel title={t("随机抽签")} label={t("随机抽签")} onClose={props.onClose}>
      <Card>
        <p class="tn-rule">{t("{n} 队，选一种赛制", { n })}</p>
        <div class="tn-formats" role="group" aria-label={t("赛制")}>
          {props.formats.map((f, i) => (
            <button type="button" key={f} aria-pressed={f === format} onClick={() => setFormat(f)}>
              <b>
                {t(FORMAT_ZH[f])}
                {i === 0 && <i>{t("推荐")}</i>}
              </b>
              <span>{t(FORMAT_HOW[f])}</span>
              <span>
                {mayBeFewer(f, n)
                  ? t("最多 {n} 场", { n: matchCount(f, n) })
                  : t("一共 {n} 场", { n: matchCount(f, n) })}
              </span>
            </button>
          ))}
        </div>
        <p class="muted small">{props.again ? t("现在的对阵会全部换掉。") : t("记下第一个比分之前都可以重抽。")}</p>
        {props.error && <p class="error">{props.error}</p>}
        <button type="button" class="button block" disabled={props.busy} onClick={() => props.onDraw(format)}>
          {t("开始抽签")}
        </button>
      </Card>
    </Panel>
  );
}

/** Where a group's first two go: which knockout round, and whom they meet there. */
function goesTo(group: number, groups: number, rounds: number): string[] {
  const round = roundName(rounds);
  return [0, 1].map((place) => {
    const pair = groupKnockout(groups > 2 ? 4 : 2).find((p) => p.some(([g, n]) => g === group && n === place))!;
    const [g, n] = pair.find(([g]) => g !== group)!;
    return t("{round}，对 {x} 组第 {n}", { round, x: "ABCD"[g] ?? "", n: n + 1 });
  });
}

/** One table: places, matches won and lost, and 净胜分. `to`: where those who go on from a group go. */
function Table(props: { title: string; to: string[] | null; table: Standing[]; sides: Map<number, TSide> }) {
  const through = props.to?.length ?? 1;
  return (
    <section class="tn-box">
      <table class="tn-table">
        <thead>
          <tr>
            <th>
              {props.title}
              {props.to && <small>{t("前 {n} 名出线", { n: through })}</small>}
            </th>
            <th>{t("胜")}</th>
            <th>{t("负")}</th>
            <th>{t("净胜分")}</th>
          </tr>
        </thead>
        <tbody>
          {props.table.map((r, i) => {
            const side = props.sides.get(r.side);
            return (
              <tr
                key={r.side}
                class={[side?.mine && "mine", props.to && i === through && "cut"].filter(Boolean).join(" ")}
              >
                <td>
                  <span class="tn-placed">
                    <i class={i < through && r.won > 0 ? "lead" : ""}>{i + 1}</i>
                    <Team s={side} />
                  </span>
                  {props.to?.[i] && <small>{props.to[i]}</small>}
                </td>
                <td>{r.won}</td>
                <td>{r.lost}</td>
                <td>{r.net > 0 ? `+${r.net}` : r.net < 0 ? `−${-r.net}` : 0}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

function MatchRow(props: { m: TMatch; sides: Map<number, TSide>; stage?: string; onOpen: () => void }) {
  const { m, sides } = props;
  const act = m.canConfirm ? t("确认") : m.state === "open" && m.canRecord ? t("记比分") : null;
  const line = (side: 0 | 1) => {
    const s = sides.get((side === 0 ? m.a : m.b) ?? -1);
    const cls = m.winner === null ? "" : m.winner === side ? "won" : "lost";
    return (
      <span class={`tn-line ${cls}${s?.mine ? " mine" : ""}`}>
        <Team s={s} />
        {cls === "lost" && m.ended && <em>{t(ENDED_ZH[m.ended])}</em>}
        {m.games?.map((g, i) => (
          <b key={i}>{g[side]}</b>
        ))}
      </span>
    );
  };
  const body: ComponentChildren = (
    <>
      <span class="tn-lines">
        {props.stage && <small>{props.stage}</small>}
        {line(0)}
        {line(1)}
      </span>
      {act ? (
        <span class="tn-act">{act}</span>
      ) : (
        m.state === "pending" && <span class="tn-wait">{t("等对面确认")}</span>
      )}
    </>
  );
  return m.canRecord || m.canConfirm ? (
    <button type="button" class="tn-match" onClick={props.onOpen}>
      {body}
    </button>
  ) : (
    <div class="tn-match">{body}</div>
  );
}

/** 现在 or 接下来: matches that can go on court, each with the draw it is of. */
function Coming(props: {
  title: string;
  matches: TMatch[];
  sides: Map<number, TSide>;
  stageOf: (m: TMatch) => string;
  onOpen: (id: number) => void;
}) {
  if (props.matches.length === 0) return null;
  return (
    <section class="tn-box tn-now">
      <h4>{props.title}</h4>
      {props.matches.map((m) => (
        <MatchRow key={m.id} m={m} sides={props.sides} stage={props.stageOf(m)} onOpen={() => props.onOpen(m.id)} />
      ))}
    </section>
  );
}

/** One match: confirm what the other side recorded, or fill in the score. */
function MatchPanel(props: {
  url: string;
  tn: Tournament;
  m: TMatch;
  sides: Map<number, TSide>;
  onClose: (saved: boolean) => void;
}) {
  const { tn, m, sides } = props;
  const [editing, setEditing] = useState(m.canRecord && !m.canConfirm);
  const [games, setGames] = useState<[string, string][]>(() =>
    Array.from({ length: gamesOf(tn.scoring) }, (_, i): [string, string] => {
      const g = m.games?.[i];
      return g ? [String(g[0]), String(g[1])] : ["", ""];
    }),
  );
  // 没来 or 中途退赛, and which side.
  const [ended, setEnded] = useState<Ended | null>(m.ended);
  const [loser, setLoser] = useState<0 | 1 | null>(m.ended && m.winner !== null ? (m.winner === 0 ? 1 : 0) : null);
  const [board, setBoard] = useState(false);
  const { busy, error, run, setError } = useAction();
  const names = [nameOf(sides.get(m.a ?? -1)), nameOf(sides.get(m.b ?? -1))] as const;
  const put = (i: number, side: 0 | 1, v: string) =>
    setGames(games.map((g, j) => (j !== i ? g : side === 0 ? [v, g[1]] : [g[0], v])));

  async function save() {
    // The third game stays empty when two decided it; a game half filled in is a mistake, not a 0.
    const filled = games.filter(([a, b]) => a.trim() !== "" || b.trim() !== "");
    const parsed = filled.map(([a, b]): [number, number] => [
      a.trim() === "" ? Number.NaN : Number(a),
      b.trim() === "" ? Number.NaN : Number(b),
    ]);
    if (ended) {
      if (loser === null) return setError(ended === "wo" ? t("请选哪一队没来") : t("请选哪一队退赛"));
      if (ended === "ret" && !validPartial(parsed, tn.scoring)) return setError(t("退赛时的比分不对，不记得可以留空"));
    } else if (matchWinner(parsed, tn.scoring) === null)
      return setError(t("比分不对：这场是{rule}", { rule: t(SCORING_ZH[tn.scoring]) }));
    const body = ended
      ? { games: ended === "wo" ? [] : parsed, ended, winner: loser === 0 ? 1 : 0 }
      : { games: parsed };
    await send(body);
  }
  async function send(body: object): Promise<boolean> {
    if ((await run(() => api(`${props.url}/matches/${m.id}/score`, body))) === undefined) return false;
    buzz();
    props.onClose(true);
    return true;
  }
  /** What 计分板 counted: sent as if typed here, and left in the fields when it couldn't be. */
  async function counted(played: [number, number][]) {
    setBoard(false);
    setGames(games.map((_, i): [string, string] => (played[i] ? [`${played[i][0]}`, `${played[i][1]}`] : ["", ""])));
    return send({ games: played });
  }
  async function confirm() {
    const seen = m.ended ? { games: m.games, ended: m.ended, winner: m.winner } : { games: m.games };
    if ((await run(() => api(`${props.url}/matches/${m.id}/confirm`, seen))) === undefined) return;
    buzz();
    props.onClose(true);
  }
  const title = editing ? t("记比分") : m.canConfirm ? t("确认比分") : t("比分");
  return (
    <Panel title={title} label={title} onClose={() => props.onClose(false)}>
      <Card>
        {editing && !ended && (
          <button type="button" class="button secondary block tn-board" disabled={busy} onClick={() => setBoard(true)}>
            {t("打开计分板，边打边记")}
          </button>
        )}
        <div class="tn-score">
          <div class="tn-score-row tn-score-names">
            <span>{names[0]}</span>
            <span>{names[1]}</span>
          </div>
          {editing && ended === "wo"
            ? null
            : editing
              ? games.map((g, i) => (
                  <div class="tn-score-row" key={i}>
                    {([0, 1] as const).map((side) => (
                      <input
                        key={side}
                        type="number"
                        inputMode="numeric"
                        min={0}
                        max={30}
                        value={g[side]}
                        aria-label={`${names[side]} ${t("第 {n} 局", { n: i + 1 })}`}
                        onInput={(ev) => put(i, side, (ev.target as HTMLInputElement).value)}
                      />
                    ))}
                  </div>
                ))
              : m.games?.map((g, i) => (
                  <div class="tn-score-row" key={i}>
                    <b class={g[0] > g[1] ? "won" : ""}>{g[0]}</b>
                    <b class={g[1] > g[0] ? "won" : ""}>{g[1]}</b>
                  </div>
                ))}
        </div>
        {!editing && m.ended && m.winner !== null && (
          <p class="tn-score-note">
            {names[m.winner === 0 ? 1 : 0]} {t(ENDED_ZH[m.ended])}
          </p>
        )}
        <p class="muted small tn-score-note">
          {editing && ended === "ret" ? t("退赛时的比分，不记得可以留空") : t(SCORING_ZH[tn.scoring])}
        </p>
        {editing && (
          <div class="tn-ended">
            <div class="seg" role="group" aria-label={t("怎么结束的")}>
              {([null, "ret", ...(tn.manages ? (["wo"] as const) : [])] as const).map((how) => (
                <button
                  type="button"
                  key={how ?? "played"}
                  aria-pressed={ended === how}
                  onClick={() => {
                    setEnded(how);
                    setError("");
                  }}
                >
                  {how === null ? t("打完了") : how === "ret" ? t("中途退赛") : t("没来")}
                </button>
              ))}
            </div>
            {ended && (
              <>
                <p>{ended === "wo" ? t("哪一队没来？") : t("哪一队退赛？")}</p>
                <div class="chips">
                  {([0, 1] as const).map((side) => (
                    <button
                      type="button"
                      key={side}
                      class={loser === side ? "chip on" : "chip"}
                      aria-pressed={loser === side}
                      onClick={() => {
                        setLoser(side);
                        setError("");
                      }}
                    >
                      {names[side]}
                    </button>
                  ))}
                </div>
                <p class="muted small">{t("算对面赢，这场不计净胜分。")}</p>
              </>
            )}
          </div>
        )}
        {error && <p class="error">{error}</p>}
        {editing ? (
          <>
            <button type="button" class="button block" disabled={busy} onClick={save}>
              {t("保存")}
            </button>
            {!tn.manages && <p class="muted small tn-score-note">{t("对面任意一人确认后就算数。")}</p>}
          </>
        ) : !m.canConfirm ? (
          m.state === "pending" && <p class="muted small tn-score-note">{t("等对面确认")}</p>
        ) : (
          <>
            <button type="button" class="button block" disabled={busy} onClick={confirm}>
              {t("比分没错，确认")}
            </button>
            <button type="button" class="button secondary block" disabled={busy} onClick={() => setEditing(true)}>
              {t("不对，改一下")}
            </button>
          </>
        )}
      </Card>
      {board && (
        <MatchBoard
          id={`${props.url}/${m.id}`}
          names={names}
          scoring={tn.scoring}
          onClose={() => setBoard(false)}
          onDone={counted}
        />
      )}
    </Panel>
  );
}

/** Whom someone signing up for doubles plays with: a group member, a friend by name, or nobody yet. */
export type PartnerPick = { mode: "member"; id: string | null } | { mode: "friend"; name: string } | { mode: "none" };

export function partnerNow(e: MyEvent): PartnerPick {
  const p = e.tournament?.myPartner;
  if (p?.id) return { mode: "member", id: p.id };
  if (p) return { mode: "friend", name: e.myFriends?.[0] ?? "" };
  return e.selfSignedUp ? { mode: "none" } : { mode: "member", id: null };
}

/** The question the form of a doubles 比赛 asks for itself: who one may pick. */
export const partnerAsks = (base: string, e: MyEvent): string[] => {
  const tn = e.tournament;
  return tn && !tn.drawn && !e.broughtBy && playersPerSide(tn.kind) === 2 ? [`${base}/events/${e.id}/partners`] : [];
};

export function PartnerPicker(props: {
  base: string;
  e: MyEvent;
  value: PartnerPick;
  onChange: (p: PartnerPick) => void;
}) {
  const { value } = props;
  const [res] = useApi<{ members: Pick<GuestChoice, "id" | "name">[] }>(`${props.base}/events/${props.e.id}/partners`);
  const [find, setFind] = useState("");
  const tab = (mode: PartnerPick["mode"], label: string, to: PartnerPick) => (
    <button type="button" aria-pressed={value.mode === mode} onClick={() => value.mode !== mode && props.onChange(to)}>
      {label}
    </button>
  );
  return (
    <div class="tn-partner">
      <span class="tn-partner-label">{t("搭档")}</span>
      <div class="seg" role="group" aria-label={t("搭档")}>
        {tab("member", t("群友"), { mode: "member", id: null })}
        {tab("friend", t("朋友"), { mode: "friend", name: "" })}
        {tab("none", t("还没有"), { mode: "none" })}
      </div>
      {value.mode === "member" && (
        <Load result={res}>
          {({ members }) => {
            const picked = members.find((m) => m.id === value.id);
            const q = find.trim().toLowerCase();
            const shown = members.filter((m) => m !== picked && (!q || m.name.toLowerCase().includes(q)));
            return (
              <>
                {members.length > 8 && (
                  <input
                    type="search"
                    value={find}
                    placeholder={t("找群友")}
                    aria-label={t("找群友")}
                    onInput={(ev) => setFind((ev.target as HTMLInputElement).value)}
                  />
                )}
                <div class="chips tn-people">
                  {(picked ? [picked, ...shown] : shown).map((m) => (
                    <button
                      type="button"
                      key={m.id}
                      class={m.id === value.id ? "chip on" : "chip"}
                      aria-pressed={m.id === value.id}
                      onClick={() => props.onChange({ mode: "member", id: m.id === value.id ? null : m.id })}
                    >
                      {m.name}
                    </button>
                  ))}
                </div>
                <p class="muted small">{t("搭档会一起上名单并收到通知，不想打可以自己取消。费用各付各的。")}</p>
              </>
            );
          }}
        </Load>
      )}
      {value.mode === "friend" && (
        <input
          type="text"
          maxLength={20}
          value={value.name}
          placeholder={t("朋友的名字")}
          aria-label={t("朋友的名字")}
          onInput={(ev) => props.onChange({ mode: "friend", name: (ev.target as HTMLInputElement).value })}
        />
      )}
      {value.mode === "none" && (
        <p class="muted small">{t("报名截止后和其他没有搭档的人随机配对；如果落单，就不能参加这次比赛，不收费。")}</p>
      )}
    </div>
  );
}
