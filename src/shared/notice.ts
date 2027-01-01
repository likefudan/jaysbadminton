/**
 * 群通知 (Ke Li 2026-12-31): what the Owner or an admin tells everyone in the group. The rules both the
 * form and the server go by, and how the text's few formats are written and read.
 */

/** A title's length: a full-width character (汉字) counts one, anything a keyboard's Latin row types half. */
export const NOTICE_TITLE_MAX = 40;
export const NOTICE_BODY_MAX = 2000;
export const NOTICE_PICTURES_MAX = 4;
/** A picture as it is sent, shrunk on the phone first (photo.ts: about 300 KB). */
export const NOTICE_PICTURE_BYTES = 900_000;
/** It may stand on top for at most this long. */
export const NOTICE_SHOW_DAYS_MAX = 90;
/** The form's start: a week from now. */
export const NOTICE_SHOW_DAYS = 7;
/** Kept among 历史活动 this long after it left the top, then deleted with its pictures. */
export const NOTICE_KEEP_DAYS = 183;

/** How long a title is, as NOTICE_TITLE_MAX counts: 「周六 Cup」 is 2 + 0.5 + 1.5 = 4. */
export function titleLength(title: string): number {
  let n = 0;
  for (const ch of title) n += ch.charCodeAt(0) < 0x2e80 && ch.length === 1 ? 0.5 : 1;
  return Math.ceil(n);
}

/*
 * The text's formats (Ke Li 2026-12-31: 「有没有可能支持一些基本的格式」): a line that starts with "# " is a
 * small heading, one that starts with "- " an item of a list, **…** is bold, and an https address is a
 * link. Everything else is the text as typed: nothing in it is ever read as HTML.
 */
export type NoticeInline = { text: string; bold?: true; link?: true };
export type NoticeBlock = { kind: "p" | "h"; parts: NoticeInline[] } | { kind: "ul"; items: NoticeInline[][] };

const LINK = /https?:\/\/[^\s<>"'，。；！？、）】》]+/g;

function links(text: string, bold: boolean): NoticeInline[] {
  const out: NoticeInline[] = [];
  let at = 0;
  for (const m of text.matchAll(LINK)) {
    // A full stop or bracket right after an address ends the sentence, not the address.
    const url = m[0].replace(/[.,;:!?)\]]+$/, "");
    if (m.index > at) out.push({ text: text.slice(at, m.index), ...(bold && { bold: true as const }) });
    out.push({ text: url, link: true, ...(bold && { bold: true as const }) });
    at = m.index + url.length;
  }
  if (at < text.length) out.push({ text: text.slice(at), ...(bold && { bold: true as const }) });
  return out;
}

export function noticeInline(line: string): NoticeInline[] {
  const out: NoticeInline[] = [];
  // Every second piece between ** is bold; a ** without its partner is the two stars it is.
  const pieces = line.split("**");
  if (pieces.length % 2 === 0) {
    const tail = pieces.splice(-2, 2);
    pieces.push(tail.join("**"));
  }
  pieces.forEach((p, i) => {
    if (p) out.push(...links(p, i % 2 === 1));
  });
  return out;
}

export function noticeBlocks(body: string): NoticeBlock[] {
  const blocks: NoticeBlock[] = [];
  for (const raw of body.split("\n")) {
    const line = raw.trimEnd();
    if (!line.trim()) continue;
    const last = blocks[blocks.length - 1];
    if (line.startsWith("- ")) {
      const item = noticeInline(line.slice(2));
      if (last?.kind === "ul") last.items.push(item);
      else blocks.push({ kind: "ul", items: [item] });
    } else if (line.startsWith("# ")) blocks.push({ kind: "h", parts: noticeInline(line.slice(2)) });
    else blocks.push({ kind: "p", parts: noticeInline(line) });
  }
  return blocks;
}

/** The text without its marks, for a push's body. */
export const noticePlain = (body: string) =>
  body
    .split("\n")
    .map((l) =>
      l
        .replace(/^(# |- )/, "")
        .split("**")
        .join("")
        .trim(),
    )
    .filter(Boolean)
    .join("\n");
