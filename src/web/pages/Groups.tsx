import { useEffect, useState } from "preact/hooks";
import { useLocation } from "preact-iso";
import { api } from "../api";
import { AppearanceChoices } from "../Appearance";
import { groupNo } from "../../shared/groupNumber";
import { checkPassword } from "../../shared/rules";
import { DEFAULT_THEME, themeById } from "../../shared/themes";
import { Invite } from "./rally/Run";

// No colour is asked for (Ke Li 2026-12-26): a group starts in the app's own coral, and everyone
// gives their groups colours of their own in 我的.
const swatch = themeById(DEFAULT_THEME).swatch;
import { Field, useAction } from "../components";
import { ask } from "../ask";
import { go } from "../base";
import { GROUP_MESSAGES } from "../groupMessages";
import { useApi } from "../hooks";
import { addMessages, fmtInstant, t, tk } from "../lang";
import { appAccount, appRallyBounce, appScan, capApp, enterAppGroup } from "../native";
import { scannedGroup } from "../../shared/groupLink";
import { scannedInvite, shownInvite, typedInvite } from "../../shared/invite";
import { ApplicationFields } from "../ApplicationFields";
import { dropInvite, keepInvite, keptInvite } from "../invite";
import type { ComponentChildren } from "preact";
import { AppAccountSignIn } from "../AppShell";
import { useAppearance, useRally } from "../site";
import { sportUi } from "../sport";
import { signInError } from "./Account";
import { Head, Oops, Row, Screen, type TabsAt, Wait } from "./RallyLook";
import { RallyHome } from "./RallyHome";
import { AllSpend, PastEvents } from "./rally/past";
import { ScanGroup } from "./ScanGroup";
import { Panel } from "../Panel";
import { type PushGroup, PushKindList, useSitePush } from "../Push";
import type { PushKind } from "../../shared/pushKinds";
import { deviceZone } from "../zones";
import { ZoneSelect } from "../ZoneSelect";

/**
 * 我的群, 申请创建群 and 建群申请 (Ke Li 2026-12-23, mockups new-group/apply-board): /groups,
 * /groups/apply; 建群 (create-board): /groups/create. Deciding the applications and looking after the
 * groups is 管理 (Manage.tsx). In Rally's look, as Rally leads here to apply (Ke Li 2026-12-24). Only where there is a directory (src/worker/routes/groups.ts).
 */
addMessages(GROUP_MESSAGES);

type Status = "pending" | "approved" | "rejected";
export interface Application {
  id: number;
  groupName: string;
  place: string;
  size: string;
  intro: string;
  status: Status;
  appliedAt: string;
  decidedAt?: string | null;
  used: boolean;
  /** What whoever decided it wrote to the applicant: on their own application only. */
  note?: string | null;
  /** What the group will be, as the application said (those since 建群 is one step). */
  groupSlug?: string;
  theme?: string | null;
  approval?: boolean;
  username?: string | null;
  /** Where they play. */
  timeZone?: string;
  /** The group its approval made, on the applicant's own. */
  made?: { slug: string; number: number; name: string };
}
interface Home {
  email: string;
  role: "super" | "reviewer" | null;
  /** Whether Rally is at this address. */
  rally: boolean;
  /** Whether they run a group: with that, or a role, they have 管理. */
  manages?: boolean;
  groups: { slug: string; name: string; color: string; next: string | null; pending: boolean; stopped: boolean }[];
  application: Application | null;
  /** Refused twice of late: from when they may apply again. */
  applyAfter?: string | null;
  waiting: number;
}
const tabsOf = (me: Home, on: "today" | "events" | "boards" | "me"): TabsAt => ({
  on,
  waiting: me.role || me.manages ? me.waiting : null,
});
const SIZES: [string, string][] = [
  ["1-10", tk("10 以下")],
  ["10-30", "10–30"],
  ["30-100", "30–100"],
  ["100+", "100+"],
];
export const sizeText = (size: string) => t(SIZES.find(([s]) => s === size)?.[1] ?? size);

const RULES = [
  tk("群里的事由你负责：活动、收款和成员审核。"),
  tk("成员的资料只用来组织打球，不外传，也不拿来做广告。"),
  tk("只收大家分摊的场地费和球费，账目让成员看得到。"),
  tk("发现违规的群，网站可以停用。"),
];

