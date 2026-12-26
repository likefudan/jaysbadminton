import { type HomeGroup, ROLES, at, colourOf, enter, initial, named } from "./common";
import { useEffect, useState } from "preact/hooks";
import { siteCardText } from "../../../shared/shareCard";
import { DEFAULT_THEME, normalizeSiteTheme, type ThemeId } from "../../../shared/themes";
import { CopyButton } from "../../components";
import { t } from "../../lang";
import { NEW_EVENT, Plus } from "../../newEvent";
import { Panel } from "../../Panel";
import { ShareCardView } from "../../ShareCard";
import { Arrow } from "../Today";

/** The groups one runs (群主, 管理员, 组织者): theirs to invite people to and to make events in. */
export const runBy = (groups: HomeGroup[]) => groups.filter((g) => !g.member.pending && !!ROLES[g.member.role]);

/**
 * A group's invitation: its own 分享 picture (ShareCard.tsx), in the look its Owner set as the group's
 * default, so what is sent from here and from inside the group is the same (Ke Li 2026-12-26). Where
 * the phone's share sheet is missing, the link can be copied. `home` is the group's address, whole or
 * from this website's root.
 */
export function Invite(props: { home: string; name: string }) {
  const home = new URL(props.home, location.origin).href.replace(/\/$/, "");
  const [site, setSite] = useState<{ title: string; theme: ThemeId }>();
  useEffect(() => {
    const plain = { title: props.name, theme: DEFAULT_THEME };
    fetch(`${home}/api/public/site`)
      .then((r) => (r.ok ? (r.json() as Promise<{ title?: string; theme?: string }>) : null))
      .then(
        (r) => setSite(r ? { title: r.title || props.name, theme: normalizeSiteTheme(r.theme) } : plain),
        () => setSite(plain),
      );
  }, [home]);
  if (!site) return <p class="muted">{t("正在生成…")}</p>;
  return (
    <>
      <ShareCardView site={site.title} text={siteCardText(home, t)} theme={site.theme} />
      {!("share" in navigator) && (
        <div class="share-actions">
          <CopyButton text={home} label={t("复制链接")} />
        </div>
      )}
    </>
  );
}

/** One row a group, as Rally's lists draw them: its letter in its colour, its name, what the row does. */
function GroupRows(props: {
  groups: HomeGroup[];
  row: (g: HomeGroup) => { href?: string; onClick: (e: Event) => void };
}) {
  return (
    <div class="sp-rows">
      {props.groups.map((g) => {
        const { href, onClick } = props.row(g);
        const inside = (
          <>
            <span class="rs-face" style={`--g:${colourOf(g)}`}>
              {initial(named(g.name))}
            </span>
            <span class="rs-x">
              <strong>{named(g.name)}</strong>
              <small>{t(ROLES[g.member.role]!)}</small>
            </span>
            <Arrow />
          </>
        );
        return href ? (
          <a key={g.home} class="rs-row" href={href} rel="external" onClick={onClick}>
            {inside}
          </a>
        ) : (
          <button key={g.home} type="button" class="rs-row" onClick={onClick}>
            {inside}
          </button>
        );
      })}
    </div>
  );
}

/**
 * 我的 › 邀请加入 (Ke Li 2026-12-26): whoever runs a group has its invitation here for good, not only
 * in the week after the group was made. A row a group; the picture opens over the page.
 */
export function InviteCard(props: { groups: HomeGroup[] }) {
  const mine = runBy(props.groups);
  const [open, setOpen] = useState<HomeGroup | null>(null);
  if (mine.length === 0) return null;
  return (
    <section class="card rs-own">
      <h2>{t("邀请加入")}</h2>
      <GroupRows groups={mine} row={(g) => ({ onClick: () => setOpen(g) })} />
      {open && (
        <Panel title={named(open.name)} label={t("邀请加入")} onClose={() => setOpen(null)}>
          <Invite home={open.home} name={open.name} />
        </Panel>
      )}
    </section>
  );
}

/**
 * 新建活动 on Rally's 活动 (Ke Li 2026-12-26: 「不用每次都去管理里面新建」), for whoever runs a group:
 * straight to that group's form, or first which group when they run several.
 */
export function NewEvent(props: { groups: HomeGroup[] }) {
  const mine = runBy(props.groups);
  const [picking, setPicking] = useState(false);
  if (mine.length === 0) return null;
  const to = (g: HomeGroup) => ({ href: at(g, NEW_EVENT), onClick: enter(g, NEW_EVENT) });
  return (
    <div class="new-event">
      {mine.length === 1 ? (
        <a {...to(mine[0]!)} rel="external">
          <Plus />
          {t("新建活动")}
        </a>
      ) : (
        <button type="button" onClick={() => setPicking(true)}>
          <Plus />
          {t("新建活动")}
        </button>
      )}
      {picking && (
        <Panel title={t("新建活动")} label={t("新建活动")} onClose={() => setPicking(false)}>
          <h2 class="sp-sec">{t("在哪个群建？")}</h2>
          <GroupRows groups={mine} row={to} />
        </Panel>
      )}
    </div>
  );
}
