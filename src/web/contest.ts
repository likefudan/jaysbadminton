import { FORMAT_ZH, KIND_RULE, KIND_ZH, SCORING_ZH, playersPerSide } from "../shared/tournament";
import { usd } from "../shared/settle";
import type { MyEvent, Tournament } from "../shared/types";
import { t } from "./i18n";

// What an event's card and its sign-up form say of a 比赛 themselves. The 比赛's own parts (the stage, the
// draw, the matches, the partner picker) are in Tournament.tsx, which downloads only at a 比赛 (heavy.ts).

/** 混双 · 一男一女，或两位女生: the one line that says who may enter. */
export const kindLine = (kind: Tournament["kind"]) => `${t(KIND_ZH[kind])} · ${t(KIND_RULE[kind])}`;

/** 4 队 · 循环赛 · 一局 21 分 · 每人 $20: how it is played, on the event's card. */
export function contestFacts(e: MyEvent, tn: Tournament): string[] {
  return [
    tn.count > 0 ? t("{n} 队", { n: tn.count }) : "",
    tn.format ? t(FORMAT_ZH[tn.format]) : "",
    t(SCORING_ZH[tn.scoring]),
    e.entryFeeCents ? t("每人 {amount}", { amount: usd(e.entryFeeCents).replace(/\.00$/, "") }) : "",
  ].filter(Boolean);
}

/** Whom someone signing up for doubles plays with: a group member, a friend by name, or nobody yet. */
export type PartnerPick = { mode: "member"; id: string | null } | { mode: "friend"; name: string } | { mode: "none" };

export function partnerNow(e: MyEvent): PartnerPick {
  const p = e.tournament?.myPartner;
  if (p?.id) return { mode: "member", id: p.id };
  if (p) return { mode: "friend", name: e.myFriends?.[0] ?? "" };
  return e.selfSignedUp ? { mode: "none" } : { mode: "member", id: null };
}

/** The question the form of a doubles 比赛 asks for itself: who one may pick. */
export const partnerAsks = (base: string, e: MyEvent): string[] => {
  const tn = e.tournament;
  return tn && !tn.drawn && !e.broughtBy && playersPerSide(tn.kind) === 2 ? [`${base}/events/${e.id}/partners`] : [];
};