const MOVED: Record<string, string> = {
  review: "/groups/manage/applications",
  reviewers: "/groups/manage/reviewers",
  all: "/groups/manage/groups",
};

/** When this page last went through Rally's /enter for a sign-in (sessionStorage). */
const ENTERED = "rally-entered";

export function Groups(props: { page?: string }) {
  const [home, reload] = useApi<Home>("/api/groups");
  const { today } = useAppearance();
  const { route } = useLocation();
  // Where the emails and people's bookmarks from before 管理 lead.
  const moved = MOVED[props.page ?? ""];
  useEffect(() => {
    if (moved) route(moved, true);
  }, [moved]);
  // In the app the first page signs these pages in with the app's account; without one, this page is
  // where the app is signed in (AppAccountSignIn).
  // Also when the app's own sign-in is over (its pass ran out or was refused) while this page's still holds.
  const [noAccount, setNoAccount] = useState(false);
  useEffect(() => {
    if (capApp()) void appAccount().then((a) => setNoAccount(!a));
  }, []);
  const out = (home.state === "error" && home.code === "login_required") || noAccount;
  const [leaving, setLeaving] = useState(capApp());
  useEffect(() => {
    if (out) void appRallyBounce().then(setLeaving);
  }, [out]);
  // Beside Rally in a browser: this page's own sign-in has run out, or was never made, and Rally's may
  // still hold. Once through its /enter, which signs this page in as the same account or comes back as it was.
  const rally = useRally();
  const [entering, setEntering] = useState(false);
  useEffect(() => {
    if (!out || !rally || capApp() || signInError()) return;
    try {
      if (Date.now() - Number(sessionStorage.getItem(ENTERED) ?? 0) < 60_000) return;
      sessionStorage.setItem(ENTERED, String(Date.now()));
    } catch {
      return; // nowhere to remember the try: never risk going round for ever
    }
    setEntering(true);
    location.replace(`/enter?to=${encodeURIComponent(location.pathname)}`);
  }, [out, rally]);
  if (moved) return null;
  if (out && (leaving || entering)) return null;
  if (out)
    return (
      <Screen title={t("群组")}>
        <div class="card">
          {props.page === "join" && keptInvite() ? (
            // Came with an invitation (InviteLink): which group shows once they are signed in.
            <>
              <h3>{t("有人邀请你加入一个群")}</h3>
              <p>{t("登录或注册后就能加入，不用再扫一次。")}</p>
            </>
          ) : (
            <p>{t("登录以后，可以看到你在的群，也可以申请创建自己的群。")}</p>
          )}
          {capApp() ? (
            // The app signs in once for all of it, with the phone's own Apple / Google sheet.
            <AppAccountSignIn />
          ) : (
            <>
              <Oops error={signInError()} />
              <a
                class="button block"
                href={`/api/auth/google?next=/groups${props.page ? `/${props.page}` : ""}`}
                rel="external"
              >
                {t("用 Google 登录")}
              </a>
            </>
          )}
        </div>
      </Screen>
    );
  if (home.state !== "ok")
    return (
      <Screen title={t("群组")}>
        <Wait result={home}>{() => null}</Wait>
      </Screen>
    );
  const me = home.data;
  if (props.page === "apply")
    return (
      <Apply
        me={me}
        onDone={() => {
          // 我的 shows the application waiting.
          reload();
          route("/groups/me", true);
        }}
      />
    );
  if (props.page === "create") return <Create me={me} />;
  if (props.page === "join") return <Join me={me} reload={reload} />;
  if (props.page === "push") return <PushPage me={me} />;
  // Rally's 我的 › 外观 (ops/src/home.ts): the groups' own choice, one for Rally and every group.
  if (props.page === "looks")
    return (
      <Screen title={t("外观")} back={["/groups/me", t("我的")]} tabs={tabsOf(me, "me")}>
        <div class="card">
          <AppearanceChoices />
        </div>
      </Screen>
    );
  // 历史活动 and 我的花费 of every group (Ke Li 2026-12-28), from the end of 活动 and from 我的.
  if (props.page === "past") {
    const fromMe = new URLSearchParams(location.search).get("from") === "me";
    return (
      <PastEvents
        me={me}
        tabs={tabsOf(me, fromMe ? "me" : "events")}
        back={fromMe ? ["/groups/me", t("我的")] : ["/groups/events", t("活动")]}
      />
    );
  }
  if (props.page === "spend") return <AllSpend me={me} tabs={tabsOf(me, "me")} />;
  // Rally's own tabs (RallyHome.tsx): 活动, 排行榜 and 我的. /groups itself is 活动, the first of them.
  // With 显示今天 on (Ke Li 2026-12-29) 今天 is the first of them, and /groups itself; off, its address is 活动.
  const first = today && sportUi() ? "today" : "events";
  const tab = props.page === "boards" || props.page === "me" || props.page === "events" ? props.page : first;
  return <RallyHome page={tab} me={me} tabs={tabsOf(me, tab)} />;
}

