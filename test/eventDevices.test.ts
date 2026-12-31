import { env, exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { EVENT_DEVICE_DAYS, eventDevices, systemOf } from "../src/worker/eventDevices";
import { tidyGroup } from "../src/worker/tidy";
import { approveMember, createTestEvent, ORIGIN, setUpAdmin, signedAs } from "./helpers";

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
const ANDROID =
  "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36";
const MAC =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15";

const post = async (asked: string, ua: string, body: unknown) => {
  const { path, cookie } = await signedAs(asked);
  return exports.default.fetch(`${ORIGIN}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie, Origin: ORIGIN, "User-Agent": ua },
    body: JSON.stringify(body),
  });
};

describe("an event's systems", () => {
  it("knows four kinds of system and nothing finer", () => {
    expect(systemOf(IPHONE)).toBe("ios");
    expect(systemOf(ANDROID)).toBe("android");
    expect(systemOf(MAC)).toBe("desktop");
    expect(systemOf("Mozilla/5.0 (PlayStation 5) AppleWebKit/605.1.15")).toBe("other");
    expect(systemOf("Mozilla/5.0 (compatible; Googlebot/2.1)")).toBeNull();
    expect(systemOf(undefined)).toBeNull();
  });

  it("counts per system who opened the event, saw it and signed up, and shows it to who runs the event", async () => {
    const ctx = await setUpAdmin();
    const ann = await approveMember(ctx, "Ann");
    const bob = await approveMember(ctx, "Bob");
    const e = await createTestEvent(ctx);
    const seen = (ua: string, stage: string) => post(`/api/public/events/${e.code}/seen`, ua, { stage });
    for (const stage of ["opened", "shown"]) expect((await seen(IPHONE, stage)).status).toBe(200);
    await seen(ANDROID, "opened");
    await seen(ANDROID, "opened");
    await seen(ANDROID, "opened");
    await seen(ANDROID, "shown");
    await seen(MAC, "opened");
    // Nothing else may be said, of no other event, and a crawler is nobody.
    expect((await seen(IPHONE, "signed")).status).toBe(404);
    expect((await post("/api/public/events/NO-SUCH/seen", IPHONE, { stage: "opened" })).status).toBe(404);
    await seen("Mozilla/5.0 (compatible; bingbot/2.0)", "opened");

    // A sign-up counts once; a change to it, or signing up again by a friend's name, does not.
    const signup = (base: string, ua: string, friends: string[] = []) =>
      post(`${base}/events/${e.id}/signup`, ua, { friends });
    expect((await signup(ann.base, IPHONE)).status).toBe(200);
    expect((await signup(ann.base, IPHONE, ["Cat"])).status).toBe(200);
    expect((await signup(bob.base, ANDROID)).status).toBe(200);

    const rows = [
      { os: "ios", opened: 1, shown: 1, signed: 1 },
      { os: "android", opened: 3, shown: 1, signed: 1 },
      { os: "desktop", opened: 1, shown: 0, signed: 0 },
    ];
    expect(await eventDevices(env, e.id)).toEqual(rows);
    const detail = await ctx.admin.call<{ devices: unknown }>(`${ctx.base}/events/${e.id}`);
    expect(detail.data.devices).toEqual(rows);

    // Kept 90 days past the event's end, and gone with the event.
    const end = (daysAgo: number) =>
      env.DB.prepare("UPDATE events SET end_at = ? WHERE id = ?")
        .bind(new Date(Date.now() - daysAgo * 86_400_000).toISOString(), e.id)
        .run();
    await end(EVENT_DEVICE_DAYS - 1);
    await tidyGroup(env);
    expect(await eventDevices(env, e.id)).toEqual(rows);
    await end(EVENT_DEVICE_DAYS + 1);
    await tidyGroup(env);
    expect(await eventDevices(env, e.id)).toBeNull();
  });
});
