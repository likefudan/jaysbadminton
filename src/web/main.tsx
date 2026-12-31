import { Fragment, render, type ComponentChildren } from "preact";
import { useEffect, useMemo, useState } from "preact/hooks";
import { LocationProvider, Route, Router, useLocation } from "preact-iso";
import { EventPage } from "./pages/EventPage";
import { Home } from "./pages/Home";
import { Account, AccountBoards, AccountProfile } from "./pages/Account";
import { NotFound } from "./pages/NotFound";
import { NoGroup } from "./pages/NoGroup";
import { Stopped } from "./pages/Stopped";
import { syncLook, useNoGroup, useStopped } from "./site";
import { PullToRefresh } from "./PullToRefresh";
import { startOffline } from "./offline";
import { noZoomInApp } from "./noZoom";
import { BASE, full, GROUPS_PAGES, inner, SCOPE, startBase, WHOLE } from "./base";
import { typedShare } from "../shared/invite";
import { appStart, listenForAppNotificationTaps } from "./native";
import { setRouter, startTransitions } from "./transitions";
import { addMessages, chosenLang, listeners, useActiveLang } from "./i18n";
import { later, page } from "./later";
import { ranToday } from "./seen";
import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "./styles.css";
import "./sport.css";
import numFont from "@fontsource-variable/sofia-sans-extra-condensed/files/sofia-sans-extra-condensed-latin-wght-normal.woff2?url";

// Dates, times and amounts are in a font of their own (sport/shell.css), which the browser would only fetch once the first of them
// is drawn (after the page's data arrives): start it now, so they don't change shape a moment later.
{
  const link = document.createElement("link");
  link.rel = "preload";
  link.as = "font";
  link.type = "font/woff2";
  link.crossOrigin = "anonymous";
  link.href = numFont;
  document.head.append(link);
}

const adminPages = later(() => import("./pages/adminPages"));
const groupPages = later(() => import("./pages/Groups"));
const managePages = later(() => import("./pages/Manage"));
const legalPages = later(() => import("./pages/Legal"));
const Admin = page(adminPages, (m) => m.Admin);
const Groups = page(groupPages, (m) => m.Groups);
const InviteLink = page(groupPages, (m) => m.InviteLink);
const SharedEvent = page(groupPages, (m) => m.SharedEvent);
/** /e/<code>: a group's event by its code; at the website's root, an event's share link (shared/invite.ts). */
function EventAt(props: { code?: string }) {
  const token = BASE ? null : typedShare(props.code ?? "");
  return token ? <SharedEvent token={token} /> : <EventPage code={props.code} />;
}
/**
 * /m/… and /admin/…: a 专属链接 or 管理链接 from before Google, saved or in an old message (both gone,
 * Ke Li 2026-12-30). It leads to where one signs in now.
 */
function OldLink(props: { admin?: boolean }) {
  const { route } = useLocation();
  useEffect(() => route(props.admin ? "/admin/google" : "/me", true), []);
  return null;
}
const Manage = page(managePages, (m) => m.Manage);
const Privacy = page(legalPages, (m) => m.Privacy);
const Terms = page(legalPages, (m) => m.Terms);
const OwnerTerms = page(legalPages, (m) => m.OwnerTerms);

// Messages from the server are translated from the same tables (tm), and a few a member can get are
// worded in the admin pages' file: in 繁體 and English, fetch that too once the page is up.
const allMessages = () =>
  chosenLang() !== "zh-CN" && void import("./adminMessages").then((m) => addMessages(m.ADMIN_MESSAGES)).catch(() => {});
setTimeout(allMessages, 3000);
listeners.add(allMessages);

// The pages' own texts in 繁體 and English (messages.ts) download only for someone who reads one of them:
// most of the group reads Simplified, which is what the code holds. Asked for right away, alongside
// the rest of the start.
const memberTexts = later(() => import("./messages"));
let haveTexts = false;
const fetchTexts = () =>
  memberTexts().then((m) => {
    if (!haveTexts) addMessages(m.MEMBER_MESSAGES, true);
    haveTexts = true;
  });