/** What whoever decided the application wrote: until now it was in the email alone. */
function Said({ a }: { a: Application }) {
  return a.status !== "pending" && a.note ? <p class="rl-said">{t("审核的人说：{note}", { note: a.note })}</p> : null;
}

export { SharedEvent } from "./rally/shared";

/** A tapped or scanned join address (/j/K7MP-4XQ9): the code is kept while they sign in, then 加群 opens it. */
export function InviteLink(props: { code?: string }) {
  const { route } = useLocation();
  useEffect(() => {
    if (typedInvite(props.code ?? "")) keepInvite(props.code!);
    route("/groups/join", true);
  }, []);
  return null;
}

/** The group an invite code leads to, as 加群 shows it before they join. */
interface Invited {
  name: string;
  color: string;
  members: number;
  /** The group looks at who joins: an application, not an entry. */
  review: boolean;
  /** Theirs already: in it, or waiting. */
  mine: { slug: string; pending: boolean } | null;
}

/**
 * 加群 (Ke Li 2026-12-26): only with the invite code someone in the group gave, typed here or scanned.
 * A QR code is the join address with the code in it, so both are one thing. With the right code the
 * group shows, and the same two names as ever join it; whether someone looks at the application first
 * is the group's own setting.
 */
function Join(props: { me: Home; reload: () => void }) {
  const [code, setCode] = useState(() => shownInvite(keptInvite() ?? ""));
  const [found, setFound] = useState<Invited>();
  const [joined, setJoined] = useState<{ name: string; pending: boolean }>();
  const [username, setUsername] = useState("");
  const [nickname, setNickname] = useState("");
  const [message, setMessage] = useState("");
  const [scanning, setScanning] = useState(false);
  const { busy, error, run, setError } = useAction();
  const scanned = useAction();
  async function open(typed: string) {
    setFound(undefined);
    if (!typedInvite(typed)) return setError(t("邀请码是 8 位字母和数字"));
    const group = await run(() => api<Invited>("/api/groups/invite/open", { code: typed }));
    // One that is wrong or over is not tried again by itself on the next visit.
    if (!group) dropInvite();
    setFound(group);
  }
  // Came with a code (InviteLink): straight to its group.
  useEffect(() => {
    if (keptInvite()) void open(code);
  }, []);
  async function join(e: Event) {
    e.preventDefault();
    const done = await run(() =>
      api<{ name: string; pending: boolean }>("/api/groups/invite/join", {
        code,
        username,
        wechatNickname: nickname,
        message,
      }),
    );
    if (!done) return;
    dropInvite();
    setJoined(done);
    props.reload();
  }
  const take = (c: string) => {
    setScanning(false);
    setCode(shownInvite(c));
    void open(c);
  };
  /** In the app: the phone's own scanner. An event's code still opens its group's page. */
  const scan = () =>
    scanned.run(async () => {
      const text = await appScan(t("对准邀请二维码或活动的二维码。"));
      if (!text) return;
      const invite = scannedInvite(text, location.origin);
      if (invite) return take(invite);
      const to = scannedGroup(text, location.origin);
      // An event's share link is this website's own page, here in the app as in a browser.
      if (to?.startsWith("/e/")) return location.assign(to);
      const at = /^(\/g\/[^/]+)(\/.*)$/.exec(to ?? "");
      if (at) return enterAppGroup(location.origin + at[1], at[2]);
      // A code from before its group moved to this website: the app's first page knows where it is now.
      if (/^https:\/\/[a-z0-9-]+\.llmat\.dev\//.test(text.trim()) && !text.trim().startsWith(`${location.origin}/`))
        return enterAppGroup(text.trim(), "");
      throw new Error(tk("这不是这里的二维码。请扫群友分享的邀请二维码、活动二维码。"));
    });
  const screen = (inside: ComponentChildren) => (
    <Screen title={t("加群")} back={["/groups/me", t("我的")]} tabs={tabsOf(props.me, "me")}>
      {inside}
    </Screen>
  );
  const face = found && (
    <div class="rs-row rl-invited">
      <i class="rm-dot" style={`--g:${found.color}`} />
      <span class="rs-x">
        <strong>{found.name}</strong>
        <small>{t("{n} 人", { n: found.members })}</small>
      </span>
    </div>
  );
  if (joined)
    return screen(
      <div class="card">
        <h3>
          {joined.pending
            ? t("已申请加入「{name}」", { name: joined.name })
            : t("你已加入「{name}」", { name: joined.name })}
        </h3>
        <p>{joined.pending ? t("群主审核通过后，你会收到通知。") : t("群里的活动已经出现在「活动」里。")}</p>
        <a class="button block" href={joined.pending ? "/groups" : "/groups/events"}>
          {t("好")}
        </a>
      </div>,
    );
  if (found?.mine)
    return screen(
      <div class="card">
        {face}
        <p>{found.mine.pending ? t("你的入群申请已经提交，请等待审核。") : t("你已经在这个群里了。")}</p>
        <a class="button block" href="/groups">
          {t("好")}
        </a>
      </div>,
    );
  if (found)
    return screen(
      <form onSubmit={join}>
        <div class="card">
          {face}
          <ApplicationFields
            username={username}
            setUsername={setUsername}
            nickname={nickname}
            setNickname={setNickname}
            message={message}
            setMessage={setMessage}
          />
          <Oops error={error} />
          <button class="button block" type="submit" disabled={busy || !username.trim() || !nickname.trim()}>
            {found.review ? t("申请加入") : t("加入")}
          </button>
          <p class="muted small">
            {found.review ? t("提交后需要审核，通过后才能报名活动。") : t("提交后就能报名活动。")}
          </p>
        </div>
      </form>,
    );
  return screen(
    <>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void open(code);
        }}
      >
        <div class="card">
          <Field
            label={t("邀请码")}
            value={code}
            onInput={setCode}
            hint={t("由群主或群友给你，8 位字母和数字，不分大小写")}
            verbatim
          />
          <Oops error={error} />
          <button class="button block" type="submit" disabled={busy || !code.trim()}>
            {t("下一步")}
          </button>
        </div>
      </form>
      {/* In the page: the phone's own camera would open the address outside the web app on the home screen. */}
      {scanning ? (
        <ScanGroup onClose={() => setScanning(false)} onInvite={take} />
      ) : (
        <button
          type="button"
          class="button secondary block"
          disabled={scanned.busy}
          onClick={() => (capApp() ? void scan() : setScanning(true))}
        >
          {t("扫二维码")}
        </button>
      )}
      <Oops error={scanned.error} />
    </>,
  );
}

