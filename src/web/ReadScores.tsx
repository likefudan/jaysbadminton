import { useState } from "preact/hooks";
import { SCORE_TEXT_MAX } from "../shared/rules";
import { gamesOf, matchWinner, SCORING_ZH } from "../shared/tournament";
import type { ReadSheet, TMatch, Tournament } from "../shared/types";
import { api } from "./api";
import { Card, typedNumber, useAction } from "./components";
import { t } from "./i18n";
import { buzz } from "./native";
import { Panel } from "./Panel";
import { Oops } from "./ui/Oops";
import { PhotoInputs, PhotoView, readable } from "./ui/PhotoInputs";

/**
 * AI 记比分 (Ke Li 2026-12-30): one sentence, typed or spoken into the keyboard's own dictation (nothing is
 * recorded here), or a photo of the score sheet. What is read comes back through `onRead`, with the photo
 * to check it against.
 */
export function ReadBox<T>(props: { path: string; example: string; onRead: (read: T, photo: string | null) => void }) {
  const [text, setText] = useState("");
  const [doing, setDoing] = useState<"text" | "photo" | null>(null);
  const { busy, error, run } = useAction();
  async function read(how: "text" | "photo", body: () => Promise<{ text: string } | { image: string }>) {
    setDoing(how);
    await run(async () => {
      const sent = await body();
      const got = await api<T>(props.path, sent);
      props.onRead(got, "image" in sent ? `data:image/jpeg;base64,${sent.image}` : null);
    });
    setDoing(null);
  }
  return (
    <div class="read-box">
      <label class="field">
        <span>{t("说一句，或打字")}</span>
        <textarea
          rows={3}
          maxLength={SCORE_TEXT_MAX}
          value={text}
          placeholder={props.example}
          disabled={busy}
          onInput={(ev) => setText((ev.target as HTMLTextAreaElement).value)}
        />
      </label>
      <button
        type="button"
        class="button block"
        disabled={busy || !text.trim()}
        onClick={() => read("text", async () => ({ text }))}
      >
        {doing === "text" ? t("识别中…") : t("填好")}
      </button>
      <PhotoInputs
        busy={busy}
        label={doing === "photo" ? t("识别中…") : t("📷 拍计分纸")}
        onPick={(file) => read("photo", async () => ({ image: await readable(file) }))}
      />
      <Oops error={error} />
    </div>
  );
}

interface Row {
  m: TMatch;
  games: [string, string][];
  unsure: number[];
  error: string;
}

/** 拍计分纸 of a 比赛, for whoever runs it: read, check every match, then record them one after another. */
export function SheetPanel(props: {
  url: string;
  tn: Tournament;
  matches: TMatch[];
  nameOf: (side: number | null) => string;
  onClose: (saved: boolean) => void;
}) {
  const { tn } = props;
  const [rows, setRows] = useState<Row[] | null>(null);
  const [left, setLeft] = useState(0);
  const [photo, setPhoto] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const { busy, error, run } = useAction();

  function show(read: ReadSheet, url: string | null) {
    setPhoto(url);
    setLeft(read.left);
    setRows(
      read.matches.flatMap((r) => {
        const m = props.matches.find((x) => x.id === r.id);
        const games = Array.from({ length: gamesOf(tn.scoring) }, (_, i): [string, string] =>
          r.games[i] ? [`${r.games[i][0]}`, `${r.games[i][1]}`] : ["", ""],
        );
        return m ? [{ m, games, unsure: r.unsure, error: "" }] : [];
      }),
    );
  }
  const edit = (id: number, change: (r: Row) => Row) =>
    setRows((all) => all && all.map((r) => (r.m.id === id ? change(r) : r)));
  const put = (id: number, i: number, side: 0 | 1, v: string) =>
    edit(id, (r) => ({
      ...r,
      error: "",
      unsure: r.unsure.filter((n) => n !== i),
      games: r.games.map((g, j) => (j !== i ? g : side === 0 ? [v, g[1]] : [g[0], v])),
    }));

  async function save() {
    const bad = t("比分不对：这场是{rule}", { rule: t(SCORING_ZH[tn.scoring]) });
    const played = (r: Row) =>
      r.games
        .filter(([a, b]) => a.trim() !== "" || b.trim() !== "")
        .map(([a, b]): [number, number] => [typedNumber(a), typedNumber(b)]);
    const checked = rows!.map((r) => ({ ...r, error: matchWinner(played(r), tn.scoring) === null ? bad : "" }));
    setRows(checked);
    if (checked.some((r) => r.error)) return;
    await run(async () => {
      const failed: Row[] = [];
      for (const r of checked) {
        try {
          await api(`${props.url}/matches/${r.m.id}/score`, { games: played(r) });
          setSaved(true);
        } catch (err) {
          failed.push({ ...r, error: err instanceof Error ? err.message : String(err) });
        }
      }
      if (failed.length > 0) return setRows(failed); // the others are in; these stay to be put right
      buzz();
      props.onClose(true);
    });
  }

  const title = rows ? t("核对比分") : t("一次记几场比分");
  return (
    <Panel title={title} label={title} onClose={() => props.onClose(saved)}>
      <Card>
        {!rows ? (
          <ReadBox<ReadSheet>
            path={`${props.url}/matches/read`}
            example={t("例如：小明和陈晨 21 比 15 赢了 Nick 和 Ivy")}
            onRead={show}
          />
        ) : (
          <>
            {photo && <PhotoView url={photo} alt={t("计分纸照片")} />}
            {rows.length === 0 && <p>{t("没有找到还没记的比赛。")}</p>}
            {rows.map((r) => (
              <div class="read-match" key={r.m.id}>
                <button
                  type="button"
                  class="score-x"
                  aria-label={t("不记这场")}
                  disabled={busy}
                  onClick={() => setRows(rows.filter((x) => x !== r))}
                >
                  ×
                </button>
                {([0, 1] as const).map((side) => (
                  <div class="read-side" key={side}>
                    <span>{props.nameOf(side === 0 ? r.m.a : r.m.b)}</span>
                    {r.games.map((g, i) => (
                      <input
                        key={i}
                        type="number"
                        inputMode="numeric"
                        min={0}
                        max={30}
                        class={r.unsure.includes(i) ? "unsure" : ""}
                        value={g[side]}
                        disabled={busy}
                        aria-label={`${props.nameOf(side === 0 ? r.m.a : r.m.b)} ${t("第 {n} 局", { n: i + 1 })}`}
                        onInput={(ev) => put(r.m.id, i, side, (ev.target as HTMLInputElement).value)}
                      />
                    ))}
                  </div>
                ))}
                <Oops error={r.error} />
              </div>
            ))}
            {rows.some((r) => r.unsure.length > 0) && <p class="read-hint">{t("黄色的拿不准，请对一下。")}</p>}
            {left > 0 && (
              <p class="muted small">{t("另外 {n} 场没列出来：已经记过，或者对不上这次的对阵。", { n: left })}</p>
            )}
            <Oops error={error} />
            {rows.length > 0 && (
              <button type="button" class="button block" disabled={busy} onClick={save}>
                {t("{n} 场都没错，保存", { n: rows.length })}
              </button>
            )}
            <button type="button" class="button secondary block" disabled={busy} onClick={() => setRows(null)}>
              {t("重新来")}
            </button>
          </>
        )}
      </Card>
    </Panel>
  );
}
