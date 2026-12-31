import { api } from "./api";
import { Panel } from "./Panel";
import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import { shownInvite } from "../shared/invite";
import { eventCardText, inviteCardText, siteCardText, type CardText } from "../shared/shareCard";
import { tagShareColours } from "../shared/groupTags";
import { shareColours } from "../shared/themes";
import type { EventSummary } from "../shared/types";
import { CalendarButton, canAddToCalendar } from "./Calendar";
import { shareSite, siteTagColour, siteThemeId, useJoinPage, useSiteTitle } from "./site";
import { useMemberSession } from "./hooks";
import { CopyButton } from "./components";
import { currentLang, fmtDate, t, tm } from "./i18n";

const W = 1080;
const H = 1560;
const SC = `"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC"`;
const TC = `"PingFang TC", "Microsoft JhengHei", "Noto Sans CJK TC"`;
/** Traditional Chinese cards take the TC fonts first, so 掃碼報名 isn't drawn with Simplified glyph shapes. */
export const shareSans = () =>
  `-apple-system, ${currentLang() === "zh-TW" ? `${TC}, ${SC}` : `${SC}, ${TC}`}, sans-serif`;

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

/** Cuts text to fit maxWidth, ending in "…". */
export function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let s = text;
  while (s.length > 1 && ctx.measureText(`${s}…`).width > maxWidth) s = s.slice(0, -1);
  return `${s}…`;
}

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/**
 * Draws the 分享名片 as a PNG data URL: the logo and site title on the brand gradient, then a
 * white panel with the QR code and the link. The logo is the site's own /icon.svg, so a new logo
 * shows up here without touching this code. A group's picture is in its tag colour, with dark
 * words; `tag` is that of the group the card is for, when it is not the group this page is in
 * (建群's invitation). A website that is one group alone keeps its Owner's look.
 */
export async function drawShareCard(siteTitle: string, text: CardText, tag?: string): Promise<string> {
  const SANS = shareSans();
  const [QRCode, logo] = await Promise.all([import("qrcode"), loadImage("/icon.svg")]);
  // Level H survives the logo covering the middle.
  const qr = QRCode.create(text.url, { errorCorrectionLevel: "H" }).modules;
  await document.fonts?.ready;

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";

  const colours = tagShareColours(tag ?? siteTagColour()) ?? shareColours(siteThemeId());
  const words = colours.text ?? "#fff";
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, colours.from);
  bg.addColorStop(1, colours.to);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // The logo and words sit centred above the panel, which starts no higher than PANEL_TOP.
  const PANEL_TOP = 760;
  const wordsBottom = 470 + (text.heading ? 82 : 0) + 60 * text.lines.length;
  const shift = Math.max(0, (PANEL_TOP - 60 - wordsBottom) / 2);
  ctx.translate(0, shift);

  // Logo, lifted off the matching background by a white frame and a soft shadow.
  const L = 260;
  const lx = (W - L) / 2;
  const ly = 90;
  ctx.save();
  ctx.shadowColor = "rgba(20, 20, 30, 0.3)";
  ctx.shadowBlur = 40;
  ctx.shadowOffsetY = 12;
  ctx.fillStyle = "#fff";
  roundRect(ctx, lx - 10, ly - 10, L + 20, L + 20, 66);
  ctx.fill();
  ctx.restore();
  ctx.drawImage(logo, lx, ly, L, L);

  ctx.fillStyle = words;
  ctx.font = `700 76px ${SANS}`;
  ctx.fillText(fitText(ctx, siteTitle, W - 140), W / 2, 470);

  let y = 470;
  if (text.heading) {
    ctx.font = `600 50px ${SANS}`;
    y += 82;
    ctx.fillText(fitText(ctx, text.heading, W - 140), W / 2, y);
  }
  ctx.globalAlpha = 0.9;
  ctx.font = `400 38px ${SANS}`;
  for (const line of text.lines) {
    y += 60;
    ctx.fillText(fitText(ctx, line, W - 140), W / 2, y);
  }
  ctx.globalAlpha = 1;

  ctx.setTransform(1, 0, 0, 1, 0, 0);

  // White panel: the QR code and its hint. No link written out: the QR code is the link (Ke Li 2026-11-19).
  const px = 70;
  const pw = W - px * 2;
  const pTop = Math.max(y + 60, PANEL_TOP);
  const pBottom = H - 70;
  ctx.save();
  ctx.shadowColor = "rgba(20, 20, 30, 0.2)";
  ctx.shadowBlur = 30;
  ctx.shadowOffsetY = 8;
  ctx.fillStyle = "#fff";
  roundRect(ctx, px, pTop, pw, pBottom - pTop, 44);
  ctx.fill();
  ctx.restore();

  const Q = Math.min(540, pBottom - pTop - 190);
  const qy = pTop + 50;
  drawQr(ctx, qr, logo, (W - Q) / 2, qy, Q, colours.ink);

  ctx.fillStyle = "#222";
  ctx.font = `600 42px ${SANS}`;
  ctx.fillText(text.hint, W / 2, qy + Q + 80);

  return canvas.toDataURL("image/png");
}

