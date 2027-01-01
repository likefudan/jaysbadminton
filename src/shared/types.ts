import type { GroupTitle } from "./likeTitles";
import type { AppNames, Greeting } from "./rules";
import type { AiDaily, AiPicks, AiUse, PhotoUsage } from "./ai";
import type { QueueAccountsView, QueueInfo } from "./courtQueue";
import type { GroupTagId } from "./groupTags";
import type { MilestoneKey } from "./milestones";
import type { Ended, Format, Game, Kind, Scoring, Standing } from "./tournament";
import type { CourtMapOld, CourtMapPastVenue, CourtMapVenue } from "./courtMap";
import type { PushKind } from "./pushKinds";
import type { Figures } from "./figures";
import type { LotteryRecord, LotteryView } from "./lottery";
export type MemberStatus = "pending" | "active" | "inactive";

/**
 * The answer of /api/auth/session: who is signed in on this browser. Written here once, for the server
 * that answers (googleAuth.ts sessionInfo) and every page that asks.
 */
export interface Session {
  /** Whether the website has Google sign-in at all. */
  enabled: boolean;
  signedIn: boolean;
  email: string | null;
  picture: string | null;
  /** They are a member of this group (not one who still waits). */
  hasMember: boolean;
  pending: boolean;
  emailNotificationsEnabled?: boolean;
  /** What the admin pages let them do. */
  role: "owner" | "admin" | "organizer" | "member";
  /** Whether the 组织者 feature is on. */
  organizers: boolean;
  developer?: boolean;
  /** Signed in with an Apple ID in the iPhone app that no member holds (yet). */
  apple?: boolean;
  /** A Google sign-in that knows no picture: the page asks Google for it once (askPicture.ts). */
  askPicture?: boolean;
  /** To the Owner and admins of a stopped group: why. */
  stopReason?: string;
  /** To the Owner of a group under /g/: whether it has a 安全 PIN. */
  pin?: "none" | "set";
  /** To whoever lets people in: how many wait. */
  waiting?: number;
}

export interface MemberSummary {
  id: string;
  username: string;
  wechatNickname: string;
  status: MemberStatus;
  isOwner: boolean;
  requestedAt: string;
  approvedAt: string | null;
  deletedAt: string | null;
  /** The Google account a member signs in with, if any (shown so the admin knows who applied). */
  googleEmail: string | null;
  /** The email they registered with or entered in 个人信息. */
  email?: string | null;
  /** 给群主的留言, written with the application; "" when none. */
  applicationMessage?: string;
  approvalEmailStatus?: string | null;
  /** The admin's own name for this person, to tell people apart (never shown to members). */
  adminNote: string;
  /** Still owed across all bills (only filled in for the admin's member list). */
  owingCents: number;
  /** 退群: when they left of their own accord (they are 已停用 from then on); null for anyone else. */
  leftAt?: string | null;
  /** They asked to come back, and the group reviews who joins: 恢复 lets them. */
  rejoinAskedAt?: string | null;
  /** A current 组织者 (only on the admin member list, and only while the feature is on). */
  isOrganizer?: boolean;
  /** A current 管理员 (likewise). */
  isAdmin?: boolean;
}

/** One row of the 组织者 block on the members page. */
export interface OrganizerInfo {
  id: string;
  username: string;
  /** 管理员 or 组织者: both run events and take payments into their own account. */
  role: "admin" | "organizer";
  /** 任命时间. */
  since: string | null;
  /** Venmo username and notification email both filled in (Finalize needs them). */
  paymentReady: boolean;
  /** The last Venmo email for their account: forwarding works (filled in from card 8). */
  lastVenmoEmailAt: string | null;
  /** Bills paying into their account out for days with no Venmo email for it: forwarding may be broken. */
  quietBills: number;
  telegram: boolean;
  /** Events they run that are not archived yet. */
  events: number;
}

export interface OrganizersBlock {
  /** May appoint, revoke and transfer (the Owner); organizers see the block read-only. */
  canManage: boolean;
  list: OrganizerInfo[];
  /** 历史收款人: revoked, but members still pay into their account for this many events. */
  former: { id: string; username: string; collecting: number }[];
}

/** What revoking an organizer does to one of their events that is not archived. */
export interface RevokeImpact {
  id: number;
  code: string;
  date: string;
  title: string;
  status: EventStatus;
  /**
   * to_owner: manager and payee go to the Owner; payee_stays: the Owner runs it, money still goes
   * to them; manager_only: only who runs it changes; payee_only: someone else runs it already and
   * nothing changes, but members still pay them; payee_to_owner: before Finalize, only the payee
   * was theirs and it goes to the Owner.
   */
  outcome: "to_owner" | "payee_stays" | "manager_only" | "payee_only" | "payee_to_owner";
}

export interface MembersResponse {
  pending: MemberSummary[];
  active: MemberSummary[];
  inactive: MemberSummary[]; // 已停用: can pay, cannot sign up; with leftAt, 已退群
  /** 退群: someone who left owing nothing is deleted after so many days. */
  leaveDays?: number;
  deleted: MemberSummary[]; // 已删除: link gone, history kept
  /** Null while the 组织者 feature is off. */
  organizers: OrganizersBlock | null;
  /** Who is looking: the pages show an organizer only what they may do. */
  viewer: AdminViewer;
}

/** The person on the admin pages: the Owner, or an admin or organizer signed in with Google. */
export interface AdminViewer {
  /** Null only for the Owner before their member record exists. */
  id: string | null;
  role: "owner" | "admin" | "organizer";
  /** What they may do (ROLE_CAPABILITIES): pages check these rather than the role. */
  caps: Capability[];
}

/** What a role may do; see ROLE_CAPABILITIES in src/worker/organizers.ts. */
export type Capability = "owner" | "data" | "group" | "events.create" | "event" | "payee" | "members.read" | "self";

export type ApprovalEmailStatus = "not_needed" | "not_configured" | "sent" | "failed";
export interface ApproveResponse {
  emailStatus: ApprovalEmailStatus;
}

