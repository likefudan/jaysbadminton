// 总入口 (Ke Li 2026-11-17): badminton.llmat.dev is the one entry to every group. Whoever signs in
// with Google sees the groups that account belongs to and their coming events, and goes on to each
// group's own site from there. The groups' sites keep running and signing people in by themselves:
// this only asks each of them (GET /api/hub/me on the site, src/worker/hub.ts) with a question signed
// by a key only this Worker holds, and a site that doesn't answer is simply not listed.
import { exportJWK, generateKeyPair, importJWK, type JWK, SignJWT } from "jose";
import { type Env, movedSites, type Site, sites } from "./logic";

export interface HubKey {
  kid: string;
  publicJwk: JWK;
  privateJwk: JWK;
}

/** A new signing key; made once and kept by the Durable Object (users.ts hubKey). */
export async function newHubKey(): Promise<HubKey> {
  const pair = await generateKeyPair("ES256", { extractable: true });
  const kid = crypto.randomUUID();
  return {
    kid,
    publicJwk: { ...(await exportJWK(pair.publicKey)), kid, alg: "ES256", use: "sig" },
    privateJwk: await exportJWK(pair.privateKey),
  };
}

/**
 * The key as this isolate last read it, for a minute at a time: so that one that was replaced
 * (users.ts rotateHubKey) is no longer signed with soon after, wherever the replacing was done.
 */
const HUB_KEY_KEPT_MS = 60_000;
let kept: { key: HubKey; at: number } | null = null;
export async function keptHubKey(read: () => Promise<HubKey>, now = Date.now()): Promise<HubKey> {
  if (!kept || now - kept.at > HUB_KEY_KEPT_MS) kept = { key: await read(), at: now };
  return kept.key;
}
export const forgetHubKey = () => {
  kept = null;
};

export interface HubEvent {
  code: string;
  date: string;
  startTime: string;
  endTime: string;
  location: string;
  title: string;
  status: "open" | "closed";
  headcount: number;
  signedUp: boolean;
  /** The moment it starts and its group's time zone, from a site that says them. */
  startAt?: string;
  timeZone?: string;
}
export interface HubMember {
  name: string;
  pending: boolean;
  role: string;
  unpaidCents: number;
  /** The member's own 昵称 and picture in this group, from a site that says them. */
  nickname?: string;
  avatar?: string | null;
  left?: boolean;
}
/** One group this account belongs to, as its site answered. */
export interface Group {
  site: Site;
  name: string;
  member: HubMember;
  events: HubEvent[];
}

const str = (v: unknown, max = 200) => (typeof v === "string" ? v.slice(0, max) : "");
const DATE = /^\d{4}-\d\d-\d\d$/;
const TIME = /^\d\d:\d\d$/;
/** A member's picture: the group's own path for one they uploaded, or their Google account's. */
const PICTURE =
  /^(\/api\/public\/avatars\/[\w-]{8,80}|https:\/\/[a-z0-9.-]+\.googleusercontent\.com\/[\w\-./=?&%]{1,240})$/;
const MOMENT = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{1,3})?Z$/;
const ZONE = /^[A-Za-z][\w+-]*(\/[\w+-]+){0,2}$/;

