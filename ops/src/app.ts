// The phone app's account (Ke Li 2026-12-09: sign in to the app once, use every group with it). The
// app (ios-app/www/launcher.js) signs in with the phone's Apple ID or Google account and hands the
// token here once; from then on it holds a pass this Worker signed, and with it asks which groups the
// account is in and, to open one, for a two-minute note that signs that group's site in as the same
// account (POST /api/auth/app on the site, src/worker/googleAuth.ts). The groups' sites keep signing
// people in by themselves as before; a site that doesn't take part is opened as it always was.
import { createRemoteJWKSet, importJWK, type JWTPayload, jwtVerify, SignJWT } from "jose";
import { groupsOf, type HubKey, siteOf } from "./hub";
import type { Env } from "./logic";

/** Who the app is signed in as: a Google account (its number) or an Apple ID. */
export interface AppAccount {
  provider: "google" | "apple";
  sub: string;
  email: string;
  picture?: string;
}

const googleKeys = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));
const appleKeys = createRemoteJWKSet(new URL("https://appleid.apple.com/auth/keys"));
/** A token from the phone is used the moment it is made. */
const NATIVE_TOKEN_MAX_AGE_S = 300;
/** How long the app stays signed in without being opened; every look at the groups renews it. */
const PASS_DAYS = 90;
export const PASS_MS = PASS_DAYS * 86400_000;
/** However often it is renewed, a sign-in lasts at most this long: then the app asks again. */
const SIGN_IN_DAYS = 365;
const EMAIL = /^[^\s@]{1,200}@[a-z0-9.-]{1,120}$/;
const list = (v: string | undefined) =>
  (v ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

/** The pages the app itself shows: Capacitor's own address on the iPhone and on Android. */
const APP_ORIGINS = ["capacitor://localhost", "https://localhost"];
export function appCors(req: Request): Record<string, string> {
  const origin = req.headers.get("Origin") ?? "";
  return APP_ORIGINS.includes(origin)
    ? {
        "Access-Control-Allow-Origin": origin,
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Access-Control-Allow-Headers": "Authorization, Content-Type",
        "Access-Control-Max-Age": "86400",
        Vary: "Origin",
      }
    : {};
}

export class AppError extends Error {
  constructor(
    public status: number,
    public code: string,
  ) {
    super(code);
  }
}
const refused = () => new AppError(401, "login_failed");

/** Accept only HTTPS avatar URLs from Google's image hosts. */
export function picture(value: unknown): string | undefined {
  if (typeof value !== "string" || value.length > 2048) return undefined;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && /(^|\.)googleusercontent\.com$/.test(url.hostname)
      ? url.href
      : undefined;
  } catch {
    return undefined;
  }
}

/** The account a token from the phone's own Google or Apple sheet proves; nothing is logged. */
export async function verifyNative(env: Env, provider: unknown, token: unknown): Promise<AppAccount> {
  if (typeof token !== "string" || token.length > 8192) throw refused();
  let payload: JWTPayload;
  if (provider === "google") {
    const ids = list(env.GOOGLE_NATIVE_CLIENT_IDS);
    if (!ids.length) throw new AppError(404, "not_enabled");
    try {
      ({ payload } = await jwtVerify(token, googleKeys, {
        issuer: ["https://accounts.google.com", "accounts.google.com"],
        // An iPhone's token is made out to the app's own ID; Android's to a web client the app names
        // (azp), which is listed here too once there is one.
        audience: ids,
        algorithms: ["RS256"],
        requiredClaims: ["sub", "exp", "iat", "email"],
        maxTokenAge: NATIVE_TOKEN_MAX_AGE_S,
      }));
    } catch {
      throw refused();
    }
    const email = typeof payload.email === "string" ? payload.email.toLowerCase() : "";
    if (payload.email_verified !== true || !EMAIL.test(email) || !/^[\w-]{1,255}$/.test(payload.sub ?? ""))
      throw refused();
    const pic = picture(payload.picture);
    return { provider: "google", sub: payload.sub!, email, ...(pic ? { picture: pic } : {}) };
  }
  if (provider === "apple") {
    const ids = list(env.APPLE_NATIVE_CLIENT_IDS);
    if (!ids.length) throw new AppError(404, "not_enabled");
    try {
      ({ payload } = await jwtVerify(token, appleKeys, {
        issuer: "https://appleid.apple.com",
        audience: ids,
        algorithms: ["RS256"],
        requiredClaims: ["sub", "exp", "iat"],
        maxTokenAge: NATIVE_TOKEN_MAX_AGE_S,
      }));
    } catch {
      throw refused();
    }
    if (typeof payload.sub !== "string" || !/^[\w.-]{1,255}$/.test(payload.sub)) throw refused();
    // Apple sends email_verified as "true" or true; its relay addresses count as verified.
    const verified = payload.email_verified === true || payload.email_verified === "true";
    const email = verified && typeof payload.email === "string" ? payload.email.toLowerCase() : "";
    // Every member has an email (Apple's relay address is fine), as on the groups' own sites.
    if (!EMAIL.test(email)) throw new AppError(400, "apple_email_required");
    return { provider: "apple", sub: payload.sub, email };
  }
  throw refused();
}

