import { useAppGroupName } from "./AppShell";
import { BASE } from "./base";
import { GroupSwitch } from "./GroupSwitch";
import { appWidgets, capApp } from "./native";
import type { AccessibleInputHTMLAttributes, ComponentChildren, HTMLInputTypeAttribute } from "preact";
import { useEffect, useState } from "preact/hooks";
import type { Loaded } from "./hooks";
import { AppearanceSheet } from "./Appearance";
import { useRally, useSiteIcon, useSiteTitle, useSponsor, useStaging } from "./site";
import { DeveloperSwitch } from "./DeveloperTools";
import { GoogleAccount } from "./GoogleAccount";
import { AppTabs, tabOf, useAppTabs } from "./AppTabs";
import { useBarsAway } from "./barsAway";
import { useLocation } from "preact-iso";
import { isAdminPath, t, tm, tx } from "./i18n";
import { fmtInstant } from "./lang";
import { useStaleAt } from "./offline";
import { LangSwitch } from "./LangSwitch";
import { useApi, useMemberSession } from "./hooks";
import { inWeChat, WeChatBanner, WeChatSheet } from "./WeChat";
import { type PageProps, SportPage } from "./SportShell";
import { sportUi } from "./sport";
import { WidgetFeed } from "./WidgetFeed";

/** Every page: in the new look (运动风, sport.ts) its own shell, otherwise the website's as before. */
export function Page(props: PageProps) {
  return (
    <>
      {appWidgets() && <WidgetFeed />}
      {sportUi() ? <SportPage {...props} /> : <ClassicPage {...props} />}
    </>
  );
}

function ClassicPage(props: {
  title: string;
  eyebrow?: string;
  subtitle?: string;
  /** No big title on the page itself (the home page: the top bar already names the site). */
  bare?: boolean;
  /**
   * One column on a wide screen as well: the page lays out its own halves (管理页's list and the
   * page opened beside it).
   */
  oneColumn?: boolean;
  children: ComponentChildren;
}) {
  const site = useSiteTitle();
  const staging = useStaging();
  const icon = useSiteIcon();
  const sponsor = useSponsor();
  const [looks, setLooks] = useState(false);
  const [avatar, setAvatar] = useState(false);
  const { path } = useLocation();
  const admin = isAdminPath(path);
  const tabs = useAppTabs();
  const staleAt = useStaleAt();
  // The group's name is the way to one's other groups and back to Rally: in the app, and for
  // whoever is signed in to a group beside Rally.
  const rally = useRally();
  const [session] = useApi<{ signedIn: boolean }>(rally && BASE ? "/api/auth/session" : "");
  useAppGroupName(site);
  const switcher = capApp() || (rally && !!BASE && session.state === "ok" && session.data.signedIn);
  useBarsAway(path);
  useEffect(() => {
    document.title = props.title === site ? site : `${props.title} · ${site}`;
  }, [props.title, site]);
  return (
    // In the app added to the home screen the tabs sit at the bottom; the footer's links are under 我的 only.
    <div
      class={`page${tabs ? ` has-app-tabs${tabOf(path) === "me" ? " tab-me" : ""}` : ""}${staleAt === null ? "" : " is-offline"}`}
    >
      {staging && <div class="env-banner">{t("测试环境 · 数据和正式网站分开，请不要转发这里的链接")}</div>}
      {staleAt !== null && (
        <div class="offline-banner" role="status">
          {t("没有网络，显示的是 {time} 的内容", { time: keptTime(staleAt) })}
        </div>
      )}
      <TopBar
        name={site}
        logo={staging ? "logo logo-staging" : icon ? `logo logo-${icon}` : "logo"}
        switcher={switcher}
      >
        {/* With the tabs at the bottom, 我的 has the account and 外观 (Ke Li 2026-12-24): the bar keeps
            them only for who has no such tab, signed out or not yet in the group. 语言 is always here. */}
        {!tabs && (
          <>
            {!admin && !SIGN_IN_PAGES.test(path) && <TopSignIn />}
            <GoogleAccount onAppearance={() => setLooks(true)} onShown={setAvatar} />
          </>
        )}
        <LangSwitch />
      </TopBar>
      {!admin && <SignedOutWeChatBanner />}
      {looks && <AppearanceSheet onClose={() => setLooks(false)} />}
      <main>
        {props.bare ? (
          <h1 class="sr-only">{props.title}</h1>
        ) : (
          <div class="hero">
            {props.eyebrow && <p class="eyebrow">{props.eyebrow}</p>}
            <h1>{props.title}</h1>
            {props.subtitle && <p class="subtitle">{props.subtitle}</p>}
          </div>
        )}
        {/* A fresh element when the page switches between one and two columns: iPhone Safari left the
            old two-column layout's pieces drawn on top (管理页 opened with the phone already sideways,
            Ke Li 2026-11-19); only turning the phone cleared them. */}
        <div key={props.oneColumn ? "one" : "two"} class={props.oneColumn ? "page-body one-col" : "page-body"}>
          {props.children}
        </div>
      </main>
      {staging && <DeveloperSwitch />}
      {/* Beside Rally, signed in, the policies and the sponsor are under Rally's 我的 (Ke Li 2026-12-24). */}
      <footer class="legal-links" hidden={rally && !!BASE && session.state === "ok" && session.data.signedIn}>
        <a href="/privacy">{t("隐私政策")}</a>
        <span aria-hidden="true">·</span>
        <a href="/terms">{t("使用条款")}</a>
        {/* 外观 left the top bar (Ke Li 2026-11-13). Signed in, it is in the avatar's menu only (Ke Li
            2026-11-19); signed out there is no avatar, so it stays here. */}
        {!avatar && !tabs && (
          <>
            <span aria-hidden="true">·</span>
            <button type="button" class="legal-looks" onClick={() => setLooks(true)}>
              {t("外观")}
            </button>
          </>
        )}
        {sponsor && (
          <p class="sponsor">
            <span aria-hidden="true">♥ </span>
            {tx("AI 服务由 {name} 赞助", {
              name: sponsor.url ? (
                <a href={sponsor.url} target="_blank" rel="noopener">
                  {sponsor.name}
                </a>
              ) : (
                sponsor.name
              ),
            })}
          </p>
        )}
      </footer>
      {tabs && <AppTabs tabs={tabs} />}
    </div>
  );
}

