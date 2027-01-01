/**
 * What the website of all groups answers (`/api/groups/…`, src/worker/routes/groups.ts): Rally's pages
 * and 全站管理. One shape for each answer: the route is given it, and so is the page that asks, so a
 * field renamed on one side fails `npm run typecheck` on the other. A group's own answers are in types.ts.
 */
import type { Activity, AiMonth, Figures, Spent } from "./figures";
import type { AiPrices } from "./ai";
import type { PushKind } from "./pushKinds";
import type { Kind } from "./tournament";
import type { Buddy, NoticeSummary } from "./types";

/** A way in to an account. */
export type Way = "google" | "apple";
/** A role above the groups: the 超级管理员, a 网站管理员 ("admin"), a 审核员. */
export type ManageRole = "super" | "admin" | "reviewer" | null;

/** 建群申请, as its applicant and whoever reviews it see it. */
export interface GroupApplication {
  id: number;
  groupName: string;
  place: string;
  size: string;
  intro: string;
  status: "pending" | "approved" | "rejected";
  appliedAt: string;
  used: boolean;
  /** What the group will be, as the application said (those since 建群 is one step). */
  groupSlug?: string;
  theme?: string | null;
  approval?: boolean;
  username?: string | null;
  /** Where they play. */
  timeZone: string;
}
/** One's own application: with what whoever decided it wrote, and the group its approval made. */
export interface OwnApplication extends GroupApplication {
  note: string | null;
  decidedAt: string | null;
  made?: { slug: string; number: number; name: string };
}

/** GET /api/groups: who is signed in on the website of all groups, and what is theirs there. */
export interface RallyMe {
  email: string;
  /** The account's ways in, the one it was made with first (登录方式, SignIns.tsx). */
  ways: Way[];
  role: ManageRole;
  /** Whether Rally is at this address. */
  rally: boolean;
  /** Whether they run a group: with that, or a role, they have 管理. */
  manages: boolean;
  /** Their groups as the directory has them; never one they left. */
  groups: {
    slug: string;
    number: number;
    name: string;
    color: string;
    next: string | null;
    role: string;
    pending: boolean;
    stopped: boolean;
  }[];
  application: OwnApplication | null;
  /** Refused twice of late: from when they may apply again. */
  applyAfter: string | null;
  waiting: number;
}

/** An event on Rally's 今天 and 活动, as its group tells it. */
export interface HomeEvent {
  /** Its number in its group, for signing up from the card (an answer from before 2026-12-26 has none). */
  id?: number;
  code: string;
  date: string;
  startTime: string;
  endTime: string;
  location: string;
  /** The venue's street address (an answer from before 2026-12-29 has none). */
  address?: string;
  /** The picture of the streets around that address, a path of this website; none until it is drawn. */
  map?: string;
  title: string;
  /** What a 比赛 is of; an ordinary event (and an answer from before 2026-12-30) has none. */
  kind?: Kind;
  status: "open" | "closed";
  headcount: number;
  /** Until when one can sign up; none once closed, or with no deadline (nor before 2026-12-30). */
  deadlineAt?: string;
  /** 球友也来: up to three they often play with who are signed up (buddies.ts on the server). */
  buddies?: Buddy[];
  signedUp: boolean;
  /** The moment it starts and its group's time zone (a site from before 2026-12-24 says neither). */
  startAt?: string;
  timeZone?: string;
  /** 刚打完: over, and they played it a little while ago; here for 点赞 and 卡路里, not a coming event. */
  played?: true;
}
/** One of an account's groups, as the group itself knows them. */
export interface HomeGroup {
  name: string;
  color: string;
  /** Where the group is: below this website (/g/…), or a site of its own. */
  home: string;
  member: {
    name: string;
    pending: boolean;
    role: string;
    unpaidCents: number;
    /** One's own 昵称 and picture in this group; the picture is a path under the group's address or a whole address. */
    nickname?: string;
    avatar?: string | null;
    /** For 群主 and 管理员: how many people wait to be let in. */
    waiting?: number;
    /** 退群: they left this group, and it is here only for what they still owe or a list not settled. */
    left?: boolean;
  };
  events: HomeEvent[];
  /** 群通知 still on top, the newest first (none: no field). */
  notices?: NoticeSummary[];
}
/**
 * GET /api/groups/home (and Rally's /home.json, the app's own): `partial`: a group didn't answer in time,
 * so some may be missing; `more`: how many groups are not shown. `left` is the page's own: the groups
 * they left and still owe in, taken out of `groups` (rally/common.tsx).
 */
