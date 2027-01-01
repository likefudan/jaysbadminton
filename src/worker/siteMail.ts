// What the website of all groups emails about itself (an application to start a group, a new name,
// a group stopped, the code for the 管理 PIN), in the language its reader last used the website in
// (accounts.lang, noted with every signed-in request in routes/groups.ts). Someone whose language is
// not known gets Simplified Chinese, as everyone did before. A group's own emails (sign-up approved,
// the 安全 PIN's code, appointments) are not here.
import { MAINTAINER_CONTACT } from "../shared/contact";
import type { SiteLang } from "../shared/rules";
import { KEPT_DAYS as KEPT } from "../shared/groupEnd";
import { isSiteLang } from "../shared/rules";

export interface Mail {
  subject: string;
  text: string;
}
type In<P> = Record<SiteLang, (p: P) => Mail>;

/** The language of who has this address: the account that said one last. */
export async function langOf(db: D1Database, email: string | null | undefined): Promise<SiteLang> {
  if (!email) return "zh-CN";
  const lang = await db
    .prepare("SELECT lang FROM accounts WHERE email = ? AND lang IS NOT NULL ORDER BY created_at DESC LIMIT 1")
    .bind(email.toLowerCase())
    .first<string>("lang");
  return isSiteLang(lang) ? lang : "zh-CN";
}

/** One mail to each address, each in its reader's language. */
export async function toEach<P>(
  db: D1Database,
  emails: Iterable<string | null | undefined>,
  mail: In<P>,
  p: P,
  send: (to: string, mail: Mail, i: number) => Promise<unknown>,
): Promise<void> {
  const all = [...emails].filter((e): e is string => !!e);
  await Promise.all(all.map(async (to, i) => send(to, mail[await langOf(db, to)](p), i)));
}

const SIZE_EN = (size: string) => `${size} people`;

export const applicationMail: In<{
  name: string;
  email: string;
  group: string;
  slug: string | null;
  place: string;
  size: string;
  intro: string;
  link: string;
}> = {
  "zh-CN": (p) => ({
    subject: `建群申请：${p.group}`,
    text: `${p.name}（${p.email}）申请创建群：\n\n群名称：${p.group}${p.slug ? `\n群号：${p.slug}` : ""}\n在哪里打球：${p.place}\n大概人数：${p.size}\n介绍：${p.intro}\n\n去审核：\n${p.link}`,
  }),
  "zh-TW": (p) => ({
    subject: `建群申請：${p.group}`,
    text: `${p.name}（${p.email}）申請建立群：\n\n群名稱：${p.group}${p.slug ? `\n群號：${p.slug}` : ""}\n在哪裡打球：${p.place}\n大概人數：${p.size}\n介紹：${p.intro}\n\n去審核：\n${p.link}`,
  }),
  en: (p) => ({
    subject: `Application to start a group: ${p.group}`,
    text: `${p.name} (${p.email}) applied to start a group:\n\nGroup name: ${p.group}${p.slug ? `\nGroup ID: ${p.slug}` : ""}\nWhere they play: ${p.place}\nAbout how many: ${SIZE_EN(p.size)}\nAbout the group: ${p.intro}\n\nReview it here:\n${p.link}`,
  }),
};

/** `made`: the group the approval made (an application from before 2026-12-24 leaves that to its applicant). */
export const decisionMail: In<{
  group: string;
  approved: boolean;
  made: { no: string; slug: string; link: string } | null;
  note: string | null;
  start: string;
  again: string;
}> = {
  "zh-CN": (p) => {
    const said = p.note ? `\n\n审核的人说：${p.note}` : "";
    return {
      subject: p.approved ? "你的建群申请通过了" : "你的建群申请没有通过",
      text: p.made
        ? `你申请创建的「${p.group}」通过了，群已经建好：编号 ${p.made.no}，群号 ${p.made.slug}。\n\n邀请大家加入、填收款方式、建第一场活动，都从这里开始：\n${p.start}\n\n群的网址：\n${p.made.link}${said}`
        : p.approved
          ? `你申请创建的「${p.group}」通过了，现在可以去建群：\n${p.start}${said}`
          : `你申请创建的「${p.group}」没有通过。可以修改以后再申请一次。\n${p.again}${said}`,
    };
  },
  "zh-TW": (p) => {
    const said = p.note ? `\n\n審核的人說：${p.note}` : "";
    return {
      subject: p.approved ? "你的建群申請通過了" : "你的建群申請沒有通過",
      text: p.made
        ? `你申請建立的「${p.group}」通過了，群已經建好：編號 ${p.made.no}，群號 ${p.made.slug}。\n\n邀請大家加入、填收款方式、建第一場活動，都從這裡開始：\n${p.start}\n\n群的網址：\n${p.made.link}${said}`
        : p.approved
          ? `你申請建立的「${p.group}」通過了，現在可以去建群：\n${p.start}${said}`
          : `你申請建立的「${p.group}」沒有通過。可以修改以後再申請一次。\n${p.again}${said}`,
    };
  },
  en: (p) => {
    const said = p.note ? `\n\nThe reviewer wrote: ${p.note}` : "";
    return {
      subject: p.approved
        ? "Your application to start a group was approved"
        : "Your application to start a group was not approved",
      text: p.made
        ? `Your application for "${p.group}" was approved and the group is ready: number ${p.made.no}, group ID ${p.made.slug}.\n\nInvite people, add how you take payment and create your first event from here:\n${p.start}\n\nThe group's address:\n${p.made.link}${said}`
        : p.approved
          ? `Your application for "${p.group}" was approved. You can start the group now:\n${p.start}${said}`
          : `Your application for "${p.group}" was not approved. You can change it and apply again.\n${p.again}${said}`,
    };
  },
};

