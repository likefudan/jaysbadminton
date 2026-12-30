import { useLayoutEffect, useRef, useState } from "preact/hooks";
import { FORMAT_ZH, KIND_ZH, SCORING_ZH } from "../shared/tournament";
import type { Tournament, TSide } from "../shared/types";
import { Bracket } from "./Bracket";
import { t } from "./i18n";
import { Panel } from "./Panel";

/**
 * 横屏大图 (Ke Li 2026-12-30): the whole bracket on one screen, 安慰赛 beside it. On a phone held upright
 * it lies on its side, to be read with the phone turned; it is made as large as the screen takes.
 */
export function BracketWide(props: { title: string; tn: Tournament; sides: Map<number, TSide>; onClose: () => void }) {
  const { tn, sides } = props;
  const stage = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState("");
  useLayoutEffect(() => {
    const [box, el] = [stage.current, sheet.current];
    if (!box || !el) return;
    const place = () => {
      const [w, h] = [box.clientWidth, box.clientHeight];
      const turned = h > w;
      const [across, down] = turned ? [h, w] : [w, h];
      const scale = Math.min(across / el.offsetWidth, down / el.offsetHeight, 1.8);
      setFit(`translate(-50%, -50%)${turned ? " rotate(90deg)" : ""} scale(${scale.toFixed(4)})`);
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(box);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <Panel title={t("对阵图")} label={t("对阵图")} class="tn-wide" onClose={props.onClose}>
      <div class="tn-stage" ref={stage}>
        <div class="tn-sheet" ref={sheet} style={{ transform: fit }}>
          <p class="tn-sheet-head">
            <b>{props.title}</b>
            <i>{t(KIND_ZH[tn.kind])}</i>
            <span>
              {[t("{n} 队", { n: tn.count }), tn.format && t(FORMAT_ZH[tn.format]), t(SCORING_ZH[tn.scoring])]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </p>
          <div class="tn-sheet-draws">
            <section>
              <h4>{t("淘汰赛")}</h4>
              <Bracket rounds={tn.knockout} sides={sides} />
            </section>
            {tn.consolation.length > 0 && (
              <section>
                <h4>{t("安慰赛")}</h4>
                <Bracket rounds={tn.consolation} sides={sides} />
              </section>
            )}
          </div>
        </div>
      </div>
    </Panel>
  );
}