/**
 * The QR code in the card's style: round dots shading outward from a dark centre to
 * the site's colour, rounded finder eyes, and the logo in the middle. Every colour stays dark enough on
 * white for phone cameras.
 */
export function drawQr(
  ctx: CanvasRenderingContext2D,
  m: { size: number; get(row: number, col: number): number },
  logo: HTMLImageElement,
  x: number,
  y: number,
  size: number,
  colours: readonly [string, string, string],
) {
  const n = m.size;
  const cell = size / n;
  const cx = x + size / 2;
  const cy = y + size / 2;
  const ink = ctx.createRadialGradient(cx, cy, 0, cx, cy, size * 0.72);
  ink.addColorStop(0, colours[0]);
  ink.addColorStop(0.55, colours[1]);
  ink.addColorStop(1, colours[2]);
  ctx.fillStyle = ink;

  const inEye = (r: number, c: number) => (r < 7 && c < 7) || (r < 7 && c >= n - 7) || (r >= n - 7 && c < 7);
  const hole = Math.ceil(n * 0.24) | 1; // odd, so it centres on a module
  const h0 = (n - hole) / 2;
  const inHole = (r: number, c: number) => r >= h0 && r < h0 + hole && c >= h0 && c < h0 + hole;

  const dark = (r: number, c: number) => !!m.get(r, c) && !inEye(r, c) && !inHole(r, c);
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (!dark(r, c)) continue;
      const mx = x + (c + 0.5) * cell;
      const my = y + (r + 0.5) * cell;
      // Round dots, a little larger toward the centre: the radial look. Each dot slightly
      // overlaps its neighbours so runs stay solid, which is what phone scanners need.
      const d = Math.hypot(mx - cx, my - cy) / (size / 2);
      const radius = cell * (0.6 - 0.08 * Math.min(1, d));
      ctx.beginPath();
      ctx.arc(mx, my, radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  for (const [r, c] of [
    [0, 0],
    [0, n - 7],
    [n - 7, 0],
  ] as const) {
    const ex = x + c * cell;
    const ey = y + r * cell;
    roundRect(ctx, ex, ey, 7 * cell, 7 * cell, 2.2 * cell);
    ctx.fill();
    ctx.fillStyle = "#fff";
    roundRect(ctx, ex + cell, ey + cell, 5 * cell, 5 * cell, 1.5 * cell);
    ctx.fill();
    ctx.fillStyle = ink;
    roundRect(ctx, ex + 2 * cell, ey + 2 * cell, 3 * cell, 3 * cell, 1 * cell);
    ctx.fill();
  }

  const L = (hole - 1) * cell;
  const lx = cx - L / 2;
  const ly = cy - L / 2;
  ctx.save();
  ctx.fillStyle = "#fff";
  roundRect(ctx, lx - cell * 0.4, ly - cell * 0.4, L + cell * 0.8, L + cell * 0.8, L * 0.26);
  ctx.fill();
  roundRect(ctx, lx, ly, L, L, L * 0.22);
  ctx.clip();
  ctx.drawImage(logo, lx, ly, L, L);
  ctx.restore();
}

/** The iOS share icon: a box with an arrow up. */
export function ShareGlyph() {
  return (
    <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true">
      <path d="M8.5 9.5H7a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-1.5" />
      <path d="M12 15V3" />
      <path d="M8.5 6.5 12 3l3.5 3.5" />
    </svg>
  );
}

/** 分享 (the share icon and the word) that opens the 分享名片: an image to long-press and save or forward. */
export function ShareCardButton(props: { text: CardText }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button class="share-site" type="button" onClick={() => setOpen(true)}>
        <ShareGlyph />
        {t("分享")}
      </button>
      {open && <ShareCardSheet {...props} onClose={() => setOpen(false)} />}
    </>
  );
}

/**
 * 分享 of the group itself, at the bottom of its pages. One of a website's groups is joined only with
 * an invite code (Ke Li 2026-12-26), so there the picture is the invitation: today's code, and a QR code
 * of the join address with the code in it, the same as Rally's 邀请 gives. For its members only, as
 * nobody else has a code to give. On a website of one group, as before: the group's own address.
 */
export function GroupShareButton() {
  const [open, setOpen] = useState(false);
  const invited = !!useJoinPage();
  const member = useMemberSession();
  if (!invited) return <ShareCardButton text={siteCardText(shareSite(), t)} />;
  if (member !== "member") return null;
  return (
    <>
      <button class="share-site" type="button" onClick={() => setOpen(true)}>
        <ShareGlyph />
        {t("邀请朋友加入")}
      </button>
      {open && <InviteSheet onClose={() => setOpen(false)} />}
    </>
  );
}

