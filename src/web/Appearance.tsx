import { Panel } from "./Panel";
import { THEMES, type ThemeId } from "../shared/themes";
import { CourtMark } from "./CourtMark";
import { DEFAULT_GLASS, GLASS_NAME, GLASSES, type Glass } from "../shared/rules";
import { resetMyLook, setMyGlass, setMyMode, setMyTheme, setMyToday, useAppearance, type Mode } from "./site";
import { t, tk } from "./i18n";

const MODES: { id: Mode; label: string }[] = [
  { id: "auto", label: tk("随系统") },
  { id: "light", label: tk("浅色") },
  { id: "dark", label: tk("深色") },
];

/**
 * The 「外观」 sheet, opened from the footer or the avatar's menu. Rendered outside the top bar: the bar's backdrop-filter would otherwise become the
 * containing block of this position: fixed overlay. Choices stay on this phone only.
 */
export function AppearanceSheet(props: { onClose: () => void }) {
  return (
    <Panel title={t("外观")} label={t("外观")} onClose={props.onClose}>
      <AppearanceChoices />
    </Panel>
  );
}

/**
 * The schemes, each shown as the app's icon in its colours (Ke Li 2026-12-25); used for one's
 * own look here and for a group's default in its 设置.
 */
export function SchemePicker(props: { value: ThemeId; onPick: (id: ThemeId) => void }) {
  return (
    <div class="schemes" role="radiogroup">
      {THEMES.map((x) => (
        // biome-ignore lint/a11y/useSemanticElements: a tile with a picture; a radio input can't hold one
        <button
          type="button"
          key={x.id}
          role="radio"
          aria-checked={x.id === props.value}
          class={x.id === props.value ? "scheme-pick on" : "scheme-pick"}
          onClick={() => props.onPick(x.id)}
        >
          <i
            class="scheme-icon"
            style={{
              "--icon-a": x.swatch[0],
              "--icon-b": x.swatch[1],
              "--icon-line": x.line,
              "--icon-ball": x.ball,
            }}
          >
            <CourtMark />
          </i>
          <span>{t(x.name)}</span>
        </button>
      ))}
    </div>
  );
}

/**
 * The tab bar's glass over the colours of an event card. Safari keeps what a backdrop-filter last
 * saw when only the colours behind it change, so the bar showed the old scheme until the page was
 * touched (Ke Li 2026-12-28): a new scheme or mode makes a new sample.
 */
export function GlassSample(props: { glass: Glass }) {
  const a = useAppearance();
  const dark = typeof document !== "undefined" && document.documentElement.dataset.mode === "dark";
  return (
    <div class="glass-sample" aria-hidden="true" key={`${a.mine ?? a.site}/${dark}`}>
      <span class="glass-sample-text">11/21 20:00</span>
      <span class="glass-sample-bar" data-glass={props.glass}>
        <span class="on">{t("活动")}</span>
        <span>{t("排行榜")}</span>
        <span>{t("我的")}</span>
      </span>
    </div>
  );
}

/** The choices themselves: also Rally's 我的 › 外观 (pages/Groups.tsx), one look for Rally and every group. */
export function AppearanceChoices() {
  const a = useAppearance();
  return (
    <>
      <p class="sheet-label">{t("配色")}</p>
      <SchemePicker value={a.mine ?? a.site} onPick={setMyTheme} />
      <p class="sheet-label">{t("模式")}</p>
      <div class="seg">
        {MODES.map((m) => (
          <button type="button" key={m.id} class={m.id === a.mode ? "on" : ""} onClick={() => setMyMode(m.id)}>
            {t(m.label)}
          </button>
        ))}
      </div>
      <p class="sheet-label">{t("导航栏透明度")}</p>
      <GlassSample glass={a.glass ?? DEFAULT_GLASS} />
      <div class="seg" role="group" aria-label={t("导航栏透明度")}>
        {GLASSES.map((g) => (
          <button
            type="button"
            key={g}
            class={g === (a.glass ?? DEFAULT_GLASS) ? "on" : ""}
            onClick={() => setMyGlass(g)}
          >
            {t(GLASS_NAME[g])}
          </button>
        ))}
      </div>
      {/* A trial each person turns on for themselves (Ke Li 2026-12-29); off, the bar is as it was. */}
      <p class="sheet-label">{t("导航栏")}</p>
      <div class="board-opts look-today">
        <label class="board-opt">
          <strong>{t("显示今天")}</strong>
          <input
            type="checkbox"
            role="switch"
            aria-checked={a.today}
            checked={a.today}
            onChange={(e) => setMyToday(e.currentTarget.checked)}
          />
        </label>
      </div>
      <p class="muted small sheet-note">{t("给导航栏加一个单独的「今天」，今天的活动都在那一页。")}</p>
      <p class="muted small sheet-note">
        {t("只对这台手机生效。")}
        {(a.mine || a.glass) && (
          <button type="button" class="text-button" onClick={resetMyLook}>
            {t("恢复网站默认")}
          </button>
        )}
      </p>
    </>
  );
}