/**
 * 申请创建群, all in one step (Ke Li 2026-12-24): what the group is, how one joins, who its Owner is in it,
 * and what the reviewer wants to know. The 群号 is checked as it is typed and held while the application
 * waits; the group is made the moment it is approved. One that was refused is there to change.
 */
function Apply(props: { me: Home; onDone: () => void }) {
  const last = props.me.application;
  // One that waits can be changed or taken back; one that was refused is where the next one starts.
  const waits = last?.status === "pending" ? last : null;
  const was = last?.status === "rejected" ? last : waits;
  const [groupName, setGroupName] = useState(was?.groupName ?? "");
  // The 群号 follows the name until it is typed itself.
  const [typed, setTyped] = useState(was?.groupSlug ?? "");
  const [own, setOwn] = useState(!!was?.groupSlug);
  const slug = own ? typed : addressFrom(groupName);
  const [approval, setApproval] = useState(was?.approval ?? true);
  const [username, setUsername] = useState(was?.username ?? "");
  const [place, setPlace] = useState(was?.place ?? "");
  const [size, setSize] = useState(was?.size ?? "");
  const [intro, setIntro] = useState(was?.intro ?? "");
  // Where they play: this phone's zone to start with, which is right for most.
  const [timeZone, setTimeZone] = useState(was?.timeZone ?? deviceZone());
  const [agreed, setAgreed] = useState(false);
  const [reading, setReading] = useState(false);
  const problem = useAddress(slug);
  const { busy, error, run } = useAction();
  async function submit(e: Event) {
    e.preventDefault();
    const form = { groupName, slug, approval, username, place, size, intro, timeZone, agreed };
    if (await run(() => api("/api/groups/apply", waits ? { ...form, replace: true } : form))) props.onDone();
  }
  async function takeBack() {
    if (!(await ask(t("撤回「{name}」的建群申请？群号不再为你留着。", { name: waits!.groupName })))) return;
    if (await run(() => api("/api/groups/apply/withdraw", {}))) props.onDone();
  }
  // Refused twice of late: not before this moment (what waits can still be changed).
  const later = !waits && props.me.applyAfter ? props.me.applyAfter : null;
  return (
    <Screen title={t("申请创建群")} back={backFrom(props.me)} tabs={tabsOf(props.me, "me")}>
      {waits ? (
        <div class="muted small rl-note">
          <p>{t("「{name}」的申请正在审核。可以改好重新提交，也可以撤回。", { name: waits.groupName })}</p>
        </div>
      ) : (
        was && (
          <div class="muted small rl-note">
            <p>{t("上次申请的「{name}」没有通过，改好以后可以再提交。", { name: was.groupName })}</p>
            <Said a={was} />
          </div>
        )
      )}
      <form onSubmit={submit}>
        <div class="card">
          <Field label={t("群名称")} value={groupName} onInput={setGroupName} />
          <Field
            label={t("群号")}
            value={slug}
            onInput={(v) => {
              setOwn(true);
              setTyped(v.trim().toLowerCase());
            }}
            hint={
              problem === null
                ? t("可以用，审核期间为你留着。群的网址是 {address}。建好后不能再改。", {
                    address: `${location.host}/g/${slug}`,
                  })
                : t("4 到 30 个字符：小写字母、数字和中间的 -，以字母开头。大家用它加群，建好后不能再改。")
            }
            error={slug ? problem : null}
            verbatim
          />
        </div>
        <div class="group-preview" style={{ background: `linear-gradient(135deg, ${swatch[0]}, ${swatch[1]})` }}>
          <i aria-hidden="true">{[...groupName.trim()][0] ?? ""}</i>
          <strong>{groupName}</strong>
        </div>
        <Head title={t("入群方式")} />
        <div class="card">
          <label class="check sw">
            <input
              type="checkbox"
              role="switch"
              aria-checked={approval}
              checked={approval}
              onChange={(e) => setApproval((e.target as HTMLInputElement).checked)}
            />
            <span>{t("入群要审核")}</span>
          </label>
        </div>
        <Head title={t("你自己")} />
        <div class="card">
          <Field label={t("你在群里的名字")} value={username} onInput={setUsername} verbatim />
        </div>
        <Head title={t("给审核的人看")} />
        <div class="card">
          <Field label={t("在哪里打球")} value={place} onInput={setPlace} />
          <ZoneSelect value={timeZone} onChange={setTimeZone} />
          <div class="field">
            <span>{t("大概多少人")}</span>
            <div class="seg" role="group" aria-label={t("大概多少人")}>
              {SIZES.map(([s]) => (
                <button type="button" key={s} aria-pressed={size === s} onClick={() => setSize(s)}>
                  {sizeText(s)}
                </button>
              ))}
            </div>
          </div>
          <label class="field">
            <span>{t("介绍一下你的群")}</span>
            <textarea
              value={intro}
              maxLength={300}
              placeholder={t("比如什么时候打、都是些什么人")}
              onInput={(e) => setIntro((e.target as HTMLTextAreaElement).value)}
            />
          </label>
          <p class="muted">{t("审批结果会发到 {email}", { email: props.me.email })}</p>
        </div>
        <div class="card">
          <h3>{t("群主须知")}</h3>
          <ul>
            {RULES.map((r) => (
              <li key={r}>{t(r)}</li>
            ))}
          </ul>
          <p>
            {/* Read over the form, not on a page of its own: 返回 is then back here, with what was typed. */}
            <a
              href="/owner-terms"
              onClick={(e) => {
                if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.button !== 0) return;
                e.preventDefault();
                e.stopPropagation(); // the router would go to the page
                setReading(true);
              }}
            >
              {t("查看完整的《群主条款》")}
            </a>
          </p>
          {reading && <OwnerTermsPanel onClose={() => setReading(false)} />}
          <label class="check">
            <input
              type="checkbox"
              checked={agreed}
              onChange={(e) => setAgreed((e.target as HTMLInputElement).checked)}
            />
            <span>{t("我已读过并同意《群主须知》和《群主条款》")}</span>
          </label>
        </div>
        <Oops error={error} />
        {later && (
          <p class="error">{t("最近两次申请都没有通过。{date} 之后可以再申请。", { date: fmtInstant(later) })}</p>
        )}
        <button
          type="submit"
          class="button block"
          disabled={busy || !groupName.trim() || !slug || !!problem || !!later}
        >
          {busy ? t("提交中…") : waits ? t("重新提交") : t("提交申请")}
        </button>
        {waits && (
          <button type="button" class="button secondary block" disabled={busy} onClick={takeBack}>
            {t("撤回申请")}
          </button>
        )}
      </form>
    </Screen>
  );
}
const backFrom = (_me: Home): [string, string] => ["/groups/me", t("我的")];