export interface HomeGroups {
  groups: HomeGroup[];
  left?: HomeGroup[];
  partial?: boolean;
  more?: number;
}

/** GET /api/groups/invite, POST /invite/new and /invite/revoke: a group's invite code of today. */
export interface GroupInvitation {
  code: string;
  endsOn: string;
  days: number;
  /** The group's Owner or an admin: may change the code. */
  manages: boolean;
  /** The website's own address, where these pages are open at another (a group's old one): the link names it. */
  at?: string;
}
/** POST /api/groups/invite/open: the group an invite code leads to. */
export interface InvitedGroup {
  name: string;
  color: string;
  members: number;
  /** The group looks at who joins: an application, not an entry. */
  review: boolean;
  /** Theirs already: in it, or waiting. */
  mine: { slug: string; pending: boolean } | null;
}
/** POST /api/groups/invite/join. */
export interface InviteJoined {
  slug: string;
  name: string;
  pending: boolean;
}

/** GET /api/groups/shared/:token: what an event's share link shows to anyone who has it. */
export interface SharedEventView {
  group: string;
  color: string;
  review: boolean;
  title: string;
  date: string;
  startTime: string;
  endTime: string;
  location: string;
  address: string;
  noFee: boolean;
  /** 比赛报名费 for each player; null for an ordinary event. */
  entryFeeCents: number | null;
  headcount: number;
  deadlineAt: string | null;
  signedIn: boolean;
  /** In the group already: the event's own page is theirs to open. */
  mine: { pending: boolean; page: string } | null;
}
/** POST /api/groups/shared/:token/join. */
export interface SharedJoined {
  state: "pending" | "member" | "signed";
  name: string;
  page?: string;
}

/** A group this account is a member of, and whether this browser or app gets its pushes. */
export interface PushGroup {
  slug: string;
  name: string;
  memberId: string;
  on: boolean;
  /** The kinds of push their role gets there, and which they want (pushKinds.ts). */
  kinds?: { id: PushKind; on: boolean }[];
}
/** POST /api/groups/push. */
export interface SitePush {
  publicKey: string;
  groups: PushGroup[];
  /** A group didn't answer: the list may not be whole. */
  partial?: boolean;
}
/** POST …/push/test, a group's and the website's: what became of the one push (push.ts pushTest). */
export interface PushTest {
  result: "sent" | "none" | "gone" | "refused" | "failed";
  status?: number;
}

/** GET /api/groups/logins: 登录方式; `can` says which of the phone's sheets this website takes. */
export interface SignInWays {
  ways: { provider: Way; email: string; first: boolean }[];
  can: Record<Way, boolean>;
}

/** GET /api/groups/address: what is wrong with a 群号 as typed, or null. */
export interface AddressCheck {
  problem: string | null;
}
/** POST /api/groups/create. */
export interface GroupMade {
  slug: string;
  name: string;
  number?: number;
}

/** GET /api/groups/manage: 管理's first page. */
export interface ManageHome {
  /** A 网站管理员 ("admin") sees what the 超级管理员 does, but for who is named and the record. */
  role: NonNullable<ManageRole>;
  rally: boolean;
  pending: number;
  oldest: string | null;
  /** New names of groups that wait for review. */
  renames: number;
  decided: number;
  groups: number;
  /** For who runs the website only. */
  stopped?: number;
  members?: number;
  reviewers?: number;
  admins?: number;
  flags?: { id: number; text: string; by: string; slug: string; name: string }[];
  active?: number;
  events?: number;
  /** This month's. */
  ai?: Spent;
  /** Groups whose AI cost shot up. */
  rising?: { slug: string; name: string }[];
  /** How many problems the last check of all groups found (管理 › 健康). */
  trouble?: number;
  /** Stopped for 90 days, their Owners reminded: only the 超级管理员 is told, who alone deletes. */
  deletable?: { slug: string; name: string; stoppedAt: string }[];
  /** The month's AI budget, and whether spending is near it (80%) or over. */
  budget?: { limit: number; level: "near" | "over" | null } | null;
}

/** GET /api/groups/ai: AI 用量 of the whole site. */
export interface SiteAiUse {
  months: AiMonth[];
  groups: ({ slug: string; name: string; color: string } & Spent)[];
  prices?: AiPrices;
}

