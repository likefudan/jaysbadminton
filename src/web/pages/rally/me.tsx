import { Chevron, type HomeMe, at, enter, initial, justMade, useGroups } from "./common";
import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import { groupNo } from "../../../shared/groupNumber";
import { refreshAll, useApi } from "../../hooks";
import { GROUP_COLORS, type GroupColorId } from "../../../shared/groupColors";
import { appSignOut, capApp } from "../../native";
import { LANGS, type LangChoice, langChoice, SYSTEM, setLang, t } from "../../lang";
import { endSignIn, signOutGoogle } from "../../GoogleAccount";
import { type EventCards, setEventCards, useEventCards } from "../../eventCards";
import { RallyInstallRow } from "../../Install";
import { useSponsor } from "../../site";
import { Oops, Screen, type TabsAt } from "../RallyLook";
import { ask } from "../../ask";
import { api } from "../../api";
import { DeleteAccountForm } from "../../Privacy";
import { AvatarForm } from "../../Avatar";
import { Panel } from "../../Panel";
import type { MeResponse } from "../../../shared/types";
import { Arrow } from "../Today";
import { SignInsRow } from "./SignIns";

/** The tick beside the choice that holds. */
const Picked = () => (
  <svg
    class="hub-tick"
    viewBox="0 0 24 24"
    width="20"
    height="20"
    fill="none"
    stroke="currentColor"
    stroke-width="2.6"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </svg>
);