/** What an address could be, from the group's name: "Sunnyvale 周末羽毛球" → "sunnyvale". */
const addressFrom = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^[^a-z]+|-+$/g, "")
    .slice(0, 30)
    .replace(/-+$/, "");

/** What is wrong with an address, asked a moment after the typing stops; undefined until it is known. */
/** The 群主条款 over the application. Its text is the legal pages' own, fetched when first opened. */
function OwnerTermsPanel(props: { onClose: () => void }) {
  const [text, setText] = useState<typeof import("./Legal")>();
  useEffect(() => {
    void import("./Legal").then(
      (m) => setText(() => m),
      () => go("/owner-terms"), // no way to fetch it here: the page itself, which says what is wrong
    );
  }, []);
  return (
    <Panel title={t("群主条款")} label={t("群主条款")} onClose={props.onClose}>
      {text && <text.OwnerTermsText />}
    </Panel>
  );
}

function useAddress(slug: string): string | null | undefined {
  const [known, setKnown] = useState<{ slug: string; problem: string | null }>();
  useEffect(() => {
    if (!slug) return;
    const timer = setTimeout(() => {
      api<{ problem: string | null }>(`/api/groups/address?slug=${encodeURIComponent(slug)}`).then(
        (r) => setKnown({ slug, problem: r.problem }),
        () => {}, // 建群 asks again
      );
    }, 400);
    return () => clearTimeout(timer);
  }, [slug]);
  return known?.slug === slug ? known.problem : undefined;
}

