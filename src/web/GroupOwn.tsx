import type { ComponentType } from "preact";
import { useState } from "preact/hooks";
import type { MyEvent } from "../shared/types";
import { rallyHref } from "./AppTabs";
import { BASE } from "./base";
import { t } from "./i18n";
import { addMessages } from "./lang";
import { LeaveForm } from "./Leave";
import { capApp, openAppGroups } from "./native";
import { Panel } from "./Panel";
import { ROLES } from "./pages/rally/common";
import { Owing } from "./pages/Today";
import { useSiteTitle } from "./site";

/*
 * A group's 我的 beside Rally is the one page of that group for its member (Ke Li 2026-12-28: the page
 * between Rally's 我的群 and this one led here by two of its rows, so it went). What that page held and
 * this one lacked is here: bringing people in, running the group, what is owed, and leaving.
 */

const SHARE = <path d="M12 15V4M8 7.5L12 3.5l4 4M5.5 12v6.5a1.5 1.5 0 0 0 1.5 1.5h10a1.5 1.5 0 0 0 1.5-1.5V12" />;
const RUN = <path d="M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4" />;
const Glyph = (props: { d: preact.ComponentChildren }) => (
  <svg
    viewBox="0 0 24 24"
    width="18"
    height="18"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    {props.d}
  </svg>
);

/** Under the top card: 邀请朋友 for every member, 管理这个群 beside it for whoever runs the group; then what is owed. */
export function GroupActs(props: { role?: string; waiting?: number; events: MyEvent[] }) {
  const site = useSiteTitle();
  const [inviting, setInviting] = useState(false);
  // The invitation is Rally's own form; it and its texts come when it is first asked for, not with every 我的.
  const [Invite, setInvite] = useState<ComponentType<{ home: string; name: string }> | null>(null);
  const invite = () => {
    setInviting(true);
    if (Invite) return;
    void Promise.all([import("./pages/rally/Run"), import("./groupMessages")])
      .then(([run, texts]) => {
        addMessages(texts.GROUP_MESSAGES);
        setInvite(() => run.Invite);
      })
      .catch(() => setInviting(false));
  };
  const role = ROLES[props.role ?? ""];
  const owing = props.events.filter((e) => e.payment && e.payment.status !== "paid");
  return (
    <>
      <div class={role ? "go-acts" : "go-acts one"}>
        <button type="button" class="go-act" onClick={invite}>
          <i>
            <Glyph d={SHARE} />
          </i>
          <b>{t("邀请朋友加入")}</b>
          <small>{t("邀请码和二维码")}</small>
        </button>
        {role && (
          <a class="go-act" href="/admin/google">
            <i>
              <Glyph d={RUN} />
            </i>
            <b>{t("管理这个群")}</b>
            {props.waiting ? (
              <small class="go-wait">{t("{n} 人待审核", { n: props.waiting })}</small>
            ) : (
              <small>{t(role)}</small>
            )}
          </a>
        )}
      </div>
      {owing.length > 0 && <Owing events={owing} home />}
      {inviting && Invite && (
        <Panel title={site} label={t("邀请朋友加入")} onClose={() => setInviting(false)}>
          <Invite home={BASE} name={site} />
        </Panel>
      )}
    </>
  );
}

/** 退群, the last thing on the page (Ke Li 2026-12-26); having left, back to Rally's 我的, where the group no longer is. */
export function LeaveRow(props: { base: string }) {
  const site = useSiteTitle();
  const [leaving, setLeaving] = useState(false);
  return (
    <>
      <section class="card set-list no-icons go-leave">
        <div class="set-item">
          <button type="button" class="set-row set-out" onClick={() => setLeaving(true)}>
            <span class="set-label">{t("退出这个群")}</span>
          </button>
        </div>
      </section>
      {leaving && (
        <Panel title={t("退出这个群")} label={t("退出这个群")} onClose={() => setLeaving(false)}>
          <LeaveForm
            base={props.base}
            group={site}
            close={() => setLeaving(false)}
            onLeft={() => (capApp() ? openAppGroups("/me") : location.assign(rallyHref("me")))}
          />
        </Panel>
      )}
    </>
  );
}
