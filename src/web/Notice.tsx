import { useEffect, useState } from "preact/hooks";
import { type NoticeInline, noticeBlocks, titleLength } from "../shared/notice";
import { toLocal } from "../shared/time";
import type { Notice, NoticeSummary } from "../shared/types";
import { Load } from "./components";
import { GroupEdge, type GroupMark, GroupTag, groupLook } from "./groupMark";
import { useApi } from "./hooks";
import { t } from "./lang";
import { Panel } from "./Panel";

/*
 * 群通知 as a member sees it (Ke Li 2026-12-31). On 今天 it is a card the size of an event's, in the
 * group's tag colour, with the title alone; on 活动 a low row. Neither can be put away where it stands:
 * both open the one page of it, with the text and the pictures under the card like a letter, and only
 * there is 知道了（收进历史）. Who read it is kept on their own phone and nowhere else (collect as little
 * as possible), so another phone shows it once more. Past its time it is among 历史活动 for everyone.
 */

const KEY = "notices-away";
const MOST = 300;
const listeners = new Set<() => void>();
function awayNow(): string[] {
  try {
    const all: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(all) ? all.filter((k): k is string => typeof k === "string") : [];
  } catch {
    return [];
  }
}
/** `home` is the group's address ("/g/sv-weekend", "" on a website of its own): ids are a group's own. */
const keyOf = (home: string, id: number) => `${home.replace(/\/$/, "")}#${id}`;

export function putNoticeAway(home: string, id: number) {
  const all = awayNow().filter((k) => k !== keyOf(home, id));
  all.push(keyOf(home, id));
  try {
    localStorage.setItem(KEY, JSON.stringify(all.slice(-MOST)));
  } catch {
    // Nowhere to keep it: it is on top again on the next visit, until its time is up.
  }
  for (const f of listeners) f();
}

/** Whether this phone put a notice away; the page is drawn again when one is. */
export function useNoticesAway(): (home: string, id: number) => boolean {
  const [away, setAway] = useState(awayNow);
  useEffect(() => {
    const f = () => setAway(awayNow());
    listeners.add(f);
    return () => {
      listeners.delete(f);
    };
  }, []);
  return (home, id) => away.includes(keyOf(home, id));
}

/** Still on top by its own time. */
export const noticeOnTop = (n: Pick<NoticeSummary, "until">, at = Date.now()) => Date.parse(n.until) > at;

/** 「Jay · 12/29 15:30」: who sent it and when, by the group's clock; the year where it isn't this one. */
export function noticeBy(n: Pick<NoticeSummary, "by" | "at" | "zone">): string {
  const p = toLocal(n.at, n.zone);
  const [y, m, d] = p.date.split("-").map(Number);
  const day = `${y === new Date().getFullYear() ? "" : `${y}/`}${m}/${d} ${p.time}`;
  return n.by ? `${n.by} · ${day}` : day;
}

export const Megaphone = (props: { class?: string }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.8"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    class={props.class}
  >
    <path d="M4 10v4a1 1 0 0 0 1 1h2.5l7.5 4V5L7.5 9H5a1 1 0 0 0-1 1zM8 15.2l1 4.3h2.4l-.9-3.2M18.5 9.5a4 4 0 0 1 0 5" />
  </svg>
);

type Shown = { n: NoticeSummary; mark: GroupMark | null };

/** The card's top: whose it is, that it is a 群通知, and its title, which is all the card ever says. */
function Head({ n, mark, children }: Shown & { children?: preact.ComponentChildren }) {
  return (
    <>
      <Megaphone class="nt-horn" />
      <span class="sp-poster-top">
        {mark && <GroupTag name={mark.name} />}
        <span class="sp-chip">{t("群通知")}</span>
      </span>
      <span class={titleLength(n.title) > 16 ? "nt-title long" : "nt-title"}>{n.title}</span>
      <span class="sp-poster-foot">
        <span class="nt-by">{noticeBy(n)}</span>
        {children}
      </span>
    </>
  );
}

/** On 今天: as large as an event's card, in the group's tag colour; 详情 opens it. */
export function NoticeCard(props: Shown & { onOpen: () => void }) {
  return (
    <button type="button" class="sp-poster nt-card" style={groupLook(props.mark?.color)} onClick={props.onOpen}>
      <Head {...props}>
        <span class="sp-go">
          {t("详情")}
          <svg
            viewBox="0 0 24 24"
            width="14"
            height="14"
            fill="none"
            stroke="currentColor"
            stroke-width="3"
            aria-hidden="true"
          >
            <path d="M9 5l7 7-7 7" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </span>
      </Head>
    </button>
  );
}