type GroupInvite = { code: string; endsOn: string; link: string };
function InviteSheet(props: { onClose: () => void }) {
  const site = useSiteTitle();
  const [invite, setInvite] = useState<GroupInvite | null>();
  const [error, setError] = useState("");
  useEffect(() => {
    api<{ invite: GroupInvite | null }>("/api/m/session/invite").then(
      (r) => setInvite(r.invite),
      (e: unknown) => setError(e instanceof Error ? e.message : String(e)),
    );
  }, []);
  const [, m, d] = (invite?.endsOn ?? "").split("-").map(Number);
  const until = t("有效期至 {date}", { date: `${m}/${d}` });
  return (
    <Panel title={t("邀请朋友加入")} label={t("邀请朋友加入")} onClose={props.onClose}>
      {error ? (
        <p class="error" role="alert">
          {tm(error)}
        </p>
      ) : invite === undefined ? (
        <p class="muted">{t("正在生成…")}</p>
      ) : invite === null ? (
        <ShareCardView site={site} text={siteCardText(shareSite(), t)} />
      ) : (
        <>
          <ShareCardView site={site} text={inviteCardText(invite.link, shownInvite(invite.code), until, t)} />
          <p class="invite-code">
            <strong>{shownInvite(invite.code)}</strong>
            <small>
              {until} · {t("每天自动换新码")}
            </small>
          </p>
          <div class="share-actions">
            <CopyButton
              text={[
                t("邀请你加入「{name}」", { name: site }),
                `${t("邀请码")} ${shownInvite(invite.code)}，${until}`,
                invite.link,
              ].join("\n")}
              label={t("复制邀请")}
            />
          </div>
        </>
      )}
    </Panel>
  );
}

/**
 * The action row inside a public event card: 加入日历 (a menu of Apple 日历 / Outlook and Google 日历)
 * and 分享名片, side by side with no row title. 加入日历 only while the event is still ahead; 分享名片
 * only while sign-up is open (报名中): a closed, cancelled or billed event has nobody left to invite.
 * Cards with a coloured top put both in the corner instead: {@link CardCornerIcons}.
 */
export function EventActions(props: { e: EventSummary }) {
  const e = props.e;
  const [open, setOpen] = useState(false);
  const calendar = canAddToCalendar(e);
  const share = e.status === "open";
  if (!calendar && !share) return null;
  return (
    <div class="calendar">
      {calendar && <CalendarButton e={e} />}
      {share && (
        <button class="calendar-link" type="button" onClick={() => setOpen(true)}>
          {t("分享")}
        </button>
      )}
      {open && <EventShareSheet e={e} onClose={() => setOpen(false)} />}
    </div>
  );
}

/**
 * The top right corner of an event card with a coloured top: 加入日历 as a calendar icon (when
 * `calendar` allows and the event is still ahead), then 分享名片 as the share icon.
 */
export function CardCornerIcons(props: { e: EventSummary; calendar: boolean }) {
  const calendar = props.calendar && canAddToCalendar(props.e);
  if (!calendar && props.e.status !== "open") return null;
  return (
    <span class="corner-icons">
      {calendar && <CalendarButton e={props.e} icon />}
      <ShareIconButton e={props.e} />
    </span>
  );
}

/** 分享 as the iOS share icon (a box with an arrow up), in the top corner of an open event's card. */
export function ShareIconButton(props: { e: EventSummary }) {
  const [open, setOpen] = useState(false);
  if (props.e.status !== "open") return null;
  return (
    <>
      <button class="share-icon" type="button" aria-label={t("分享")} title={t("分享")} onClick={() => setOpen(true)}>
        <ShareGlyph />
      </button>
      {open && <EventShareSheet e={props.e} onClose={() => setOpen(false)} />}
    </>
  );
}

/** What the group says about passing this event on outside (src/worker/eventShares.ts). */
type EventShare = { state: "on"; url: string } | { state: "off" } | { state: "ended" } | null;

/**
 * 分享 of one event. Among the groups of this website the picture's QR code and 分享链接 are the
 * event's own share link (Ke Li 2026-12-26), which shows that event alone to people outside the
 * group and names neither the group nor the event. Where sharing outside is off, or this event's
 * link was ended, the sheet says so. On a website of one group, as before: the event's page.
 */
