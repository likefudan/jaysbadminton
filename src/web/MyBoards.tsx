import { Switch } from "./ui/Switch";
import { useEffect, useState } from "preact/hooks";
import { BOARD_KEYS, type BoardKey, type MyBoards } from "../shared/types";
import { api } from "./api";
import { BOARDS } from "./Boards";
import { useAction } from "./components";
import { useApi } from "./hooks";
import { t } from "./i18n";
import { Oops } from "./ui/Oops";

/**
 * 参加的排行榜 on 设置 › 隐私 (Ke Li 2026-11-21): one switch per board. 能量 is the same switch as
 * 我的卡路里's 加入能量榜; the others are on until they turn them off.
 */
export function MyBoardsCard(props: { base: string; onChange?: () => void }) {
  const [mine, reload] = useApi<MyBoards>(`${props.base}/boards`);
  return (
    <section class="card board-opts-card">
      {mine.state === "ok" ? (
        <BoardSwitches
          base={props.base}
          mine={mine.data}
          onChange={() => {
            reload();
            props.onChange?.();
          }}
        />
      ) : mine.state === "error" ? (
        <Oops error={mine.message} />
      ) : null}
    </section>
  );
}

function BoardSwitches(props: { base: string; mine: MyBoards; onChange: () => void }) {
  const [mine, setMine] = useState(props.mine);
  useEffect(() => setMine(props.mine), [props.mine]);
  const { busy, error, run } = useAction();
  async function toggle(board: BoardKey | "points", on: boolean) {
    setMine({ ...mine, [board]: on });
    const saved = await run(() => api<MyBoards>(`${props.base}/boards`, { board, on }));
    if (saved) {
      setMine(saved);
      props.onChange();
    } else setMine({ ...mine, [board]: !on });
  }
  return (
    <div class="board-opts">
      {([...(mine.points === undefined ? [] : ["points" as const]), ...BOARD_KEYS] as const).map((k) => (
        <label class="board-opt" key={k}>
          <strong>{k === "points" ? t("积分") : t(BOARDS[k].label)}</strong>
          <Switch on={!!mine[k]} disabled={busy} onTurn={(next) => toggle(k, next)} />
        </label>
      ))}
      <Oops error={error} />
    </div>
  );
}