/** "10:32" for today, "11月14日 周六 10:32" for an earlier day. */
function keptTime(at: number): string {
  const d = new Date(at);
  return d.toDateString() === new Date().toDateString()
    ? `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`
    : fmtInstant(d.toISOString());
}

/** The app icon's Golden Gate towers, main cable, deck and shuttlecock, simplified, in the current accent colour. */
/**
 * The bar at the top of every page: a group's (Page) and Rally's (pages/RallyLook.tsx) are this one
 * component (Ke Li 2026-12-24: 「尽量复用代码保证一致」).
 */
export function TopBar(props: {
  name: string;
  logo?: string;
  home?: string;
  /** The name opens the list of one's groups (GroupSwitch.tsx) in place of leading home. */
  switcher?: boolean;
  children?: ComponentChildren;
}) {
  return (
    <header class="topbar">
      {props.switcher ? (
        <GroupSwitch name={props.name} logo={props.logo ?? "logo"} />
      ) : (
        <a href={props.home ?? "/"} class="brand">
          <span class={props.logo ?? "logo"}>
            <BridgeMark />
          </span>
          <span class="brand-name">{props.name}</span>
        </a>
      )}
      <div class="topbar-actions">{props.children}</div>
    </header>
  );
}

export function BridgeMark() {
  return (
    <svg viewBox="0 0 512 512" width="22" height="22" aria-hidden="true" fill="currentColor">
      <path
        d="M0 300 Q70 210 132 120 Q256 420 380 120 Q442 210 512 300"
        fill="none"
        stroke="currentColor"
        stroke-width="30"
        stroke-linejoin="round"
      />
      <path d="M99 92L119 92L110 470L90 470ZM165 92L145 92L154 470L174 470Z" />
      <path d="M347 92L367 92L358 470L338 470ZM413 92L393 92L402 470L422 470Z" />
      <rect x="99" y="92" width="66" height="20" />
      <rect x="98" y="141" width="68" height="14" />
      <rect x="97" y="194" width="71" height="14" />
      <rect x="95" y="255" width="73" height="14" />
      <rect x="103" y="74" width="12" height="20" />
      <rect x="149" y="74" width="12" height="20" />
      <rect x="347" y="92" width="66" height="20" />
      <rect x="346" y="141" width="68" height="14" />
      <rect x="345" y="194" width="71" height="14" />
      <rect x="343" y="255" width="73" height="14" />
      <rect x="351" y="74" width="12" height="20" />
      <rect x="397" y="74" width="12" height="20" />
      <rect x="0" y="356" width="512" height="34" />
      <g transform="translate(256 140) scale(.82)">
        <path d="M-26 22 L-66 -78 Q-50 -94 -33 -80 Q-16 -96 0 -82 Q16 -96 33 -80 Q50 -94 66 -78 L26 22 Z" />
        <path d="M-30 30 H30 V40 A30 30 0 0 1 -30 40 Z" />
      </g>
    </svg>
  );
}

