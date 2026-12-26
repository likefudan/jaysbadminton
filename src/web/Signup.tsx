import { useEffect, useState } from "preact/hooks";
import type { GuestChoice, MyEvent } from "../shared/types";
import { api } from "./api";
import { ask } from "./ask";
import { useAction } from "./components";
import { friendCount } from "./events";
import { type FriendSlot, FriendsEditor, fromSlots, toSlots } from "./FriendsEditor";
import { t } from "./i18n";
import { buzz } from "./native";
import { StayPicker } from "./Stay";

/**
 * 报名 / 修改 / 取消报名: the one form for it, on an event's card in its group (pages/Member.tsx) and
 * in the sheet over Rally's cards (pages/rally/signup.tsx), so signing up is the same wherever it is
 * done (Ke Li 2026-12-26). `base` is the member's API in the event's group ("/api/m/session", or with
 * the group's address before it from a page outside the group); the server decides what is allowed.
 */
export function SignupForm(props: {
  base: string;
  e: MyEvent;
  /** Saved or cancelled: the form is done with. */
  onDone: () => void;
  /** While something is being saved, so whatever holds the form doesn't close under it. */
  onBusy?: (busy: boolean) => void;
}) {
  const e = props.e;
  const signedUp = e.selfSignedUp;
  // 带群友: someone else brought them and pays; they can only say they're not coming (Ke Li).
  const brought = e.broughtBy;
  const nFriends = friendCount(e);
  // Whoever runs it may hang friends under a member who isn't coming: they are on the bill, not the list.
  const friendsOnly = !signedUp && nFriends > 0;
  // Signing up keeps the friends already under them; a fresh sign-up starts with none.
  const [friends, setFriends] = useState<FriendSlot[]>(() =>
    signedUp || friendsOnly ? toSlots(e.myFriends ?? [], e.myGuests) : [],
  );
  // 在场时间: optional 到 / 走 (Ke Li 2026-11-06).
  const [stay, setStay] = useState(e.myStay ?? { arrive: null, leave: null });
  const { busy, error, run } = useAction();
  useEffect(() => props.onBusy?.(busy), [busy]);

  const choices = () => api<{ members: GuestChoice[] }>(`${props.base}/events/${e.id}/guests`).then((r) => r.members);

  async function save() {
    if (await run(() => api(`${props.base}/events/${e.id}/signup`, { ...fromSlots(friends), ...stay }))) {
      buzz();
      props.onDone();
    }
  }
  async function cancel() {
    // Friends hung under them go too, the ones added for them from the admin page included (Ke Li's call),
    // and the group members they bring.
    const n = nFriends;
    const question = brought
      ? t("确定不去了吗？")
      : friendsOnly
        ? t("把名下的 {n} 个朋友从名单上去掉？", { n })
        : n
          ? t("取消你自己和名下 {n} 个朋友的报名？", { n })
          : t("确定取消报名吗？");
    if (!(await ask(question))) return;
    if (await run(() => api(`${props.base}/events/${e.id}/cancel`, {}))) props.onDone();
  }

  return (
    <>
      {!brought && (
        <>
          <StayPicker start={e.startTime} end={e.endTime} value={stay} onChange={setStay} />
          <FriendsEditor
            friends={friends}
            max={Math.max(e.friendCap, nFriends)}
            onChange={setFriends}
            choices={choices}
          />
        </>
      )}
      {error && <p class="error">{error}</p>}
      {!brought && (
        <button type="button" class="button block" disabled={busy} onClick={save}>
          {signedUp ? t("保存修改") : t("确认报名")}
        </button>
      )}
      {/* 取消报名 only shows once they tap 修改 (Ke Li 2026-11-07). */}
      {(signedUp || friendsOnly || brought) && (
        <button type="button" class="button danger block" disabled={busy} onClick={cancel}>
          {brought ? t("我不去了") : friendsOnly ? t("去掉这些朋友") : t("取消报名")}
        </button>
      )}
    </>
  );
}

/** The ✕ at a sheet's top right (12/24 component standard). */
export function SheetClose(props: { disabled?: boolean; onClick: () => void }) {
  return (
    <button type="button" class="sp-sheet-x" aria-label={t("返回")} disabled={props.disabled} onClick={props.onClick}>
      <svg viewBox="0 0 14 14" width="13" height="13" aria-hidden="true">
        <path d="M2 2l10 10M12 2L2 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
      </svg>
    </button>
  );
}
