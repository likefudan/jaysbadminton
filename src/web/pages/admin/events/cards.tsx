import { useEffect, useRef, useState } from "preact/hooks";
import { AI_PRICES, type PhotoUsage } from "../../../../shared/ai";
import { CourtCombo } from "../../../CourtCombo";
import type {
  AuditEntry,
  EventDetail,
  EventDevices,
  MemberSummary,
  OrganizersBlock,
  GuestChoice,
  RosterEntry,
} from "../../../../shared/types";
import { BOOKED_COURTS_MAX, BOOKED_COURT_MAX } from "../../../../shared/types";
import { api } from "../../../api";
import { Card, copyText, Empty, Field, Load, useAction } from "../../../components";
import { OwnerSecret } from "../../AdminPin";
import { type FriendSlot, FriendsEditor, fromSlots, toSlots } from "../../../FriendsEditor";
import { useApi } from "../../../hooks";
import { t, fmtDate, fmtInstant, tk } from "../../../i18n";
import { ask } from "../../../ask";

export const count = (n: number) => n.toLocaleString("en-US");
export const dollars = (n: number) => (n > 0 && n < 0.01 ? "< $0.01" : `$${n.toFixed(2)}`);

const SYSTEM_NAMES = { ios: "iPhone / iPad", android: tk("安卓"), desktop: tk("电脑"), other: tk("其他系统") };

/**
 * 系统 (Ke Li 2026-12-29: 「目的是知道比如安卓那边出问题了」): per kind of system, how often the event's page
 * was opened, how often the event then showed, and how many signed up. Where clearly fewer showed than
 * opened, that system has trouble, and the row says so. Totals of nobody (src/worker/eventDevices.ts).
 */
