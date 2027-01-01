import { useState } from "preact/hooks";
import type { EventLikes, MyEvent } from "../shared/types";
import { api } from "./api";
import { Avatar } from "./Avatar";
import { Load, useAction } from "./components";
import { useApi } from "./hooks";
import { t, tx } from "./i18n";
import { Panel } from "./Panel";
import { titleText } from "./titleText";
import { Oops } from "./ui/Oops";

export const HeartIcon = (props: { size?: number; filled?: boolean }) => (
  <svg class="heart" viewBox="0 0 24 24" width={props.size ?? 18} height={props.size ?? 18} aria-hidden="true">
    <path
      fill={props.filled === false ? "none" : "currentColor"}
      stroke="currentColor"
      stroke-width={props.filled === false ? 2 : 0}
      stroke-linejoin="round"
      d="M12 20.5s-7.5-4.6-9.2-9.4C1.6 7.6 3.9 4 7.4 4c2 0 3.6 1.1 4.6 2.7C13 5.1 14.6 4 16.6 4c3.5 0 5.8 3.6 4.6 7.1-1.7 4.8-9.2 9.4-9.2 9.4z"
    />
  </svg>
);

/**
 * 点赞 at the foot of an event card (Ke Li 2026-11-11): once it is over, likes for others who
 * played, up to a share of them, for some hours (both in 设置). Anonymous (her pick): they see how many they got, never from whom.
 */
export function LikeRow(props: { base: string; e: MyEvent; onChange: () => void; compact?: boolean }) {
  const l = props.e.likes;
  const [open, setOpen] = useState(false);
  if (!l || (!l.open && l.received === 0 && l.given === 0)) return null;
  const got = l.got?.length > 0 && (
    <p class="like-got">
      {l.got.map((x) => (
        // One that has been stopped since is still theirs, in grey.
        <span key={x.id} class={x.off ? "off" : undefined}>
          {titleText(x)} ×{x.n}
        </span>
      ))}
    </p>
  );
  const panel = open && (
    <LikePanel
      base={props.base}
      eventId={props.e.id}
      onClose={() => {
        setOpen(false);
        props.onChange();
      }}
    />
  );
  // 近期, under the card (Ke Li 2027-01-01: 「不需要小字，排成一行就行了」): what one got, then what one can do.
  if (props.compact) {
    const gave = t("你点了 {n} 个赞", { n: l.given });
    const does = l.given > 0 ? t("修改") : t("点个赞");
    const words =
      l.received > 0 ? (
        <>
          {tx("收到 {n} 个赞", { n: <b class="kcal-num">{l.received}</b> })}
          {l.open && <i>{does}</i>}
        </>
      ) : l.given > 0 ? (
        gave
      ) : (
        does
      );
    return (
      <>
        {l.open ? (
          <button
            type="button"
            class={`kcal-chip like-chip${l.given > 0 ? "" : " todo"}`}
            aria-label={l.given > 0 ? t("修改") : t("点个赞")}
            onClick={() => setOpen(true)}
          >
            <HeartIcon size={16} filled={l.received > 0} />
            <span>{words}</span>
          </button>
        ) : (
          <span class="kcal-chip like-chip">
            <HeartIcon size={16} filled={l.received > 0} />
            <span>{words}</span>
          </span>
        )}
        {got}
        {panel}
      </>
    );
  }
  return (
    <div class="kcal-foot like-foot">
      <div class="kcal-row like-row">
        <HeartIcon filled={l.received > 0} />
        <span class="kcal-text">
          {l.received > 0
            ? tx("收到 {n} 个赞", { n: <b class="kcal-num">{l.received}</b> })
            : l.open
              ? t("给一起打球的人点个赞")
              : t("这场没有收到赞")}
          <small>
            {l.given > 0
              ? t("你点了 {n} 个赞", { n: l.given })
              : l.open
                ? t("你还能点 {n} 个，匿名", { n: l.max })
                : t("你没有点赞")}
          </small>
        </span>
        {l.open &&
          (l.given > 0 ? (
            <button type="button" class="link-button" onClick={() => setOpen(true)}>
              {t("修改")}
            </button>
          ) : (
            <button type="button" class="button" onClick={() => setOpen(true)}>
              {t("点个赞")}
            </button>
          ))}
      </div>
      {got}
      {panel}
    </div>
  );
}

