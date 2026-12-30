import type { GroupTagId } from "../../../../shared/groupTags";
import type { ComponentChildren } from "preact";
import type { AiDaily, AiPicks, AiUse } from "../../../../shared/ai";
import type { QueueAccountsView } from "../../../../shared/courtQueue";
import type { Greeting, Glass, AppNames } from "../../../../shared/rules";
import type { Loaded } from "../../../hooks";
import { t } from "../../../i18n";
import { SubBar } from "../../../SubBar";

/** A second-level page under 设置: the way back and its name. */
export function SubPage(props: { title: string; back: () => void; backLabel?: string; children: ComponentChildren }) {
  return (
    <>
      <SubBar back={props.back} label={props.backLabel ?? t("设置")} title={props.title} />
      {props.children}
    </>
  );
}

/** A checklist step's state: undefined while loading; a status that failed to load counts as not done. */
export function done<T, R>(loaded: Loaded<T>, test: (data: T) => R): R | false | undefined {
  if (loaded.state === "ok") return test(loaded.data);
  return loaded.state === "error" ? false : undefined;
}

export interface GeneralSettings {
  siteTitle: string;
  /** In a group on the website of all groups a new name is reviewed; the one that waits, if any. */
  titleReviewed?: boolean;
  titleWaiting?: string | null;
  /** There: its 群号 and its number, which never change. */
  group?: { slug: string; number: number | null } | null;
  /** The zone the group's dates and clock times are in, and whether its Owner can give it another. */
  timeZone?: string;
  timeZoneChanges?: boolean;
  timeZoneMine?: boolean;
  /** For the admin the Owner has asked to take the group over: who asks, and until when. */
  ownerOffer?: { from: string; until: string } | null;
  glass: Glass;
  /** The colour of the group's mark on event cards: the Owner's pick (null: the one in turn), in a group of the website of all groups. */
  tag?: GroupTagId | null;
  tagInTurn?: GroupTagId;
  greeting: Greeting;
  appNames: AppNames;
  publicBoards: number;
  autoJoin: boolean;
  autoJoinCap: number;
  /** 邀请码有效期: 1, 3 or 7 days. */
  inviteDays: number;
  /** 成员可以把活动分享到群外. */
  shareOut: boolean;
  /** 退群: someone who left owing nothing is deleted after so many days. */
  leaveDays: number;
  friendCap: number;
  pastEventDays: number;
  calorieReadDays: number;
  likes: { hours: number; pct: number };
  idleAlertPct: number;
  queueAccountsView: QueueAccountsView;
  queueAlways: boolean;
  scoresOn: boolean;
  pointsOn?: boolean;
  /** 活动地图; not there where the website has no maps to give. */
  venueMaps?: boolean;
  calorieShortcut: { url: string; version: number };
  ai: Record<AiUse, AiPicks>;
  aiDaily: AiDaily;
  aiCentral?: boolean;
  venmoUsername: string;
  venmoEmail: string;
  zelleAccount: string;
}