/** What a site said, taken apart with care: only what the page shows, in the shapes it expects. */
export function readAnswer(site: Site, data: unknown): Group | null {
  const d = data as { site?: { name?: unknown }; member?: Record<string, unknown> | null; events?: unknown } | null;
  const m = d?.member;
  if (!m || typeof m !== "object" || !str(m.name)) return null;
  const events = (Array.isArray(d?.events) ? d.events : [])
    .slice(0, 30)
    .map((e: Record<string, unknown>): HubEvent | null =>
      e &&
      /^[\w-]{1,40}$/.test(str(e.code)) &&
      DATE.test(str(e.date)) &&
      TIME.test(str(e.startTime)) &&
      TIME.test(str(e.endTime))
        ? {
            code: str(e.code),
            date: str(e.date),
            startTime: str(e.startTime),
            endTime: str(e.endTime),
            location: str(e.location),
            title: str(e.title),
            status: e.status === "closed" ? "closed" : "open",
            headcount: Number.isInteger(e.headcount) ? (e.headcount as number) : 0,
            signedUp: e.signedUp === true,
            ...(MOMENT.test(str(e.startAt)) &&
              ZONE.test(str(e.timeZone, 40)) && { startAt: str(e.startAt), timeZone: str(e.timeZone, 40) }),
          }
        : null,
    )
    .filter((e): e is HubEvent => e !== null);
  return {
    site,
    name: str(d?.site?.name, 60) || site.name,
    member: {
      name: str(m.name, 60),
      pending: m.pending === true,
      role: ["owner", "admin", "organizer"].includes(str(m.role)) ? str(m.role) : "member",
      unpaidCents: Number.isInteger(m.unpaidCents) && (m.unpaidCents as number) > 0 ? (m.unpaidCents as number) : 0,
      ...(str(m.nickname, 60) && { nickname: str(m.nickname, 60) }),
      ...(PICTURE.test(str(m.avatar, 300)) && { avatar: str(m.avatar, 300) }),
      // 退群: they left the group, which shows only for what they still owe there.
      ...(m.left === true && { left: true }),
    },
    events,
  };
}

/** The sites the 总入口 asks: every production site, and the test site for those who work on them. */
export function hubSites(env: Env, staff: boolean): Site[] {
  // Not the website of all groups: it is no group itself, and its groups are listed on its own page.
  const all = sites(env).filter((s) => !s.groups);
  if (staff && env.STAGING_DOMAIN)
    all.push({ id: "staging", name: "测试站", domain: env.STAGING_DOMAIN, color: "#8a63d2" });
  return all;
}

/** The websites of all groups, asked for every group the account is in there: production's, and the test site. */
const groupSites = (env: Env, staff: boolean): Site[] => [
  ...sites(env).filter((s) => s.groups),
  ...hubSites(env, staff).filter((s) => s.id === "staging"),
];

const SLUG = /^[a-z0-9-]{1,40}$/;
const COLOR = /^#[0-9a-f]{6}$/;

/** One group on a website of all groups, as a site of its own: its pages are below its address. */
function readGroup(site: Site, data: unknown): Group | null {
  const { slug, color } = (data ?? {}) as { slug?: unknown; color?: unknown };
  if (!SLUG.test(str(slug))) return null;
  return readAnswer(
    {
      id: `${site.id}/${slug}`,
      name: str(slug),
      domain: `${site.domain}/g/${slug}`,
      color: COLOR.test(str(color)) ? str(color) : site.color,
    },
    data,
  );
}

/** The site that signs `origin` in: a group's own, or the website of all groups it is on. */
export function siteOf(env: Env, origin: unknown, staff: boolean): Site | undefined {
  // A group that moved may still be open at the address it had, where the app of a phone that knows only that one goes.
  const own = [...hubSites(env, staff), ...movedSites(env)].find((s) => `https://${s.domain}` === origin);
  const at = /^(https:\/\/[a-z0-9.-]+)\/g\/([a-z0-9-]{1,40})$/.exec(typeof origin === "string" ? origin : "")?.[1];
  return own ?? groupSites(env, staff).find((s) => `https://${s.domain}` === at);
}

export interface Found {
  groups: Group[];
  start: string | null;
  /** The website of all groups can open its pages signed in (index.ts /enter); an older release can't. */
  enter: boolean;
  /** For the 超级管理员 and the 审核员: the 管理 tab, with how much waits for them. */
  manage?: { waiting: number } | null;
  /** Their application for a group of their own, until the group is made. */
  application?: { name: string; status: "pending" | "approved" | "rejected"; note?: string } | null;
  /** A site did not answer (slow, down): its groups are missing from the list, which is not all there is. */
  partial?: true;
  /** Someone in more groups than one answer holds: how many are not in the list. */
  more?: number;
}

/** A site that was asked and gave no answer, as opposed to one that said no. */
const DOWN = Symbol("down");