export function Card(props: { title?: string; class?: string; children: ComponentChildren }) {
  return (
    <section class={props.class ? `card ${props.class}` : "card"}>
      {props.title && <h2>{props.title}</h2>}
      {props.children}
    </section>
  );
}

/** A heading above a group of cards, with an optional link on the right. */
export function SectionTitle(props: { children: ComponentChildren; more?: ComponentChildren }) {
  return (
    <h2 class="section-title">
      <span>{props.children}</span>
      {props.more}
    </h2>
  );
}

/**
 * One line of a settings list (个人信息): icon, label, its value on the right and a chevron. A link
 * with href; otherwise a button that runs onClick, or opens its panel underneath (which gets a
 * close() for after saving).
 */
export function SettingRow(props: {
  icon?: ComponentChildren;
  label: string;
  /** A short line under the label (我的数据: what's inside before it opens). */
  sub?: ComponentChildren;
  value?: ComponentChildren;
  href?: string;
  onClick?: () => void;
  panel?: (close: () => void) => ComponentChildren;
  /** The page this row opens is showing beside the list (wide screens). */
  current?: boolean;
  /** Its panel starts open (a link straight to it, such as 「我的上榜设置」). */
  startOpen?: boolean;
}) {
  const [open, setOpen] = useState(!!props.startOpen);
  const inner = (
    <>
      {props.icon && (
        <span class="set-icon" aria-hidden="true">
          {props.icon}
        </span>
      )}
      <span class="set-label">
        {props.label}
        {props.sub && <span class="set-sub">{props.sub}</span>}
      </span>
      <span class="set-value">{props.value}</span>
      <svg class={open ? "set-chev open" : "set-chev"} viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
        <path d="M9 6l6 6-6 6" />
      </svg>
    </>
  );
  return (
    <div class="set-item">
      {props.href ? (
        <a class="set-row" href={props.href}>
          {inner}
        </a>
      ) : (
        <button
          type="button"
          class={props.current ? "set-row on" : "set-row"}
          aria-current={props.current ? "page" : undefined}
          aria-expanded={props.panel ? open : undefined}
          onClick={props.onClick ?? (() => setOpen(!open))}
        >
          {inner}
        </button>
      )}
      {open && props.panel && <div class="set-panel">{props.panel(() => setOpen(false))}</div>}
    </div>
  );
}

export function Empty(props: { children: ComponentChildren }) {
  return <p class="empty">{props.children}</p>;
}

export function Load<T>(props: { result: Loaded<T>; children: (data: T) => ComponentChildren }) {
  const r = props.result;
  if (r.state === "loading")
    // The new look: grey shapes of what is coming, as apps show; the words stay for screen readers.
    return sportUi() ? (
      <div class="sp-skel" role="status" aria-label={t("加载中…")}>
        <i />
        <i />
        <i />
      </div>
    ) : (
      <p class="muted">{t("加载中…")}</p>
    );
  if (r.state === "error") return <p class="error">{tm(r.message)}</p>;
  return <>{props.children(r.data)}</>;
}

