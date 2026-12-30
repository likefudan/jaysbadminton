import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import {
  checkPoints,
  POINTS_DEFAULTS,
  POINTS_KEYS,
  type PointsKey,
  type PointsPreview,
  type PointsRules,
  type PointsSettings,
  pointsLimits,
  pointsWarning,
  skillOn,
} from "../../../../shared/points";
import { api } from "../../../api";
import { Card, Load, useAction } from "../../../components";
import { useApi } from "../../../hooks";
import { t, tk } from "../../../i18n";
import { HELP_ROWS, HIGH_ROW, PLAY_ROWS, SKILL_ROWS } from "../../../pointsText";

/** 高级设置 › 群积分 (Ke Li 2026-12-30): off until turned on, every number the Owner's to set; admins read it. */
export function PointsCard(props: { base: string; readOnly?: boolean }) {
  const [s] = useApi<PointsSettings>(`${props.base}/settings/points`);
  return <Load result={s}>{(v) => <Form base={props.base} initial={v} readOnly={props.readOnly} />}</Load>;
}

type Typed = Record<PointsKey, string>;
const typed = (r: PointsRules) => Object.fromEntries(POINTS_KEYS.map((k) => [k, String(r[k])])) as Typed;
/** An empty box is no number, not 0. */
const read = (v: Typed) =>
  checkPoints(Object.fromEntries(POINTS_KEYS.map((k) => [k, v[k].trim() === "" ? null : Number(v[k])])));
const same = (a: PointsRules, b: PointsRules) => POINTS_KEYS.every((k) => a[k] === b[k]);

const CAP = tk("每周最多");

function Form(props: { base: string; initial: PointsSettings; readOnly?: boolean }) {
  const [on, setOn] = useState(props.initial.on);
  // What is saved now, so putting a number back after a save still sends it.
  const [kept, setKept] = useState(props.initial.rules);
  const [v, setV] = useState(() => typed(props.initial.rules));
  const [saved, setSaved] = useState(false);
  const { busy, error, run } = useAction();
  const rules = read(v);
  const bad = typeof rules === "string" ? rules : null;
  const ok = typeof rules === "string" ? null : rules;
  const path = `${props.base}/settings/points`;

  async function toggle(to: boolean) {
    setOn(to);
    if (!(await run(() => api(path, { on: to })))) setOn(!to);
  }
  async function save() {
    if (!ok || !(await run(() => api(path, { rules: ok })))) return;
    setKept(ok);
    setV(typed(ok));
    setSaved(true);
  }
  const put = (next: Typed) => {
    setV(next);
    setSaved(false);
  };

  const row = ([k, label]: [PointsKey, string]) => {
    const [min, max] = pointsLimits(k);
    return (
      <label class={k === bad ? "pt-row bad" : "pt-row"} key={k}>
        <span>{t(label)}</span>
        <input
          type="number"
          inputMode="numeric"
          min={min}
          max={max}
          step={1}
          value={v[k]}
          disabled={props.readOnly || busy}
          aria-invalid={k === bad}
          onInput={(e) => put({ ...v, [k]: (e.target as HTMLInputElement).value })}
        />
      </label>
    );
  };
  const part = (title: string, rows: [PointsKey, string][], hint?: ComponentChildren) => (
    <Card title={title}>
      <div class="pt-rows">{rows.map(row)}</div>
      {hint && <p class="muted small">{hint}</p>}
    </Card>
  );

  return (
    <>
      <section class="card pt-on">
        <label class="switch-card plain">
          <span>
            <strong>{t("打开群积分")}</strong>
            <small>{t("排行榜上多一个「积分」，群友能看到排名和怎么得分。")}</small>
          </span>
          <input
            type="checkbox"
            role="switch"
            aria-checked={on}
            checked={on}
            disabled={busy || props.readOnly}
            onChange={(e) => toggle((e.target as HTMLInputElement).checked)}
          />
        </label>
        {!on && !props.readOnly && skillOn(kept) && (
          <p class="muted small">{t("打开时会一起打开「比分记录」，不然记分的球没法得分。")}</p>
        )}
        {props.readOnly && <p class="muted small">{t("只有群主可以改。")}</p>}
      </section>
      {part(
        t("排名"),
        [
          ["weeks", tk("看最近几周")],
          ["best", tk("取最好几周")],
        ],
        t("取得比看的少，偶尔缺几周不吃亏，每周都来也不会一直往上加。没有活动的周不算在内。"),
      )}
      {part(t("打球"), PLAY_ROWS, t("后面几次给少一点，天天来就不会自动第一。填 0 就是不算分，下面也一样。"))}
      {part(
        t("贡献"),
        [...HELP_ROWS, ["helpCap", CAP]],
        t("每一项一场活动只算一次。开活动要结算了、而且有别人来才算。"),
      )}
      {part(
        t("球技"),
        [...SKILL_ROWS, ["matchCap", CAP], HIGH_ROW],
        t("对方确认过的比分才算。水平新高是跟自己以前比，不算在每周最多里。"),
      )}
      {bad && (
        <p class="error" role="alert">
          {problem(bad, v)}
        </p>
      )}
      {!props.readOnly && (
        <>
          {ok && <Preview path={`${path}/preview`} rules={ok} changed={!same(ok, kept)} />}
          {error && <p class="error">{error}</p>}
          <button type="button" class="button block" disabled={busy || !ok || same(ok, kept)} onClick={save}>
            {saved && ok && same(ok, kept) ? t("已保存") : t("保存")}
          </button>
          <button
            type="button"
            class="button secondary block"
            disabled={busy || (!!ok && same(ok, POINTS_DEFAULTS))}
            onClick={() => put(typed(POINTS_DEFAULTS))}
          >
            {t("恢复默认")}
          </button>
        </>
      )}
    </>
  );
}

