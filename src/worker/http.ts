import type { ContentfulStatusCode } from "hono/utils/http-status";

/** An error whose Chinese message is safe to show to the user as-is. */
export class HttpError extends Error {
  constructor(
    public status: ContentfulStatusCode,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

export const invalidLink = () => new HttpError(404, "invalid_link", "链接无效，请联系群主");
export const badRequest = (message: string) => new HttpError(400, "bad_request", message);

/** Reads a JSON body, treating anything malformed as an empty object so field checks report it. */
export async function readJson(req: Request): Promise<Record<string, unknown>> {
  try {
    const body = await req.json();
    return body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/**
 * The bytes of a JPEG that came as base64, or an error the person can read: `taken` for a photo
 * just taken (to take again), otherwise one that was picked (to pick another).
 */
export function jpegBytes(v: unknown, maxBytes: number, taken: boolean): Uint8Array {
  const format = () => badRequest(taken ? "照片格式不对，请重新拍一张" : "照片格式不对，请换一张");
  if (typeof v !== "string" || !v) throw badRequest("请选择一张照片");
  let bytes: Uint8Array;
  try {
    bytes = Uint8Array.from(atob(v), (c) => c.charCodeAt(0));
  } catch {
    throw format();
  }
  if (bytes.length > maxBytes) throw badRequest(taken ? "照片太大了，请重新拍一张" : "照片太大了，请换一张");
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) throw format();
  return bytes;
}

/** For what only a group under /g/ has: any other site answers as if the address were not there. */
export function groupsOnly(env: { GROUP?: unknown }): void {
  if (!env.GROUP) throw new HttpError(404, "not_found", "找不到这个地址");
}

/** A number as it came, or the number a string spells (NaN where it spells none). */
/** A number from a request. An empty box is not a number: Number("") and Number(null) would make it 0. */
export const num = (v: unknown) => {
  if (typeof v === "number") return v;
  return v === null || (typeof v === "string" && v.trim() === "") ? Number.NaN : Number(v);
};

export const str = (v: unknown): string => (typeof v === "string" ? v : "");