/**
 * 建群 for an application from before it was one step (approved, its group not made yet): the group, how
 * one joins and who runs it. And for every new group, where to go next once it is there.
 */
function Create(props: { me: Home }) {
  const a = props.me.application;
  const [step, setStep] = useState(1);
  const [name, setName] = useState(a?.groupName ?? "");
  const [slug, setSlug] = useState(addressFrom(a?.groupName ?? ""));
  const [approval, setApproval] = useState(true);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [made, setMade] = useState<{ slug: string; name: string; number?: number } | null>(null);
  const problem = useAddress(slug);
  const { busy, error, run, setError } = useAction();

  const tabs = tabsOf(props.me, "me");
  if (made) return <Created {...made} tabs={tabs} />;
  // The approval made it already: its first steps.
  if (a?.made) return <Created {...a.made} tabs={tabs} />;
  if (a?.status !== "approved" || a.used)
    return (
      <Screen title={t("建群")} tabs={tabs}>
        <div class="card">
          <p>{t("要先申请并通过审核才能建群。")}</p>
          <a class="button block" href="/groups">
            {t("群组")}
          </a>
        </div>
      </Screen>
    );

  async function next(e: Event) {
    e.preventDefault();
    setError("");
    if (step === 1) {
      setStep(2);
      window.scrollTo(0, 0);
      return;
    }
    const wrong = checkPassword(password) ?? (password !== again ? t("两次输入的密码不一致") : null);
    if (wrong) return setError(wrong);
    const group = await run(() =>
      api<{ slug: string; name: string; number?: number }>("/api/groups/create", {
        name,
        slug,
        approval,
        username,
        password,
      }),
    );
    if (!group) return;
    setMade(group);
    window.scrollTo(0, 0);
  }
  return (
    <Screen
      title={step === 1 ? t("你的群") : t("怎么入群")}
      sub={t("第 {n} 步，共 2 步", { n: step })}
      back={backFrom(props.me)}
      tabs={tabs}
    >
      <form onSubmit={next}>
        {step === 1 ? (
          <>
            <div class="card">
              <Field label={t("群名称")} value={name} onInput={setName} />
              <Field
                label={t("群号")}
                value={slug}
                onInput={(v) => setSlug(v.trim().toLowerCase())}
                hint={
                  problem === null
                    ? t("可以用。群的网址是 {address}。建好后不能再改。", {
                        address: `${location.host}/g/${slug}`,
                      })
                    : t("4 到 30 个字符：小写字母、数字和中间的 -，以字母开头。大家用它加群，建好后不能再改。")
                }
                error={slug ? problem : null}
                verbatim
              />
            </div>
            <div class="group-preview" style={{ background: `linear-gradient(135deg, ${swatch[0]}, ${swatch[1]})` }}>
              <i aria-hidden="true">{[...name.trim()][0] ?? ""}</i>
              <strong>{name}</strong>
            </div>
          </>
        ) : (
          <>
            <div class="card">
              <label class="check sw">
                <input
                  type="checkbox"
                  role="switch"
                  aria-checked={approval}
                  checked={approval}
                  onChange={(e) => setApproval((e.target as HTMLInputElement).checked)}
                />
                <span>{t("入群要审核")}</span>
              </label>
            </div>
            <Head title={t("你自己")} />
            <div class="card">
              <Field label={t("你在群里的名字")} value={username} onInput={setUsername} verbatim />
              <Field
                label={t("群主密码")}
                type="password"
                value={password}
                onInput={setPassword}
                hint={t("平时用 Google 登录，不用输密码。改收款方式、删除活动时才要输。")}
                autocomplete="new-password"
              />
              <Field
                label={t("再输一次密码")}
                type="password"
                value={again}
                onInput={setAgain}
                autocomplete="new-password"
              />
            </div>
          </>
        )}
        <Oops error={error} />
        <button
          type="submit"
          class="button block"
          disabled={
            busy || !name.trim() || !slug || !!problem || (step === 2 && (!username.trim() || !password || !again))
          }
        >
          {step === 1 ? t("下一步") : busy ? t("建群中…") : t("建群")}
        </button>
        {step === 2 && (
          <button type="button" class="button secondary block" disabled={busy} onClick={() => setStep(1)}>
            {t("上一步")}
          </button>
        )}
      </form>
    </Screen>
  );
}