export function DevicesCard(props: { d: EventDevices }) {
  // One that did not show may have closed the page too soon: two or more, and at least three in ten.
  const lost = (r: EventDevices[number]) => {
    const n = r.opened - r.shown;
    return n >= 2 && n * 10 >= r.opened * 3 ? n : 0;
  };
  return (
    <Card title={t("系统")}>
      <table class="device-table">
        <thead>
          <tr>
            <th />
            <th>{t("打开活动")}</th>
            <th>{t("正常显示")}</th>
            <th>{t("报名")}</th>
          </tr>
        </thead>
        <tbody>
          {props.d.map((r) => (
            <tr key={r.os} class={lost(r) ? "bad" : undefined}>
              <td>{t(SYSTEM_NAMES[r.os])}</td>
              <td>{count(r.opened)}</td>
              <td>{count(r.shown)}</td>
              <td>{count(r.signed)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {props.d.filter(lost).map((r) => (
        <p class="error small device-lost" key={r.os}>
          {t("{system}有 {n} 次打开了但没有显示出活动", { system: t(SYSTEM_NAMES[r.os]), n: lost(r) })}
        </p>
      ))}
    </Card>
  );
}

/**
 * 拍照登记用量 (Ke Li, 2026-11-03): photos read, tokens and an estimated price, for the Owner, admins
 * and the event's organizer to see. Only a number to know: nobody is charged for it.
 */
export function PhotoUsageCard(props: { u: PhotoUsage }) {
  const u = props.u;
  const models = (cost: boolean) => [...new Set(u.rows.filter((r) => (r.cost !== null) === cost).map((r) => r.model))];
  // The website's own prices where it sets them (Rally's 全站设置), else the list's.
  const prices = u.prices ?? AI_PRICES;
  const priced = models(true).filter((m) => prices[m]);
  const unpriced = models(false);
  return (
    <Card title={t("拍照登记用量")}>
      <div class="usage-tiles">
        <div>
          <b>{count(u.photos)}</b>
          <span>{t("张照片")}</span>
        </div>
        <div>
          <b>{count(u.tokens)}</b>
          <span>token</span>
        </div>
        <div>
          <b>{u.cost === null ? "—" : `≈ ${dollars(u.cost)}`}</b>
          <span>{u.cost !== null && unpriced.length > 0 ? t("估价（不全）") : t("估价")}</span>
        </div>
      </div>
      {u.rows.map((r) => (
        <div class="usage-row" key={`${r.model} ${r.effort} ${r.fallback}`}>
          <span>
            {r.model} · {r.fallback ? t("备用") : r.effort}
          </span>
          <span>{t("{n} 张", { n: count(r.calls) })}</span>
          <span class="muted">{t("{input} 入 / {output} 出", { input: count(r.input), output: count(r.output) })}</span>
          <span>{r.cost === null ? "—" : dollars(r.cost)}</span>
        </div>
      ))}
      <p class="muted small">
        {u.failed > 0 && t("其中 {failed} 张识别失败（也计入用量）。", { failed: u.failed })}
        {priced.length > 0 &&
          t(u.prices ? tk("按网站设置的单价估算：{prices}。") : tk("按 Anthropic 公开价估算：{prices}。"), {
            prices: priced
              .map((m) => {
                const p = prices[m]!;
                return t("{name} 每百万 token 输入 {input}、输出 {output}", {
                  name: p.name,
                  input: `$${p.input}`,
                  output: `$${p.output}`,
                });
              })
              .join(t("；")),
          })}
        {unpriced.length > 0 && t("{models} 没有价格，只算了 token。", { models: unpriced.join(t("、")) })}
        {t("实际账单以 Azure 为准。")}
      </p>
    </Card>
  );
}

/** 操作记录: who changed what on this event, newest first. Loaded only once opened. */
export function AuditList(props: { eb: string; e: EventDetail }) {
  const [log, reload] = useApi<{ entries: AuditEntry[] }>(`${props.eb}/audit`);
  // The page reloads the event after every change; the log follows it.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) first.current = false;
    else reload();
  }, [props.e]);
  return (
    <Load result={log}>
      {({ entries }) =>
        entries.length === 0 ? (
          <Empty>{t("还没有记录")}</Empty>
        ) : (
          <ul class="audit">
            {entries.map((a) => (
              <li key={a.id}>
                <small class="muted">
                  {fmtInstant(a.at)} · {a.actor}
                </small>
                <div>{a.detail}</div>
              </li>
            ))}
          </ul>
        )
      }
    </Load>
  );
}

/** 转交 (Owner): another organizer or the Owner runs it; before Finalize the money goes with it. */
export function Transfer(props: {
  eb: string;
  e: EventDetail;
  owner: MemberSummary | undefined;
  organizers: OrganizersBlock;
  onDone: () => void;
}) {
  const e = props.e;
  const choices = [
    ...(props.owner
      ? [{ id: props.owner.id, label: t("群主（{name}）", { name: props.owner.username }), ready: true }]
      : []),
    ...props.organizers.list.map((o) => ({ id: o.id, label: o.username, ready: o.paymentReady })),
  ].filter((c) => c.id !== e.manager.id);
  const [to, setTo] = useState("");
  const { busy, error, run } = useAction();
  const finalized = e.status === "finalized";
  async function submit() {
    const target = choices.find((c) => c.id === to);
    if (!target) return;
    const money = finalized
      ? t("账单已经发出，收款人仍是 {name}，只换负责人。", { name: e.payee.name })
      : t("收款人也一起换成 {label}，结算后成员把钱付给他（{payee}本人和挂在名下的朋友也要付）。", {
          label: target.label,
          payee: e.payee.name,
        }) +
        (target.ready ? "" : `\n\n${t("{label} 还没填好收款设置，填好之前这场不能结算。", { label: target.label })}`);
    if (!(await ask(t("把这场活动转给 {label}？\n\n{money}", { label: target.label, money })))) return;
    if (await run(() => api(`${props.eb}/transfer`, { to }))) {
      setTo("");
      props.onDone();
    }
  }
  return (
    <Card>
      <p>
        {e.noFee
          ? t("负责人：{name}", { name: e.manager.name })
          : t("负责人：{manager} · 收款人：{payee}", { manager: e.manager.name, payee: e.payee.name })}
      </p>
      {choices.length > 0 && (
        <>
          <label class="field">
            <span>{t("转给")}</span>
            <select value={to} onChange={(ev) => setTo((ev.target as HTMLSelectElement).value)}>
              <option value="">{t("选择一位组织者或群主")}</option>
              {choices.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
          <p class="muted small">
            {finalized
              ? t("已经结算：只换负责人，钱仍然付给原来的收款人，直到收齐。")
              : t("还没结算：负责人和收款人一起换。")}
          </p>
          {error && <p class="error">{error}</p>}
          <button type="button" class="button secondary block" disabled={busy || !to} onClick={submit}>
            {t("转交")}
          </button>
        </>
      )}
    </Card>
  );
}

/** 从数据库永久删除: for test events and other history. Asks for the admin password, then confirms once more. */
export function DeleteEvent(props: { eb: string; e: EventDetail; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const { busy, error, run } = useAction();
  const label = `${fmtDate(props.e.date)}${props.e.title ? `「${props.e.title}」` : ""}`;

  async function submit(ev: Event) {
    ev.preventDefault();
    if (!(await ask(t("最后确认：永久删除 {label} 这次活动？删除后无法恢复。", { label })))) return;
    if (await run(() => api(`${props.eb}/delete`, { password }))) props.onDone();
  }

  return (
    <Card title={t("危险操作")}>
      {!open ? (
        <>
          <p class="muted small">
            {t(
              "比如测试用的活动。只有已收齐归档或已取消的活动可以删除。删除后不再计入排行榜、成员花费和 Google Sheets 同步。",
            )}
          </p>
          <button type="button" class="button danger block" onClick={() => setOpen(true)}>
            {t("从数据库永久删除")}
          </button>
        </>
      ) : (
        <form onSubmit={submit}>
          <p class="error">{t("这次活动的报名名单、账单、付款记录和匹配到的 Venmo 收款都会被一并删除，无法恢复。")}</p>
          <OwnerSecret base={props.eb.replace(/\/events\/\d+$/, "")} value={password} onInput={setPassword} />
          {error && <p class="error">{error}</p>}
          <button type="submit" class="button danger block" disabled={busy || !password}>
            {t("永久删除")}
          </button>
          <button class="button secondary block" type="button" onClick={() => setOpen(false)}>
            {t("取消")}
          </button>
        </form>
      )}
    </Card>
  );
}

/**
 * 我的报名: whoever is on the admin page (the Owner, or the organizer running it) plays too, and signs
 * up here rather than through a member link. Editable until Finalize (after the deadline as well,
 * since they can change the roster anyway).
 */
export function MySignup(props: {
  eb: string;
  e: EventDetail;
  members: MemberSummary[];
  me: MemberSummary | undefined;
  /** 群主 / 管理员 / 负责人: why they may still change their sign-up after it closed. */
  title: string;
  onDone: () => void;
}) {
  const { e, me } = props;
  const mine = me ? e.roster.filter((r) => r.memberId === me.id && !r.paidBy) : [];
  const signedUp = mine.some((r) => r.friendIndex === 0);
  // 带群友: the group members they bring, then friends by name.
  const myGuests = me ? e.roster.filter((r) => r.paidBy === me.id) : [];
  const myFriends = [...myGuests, ...mine.filter((r) => r.friendIndex > 0)];
  const broughtBy = me ? e.roster.find((r) => r.memberId === me.id && r.paidBy)?.paidByName : undefined;
  // Unnamed friends show as "<name>的朋友<n>"; edit them as blank again.
  const current = () =>
    toSlots(
      mine
        .filter((r) => r.friendIndex > 0)
        .map((r) =>
          // The server names them in Chinese whatever the page's language (worker/events.ts friendName).
          r.name === `${r.memberName}${tk("的朋友")}${r.friendIndex}` ? "" : r.name,
        ),
      myGuests.map((r) => ({ id: r.memberId, name: r.name })),
    );
  const [editing, setEditing] = useState(false);
  const [friends, setFriends] = useState<FriendSlot[]>(current);
  const { busy, error, run } = useAction();
  const canEdit = e.status === "open" || e.status === "closed";
  if (!me) return null;

  async function save() {
    if (await run(() => api(`${props.eb}/self-signup`, fromSlots(friends)))) {
      setEditing(false);
      props.onDone();
    }
  }
  async function cancel() {
    if (
      !(await ask(
        myFriends.length ? t("取消你自己和带的 {n} 个朋友的报名？", { n: myFriends.length }) : t("取消你自己的报名？"),
      ))
    )
      return;
    if (await run(() => api(`${props.eb}/self-cancel`, {}))) props.onDone();
  }

  const status = broughtBy
    ? t("✓ {broughtBy} 带你报名，费用由 {broughtBy} 付", { broughtBy })
    : signedUp
      ? myFriends.length
        ? t("✓ 你已报名，带 {n} 个朋友（{names}）", {
            n: myFriends.length,
            names: myFriends.map((r) => r.name).join(t("、")),
          })
        : t("✓ 你已报名")
      : myFriends.length
        ? t("你没有报名，但名单上有你带的 {n} 个朋友", { n: myFriends.length })
        : t("你还没有报名");

  return (
    <Card>
      {!editing && <p class={signedUp || broughtBy ? "ok" : "muted"}>{status}</p>}
      {canEdit && editing && (
        <>
          <FriendsEditor
            friends={friends}
            max={null}
            onChange={setFriends}
            choices={async () => guestChoices(props.members, e.roster, me.id)}
          />
          {error && <p class="error">{error}</p>}
          <button type="button" class="button block" disabled={busy} onClick={save}>
            {signedUp ? t("保存修改") : t("确认报名")}
          </button>
          <button type="button" class="button secondary block" disabled={busy} onClick={() => setEditing(false)}>
            {t("取消")}
          </button>
        </>
      )}
      {canEdit && !editing && !broughtBy && (
        <>
          {error && <p class="error">{error}</p>}
          {signedUp ? (
            <div class="inline">
              <button
                type="button"
                class="button secondary"
                onClick={() => {
                  setFriends(current());
                  setEditing(true);
                }}
              >
                {t("修改")}
              </button>
              <button type="button" class="button danger" disabled={busy} onClick={cancel}>
                {t("取消报名")}
              </button>
            </div>
          ) : (
            <button
              type="button"
              class="button block"
              onClick={() => {
                setFriends(current());
                setEditing(true);
              }}
            >
              {t("报名")}
            </button>
          )}
        </>
      )}
    </Card>
  );
}

/**
 * 预定场地: the hall's court numbers, any time before Finalize. Pick several from the dropdown, or
 * type one and press 添加 (or Enter).
 */
export function BookedCourts(props: { eb: string; e: EventDetail; onDone: () => void }) {
  const saved = props.e.courts;
  const [courts, setCourts] = useState<number[]>(saved);
  const [typed, setTyped] = useState("");
  const [note, setNote] = useState("");
  const { busy, error, run } = useAction();
  // Back in step after a save (or someone else's) reloads the event.
  useEffect(() => setCourts(saved), [saved.join()]);
  const put = (list: number[]) => setCourts([...new Set(list)].sort((a, b) => a - b));
  const toggle = (n: number) => {
    setNote("");
    put(courts.includes(n) ? courts.filter((x) => x !== n) : [...courts, n]);
  };
  function addTyped() {
    const n = Number(typed.trim());
    if (!typed.trim()) return;
    if (!Number.isInteger(n) || n < 1 || n > BOOKED_COURT_MAX) {
      setNote(t("场地编号请填 1–{BOOKED_COURT_MAX}", { BOOKED_COURT_MAX }));
      return;
    }
    setNote("");
    setTyped("");
    if (!courts.includes(n)) put([...courts, n]);
  }
  const changed = courts.join() !== saved.join();
  const tooMany = courts.length > BOOKED_COURTS_MAX;
  return (
    <Card>
      {/* One element either way: swapping it would move the box below and close its list. */}
      <div class="chips booked-courts">
        {courts.length ? (
          courts.map((n) => (
            <span class="chip-wrap" key={n}>
              <span class="chip on">{t("{n} 号", { n })}</span>
              <button type="button" class="chip-remove" aria-label={t("去掉 {n} 号", { n })} onClick={() => toggle(n)}>
                ✕
              </button>
            </span>
          ))
        ) : (
          <span class="muted">{t("还没有填场地")}</span>
        )}
      </div>
      <div class="booked-add">
        <CourtCombo
          id="booked-court-no"
          label={t("添加场地")}
          placeholder={t("选择或输入 1–{BOOKED_COURT_MAX}", { BOOKED_COURT_MAX })}
          toggleLabel={t("选择场地")}
          value={typed}
          onInput={setTyped}
          list={BOOKED_COURT_MAX}
          max={BOOKED_COURT_MAX}
          isOn={(n) => courts.includes(n)}
          onPick={(n) => {
            setTyped("");
            toggle(n);
          }}
          multi
          onEnter={addTyped}
        />
        {typed.trim() && (
          <button type="button" class="button secondary block" onClick={addTyped}>
            {t("添加 {n} 号", { n: typed.trim() })}
          </button>
        )}
      </div>
      {note && <p class="error">{note}</p>}
      {tooMany && <p class="error">{t("最多 {n} 块场地", { n: BOOKED_COURTS_MAX })}</p>}
      {error && <p class="error">{error}</p>}
      <button
        type="button"
        class="button block"
        disabled={busy || !changed || tooMany}
        onClick={async () => {
          if (await run(() => api(`${props.eb}/courts`, { courts }))) props.onDone();
        }}
      >
        {t("保存场地")}
      </button>
    </Card>
  );
}

export function Reopen(props: { eb: string; e: EventDetail; onDone: () => void }) {
  const [date, setDate] = useState(props.e.date);
  const [time, setTime] = useState(props.e.startTime);
  const { busy, error, run } = useAction();
  return (
    <Card>
      <div class="inline">
        <Field label={t("截止日期")} type="date" value={date} onInput={setDate} />
        <Field label={t("截止时间")} type="time" value={time} onInput={setTime} />
      </div>
      {error && <p class="error">{error}</p>}
      <button
        type="button"
        class="button secondary block"
        disabled={busy}
        onClick={async () => {
          if (await run(() => api(`${props.eb}/reopen`, { date, time }))) props.onDone();
        }}
      >
        {t("重新开放")}
      </button>
    </Card>
  );
}

/**
 * 选群友 on the admin page, from the member list it already has: every active member but the one
 * bringing them, and whether (and why not) they can be brought.
 */
export function guestChoices(members: MemberSummary[], roster: RosterEntry[], bringer: string): GuestChoice[] {
  return members
    .filter((m) => m.status === "active" && !m.deletedAt && m.id !== bringer)
    .sort((a, b) => a.username.localeCompare(b.username, "en", { sensitivity: "base" }))
    .map((m) => {
      const own = roster.find((r) => r.memberId === m.id && r.friendIndex === 0);
      const on = roster.some((r) => r.memberId === m.id);
      return {
        id: m.id,
        name: m.username,
        state: !on ? "free" : own?.paidBy === bringer ? "mine" : own?.paidBy ? "brought" : "on",
        by: own?.paidBy && own.paidBy !== bringer ? own.paidByName : null,
      };
    });
}

export function AddPeople(props: {
  eb: string;
  members: MemberSummary[];
  /** Who is adding: shown as （我） in the list. */
  me: string | null;
  roster: RosterEntry[];
  payee: EventDetail["payee"];
  onDone: () => void;
}) {
  const [memberId, setMemberId] = useState("");
  const [includeSelf, setIncludeSelf] = useState(true);
  const [friends, setFriends] = useState<FriendSlot[]>([]);
  const { busy, error, run } = useAction();
  const onRoster = new Set(props.roster.filter((r) => r.friendIndex === 0).map((r) => r.memberId));
  const selfAvailable = memberId !== "" && !onRoster.has(memberId);
  // Brought by someone (带群友): they can't bring anyone themselves.
  const brought = props.roster.some((r) => r.memberId === memberId && r.paidBy);

  async function add() {
    const ok = await run(() =>
      api(`${props.eb}/roster/add`, { memberId, includeSelf: includeSelf && selfAvailable, ...fromSlots(friends) }),
    );
    if (ok) {
      setMemberId("");
      setFriends([]);
      setIncludeSelf(true);
      props.onDone();
    }
  }

  return (
    <Card>
      <label class="field">
        <span>{t("成员")}</span>
        <select
          value={memberId}
          onChange={(e) => {
            setMemberId((e.target as HTMLSelectElement).value);
            // Group members picked for someone else don't carry over to the next one.
            setFriends((f) => f.filter((s) => !s.guest));
          }}
        >
          <option value="">{t("请选择")}</option>
          {props.members.map((m) => (
            <option key={m.id} value={m.id}>
              {m.username}
              {m.id === props.me ? t("（我）") : ""}
            </option>
          ))}
        </select>
      </label>
      {selfAvailable && (
        <label class="check">
          <input
            type="checkbox"
            checked={includeSelf}
            onChange={(e) => setIncludeSelf((e.target as HTMLInputElement).checked)}
          />
          {t("这个成员本人也来")}
        </label>
      )}
      <FriendsEditor
        friends={friends}
        max={null}
        onChange={setFriends}
        label={t("挂在他名下的朋友")}
        choices={memberId && !brought ? async () => guestChoices(props.members, props.roster, memberId) : undefined}
      />
      {error && <p class="error">{error}</p>}
      <button
        type="button"
        class="button block"
        disabled={busy || !memberId || (!(includeSelf && selfAvailable) && friends.length === 0)}
        onClick={add}
      >
        {t("添加")}
      </button>
    </Card>
  );
}

/**
 * 无需收款: no 结算 card. It ends an hour after its end time by itself, or now with the button,
 * and goes to history with nothing to collect.
 */
export function EndNoFee(props: { eb: string; e: EventDetail; onDone: () => void }) {
  const { busy, error, run } = useAction();
  async function end() {
    if (!(await ask(t("结束后活动存进历史活动，名单不能再改。确定结束吗？")))) return;
    if (await run(() => api(`${props.eb}/end`, {}))) props.onDone();
  }
  return (
    <Card title={t("无需收款")}>
      <p>
        {t("大家在球场各付各的，这次活动不用结算。活动结束 1 小时后（{time}）会自动结束，存进历史活动。", {
          time: fmtInstant(props.e.autoEndAt),
        })}
      </p>
      {error && <p class="error">{error}</p>}
      {props.e.status === "closed" && (
        <button type="button" class="button block" disabled={busy} onClick={end}>
          {t("现在结束活动")}
        </button>
      )}
    </Card>
  );
}

/** 运动风: the little drawing on one of the event's everyday jobs. */
export function ActIcon(props: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <path
        d={props.d}
        fill="none"
        stroke="currentColor"
        stroke-width="1.9"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
    </svg>
  );
}

/** 运动风: 复制链接 as one of the jobs; says 已复制 for a moment. */
export function CopyAct(props: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        if (await copyText(props.text)) {
          setDone(true);
          setTimeout(() => setDone(false), 2000);
        }
      }}
    >
      <ActIcon d="M9 9h10v11H9zM5 15V4h10" />
      {done ? t("已复制") : t("复制链接")}
    </button>
  );
}
