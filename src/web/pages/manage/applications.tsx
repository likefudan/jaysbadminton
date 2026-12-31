import { Row } from "../../ui/Row";
import { Oops } from "../../ui/Oops";
import { GroupRow, type OneOfAll } from "./groups";
import { type At, type Home, ROOT, SITE, type Waiting, Words, day, dayTime, people, tabsOf, waited } from "./common";
import { useState } from "preact/hooks";
import { useLocation } from "preact-iso";
import { groupNo } from "../../../shared/groupNumber";
import { api } from "../../api";
import { ask } from "../../ask";
import { useAction } from "../../components";
import { useApi } from "../../hooks";
import { t, tk } from "../../lang";
import type { Application } from "../Groups";
import { zoneLabel } from "../../zones";
import { Head, Nothing, Screen, Tag, Wait } from "../RallyLook";

export const MINE = tk("这是你自己的申请，要由别人审核。");

/** An application that says all the group needs has its group made by the approval. */
export const sureToApprove = (a: Application) =>
  a.groupSlug ? tk("通过「{name}」的建群申请？通过后群马上建好。") : tk("通过「{name}」的建群申请？");

/** The applications waiting, the oldest first, each to approve here or look into. */
export function WaitingList(props: { reload: () => void; first?: number }) {
  const [list, again] = useApi<Waiting[]>("/api/groups/applications");
  const { busy, error, run } = useAction();
  async function approve(a: Waiting) {
    if (!(await ask(t(sureToApprove(a), { name: a.groupName })))) return;
    await run(() => api(`/api/groups/applications/${a.id}/approve`, {}));
    // Also after an error: someone else may have decided it meanwhile.
    again();
    props.reload();
  }
  return (
    <>
      <Oops error={error} />
      <Wait result={list}>
        {(all) =>
          all.length === 0 ? (
            <Nothing title={t("没有申请")} />
          ) : (
            all.slice(0, props.first).map((a) => (
              <article class="card" key={a.id}>
                <h3>{a.groupName}</h3>
                <p>{a.name}</p>
                <p class="muted">
                  {a.groupSlug && `${a.groupSlug} · `}
                  {a.place} · {people(a.size)} · {t("等了 {time}", { time: waited(a.appliedAt) })}
                </p>
                <p>{a.intro}</p>
                {a.mine && <p class="muted">{t(MINE)}</p>}
                <div class="rl-two">
                  <a class="button secondary" href={`${ROOT}/applications/${a.id}`}>
                    {t("看详情")}
                  </a>
                  {!a.mine && (
                    <button type="button" class="button" disabled={busy} onClick={() => void approve(a)}>
                      {t("通过")}
                    </button>
                  )}
                </div>
              </article>
            ))
          )
        }
      </Wait>
    </>
  );
}

export interface NewName {
  id: number;
  slug: string;
  number: number | null;
  oldName: string;
  newName: string;
  askedBy: string;
  askedAt: string;
  mine: boolean;
}
/**
 * 改群名 (Ke Li 2026-12-24): the new names that wait, each to let through or not. The group keeps the name
 * it has until then; its 群号 and number stay whatever is decided.
 */
export function RenameList(props: { reload: () => void }) {
  const [list, again] = useApi<NewName[]>("/api/groups/renames");
  const { busy, error, run } = useAction();
  async function decide(r: NewName, yes: boolean) {
    const sure = yes
      ? t("把「{old}」改名为「{name}」？通过后各处马上显示新名字。", { old: r.oldName, name: r.newName })
      : t("不让「{old}」改名为「{name}」？这个群继续用现在的名字。", { old: r.oldName, name: r.newName });
    if (!(await ask(sure))) return;
    await run(() => api(`/api/groups/renames/${r.id}/${yes ? "approve" : "reject"}`, {}));
    // Also after an error: someone else may have decided it meanwhile.
    again();
    props.reload();
  }
  return (
    <>
      <Oops error={error} />
      <Wait result={list}>
        {(all) =>
          all.map((r) => (
            <article class="card" key={r.id}>
              <p class="muted">{t("改群名")}</p>
              <h3>
                {r.oldName} → {r.newName}
              </h3>
              <p class="muted">
                {r.number !== null && `${groupNo(r.number)} · `}
                {r.slug} · {r.askedBy} · {t("等了 {time}", { time: waited(r.askedAt) })}
              </p>
              {r.mine && <p class="muted">{t("这是你自己群的改名申请，要由别人审核。")}</p>}
              <div class="rl-two">
                {r.mine ? (
                  <a class="button secondary" href={`${ROOT}/groups/${r.slug}`}>
                    {t("看这个群")}
                  </a>
                ) : (
                  <>
                    <button
                      type="button"
                      class="button secondary"
                      disabled={busy}
                      onClick={() => void decide(r, false)}
                    >
                      {t("不通过")}
                    </button>
                    <button type="button" class="button" disabled={busy} onClick={() => void decide(r, true)}>
                      {t("通过")}
                    </button>
                  </>
                )}
              </div>
            </article>
          ))
        }
      </Wait>
    </>
  );
}

