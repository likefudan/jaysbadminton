import { MAINTAINER_CONTACT } from "../../shared/contact";
import { toLocal } from "../../shared/time";
import { BASE } from "../base";
import { Card, Page } from "../components";
import { EXPORT_FILES } from "../exportFiles";
import { monthDay } from "../events";
import { useApi } from "../hooks";
import { t } from "../i18n";
import { stoppedSince, useManyGroups, useRally, useSiteTitle } from "../site";
import { siteZone } from "../zone";

/**
 * All a stopped group shows: since when, whom to ask, and the way back to one's other groups. Why it was
 * stopped is told to its Owner and admins only (the session says it to them alone).
 */
export function Stopped() {
  const title = useSiteTitle();
  const [session] = useApi<{ stopReason?: string; role?: string }>("/api/auth/session");
  const rally = useRally();
  const many = useManyGroups();
  const since = stoppedSince();
  const reason = session.state === "ok" ? session.data.stopReason : undefined;
  const contact = <a href={`mailto:${MAINTAINER_CONTACT}`}>{MAINTAINER_CONTACT}</a>;
  return (
    <Page title={title}>
      <Card title={t("这个群已经停用")}>
        <p>
          {since
            ? t("网站在 {date} 停用了这个群，暂时打不开。资料都留着，恢复以后可以照常使用。", {
                date: monthDay(toLocal(since, siteZone()).date),
              })
            : t("网站停用了这个群，暂时打不开。资料都留着，恢复以后可以照常使用。")}
        </p>
        {reason ? (
          <>
            <p>{t("原因：{reason}", { reason })}</p>
            <p class="muted">
              {t("有疑问或想恢复，请联系网站维护者：")}
              {contact}
            </p>
          </>
        ) : (
          <p class="muted">
            {t("想知道原因，请问群主。其他问题可以联系网站维护者：")}
            {contact}
          </p>
        )}
        {/* The Owner can still take the group's data along. */}
        {session.state === "ok" && session.data.role === "owner" && (
          <>
            <p>{t("你是群主，停用期间仍然可以导出这个群的资料：")}</p>
            <div class="downloads">
              {EXPORT_FILES.map(([name, label]) => (
                <a key={name} class="button secondary" href={`${BASE}/api/admin/google/export/${name}.csv`} download>
                  {t(label)}
                </a>
              ))}
            </div>
          </>
        )}
        {BASE && (rally || many) && (
          <p>
            <a class="button block" href={rally ? `${location.origin}/` : `${location.origin}/groups`}>
              {t("回到我的群")}
            </a>
          </p>
        )}
      </Card>
    </Page>
  );
}