/** One event on the 个人信息 activity map (the member's own sign-up, not friends). */
export interface ActivityDay {
  date: string; // the group's YYYY-MM-DD
  code: string;
  title: string;
  location: string;
  /** done = came, absent = signed up but marked absent, upcoming = not happened yet. */
  status: "done" | "absent" | "upcoming";
}

/** 出勤统计 window: the last 30 or 90 days, this calendar year, or everything. */
export type AttendanceWindow = "30" | "90" | "year" | "all";

/** One member's 出勤 numbers for a window (worker/attendance.ts). */
export interface AttendanceStat {
  id: string;
  /** Events they came to (their own sign-up, not marked absent). */
  attended: number;
  /** Events held in the window since they joined (started, not cancelled). */
  held: number;
  /** Signed up but marked absent. */
  noShows: number;
  /** The last event they came to (any time), the group's "YYYY-MM-DD". */
  lastDate: string | null;
  daysSince: number | null;
  /** Days since they joined. */
  joinedDays: number;
  /** Times they came in each of the last 12 weeks, oldest first; null before they joined. */
  weeks: (number | null)[];
}

export interface MemberAttendanceResponse {
  window: AttendanceWindow;
  /** The window's first day, null for 全部. */
  from: string | null;
  /** Events held in the window. */
  held: number;
  members: AttendanceStat[];
  thresholds: { active: number; quiet: number };
}

export interface AttendanceDetail extends AttendanceStat {
  window: AttendanceWindow;
  /** The group's "YYYY-MM-DD". */
  joined: string;
}

export interface MemberProfile {
  id: string;
  username: string;
  wechatNickname: string;
  /** The member's own contact email, else their Google account's; null when neither. */
  email: string | null;
  emailFromGoogle: boolean;
  /** When they were let in (approval time; sign-up time for the Owner and older records). */
  joinedAt: string;
  activity: ActivityDay[];
  /** Only in the admin's view. */
  adminNote?: string;
}

export interface MeResponse {
  id: string;
  username: string;
  wechatNickname: string;
  isOwner: boolean;
  /** Signed in with Google as the Owner or an organizer: the page offers 管理页. */
  canAdmin: boolean;
  /** False for a disabled member: the page only shows bills. */
  active: boolean;
  /** 退群: they left of their own accord, and may ask to come back; `rejoinAsked` once they have. */
  left?: boolean;
  rejoinAsked?: boolean;
  /** 头像: the URL to show (null: the empty one), where it comes from, and whether Google has one. */
  avatar: string | null;
  avatarMode: AvatarMode;
  googlePicture: boolean;
  /** 「你好，名字」 at the top of 我的活动, as the Owner or an admin set it. */
  greeting: Greeting;
}

/** What 退群 would do, for the page that asks before it. */
export interface LeavePreview {
  /** Why they can't leave now (the Owner, or an event they run isn't settled), or null. */
  refused: string | null;
  /** Events still open that they come off, with whoever they brought. */
  cancels: { date: string; title: string }[];
  /** Events past their deadline or not paid up: they stay on these, and a bill may still come. */
  stays: { date: string; title: string }[];
  owingCents: number;
  /** With nothing owed, they are deleted after so many days. */
  days: number;
  /** An organizer or admin: leaving gives that up too. */
  staff: boolean;
}

/** 头像: their own photo, their Google account's picture (the default), or none. */
export type AvatarMode = "own" | "google" | "none";
/** What a group answers when a photo was set as one's 头像: where it is loaded from. */
export interface AvatarSet {
  avatar: string | null;
}

export type EventStatus = "open" | "closed" | "finalized" | "settled" | "cancelled";

export interface EventSummary {
  id: number;
  code: string;
  date: string; // the group's YYYY-MM-DD
  startTime: string; // the group's HH:MM
  endTime: string;
  location: string; // venue name
  address: string; // street address, may be empty for older events
  notes?: string; // optional multiline activity notes
  queueRoundMin: number | null; // 球场排队: minutes per round, null when off
  /** 无需收款: everyone pays the venue themselves; no fees, bills or payments. */
  noFee: boolean;
  /** 结算期限 passed without a Finalize: archived with nothing billed (已结束（未结算）). */
  unsettled: boolean;
  title: string; // optional, e.g. "HappyTuesday 比赛"; "" when not set
  deadlineAt: string; // UTC ISO; the end time when noDeadline
  noDeadline: boolean; // 报名截止时间 off: sign-up stays open until the event ends (shown without a deadline)
  /** 比赛: 男单 … 混双 and how a match is scored; both null for an ordinary event. */
  kind: Kind | null;
  scoring: Scoring | null;
  /** 比赛报名费 for each player, set beforehand; null for an ordinary event. */
  entryFeeCents: number | null;
  status: EventStatus;
  headcount: number; // members + friends
}

/** The admin event list: each event with who runs it (the Owner filters by it). */
export interface AdminEventSummary extends EventSummary {
  manager: { id: string | null; name: string };
}

export interface RosterEntry {
  id: number;
  memberId: string;
  memberName: string;
  friendIndex: number; // 0 = the member
  name: string; // display name; friends without a name show as "<member>的朋友<n>"
  attended: boolean;
  addedByOwner: boolean;
  /** 带群友: the member paying for this one (who brought them); null when they pay for themselves. */
  paidBy: string | null;
  paidByName: string | null;
  /** 在场时间: when they arrive and leave (the group's HH:MM), null when not given; friends have their member's. */
  arrive: string | null;
  leave: string | null;
}

/** 预定场地: court numbers at the hall run 1–99 (Ke Li); a dozen is more than any event books. */
export const BOOKED_COURT_MAX = 99;
export const BOOKED_COURTS_MAX = 12;