export const Both = (props: { home: Home; on: "applications" | "decided" }) => (
  <nav class="rl-seg" aria-label={t("建群申请")}>
    <a href={`${ROOT}/applications`} aria-current={props.on === "applications" ? "page" : undefined}>
      {t("待审核")} {props.home.pending + props.home.renames || ""}
    </a>
    <a href={`${ROOT}/decided`} aria-current={props.on === "decided" ? "page" : undefined}>
      {t("审核过的")}
    </a>
  </nav>
);

export function Applications({ home, reload }: At) {
  return (
    <Screen title={t("建群申请")} back={[SITE, t("全站管理")]} tabs={tabsOf(home)}>
      <Both home={home} on="applications" />
      {home.renames > 0 && <RenameList reload={reload} />}
      {(home.pending > 0 || home.renames === 0) && <WaitingList reload={reload} />}
    </Screen>
  );
}

export interface Done {
  id: number;
  groupName: string;
  status: "approved" | "rejected";
  name: string;
  decidedAt: string;
  decidedBy: string | null;
  note: string | null;
  slug: string | null;
}
export function Decided({ home }: At) {
  const { query } = useLocation();
  const mine = query.by === "me";
  const [list] = useApi<Done[]>(`/api/groups/applications/decided${mine ? "?by=me" : ""}`);
  const about = (a: Done) => ({ name: a.name, date: day(a.decidedAt), who: a.decidedBy ?? "" });
  return (
    <Screen title={mine ? t("我审核过的") : t("建群申请")} back={[SITE, t("全站管理")]} tabs={tabsOf(home)}>
      {!mine && <Both home={home} on="decided" />}
      <Wait result={list}>
        {(all) => {
          const yes = all.filter((a) => a.status === "approved");
          const no = all.filter((a) => a.status === "rejected");
          return (
            <>
              {all.length === 0 && <Nothing title={t("没有申请")} />}
              {yes.length > 0 && (
                <>
                  <Head title={t("已通过@manage")} />
                  <div class="card set-list bare">
                    {yes.map((a) => (
                      <Row
                        key={a.id}
                        label={a.groupName}
                        sub={t("{name} · {date} 由 {who} 通过", about(a))}
                        value={a.slug ? t("已建群") : <Tag tone="amber">{t("还没建群")}</Tag>}
                        href={a.slug ? `${ROOT}/groups/${a.slug}` : `${ROOT}/applications/${a.id}`}
                      />
                    ))}
                  </div>
                </>
              )}
              {no.length > 0 && (
                <>
                  <Head title={t("已拒绝@manage")} />
                  <div class="card set-list bare">
                    {no.map((a) => (
                      <Row
                        key={a.id}
                        label={a.groupName}
                        sub={t("{name} · {date} 由 {who} 拒绝", about(a))}
                        href={`${ROOT}/applications/${a.id}`}
                      />
                    ))}
                  </div>
                </>
              )}
            </>
          );
        }}
      </Wait>
    </Screen>
  );
}

