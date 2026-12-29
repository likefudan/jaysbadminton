import type { TabItem } from "./AppTabs";
import { t } from "./i18n";
import { useAppearance } from "./site";

const Icon = ({ item }: { item: TabItem }) => (
  <svg
    viewBox="0 0 24 24"
    width="24"
    height="24"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    {item.icon}
  </svg>
);

function Link({ item: i, cls = "" }: { item: TabItem; cls?: string }) {
  return (
    <a
      href={i.href}
      rel={i.away ? "external" : undefined}
      class={`${i.on ? "on" : ""} ${cls}`.trim()}
      aria-current={i.on ? "page" : undefined}
      aria-label={cls === "tab-round" ? i.label : undefined}
      onClick={(e) => {
        i.tap?.();
        if (i.away) i.away(e);
        else if (i.on) window.scrollTo({ top: 0, behavior: "smooth" });
      }}
    >
      <Icon item={i} />
      {cls !== "tab-round" && <span>{i.label}</span>}
      {!!i.count && <i class="tab-dot">{Math.min(i.count, 99)}</i>}
    </a>
  );
}

/**
 * The new look's capsule of tabs, Rally's and a group's alike (pages/RallyLook.tsx, SportShell.tsx).
 * With 显示今天 on (Ke Li 2026-12-29, 方案 B) the capsule is the same four for everyone and 管理 is a
 * round button of its own beside it, with what waits there; on a computer, where the tabs stand down
 * the side, it is the last of them as before.
 */
export function SportBar(props: { items: TabItem[] }) {
  const manage = useAppearance().today ? props.items.find((i) => i.key === "manage") : undefined;
  return (
    <>
      <nav class={`app-tabs sp-tabs${manage ? " with-round" : ""}`} aria-label={t("主导航")}>
        {props.items.map((i) => (
          <Link key={i.key} item={i} cls={i === manage ? "tab-rail" : ""} />
        ))}
      </nav>
      {manage && (
        <nav class="app-tabs sp-tabs sp-round" aria-label={manage.label}>
          <Link item={manage} cls="tab-round" />
        </nav>
      )}
    </>
  );
}