function LikePanel(props: { base: string; eventId: number; onClose: () => void }) {
  const url = `${props.base}/events/${props.eventId}/likes`;
  const [res] = useApi<EventLikes>(url);
  return (
    <Panel title={t("点赞")} label={t("点赞")} onClose={props.onClose}>
      <Load result={res}>{(d) => <LikePicker url={url} initial={d} />}</Load>
    </Panel>
  );
}

function LikePicker(props: { url: string; initial: EventLikes }) {
  const [d, setD] = useState(props.initial);
  const { busy, error, run } = useAction();
  // Fewer than given once the share or the players change: none left, the likes given stay.
  const left = Math.max(0, d.max - d.given);
  // Whom the 称号 strip is about: the one just liked, or someone liked before and tapped again.
  const [about, setAbout] = useState<string | null>(null);
  const who = d.open ? d.people.find((p) => p.id === about && p.liked) : undefined;
  async function send(to: string, on: boolean, titles?: string[]) {
    const next = await run(() => api<EventLikes>(props.url, { to, on, titles }));
    if (!next) return;
    setD(next);
    setAbout(on ? to : null);
  }
  return (
    <div class={`like-panel${who ? " titling" : ""}`}>
      <p class="like-intro">
        {t("给这场打得开心的球友点个赞，最多 {n} 个。对方只看到收到几个赞和什么称号，不会知道是谁点的。", { n: d.max })}
      </p>
      <p class="like-left">
        {d.open
          ? left > 0
            ? tx("还能点 {n} 个", { n: <b>{left}</b> })
            : t("{n} 个赞都点完了，点已赞的人可以撤回", { n: d.given })
          : t("点赞已截止，活动结束后 {n} 小时内可以点赞", { n: d.hours })}
      </p>
      <Oops error={error} />
      {d.people.length === 0 ? (
        <p class="muted">{t("这场没有其他人可以点赞")}</p>
      ) : (
        <ul class="like-grid">
          {d.people.map((p) => {
            const full = !p.liked && left <= 0;
            return (
              <li key={p.id}>
                <button
                  type="button"
                  class={`like-person${p.liked ? " on" : ""}`}
                  aria-pressed={p.liked}
                  disabled={busy || !d.open || full}
                  onClick={() => (p.liked ? setAbout(p.id) : send(p.id, true))}
                >
                  <span class="like-face">
                    <Avatar src={p.avatar} name={p.name} size={56} />
                    <span class="like-badge">
                      <HeartIcon size={14} filled={p.liked} />
                    </span>
                  </span>
                  <span class="like-name">{p.name}</span>
                  {d.titleList
                    .filter((x) => p.has.includes(x.id))
                    .map((x) => (
                      <span key={x.id} class="like-title">
                        {titleText(x)}
                      </span>
                    ))}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {/* 称号 (Ke Li 2026-12-30): none, or as many as the group lets a like carry; a second tap takes one off. */}
      {who && (
        <section class="like-strip" aria-label={t("给{name}一个称号", { name: who.name })}>
          <div class="like-strip-head">
            <b>{t("给{name}一个称号", { name: who.name })}</b>
            <small>{d.titleMax > 1 ? t("可选，最多 {n} 个", { n: d.titleMax }) : t("可选")}</small>
            <button type="button" class="link-button" disabled={busy} onClick={() => send(who.id, false)}>
              {t("收回赞")}
            </button>
          </div>
          <div class="like-titles">
            {d.titleList
              // A stopped one only where this like has it, so it can be taken off.
              .filter((x) => !x.off || who.has.includes(x.id))
              .map((x) => {
                const on = who.has.includes(x.id);
                // One to a like: another takes its place. More: full until one is taken off.
                const full = !on && d.titleMax > 1 && who.has.length >= d.titleMax;
                const next = on ? who.has.filter((id) => id !== x.id) : d.titleMax > 1 ? [...who.has, x.id] : [x.id];
                return (
                  <button
                    key={x.id}
                    type="button"
                    aria-pressed={on}
                    disabled={busy || full}
                    onClick={() => send(who.id, true, next)}
                  >
                    {titleText(x)}
                  </button>
                );
              })}
          </div>
        </section>
      )}
    </div>
  );
}