export function Field(props: {
  label: string;
  value: string;
  onInput: (v: string) => void;
  type?: HTMLInputTypeAttribute;
  hint?: string;
  /** Shown under the box in red as they type, in place of the hint. */
  error?: string | null;
  autocomplete?: string;
  /** Typed exactly as is (usernames, passwords): no capital first letter or autocorrect on phones. */
  verbatim?: boolean;
}) {
  const verbatim = props.verbatim ? ({ autocapitalize: "none", autocorrect: "off", spellcheck: false } as const) : {};
  return (
    <label class="field">
      <span>{props.label}</span>
      <input
        // Preact 11 types <input> as a union keyed on `type`, which a variable `type` can't satisfy.
        {...({ type: props.type ?? "text" } as AccessibleInputHTMLAttributes)}
        value={props.value}
        autocomplete={props.autocomplete}
        {...verbatim}
        onInput={(e) => props.onInput((e.target as HTMLInputElement).value)}
      />
      {props.error ? (
        <small class="error">{props.error}</small>
      ) : (
        props.hint && <small class="muted">{props.hint}</small>
      )}
    </label>
  );
}

/** Runs an async action with a busy flag and a user-facing error message. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function run<T>(fn: () => Promise<T>): Promise<T | undefined> {
    setBusy(true);
    setError("");
    try {
      return await fn();
    } catch (e) {
      setError((e as Error).message);
      return undefined;
    } finally {
      setBusy(false);
    }
  }
  return { busy, error: tm(error), run, setError };
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // WeChat's browser often blocks the clipboard API; fall back to a selected textarea.
    const ta = document.createElement("textarea");
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  }
}

export function CopyButton(props: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      class="button secondary"
      type="button"
      onClick={async () => {
        if (await copyText(props.text)) {
          setDone(true);
          setTimeout(() => setDone(false), 2000);
        }
      }}
    >
      {done ? t("已复制") : (props.label ?? t("复制"))}
    </button>
  );
}

/** A link plus its QR code, for sending to someone over WeChat. */
export function LinkCard(props: { title: string; link: string; note?: string }) {
  const [qr, setQr] = useState("");
  useEffect(() => {
    // Loaded on demand: only the admin pages show QR codes.
    import("qrcode")
      .then((QRCode) => QRCode.toDataURL(props.link, { width: 480, margin: 1 }))
      .then(setQr, () => setQr(""));
  }, [props.link]);
  return (
    <div class="linkcard">
      <strong>{props.title}</strong>
      {props.note && <p class="muted">{props.note}</p>}
      {qr && <img class="qr" src={qr} alt={t("二维码")} />}
      <p class="muted small">{t("长按二维码可保存图片")}</p>
      <code class="link">{props.link}</code>
      <CopyButton text={props.link} label={t("复制链接")} />
    </div>
  );
}

/** The sign-in pages themselves (and member links, signed in by their token): no 登录 / 注册 on top. */
const SIGN_IN_PAGES = /^\/(me|login|join|recover|m|groups)(\/|$)/;

/** Signed out: one 登录 / 注册 for the whole site, in the top bar (Ke Li: at the top, never on a card). */
function TopSignIn() {
  const [steps, setSteps] = useState(false);
  if (useMemberSession() !== "none") return null;
  // In WeChat, Google sign-in fails: show how to get to Safari / the browser first (Ke Li).
  const onClick = (e: MouseEvent) => {
    if (!inWeChat()) return;
    e.preventDefault();
    e.stopPropagation(); // the router follows links from the document and ignores preventDefault
    setSteps(true);
  };
  return (
    <>
      <a class="profile-switch signin-pill" href="/me" onClick={onClick}>
        {t("登录 / 注册")}
      </a>
      {steps && <WeChatSheet onClose={() => setSteps(false)} />}
    </>
  );
}

/** Signed out in WeChat: the strip saying to open the page in Safari / the browser. */
function SignedOutWeChatBanner() {
  const signedOut = useMemberSession() === "none";
  if (!signedOut || !inWeChat()) return null;
  return <WeChatBanner />;
}
