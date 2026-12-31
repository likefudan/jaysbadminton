import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import { GUEST_NAME_MAX, MATCH_GAMES_MAX, SCORE_DAYS } from "../shared/rules";
import type { Match, MatchPlayer, MyEvent, ReadMatch, ReadSeat, ScorePeople } from "../shared/types";
import { api } from "./api";
import { Avatar } from "./Avatar";
import { Card, Load, useAction } from "./components";
import { useApi } from "./hooks";
import { t } from "./i18n";
import { Panel } from "./Panel";
import { Oops } from "./ui/Oops";
import { PhotoView } from "./ui/PhotoInputs";
import { ReadBox } from "./ReadScores";

/** A shuttlecock: the feathered skirt over the cork. */
const ShuttleIcon = () => (
  <svg class="score-icon" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
    <path
      d="M6.5 3h11l-3.2 12.2h-4.6zM9.6 3l1.3 12.2M14.4 3l-1.3 12.2M7.6 7.5h8.8"
      fill="none"
      stroke="currentColor"
      stroke-width="1.6"
      stroke-linejoin="round"
    />
    <path d="M9.7 15.2h4.6v1.3a2.3 2.3 0 0 1-4.6 0z" fill="currentColor" />
  </svg>
);

/** A match seen from the viewer's side: theirs on the left when they played on the other. */
function oriented(m: Match) {
  const flip = m.sides[1].some((p) => p.me);
  return {
    left: flip ? m.sides[1] : m.sides[0],
    right: flip ? m.sides[0] : m.sides[1],
    games: flip ? m.games.map(([a, b]) => [b, a] as [number, number]) : m.games,
  };
}

function Name(props: { p: MatchPlayer; win: boolean }) {
  const { p } = props;
  const label = p.id === null ? (p.name ? `${t("路人")}·${p.name}` : t("路人")) : p.me ? t("你") : p.name;
  return <span class={`score-name${p.id === null ? " guest" : ""}${props.win ? " win" : ""}`}>{label}</span>;
}

/** The match card: both sides, each game, and where it stands. */
function MatchCard(props: { m: Match; children?: ComponentChildren }) {
  const { m } = props;
  const o = oriented(m);
  const won = o.games.filter(([a, b]) => a > b).length;
  const lost = o.games.length - won;
  // Any one of the other side confirms it; the recorder's side is sides[0].
  const waiting = m.sides[1].filter((p) => p.id !== null && p.answer === null);
  const rejecter = m.sides.flat().find((p) => p.answer === "no");
  return (
    <li class="score-match">
      <div class="score-side">
        {o.left.map((p, i) => (
          <Name key={i} p={p} win={won > lost} />
        ))}
      </div>
      <div class="score-games">
        {o.games.map(([a, b], i) => (
          <span key={i} class={i === 0 ? "score-game first" : "score-game"}>
            {a} : {b}
          </span>
        ))}
      </div>
      <div class="score-side right">
        {o.right.map((p, i) => (
          <Name key={i} p={p} win={lost > won} />
        ))}
      </div>
      <div class="score-meta">
        <span>{m.doubles ? t("双打") : t("单打")}</span>
        <span class="score-sp" />
        {m.status === "confirmed" && <span class="score-tag ok">{t("✓ 已确认")}</span>}
        {m.status === "pending" && (
          <span class="score-tag wait">
            {t("等 {names} 确认", { names: waiting.map((p) => (p.me ? t("你") : p.name)).join(" / ") })}
          </span>
        )}
        {m.status === "rejected" && (
          <span class="score-tag no">
            {t("{name} 说比分不对", { name: rejecter?.me ? t("你") : (rejecter?.name ?? "") })}
          </span>
        )}
        {m.status === "expired" && <span class="score-tag no">{t("没确认，不算数")}</span>}
      </div>
      {props.children}
    </li>
  );
}

/**
 * 比分 on an event card (Ke Li 2026-11-21): matches recorded at it, the ones waiting for the viewer
 * first with 确认 / 比分不对, and 「记录比分」 while they may record one.
 */
