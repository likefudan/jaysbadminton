import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import { gamesOf, KIND_RULE, KIND_ZH, matchWinner, SCORING_ZH } from "../shared/tournament";
import type { GuestChoice, MyEvent, TMatch, Tournament, TSide } from "../shared/types";
import { api } from "./api";
import { ask } from "./ask";
import { Card, Load, useAction } from "./components";
import { useApi } from "./hooks";
import { t } from "./i18n";
import { buzz } from "./native";
import { Panel } from "./Panel";

/** 混双 · 一男一女，或两位女生: the one line that says who may enter. */
export const kindLine = (kind: Tournament["kind"]) => `${t(KIND_ZH[kind])} · ${t(KIND_RULE[kind])}`;

/**
 * 比赛 on an event's card (Ke Li 2026-12-30, 浅色版): a dark header saying what is played and how far it
 * is, then the sides before the draw, and the table and the matches after it. Scores are recorded and
 * confirmed from a match's own row.
 */
export function TournamentPart(props: { base: string; e: MyEvent; onChange: () => void }) {
  const tn = props.e.tournament;
  const [open, setOpen] = useState<number | null>(null);
  if (!tn || props.e.status === "cancelled") return null;
  const all = tn.rounds.flat();
  const done = all.filter((m) => m.state === "done").length;
  const over = all.length > 0 && done === all.length;
  const url = `${props.base}/events/${props.e.id}`;
  const sides = new Map(tn.sides.map((s) => [s.id, s]));
  const next = all.find((m) => m.mine && m.canConfirm) ?? all.find((m) => m.mine && m.state === "open");
  const match = all.find((m) => m.id === open);
  const row = (m: TMatch) => <MatchRow key={m.id} m={m} sides={sides} onOpen={() => setOpen(m.id)} />;
  return (
    <div class="tn">
      <Head tn={tn} open={props.e.status === "open"} done={done} total={all.length} over={over} />
      {over && <Champion tn={tn} sides={sides} />}
      {!tn.drawn && <Entries url={url} tn={tn} onChange={props.onChange} />}
      {tn.drawn && (
        <>
          {next && (
            <section class="tn-box tn-next">
              <h4>{next.canConfirm ? t("等你确认") : t("你的下一场")}</h4>
              {row(next)}
            </section>
          )}
          {tn.table.length > 0 && <Table tn={tn} sides={sides} />}
          {tn.rounds.map((round, i) => (
            <section class="tn-box" key={i}>
              <h4>{t("第 {n} 轮", { n: i + 1 })}</h4>
              {round.map(row)}
            </section>
          ))}
          {tn.canRedraw && <DrawButton url={url} tn={tn} again onChange={props.onChange} />}
        </>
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

function Head(props: { tn: Tournament; open: boolean; done: number; total: number; over: boolean }) {
  const { tn, total, done } = props;
  const at = props.over ? 4 : tn.drawn ? 2 : props.open ? 0 : 1;
  const stage = props.over
    ? t("比赛结束")
    : tn.drawn
      ? total > 0
        ? t("已打 {done} / {total} 场", { done, total })
        : t("比赛中")
      : props.open
        ? t("报名中")
        : t("等待抽签");
  return (
    <div class="tn-head">
      <p class="tn-chips">
        <i class="lit">{t(KIND_ZH[tn.kind])}</i>
        {tn.count > 0 && <i>{t("{n} 队", { n: tn.count })}</i>}
        {tn.format && <i>{t("循环赛")}</i>}
        <i>{t(SCORING_ZH[tn.scoring])}</i>
      </p>
      <b>{stage}</b>
      <ol class="tn-steps">
        {[t("报名"), t("抽签"), t("比赛"), t("名次")].map((s, i) => (
          <li key={s} class={i < at ? "done" : i === at ? "now" : ""} aria-current={i === at ? "step" : undefined}>
            {s}
          </li>
        ))}
      </ol>
    </div>
  );
}

const nameOf = (s: TSide | undefined) => s?.names.join(" / ") ?? "";

function Champion(props: { tn: Tournament; sides: Map<number, TSide> }) {
  const [first, second] = props.tn.table;
  if (!first) return null;
  return (
    <div class="tn-champ">
      <span class="tn-cup" aria-hidden="true">
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          width="22"
          height="22"
          fill="none"
          stroke="currentColor"
          stroke-width="1.9"
        >
          <path
            d="M7 4h10v5a5 5 0 0 1-10 0zM7 6H4c0 3 1.2 4.6 3.4 5M17 6h3c0 3-1.2 4.6-3.4 5M12 14v4M8 20h8"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
      </span>
      <div>
        <small>{t("冠军")}</small>
        <b>{nameOf(props.sides.get(first.side))}</b>
        {second && <small>{t("亚军 {name}", { name: nameOf(props.sides.get(second.side)) })}</small>}
      </div>
    </div>
  );
}

/** Before the draw: who may enter, who is in, and 随机抽签 for whoever runs it. */
function Entries(props: { url: string; tn: Tournament; onChange: () => void }) {
  const { tn } = props;
  return (
    <>
      <p class="tn-rule">{kindLine(tn.kind)}</p>
      {(tn.sides.length > 0 || tn.waiting.length > 0) && (
        <section class="tn-box">
          <h4>{t("已报名 {n} 队", { n: tn.count })}</h4>
          {tn.sides.map((s) => (
            <p key={s.id} class={s.mine ? "tn-entry mine" : "tn-entry"}>
              {nameOf(s)}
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
      {tn.canDraw && <DrawButton url={props.url} tn={tn} onChange={props.onChange} />}
    </>
  );
}

function DrawButton(props: { url: string; tn: Tournament; again?: boolean; onChange: () => void }) {
  const { busy, error, run } = useAction();
  const n = props.tn.count;
  async function draw() {
    const vars = { n, m: (n * (n - 1)) / 2 };
    const question = props.again
      ? t("重新随机抽签？现在的对阵会全部换掉。")
      : t("{n} 队打循环赛，一共 {m} 场。没有搭档的人会随机配对。现在抽签吗？", vars);
    if (!(await ask(question))) return;
    const res = await run(() => api<{ left: string[] }>(`${props.url}/draw`, {}));
    if (!res) return;
    buzz();
    if (res.left.length > 0) await ask(t("{name} 没有搭档，这次没排进去。", { name: res.left.join("、") }));
    props.onChange();
  }
  return (
    <>
      {error && <p class="error">{error}</p>}
      <button
        type="button"
        class={props.again ? "button secondary block" : "button block"}
        disabled={busy}
        onClick={draw}
      >
        {props.again ? t("重新抽签") : t("随机抽签")}
      </button>
    </>
  );
}

function Table(props: { tn: Tournament; sides: Map<number, TSide> }) {
  return (
    <section class="tn-box">
      <table class="tn-table">
        <thead>
          <tr>
            <th>{t("积分表")}</th>
            <th>{t("胜")}</th>
            <th>{t("负")}</th>
            <th>{t("净胜分")}</th>
          </tr>
        </thead>
        <tbody>
          {props.tn.table.map((r, i) => {
            const side = props.sides.get(r.side);
            return (
              <tr key={r.side} class={side?.mine ? "mine" : ""}>
                <td>
                  <i class={i === 0 && r.won > 0 ? "lead" : ""}>{i + 1}</i>
                  {nameOf(side)}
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

function MatchRow(props: { m: TMatch; sides: Map<number, TSide>; onOpen: () => void }) {
  const { m, sides } = props;
  const act = m.canConfirm ? t("确认") : m.state === "open" && m.canRecord ? t("记比分") : null;
  const line = (side: 0 | 1) => {
    const s = sides.get(side === 0 ? m.a : m.b);
    const cls = m.winner === null ? "" : m.winner === side ? "won" : "lost";
    return (
      <span class={`tn-line ${cls}${s?.mine ? " mine" : ""}`}>
        <span>{nameOf(s)}</span>
        {m.games?.map((g, i) => (
          <b key={i}>{g[side]}</b>
        ))}
      </span>
    );
  };
  const body: ComponentChildren = (
    <>
      <span class="tn-lines">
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

/** One match: confirm what the other side recorded, or fill in the score. */
function MatchPanel(props: {
  url: string;
  tn: Tournament;
  m: TMatch;
  sides: Map<number, TSide>;
  onClose: (saved: boolean) => void;
}) {
  const { tn, m, sides } = props;
  const [editing, setEditing] = useState(!m.canConfirm);
  const [games, setGames] = useState<[string, string][]>(() =>
    Array.from({ length: gamesOf(tn.scoring) }, (_, i): [string, string] => {
      const g = m.games?.[i];
      return g ? [String(g[0]), String(g[1])] : ["", ""];
    }),
  );
  const { busy, error, run, setError } = useAction();
  const names = [nameOf(sides.get(m.a)), nameOf(sides.get(m.b))] as const;
  const put = (i: number, side: 0 | 1, v: string) =>
    setGames(games.map((g, j) => (j !== i ? g : side === 0 ? [v, g[1]] : [g[0], v])));

  async function save() {
    // The third game stays empty when two decided it; a game half filled in is a mistake, not a 0.
    const filled = games.filter(([a, b]) => a.trim() !== "" || b.trim() !== "");
    const parsed = filled.map(([a, b]): [number, number] => [
      a.trim() === "" ? Number.NaN : Number(a),
      b.trim() === "" ? Number.NaN : Number(b),
    ]);
    if (matchWinner(parsed, tn.scoring) === null)
      return setError(t("比分不对：这场是{rule}", { rule: t(SCORING_ZH[tn.scoring]) }));
    if ((await run(() => api(`${props.url}/matches/${m.id}/score`, { games: parsed }))) === undefined) return;
    buzz();
    props.onClose(true);
  }
  async function confirm() {
    if ((await run(() => api(`${props.url}/matches/${m.id}/confirm`, { games: m.games }))) === undefined) return;
    buzz();
    props.onClose(true);
  }
  const title = editing ? t("记比分") : t("确认比分");
  return (
    <Panel title={title} label={title} onClose={() => props.onClose(false)}>
      <Card>
        <div class="tn-score">
          <div class="tn-score-row tn-score-names">
            <span>{names[0]}</span>
            <span>{names[1]}</span>
          </div>
          {editing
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
        <p class="muted small tn-score-note">{t(SCORING_ZH[tn.scoring])}</p>
        {error && <p class="error">{error}</p>}
        {editing ? (
          <>
            <button type="button" class="button block" disabled={busy} onClick={save}>
              {t("保存")}
            </button>
            {!tn.manages && <p class="muted small tn-score-note">{t("对面任意一人确认后就算数。")}</p>}
          </>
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
      {value.mode === "none" && <p class="muted small">{t("抽签时和其他没有搭档的人随机配对。")}</p>}
    </div>
  );
}