function EventShareSheet(props: { e: EventSummary; onClose: () => void }) {
  const e = props.e;
  const [share, setShare] = useState<EventShare | undefined>();
  useEffect(() => {
    api<{ share: EventShare }>(`/api/m/session/events/${e.id}/share`).then(
      (r) => setShare(r.share),
      () => setShare(null),
    );
  }, [e.id]);
  const site = useSiteTitle();
  const text = eventCardText(shareSite(), e, t, (d) => fmtDate(d, false));
  // One panel throughout: a second one opened in its place would be closed by the first one leaving.
  return (
    <Panel title={t("分享")} label={t("分享")} onClose={props.onClose}>
      {share === undefined ? (
        <p class="muted">{t("正在生成…")}</p>
      ) : share?.state === "off" ? (
        <p class="muted">{t("这个群的活动只在群内可见，不能分享到群外。")}</p>
      ) : share?.state === "ended" ? (
        <p class="muted">{t("这场活动的分享链接已被负责人关闭。")}</p>
      ) : (
        <ShareCardView site={site} text={share ? { ...text, url: share.url } : text} />
      )}
    </Panel>
  );
}

function ShareCardSheet(props: { text: CardText; onClose: () => void }) {
  const site = useSiteTitle();
  return (
    <Panel title={t("分享")} label={t("分享")} onClose={props.onClose}>
      <ShareCardView site={site} text={props.text} />
    </Panel>
  );
}

/**
 * The share image and what is under it (the hint, 分享链接, 分享二维码): what the 分享 sheet shows, and
 * the invitation of a group just made, so the two are one picture (Ke Li 2026-12-26).
 */
/** `children`: what goes under the picture, which comes in with it instead of being pushed down by it. */
export function ShareCardView(props: { site: string; text: CardText; tag?: string; children?: ComponentChildren }) {
  const [png, setPng] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    drawShareCard(props.site, props.text, props.tag).then(setPng, () => setFailed(true));
  }, [props.site, props.text.url, props.tag]);

  const words = [props.text.heading || props.site, ...props.text.lines].filter(Boolean).join("\n");
  if (failed)
    return (
      <>
        <p class="muted">{t("名片生成失败，请刷新后再试。")}</p>
        {props.children}
      </>
    );
  if (!png) return <p class="muted">{t("正在生成…")}</p>;
  return (
    <>
      <img class="sharecard" src={png} alt={t("分享")} />
      <SystemShare png={png} name={props.site} words={words} url={props.text.url} />
      {props.children}
    </>
  );
}

type Sharing = Navigator & {
  share?: (data: { files?: File[]; title?: string; text?: string; url?: string }) => Promise<void>;
  canShare?: (data: { files?: File[] }) => boolean;
};

/** A data: URL as a file, without fetch (the page's CSP doesn't allow fetching data: URLs). */
function pngFile(png: string, name: string): File {
  const bytes = atob(png.slice(png.indexOf(",") + 1));
  const buf = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) buf[i] = bytes.charCodeAt(i);
  return new File([buf], `${name}.png`, { type: "image/png" });
}

/**
 * Under a share image: 分享链接 and 分享二维码 each open the phone's own share sheet, with AirDrop,
 * 信息, 微信 and the rest (Ke Li 2026-11-19: the share icon still opens this page first). Pressing and
 * holding the image to save it stays, with its hint. Where the browser has no share sheet (most
 * computers, WeChat's built-in browser) a button it can't do isn't shown.
 * The file is made before the tap, so the share starts right inside the tap, which Safari requires.
 */
export function SystemShare(props: {
  png: string;
  name: string;
  words?: string;
  url?: string;
  imageLabel?: string;
  /** Shown first in the row of buttons, such as the 年度回顾's 显示二维码 switch. */
  lead?: ComponentChildren;
}) {
  const nav = navigator as Sharing;
  const [file, setFile] = useState<File | null>(null);
  useEffect(() => {
    try {
      const f = pngFile(props.png, props.name.replace(/[\\/:*?"<>|]/g, "").trim() || "share");
      setFile(nav.canShare?.({ files: [f] }) ? f : null);
    } catch {
      setFile(null);
    }
  }, [props.png, props.name]);
  const share = (data: Parameters<NonNullable<Sharing["share"]>>[0]) => {
    // A closed sheet rejects with AbortError; nothing to say either way.
    nav.share?.(data).catch(() => {});
  };
  const link = props.url && nav.share;
  return (
    <>
      <p class="muted small center">{t("手机上长按图片即可保存")}</p>
      {(props.lead || file || link) && (
        <div class="share-actions">
          {props.lead}
          {link && (
            <button
              class="button block"
              type="button"
              onClick={() => share({ title: props.name, text: props.words, url: props.url })}
            >
              {t("分享链接")}
            </button>
          )}
          {file && (
            <button
              class={link ? "button secondary block" : "button block"}
              type="button"
              onClick={() => share({ files: [file] })}
            >
              {props.imageLabel ?? t("分享二维码")}
            </button>
          )}
        </div>
      )}
    </>
  );
}
