import { Row } from "../ui/Row";
import { Oops } from "../ui/Oops";
import { toLocal } from "../../shared/time";
import type { BackupSize, SiteHealth } from "../../shared/types";
import { api } from "../api";
import { useAction } from "../components";
import { useApi } from "../hooks";
import { t, tk } from "../lang";
import { deviceZone } from "../zones";
import { shortDay } from "./Figures";
import { Head, Nothing, Screen, type TabsAt, Wait } from "./RallyLook";

/**
 * 管理 › 健康, for who runs the website: what the check of all groups last found, and how the weekly
 * rehearsals of getting data back went. The check runs every day and after each release; until now what
 * it found went to the developers' Telegram group alone. Server: src/worker/siteHealth.ts, groupCheck.ts.
 */
/** What each kind of trouble means for the people in the group. */
const TROUBLE: Record<string, string> = {
  upgrade: tk("升级没有成功，这个群现在打不开"),
  backup: tk("每周备份没有按时做"),
  big: tk("备份太大，再大下去会做不了"),
  jobs: tk("定时任务有问题：催款、截止、提醒可能没发"),
  email: tk("邮件连续发不出去"),
  push: tk("推送通知连续发不出去：成员可能收不到新活动和账单提醒"),
  ai: tk("AI 识别大多没有成功：拍照登记、记比分可能用不了"),
  venmo: tk("收到读不懂的 Venmo 收款邮件：可能是 Venmo 改版了，自动对账会失效"),
  telegram: tk("Telegram 机器人有问题：群主和组织者可能收不到通知"),
  tidy: tk("清理没有成功：到期该删的资料可能还在"),
  photos: tk("头像照片的文件有问题"),
  drill: tk("恢复演练有问题：备份可能恢复不了"),
};
const WHERE = { directory: tk("群目录"), website: tk("网站自己") };
const MB = 1_000_000;
const mb = (bytes: number) => t("{n} MB", { n: (bytes / MB).toFixed(bytes < MB / 10 ? 2 : 1) });
/** The rows as text, which is what counts, and the packed file that is kept. */
const sized = (size: BackupSize | null) =>
  size ? t("{raw}（压缩后 {packed}）", { raw: mb(size.raw), packed: mb(size.bytes) }) : t("下次备份后显示");
const when = (iso: string) => {
  const at = toLocal(iso, deviceZone());
  return `${shortDay(at.date)} ${at.time}`;
};