function Created(props: { slug: string; name: string; number?: number; tabs: TabsAt }) {
  const at = `/g/${props.slug}`;
  const admin = `${at}/admin/google?tab=`;
  const title = t("{name} 建好了", { name: props.name });
  return (
    <Screen title={title} heading={title} sub={t("把邀请发到你的微信群，大家扫码就能加入。")} tabs={props.tabs}>
      <div class="card">
        {props.number != null && (
          <p class="muted">{t("编号 {no} · 群号 {slug}", { no: groupNo(props.number), slug: props.slug })}</p>
        )}
        <Invite home={at} name={props.name} />
      </div>
      <Head title={t("接下来")} />
      <div class="card set-list bare">
        <Row label={t("填收款方式")} sub={t("Venmo / Zelle，不收钱的活动可以不填")} href={`${admin}settings&sub=pay`} />
        <Row label={t("建第一场活动")} sub={t("时间、地点、人数上限")} href={`${admin}events&event=new`} />
        <Row
          label={t("连接 Telegram")}
          sub={t("报名截止、催款这些提醒会发到那里")}
          href={`${admin}settings&sub=notify`}
        />
        <Row label={t("请人帮忙管理")} sub={t("成员加入后，可以指定管理员、组织者")} href={`${admin}members`} />
      </div>
      <a class="button block" href={`${at}/me`}>
        {t("进入我的群")}
      </a>
    </Screen>
  );
}