/** On 活动 and among 历史活动: a low row, which opens it. `dated`: the day it was sent stands first, as on an event's row. */
export function NoticeRow(props: Shown & { onOpen: () => void; dated?: boolean }) {
  const { n, mark } = props;
  const p = toLocal(n.at, n.zone);
  const [, m, d] = p.date.split("-").map(Number);
  return (
    <button type="button" class="ec ec-cal nt-row" style={groupLook(mark?.color)} onClick={props.onOpen}>
      <GroupEdge />
      {props.dated ? (
        <span class="ec-date">
          <b>
            {m}/{d}
          </b>
          <span>{p.time}</span>
        </span>
      ) : (
        <Megaphone class="nt-icon" />
      )}
      <span class="rs-x">
        <strong>{n.title}</strong>
        <small>
          {props.dated && <span class="nt-kind">{t("群通知")}</span>}
          {mark && <GroupTag name={mark.name} />}
          {props.dated ? n.by : noticeBy(n)}
        </small>
      </span>
      <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" class="set-chev">
        <path d="M9 6l6 6-6 6" />
      </svg>
    </button>
  );
}

const Inline = ({ parts }: { parts: NoticeInline[] }) => (
  <>
    {parts.map((p, i) => {
      const text = p.link ? (
        <a href={p.text} target="_blank" rel="noreferrer noopener">
          {p.text.replace(/^https?:\/\//, "")}
        </a>
      ) : (
        p.text
      );
      // biome-ignore lint/suspicious/noArrayIndexKey: the parts of one line never change places
      return p.bold ? <b key={i}>{text}</b> : <span key={i}>{text}</span>;
    })}
  </>
);

/** The text with its few formats (shared/notice.ts): every word is drawn as text, never as HTML. */
export function NoticeText({ body }: { body: string }) {
  return (
    <div class="nt-text">
      {noticeBlocks(body).map((b, i) =>
        b.kind === "ul" ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: the blocks of one text never change places
          <ul key={i}>
            {b.items.map((item, j) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: as above
              <li key={j}>
                <Inline parts={item} />
              </li>
            ))}
          </ul>
        ) : b.kind === "h" ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: as above
          <h3 key={i}>
            <Inline parts={b.parts} />
          </h3>
        ) : (
          // biome-ignore lint/suspicious/noArrayIndexKey: as above
          <p key={i}>
            <Inline parts={b.parts} />
          </p>
        ),
      )}
    </div>
  );
}

/**
 * The one page of a notice: its card on top, the text and the pictures under it like a letter, and
 * 知道了（收进历史） while it is still on top here. `base` is the member's API of its group
 * ("/g/sv-weekend/api/m/session"), `home` the group's address.
 */
export function NoticeView(props: {
  base: string;
  home: string;
  id: number;
  mark: GroupMark | null;
  /** After 知道了: the page closes. */
  onAway: () => void;
}) {
  const [found] = useApi<Notice>(`${props.base}/notices/${props.id}`);
  const isAway = useNoticesAway();
  const [zoomed, setZoomed] = useState<number | null>(null);
  const src = (i: number) => `${props.base}/notices/${props.id}/pictures/${i}`;
  return (
    <Load result={found}>
      {(n) => (
        <div class="nt-page">
          <div class="sp-poster nt-card nt-head" style={groupLook(props.mark?.color)}>
            <Head n={n} mark={props.mark} />
          </div>
          <section class="card nt-letter">
            <NoticeText body={n.body} />
            {n.pictures > 0 && (
              <div class={n.pictures === 1 ? "nt-pics one" : "nt-pics"}>
                {Array.from({ length: n.pictures }, (_, i) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: a notice's pictures never change
                  <button key={i} type="button" onClick={() => setZoomed(i)} aria-label={t("看大图")}>
                    <img src={src(i)} alt="" loading="lazy" />
                  </button>
                ))}
              </div>
            )}
          </section>
          {noticeOnTop(n) && !isAway(props.home, n.id) && (
            <button
              type="button"
              class="button block"
              onClick={() => {
                putNoticeAway(props.home, n.id);
                props.onAway();
              }}
            >
              {t("知道了（收进历史）")}
            </button>
          )}
          {zoomed !== null && (
            <button type="button" class="nt-zoom" onClick={() => setZoomed(null)} aria-label={t("关闭")}>
              <img src={src(zoomed)} alt="" />
            </button>
          )}
        </div>
      )}
    </Load>
  );
}

/** The page of a notice over the page it was opened from (Rally's 今天, 活动 and 历史活动). */
export function NoticePanel(props: {
  base: string;
  home: string;
  id: number;
  mark: GroupMark | null;
  onClose: () => void;
}) {
  return (
    <Panel title={t("群通知")} label={t("群通知")} onClose={props.onClose}>
      <NoticeView {...props} onAway={props.onClose} />
    </Panel>
  );
}
