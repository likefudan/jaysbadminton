import { usd } from "../../../shared/settle";
import { useEffect, useState } from "preact/hooks";
import { api } from "../../api";
import { ApplicationFields } from "../../ApplicationFields";
import { AppAccountSignIn } from "../../AppShell";
import { useAction } from "../../components";
import { fmtDate, t } from "../../lang";
import { capApp, enterAppGroup } from "../../native";
import { signInError } from "../Account";
import { Oops, Screen } from "../RallyLook";
import { GroupEdge, GroupTag, groupLook } from "../../groupMark";
import { inWeChat, WeChatSheet } from "../../WeChat";
import { CourtLines } from "../Today";
import { dayWord, todayIs } from "./sport";

/** What an event's share link shows (/api/groups/shared/<token>): that event, and nothing else of its group. */
interface Shared {
  group: string;
  color: string;
  review: boolean;
  title: string;
  date: string;
  startTime: string;
  endTime: string;
  location: string;
  address?: string;
  noFee: boolean;
  /** 比赛报名费 for each player; null for an ordinary event. */
  entryFeeCents: number | null;
  headcount: number;
  signedIn: boolean;
  mine: { pending: boolean; page: string } | null;
}
interface Joined {
  state: "pending" | "member" | "signed";
  name: string;
  page?: string;
}

/**
 * 分享活动 (Ke Li 2026-12-26): the page behind an event's share link, for people who are not in the
 * group. They see when and where (the address whole) and how many are coming, on a card like the
 * app's large ones (Ke Li 2026-12-29); 报名 signs them in, takes the same two
 * names as joining a group does, and signs them up in the same step, or once the group has approved
 * them. Someone in the group already goes on to the event's own page.
 */
export function SharedEvent(props: { token: string }) {
  const [ev, setEv] = useState<Shared | null>();
  const [done, setDone] = useState<Joined>();
  const [username, setUsername] = useState("");
  const [nickname, setNickname] = useState("");
  const [message, setMessage] = useState("");
  const [steps, setSteps] = useState(false);
  const { busy, error, run } = useAction();
  const path = `/api/groups/shared/${props.token}`;
  useEffect(() => {
    api<Shared>(path).then(setEv, () => setEv(null));
  }, [path]);
  const open = (page: string) => {
    const at = /^(\/g\/[^/]+)(\/.*)$/.exec(page);
    if (capApp() && at) return enterAppGroup(location.origin + at[1], at[2]);
    location.assign(page);
  };
  async function join(e?: Event) {
    e?.preventDefault();
    const res = await run(() => api<Joined>(`${path}/join`, { username, wechatNickname: nickname, message }));
    if (res) setDone(res);
  }
  if (ev === undefined) return <Screen title={t("活动")}>{null}</Screen>;
  if (ev === null)
    return (
      <Screen title={t("活动")}>
        <div class="card">
          <h3>{t("这个链接已经失效")}</h3>
          <p>{t("活动已经结束或不再接受报名。想参加以后的活动，请向群友要一个邀请码。")}</p>
          <a class="button block" href="/groups">
            {t("好")}
          </a>
        </div>
      </Screen>
    );
  const today = todayIs();
  // WeChat's own browser can't sign in with Google: there 报名 shows the way to Safari / the browser.
  const signIn = (e: Event) => {
    if (!inWeChat()) return;
    e.preventDefault();
    setSteps(true);
  };
  // The app's own large card (sport.tsx Hero), so the page looks like the app it leads into.
  const card = (
    <div class="sp-poster rs-hero rl-shared" style={groupLook(ev.color)}>
      <GroupEdge />
      <CourtLines />
      <span class="sp-poster-top">
        <span class="sp-chip">{t("报名中")}</span>
        <span class="sp-kicker">{fmtDate(ev.date, false)}</span>
      </span>
      <span class="sp-poster-when">
        {dayWord(ev.date, today)}
        <small>
          {ev.startTime}–{ev.endTime}
        </small>
      </span>
      <span class="sp-poster-what">
        {ev.title || ev.location}
        {ev.title && ev.location && ` · ${ev.location}`}
      </span>
      {ev.address && <span class="sp-poster-where">{ev.address}</span>}
      <span class="sp-poster-foot">
        <GroupTag name={ev.group} />
        <span>
          {t("{n} 人", { n: ev.headcount })}
          {ev.noFee && ` · ${t("场地费自付")}`}
          {!!ev.entryFeeCents && ` · ${t("报名费每人 {amount}", { amount: usd(ev.entryFeeCents) })}`}
        </span>
        {!ev.signedIn && !capApp() && (
          <a class="sp-go" href={`/api/auth/google?next=/e/${props.token}`} rel="external" onClick={signIn}>
            {t("报名")}
          </a>
        )}
      </span>
    </div>
  );
  const result =
    done ??
    (ev.mine && !ev.mine.pending ? ({ state: "member", name: ev.group, page: ev.mine.page } as Joined) : undefined);
  if (result)
    return (
      <Screen title={t("活动")}>
        {card}
        <div class="card">
          <h3>
            {result.state === "signed"
              ? t("报名成功")
              : result.state === "pending"
                ? t("已申请加入「{name}」", { name: result.name })
                : t("你已经在这个群里了。")}
          </h3>
          <p>
            {result.state === "signed"
              ? t("你已加入「{name}」，这场活动也报上了。", { name: result.name })
              : result.state === "pending"
                ? t("审核通过后会自动为你报名这场活动；如果那时报名已截止，会在通知里告诉你。")
                : t("到活动页面报名或修改报名。")}
          </p>
          {result.page && result.state !== "pending" ? (
            <button type="button" class="button block" onClick={() => open(result.page!)}>
              {t("打开活动页面")}
            </button>
          ) : (
            <a class="button block" href="/groups">
              {t("好")}
            </a>
          )}
        </div>
      </Screen>
    );
  // Not signed in: 报名 on the card is the way in, as on the app's own cards.
  if (!ev.signedIn)
    return (
      <Screen title={t("活动")}>
        {card}
        <Oops error={signInError()} />
        {capApp() ? <AppAccountSignIn /> : <p class="muted small rl-shared-note">{t("用 Google 登录后就能报名。")}</p>}
        {steps && <WeChatSheet signup onClose={() => setSteps(false)} />}
      </Screen>
    );
  // Waiting for the group's review already: one tap asks for this event too.
  if (ev.mine?.pending)
    return (
      <Screen title={t("活动")}>
        {card}
        <div class="card">
          <p>{t("你的入群申请已经提交，请等待审核。")}</p>
          <Oops error={error} />
          <button type="button" class="button block" disabled={busy} onClick={() => join()}>
            {t("通过后为我报名")}
          </button>
        </div>
      </Screen>
    );
  return (
    <Screen title={t("活动")}>
      {card}
      <form onSubmit={join}>
        <div class="card">
          <ApplicationFields
            username={username}
            setUsername={setUsername}
            nickname={nickname}
            setNickname={setNickname}
            message={message}
            setMessage={setMessage}
          />
          <Oops error={error} />
          <button class="button block" type="submit" disabled={busy || !username.trim() || !nickname.trim()}>
            {ev.review ? t("申请加入并报名") : t("加入并报名")}
          </button>
          <p class="muted small">
            {ev.review ? t("这个群需要审核。通过后自动为你报名这场活动。") : t("提交后就加入这个群，并报上这场活动。")}
          </p>
        </div>
      </form>
    </Screen>
  );
}