export function ScoreRow(props: { base: string; e: MyEvent; onChange: () => void }) {
  const s = props.e.scores;
  const [form, setForm] = useState<{ redo?: Match } | null>(null);
  const { busy, error, run } = useAction();
  if (!s) return null;
  const url = `${props.base}/events/${props.e.id}/scores`;
  const act = async (path: string, body: unknown) => {
    if ((await run(() => api(`${url}/${path}`, body))) !== undefined) props.onChange();
  };
  const ask = s.matches.filter((m) => m.toAnswer);
  const rest = s.matches.filter((m) => !m.toAnswer);
  return (
    <div class="score-foot">
      <div class="score-head">
        <ShuttleIcon />
        <span>{t("比分")}</span>
        <span class="score-sp" />
        {s.open && (
          <button type="button" class="button secondary" onClick={() => setForm({})}>
            {t("记录比分")}
          </button>
        )}
      </div>
      {error && <p class="error">{error}</p>}
      {ask.length > 0 && (
        <ul class="score-list">
          {ask.map((m) => (
            <MatchCard key={m.id} m={m}>
              <div class="score-ask">
                <p>{t("{name} 记录了这场，等你确认", { name: m.recorder })}</p>
                <div class="score-btns">
                  <button
                    type="button"
                    class="button"
                    disabled={busy}
                    onClick={() => act(`${m.id}/answer`, { ok: true })}
                  >
                    {t("确认")}
                  </button>
                  <button
                    type="button"
                    class="button secondary"
                    disabled={busy}
                    onClick={() => act(`${m.id}/answer`, { ok: false })}
                  >
                    {t("比分不对")}
                  </button>
                </div>
              </div>
            </MatchCard>
          ))}
        </ul>
      )}
      {rest.length > 0 ? (
        <ul class="score-list">
          {rest.map((m) => (
            <MatchCard key={m.id} m={m}>
              {m.mine && m.status !== "confirmed" && (
                <div class="score-mine">
                  {s.open && m.status !== "pending" && (
                    <button type="button" class="link-button" onClick={() => setForm({ redo: m })}>
                      {t("改了重新提交")}
                    </button>
                  )}
                  <button
                    type="button"
                    class="link-button score-del"
                    disabled={busy}
                    onClick={() => act(`${m.id}/delete`, {})}
                  >
                    {t("删除")}
                  </button>
                </div>
              )}
            </MatchCard>
          ))}
        </ul>
      ) : (
        ask.length === 0 && <p class="muted small score-empty">{t("还没有比分。对方有一人确认就算数。")}</p>
      )}
      {form && (
        <RecordPanel
          base={props.base}
          eventId={props.e.id}
          redo={form.redo}
          ai={!!s.ai}
          onClose={(saved) => {
            setForm(null);
            if (saved) props.onChange();
          }}
        />
      )}
    </div>
  );
}

/** A picked player: a member, or a 路人 with a name that may stay empty. */
type Seat = { id: string; name: string } | { guest: string } | null;
type SlotKey = "partner" | "opp0" | "opp1";
const SLOTS: SlotKey[] = ["partner", "opp0", "opp1"];

function RecordPanel(props: {
  base: string;
  eventId: number;
  redo?: Match;
  ai: boolean;
  onClose: (saved: boolean) => void;
}) {
  const url = `${props.base}/events/${props.eventId}/scores`;
  const [res] = useApi<ScorePeople>(`${url}/people`);
  // 说一句 or 拍计分纸 first, 自己填 below it; a sheet may hold several matches, checked one after another.
  const [byHand, setByHand] = useState(!props.ai || !!props.redo);
  const [read, setRead] = useState<{ matches: ReadMatch[]; photo: string | null; at: number } | null>(null);
  const [none, setNone] = useState(false);
  const [saved, setSaved] = useState(false);
  const title = t("记录比分");
  const next = (done: boolean) => {
    if (!read || read.at + 1 >= read.matches.length) return props.onClose(saved || done);
    if (done) setSaved(true);
    setRead({ ...read, at: read.at + 1 });
  };
  return (
    <Panel title={title} label={title} onClose={() => props.onClose(saved)}>
      <Load result={res}>
        {(d) =>
          !byHand && !read ? (
            <Card>
              <ReadBox<{ matches: ReadMatch[] }>
                path={`${url}/read`}
                example={t("例如：我和 Amy 21 比 15 赢了 Leo 和陈晨")}
                onRead={({ matches }, photo) => {
                  setNone(matches.length === 0);
                  if (matches.length > 0) setRead({ matches, photo, at: 0 });
                }}
              />
              <Oops error={none ? t("没有找到你打的比赛。换个说法，或者自己填。") : null} />
              <button type="button" class="button secondary block" onClick={() => setByHand(true)}>
                {t("自己填")}
              </button>
            </Card>
          ) : (
            <>
              {read?.photo && <PhotoView url={read.photo} alt={t("计分纸照片")} />}
              {read && read.matches.length > 1 && (
                <p class="read-count">
                  <b>{t("第 {n} 场，共 {total} 场", { n: read.at + 1, total: read.matches.length })}</b>
                  <button type="button" class="link-button" onClick={() => next(false)}>
                    {t("不记这场")}
                  </button>
                </p>
              )}
              <RecordForm
                key={read?.at ?? 0}
                base={props.base}
                eventId={props.eventId}
                redo={props.redo}
                read={read?.matches[read.at]}
                people={d.people}
                onSaved={() => next(true)}
              />
            </>
          )
        }
      </Load>
    </Panel>
  );
}