export interface EventDetail extends EventSummary {
  /** 预定场地: the hall's court numbers booked for it, in order; empty until someone sets them. */
  courts: number[];
  roster: RosterEntry[];
  dunningStopped: boolean;
  /** 从数据库永久删除 is offered: the event is archived (all paid) or cancelled. */
  deletable: boolean;
  /** 恢复活动 is offered: cancelled, and (when it collects money) not yet past its 结算期限. */
  restorable: boolean;
  /** 收款人: walk-ins can be hung under them (their bill pays itself). */
  payee: { id: string | null; name: string; isMe: boolean };
  /** 负责人: who runs it, by name (the Owner's included). */
  manager: { id: string | null; name: string; isMe: boolean };
  /** 拍照登记用量: photos read, tokens and an estimated price; null when no photo was sent. */
  photoUsage: PhotoUsage | null;
  /** 系统: per kind of system, how often the event was opened, showed, and was signed up for; null with no number yet. */
  devices: EventDevices | null;
  /** 无需收款: when it ends by itself (an hour after its end time), UTC ISO. */
  autoEndAt: string;
  /** 报名截止时间: minutes before the start, as last set (also kept while it is off, for the edit form). */
  deadlineOffsetMin: number;
}

/** An event's 「系统」 card (src/worker/eventDevices.ts): totals per kind of system, of nobody in particular. */
export type EventDevices = {
  os: "ios" | "android" | "desktop" | "other";
  opened: number;
  shown: number;
  signed: number;
}[];

/** 操作记录: one change to an event, newest first on the admin page. */
export interface AuditEntry {
  id: number;
  at: string;
  /** Who did it, by name (the Owner's included), or 系统 (auto-matching and archiving). */
  actor: string;
  action: string;
  detail: string;
}

/**
 * 选群友: a member who could be brought to an event. free: not on it; mine: brought by the viewer
 * already; on: on it themselves; brought: brought by someone else (`by`).
 */
export interface GuestChoice {
  id: string;
  name: string;
  state: "free" | "mine" | "on" | "brought";
  by: string | null;
}

export interface MyEvent extends EventSummary {
  /** null when not signed up; otherwise the names entered for each friend ("" = unnamed). */
  myFriends: string[] | null;
  /** 带群友: the group members they bring and pay for (count as friends towards the cap). */
  myGuests: { id: string; name: string }[];
  /**
   * Brought by another member who pays for them (带群友): who, whether that person's bill is out,
   * and whether it's paid. They are on the list (selfSignedUp) but have no bill of their own.
   */
  broughtBy: { name: string; billed: boolean; paid: boolean } | null;
  /** On the list themselves; false with myFriends set when the Owner hung friends under them without them. */
  selfSignedUp: boolean;
  canEdit: boolean;
  /** How many friends they may bring to this event (more for the person running it). */
  friendCap: number;
  /** 组织：the organizer running it; null when the Owner does (members see no name then, as before) or the viewer does. */
  organizer: string | null;
  /** The viewer runs it themselves (as the Owner or its organizer); only while the 组织者 feature is on. */
  runByMe: boolean;
  /** The streets around the venue (venueMap.ts) and 球友也来, on the event's own answer alone. */
  map?: string;
  buddies?: Buddy[];
  /** Who runs it, by name (the Owner's name on theirs): whom to contact about the event. */
  managerName: string;
  /** The Owner by name, who may also change any event's list from the admin page. */
  ownerName: string;
  /** Present once the event is finalized and the member owes something. */
  payment: MyPayment | null;
  /** 在场时间 they gave when signing up (both null when not given or not signed up). */
  myStay: { arrive: string | null; leave: string | null };
  /** Everyone signed up, friends right after the member who brought them; only for members who signed up themselves. */
  roster: MyRosterEntry[] | null;
  /** 球场排队: shared hall accounts and courts; only for players on the event while it is on. */
  queue: QueueInfo | null;
  /** 预定场地: the courts booked for it, for players on it and whoever runs it; empty otherwise or until set. */
  courts: number[];
  /** Their own 卡路里 for it from iPhone 「健康」; null until read. */
  kcal: number | null;
  /** 读取 is offered: they signed up themselves and it started less than 30 days ago. */
  kcalOpen: boolean;
  /** 读取 is offered but their Shortcut is older than the one the install link gives. */
  kcalUpdate: boolean;
  /** The Shortcut's iCloud link from 设置, while 读取 is offered; empty otherwise. */
  kcalInstall: string;
  /**
   * 刚打完: they played it and it ended a little while ago (while 点赞 is open, at least a day), so
   * it shows on top with 点赞 and 卡路里 at hand, paid or not; not once they put it away themselves (收起).
   */
  justPlayed: boolean;
  /** 点赞: once it is over, for members who played themselves; null otherwise. */
  likes: LikeSummary | null;
  /** 比分: once it starts, for members on the list themselves; null otherwise or when there is nothing to show. */
  scores: ScoreSummary | null;
  /** 比赛: its sides, table and matches; null for an ordinary event. */
  tournament: Tournament | null;
}

/** One side of a 比赛: a player, or two in doubles. */
export interface TSide {
  id: number;
  names: string[];
  /** Their 头像 in the order of `names`, null where there is none (an answer from before 2026-12-30 has none at all). */
  faces?: (string | null)[];
  /** The viewer plays in it, or brought the friend who does. */
  mine: boolean;
}

export interface TMatch {
  id: number;
  /** The two sides' ids; in a knockout null while who gets there is open, and BYE (-1) for 轮空. */
  a: number | null;
  b: number | null;
  /** Each game, side a's points first; null until someone records it. */
  games: Game[] | null;
  winner: 0 | 1 | null;
  /** The losing side didn't come (wo) or retired (ret); null when it was played to the end. */
  ended: Ended | null;
  /** pending: recorded, waiting for the other side. */
  state: "open" | "pending" | "done";
  canRecord: boolean;
  canConfirm: boolean;
  mine: boolean;
}

