import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import type { Kind } from "../../shared/tournament";
import type { Buddy, MyRosterEntry } from "../../shared/types";
import { toLocal } from "../../shared/time";
import { deadlineText, mapLink } from "../events";
import { GroupTag, groupLook } from "../groupMark";
import { KindTag } from "../KindTag";
import { dayAhead, t } from "../lang";
import { faceHue } from "../sport";
import { clock } from "../Stay";
import { WhoFace } from "./Member";
import { md, weekday } from "./rally/common";
import { FlatCourt } from "../CourtLines";
import { Tick } from "./Today";

const DAY_MS = 86_400_000;
const daysTo = (date: string, today: string) =>
  Math.round((Date.parse(`${date}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / DAY_MS);
/** 今天 / 明天, else the date. */
function dayWord(date: string, today: string): string {
  const diff = daysTo(date, today);
  if (diff === 0) return t("今天");
  if (diff === 1) return t("明天");
  return dayAhead(date, today);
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

/** The top of the block: the town around the venue, or a court from above where there is no map. */
function Picture({ map, link }: { map?: string; link: boolean }) {
  const [failed, setFailed] = useState(false);
  if (!map || failed) return <FlatCourt />;
  // Whole: the picture is the website's, and a path would be taken for the group's own (base.ts startBase).
  const src = new URL(map, location.origin).href;
  return (
    <>
      <img class="sp-map" src={src} alt="" width="300" height="200" onError={() => setFailed(true)} />
      {/* The map is OpenStreetMap's, whose licence asks that it says so. */}
      <small class="rs-credit">© OpenStreetMap</small>
      {/* A tap around the pin is the way there: where the block is a link its onClick sees to it; else the
          address, a link itself, reaches up to here (events.css). */}
      {link && <span class="sp-map-go" data-map="" />}
    </>
  );
}

type Face = Pick<MyRosterEntry, "name" | "avatar"> & { friendOf?: string | null };
/** Faces beside the number of people; 谁会来 on the event's page has them all. */
const FACES = 3;
const Faces = ({ of }: { of: Face[] }) => (
  <span class="sp-faces" aria-hidden="true">
    {of.slice(0, FACES).map((r, i) => (
      <span key={i} style={{ "--h": faceHue(r.friendOf ?? r.name) }}>
        <WhoFace r={r} />
      </span>
    ))}
  </span>
);

/**
 * An event as a large block: the one card of 今天, of 活动, of the event's own page and of a shared link (Ke Li 2026-12-30:
 * 「卡片本身应该和点进去的详情页的卡片是一样的」), in one's own look, the group as a tag of its colour. The map
 * stands over the words and never behind them (Ke Li 2026-12-30: 「地图在上，字在下」). The event's page has its
 * rows of more under it. With `href` the whole block is a link.
 */
export function EventBlock(props: {
  e: BlockEvent;
  today: string;
  /** None where 报名 beside the block (Member.tsx) says it. */
  chip?: { label: string; tick?: boolean; running?: boolean };
  /** The time zone, said where the event's is not this device's. */
  zone?: string;
  /** For the deadline's words; the site's own when left out. */
  timeZone?: string;
  group?: { name: string; color: string } | null;
  /** Who is on the list, for someone who may see it. */
  roster?: Face[] | null;
  /** Of a 比赛 on its own page: how it is played, and how far it is. */
  facts?: string[];
  stage?: ComponentChildren;
  /** After the number of people. */
  more?: ComponentChildren;
  /** Icons in the top right corner. */
  corner?: ComponentChildren;
  /** The button at the bottom right: a quiet one. */
  end?: ComponentChildren;
  /** 报名, the one bright button, a row of its own; it says that sign-up is open, so the chip needn't. */
  signUp?: ComponentChildren;
  /** The only event on the page: its map has the room. */
  tall?: boolean;
  href?: string;
  onClick?: (ev: MouseEvent) => void;
}) {
  const { e, chip, group, href } = props;
  const address = e.address?.trim();
  const buddies = e.buddies ?? [];
  const day = dayWord(e.date, props.today);
  const near = [0, 1].includes(daysTo(e.date, props.today));
  const till = e.deadlineAt && t("{time} 截止", { time: deadlineText(e.deadlineAt, props.timeZone) });
  // How far a 比赛 is says how many are in it: with nothing else to stand beside it, the number is left out.
  const hasFoot = !props.stage || !!group || !!props.roster?.length || !!props.end;
  const facts = [...(props.facts ?? []), ...(!hasFoot && till ? [till] : [])];
  // 球友也来 (Ke Li 2026-12-30): two of them by name, or one beside a button, and how many there are in all.
  const named = buddies.slice(0, props.end ? 1 : 2);
  const names = named.map((b) => b.name).join(t("、"));
  // Where the row is short the names are cut and never the number: both languages have the names first.
  const count =
    named.length === 0
      ? t("{n} 人", { n: e.headcount })
      : e.headcount > named.length
        ? t("{names} 等 {n} 人", { names: "", n: e.headcount })
        : t("{names} 也来", { names: "" });
  const faces = props.roster?.length ? props.roster : buddies;
  const inside = (
    <>
      <span class="rs-pic">
        <Picture key={e.map} map={e.map} link={!!href} />
        <span class="sp-poster-top">
          {group && <GroupTag name={group.name} />}
          {chip && (chip.running || !props.signUp) && (
            <span class={chip.running ? "sp-chip td-running" : "sp-chip"}>
              {chip.tick && <Tick />}
              <span>{chip.label}</span>
            </span>
          )}
          {e.kind && <KindTag kind={e.kind} chip />}
          {props.corner}
        </span>
      </span>
      <span class="rs-body">
        <span class="sp-poster-when">
          {day}
          <small>
            {/* The date beside 今天 or 明天, the weekday beside a date. */}
            {near ? md(e.date) : weekday(e.date)} {clock(e.startTime)}–{clock(e.endTime)}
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
        {props.stage}
        {hasFoot && (
          <span class={props.signUp ? "sp-poster-foot wide" : "sp-poster-foot"}>
            {faces.length > 0 && <Faces of={faces} />}
            <span class="sp-count">
              <b>
                {names && <span class="rs-names">{names}</span>}
                <span class="rs-n">
                  {count}
                  {props.more}
                </span>
              </b>
              {till && <span class="sp-kicker">{till}</span>}
            </span>
            {props.end}
          </span>
        )}
        {props.signUp && <span class="rs-signup-row">{props.signUp}</span>}
      </span>
    </>
  );
  const look = groupLook(group?.color);
  const cls = props.tall && e.map ? "sp-poster rs-hero tall" : "sp-poster rs-hero";
  return href ? (
    <a class={cls} style={look} href={href} rel="external" onClick={props.onClick}>
      {inside}
    </a>
  ) : (
    <div class={cls} style={look}>
      {inside}
    </div>
  );
}

/** The group's own day, for an event's page. */
export const dayAt = (timeZone: string) => toLocal(new Date(), timeZone).date;
