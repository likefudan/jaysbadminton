import type { EventDevices } from "../shared/types";
import { deviceOf } from "./devices";
import type { Env } from "./env";

/*
 * An event's 「系统」 card (Ke Li 2026-12-29: 「目的是知道比如安卓那边出问题了」). Whoever cannot open an event
 * cannot sign up for it either, so counting sign-ups alone tells nothing: for each kind of system the
 * page says that it opened the event (before anything is drawn) and that the event then showed, and the
 * sign-up itself is counted here. Where far fewer showed than opened, that system has trouble.
 * Totals only, and no finer than these four kinds, so that a small event tells little of anybody.
 * The privacy policy says so (技术信息); change both together.
 */
export const EVENT_DEVICE_DAYS = 90;
export const EVENT_STAGES = ["opened", "shown", "signed"] as const;
export type EventStage = (typeof EVENT_STAGES)[number];
const SYSTEMS = ["ios", "android", "desktop", "other"] as const;

/** The kind of system a User-Agent tells of; null for what is no person's (devices.ts). */
export function systemOf(ua: string | null | undefined): (typeof SYSTEMS)[number] | null {
  const device = deviceOf(ua);
  if (!device) return null;
  if (device.os === "iOS") return "ios";
  if (device.os === "Android") return "android";
  return device.os === "other" ? "other" : "desktop";
}

/** One more of `stage` for the system this request came from. Never in the way of what counts it. */
export async function countEventDevice(env: Env, eventId: number, ua: string | null | undefined, stage: EventStage) {
  const os = systemOf(ua);
  if (!os) return;
  try {
    await env.DB.prepare(
      `INSERT INTO event_devices (event_id, os, stage, n) VALUES (?, ?, ?, 1)
       ON CONFLICT (event_id, os, stage) DO UPDATE SET n = n + 1`,
    )
      .bind(eventId, os, stage)
      .run();
  } catch (err) {
    console.error("counting an event's device failed:", err);
  }
}

/** For the event's admin page: a row per system that has a number, in a fixed order; null with none. */
export async function eventDevices(env: Env, eventId: number): Promise<EventDevices | null> {
  const { results } = await env.DB.prepare("SELECT os, stage, n FROM event_devices WHERE event_id = ?")
    .bind(eventId)
    .all<{ os: string; stage: EventStage; n: number }>();
  if (results.length === 0) return null;
  return SYSTEMS.flatMap((os) => {
    const mine = results.filter((r) => r.os === os);
    if (mine.length === 0) return [];
    const of = (stage: EventStage) => mine.find((r) => r.stage === stage)?.n ?? 0;
    return [{ os, opened: of("opened"), shown: of("shown"), signed: of("signed") }];
  });
}