/** 比赛 (Ke Li 2026-12-30) as one member sees it. */
export interface Tournament {
  kind: Kind;
  scoring: Scoring;
  /** Set by the draw. */
  format: Format | null;
  drawn: boolean;
  /** How many sides; before the draw, players still without a partner counted two by two. */
  count: number;
  /** Empty for those neither on the event nor running it, as are the ones below. */
  sides: TSide[];
  /** Before the draw, in doubles: who has no partner yet. */
  waiting: string[];
  /** 确认名单: whoever runs it settled who plays, and nobody came or went since. */
  confirmed: boolean;
  /** Whoever runs it can confirm the list now. */
  canConfirm: boolean;
  /** An odd one without a partner, who would come off the list then; only for whoever runs it. */
  leftOut: string | null;
  /** Each group's sides by their place, `side` being a side's id; the round robin is one group. */
  tables: Standing[][];
  /** The groups' (or the round robin's) matches by round. */
  rounds: TMatch[][];
  /** The knockout by round, the final last; empty when the format has none. */
  knockout: TMatch[][];
  /** 安慰赛 by round, for those who lost their first match; empty when the format has none. */
  consolation: TMatch[][];
  /** The champion's and the runner-up's side ids, once decided. */
  podium: [number, number] | null;
  /** Before the draw: the viewer's partner; id null for a friend by name. */
  myPartner: { id: string | null; name: string } | null;
  canDraw: boolean;
  canRedraw: boolean;
  /** The viewer runs it: records and corrects scores without the other side. */
  manages: boolean;
  /** Several scores can be read from a sheet at once (AI), for whoever runs it. */
  ai?: boolean;
}

/** One player in a recorded match: a member, or a 路人 (id null, name maybe empty). */
export interface MatchPlayer {
  id: string | null;
  name: string;
  /** A member's answer: null waiting, ok confirmed, no said the score is wrong. Always null for 路人. */
  answer: "ok" | "no" | null;
  /** It is the viewer. */
  me: boolean;
}

/**
 * pending: waiting for members on court to confirm; confirmed: all of them did (only these count);
 * rejected: one said the score is wrong; expired: not all confirmed within SCORE_DAYS.
 */
export type MatchStatus = "pending" | "confirmed" | "rejected" | "expired";

/** 比分 (Ke Li 2026-11-21): a match recorded at an event. */
export interface Match {
  id: number;
  doubles: boolean;
  /** Each game, side 0's points first. */
  games: [number, number][];
  /** Side 0 is the recorder's. */
  sides: [MatchPlayer[], MatchPlayer[]];
  status: MatchStatus;
  recorder: string;
  /** The viewer recorded it (may delete it until it is confirmed). */
  mine: boolean;
  /** The viewer is on court and still has to answer. */
  toAnswer: boolean;
  createdAt: string;
}

/** 比分 on an event card. */
export interface ScoreSummary {
  /** They may record a match now (they played; from the start until SCORE_DAYS after the end). */
  open: boolean;
  /** Confirmed matches, plus the viewer's own ones in any state; oldest first. */
  matches: Match[];
  /** 说一句 and 拍计分纸 are offered. */
  ai?: boolean;
}

/** AI 记比分: a player as read; id null for a 路人. `said` is what stood there, to ask by when unsure. */
export interface ReadSeat {
  id: string | null;
  name: string;
  said: string;
  unsure: boolean;
}

/** One match as read, the recorder's side first. An empty seat or no games: it wasn't said. */
export interface ReadMatch {
  doubles: boolean;
  partner: ReadSeat | null;
  opponents: (ReadSeat | null)[];
  games: [number, number][];
  /** Which games to check, by index. */
  unsure: number[];
}

/** A 比赛's score sheet as read: the draw's matches with their games, side a's points first. */
export interface ReadSheet {
  matches: { id: number; games: [number, number][]; unsure: number[] }[];
  /** How many more were on it: already recorded, or no match of this draw. */
  left: number;
}

/** Who can be picked for a match: everyone else who played. */
export interface ScorePeople {
  people: { id: string; name: string; avatar: string | null }[];
}

/** 点赞 on an event card (Ke Li 2026-11-11). Anonymous: only how many, never who. */
export interface LikeSummary {
  /** They may still give or take back likes (the first hours after it ends, as 设置 says). */
  open: boolean;
  /** How many they may give here: a share of the people who played (likeCap); 0 once closed. */
  max: number;
  /** How many they gave. */
  given: number;
  /** How many they got. */
  received: number;
  /**
   * The 称号 that came with them, the most given first; empty for none. A stopped one that was given still
   * shows. (Named `titles` with ours alone until a group could have its own: a page loaded before then
   * finds none here and draws none.)
   */
  got: (GroupTitle & { n: number })[];
}

/** 点赞 panel: everyone else who played, and whom they liked. */
export interface EventLikes extends LikeSummary {
  /** How many hours after the end likes may be given. */
  hours: number;
  /** The 称号 their like of this person carries (ids). */
  people: { id: string; name: string; avatar: string | null; liked: boolean; has: string[] }[];
  /** The group's 称号, the stopped ones too (one given before it was stopped still shows, and can be taken off). */
  titleList: GroupTitle[];
  /** How many a like may carry. */
  titleMax: number;
}

/** 读取卡路里: what the page hands the Shortcut. upload takes the number once, within 15 minutes. */
export interface CalorieStart {
  /** The group's wall-clock "YYYY-MM-DD HH:mm" (Get Dates from Input reads it with the time); start includes the warm-up. */
  start: string;
  end: string;
  upload: string;
}

/** 我的卡路里 on 个人信息. */
export interface MyCalories {
  year: number;
  yearKcal: number;
  yearCount: number;
  /** On the 卡路里榜. */
  board: boolean;
  /** Every event read, newest first. */
  events: { id: number; code: string; date: string; title: string; location: string; kcal: number }[];
  /** 个人信息 → 卡路里快捷指令: the install link (empty when none is set), and whether theirs is an older version. */
  shortcut: { url: string; outdated: boolean };
}

/** 我的活动: current and open events in full, newest first, and the paid-up past ones in brief. */
export interface MyEventsResponse {
  events: MyEvent[];
  history: MyHistoryEvent[];
  friendCap: number;
}

/** One event on its own page (/e/:code); null when it isn't on 我的活动 (not theirs and not open). */
export interface MyEventResponse {
  event: MyEvent | null;
}

