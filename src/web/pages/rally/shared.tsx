import { useEffect, useState } from "preact/hooks";
import { api } from "../../api";
import { ApplicationFields } from "../../ApplicationFields";
import { AppAccountSignIn } from "../../AppShell";
import { useAction } from "../../components";
import { fmtDate, t } from "../../lang";
import { capApp, enterAppGroup } from "../../native";
import { signInError } from "../Account";
import { Oops, Screen } from "../RallyLook";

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
  noFee: boolean;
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
 * group. They see when and where and how many are coming; 报名 signs them in, takes the same two
 * names as joining a group does, and signs them up in the same step, or once the group has approved
 * them. Someone in the group already goes on to the event's own page.
 */
export function SharedEvent(props: { token: string }) {
  const [ev, setEv] = useState<Shared | null>();
  const [done, setDone] = useState<Joined>();
  const [username, setUsername] = useState("");
  const [nickname, setNickname] = useState("");
  const [message, setMessage] = useState("");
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
  const card = (
    <div class="card rl-shared">
      <div class="rs-row rl-invited">
        <span class="rs-face g-face" style={`--g:${ev.color}`}>
          {[...ev.group][0]}
        </span>
        <span class="rs-x">
          <strong>{ev.group}</strong>
          <small>{t("邀请你参加活动")}</small>
        </span>
      </div>
      <h3>{ev.title || t("羽毛球活动")}</h3>
      <p class="rl-when">
        <strong>{fmtDate(ev.date, false)}</strong> {ev.startTime}–{ev.endTime}
      </p>
      <p>{ev.location}</p>
      <p class="muted small">
        {t("已报名 {n} 人", { n: ev.headcount })}
        {ev.noFee && ` · ${t("场地费自付")}`}
      </p>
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
  if (!ev.signedIn)
    return (
      <Screen title={t("活动")}>
        {card}
        <div class="card">
          <p>{t("登录或注册后就能报名。")}</p>
          {capApp() ? (
            <AppAccountSignIn />
          ) : (
            <>
              <Oops error={signInError()} />
              <a class="button block" href={`/api/auth/google?next=/e/${props.token}`} rel="external">
                {t("用 Google 登录")}
              </a>
            </>
          )}
        </div>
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