/** One line of GET /api/groups/all, and of an application's `nearby`. */
export interface ListedGroup {
  slug: string;
  number?: number | null;
  name: string;
  color: string;
  place?: string | null;
  owner?: string | null;
  ownerEmail?: string | null;
  members: number;
  createdAt?: string;
  stopped?: boolean;
  activity: Activity;
  last: string | null;
  next: string | null;
  /** In the last 30 days. */
  events: number;
  venues: Figures["venues"];
  /** This month's cost, US$; null when no model it used has a price. */
  ai: number | null;
}

/** What is said about a group in 管理. */
export interface GroupNote {
  id: number;
  by: string;
  text: string;
  at: string;
  flagged: boolean;
  handled: boolean;
}
/** GET /api/groups/all/:slug: one group in 管理. */
export interface GroupDetail {
  role: NonNullable<ManageRole>;
  slug: string;
  number?: number | null;
  name: string;
  color: string;
  createdAt: string;
  owner: string | null;
  ownerEmail?: string | null;
  timeZone?: string;
  members: number;
  helpers: number;
  activity: Activity;
  /** Null until the group's own jobs have first sent them. */
  figures: Figures | null;
  /** Its AI cost shot up this month and nobody has said 知道了 yet (only for who runs the website). */
  rising?: boolean;
  application: { id: number; at: string; by: string | null } | null;
  stopped: {
    at: string;
    by: string | null;
    reason: string | null;
    /** The day it can be deleted from, the days until then, and whether it can be now. */
    end?: { on: string; daysLeft: number; ready: boolean } | null;
  } | null;
  notes: GroupNote[];
  /** Its own AI limit a day (0: off), or null as every group's, which is `siteCap`. */
  aiCap: number | null;
  siteCap: number;
  /** The address it had as a website of its own, and what is shown there (only for the 超级管理员). */
  oldAddress?: { host: string; mode: "on" | "me" | "off" };
}

/** GET /api/groups/devices: how many browsers of each kind opened the website lately. */
export interface DeviceCounts {
  days: number;
  total: number;
  /** `lost`: how many of the `n` never said that the app started, since the day that began to be counted. */
  kinds: { os: string; browser: string; version: string; n: number; lost: number }[];
}

/** One line of GET /api/groups/log: 操作记录 of the whole site. */
export interface SiteLogEntry {
  id: number;
  at: string;
  by: string;
  what: string;
  subject: string;
  detail: string | null;
}

/** One line of GET /api/groups/applications: an application that waits. */
export interface WaitingApplication extends GroupApplication {
  name: string;
  /** Their own: for someone else to decide. */
  mine: boolean;
}
/** One line of GET /api/groups/applications/decided. */
export interface DecidedApplication {
  id: number;
  groupName: string;
  status: "approved" | "rejected";
  name: string;
  decidedAt: string;
  decidedBy: string | null;
  note: string | null;
  slug: string | null;
}
/** GET /api/groups/applications/:id. */
export interface ApplicationDetail extends WaitingApplication {
  email?: string;
  decidedAt: string | null;
  decidedBy: string | null;
  note: string | null;
  /** The group it made, where it made one. */
  slug: string | null;
  number?: number | null;
  nearby: ListedGroup[];
  applicant: { since: string; joined: number; owns: number; before: number; refused: number };
}

/** One line of GET /api/groups/renames: a group's new name that waits. */
export interface WaitingRename {
  id: number;
  slug: string;
  number: number | null;
  oldName: string;
  newName: string;
  askedBy: string;
  askedAt: string;
  mine: boolean;
}

/** GET /api/groups/announce: how many Owners an announcement would reach, and those sent before. */
export interface Announcements {
  owners: number;
  none: string[];
  past: { id: number; at: string; subject: string; text: string | null; listed: number }[];
}
/** One line of GET /api/groups/announce/:id: who it went to, and whether the email went out. */
export interface AnnouncedTo {
  email: string;
  groups: string;
  result: "sent" | "failed" | "unknown" | "none";
}
/** POST /api/groups/announce. */
export interface AnnounceSent {
  to: number;
  sent: number;
  /** Owners with no address to write to. */
  none: number;
}

/** One line of GET /api/groups/reviewers: a 网站管理员 or 审核员, with what each has decided so far. */
export interface Reviewer {
  email: string;
  role: "reviewer" | "admin";
  name: string;
  decided: number;
}

/** POST /api/groups/all/:slug/owner: the group's Owner now, by name. */
export interface OwnerChanged {
  owner: string;
}