/** 我的: the account, a group of one's own, and what is set once for Rally and every group. */
export function Me(props: { me: HomeMe; tabs: TabsAt }) {
  const { me } = props;
  // A group made of it: the application is done with, and one may apply for another. For a week after
  // the approval made the group, its Owner is led to the first steps instead.
  const made = me.application?.made && justMade(me.application.decidedAt) ? me.application.made : null;
  const a = me.application?.status === "approved" && me.application.used ? null : me.application;
  const [lang, setChosen] = useState<LangChoice>(langChoice());
  const sponsor = useSponsor();
  const [picking, setPicking] = useState(false);
  const cards = useEventCards();
  const [carding, setCarding] = useState(false);
  const CARDS: { id: EventCards; name: string }[] = [
    { id: "calendar", name: t("日历事件") },
    { id: "poster", name: t("迷你海报") },
  ];
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  function pick(id: LangChoice) {
    // Rally's sign-in page follows the same choice, which it keeps itself.
    if (me.rally) void fetch(`/lang/${id}`).catch(() => {});
    setLang(id);
    setChosen(id);
    setPicking(false);
  }
  async function leave(everywhere = false) {
    if (everywhere && !(await ask(t("在所有设备上退出登录？每台手机和电脑都要重新登录。")))) return;
    setBusy(true);
    setError(undefined);
    try {
      // Rally keeps a sign-in of its own, ended with this one: one sign-in, one sign-out.
      await signOutGoogle(everywhere, me.rally);
      // The app signs out as a whole: every group, and its pass is refused from then on.
      if (capApp()) return await appSignOut();
      location.replace(me.rally ? "/" : "/groups");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }
  const home = useGroups(me.rally);
  const mine = home.state === "ok" ? home.data.groups.filter((g) => !g.member.pending) : [];
  // 头像 is the account's, one for every group (Ke Li 2026-12-24); changed here or in any group.
  const [pic, reloadPic] = useApi<Pick<MeResponse, "avatar" | "avatarMode" | "googlePicture">>("/api/groups/avatar");
  const [facing, setFacing] = useState(false);
  // One's own colour for each group (Ke Li 2026-12-26): what was just picked shows at once, by group.
  const [colouring, setColouring] = useState(false);
  const [picked, setPicked] = useState<Record<string, string>>({});
  async function colour(g: (typeof mine)[number], to: GroupColorId) {
    const hex = GROUP_COLORS.find((x) => x.id === to)!.hex;
    const before = picked[g.home];
    setPicked((p) => ({ ...p, [g.home]: hex }));
    setError(undefined);
    try {
      await api("/api/groups/color", { slug: g.home.replace(/\/$/, "").split("/").pop(), color: to });
      refreshAll();
    } catch (e) {
      setPicked((p) => ({ ...p, [g.home]: before ?? g.color }));
      setError(e instanceof Error ? e.message : String(e));
    }
  }
  const [deleting, setDeleting] = useState(false);
  const face = pic.state === "ok" ? pic.data.avatar : null;
  const own = (href: string | undefined, title: string, subs: string[], end?: ComponentChildren) => {
    const inside = (
      <>
        <span>
          <strong>{title}</strong>
          {subs.map((s) => (
            <small key={s}>{s}</small>
          ))}
        </span>
        {end}
      </>
    );
    return (
      <section class="card">
        <h2>{t("我要建群")}</h2>
        {href ? (
          <a class="menu-row" href={href}>
            {inside}
          </a>
        ) : (
          <div class="menu-row">{inside}</div>
        )}
      </section>
    );
  };
  return (
    <Screen title={t("我的")} tabs={props.tabs} bare>
      <section class="card">
        <div class="hub-me">
          {face ? <img class="hub-face" src={face} alt="" /> : <span class="hub-face">{initial(me.email)}</span>}
          <span>
            <strong>{me.email}</strong>
            {pic.state === "ok" && mine.length > 0 && (
              <button type="button" class="link-button rs-pic" onClick={() => setFacing(true)}>
                {t("更换头像")}
              </button>
            )}
          </span>
        </div>
      </section>
      {facing && pic.state === "ok" && (
        <Panel title={t("头像")} label={t("头像")} onClose={() => setFacing(false)}>
          <p class="muted small">{t("头像在所有群通用，换了以后每个群一起变。")}</p>
          <AvatarForm base="/api/groups" me={pic.data} onDone={reloadPic} />
        </Panel>
      )}
      {/* What one typed for each group, which may differ from group to group (Ke Li 2026-12-24); the
          account above is the same in all of them. */}
      {mine.length > 0 && (
        <section class="card rs-own">
          <h2>{t("我在各群的资料")}</h2>
          <div class="sp-rows">
            {mine.map((g) => (
              <a key={g.home} class="rs-row" href={at(g, "/me/profile")} rel="external" onClick={enter(g)}>
                <span class="rs-face" style={`--g:${g.color}`}>
                  {initial(g.name)}
                </span>
                <span class="rs-x">
                  <strong>{g.member.name}</strong>
                  <small>{g.member.nickname ? `${t("昵称")} ${g.member.nickname} · ${g.name}` : g.name}</small>
                </span>
                <Arrow />
              </a>
            ))}
          </div>
        </section>
      )}
      {colouring && (
        <Panel title={t("群的颜色")} label={t("群的颜色")} onClose={() => setColouring(false)}>
          <p class="muted small">
            {t("给每个群选一个颜色，活动卡片一眼就能分清是哪个群的。")}
            {t("只是你自己看到的颜色，别人不受影响。没选的群按加入的先后依次配色。")}
          </p>
          {mine.map((g) => {
            const now = picked[g.home] ?? g.color;
            return (
              <section key={g.home} class="card rs-colour">
                <div class="rs-row">
                  <span class="rs-face" style={`--g:${now}`}>
                    {initial(g.name)}
                  </span>
                  <span class="rs-x">
                    <strong>{g.name}</strong>
                  </span>
                </div>
                <div class="group-colours" role="group" aria-label={g.name}>
                  {GROUP_COLORS.map((x) => (
                    <button
                      type="button"
                      key={x.id}
                      title={t(x.name)}
                      aria-label={t(x.name)}
                      aria-pressed={x.hex === now}
                      class={x.hex === now ? "swatch on" : "swatch"}
                      style={{ background: x.hex }}
                      onClick={() => colour(g, x.id)}
                    />
                  ))}
                </div>
              </section>
            );
          })}
          {error && <p class="error">{error}</p>}
        </Panel>
      )}
      {/* One at a time: waiting, or approved with the group not made yet; refused, one may apply again. */}
      {made
        ? own(
            "/groups/create",
            t("{name} 建好了", { name: made.name }),
            [t("编号 {no} · 群号 {slug}", { no: groupNo(made.number), slug: made.slug })],
            <span class="hub-do">{t("邀请大家加入")}</span>,
          )
        : a?.status === "approved"
          ? own(
              "/groups/create",
              a.groupName,
              [t("申请已通过，现在可以建群")],
              <span class="hub-do">{t("去建群")}</span>,
            )
          : a?.status === "pending"
            ? own(
                "/groups/apply",
                a.groupName,
                [
                  t("申请审核中，有结果会发邮件告诉你"),
                  ...(a.groupSlug ? [t("群号 {slug} 为你留着，通过以后群自动建好。", { slug: a.groupSlug })] : []),
                ],
                <span class="hub-do">{t("修改或撤回")}</span>,
              )
            : own(
                "/groups/apply",
                t("申请创建群"),
                a
                  ? [
                      t("「{name}」没有通过，可以修改以后再申请", { name: a.groupName }),
                      ...(a.note ? [t("审核的人说：{note}", { note: a.note })] : []),
                    ]
                  : [],
                <Chevron />,
              )}
      <section class="card">
        <h2>{t("设置")}</h2>
        <div class="hub-rows">
          <RallyInstallRow />
          {/* The app's notifications are the phone's own, turned on in each group's 我的. */}
          {!capApp() && (
            <a class="menu-row" href="/groups/push">
              <span>
                <strong>{t("推送通知")}</strong>
              </span>
              <Chevron />
            </a>
          )}
          <a class="menu-row" href="/groups/looks">
            <span>
              <strong>{t("外观")}</strong>
            </span>
            <Chevron />
          </a>
          {mine.length > 0 && (
            <button type="button" class="menu-row" onClick={() => setColouring(true)}>
              <span>
                <strong>{t("群的颜色")}</strong>
              </span>
              <span class="hub-now">
                <span class="rs-dots" aria-hidden="true">
                  {mine.slice(0, 4).map((g) => (
                    <i key={g.home} style={{ background: picked[g.home] ?? g.color }} />
                  ))}
                </span>
                <Chevron />
              </span>
            </button>
          )}
          <div class={picking ? "hub-pick open" : "hub-pick"}>
            <button type="button" class="menu-row" aria-expanded={picking} onClick={() => setPicking(!picking)}>
              <span>
                <strong>{t("语言")}</strong>
              </span>
              <span class="hub-now">
                {LANGS.find((l) => l.id === lang)?.name ?? t("跟随系统")}
                <Chevron />
              </span>
            </button>
            {picking &&
              [{ id: SYSTEM, name: t("跟随系统") } as const, ...LANGS].map((l) => (
                <button
                  key={l.id}
                  type="button"
                  class="menu-row hub-choice"
                  lang={l.id === SYSTEM ? undefined : l.id}
                  aria-current={l.id === lang ? "true" : undefined}
                  onClick={() => pick(l.id)}
                >
                  <span>{l.name}</span>
                  {l.id === lang && <Picked />}
                </button>
              ))}
          </div>
          {/* How 活动 lists the events: she liked both ways, so each person picks (Ke Li 2026-12-26). */}
          <div class={carding ? "hub-pick open" : "hub-pick"}>
            <button type="button" class="menu-row" aria-expanded={carding} onClick={() => setCarding(!carding)}>
              <span>
                <strong>{t("活动卡片样式")}</strong>
              </span>
              <span class="hub-now">
                {CARDS.find((c) => c.id === cards)?.name}
                <Chevron />
              </span>
            </button>
            {carding &&
              CARDS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  class="menu-row hub-choice"
                  aria-current={c.id === cards ? "true" : undefined}
                  onClick={() => {
                    setEventCards(c.id);
                    setCarding(false);
                  }}
                >
                  <span>{c.name}</span>
                  {c.id === cards && <Picked />}
                </button>
              ))}
          </div>
        </div>
      </section>
      {/* What each group's pages had at their foot, once for all of them (Ke Li 2026-12-24). */}
      <section class="card">
        <h2>{t("关于")}</h2>
        <div class="hub-rows">
          <a class="menu-row" href="/terms">
            <span>
              <strong>{t("使用条款")}</strong>
            </span>
            <Chevron />
          </a>
          <a class="menu-row" href="/owner-terms">
            <span>
              <strong>{t("群主条款")}</strong>
            </span>
            <Chevron />
          </a>
          <a class="menu-row" href="/privacy">
            <span>
              <strong>{t("隐私政策")}</strong>
            </span>
            <Chevron />
          </a>
          {sponsor &&
            (sponsor.url ? (
              <a class="menu-row" href={sponsor.url} target="_blank" rel="noopener">
                <span>
                  <strong>{t("AI 服务赞助")}</strong>
                </span>
                <span class="hub-now">♥ {sponsor.name}</span>
              </a>
            ) : (
              <div class="menu-row">
                <span>
                  <strong>{t("AI 服务赞助")}</strong>
                </span>
                <span class="hub-now">♥ {sponsor.name}</span>
              </div>
            ))}
        </div>
      </section>
      <section class="card">
        <h2>{t("账号")}</h2>
        <Oops error={error} />
        <SignInsRow me={me} />
        <button type="button" class="button secondary block" disabled={busy} onClick={() => leave()}>
          {t("退出登录")}
        </button>
        <button type="button" class="link-button" disabled={busy} onClick={() => leave(true)}>
          {t("退出所有设备")}
        </button>
        {/* The whole account, in the app and on the web alike (App Store 5.1.1(v)). */}
        <button type="button" class="link-button" disabled={busy} onClick={() => setDeleting(true)}>
          {t("删除账号")}
        </button>
      </section>
      {deleting && (
        <Panel title={t("删除账号")} label={t("删除账号")} onClose={() => setDeleting(false)}>
          <section class="card">
            <DeleteAccountForm
              what={t(
                "删除后，你的 Rally约球 账号和建群申请，以及你在每个群里的登录、名字、头像、邮箱、昵称、卡路里、点赞和自付费用记录都会删掉，不能恢复。以前活动的名单和账单会留着，但只显示为「已删除成员」。你是群主的群，要先把群主转交给别人；还有没付清的费用，要先付清。",
              )}
              remove={() => api("/api/groups/account/delete", { confirm: true })}
              after={() => (capApp() ? appSignOut() : location.replace(me.rally ? "/" : "/groups"))}
              signOut={() => endSignIn(true, me.rally)}
              close={() => setDeleting(false)}
            />
          </section>
        </Panel>
      )}
    </Screen>
  );
}

// ---- The new look (运动风): 方案 A, which Ke Li picked 2026-12-24 ----
