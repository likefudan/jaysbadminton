// Asks the website of all groups whether every group is well (src/worker/groupCheck.ts): its tables
// brought up to this release, its weekly backup made, its regular jobs running. After every release
// and once a day (.github/workflows/ci.yml, group-check.yml). What is wrong goes to the developers'
// Telegram group; this log, which anyone can read, only gets the numbers.
// Usage: SITE_ORIGIN=… SITE=groups BACKUP_KEY=… [FAIL_ON=upgrade] [WHEN="发布 v… 之后"] node scripts/check-groups.mjs
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { signed } from "./group-ops.mjs";
import { groupBackupKey } from "./open-group-backup.mjs";

export const KINDS = [
  "upgrade",
  "backup",
  "big",
  "jobs",
  "email",
  "push",
  "ai",
  "venmo",
  "telegram",
  "tidy",
  "photos",
  "drill",
];
const SAYS = {
  upgrade: "数据库升级失败，这个群现在打不开",
  backup: "每周备份没有按时做",
  big: "备份太大，再大下去会做不了",
  jobs: "定时任务（催款、截止、提醒）有问题",
  email: "邮件连续发不出去",
  push: "推送通知连续发不出去",
  ai: "AI 识别大多没有成功",
  venmo: "收到读不懂的 Venmo 收款邮件，可能是 Venmo 改版了",
  telegram: "Telegram 机器人有问题",
  tidy: "清理没有成功，到期该删的资料可能还在",
  photos: "头像照片的文件有问题",
  drill: "恢复演练有问题，备份可能恢复不了",
};
/** Lines in one message: Telegram takes 4096 characters. */
const LINES = 20;

export const countsOf = (problems) =>
  Object.fromEntries(KINDS.map((k) => [k, problems.filter((p) => p.what === k).length]));

/** The message for the developers' Telegram group. */
export function message({ origin, when, checked, problems, more, link }) {
  const host = new URL(origin).host;
  const lines = problems
    .slice(0, LINES)
    .map(
      (p) =>
        `· ${p.group === "directory" ? "群目录" : p.group === "website" ? "网站自己" : `/g/${p.group}`}：${SAYS[p.what] ?? p.what}（${p.detail}）`,
    );
  if (problems.length > LINES) lines.push(`…还有 ${problems.length - LINES} 条`);
  if (more) lines.push("群太多，这次没有全部检查到。");
  return [`⚠️ ${host} ${when}检查了 ${checked - 1} 个群和群目录，有 ${problems.length} 个问题：`, ...lines, link]
    .filter(Boolean)
    .join("\n");
}

/** Whether the run fails: on any problem, or with FAIL_ON=upgrade only on a group that can't be opened. */
export const fails = (problems, failOn) =>
  problems.some((p) => !failOn || failOn === "any" || p.what === failOn) ? 1 : 0;

if (import.meta.url === `file://${process.argv[1]}`) {
  const { SITE_ORIGIN: origin, SITE: site = "staging", BACKUP_KEY, FAIL_ON: failOn, WHEN: when = "" } = process.env;
  if (!origin || !BACKUP_KEY) throw new Error("SITE_ORIGIN and BACKUP_KEY are needed");
  const key = groupBackupKey(BACKUP_KEY, site);
  const { GITHUB_SERVER_URL, GITHUB_REPOSITORY, GITHUB_RUN_ID } = process.env;
  const link = GITHUB_RUN_ID && `${GITHUB_SERVER_URL}/${GITHUB_REPOSITORY}/actions/runs/${GITHUB_RUN_ID}`;
  /** To the developers' Telegram group; skipped without its secrets, and never fails the run. */
  const tell = (text) =>
    execFileSync(fileURLToPath(new URL("./notify-dev.sh", import.meta.url)), [text], { stdio: "inherit" });
  const ask = async () => {
    const res = await fetch(`${origin}/api/ops/groups`, { method: "POST", ...signed({ action: "check" }, key) });
    return { status: res.status, text: await res.text() };
  };
  let found;
  // Right after a deploy an object may still be restarting: a group that can't be opened is asked again.
  for (let tries = 1; ; tries++) {
    const { status, text } = await ask();
    if (status === 400 && text.includes("unknown action")) {
      console.log("::notice::The release that is live has no check of all groups yet");
      process.exit(0);
    }
    found = status === 200 ? JSON.parse(text) : null;
    if (found && !found.problems.some((p) => p.what === "upgrade")) break;
    if (tries === 3) {
      if (found) break;
      console.log(`::error::The check of all groups did not answer: HTTP ${status}`);
      tell(
        [`⚠️ ${new URL(origin).host} ${when}没能检查各个群（HTTP ${status}），请看一下`, link]
          .filter(Boolean)
          .join("\n"),
      );
      process.exit(1);
    }
    await new Promise((resolve) => setTimeout(resolve, 20_000));
  }
  const counts = countsOf(found.problems);
  console.log(
    `checked ${found.checked}: ${KINDS.map((k) => `${k} ${counts[k]}`).join(", ")}${found.more ? " (not all groups)" : ""}`,
  );
  if (!found.problems.length && !found.more) process.exit(0);
  tell(message({ origin, when, ...found, link }));
  const failed = fails(found.problems, failOn);
  if (found.problems.length)
    console.log(
      `::${failed ? "error" : "warning"}::${found.problems.length} problems with the groups: the developers were told which`,
    );
  process.exit(failed);
}