/**
 * One group on that page: its switch and, while it is on, a row that opens the kinds of push one's role
 * gets there, a switch each (Ke Li 2026-12-29: 「应该放到这里来」). Closed until tapped: an Owner has nine.
 */
function PushGroupCard(props: {
  group: PushGroup;
  busy: boolean;
  onSet: (on: boolean) => void;
  onKind: (kind: PushKind, on: boolean) => void;
}) {
  const g = props.group;
  const [open, setOpen] = useState(false);
  const kinds = g.kinds ?? [];
  const off = kinds.filter((k) => !k.on).length;
  return (
    <div class="rl-push-group">
      <label class="switch-card">
        <span>
          <strong>{g.name}</strong>
        </span>
        <input
          type="checkbox"
          role="switch"
          aria-checked={g.on}
          checked={g.on}
          disabled={props.busy}
          onChange={() => props.onSet(!g.on)}
        />
      </label>
      {g.on && kinds.length > 0 && (
        <>
          <button type="button" class="rl-push-kinds" aria-expanded={open} onClick={() => setOpen(!open)}>
            <span>{t("接收哪些通知")}</span>
            <span class="muted">{off ? t("关了 {n} 类", { n: off }) : t("全部都收")}</span>
            <Chevron open={open} />
          </button>
          {open && (
            <div class="push-kinds">
              <PushKindList kinds={kinds} busy={props.busy} onSet={props.onKind} />
            </div>
          )}
        </>
      )}
    </div>
  );
}

const Chevron = (props: { open: boolean }) => (
  <svg class={props.open ? "rl-chev open" : "rl-chev"} viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
    <path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
  </svg>
);

/**
 * Rally's 我的 › 推送通知 (Ke Li 2026-12-24): one switch for the whole website on this phone or
 * computer, and under it which groups' pushes are wanted.
 */
function PushPage(props: { me: Home }) {
  const push = useSitePush();
  const on = push.state === "on";
  return (
    <Screen title={t("推送通知")} back={["/groups/me", t("我的")]} tabs={tabsOf(props.me, "me")}>
      {push.state === "loading" ? (
        <p class="muted small rl-note">{t("加载中…")}</p>
      ) : (
        <>
          <div class="rl-switches">
            <label class="switch-card">
              <span>
                <strong>{t("打开推送通知")}</strong>
              </span>
              <input
                type="checkbox"
                role="switch"
                aria-checked={on}
                checked={on}
                disabled={push.busy || (push.state !== "on" && push.state !== "off")}
                onChange={() => push.setAll(!on)}
              />
            </label>
            {push.state === "ios-install" && (
              <p class="hint">
                {t("iPhone / iPad 需要先把网站添加到主屏幕，然后从主屏幕的图标打开，再回到这里开启。")}
              </p>
            )}
            {push.state === "unsupported" && (
              <p class="hint">
                {t("这个浏览器不支持推送通知（比如微信里打开的网页）。请用 Chrome、Safari 或 Edge 打开。")}
              </p>
            )}
            {push.state === "denied" && (
              <p class="hint">
                {capApp()
                  ? t("你之前关掉了 App 的通知。请在 iPhone 设置 › 通知 › Badminton Rally 里允许通知。")
                  : t("请在浏览器设置里允许通知，然后刷新页面。")}
              </p>
            )}
            <p class="muted small">{t("每台手机或电脑要各自打开一次。")}</p>
            {on && (
              <button type="button" class="button secondary block" disabled={push.busy} onClick={push.test}>
                {t("发送测试通知")}
              </button>
            )}
            {push.note && (
              <p class={push.note.ok ? "hint" : "error"} role="status">
                {push.note.text}
              </p>
            )}
            <Oops error={push.error ?? undefined} />
          </div>
          {on && push.groups.length > 0 && (
            <>
              <Head title={t("接收哪些群的")} />
              <div class="rl-switches">
                {push.groups.map((g) => (
                  <PushGroupCard
                    key={g.slug}
                    group={g}
                    busy={push.busy}
                    onSet={(on) => push.setOne(g.slug, on)}
                    onKind={(kind, on) => push.setKind(g.slug, kind, on)}
                  />
                ))}
              </div>
            </>
          )}
          {push.groups.length === 0 && (
            <p class="muted small rl-note">{t("加入一个群以后，就可以在这里打开它的推送。")}</p>
          )}
        </>
      )}
    </Screen>
  );
}