/** What the website of all groups said about the account itself, taken apart with the same care. */
export function readAccount(data: unknown): Pick<Found, "manage" | "application"> {
  const { manage, application } = (data ?? {}) as {
    manage?: { waiting?: unknown } | null;
    application?: { name?: unknown; status?: unknown; note?: unknown } | null;
  };
  const waiting = manage?.waiting;
  const status = (["pending", "approved", "rejected"] as const).find((s) => s === application?.status);
  return {
    manage: manage ? { waiting: Number.isInteger(waiting) && (waiting as number) > 0 ? (waiting as number) : 0 } : null,
    application:
      status && str(application?.name)
        ? {
            name: str(application?.name, 60),
            status,
            // What whoever decided it wrote to them.
            ...(str(application?.note) && { note: str(application?.note, 500) }),
          }
        : null,
  };
}

/**
 * The groups this Google account belongs to, in the sites' order, then those on the website of all
 * groups; `start` is where one can apply for a group of one's own, once that website is there. Each
 * site is asked at once and given a few seconds; one that is slow, down or not taking part yet is left out,
 * and `partial` says when one was slow or down, so the page doesn't show "no groups" as if it knew.
 */
export async function groupsOf(
  env: Env,
  key: HubKey,
  email: string,
  staff: boolean,
  sub: string | null = null,
  /** Signed in with an Apple ID in the app (app.ts): the sites find the member bound to it, and are
   *  not told an address (a site from before this would go by it, and refuses the question instead). */
  apple: string | null = null,
  /** For 我的, which shows no groups: only the website of all groups is asked, about the account. */
  brief = false,
): Promise<Found> {
  const signer = await importJWK(key.privateJwk, "ES256");
  const ask = async (site: Site, path: string): Promise<unknown> => {
    try {
      const origin = `https://${site.domain}`;
      const token = await new SignJWT(apple ? { apple } : sub ? { email, sub } : { email })
        .setProtectedHeader({ alg: "ES256", kid: key.kid })
        .setIssuer(env.OPS_ORIGIN)
        .setAudience(origin)
        .setIssuedAt()
        .setExpirationTime("2m")
        .sign(signer);
      const res = await fetch(origin + path, {
        headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
        signal: AbortSignal.timeout(4000),
      });
      if (!res.ok) {
        await res.body?.cancel();
        // A site not taking part, or one that doesn't know the account, says so (4xx): that is an answer.
        return res.status >= 500 ? DOWN : null;
      }
      return await res.json();
    } catch {
      return DOWN;
    }
  };
  let down = false;
  const heard = (answer: unknown) => {
    if (answer !== DOWN) return answer;
    down = true;
    return null;
  };
  const [own, many] = await Promise.all([
    Promise.all(
      (brief ? [] : hubSites(env, staff)).map(async (s) => readAnswer(s, heard(await ask(s, "/api/hub/me")))),
    ),
    Promise.all(
      groupSites(env, staff && !brief).map(async (s) => {
        const answer = heard(await ask(s, `/api/hub/groups${brief ? "?brief=1" : ""}`)) as {
          groups?: unknown;
          enter?: unknown;
          more?: unknown;
        } | null;
        const list = answer?.groups;
        return {
          site: s,
          enter: answer?.enter === true,
          account: readAccount(answer),
          groups: Array.isArray(list) ? list.slice(0, 30).map((g) => readGroup(s, g)) : null,
          more:
            Number.isInteger(answer?.more) && (answer?.more as number) > 0 ? Math.min(answer?.more as number, 9999) : 0,
        };
      }),
    ),
  ]);
  const open = many.find((m) => m.site.groups && m.groups);
  const left = many.reduce((n, m) => n + m.more, 0);
  return {
    groups: [...own, ...many.flatMap((m) => m.groups ?? [])].filter((g): g is Group => g !== null),
    start: open ? `https://${open.site.domain}/groups` : null,
    enter: !!open?.enter,
    ...open?.account,
    ...(down ? { partial: true as const } : {}),
    ...(left ? { more: left } : {}),
  };
}