export function ManageHealth(props: { tabs: TabsAt; back: [string, string]; groupAt: (slug: string) => string }) {
  const [result, reload] = useApi<SiteHealth>("/api/groups/health");
  const { busy, error, run } = useAction();
  const again = async () => {
    if (await run(() => api("/api/groups/health/check", {}))) reload();
  };
  return (
    <Screen title={t("健康")} back={props.back} tabs={props.tabs}>
      <Wait result={result}>
        {(h) =>
          !h.on ? (
            <Nothing title={t("这个网站没有打开备份和检查")} />
          ) : (
            <>
              <Head title={t("所有群的检查")} />
              {h.check ? (
                <>
                  <p class="muted small rl-note">
                    {t("{time} 检查了 {n} 个群和群目录。每天自动检查一次，每次发布后也会检查。", {
                      time: when(h.check.at),
                      n: h.check.checked - 1,
                    })}
                    {h.check.more && ` ${t("群太多，这次没有全部检查到。")}`}
                  </p>
                  {h.check.late && (
                    <div class="card set-list bare">
                      <Row
                        bad
                        label={t("每天的自动检查停了")}
                        sub={t(
                          "已经超过两天没有检查。下面是上一次的结果，现在出了问题不会有人收到提醒，请让开发者看一下。",
                        )}
                      />
                    </div>
                  )}
                  {h.check.total === 0 ? (
                    <Nothing title={t("都正常")}>
                      {t(
                        "升级、每周备份、定时任务、发邮件、推送通知、Telegram 机器人、AI 识别、到期清理、头像照片、恢复演练都没有问题。",
                      )}
                    </Nothing>
                  ) : (
                    <div class="card set-list bare">
                      {h.check.problems.map((p, i) => (
                        <Row
                          // biome-ignore lint/suspicious/noArrayIndexKey: a list that is only replaced as a whole
                          key={i}
                          bad
                          label={p.where === "group" ? (p.name ?? t("一个已经不在的群")) : t(WHERE[p.where])}
                          sub={`${t(TROUBLE[p.what] ?? p.what)} · ${p.detail}`}
                          href={p.slug ? props.groupAt(p.slug) : undefined}
                        />
                      ))}
                      {h.check.total > h.check.problems.length && (
                        <Row label={t("还有 {n} 条没有列出", { n: h.check.total - h.check.problems.length })} />
                      )}
                    </div>
                  )}
                </>
              ) : (
                <Nothing title={t("还没有检查过")}>{t("发布以后会自动检查，也可以现在检查。")}</Nothing>
              )}
              <Oops error={error} />
              <button type="button" class="button secondary block" disabled={busy} onClick={again}>
                {busy ? t("检查中…") : t("现在检查")}
              </button>
              {h.check && (
                <>
                  <Head title={t("备份大小")} />
                  <p class="muted small rl-note">
                    {t(
                      "头像等图片越多，备份越大。一份备份超过 {big} 时上面的检查会提醒；到 {most} 左右备份会做不出来（按程序估算）。",
                      { big: mb(h.check.sizes.big), most: mb(2 * h.check.sizes.big) },
                    )}
                  </p>
                  <div class="card set-list bare">
                    <Row
                      label={t(WHERE.directory)}
                      bad={!!h.check.sizes.directory && h.check.sizes.directory.raw > h.check.sizes.big}
                      value={sized(h.check.sizes.directory)}
                    />
                    {h.check.sizes.biggest && (
                      <Row
                        label={t("最大的群")}
                        sub={h.check.sizes.biggest.name ?? undefined}
                        bad={h.check.sizes.biggest.raw > h.check.sizes.big}
                        value={sized(h.check.sizes.biggest)}
                      />
                    )}
                  </div>
                </>
              )}
              {h.photos && (
                <>
                  <Head title={t("头像照片")} />
                  <p class="muted small rl-note">
                    {t(
                      "成员上传的头像照片存在文件存储里，数据库只记着照片是谁的，每 15 分钟自动核对一次。两边一样多才算正常。",
                    )}
                  </p>
                  <div class="card set-list bare">
                    <Row
                      label={t("数据库里")}
                      sub={
                        h.photos.kept
                          ? t("其中 {n} 张的照片还存在数据库里，核对无误后清掉", { n: h.photos.kept })
                          : undefined
                      }
                      value={t("{n} 张", { n: h.photos.rows })}
                    />
                    <Row
                      label={t("文件存储里")}
                      bad={h.photos.files !== h.photos.rows}
                      sub={
                        h.photos.lost
                          ? t("有 {n} 张的文件找不到了", { n: h.photos.lost })
                          : h.photos.missing > 0
                            ? t("还有 {n} 张没存过去，下次核对时继续", { n: h.photos.missing })
                            : undefined
                      }
                      value={t("{n} 张", { n: h.photos.files })}
                    />
                    <Row label={t("最近一次核对")} value={when(h.photos.at)} />
                    {h.copies && (
                      <Row
                        label={t("各群数据库里的旧副本")}
                        sub={
                          h.copies.waiting + h.copies.alone > 0
                            ? t("其中 {waiting} 张账号还没接手，{alone} 张的成员没有绑定账号，这些还不能删", {
                                waiting: h.copies.waiting,
                                alone: h.copies.alone,
                              })
                            : h.copies.copies > 0
                              ? t("账号都已接手，这些副本已经没有人会看到")
                              : undefined
                        }
                        value={t("{n} 张", { n: h.copies.copies })}
                      />
                    )}
                  </div>
                </>
              )}
              <Head title={t("恢复演练")} />
              <p class="muted small rl-note">
                {t(
                  "每周一自动演练：把群目录和轮到的群的备份恢复到一个临时的副本上，核对和原来一样。不会动任何群的资料。",
                )}
              </p>
              <div class="card set-list bare">
                <Row label={t("最近一次")} value={h.drills.last ? when(h.drills.last) : t("还没有做过")} />
                <Row
                  label={t("近五周演练成功的")}
                  sub={t("群目录加上 {n} 个群，一共 {all} 份备份", { n: h.drills.groups - 1, all: h.drills.groups })}
                  value={t("{n} / {all}", { n: h.drills.done, all: h.drills.groups })}
                />
                {h.drills.failed.map((d) => (
                  <Row
                    key={`${d.slug}${d.at}`}
                    bad
                    label={d.where === "group" ? (d.name ?? t("一个已经不在的群")) : t(WHERE.directory)}
                    sub={t("{time} 的演练没有成功，备份可能恢复不了，请尽快让开发者看一下", { time: when(d.at) })}
                    href={d.slug ? props.groupAt(d.slug) : undefined}
                  />
                ))}
              </div>
            </>
          )
        }
      </Wait>
    </Screen>
  );
}
