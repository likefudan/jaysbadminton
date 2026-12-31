import { Row } from "../ui/Row";
import { useEffect, useState } from "preact/hooks";
import { BASE } from "../base";
import { t } from "../lang";

interface Mine {
  role: string | null;
  waiting: number;
  groups: { slug: string; name: string; role: string; pending: boolean; stopped: boolean }[];
}

/**
 * Under a group's 管理 (Ke Li 2026-12-24, 方案 B): the other groups this person runs, and 全站管理 for
 * who has a role above the groups, so 管理 is the same wherever it is opened. Only on the website of
 * all groups; asked of the website itself, not of this group. Shows nothing to who has neither.
 */
export function Beyond() {
  const [mine, setMine] = useState<Mine>();
  useEffect(() => {
    if (!BASE) return;
    // The website's own answer: api() would ask this group.
    fetch("/api/groups")
      .then((res) => (res.ok ? (res.json() as Promise<Mine>) : undefined))
      .then(setMine, () => {});
  }, []);
  if (!mine) return null;
  const here = BASE.slice("/g/".length);
  const others = mine.groups.filter((g) => g.slug !== here && g.role !== "member" && !g.pending && !g.stopped);
  if (!others.length && !mine.role) return null;
  // Whole addresses: another group and the website's own pages are other pages to the browser (base.ts).
  const at = (path: string) => location.origin + path;
  return (
    <>
      {others.length > 0 && (
        <>
          <p class="beyond-title">{t("我管理的其他群")}</p>
          <section class="card set-list bare">
            {others.map((g) => (
              <Row key={g.slug} label={g.name} href={at(`/g/${g.slug}/admin/google`)} external />
            ))}
          </section>
        </>
      )}
      {mine.role && (
        <>
          <p class="beyond-title">Rally</p>
          <section class="card set-list bare">
            <Row
              label={t("全站管理")}
              value={mine.waiting > 0 && <i class="tab-count">{Math.min(mine.waiting, 99)}</i>}
              href={at("/groups/manage/site")}
              external
            />
          </section>
        </>
      )}
    </>
  );
}
