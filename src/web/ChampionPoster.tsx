import { useEffect, useState } from "preact/hooks";
import { BYE, ENDED_ZH, FORMAT_ZH, KIND_ZH } from "../shared/tournament";
import type { MyEvent, TMatch, Tournament, TSide } from "../shared/types";
import { t } from "./i18n";
import { fmtDate } from "./lang";
import { Panel } from "./Panel";
import { fitText, shareSans, SystemShare } from "./ShareCard";
import { useSiteTitle } from "./site";

const W = 1080;
const H = 1350;
const LIME = "#c9f227";

export interface PosterText {
  /** 混双 · 淘汰赛 + 安慰赛, small and lit. */
  over: string;
  title: string;
  where: string;
  champion: string[];
  /** 亚军, 决赛, 季军, 安慰赛冠军: what there is of them. */
  rows: [string, string][];
  foot: string;
}

/** Who came out of a match first or second, or null while that isn't decided. */
function sideAfter(m: TMatch | undefined, won: boolean): number | null {
  if (!m) return null;
  // 轮空: whoever is there goes on.
  if (m.a === BYE || m.b === BYE) return won ? (m.a === BYE ? (m.b === BYE ? null : m.b) : m.a) : null;
  if (m.state !== "done" || m.winner === null) return null;
  return (m.winner === 0) === won ? m.a : m.b;
}

/**
 * 冠、亚、季军 and 安慰赛's champion, once there is a champion (Ke Li 2026-12-30). As usual in badminton
 * both who lost a semi-final are third; where 安慰赛 is the one match between those two, it decides.
 */
export function places(tn: Tournament) {
  if (!tn.podium) return null;
  const last = (rounds: TMatch[][]) => rounds[rounds.length - 1]?.[0];
  const forThird = tn.format === "ko" && tn.knockout.length === 2;
  const comfort = sideAfter(last(tn.consolation), true);
  const semis = tn.knockout[tn.knockout.length - 2] ?? [];
  const third = forThird
    ? [comfort]
    : tn.knockout.length > 0
      ? semis.map((m) => sideAfter(m, false))
      : [tn.tables[0]?.[2]?.side ?? null];
  return {
    first: tn.podium[0],
    second: tn.podium[1],
    third: third.filter((x): x is number => x !== null),
    consolation: forThird ? null : comfort,
  };
}

/** What the poster says, from the competition as the page has it. */
export function posterText(e: MyEvent, tn: Tournament, sides: Map<number, TSide>, site: string): PosterText {
  const { first, second, third, consolation } = places(tn)!;
  const name = (id: number) => sides.get(id)?.names.join(" / ") ?? "";
  const final = tn.knockout[tn.knockout.length - 1]?.[0];
  const rows: [string, string][] = [[t("亚军"), name(second)]];
  // The champion's points first, whichever side of the draw they were.
  if (final?.games && final.state === "done") {
    const points = final.games.map(([a, b]) => (final.winner === 0 ? `${a} : ${b}` : `${b} : ${a}`));
    if (final.ended) points.push(t("对手{how}", { how: t(ENDED_ZH[final.ended]) }));
    rows.push([t("决赛"), points.join("   ")]);
  }
  for (const id of third) rows.push([t("季军"), name(id)]);
  if (consolation !== null) rows.push([t("安慰赛冠军"), name(consolation)]);
  return {
    over: [t(KIND_ZH[tn.kind]), tn.format && t(FORMAT_ZH[tn.format])].filter(Boolean).join(" · "),
    title: e.title || t("{kind}比赛", { kind: t(KIND_ZH[tn.kind]) }),
    where: [fmtDate(e.date, false), e.location, t("{n} 队", { n: tn.count })].filter(Boolean).join(" · "),
    champion: sides.get(first)?.names ?? [],
    rows,
    foot: site,
  };
}