const readSeat = (s: ReadSeat | null | undefined): Seat =>
  !s ? null : s.id === null ? { guest: s.name } : { id: s.id, name: s.name };

const seatOf = (p: MatchPlayer | undefined): Seat =>
  !p ? null : p.id === null ? { guest: p.name } : { id: p.id, name: p.name };

function RecordForm(props: {
  base: string;
  eventId: number;
  redo?: Match;
  /** What AI made of a sentence or a sheet: filled in, to be checked. */
  read?: ReadMatch;
  people: ScorePeople["people"];
  onSaved: () => void;
}) {
  const r = props.redo;
  const { read } = props;
  const [doubles, setDoubles] = useState((r ?? read)?.doubles ?? true);
  const [seats, setSeats] = useState<Record<SlotKey, Seat>>(
    read
      ? { partner: readSeat(read.partner), opp0: readSeat(read.opponents[0]), opp1: readSeat(read.opponents[1]) }
      : { partner: seatOf(r?.sides[0][1]), opp0: seatOf(r?.sides[1][0]), opp1: seatOf(r?.sides[1][1]) },
  );
  const [active, setActive] = useState<SlotKey | null>(() =>
    r ? null : ((doubles ? SLOTS : SLOTS.slice(1, 2)).find((k) => !seats[k]) ?? null),
  );
  const [games, setGames] = useState<[string, string][]>(() => {
    const given = (r ?? read)?.games ?? [];
    return given.length > 0 ? given.map(([a, b]) => [String(a), String(b)]) : [["", ""]];
  });
  // What AI wasn't sure of stays yellow until it is changed.
  const [doubt, setDoubt] = useState<Partial<Record<SlotKey, ReadSeat>>>(() => {
    const of = { partner: read?.partner, opp0: read?.opponents[0], opp1: read?.opponents[1] };
    return Object.fromEntries(SLOTS.flatMap((k) => (of[k]?.unsure ? [[k, of[k]]] : [])));
  });
  const [doubtGames, setDoubtGames] = useState<number[]>(read?.unsure ?? []);
  const putGame = (i: number, side: 0 | 1, v: string) => {
    setDoubtGames(doubtGames.filter((n) => n !== i));
    setGames(games.map((g, j) => (j !== i ? g : side === 0 ? [v, g[1]] : [g[0], v])));
  };
  const { busy, error, run, setError } = useAction();
  const keys: SlotKey[] = doubles ? SLOTS : ["opp0"];
  const used = new Set(keys.flatMap((k) => (seats[k] && "id" in seats[k]! ? [(seats[k] as { id: string }).id] : [])));

  const put = (seat: Seat) => {
    if (!active) return;
    const next = { ...seats, [active]: seat };
    setSeats(next);
    setActive(keys.find((k) => !next[k]) ?? null);
  };
  const tapSlot = (k: SlotKey) => {
    setSeats({ ...seats, [k]: null });
    setDoubt({ ...doubt, [k]: undefined });
    setActive(k);
  };
  const setMode = (d: boolean) => {
    setDoubles(d);
    setActive((d ? SLOTS : SLOTS.slice(1, 2)).find((k) => !seats[k]) ?? null);
  };

  const slot = (k: SlotKey) => {
    const s = seats[k];
    if (!s)
      return (
        <button
          type="button"
          key={k}
          class={`score-slot empty${active === k ? " active" : ""}`}
          onClick={() => setActive(k)}
        >
          {t("＋ 选人")}
        </button>
      );
    if ("guest" in s)
      return (
        <span key={k} class={`score-slot guest${doubt[k] ? " unsure" : ""}`}>
          <input
            type="text"
            value={s.guest}
            maxLength={GUEST_NAME_MAX}
            placeholder={t("路人（名字可不填）")}
            aria-label={t("路人的名字")}
            onInput={(ev) => setSeats({ ...seats, [k]: { guest: (ev.target as HTMLInputElement).value } })}
          />
          <button type="button" class="score-x" aria-label={t("换人")} onClick={() => tapSlot(k)}>
            ×
          </button>
        </span>
      );
    return (
      <button
        type="button"
        key={k}
        class={`score-slot${doubt[k] ? " unsure" : ""}`}
        onClick={() => tapSlot(k)}
        aria-label={t("换人")}
      >
        <Avatar src={props.people.find((p) => p.id === s.id)?.avatar ?? null} name={s.name} size={26} />
        {s.name}
        <span class="score-x" aria-hidden="true">
          ×
        </span>
      </button>
    );
  };

  const picker = active && (
    <div class="score-pick">
      {props.people.map((p) => (
        <button type="button" key={p.id} disabled={used.has(p.id)} onClick={() => put({ id: p.id, name: p.name })}>
          {p.name}
        </button>
      ))}
      <button type="button" class="guest" onClick={() => put({ guest: "" })}>
        {t("＋ 路人")}
      </button>
    </div>
  );

  /** 「小李」是 Leo 吗: under the side it is about, until that seat is changed. */
  const asks = (list: SlotKey[]) =>
    list.map((k) => {
      const d = doubles || k === "opp0" ? doubt[k] : undefined;
      if (!d) return null;
      const said = d.said || d.name;
      return (
        <p key={`ask-${k}`} class="read-hint">
          {d.id === null
            ? t("名单上没有「{said}」，先当路人。是群友的话点 × 重选。", { said })
            : t("「{said}」是 {name} 吗？不是就点名字换人。", { said, name: d.name })}
        </p>
      );
    });

  const toPlayer = (s: Seat) => (!s ? null : "id" in s ? { id: s.id } : { guest: s.guest });
  /** The other side's members, any of whom may confirm. */
  const asked = keys
    .filter((k) => k !== "partner")
    .map((k) => seats[k])
    .filter((s) => s && "id" in s) as { name: string }[];

  async function save() {
    if (keys.some((k) => !seats[k])) return setError(t("请选好双方的人"));
    const parsed = games.filter(([a, b]) => a.trim() !== "" || b.trim() !== "").map(([a, b]) => [Number(a), Number(b)]);
    const ok = await run(() =>
      api(`${props.base}/events/${props.eventId}/scores`, {
        doubles,
        partner: doubles ? toPlayer(seats.partner) : undefined,
        opponents: (doubles ? [seats.opp0, seats.opp1] : [seats.opp0]).map(toPlayer),
        games: parsed,
        replaces: r?.id,
      }),
    );
    if (ok !== undefined) props.onSaved();
  }

  return (
    <div class="score-form">
      <div class="seg" role="group" aria-label={t("单打还是双打")}>
        <button type="button" class={doubles ? "" : "on"} aria-pressed={!doubles} onClick={() => setMode(false)}>
          {t("单打")}
        </button>
        <button type="button" class={doubles ? "on" : ""} aria-pressed={doubles} onClick={() => setMode(true)}>
          {t("双打")}
        </button>
      </div>
      <section class="score-team">
        <h4>{t("我方")}</h4>
        <div class="score-slots">
          <span class="score-slot me">{t("你")}</span>
          {doubles && slot("partner")}
        </div>
        {asks(["partner"])}
        {active === "partner" && picker}
      </section>
      <section class="score-team">
        <h4>{t("对方")}</h4>
        <div class="score-slots">
          {slot("opp0")}
          {doubles && slot("opp1")}
        </div>
        {asks(["opp0", "opp1"])}
        {(active === "opp0" || active === "opp1") && picker}
        <p class="muted small">{t("只能选这场来打球的人。对方至少要有一位群友。")}</p>
      </section>
      <section>
        <h4 class="score-label">{t("比分（我方在前）")}</h4>
        <div class="score-inputs">
          {games.map(([a, b], i) => (
            <div class="score-input" key={i}>
              <span>{t("第 {n} 局", { n: i + 1 })}</span>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                max={99}
                value={a}
                aria-label={t("第 {n} 局我方", { n: i + 1 })}
                class={doubtGames.includes(i) ? "unsure" : ""}
                onInput={(ev) => putGame(i, 0, (ev.target as HTMLInputElement).value)}
              />
              <b>:</b>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                max={99}
                value={b}
                aria-label={t("第 {n} 局对方", { n: i + 1 })}
                class={doubtGames.includes(i) ? "unsure" : ""}
                onInput={(ev) => putGame(i, 1, (ev.target as HTMLInputElement).value)}
              />
            </div>
          ))}
        </div>
        {doubtGames.length > 0 && <p class="read-hint">{t("黄色的拿不准，请对一下。")}</p>}
        <div class="score-more">
          {games.length < MATCH_GAMES_MAX && (
            <button type="button" class="link-button" onClick={() => setGames([...games, ["", ""]])}>
              {t("＋ 再加一局")}
            </button>
          )}
          {games.length > 1 && (
            <button type="button" class="link-button" onClick={() => setGames(games.slice(0, -1))}>
              {t("去掉最后一局")}
            </button>
          )}
        </div>
      </section>
      <p class="muted small">
        {asked.length > 0
          ? t("保存后推送给 {names}，有一人确认就算数；{n} 天内没确认就作废。", {
              names: asked.map((o) => o.name).join(" / "),
              n: SCORE_DAYS,
            })
          : t("对方有一人确认就算数；{n} 天内没确认就作废。", { n: SCORE_DAYS })}
      </p>
      {error && <p class="error">{error}</p>}
      <button type="button" class="button score-save" disabled={busy} onClick={save}>
        {t("保存")}
      </button>
    </div>
  );
}