/** 历史活动: an event that is over and paid up. */
export interface MyHistoryEvent {
  id: number;
  code: string;
  date: string;
  title: string;
  location: string;
  /** Their bill (friends included); null when they were not billed. */
  amountCents: number | null;
  attended: boolean;
  friends: number;
  /** Brought by this member, who paid for them (带群友); null otherwise. */
  paidBy: string | null;
  kcal: number | null;
  /** 点赞 they got there. */
  likes: number;
  /** They played and may still give likes (on the event's own page). */
  likeOpen: boolean;
  /** 无需收款: nothing was billed because everyone paid the venue themselves. */
  noFee: boolean;
  /** Archived after its 结算期限 with nothing billed. */
  unsettled: boolean;
}

/** 球友也来: someone the member often plays with who is signed up for a coming event. */
export interface Buddy {
  name: string;
  avatar: string | null;
}

export interface MyRosterEntry {
  name: string;
  /** 头像: a member's own photo, else their Google picture; null for none, and always for a friend known only by name. */
  avatar: string | null;
  /** For a friend: the member who brought them. */
  friendOf: string | null;
  /** The viewing member or one of their own friends. */
  mine: boolean;
  /** Marked absent at settlement (only reported once the event is finalized). */
  absent: boolean;
  /** 欢迎新人 (Ke Li 2026-12-30): a member on no earlier event of the group; only until this one is over. */
  first: boolean;
  /** 在场时间 (the group's HH:MM), null when not given; a friend has the time of who brings them. */
  arrive: string | null;
  leave: string | null;
}

/** A 最近的场馆 entry: its address, and the 排队系统 round length its last event used (null: off). */
export interface Venue {
  name: string;
  address: string;
  queueRoundMin: number | null;
  noFee: boolean;
}

export interface EventDefaults {
  startTime: string;
  endTime: string;
  location: string;
  deadlineDays: number;
  deadlineHours: number;
  deadlineOn: boolean; // 报名截止时间 switch, as last left
  address: string; // of the last venue
  locations: Venue[]; // recent venues, newest first
  friendCap: number;
}

export interface HomeResponse {
  currentEvents: EventSummary[];
  pastEvents: EventSummary[];
  leaderboard: Leaderboard | null; // null when no board is public, or for visitors not signed in unless allowed
}

export interface RankEntry {
  rank: number; // ties share a rank, the next one skips (1, 1, 1, 4)
  name: string;
  value: number;
  /** Their 头像's URL; null or missing: the empty one (always left out for visitors not signed in). */
  avatar?: string | null;
  /**
   * 名次变化, on this month's 出勤, 时长, 连续 and 带朋友: their place over the same days of last
   * month; null when they were not on it then. Missing where places are not compared.
   */
  prev?: number | null;
}

/** 排行榜, in the order the tabs show (能量 first, Ke Li). */
export const BOARD_KEYS = [
  "calories",
  "attendance",
  "hours",
  "progress",
  "streak",
  "friends",
  "queue",
  "early",
  "likes",
] as const;
export type BoardKey = (typeof BOARD_KEYS)[number];
/** Each board's name in Chinese, for the 操作记录 and the Telegram notices. */
export const BOARD_NAME: Record<BoardKey, string> = {
  calories: "能量",
  attendance: "出勤",
  hours: "时长",
  progress: "进步",
  streak: "连续",
  friends: "带朋友",
  queue: "排队功臣",
  early: "早鸟",
  likes: "点赞",
};
/** Shown on the home page until the Owner or an admin picks: the four boards there were before, and 点赞 (Ke Li 2026-11-11). */
export const DEFAULT_PUBLIC_BOARDS: BoardKey[] = ["calories", "attendance", "streak", "friends", "likes"];

/** 排行榜 (members only, no money): each board for this year and for this month. */
export type Leaderboard = {
  year: number;
  month: number;
  /** The boards to show, in tab order: on the home page the public ones, for admins all of them. */
  boards: BoardKey[];
  /** This month's lists; the year's are the top-level ones. */
  monthly: Record<BoardKey, RankEntry[]>;
} & Record<BoardKey, RankEntry[]>;

/**
 * 排行榜参加开关 (Ke Li 2026-11-21, option A): which boards the member is on. 能量 is
 * members.calorie_board (off until they join); the others are on unless they turned them off.
 */
export type MyBoards = Record<BoardKey, boolean> & {
  /** 积分 (shared/points.ts), a ranking of its own; not there while the group has it off. */
  points?: boolean;
};

/** 管理页「排行榜」: every board, and which ones the home page shows to whom. */
export interface LeaderboardAdmin {
  board: Leaderboard;
  public: BoardKey[];
  /** 没登录也能看: off by default, members only (Ke Li 2026-11-10). */
  anon: boolean;
}

/** 年度回顾 on 个人信息 (option P): one year's numbers, the badges and who they played with most. */
export interface YearReview {
  year: number;
  /** Years with a counted event they came to, newest first; this year always. */
  years: number[];
  count: number;
  hours: number;
  /** null when they read no calories that year. */
  kcal: number | null;
  early: number;
  friends: number;
  queue: number;
  venue: { name: string; count: number } | null;
  /** The year's venues, most visited first: Rally adds them up over one's groups for its own card. */
  venues?: { name: string; count: number }[];
  /** 最常一起打球: only on their own page, never in the share image. */
  buddies: { name: string; count: number; avatar: string | null }[];
  /** All-time totals for each badge, with the level reached (0–3). */
  milestones: { key: MilestoneKey; value: number; tier: number }[];
}

/** 个人统计, shown only on the member's own page. */
export interface MyStats {
  year: number;
  yearCount: number;
  totalCount: number;
  yearSpendCents: number;
  avgSpendCents: number;
  /** Same period last year: Jan 1 up to today's month-day. */
  lastYearCount: number;
  lastYearSpendCents: number;
  /** Today in the group's time zone, so the page's ranges line up with the server's. */
  today: string;
  /** Every counted event they came to or were billed for, oldest first. */
  history: SpendEntry[];
}