export interface Detail extends Waiting {
  email?: string;
  decidedAt: string | null;
  decidedBy: string | null;
  note: string | null;
  /** The group it made, where it made one. */
  slug: string | null;
  number?: number | null;
  nearby: OneOfAll[];
  applicant: { since: string; joined: number; owns: number; before: number; refused: number };
}
export function OneApplication({ home, reload, id }: At & { id: string }) {
  const [result, again] = useApi<Detail>(`/api/groups/applications/${encodeURIComponent(id)}`);
  const [note, setNote] = useState("");
  const { busy, error, run } = useAction();
  async function decide(a: Detail, what: "approve" | "reject") {
    const sure = what === "approve" ? sureToApprove(a) : tk("拒绝「{name}」的建群申请？");
    if (!(await ask(t(sure, { name: a.groupName })))) return;
    await run(() => api(`/api/groups/applications/${a.id}/${what}`, { note }));
    again();
    reload();
  }
  return (
    <Screen
      title={result.state === "ok" ? result.data.groupName : t("建群申请")}
      back={[`${ROOT}/applications`, t("建群申请")]}
      tabs={tabsOf(home)}
    >
      <Wait result={result}>
        {(a) => (
          <>
            <div class="card">
              <p>{a.intro}</p>
            </div>
            <div class="card set-list bare">
              {a.groupSlug && (
                <>
                  <Row label={t("群号")} value={a.groupSlug} />
                  <Row label={t("新成员")} value={a.approval === false ? t("直接加入") : t("要群主审核")} />
                  <Row label={t("群主在群里的名字")} value={a.username ?? ""} />
                </>
              )}
              <Row label={t("常打的地方")} value={a.place} />
              {a.timeZone && <Row label={t("时区")} value={zoneLabel(a.timeZone)} />}
              <Row label={t("大概人数")} value={people(a.size)} />
              <Row label={t("申请时间")} value={dayTime(a.appliedAt)} />
            </div>
            <Head title={t("申请人")} />
            <div class="card set-list bare">
              <Row label={a.name} sub={a.email} />
              <Row
                label={t("在 Rally 上")}
                value={t("{date} 起，加入了 {n} 个群", { date: day(a.applicant.since), n: a.applicant.joined })}
              />
              <Row
                label={t("以前的申请")}
                value={
                  a.applicant.before
                    ? t("{n} 次，{no} 次没通过", { n: a.applicant.before, no: a.applicant.refused })
                    : t("没有")
                }
              />
              <Row
                label={t("现在做群主的群")}
                value={a.applicant.owns ? t("{n} 个", { n: a.applicant.owns }) : t("没有")}
              />
            </div>
            {a.nearby.length > 0 && (
              <>
                <Head title={t("附近的群")} />
                <div class="card set-list bare">
                  {a.nearby.map((g) => (
                    <GroupRow key={g.slug} g={g} />
                  ))}
                </div>
              </>
            )}
            <Oops error={error} />
            {a.status !== "pending" ? (
              <>
                <Head title={t("处理结果")} />
                <div class="card set-list bare">
                  <Row
                    label={t(a.status === "approved" ? tk("{date} 由 {who} 通过") : tk("{date} 由 {who} 拒绝"), {
                      date: a.decidedAt ? day(a.decidedAt) : "",
                      who: a.decidedBy ?? "",
                    })}
                  />
                  {a.note && <Row label={t("写给申请人的话")} sub={a.note} />}
                  {a.slug && (
                    <Row
                      label={t("看这个群")}
                      value={a.number == null ? undefined : groupNo(a.number)}
                      href={`${ROOT}/groups/${a.slug}`}
                    />
                  )}
                </div>
              </>
            ) : a.mine ? (
              <p class="muted small rl-note">{t(MINE)}</p>
            ) : (
              <>
                <Words label={t("写给申请人的话（可以不写）")} value={note} onInput={setNote} />
                <div class="rl-two">
                  <button
                    type="button"
                    class="button secondary danger"
                    disabled={busy}
                    onClick={() => void decide(a, "reject")}
                  >
                    {t("拒绝")}
                  </button>
                  <button type="button" class="button" disabled={busy} onClick={() => void decide(a, "approve")}>
                    {t("通过")}
                  </button>
                </div>
              </>
            )}
          </>
        )}
      </Wait>
    </Screen>
  );
}
