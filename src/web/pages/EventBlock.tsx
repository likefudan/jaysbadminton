import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import type { Kind } from "../../shared/tournament";
import type { Buddy, MyRosterEntry } from "../../shared/types";
import { toLocal } from "../../shared/time";
import { deadlineText, mapLink } from "../events";
import { GroupEdge, GroupTag, groupLook } from "../groupMark";
import { KindTag } from "../KindTag";
import { t } from "../lang";
import { faceHue } from "../sport";
import { clock } from "../Stay";
import { WHO_PEEK, WhoFace } from "./Member";
import { md, weekday } from "./rally/common";
import { CourtLines } from "../CourtLines";
import { Tick } from "./Today";

const DAY_MS = 86_400_000;
const daysTo = (date: string, today: string) =>
  Math.round((Date.parse(`${date}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / DAY_MS);
/** 今天 / 明天, the weekday within a week, else the date. */
export function dayWord(date: string, today: string): string {
  const diff = daysTo(date, today);
  if (diff === 0) return t("今天");
  if (diff === 1) return t("明天");
  return diff > 1 && diff < 7 ? weekday(date) : md(date);
}

/** What the block shows of an event, as both a card of 今天 (HomeEvent) and an event's own page (MyEvent) have it. */
interface BlockEvent {
  date: string;
  startTime: string;
  endTime: string;
  location: string;
  address?: string;
  /** The picture of the streets around the address (venueMap.ts on the server); none until it is drawn. */
  map?: string;
  title: string;
  /** What a 比赛 is of. */
  kind?: Kind | null;
  headcount: number;
  /** While one can still sign up, and where there is a deadline. */
  deadlineAt?: string;
  buddies?: Buddy[];
}

/** The streets around the venue behind the block; court lines where there is no map. */
function Streets({ map, link }: { map?: string; link: boolean }) {
  const [failed, setFailed] = useState(false);
  if (!map || failed) return <CourtLines />;
  // Whole: the picture is the website's, and a path would be taken for the group's own (base.ts startBase).
  const src = new URL(map, location.origin).href;
  return (
    <>
      <img class="sp-map" src={src} alt="" width="525" height="375" onError={() => setFailed(true)} />
      {/* A tap around the pin is the way there: where the block is a link its onClick sees to it; else the
          address, a link itself, reaches up to here (events.css). */}
      {link && <span class="sp-map-go" data-map="" />}
    </>
  );
}

type Face = Pick<MyRosterEntry, "name" | "avatar"> & { friendOf?: string | null };
const Faces = ({ of }: { of: Face[] }) => (
  <span class="sp-faces" aria-hidden="true">
    {of.slice(0, WHO_PEEK).map((r, i) => (
      <span key={i} style={{ "--h": faceHue(r.friendOf ?? r.name) }}>
        <WhoFace r={r} />
      </span>
    ))}
  </span>
);

/**
 * An event as a large block: the one card of 今天, of 活动, of the event's own page and of a shared link (Ke Li 2026-12-30:
 * 「卡片本身应该和点进去的详情页的卡片是一样的」), in one's own look, the group as an edge and a tag of its
 * colour. The event's page has its rows of more under it. With `href` the whole block is a link.
 */
export function EventBlock(props: {
  e: BlockEvent;
  today: string;
  chip: { label: string; tick?: boolean; running?: boolean };
  /** The time zone, said where the event's is not this device's. */
  zone?: string;
  /** For the deadline's words; the site's own when left out. */
  timeZone?: string;
  group?: { name: string; color: string } | null;
  /** Who is on the list, for someone who may see it. */
  roster?: Face[] | null;
  signedUp: boolean;
  /** Of a 比赛 on its own page: how it is played, and how far it is. */
  facts?: string[];
  stage?: ComponentChildren;
  /** After the number of people. */
  more?: ComponentChildren;
  /** Icons in the top right corner. */
  corner?: ComponentChildren;
  /** The button at the bottom right. */
  end?: ComponentChildren;
  href?: string;
  onClick?: (ev: MouseEvent) => void;
}) {
  const { e, chip, group, href } = props;
  const address = e.address?.trim();
  const buddies = e.buddies ?? [];
  const day = dayWord(e.date, props.today);
  const till = e.deadlineAt && t("{time} 截止", { time: deadlineText(e.deadlineAt, props.timeZone) });
  // On a 比赛 what it is of stands beside the status, and the deadline goes to the line under its name.
  const facts = [...(props.facts ?? []), ...(e.kind && till ? [till] : [])];
  // How far a 比赛 is says how many are in it: with nothing else to stand beside it, the number is left out.
  const hasFoot = !props.stage || !!group || !!props.roster?.length || !!props.end;
  const inside = (
    <>
      {group && <GroupEdge />}
      <Streets key={e.map} map={e.map} link={!!href} />
      <span class="sp-poster-top">
        <span class={chip.running ? "sp-chip td-running" : "sp-chip"}>
          {chip.tick && <Tick />}
          <span>{chip.label}</span>
        </span>
        {e.kind ? <KindTag kind={e.kind} chip /> : till && <span class="sp-kicker">{till}</span>}
        {props.corner}
      </span>
      <span class="sp-poster-when">
        {day}
        <small>
          {/* The date beside 今天 or a weekday, the weekday beside a date. */}
          {day === md(e.date) ? weekday(e.date) : md(e.date)} {clock(e.startTime)}–{clock(e.endTime)}
          {props.zone}
        </small>
      </span>
      <span class="sp-poster-what">
        {e.title || e.location}
        {e.title && e.location && ` · ${e.location}`}
      </span>
      {/* One small line in a list, cut where it ends; whole on the event's page (Ke Li 2026-12-30). */}
      {address &&
        (href ? (
          <span class="sp-poster-where">{address}</span>
        ) : (
          <a class="sp-poster-where whole" href={mapLink(address)} target="_blank" rel="noreferrer">
            {address}
          </a>
        ))}
      {facts.length > 0 && <span class="sp-facts">{facts.join(" · ")}</span>}
      {/* 球友也来 (Ke Li 2026-12-30): their faces only until one has signed up; then the whole list's are here. */}
      {buddies.length > 0 && (
        <span class="sp-buddies">
          {!props.signedUp && <Faces of={buddies} />}
          <span>{t("{names} 也来", { names: buddies.map((b) => b.name).join(t("、")) })}</span>
        </span>
      )}
      {props.stage}
      {hasFoot && (
        <span class="sp-poster-foot">
          {group && <GroupTag name={group.name} />}
          {!!props.roster?.length && <Faces of={props.roster} />}
          <span class="sp-count">
            <b>{t("{n} 人", { n: e.headcount })}</b>
            {props.more}
          </span>
          {props.end}
        </span>
      )}
    </>
  );
  const look = groupLook(group?.color);
  return href ? (
    <a class="sp-poster rs-hero" style={look} href={href} rel="external" onClick={props.onClick}>
      {inside}
    </a>
  ) : (
    <div class="sp-poster rs-hero" style={look}>
      {inside}
    </div>
  );
}

/** The group's own day, for an event's page. */
export const dayAt = (timeZone: string) => toLocal(new Date(), timeZone).date;
