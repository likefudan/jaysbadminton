import { type HomeGroup, ROLES, at, colourOf, enter, initial, named } from "./common";
import { useEffect, useState } from "preact/hooks";
import { inviteLink, shownInvite } from "../../../shared/invite";
import { inviteCardText, siteCardText } from "../../../shared/shareCard";
import { api } from "../../api";
import { ask } from "../../ask";
import { DEFAULT_THEME, normalizeSiteTheme, type ThemeId } from "../../../shared/themes";
import { CopyButton, useAction } from "../../components";
import { t } from "../../lang";
import { NEW_EVENT, Plus } from "../../newEvent";
import { Panel } from "../../Panel";
import { ShareCardView } from "../../ShareCard";
import { Arrow } from "../Today";

/** The groups one runs (群主, 管理员, 组织者): theirs to make events in. */
export const runBy = (groups: HomeGroup[]) => groups.filter((g) => !g.member.pending && !!ROLES[g.member.role]);

interface Invitation {
  code: string;
  endsOn: string;
  days: number;
  /** The group's Owner or an admin: may change the code. */
  manages: boolean;
}

/** The group's 群号 where its address is below this website; null for a group somewhere else. */
const slugAt = (home: string) => {
  const u = new URL(home, location.origin);
  return u.origin === location.origin ? (/^\/g\/([^/]+)/.exec(u.pathname)?.[1] ?? null) : null;
};

/**
 * A group's invitation (Ke Li 2026-12-26): today's invite code, for everyone in the group to pass on.
 * The picture is the group's own 分享 picture (ShareCard.tsx) in the look its Owner set, and its QR
 * code is the website's join address with the code in it, so scanning it and typing the code are the
 * same. The Owner and admins can have a new code now, or end every one given so far. `home` is the
 * group's address, whole or from this website's root.
 */
export function Invite(props: { home: string; name: string }) {
  const home = new URL(props.home, location.origin).href.replace(/\/$/, "");
  const slug = slugAt(props.home);
  const [site, setSite] = useState<{ title: string; theme: ThemeId }>();
  const [invite, setInvite] = useState<Invitation>();
  const { busy, error, run } = useAction();
  useEffect(() => {
    const plain = { title: props.name, theme: DEFAULT_THEME };
    fetch(`${home}/api/public/site`)
      .then((r) => (r.ok ? (r.json() as Promise<{ title?: string; theme?: string }>) : null))
      .then(
        (r) => setSite(r ? { title: r.title || props.name, theme: normalizeSiteTheme(r.theme) } : plain),
        () => setSite(plain),
      );
    if (slug) void run(() => api<Invitation>(`/api/groups/invite?group=${slug}`)).then(setInvite);
  }, [home]);
  async function change(what: "new" | "revoke") {
    if (what === "revoke" && !(await ask(t("让以前发出去的邀请码和二维码全部失效？已经加入的人不受影响。")))) return;
    const next = await run(() => api<Invitation>(`/api/groups/invite/${what}`, { group: slug }));
    if (next) setInvite(next);
  }
  if (error && !invite) return <p class="error">{error}</p>;
  if (!site || (slug && !invite)) return <p class="muted">{t("正在生成…")}</p>;
  // A group at an address of its own has no code here: its picture leads to the group, as before.
  if (!invite)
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
  const [, m, d] = invite.endsOn.split("-").map(Number);
  const until = t("有效期至 {date}", { date: `${m}/${d}` });
  const link = inviteLink(location.origin, invite.code);
  const words = [
    t("邀请你加入「{name}」", { name: site.title }),
    `${t("邀请码")} ${shownInvite(invite.code)}，${until}`,
    link,
  ].join("\n");
  return (
    <>
      <ShareCardView
        site={site.title}
        text={inviteCardText(link, shownInvite(invite.code), until, t)}
        theme={site.theme}
      />
      <p class="invite-code">
        <strong>{shownInvite(invite.code)}</strong>
        <small>
          {until} · {t("每天自动换新码")}
        </small>
      </p>
      <div class="share-actions">
        <CopyButton text={words} label={t("复制邀请")} />
      </div>
      {invite.manages && (
        <div class="sp-rows invite-manage">
          <button type="button" class="rs-row" disabled={busy} onClick={() => change("new")}>
            <span class="rs-x">
              <strong>{t("现在换一个新码")}</strong>
              <small>{t("以前的码照常用到各自的到期日")}</small>
            </span>
          </button>
          <button type="button" class="rs-row danger" disabled={busy} onClick={() => change("revoke")}>
            <span class="rs-x">
              <strong>{t("让所有旧码立刻失效")}</strong>
              <small>{t("邀请码传到外面去了就点这个；已经加入的人不受影响")}</small>
            </span>
          </button>
        </div>
      )}
      {error && <p class="error">{error}</p>}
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
              {ROLES[g.member.role] && <small>{t(ROLES[g.member.role]!)}</small>}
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
 * 我的 › 邀请加入 (Ke Li 2026-12-26): everyone in a group can invite people to it (「所有在群里面的人他都
 * 能够分享」), not only whoever runs it. A row a group; the invitation opens over the page.
 */
export function InviteCard(props: { groups: HomeGroup[] }) {
  const mine = props.groups.filter((g) => !g.member.pending);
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
