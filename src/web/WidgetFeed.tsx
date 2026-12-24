import { SITE } from "./base";
import { useEffect } from "preact/hooks";
import { useLocation } from "preact-iso";
import type { HomeResponse, MeResponse, MemberProfile, MyEventsResponse } from "../shared/types";
import { keptAnswer } from "./api";
import { mineStatus } from "./events";
import { TAB_DATA, useApi, warm } from "./hooks";
import { useActiveLang } from "./i18n";
import { setAppWidget } from "./native";
import { useSiteTitle } from "./site";
import { widgetSnapshot } from "./widget";
import { siteZone } from "./zone";

/** A colour of the group's look as #rrggbb, whatever way the stylesheet writes it. */
function hex(name: string, fallback: string): string {
  const probe = document.createElement("i");
  probe.style.color = `var(${name})`;
  document.body.append(probe);
  const parts = getComputedStyle(probe).color.match(/[\d.]+/g);
  probe.remove();
  return parts && parts.length >= 3
    ? `#${parts
        .slice(0, 3)
        .map((n) => Math.round(Number(n)).toString(16).padStart(2, "0"))
        .join("")}`
    : fallback;
}

type Session = { signedIn: boolean; hasMember?: boolean; pending?: boolean };
let sent = "";

/**
 * In the iPhone app: hands the Home Screen widgets what this group has for the member (widget.ts),
 * a moment after each page is up, from the answers the tabs already keep (hooks.ts): no request of
 * its own beyond asking ahead for them once. Sends again only when something changed. Draws nothing.
 */
export function WidgetFeed() {
  const { path } = useLocation();
  const lang = useActiveLang();
  const site = useSiteTitle();
  const [session] = useApi<Session>("/api/auth/session");
  const state =
    session.state !== "ok" ? null : session.data.signedIn && session.data.hasMember && !session.data.pending;
  useEffect(() => {
    if (state === null) return;
    if (!state) {
      // Signed out of this group (or not a member yet): its events leave the widgets.
      if (sent !== "out") void setAppWidget(SITE, null);
      sent = "out";
      return;
    }
    warm(TAB_DATA);
    const id = setTimeout(() => {
      const me = keptAnswer<MeResponse>("/api/m/session/me");
      const events = keptAnswer<MyEventsResponse>("/api/m/session/events");
      if (!me || !events) return;
      const snapshot = widgetSnapshot({
        origin: SITE,
        site,
        colors: [hex("--fill-1", "#d38a6c"), hex("--fill-2", "#c47a5c")],
        now: new Date(),
        tz: siteZone(),
        status: (e) => mineStatus(e)?.label,
        me,
        events: events.events,
        profile: keptAnswer<MemberProfile>("/api/m/session/profile") ?? null,
        home: keptAnswer<HomeResponse>("/api/public/home") ?? null,
      });
      const json = JSON.stringify(snapshot);
      if (json === sent) return;
      sent = json;
      void setAppWidget(SITE, snapshot);
    }, 2500);
    return () => clearTimeout(id);
  }, [path, lang, site, state]);
  return null;
}