/** To the Owner of a group that was stopped or opened again. */
export const stoppedMail: In<{
  group: string;
  stopped: boolean;
  reason: string | null;
  contact: string;
  /** The group's address: where its Owner exports while it is stopped, and where it is once open again. */
  link: string;
  /** A stopped group is deleted after this many days. */
  keptDays: number;
}> = {
  "zh-CN": (p) => ({
    subject: p.stopped ? `「${p.group}」已停用` : `「${p.group}」已恢复`,
    text: p.stopped
      ? `网站停用了「${p.group}」${p.reason ? `，原因：${p.reason}` : "。"}\n\n群里的人暂时打不开它，资料都留着，可以恢复。有疑问或想恢复，请联系网站维护者：${p.contact}\n\n如果一直没有恢复，停用满 ${p.keptDays} 天后这个群的资料会被永久删除，到期前我们会再发邮件提醒你。这期间你可以在这里导出群的资料：\n${p.link}`
      : `「${p.group}」已经恢复，可以照常使用：\n${p.link}`,
  }),
  "zh-TW": (p) => ({
    subject: p.stopped ? `「${p.group}」已停用` : `「${p.group}」已恢復`,
    text: p.stopped
      ? `網站停用了「${p.group}」${p.reason ? `，原因：${p.reason}` : "。"}\n\n群裡的人暫時打不開它，資料都留著，可以恢復。有疑問或想恢復，請聯絡網站維護者：${p.contact}\n\n如果一直沒有恢復，停用滿 ${p.keptDays} 天後這個群的資料會被永久刪除，到期前我們會再寄信提醒你。這期間你可以在這裡匯出群的資料：\n${p.link}`
      : `「${p.group}」已經恢復，可以照常使用：\n${p.link}`,
  }),
  en: (p) => ({
    subject: p.stopped ? `"${p.group}" has been stopped` : `"${p.group}" is open again`,
    text: p.stopped
      ? `The website has stopped "${p.group}"${p.reason ? `. The reason given: ${p.reason}` : "."}\n\nIts members can't open it for now. All of its data is kept, and the group can be opened again. To ask about this or to have it opened again, write to the site maintainer: ${p.contact}\n\nIf it is not opened again, the group's data is deleted for good once it has been stopped for ${p.keptDays} days. We will email you again before that. Until then you can export the group's data here:\n${p.link}`
      : `"${p.group}" is open again and works as before:\n${p.link}`,
  }),
};

/** To the Owner of a stopped group, 30 and 7 days before it can be deleted (groupEnd.ts). */
export const endingMail: In<{ group: string; days: number; on: string; contact: string; link: string }> = {
  "zh-CN": (p) => ({
    subject: `「${p.group}」的资料 ${p.days} 天后会被删除`,
    text: `「${p.group}」一直停用着。${p.on} 之后（还有 ${p.days} 天），这个群的资料会被永久删除，删了就找不回来。\n\n在这之前你可以导出群的资料：\n${p.link}\n\n想恢复这个群或有疑问，请联系网站维护者：${p.contact}`,
  }),
  "zh-TW": (p) => ({
    subject: `「${p.group}」的資料 ${p.days} 天後會被刪除`,
    text: `「${p.group}」一直停用著。${p.on} 之後（還有 ${p.days} 天），這個群的資料會被永久刪除，刪了就找不回來。\n\n在這之前你可以匯出群的資料：\n${p.link}\n\n想恢復這個群或有疑問，請聯絡網站維護者：${p.contact}`,
  }),
  en: (p) => ({
    subject: `"${p.group}" will be deleted in ${p.days} days`,
    text: `"${p.group}" is still stopped. After ${p.on} (${p.days} days from now) the group's data is deleted for good and can't be brought back.\n\nUntil then you can export the group's data here:\n${p.link}\n\nTo have the group opened again, or to ask about this, write to the site maintainer: ${p.contact}`,
  }),
};

