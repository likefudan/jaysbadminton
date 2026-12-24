import { Panel } from "./Panel";
import { STYLES, themeById, type ThemeId } from "../shared/themes";
import { setMyMode, setMyTheme, useAppearance, type Mode } from "./site";
import { t, tk } from "./i18n";

const MODES: { id: Mode; label: string }[] = [
  { id: "auto", label: tk("自动") },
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

/** The choices themselves: also Rally's 我的 › 外观 (pages/Groups.tsx), one look for Rally and every group. */
export function AppearanceChoices() {
  const a = useAppearance();
  const now = themeById(a.mine ?? a.site);
  const style = STYLES.find((s) => s.id === now.style)!;

  // Switching style keeps the accent in the same position (珊瑚橙 ↔ 紫青, 海蓝 ↔ 日落 …).
  function pickStyle(id: string) {
    const s = STYLES.find((x) => x.id === id)!;
    const i = Math.max(
      0,
      style.accents.findIndex((x) => x.id === now.accent),
    );
    setMyTheme(`${s.id}-${s.accents[i]!.id}` as ThemeId);
  }

  return (
    <>
      <p class="sheet-label">{t("风格")}</p>
      <div class="seg">
        {STYLES.map((s) => (
          <button type="button" key={s.id} class={s.id === now.style ? "on" : ""} onClick={() => pickStyle(s.id)}>
            {t(s.name)}
          </button>
        ))}
      </div>
      <p class="sheet-label">{t("强调色")}</p>
      <div class="accents">
        {style.accents.map((x) => (
          <button
            type="button"
            key={x.id}
            class={x.id === now.accent ? "accent-pick on" : "accent-pick"}
            onClick={() => setMyTheme(`${style.id}-${x.id}` as ThemeId)}
          >
            <i style={{ background: `linear-gradient(135deg, ${x.swatch[0]}, ${x.swatch[1]})` }} />
            {t(x.name)}
          </button>
        ))}
      </div>
      <p class="sheet-label">{t("模式")}</p>
      <div class="seg">
        {MODES.map((m) => (
          <button type="button" key={m.id} class={m.id === a.mode ? "on" : ""} onClick={() => setMyMode(m.id)}>
            {t(m.label)}
          </button>
        ))}
      </div>
      <p class="muted small sheet-note">
        {t("只对这台手机生效。")}
        {a.mine && (
          <button type="button" class="text-button" onClick={() => setMyTheme(null)}>
            {t("恢复网站默认")}
          </button>
        )}
      </p>
    </>
  );
}