const passAudience = (env: Env) => `${env.OPS_ORIGIN}/app`;

/** The app's pass: says who it is signed in as, to this Worker only (no site accepts it). */
export async function appPass(env: Env, key: HubKey, a: SignIn): Promise<string> {
  return new SignJWT({
    p: a.provider,
    email: a.email,
    sid: a.sid,
    at: a.at,
    ...(a.picture ? { picture: a.picture } : {}),
  })
    .setProtectedHeader({ alg: "ES256", kid: key.kid })
    .setSubject(a.sub)
    .setIssuer(env.OPS_ORIGIN)
    .setAudience(passAudience(env))
    .setIssuedAt()
    .setExpirationTime(`${PASS_DAYS}d`)
    .sign(await importJWK(key.privateJwk, "ES256"));
}

/** One sign-in of the app: the account, the sign-in's own number (what signing out revokes, the
 * same through every renewal) and when it was made (seconds). */
export type SignIn = AppAccount & { sid: string; at: number };
export const newSignIn = (a: AppAccount): SignIn => ({
  ...a,
  sid: crypto.randomUUID(),
  at: Math.floor(Date.now() / 1000),
});

/** Who a pass says the app is, or a 401: also when that sign-in was signed out, or is a year old. */
export async function readPass(
  env: Env,
  key: HubKey,
  authorization: string | null,
  revoked: { appRevoked(sid: string, email?: string, at?: number): Promise<boolean> },
): Promise<SignIn> {
  const token = authorization?.match(/^Bearer (.+)$/)?.[1];
  const out = new AppError(401, "signed_out");
  if (!token) throw out;
  try {
    const { payload } = await jwtVerify(token, await importJWK(key.publicJwk, "ES256"), {
      issuer: env.OPS_ORIGIN,
      audience: passAudience(env),
      algorithms: ["ES256"],
      requiredClaims: ["sub", "exp", "email", "p", "sid", "at"],
    });
    const { p, email, sid, at, sub } = payload;
    if (
      (p !== "google" && p !== "apple") ||
      typeof email !== "string" ||
      !sub ||
      typeof sid !== "string" ||
      !/^[\w-]{1,64}$/.test(sid) ||
      typeof at !== "number" ||
      Date.now() / 1000 - at > SIGN_IN_DAYS * 86400
    )
      throw out;
    if (await revoked.appRevoked(sid, email, at * 1000)) throw out;
    const pic = picture(payload.picture);
    return { provider: p, sub, email, sid, at, ...(pic ? { picture: pic } : {}) };
  } catch {
    throw out;
  }
}

/** One group as the app's 「我的群」 lists it. */
export interface AppGroup {
  origin: string;
  name: string;
  color: string;
  member: { name: string; pending: boolean; role: string; unpaidCents: number };
  /** The next event the group has coming for this member, if any. */
  next: { date: string; startTime: string; signedUp: boolean } | null;
}

/** The groups the account is in, as their sites answer (hub.ts); `staff` also asks the test site. */
export async function appGroups(env: Env, key: HubKey, a: AppAccount, staff: boolean): Promise<AppGroup[]> {
  const { groups } = await groupsOf(
    env,
    key,
    a.email,
    staff,
    a.provider === "google" ? a.sub : null,
    a.provider === "apple" ? a.sub : null,
  );
  // Not a group they left (退群): Rally's pages show that one by what is owed there.
  return groups
    .filter((g) => !g.member.left)
    .map((g) => {
      const e = g.events[0];
      return {
        origin: `https://${g.site.domain}`,
        name: g.name,
        color: g.site.color,
        member: g.member,
        next: e ? { date: e.date, startTime: e.startTime, signedUp: e.signedUp } : null,
      };
    });
}

/**
 * The note that signs one group's site in as the app's account: for that site only, good for two
 * minutes, and marked as a sign-in so a question to /api/hub/me can never be used as one. Null for
 * an address that isn't one of the groups' sites.
 */
export async function entryNote(
  env: Env,
  key: HubKey,
  a: AppAccount,
  origin: unknown,
  staff: boolean,
  /** The browser it is for (index.ts /enter), known by the hash of a number in its cookie. */
  browser?: string,
): Promise<string | null> {
  const site = siteOf(env, origin, staff);
  if (!site) return null;
  const who = { sub: a.sub, email: a.email, ...(a.picture ? { picture: a.picture } : {}) };
  return new SignJWT({ use: "signin", [a.provider]: who, ...(browser && { browser }) })
    .setProtectedHeader({ alg: "ES256", kid: key.kid })
    .setIssuer(env.OPS_ORIGIN)
    .setAudience(`https://${site.domain}`)
    .setIssuedAt()
    .setJti(crypto.randomUUID())
    .setExpirationTime("2m")
    .sign(await importJWK(key.privateJwk, "ES256"));
}