if (chosenLang() !== "zh-CN") void fetchTexts().catch(() => {});

/** Renders the page in the chosen language, afresh when it changes; in 繁體 and English once their texts are here. */
function Localized(props: { children: ComponentChildren }) {
  const lang = useActiveLang();
  const [, redraw] = useState(0);
  const waiting = lang !== "zh-CN" && !haveTexts;
  useEffect(() => {
    if (!waiting) return;
    let alive = true;
    // Without them (the network went): the page in Simplified is better than none.
    const show = () => {
      haveTexts = true;
      if (alive) redraw((n) => n + 1);
    };
    void fetchTexts().then(show, show);
    return () => {
      alive = false;
    };
  }, [waiting]);
  if (waiting) return null;
  return <Fragment key={lang}>{props.children}</Fragment>;
}

/** On the website of all groups the router's address has the group's part in it, which the pages don't know (base.ts). */
function InGroup(props: { children: ComponentChildren }) {
  const loc = useLocation();
  const value = useMemo(
    () => ({ ...loc, path: inner(loc.path), route: (url: string, replace?: boolean) => loc.route(full(url), replace) }),
    [loc],
  );
  return <LocationProvider.ctx.Provider value={value}>{props.children}</LocationProvider.ctx.Provider>;
}

/** Hands the router's own way to go to a page to transitions.ts. */
function RouterHandle() {
  setRouter(useLocation().route);
  // Drawn once: the app runs in this browser (seen.ts).
  useEffect(ranToday, []);
  return null;
}

function Pages() {
  const none = useNoGroup();
  if (useStopped()) return <Stopped />;
  if (none) return <NoGroup />;
  return (
    <Router>
      <Route path="/" component={Home} />
      <Route path="/join" component={Account} />
      <Route path="/recover" component={Account} />
      <Route path="/login" component={Account} />
      <Route path="/me" component={Account} />
      <Route path="/me/profile" component={AccountProfile} />
      <Route path="/me/boards" component={AccountBoards} />
      <Route path="/privacy" component={Privacy} />
      <Route path="/terms" component={Terms} />
      <Route path="/owner-terms" component={OwnerTerms} />
      <Route path="/groups" component={Groups} />
      <Route path="/groups/manage/:section?/:id?" component={Manage} />
      <Route path="/groups/:page" component={Groups} />
      <Route path="/j/:code?" component={InviteLink} />
      <Route path="/e/:code" component={EventAt} />
      <Route path="/m/:token/:page?" component={OldLink} />
      <Route path="/admin/google" component={Admin} token="google" />
      <Route path="/admin/developer" component={Admin} token="developer" />
      <Route path="/admin/:token?" component={OldLink} admin />
      <Route default component={NotFound} />
    </Router>
  );
}

// The whole website at a group's old address has Rally at its first page (src/worker/oldAddress.ts leads
// there itself; this is for a page shown from what the service worker kept while the network was slow).
if (WHOLE && !BASE && (location.pathname === "/" || location.pathname === "/login")) location.replace("/groups");

// 外观 goes with the account on the website of all groups (site.ts): asked once a page, after it is up.
if (BASE || GROUPS_PAGES.test(location.pathname)) setTimeout(() => void syncLook(), 1500);

function App() {
  return (
    // The router only ever calls scope.test(href) (preact-iso's isInScope).
    <LocationProvider scope={SCOPE as RegExp}>
      <InGroup>
        <RouterHandle />
        <Localized>
          <PullToRefresh />
          <Pages />
        </Localized>
      </InGroup>
    </LocationProvider>
  );
}

startBase();
startOffline();
noZoomInApp();
// In the iPhone app: a tap on a notification opens its page.
listenForAppNotificationTaps();
startTransitions();
// In the app: sign in with the note the app came here with (one sign-in for every group) before
// anything is drawn; nowhere else does this wait for anything.
void appStart().then((leaving) => {
  if (!leaving) render(<App />, document.getElementById("app")!);
});
