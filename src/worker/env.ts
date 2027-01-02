import type { DeadlineAlarm } from "./deadlines";
import type { DirectoryStore, GroupStore } from "./groupDb";
import type { PushSender } from "./push";
import type { QueryScratch } from "./queryScratch";

export interface Env {
  DB: D1Database;
  /** "do" keeps the site's data in its GroupStore instead of D1 (groupDb.ts): the test site only. */
  DB_STORE?: string;
  /** "1": the GroupStore starts with a copy of what D1 holds, taken once. */
  DB_COPY?: string;
  /** One database per group. Only on the test site and badminton.llmat.dev (sites.json "groups"): a new class needs a Durable Object migration,
   *  which no earlier release could be rolled back across. */
  GROUPS?: DurableObjectNamespace<GroupStore>;
  /** The directory of all groups (directory.ts), for the shared website; like GROUPS, there and on the test site only. */
  DIRECTORY?: DurableObjectNamespace<DirectoryStore>;
  /** Where 查数据 runs a query, on a copy (queryScratch.ts); 查数据 is offered only where this is. */
  SCRATCH?: DurableObjectNamespace<QueryScratch>;
  /** Set while the code runs for one group of many on this website (groupEnv.ts). */
  /** `oldHost`: this request came to the address it had as a website of its own, where it is open too. */
  /** `number`: its number among all groups, its own for good (migrations-directory/0012_one_step.sql). */
  GROUP?: {
    id: string;
    slug: string;
    number?: number;
    /** Its time zone, an IANA name; none is Pacific time (zone.ts). */
    timeZone?: string;
    suspended?: { at: string; reason: string | null };
    /** Set while a request came to the address it had as a website of its own. */
    oldHost?: string;
  };
  /**
   * Set while a request came to the address a group had as a website of its own and the whole website is
   * shown there: Rally and every group, as at the website's own address (oldAddress.ts). The host.
   */
  AT?: string;
  /** There: the keys the browsers at such an address subscribed to pushes with, its group's own (push.ts). */
  ADDRESS_KEYS?: (host: string) => Promise<import("./push").VapidKeys | null>;
  /** There: the share links of this group's events, which the directory keeps (shareLinks.ts). */
  SHARE_LINKS?: import("./shareLinks").ShareLinks;
  /** There: the group's invite code of today, which the directory keeps (invites.ts). */
  INVITES?: { today(days: number): Promise<import("./invites").Invite> };
  /** There: the picture of the streets around an address, which the directory keeps (venueMap.ts). */
  VENUE_MAP?: (address: string) => Promise<string | undefined>;
  /** There: which account a Google or Apple sign-in is a way in to, which the directory knows (logins.ts). */
  LOGINS?: import("./logins").Logins;
  /** There: 头像 is the account's, one for every group, which only the website can reach (accountAvatar.ts). */
  ACCOUNT_AVATAR?: {
    /** Keeps a change of 头像 on the member's account; false where no account stands behind the member. */
    set: (m: import("./members").MemberRow, change: { image: unknown } | { mode: unknown }) => Promise<boolean>;
    bring: (m: import("./members").MemberRow) => Promise<void>;
    /** What each of these accounts keeps of its 头像, in their order; null for one the website doesn't know. */
    faces: (keys: import("./avatars").AccountKey[]) => Promise<(import("./avatars").AccountFace | null)[]>;
    /** An account's photo by its id, which a group's address serves like its own members'. */
    photo: (id: string) => Promise<ArrayBuffer | null>;
  };
  /** There: where the group's 群通知 pictures are kept, in the website's bucket under its own name (notices.ts). */
  NOTICE_FILES?: import("./notices").NoticeFiles;
  /** There: what the 超级管理员 set for every group, and this group's own AI limit (siteSettings.ts). */
  SITE_SETTINGS?: () => Promise<import("./siteSettings").SiteSettings>;
  /**
   * There: the group's name is reviewed (renames.ts). `waiting`: the new name that waits, if any. `ask`
   * puts one up for review, or takes the request back when it is the name the group has, and gives
   * what tells the reviewers, to run after the answer.
   */
  RENAMES?: {
    waiting(): Promise<string | null>;
    ask(
      oldName: string,
      newName: string,
      by: { name: string; email: string | null },
    ): Promise<(() => Promise<void>) | null>;
  };
  /**
   * There: the group's time zone is kept in the directory. `now` reads it this moment, for what turns a
   * clock time into a moment (the Worker remembers a group for a minute, zone.ts `zoneNow`); `set` gives
   * it another (zoneChange.ts).
   */
  ZONE?: { now(): Promise<string | null>; set(timeZone: string): Promise<void> };
  /** There: the website's database, which knows who is signed in on a browser. */
  SESSIONS?: D1Database;
  /** The groups' backup files, and the key they are encrypted with, derived by CI from the GitHub secret
   *  BACKUP_KEY (groupBackup.ts). No backups while either is missing. */
  BACKUPS?: R2Bucket;
  /** 头像 photos as files (pictures.ts), on the website of all groups. Without it they are rows alone. */
  PICTURES?: R2Bucket;
  GROUP_BACKUP_KEY?: string;
  /** The 超级管理员's Google email: approves groups and names the 审核员 (routes/groups.ts). CI takes it
   *  from the GitHub secret OPS_EMAIL, as for the release site. */
  SUPER_ADMIN_EMAIL?: string;
  /** One alarm per event for its reminder and deadline (see deadlines.ts). */
  DEADLINES: DurableObjectNamespace<DeadlineAlarm>;
  /** Sends a push backlog one batch a second (see push.ts). */
  PUSH: DurableObjectNamespace<PushSender>;
  ASSETS: Fetcher;
  /** Encrypts member link tokens and peppers the admin password hash. Generated once by CI. */
  TOKEN_KEY: string;
  /** Initial / recovery admin password, pushed from the GitHub secret on every deploy. */
  ADMIN_PASSWORD: string;
  /** From BotFather, pushed from the GitHub secret (production and the test site). Sites from sites.json
   *  have none: their Owner saves the bot in 设置 (telegram.ts botToken). Notifications wait for either. */
  TELEGRAM_BOT_TOKEN?: string;
  /** For a group under /g/: the website's own bot, which it uses until its Owner saves another (telegram.ts). */
  SHARED_BOT_TOKEN?: string;
  /** Google Places (New) key for address suggestions; Photon is used while it is missing. */
  GOOGLE_MAPS_API_KEY?: string;
  RESEND_API_KEY?: string;
  EMAIL_FROM?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  /** The phone apps' Google client IDs, comma-separated: lets the apps sign in with the phone's
   *  Google account (googleAuth.ts, POST /api/auth/native/google). Off while missing. */
  GOOGLE_NATIVE_CLIENT_IDS?: string;
  /** The iPhone app's bundle IDs, comma-separated (dev.llmat.badminton): lets the app sign in with
   *  Apple (googleAuth.ts, POST /api/auth/native/apple). Off while missing. */
  APPLE_NATIVE_CLIENT_IDS?: string;
  /** Apple Team ID and the Key ID of the Sign in with Apple key (.p8): with APPLE_SIGNIN_KEY they let
   *  deleting an account revoke the app's Apple access (appleTokens.ts). Off while any is missing. */
  APPLE_TEAM_ID?: string;
  APPLE_KEY_ID?: string;
  /** The Sign in with Apple key, the .p8 file's text. Pushed from the GitHub secret. */
  APPLE_SIGNIN_KEY?: string;
  /** Ke Li's Azure (Microsoft Foundry) key: the models picked in 设置 → AI 模型 (ai.ts); 拍照登记 is
   *  hidden while it is missing. Pushed from the GitHub secret. */
  AZURE_FOUNDRY_API_KEY?: string;
  /** Ke Li's Claude Platform (Anthropic API) key: the backup when Azure can't answer (ai.ts), or the
   *  only provider without an Azure key. Pushed from the GitHub secret. */
  ANTHROPIC_API_KEY?: string;
  /** A Firebase service account (the JSON key file as one string): pushes to the phone apps go
   *  through it (fcm.ts). Apps can't turn push on while it is missing; browsers don't need it. */
  FCM_SERVICE_ACCOUNT?: string;
  /** The 总入口's address (https://badminton.llmat.dev): lets it ask this site which of its members a
   *  Google account is and what events they have coming (hub.ts). Off while missing. */
  HUB_ORIGIN?: string;
  /** Public site address, for links in messages sent by the cron job (which has no request). */
  SITE_ORIGIN: string;
  /** The release this Worker runs (v2026.11.10 on production sites, main-<sha> on the test site), set by
   *  CI on deploy and shown by /api/health; missing in local runs and tests. */
  APP_VERSION?: string;
  /** An extra site's id in sites.json (each group's own site); missing on Jay's production and the test site. */
  SITE_ID?: string;
  /** The site's name until the Owner sets one in 设置; Jay's 羽毛球 when missing. */
  SITE_NAME?: string;
  /** Who sponsors the site's AI (拍照登记, release notes), thanked in every page's footer; no line
   *  while missing. SPONSOR_URL is the link on the name. Set in wrangler.jsonc, or per site in sites.json. */
  SPONSOR_NAME?: string;
  SPONSOR_URL?: string;
  /** The site's own icon colour: its icons come from public/site-icons/<SITE_ICON>/ (sites.json "icon");
   *  production's coral ones while missing. */
  SITE_ICON?: string;
  /** "production" or "staging" (the test site); missing in tests, which count as production. */
  ENVIRONMENT?: string;
  /** "1" turns on the 组织者 features (staging and local dev); "0" or missing keeps them off. */
  ORGANIZERS?: string;
}