/** The largest size, from `size` down to `least`, at which the text fits; still cut with … below that. */
function fitted(ctx: CanvasRenderingContext2D, text: string, weight: number, size: number, least: number, max: number) {
  let px = size;
  const font = () => `${weight} ${px}px ${shareSans()}`;
  ctx.font = font();
  while (px > least && ctx.measureText(text).width > max) {
    px -= 4;
    ctx.font = font();
  }
  return { text: fitText(ctx, text, max), px };
}

/** 冠军海报 (Ke Li 2026-12-30, as in her mockup): dark, a court's lines behind, the champions large and lit. */
export async function drawPoster(p: PosterText): Promise<string> {
  await document.fonts?.ready;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#17171a";
  ctx.fillRect(0, 0, W, H);

  // The court, from above and turned.
  ctx.save();
  ctx.translate(890, 520);
  ctx.rotate((18 * Math.PI) / 180);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.09)";
  ctx.lineWidth = 9;
  ctx.strokeRect(-360, -600, 720, 1200);
  ctx.beginPath();
  ctx.moveTo(0, -600);
  ctx.lineTo(0, 600);
  ctx.moveTo(-360, 0);
  ctx.lineTo(360, 0);
  ctx.stroke();
  ctx.restore();

  const x = 80;
  const max = W - 2 * x;
  const line = (text: string, y: number, colour: string, weight: number, size: number, least = size) => {
    const fit = fitted(ctx, text, weight, size, least, max);
    ctx.fillStyle = colour;
    ctx.fillText(fit.text, x, y);
    return fit.px;
  };
  line(p.over, 132, LIME, 800, 38, 28);
  line(p.title, 222, "#fff", 900, 78, 48);
  line(p.where, 286, "#b9b7b0", 600, 38, 28);

  line(t("冠军"), 470, "#b9b7b0", 700, 42);
  // Partners each on a line of their own, so that long names stay large.
  const top = H - 150 - p.rows.length * 72;
  // As large as the room above the rows below takes.
  const room = (top - 100 - 480) / (p.champion.length * 1.18);
  let y = 480;
  for (const name of p.champion) {
    const px = Math.min(148, room, fitted(ctx, name, 900, 148, 64, max).px);
    y += px * 1.18;
    line(name, y, LIME, 900, px);
  }

  ctx.font = `600 40px ${shareSans()}`;
  const label = Math.max(...p.rows.map(([what]) => ctx.measureText(what).width)) + 44;
  for (const [i, [what, value]] of p.rows.entries()) {
    ctx.font = `600 40px ${shareSans()}`;
    ctx.fillStyle = "#8a8892";
    ctx.fillText(what, x, top + i * 72);
    ctx.font = `700 40px ${shareSans()}`;
    ctx.fillStyle = "#fff";
    ctx.fillText(fitText(ctx, value, max - label), x + label, top + i * 72);
  }
  line(p.foot, H - 76, "#8a8892", 600, 32);
  return canvas.toDataURL("image/png");
}

export function PosterPanel(props: { e: MyEvent; tn: Tournament; sides: Map<number, TSide>; onClose: () => void }) {
  const site = useSiteTitle();
  const [png, setPng] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const text = posterText(props.e, props.tn, props.sides, site);
  useEffect(() => {
    drawPoster(text).then(setPng, () => setFailed(true));
  }, [JSON.stringify(text)]);
  return (
    <Panel title={t("冠军海报")} label={t("冠军海报")} onClose={props.onClose}>
      {failed ? (
        <p class="muted">{t("图片生成失败，请刷新后再试。")}</p>
      ) : !png ? (
        <p class="muted">{t("正在生成…")}</p>
      ) : (
        <>
          <img class="sharecard" src={png} alt={`${t("冠军")} ${text.champion.join(" / ")}`} />
          <SystemShare png={png} name={text.title} imageLabel={t("分享图片")} />
        </>
      )}
    </Panel>
  );
}