/** To its Owner, once it is gone. */
export const deletedMail: In<{ group: string; contact: string }> = {
  "zh-CN": (p) => ({
    subject: `「${p.group}」已删除`,
    text: `「${p.group}」停用已满 ${KEPT} 天，网站已经把这个群的资料永久删除，包括备份。群号不会再给别的群使用。\n\n有疑问请联系网站维护者：${p.contact}`,
  }),
  "zh-TW": (p) => ({
    subject: `「${p.group}」已刪除`,
    text: `「${p.group}」停用已滿 ${KEPT} 天，網站已經把這個群的資料永久刪除，包括備份。群號不會再給別的群使用。\n\n有疑問請聯絡網站維護者：${p.contact}`,
  }),
  en: (p) => ({
    subject: `"${p.group}" has been deleted`,
    text: `"${p.group}" was stopped for ${KEPT} days, and the website has now deleted the group's data for good, backups included. Its group ID will not be given to another group.\n\nTo ask about this, write to the site maintainer: ${p.contact}`,
  }),
};

/** To the super admin, when a site admin stopped a group or opened it again. */
export const stoppedByMail: In<{
  group: string;
  stopped: boolean;
  reason: string | null;
  name: string;
  email: string;
  link: string;
}> = {
  "zh-CN": (p) => ({
    subject: p.stopped ? `「${p.group}」被停用了` : `「${p.group}」恢复了`,
    text: `网站管理员 ${p.name}（${p.email}）${p.stopped ? "停用" : "恢复"}了「${p.group}」${p.reason ? `，原因：${p.reason}` : "。"}\n\n资料都留着。去看：\n${p.link}`,
  }),
  "zh-TW": (p) => ({
    subject: p.stopped ? `「${p.group}」被停用了` : `「${p.group}」恢復了`,
    text: `網站管理員 ${p.name}（${p.email}）${p.stopped ? "停用" : "恢復"}了「${p.group}」${p.reason ? `，原因：${p.reason}` : "。"}\n\n資料都留著。去看：\n${p.link}`,
  }),
  en: (p) => ({
    subject: p.stopped ? `"${p.group}" was stopped` : `"${p.group}" was opened again`,
    text: `Site admin ${p.name} (${p.email}) ${p.stopped ? "stopped" : "opened"} "${p.group}"${p.stopped ? "" : " again"}${p.reason ? `. The reason given: ${p.reason}` : "."}\n\nAll of its data is kept. See it here:\n${p.link}`,
  }),
};

/** To those who run the website, when someone flagged a group. */
export const flaggedMail: In<{ group: string; reason: string; name: string; email: string; link: string }> = {
  "zh-CN": (p) => ({
    subject: `「${p.group}」被标记了`,
    text: `${p.name}（${p.email}）标记了「${p.group}」，原因：${p.reason}\n\n去看：\n${p.link}`,
  }),
  "zh-TW": (p) => ({
    subject: `「${p.group}」被標記了`,
    text: `${p.name}（${p.email}）標記了「${p.group}」，原因：${p.reason}\n\n去看：\n${p.link}`,
  }),
  en: (p) => ({
    subject: `"${p.group}" was flagged`,
    text: `${p.name} (${p.email}) flagged "${p.group}". The reason given: ${p.reason}\n\nSee it here:\n${p.link}`,
  }),
};