/**
 * One event in 我的统计: its date, the member's bill (friends included), what they noted they paid
 * themselves (自付费用) and whether they came.
 */
export interface SpendEntry {
  id: number;
  date: string; // the group's YYYY-MM-DD
  title: string;
  location: string;
  cents: number;
  extraCents: number;
  attended: boolean;
}

/** What anyone can see about an event: no names, just the head count. */
export type PublicEvent = EventSummary;

export const STATUS_ZH: Record<EventStatus, string> = {
  open: "报名中",
  closed: "已截止",
  finalized: "待收款",
  settled: "已收齐",
  cancelled: "已取消",
};

/** The status word for an event: a 无需收款 one collects nothing, so once over it is 已结束, not 已收齐. */
export const statusZh = (e: { status: EventStatus; noFee?: boolean; unsettled?: boolean }): string =>
  e.status === "settled" && e.unsettled
    ? "已结束（未结算）"
    : e.noFee && e.status === "settled"
      ? "已结束"
      : STATUS_ZH[e.status];

export type PaymentStatus = "unpaid" | "partial" | "paid";

/** One payment toward a bill; a bill can be paid in several pieces. */
export interface Receipt {
  id: number;
  amountCents: number;
  method: "venmo" | "manual" | "refund"; // a refund has a negative amount
  payerName: string | null;
  receivedAt: string;
  /**
   * A Venmo payment linked from 待确认 that went into another account than the event's payee's
   * (钱在 某某 的账户): whose, by name. Null when it is where it should be.
   */
  elsewhere: string | null;
}

export interface PaymentRow {
  id: number;
  memberId: string;
  memberName: string;
  /** The bill of the event's payee (收款人), who pays themselves: always paid, nothing to mark or undo. */
  isPayee: boolean;
  amountDueCents: number;
  paymentCode: string;
  status: PaymentStatus;
  amountPaidCents: number; // sum of receipts
  /** Over-payment still to send back (paid − due − already refunded), 0 when none. */
  refundCents: number;
  receipts: Receipt[];
}

export interface SettlementInputs {
  courtTotal: string; // dollars as typed
  shuttleCount: number;
  shuttlePrice: string;
}

export interface SettlementView {
  inputs: SettlementInputs | null; // saved inputs once finalized
  defaultShuttlePrice: string;
  payments: PaymentRow[];
  totals: { dueCents: number; paidCents: number; unpaidCount: number };
  /** The payee is whoever is looking (the Owner on their own events): their bill reads 我. */
  payeeIsMe: boolean;
}

export interface MyPayment {
  amountCents: number; // due
  paidCents: number;
  refundCents: number;
  status: PaymentStatus;
  code: string;
  shares: import("./settle").Share[];
  /** Who the money goes to, by name, the Owner's included (付给 …). */
  payeeName: string;
  /** The payee's accounts ("" when they have none). */
  venmoUsername: string;
  zelleAccount: string;
}

export type InboundKind = "unmatched"; // older rows may hold "anomaly" / "other" / "parse_failed"

/** A forwarded Venmo payment the Owner reviews (待确认), or one already handled. */
export interface InboundRow {
  id: number;
  kind: InboundKind;
  state: "open" | "linked" | "ignored" | "deleted";
  payerName: string | null;
  amountCents: number | null;
  note: string | null;
  receivedAt: string;
  txnId: string | null;
  /** Why it needs review, or what was done with it. */
  reason: string | null;
  linked: { paymentId: number; memberName: string; eventLabel: string } | null;
  /** Whose account it went into, when that is an organizer's (current or former); null for the Owner's. */
  payee: string | null;
  /** In 已删除: when it was deleted (UTC ISO); it is removed for good 30 days later. */
  deletedAt: string | null;
}

/** A payment still waiting for money, offered as a link target for an inbound row. */
export interface OpenPayment {
  id: number;
  eventLabel: string; // "10月6日 周二"
  memberName: string;
  amountDueCents: number;
  amountPaidCents: number;
  status: PaymentStatus;
  paymentCode: string;
}

/** A bill that received more than it was due and still has money to send back. */
export interface RefundRow {
  paymentId: number;
  eventLabel: string;
  memberName: string;
  amountDueCents: number;
  amountPaidCents: number;
  refundCents: number;
  receipts: Receipt[];
}

export interface InboundResponse {
  open: InboundRow[];
  /** The 30 latest linked to a bill. */
  done: InboundRow[];
  /** Every ignored one, until deleted, so a mistaken 忽略 can be moved back. */
  ignored: InboundRow[];
  deleted: InboundRow[];
  payments: OpenPayment[];
  refunds: RefundRow[];
}

/** One address suggestion; Google ones carry an id resolved to the full address when picked. */
export interface AddressSuggestion {
  id: string | null;
  place: string; // business name, e.g. "Bay Badminton Center", or "" for plain addresses
  label: string; // address text shown (and used directly when there is no id)
}

/** One production release in 设置 → 版本和更新记录 (src/worker/releases.ts). */
export interface ReleaseEntry {
  tag: string;
  /** When CI recorded it here, right after deploying it (ISO). */
  at: string;
  /** Plain lines per language, as told in Telegram; empty lists: nothing users can see changed. */
  lines: { "zh-CN": string[]; "zh-TW": string[]; en: string[] } | null;
  /** Without lines: the merged PR titles (Simplified Chinese). */
  changes: string[];
}

export interface ReleasesResponse {
  /** The version running here (vYYYY.MM.DD, main-<sha> on the test site), null when unknown. */
  current: string | null;
  /** Newest first. */
  releases: ReleaseEntry[];
}

/**
 * The answer of a group's `/settings`: what 设置 shows. Written here once, for the route that answers
 * (routes/adminSettings.ts) and the pages that ask. A new setting is a field here (CLAUDE.md).
 */