function problem(k: PointsKey, v: Typed): string {
  const [min, max] = pointsLimits(k);
  const n = Number(v[k]);
  if (k === "best" && v[k].trim() !== "" && Number.isInteger(n) && n >= min && n <= max)
    return t("取最好的周数不能比看的周数多");
  return k === "weeks" || k === "best" ? t("周数请填 {min}–{max} 的整数", { min, max }) : t("分数请填 0–100 的整数");
}

/** How the ranking stands under the numbers in the boxes, before they are saved. */
function Preview(props: { path: string; rules: PointsRules; changed: boolean }) {
  const [d, setD] = useState<PointsPreview | null>(null);
  const [failed, setFailed] = useState(false);
  const key = JSON.stringify(props.rules);
  // biome-ignore lint/correctness/useExhaustiveDependencies: key is the rules
  useEffect(() => {
    let alive = true;
    // A moment after the last key, so typing "12" isn't asked about as 1 first.
    const wait = setTimeout(
      () =>
        api<PointsPreview>(props.path, { rules: props.rules }).then(
          (x) => {
            if (!alive) return;
            setD(x);
            setFailed(false);
          },
          () => alive && setFailed(true),
        ),
      400,
    );
    return () => {
      alive = false;
      clearTimeout(wait);
    };
  }, [props.path, key]);
  const warning = pointsWarning(props.rules);
  return (
    <Card title={props.changed ? t("保存后的排名") : t("现在的排名")}>
      {warning && (
        <p class="pt-warn" role="status">
          {warning === "only"
            ? t("这样设，只有来打球能得分，来得最多的人会排第一。")
            : t("这样设，天天来的人光靠出勤就能排第一，别人再帮忙、再打记分的球也追不上。")}
        </p>
      )}
      {failed ? (
        <p class="muted small">{t("排名没算出来，请检查网络")}</p>
      ) : !d ? (
        <p class="muted small">{t("正在算…")}</p>
      ) : d.top.length === 0 ? (
        <p class="muted small">{t("还没有结算过的活动，暂时没有排名。")}</p>
      ) : (
        <ol class="pt-preview">
          {d.top.map((e) => (
            <li key={e.name}>
              <span class="pt-rank">{e.rank}</span>
              <span class="pt-name">
                {e.name}
                {e.was !== null && e.was !== e.rank && (
                  <small class={e.was > e.rank ? "up" : "down"}>
                    <span aria-hidden="true">{e.was > e.rank ? "↑" : "↓"}</span>
                    <span class="sr-only">{e.was > e.rank ? t("前进") : t("后退")}</span>
                    {Math.abs(e.was - e.rank)}
                  </small>
                )}
              </span>
              <b>{e.total}</b>
            </li>
          ))}
        </ol>
      )}
      {props.changed && <p class="muted small">{t("以前的周也按新规则重算。还没保存，只有你看得到。")}</p>}
    </Card>
  );
}