/** To those who run the website: groups whose AI cost shot up this month. */
export const risingMail: In<{ groups: string[]; link: string }> = {
  "zh-CN": (p) => ({
    subject:
      p.groups.length === 1
        ? `「${p.groups[0]}」这个月的 AI 花销涨得很快`
        : `${p.groups.length} 个群这个月的 AI 花销涨得很快`,
    text: `这个月 AI 花销比以往高出很多的群：\n${p.groups.map((g) => `· ${g}`).join("\n")}\n\n这只是提醒，什么都不会自动停用。去看：\n${p.link}`,
  }),
  "zh-TW": (p) => ({
    subject:
      p.groups.length === 1
        ? `「${p.groups[0]}」這個月的 AI 花費漲得很快`
        : `${p.groups.length} 個群這個月的 AI 花費漲得很快`,
    text: `這個月 AI 花費比以往高出很多的群：\n${p.groups.map((g) => `· ${g}`).join("\n")}\n\n這只是提醒，什麼都不會自動停用。去看：\n${p.link}`,
  }),
  en: (p) => ({
    subject:
      p.groups.length === 1
        ? `AI cost of "${p.groups[0]}" is rising fast this month`
        : `AI cost of ${p.groups.length} groups is rising fast this month`,
    text: `Groups whose AI cost this month is far above what it used to be:\n${p.groups.map((g) => `· ${g}`).join("\n")}\n\nThis is only a reminder: nothing is turned off by itself. See them here:\n${p.link}`,
  }),
};

/** To those who run the website: the month's AI budget is nearly spent (80%), or all of it. */
export const budgetMail: In<{ level: "near" | "over"; spent: string; limit: number; month: string; link: string }> = {
  "zh-CN": (p) => ({
    subject: p.level === "over" ? "这个月的 AI 花销超过了预算" : "这个月的 AI 花销已到预算的 80%",
    text: `${p.month} 到现在，全站的 AI 花了大约 $${p.spent}，每月预算是 $${p.limit}。\n\n这只是提醒，什么都不会自动停用。去看：\n${p.link}`,
  }),
  "zh-TW": (p) => ({
    subject: p.level === "over" ? "這個月的 AI 花費超過了預算" : "這個月的 AI 花費已到預算的 80%",
    text: `${p.month} 到現在，全站的 AI 花了大約 $${p.spent}，每月預算是 $${p.limit}。\n\n這只是提醒，什麼都不會自動停用。去看：\n${p.link}`,
  }),
  en: (p) => ({
    subject:
      p.level === "over"
        ? "This month's AI spend is over the budget"
        : "This month's AI spend has reached 80% of the budget",
    text: `So far in ${p.month} the whole site has spent about $${p.spent} on AI; the monthly budget is $${p.limit}.\n\nThis is only a reminder: nothing is turned off by itself. See it here:\n${p.link}`,
  }),
};

/** To those who run the website: the daily check of all groups has not run for two days. */
export const checkStoppedMail: In<{ last: string; link: string }> = {
  "zh-CN": (p) => ({
    subject: "所有群的每日检查停了",
    text: `所有群的检查本来每天自动做一次，最近一次是 ${p.last}（世界标准时间），已经超过两天没有做了。在它恢复之前，群的升级、备份、定时任务出问题都不会有人收到提醒。\n\n请让开发者看一下 GitHub 上的定时任务。你也可以在这里点「现在检查」：\n${p.link}`,
  }),
  "zh-TW": (p) => ({
    subject: "所有群的每日檢查停了",
    text: `所有群的檢查本來每天自動做一次，最近一次是 ${p.last}（世界標準時間），已經超過兩天沒有做了。在它恢復之前，群的升級、備份、定時任務出問題都不會有人收到提醒。\n\n請讓開發者看一下 GitHub 上的定時任務。你也可以在這裡點「現在檢查」：\n${p.link}`,
  }),
  en: (p) => ({
    subject: "The daily check of all groups has stopped",
    text: `The check of all groups runs by itself every day. The last one was at ${p.last} (UTC), more than two days ago. Until it runs again, nobody is told when a group's upgrade, backup or regular jobs go wrong.\n\nPlease have a developer look at the scheduled runs on GitHub. You can also tap "Check now" here:\n${p.link}`,
  }),
};

export const renameMail: In<{ old: string; next: string; slug: string; by: string; link: string }> = {
  "zh-CN": (p) => ({
    subject: `改群名申请：${p.old} → ${p.next}`,
    text: `「${p.old}」（群号 ${p.slug}）的 ${p.by} 申请改群名：\n\n现在的名字：${p.old}\n新名字：${p.next}\n\n通过之前，这个群还用现在的名字。去审核：\n${p.link}`,
  }),
  "zh-TW": (p) => ({
    subject: `改群名申請：${p.old} → ${p.next}`,
    text: `「${p.old}」（群號 ${p.slug}）的 ${p.by} 申請改群名：\n\n現在的名字：${p.old}\n新名字：${p.next}\n\n通過之前，這個群還用現在的名字。去審核：\n${p.link}`,
  }),
  en: (p) => ({
    subject: `New group name to review: ${p.old} → ${p.next}`,
    text: `${p.by} of "${p.old}" (group ID ${p.slug}) asked for a new group name:\n\nName now: ${p.old}\nNew name: ${p.next}\n\nThe group keeps its name until this is approved. Review it here:\n${p.link}`,
  }),
};