export interface GroupSettings {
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
  /** 点赞: the hours and the share, how many 称号 a like may carry, and the group's 称号 (the stopped ones too). */
  /** `ask`: a sentence can be turned into changes of the 称号 (the website has an AI model). */
  likes: { hours: number; pct: number; titleMax: number; titles: GroupTitle[]; ask: boolean };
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
  /** The Owner's own payment settings: left out for an admin. */
  venmoUsername?: string;
  venmoEmail?: string;
  zelleAccount?: string;
  reminderEnabled: boolean;
  reminderHours: number;
  dunningHour: number;
  weeklyDigest: boolean;
  settleDeadlineHours: number;
}

/** The answer of /api/groups/settings: 管理 › 全站设置, the same for the route (routes/groups.ts) and its pages. */
export interface SiteSettingsAnswer {
  ai: Record<AiUse, AiPicks>;
  /** Photos a day for each group. */
  cap: number;
  /** US$ a month, or null with none. */
  budget: number | null;
  /** The 卡路里 Shortcut every group's members install. */
  shortcut: { url: string; version: number };
  /** Each model with a price, the site's own or the list's. */
  prices: {
    model: string;
    input: number;
    output: number;
    own: boolean;
    list: { input: number; output: number } | null;
  }[];
  /** What a group made from now on starts with. */
  newGroups: { pastEventDays: number; friendCap: number; scoresOn: boolean; likeHours: number; likePct: number };
  /** Groups that are open, and how many have a limit of their own. */
  groups: number;
  own: number;
}

/** A backup's size: its rows as text, and the packed file that is kept (src/worker/groupBackup.ts). */
export interface BackupSize {
  raw: number;
  bytes: number;
}
/** 管理 › 健康: GET /api/groups/health (src/worker/siteHealth.ts). */
export interface SiteHealth {
  /** False on a website with no backups: nothing is checked there. */
  on: boolean;
  check: {
    at: string;
    /** So long ago that the daily check must have stopped. */
    late: boolean;
    checked: number;
    more: boolean;
    total: number;
    /** The directory's last backup and the biggest group's; `big`: from how much on the check says so. */
    sizes: {
      directory: BackupSize | null;
      biggest: (BackupSize & { group: string; name: string | null }) | null;
      big: number;
    };
    problems: {
      what: string;
      detail: string;
      where: "group" | "directory" | "website";
      slug: string | null;
      name: string | null;
    }[];
  } | null;
  /**
   * 头像 photos: the directory's rows and their files, as the jobs last matched them (pictures.ts); null
   * without files. `kept`: rows that still hold their photo; `lost`: rows with neither photo nor file.
   */
  photos: {
    at: string;
    rows: number;
    files: number;
    added: number;
    removed: number;
    missing: number;
    kept?: number;
    lost?: number;
  } | null;
  /**
   * 头像 photos that groups still keep beside their members, from before the account kept the photo
   * (accountAvatar.ts gatherCopies): `waiting` whose account has none of its own yet, `alone` with no
   * account behind the member. Null before the first look.
   */
  copies: { at: string; groups: number; copies: number; waiting: number; alone: number; taken: number } | null;
  drills: {
    last: string | null;
    done: number;
    groups: number;
    failed: { at: string; where: "group" | "directory"; slug: string | null; name: string | null }[];
  };
}

/** GET …/payment-profile: where one's events' money goes, and whether the forwarding of Venmo's emails works. */
export interface PaymentProfile {
  venmoUsername: string;
  venmoEmail: string;
  zelleAccount: string;
  /** Bills of their events not paid up yet: a changed Venmo account stays recognized for 60 days. */
  outstandingBills: number;
  /** When the last Venmo email for their account arrived (转发已生效). */
  lastVenmoEmailAt: string | null;
  /** Bills paying into their account out for days with no Venmo email: forwarding may be broken. */
  quietBills: number;
  /** Gmail's forwarding confirmation for their address, kept 24 hours. */
  gmailConfirm: string | null;
  gmailConfirmAt: string | null;
}

/** GET …/telegram: the bot, and the chat of whoever asks. */
export interface TelegramStatus {
  botReady: boolean;
  /** The bot comes from 设置 rather than a GitHub secret, so the Owner may set or replace it there. */
  botInSettings: boolean;
  botUsername: string;
  connected: boolean;
  chatName: string;
  /**
   * This chat is still with the group's old bot: the link that takes it to the website's, where Start
   * is all it takes. `stopped`: the old bot no longer runs, so until then nothing arrives.
   */
  move?: { link: string; stopped: boolean };
  /** The 组织者 feature is on: event notices go to whoever runs the event. */
  organizers: boolean;
}

/** GET …/sheets: Google 表格同步. Only the Owner gets the script: it carries the export key. */
export interface SheetsState {
  enabled: boolean;
  lastSyncAt: string | null;
  script: string | null;
  /** On, but the key can't be shown any more (the site's key was replaced): make a new one. */
  keyLost: boolean;
}

/** GET …/email-status: when the last email came in, and what became of it. */
export interface EmailStatus {
  lastAt: string | null;
  outcome: string | null;
}

/** GET …/owner-change: who the group can go to, and whom its Owner has asked. */
export interface OwnerChangeView {
  admins: { id: string; name: string }[];
  offer: { to: { id: string; name: string }; at: string; until: string } | null;
}

/** GET …/court-maps: 设置 › 球场图. */
export interface CourtMapListing {
  venues: CourtMapVenue[];
  /** 添加球馆 offers the venues of earlier events that are not on the list. */
  past: CourtMapPastVenue[];
  /** 拍照 is for the Owner and admins. */
  photo: boolean;
}

/** GET …/session/lottery, POST …/session/lottery/opt: the 抽奖 under way, if any. */
export interface MyLottery {
  lottery: LotteryView | null;
}
/** GET …/lottery/history. */
export interface LotteryHistory {
  history: LotteryRecord[];
}