/** To who asked for a group's new name, once it is decided. */
export const renamedMail: In<{
  old: string;
  next: string;
  slug: string;
  approved: boolean;
  note: string | null;
  link: string;
}> = {
  "zh-CN": (p) => ({
    subject: p.approved ? `群名改好了：${p.next}` : `改群名没有通过：${p.next}`,
    text: p.approved
      ? `你们群的新名字「${p.next}」审核通过了，现在起各处都显示新名字。群号（${p.slug}）和编号不变。\n\n${p.link}`
      : `你们群申请的新名字「${p.next}」没有通过，群名还是「${p.old}」。${p.note ? `\n\n审核的人说：${p.note}` : ""}\n\n可以在群的「设置 › 外观和公共页面 › 名称」里换一个名字再申请。`,
  }),
  "zh-TW": (p) => ({
    subject: p.approved ? `群名改好了：${p.next}` : `改群名沒有通過：${p.next}`,
    text: p.approved
      ? `你們群的新名字「${p.next}」審核通過了，現在起各處都顯示新名字。群號（${p.slug}）和編號不變。\n\n${p.link}`
      : `你們群申請的新名字「${p.next}」沒有通過，群名還是「${p.old}」。${p.note ? `\n\n審核的人說：${p.note}` : ""}\n\n可以在群的「設定 › 外觀和公共頁面 › 名稱」裡換一個名字再申請。`,
  }),
  en: (p) => ({
    subject: p.approved
      ? `Your group's new name is in use: ${p.next}`
      : `The new group name was not approved: ${p.next}`,
    text: p.approved
      ? `Your group's new name "${p.next}" was approved and now shows everywhere. Its group ID (${p.slug}) and number stay the same.\n\n${p.link}`
      : `The new name you asked for, "${p.next}", was not approved. The group is still called "${p.old}".${p.note ? `\n\nThe reviewer wrote: ${p.note}` : ""}\n\nYou can ask for another name in the group's Settings › Look & public page › Names.`,
  }),
};

export const pinCodeMail: In<{ code: string; minutes: number; link: string }> = {
  "zh-CN": (p) => ({
    subject: "设置管理 PIN 的验证码",
    text: `你的验证码是 ${p.code}，${p.minutes} 分钟内有效。\n\n在「管理」（${p.link}）里填上它，设一个新的管理 PIN：6 位数字，停用群、任命审核员、改全站设置这些操作要用它确认。不要把验证码告诉任何人。\n\n不是你本人操作的话，不用理会，PIN 不会改变。`,
  }),
  "zh-TW": (p) => ({
    subject: "設定管理 PIN 的驗證碼",
    text: `你的驗證碼是 ${p.code}，${p.minutes} 分鐘內有效。\n\n在「管理」（${p.link}）裡填上它，設一個新的管理 PIN：6 位數字，停用群、任命審核員、改全站設定這些操作要用它確認。不要把驗證碼告訴任何人。\n\n不是你本人操作的話，不用理會，PIN 不會改變。`,
  }),
  en: (p) => ({
    subject: "Your code for setting the admin PIN",
    text: `Your code is ${p.code}. It works for ${p.minutes} minutes.\n\nEnter it in Manage (${p.link}) to set a new admin PIN: 6 digits, asked for when you stop a group, name a reviewer or change the site settings. Don't share the code with anyone.\n\nIf this wasn't you, ignore this email. The PIN stays as it is.`,
  }),
};

/** An announcement to every group's Owner: the words are the sender's, as written; only what is around them follows the reader. */
export const announceMail: In<{ subject: string; text: string }> = {
  "zh-CN": (p) => ({
    subject: `Rally约球公告：${p.subject}`,
    text: `${p.text}\n\n——\n这是 Rally约球 发给每位群主的公告。有问题请写信给网站维护者：${MAINTAINER_CONTACT}`,
  }),
  "zh-TW": (p) => ({
    subject: `Rally約球公告：${p.subject}`,
    text: `${p.text}\n\n——\n這是 Rally約球 發給每位群主的公告。有問題請寫信給網站維護者：${MAINTAINER_CONTACT}`,
  }),
  en: (p) => ({
    subject: `Badminton Rally announcement: ${p.subject}`,
    text: `${p.text}\n\n--\nBadminton Rally sent this announcement to the Owner of every group. Questions go to the site maintainer: ${MAINTAINER_CONTACT}`,
  }),
};