/** GET …/events of 管理: the events one runs, or the whole group's. */
export interface AdminEventList {
  current: AdminEventSummary[];
  past: AdminEventSummary[];
  morePast: boolean;
  /** With `group`: everyone who has run an event. */
  managers: { id: string; name: string }[];
}
/** GET …/events/:id/share: whether the event's share link can be had, and whether it was ended. */
export interface EventShareState {
  available: boolean;
  off: boolean;
  ended: boolean;
}
/** GET …/events/:id/audit: 操作记录 of one event. */
export interface EventAudit {
  entries: AuditEntry[];
}
/** GET …/session/events/:id/partners: the members one could name as a partner. */
export interface PartnerChoices {
  members: Pick<GuestChoice, "id" | "name">[];
}
/** GET …/figures: 群概况; `since`: the day the group's first member came. */
export interface OwnFigures {
  figures: Figures;
  since: string;
}
/** GET /api/health. */
export interface Health {
  ok: true;
  version?: string;
}
/** GET /api/developer/session. */
export interface DeveloperSession {
  signedIn: boolean;
}

// What the smaller requests answer: a save or a question whose answer the page reads.

/** A code went out by email: to which address, partly hidden. */
export interface CodeSent {
  sentTo: string;
}
/** GET …/members/:id/revoke, …/organizer/retire: the events a revoked organizer or admin still runs. */
export interface RevokeImpacts {
  events: RevokeImpact[];
}
/** An appointment or its end: whether the email about it went out. */
export interface EmailSent {
  emailStatus: string;
}
/** POST …/members/:id/deactivate: `revoked` where they were an organizer or admin until now. */
export interface Deactivated {
  revoked: EmailSent | null;
}
/** POST …/settings: `titleWaiting`, a new name of the group that waits for review. */
export interface SettingsSaved {
  titleWaiting?: string;
}
/** POST …/settings/time-zone: the zone now, and how many events keep their date and clock time. */
export interface TimeZoneChanged {
  timeZone: string;
  events: number;
}
/** POST …/telegram/connect: the t.me link that binds the chat of whoever asks. */
export interface TelegramLink {
  link: string;
}
/** POST …/sheets/enable: the script to paste, with a fresh key in it. */
export interface SheetsScript {
  script: string;
}
/** GET …/group-audit: a page of 群操作记录; `more`: there are older ones. */
export interface GroupAuditPage {
  entries: AuditEntry[];
  more: boolean;
}
/** POST …/lottery/rehearse/announce: where the 预演's own notice went. */
export interface RehearsalAnnounced {
  myDevices: number;
  telegram: boolean;
}
/** POST …/court-maps/history: the plans a venue had before. */
export interface CourtMapHistory {
  history: CourtMapOld[];
}
/** GET …/places: addresses that begin as typed. */
export interface AddressSuggestions {
  suggestions: AddressSuggestion[];
}
/** GET …/places/:id: the address picked, whole; null where it cannot be had. */
export interface AddressResolved {
  address: string | null;
}
/** GET …/session/events/:id/guests: whom one could bring. */
export interface GuestChoices {
  members: GuestChoice[];
}
/** POST …/session/lottery/cheer. */
export interface LotteryCheers {
  cheers: number;
  mine: number;
}
/** POST …/session/rejoin: `back` where the group lets people in without a review. */
export interface Rejoined {
  back: boolean;
}
/** POST …/queue/accounts: how many venue accounts were added, and the names left out. */
export interface AccountsAdded {
  added: number;
  skipped: string[];
}
/** A push kind of one's role, and whether one wants it (pushKinds.ts). */
export interface PushKindChoice {
  id: PushKind;
  on: boolean;
}
/** GET …/session/push: the website's key; `app`: it can push to the phone apps. */
export interface MemberPush {
  publicKey: string;
  app: boolean;
  kinds: PushKindChoice[];
}
/** POST …/session/push/kinds. */
export interface PushKindsNow {
  kinds: PushKindChoice[];
}
/** POST …/session/push/unsubscribe: whether this browser or app had a subscription. */
export interface PushRemoved {
  removed: boolean;
}
/** The group's invite code of today, with the join address it is in. */
export interface GroupInvite {
  code: string;
  endsOn: string;
  link: string;
}
/** GET …/session/invite: null on a website of one group, which shares its own address. */
export interface MyInvite {
  invite: GroupInvite | null;
}
/** An event's share link: to pass on, turned off for the group, or ended for this event. */
export type ShareState = { state: "on"; url: string } | { state: "off" } | { state: "ended" };
/** GET …/session/events/:id/share: null where the event cannot be shared outside. */
export interface MyEventShare {
  share: ShareState | null;
}

/** 群通知 as a list shows it (notices.ts): on 今天, 活动 and among 历史活动. */
export interface NoticeSummary {
  id: number;
  title: string;
  /** Who sent it, by their name in the group; "" once their account is deleted. */
  by: string;
  /** When it was sent, and until when it stands on top; `zone`: the group's, which the time under it is told in. */
  at: string;
  until: string;
  zone: string;
  /** How many pictures it has: each is at …/session/notices/:id/pictures/0…3. */
  pictures: number;
}
/** GET …/session/notices/:id: one with its text (src/shared/notice.ts reads its formats). */
export interface Notice extends NoticeSummary {
  body: string;
}
/** GET …/session/notices: every one the group still keeps, the newest first. */
export interface NoticeList {
  notices: NoticeSummary[];
}
/** GET /api/admin/:token/notices: the same, with what the form needs. */
export interface AdminNotices extends NoticeList {
  /** Whether this website can keep pictures. */
  pictures: boolean;
  /** How many members it goes to. */
  members: number;
  /** The group's time zone, which 显示到 is typed in. */
  timeZone: string;
}
/** POST /api/admin/:token/notices. */
export interface NoticeSent {
  notice: NoticeSummary;
}

/**
 * 说一句话改称号: what the sentence asks for, as changes that POST /settings takes (`likeTitles`, `likeTitleMax`).
 * Nothing of it is saved until the person confirms.
 */
export interface TitlesPlan {
  add: { zh: string; tw: string; en: string }[];
  turn: { id: string; on: boolean }[];
  /** How many a like may carry from now on; null to leave it. */
  max: number | null;
  /** What was asked that can't be done here, in the model's words; "" when it all can. */
  cant: string;
}
