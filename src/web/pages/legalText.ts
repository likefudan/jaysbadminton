import { MAINTAINER_CONTACT as CONTACT } from "../../shared/contact";
import type { Lang } from "../lang";

/**
 * The privacy policy and terms, written out in each language rather than looked up sentence by
 * sentence in messages.ts: legal text reads better kept whole. A string is a paragraph, an array
 * is a bulleted list. Change all three languages together, and the date with them. {site} and {host}
 * stand for this site's name and address (a group's, with its /g/ part), so every site and group names itself.
 */
export interface LegalDoc {
  updated: string;
  sections: { h: string; body: (string | string[])[] }[];
}

export const PRIVACY: Record<Lang, LegalDoc> = {
  "zh-CN": {
    updated: "最后更新：2027 年 1 月 1 日",
    sections: [
      {
        h: "这个网站是谁的",
        body: [
          "{site}（{host}）是休闲羽毛球群用来报名和记账的网站。每个群由它自己的群主个人运营，不是公司，也不营利。网站的程序和服务器由网站维护者（见下面的「联系我们」）提供和维护；维护者能接触到网站的全部数据，只用于维护网站。群在 Rally约球（badminton.llmat.dev）上时，各群共用同一个网站和同一次登录，下面写着「Rally约球」的几条说的就是这一部分。本政策说明网站收集哪些信息、拿来做什么、谁能看到、保存多久。",
          "本网站不向华盛顿州提供服务。如果你住在华盛顿州，请不要注册或使用本网站。",
        ],
      },
      {
        h: "我们收集的信息",
        body: [
          [
            "申请入群：你填写的用户名、昵称和给群主的留言（选填，申请通过或被拒绝后删除）；以前用邮箱注册的成员还有邮箱。",
            "Google 登录：Google 账号编号、邮箱和头像链接。网站只请求最基本的登录信息，读不到你的 Gmail 邮件、通讯录、云端硬盘或其他 Google 数据。",
            "Badminton Rally App（iPhone 和 Android）：你可以用 Apple 或 Google 在 App 里登录一次，App 就用这个账号进入你所有的群。Apple 登录时，网站得到 Apple 账号编号和邮箱（你可以选择隐藏邮箱，用 Apple 转发的地址）；Google 登录同上。App 在手机上保存一张登录凭证，90 天内打开过 App 就自动续期，最长一年后要重新登录。",
            "Rally约球 的账号：群在 Rally约球 上时，网站在各群之外另存一份账号记录：你的 Google 或 Apple 账号编号、邮箱和名字，你在哪些群、在每个群里是什么身份，以及你选的外观和你用的语言。靠它，你登录一次就能进自己所有的群，「群组」也是照它列出来的。一个账号可以绑定 Google 和 Apple 两种登录方式（「我的 › 登录方式」），后绑定的那一种也只存账号编号和邮箱。如果 Apple 登录给的是你的真实邮箱，并且和你 Google 账号的邮箱相同，网站会自动把两者绑成同一个账号；你可以随时在那里解绑。",
            "申请建群（Rally约球）：你填的群名、群号、主题色、入群要不要审核、你在群里用的名字、打球的地方、大概人数和介绍，连同你的账号邮箱；还有你同意的是哪一版《群主条款》、审核的结果、审核的人写给你的话和时间。群建好以后有人申请改群名时，也会记下新旧群名、申请人的名字和邮箱，以及审核结果。",
            "群的概况（Rally约球）：每个群会把一组只关于整个群的数字交给 Rally约球：成员人数、最近来打球的人数、活动场数和平均人数、常去的球馆、还没结束的活动数和 AI 用量。里面没有任何成员的名字，也没有任何账单或付款的信息。",
            "邀请码和分享链接（Rally约球）：每个群每天有一个邀请码，过了群主定的有效期（1、3 或 7 天）就不能再用；每场活动有一个随机的分享链接。这些都不含任何人的信息。填错邀请码时，只记下是哪个账号在什么时间填错的，保存一天，用来防止有人一个一个地试；建群时查一个群号能不能用，也同样只记账号和时间，保存一天。你从活动分享链接报名、而入群还要审核时，会记下你想报的是哪一场，审核通过后替你报上，随后删除；没通过的，和申请一起删除。",
            "头像：默认用你 Google 账号的头像；你也可以上传一张照片（在手机上裁成小方图后再上传保存），或者选择不用头像。群在 Rally约球 上时，头像跟着账号走：你换头像或选不用，你所在的每个群都一起换。头像只给登录的成员看（排行榜、活动的名单和卡片，以及「最常一起打球」），没登录的访客看不到。",
            "活动记录：报名和取消、带的朋友（人数和你填的名字）、你填的到场和离开时间、出勤、应付金额和付款状态。",
            "比赛（活动是比赛时）：双打里你和谁搭档，抽签后你在哪一队，每场的比分（没打完的，记下哪一队没来或中途退赛），是谁记的、什么时候确认的。报名页只写这个项目谁可以报，网站不问也不记你的性别。",
            "平时的比分（群打开比分记录时）：你和谁一起打、每局的比分、谁记的、你有没有确认。场上有不是成员的人时，只保存记分的人填的名字，也可以不填。确认过的比分，报了这场活动的成员都看得到。",
            "AI 记比分（自愿）：你说一句、写一句或拍一张计分纸时，这句话或这张照片会交给 AI 服务识别，帮你填好比分；同时发过去的有能选的人的名字：平时的活动是这场来打球的成员，比赛是各队的队员。照片里可能有别人的名字。话和照片识别完都不保存，只保存你核对后提交的比分。说话用的是你手机键盘自带的听写，网站不录音。",
            "群积分（群主打开时）：网站从已经有的记录里算出每个人的积分，用到出勤、开活动、帮忙排队、带朋友、收到赞和确认过的比分。每次打开时现算，不另外保存。登录的成员看得到总分，以及打球、贡献、球技各占多少；每一周的明细只有你自己看得到。「水平新高」也从比分算出来，水平的数值不保存，也不给任何人看。",
            "球场排队（活动开了排队时）：成员填的球馆账号用户名和密码、登记的球场和排队情况，以及拍照登记时上传的球馆屏幕照片。照片会交给 AI 服务识别，同时发过去的还有这场的球馆账号用户名（不含密码）；照片里可能有其他人的球馆用户名。照片本身不保存：识别完只留在你的手机网页上，直到你保存球场。",
            "付款通知：活动的收款人把 Venmo 收款通知邮件转发给网站，网站从中读出付款人名字、金额、备注和时间，用来自动对账；邮件的原文不保存。付款人可能不是成员，例如替别人付款的人。Zelle 付款由收款人手动标记。网站碰不到你的银行或 Venmo 账户，也不保存你的银行卡号或 Venmo 密码。",
            "推送通知：你开启推送时，保存浏览器提供的推送地址和密钥。在 Rally约球 的「我的」里打开推送时，这个推送地址会交给你所在的每个群，你可以一个群一个群地关掉。每个群里可以选择接收哪几类通知，群只保存你关掉了哪几类。",
            "卡路里（自愿）：你在 iPhone 上点「读取」时，App（在浏览器里是快捷指令）从「健康」读出这场活动时间段内的活动能量，网站只保存一个总数，只有你自己看得到；你选择加入能量榜后，首页会显示你的名字和今年的总数。网站读不到「健康」里的其他数据。你可以在「个人信息」里删除某一场或全部卡路里记录。",
            "点赞：活动结束后，来打球的成员可以给一起打球的人点赞。点赞时可以再选称号（比如「救球王」，群主和管理员可以给自己的群加称号）。网站保存谁给谁点了赞、选了什么称号；收到赞的人只看得到收到几个赞、每个称号几个，其他成员只看得到赞的数量，都看不到是谁点的。",
            "自付费用（自愿）：你可以在「我的花费」里记下自己在球馆另外付的钱，只有你自己看得到。",
            "抽奖（群里办抽奖时）：抽奖名单按入群先后列出成员的名字和头像，登录的成员都能看到；网站还记录谁在看、打气的次数、你是否选择不参加，以及中奖结果。在看和打气的记录在抽奖结束后删除。",
            "群通知：群主或管理员可以给全群发通知，有标题、正文和最多 4 张图片。只有这个群里状态正常的成员登录后才能看到；被停用、已退群、已删除的账号和群外的人都看不到。图片存放在 Cloudflare 的私有文件存储里。通知到了「显示到」的时间约 6 个月后，连同图片一起删除；群主和管理员也可以随时删除。你点「知道了」只记在你自己的手机或浏览器里，网站不记录谁看过通知。",
            "球场图：群主或管理员可以拍一张球馆张贴的场地平面图，交给 AI 服务识别成球场图。照片识别完就删除，只保存画出来的图。",
            "查数据（自愿）：群主或管理员可以问一句关于本群的话（比如「这个月谁来了三次以上」）。这句话会交给 AI 服务，写成一段查询；发过去的只有这句话和当天的日期，成员名单和查出来的结果都不交给 AI。查询在一份临时的副本上运行，副本里只有本群成员的名字和入群日期、活动、报名和出勤，没有费用、邮箱和谁给谁点了赞，查完就删。AI 还会把这段查询翻回大白话，那一次也不带名单和结果。这句话和结果都不保存。",
            "技术信息：登录用的 Cookie；语言等偏好存在你自己的浏览器里；在 Rally约球 上，外观还会跟着账号保存，换一部手机也一样，你用的语言也会记在账号上，网站给你发邮件时就用这种语言。在 Rally约球 上，网站还会数每天有多少个浏览器打开过它，按系统和浏览器的种类和版本号（例如「iOS 18 · Safari」「Android · Chrome 124」）各记一个总数，用来发现哪一类手机上显示有问题；只有数字，不记是谁，也不记 IP 地址。为了让一个浏览器一天只算一次，网站会在浏览器里放一个只写着日期的 Cookie。网站还按同样的种类记页面打开后有没有正常跑起来。这些数字 90 天后删除。每场活动另外按系统的大类（iPhone / iPad、安卓、电脑）各记三个总数：打开过这场活动页面的、活动正常显示出来的、报名的，同样不记是谁；管这场活动的人能看到，活动结束 90 天后删除。为了让一个浏览器在一场活动里只算一次，你的浏览器里会记下哪几场已经算过，这个记号留在你的浏览器里，不会发给网站。人很少的活动里，这些总数有可能让人猜出某个人用的是哪一类手机。网站没有广告，也不用第三方统计工具；网站不跟踪你在其他网站上的活动，所以对浏览器的「请勿跟踪」（Do Not Track）信号不做区别处理。",
          ],
        ],
      },
      {
        h: "这些信息用来做什么",
        body: [
          "只用于运行这个羽毛球群：登录和识别成员、审核入群申请、发送审核结果邮件、组织活动、计算和催收费用、自动对账、发送你开启的推送通知，以及维护网站。我们不出售个人信息，也不用于广告。",
        ],
      },
      {
        h: "谁能看到",
        body: [
          [
            "没加入群的人：看不到群里的活动、成员和排行榜，凭群的网址也打不开群的任何页面。只有两种情况能看到一点，都要有成员给你：拿到邀请码或邀请二维码的人，登录后能看到群名、成员人数和入群要不要审核；拿到某一场活动的分享链接的人，不用登录就能看到群名和这一场的日期、时间、球馆名、详细地址和报名人数，看不到名单、备注和别的活动。分享链接在这场活动结束后失效；群主可以关掉「成员可以把活动分享到群外」，组织这场活动的人也可以让它的链接提前失效。",
            "其他成员：报了名的成员能看到这场活动的完整名单，包括名字、带的朋友和填的到场离开时间；活动是比赛时，还能看到各队是谁、比分和名次；活动开了球场排队时，还能看到大家填的球馆账号和密码（没经过审核就入群的新成员，要来打过一次球之后才看得到别人填的密码）。第一次来这个群打球的人，名单上会标「第一次来」，那场活动结束后就不标了。没报名的成员看不到名单，只在活动卡片上看到常和自己一起打球的人（最近 90 天一起打过 3 次以上）里谁报了名，最多 3 位，有名字和头像。登录的成员能在首页看到群主或管理员公开的排行榜：出勤、在场时长、进步、连续、带朋友、排队帮忙、早报名的次数和名次，群主打开群积分时的积分，以及自愿加入的能量榜。你可以在「个人信息 › 设置 › 隐私」里关掉任何一个榜，关掉后那个榜上就没有你的名字和头像，群主和管理员也看不到。别人看不到你的账单、邮箱或昵称。",
            "群主：能看到全部信息，用于管理活动和成员。",
            "管理员（如果群主任命了管理员）：能看到所有成员和入群申请的资料、所有活动的费用和付款，用于帮群主管理活动和成员。",
            "组织者（如果群主任命了组织者）：可以查看所有成员和入群申请的资料，包括邮箱、昵称、申请留言、群主写的备注名和出勤记录；还能看到他们自己负责的活动的费用和付款，以及付到他们自己 Venmo 或 Zelle 账户的收款。",
            "Rally约球 的审核员（由超级管理员任命）：能看到建群申请和改名申请，包括申请人的名字，待审核时还有申请人的邮箱；也能看到每个群的概况：群名、群号、群主的名字、成员人数和上面说的那组数字。看不到群里的成员、名单、账单和付款，也看不到群主的邮箱。",
            "Rally约球 的网站管理员和超级管理员：除了审核员能看到的，还能看到群主的邮箱和全站的 AI 花销；他们可以停用或恢复一个群，停用时要写明原因。超级管理员目前就是网站维护者，还能看到审核员和网站管理员在「管理」里做过什么。这几种身份可以给一个群写备注，备注只有他们自己看得到；他们在「管理」里不能删除任何群的数据。",
            "群被停用时（Rally约球）：成员打不开群里的页面，只看到停用的日期和网站维护者的联系方式；停用的原因只给群主和管理员看。",
          ],
          "网站靠以下服务运行，它们只在提供服务所需的范围内处理数据：",
          [
            "Cloudflare：网站托管、数据库、接收转发的付款邮件，以及存放数据库备份：每次发布新版本前和每周各备份一次，备份加密后放在私有的存储空间里，保存 90 天。Cloudflare 会记录 IP 地址等访问日志。群在 Rally约球 上时，每个群的数据库和账号记录每周各备份一次，同样加密、保存 90 天；另外 Cloudflare 会保留数据库最近 30 天的改动，用来在出问题时恢复。在 Rally约球 上，你上传的头像照片存放在 Cloudflare 的私有文件存储里；你换头像、选不用头像或删除账号后，这份照片在一小时左右删除。",
            "Google：Google 登录。",
            "Apple：在 App 里用 Apple 登录。",
            "Resend：发送审核结果邮件；你在「隐私」里举报不当内容时，把你写的话连同你的名字发给群主和网站维护者（举报群或群主时只发给网站维护者），网站不保存举报的内容，只记当天举报了几次；你在「我的」›「问题反馈」里反馈问题时，把你写的话连同你的名字、邮箱和你加入的群的名字发给网站维护者；「附上设备信息」开着时，还有页面上先显示给你看的那段设备信息（系统和浏览器的种类和版本、屏幕大小、语言、时区等），关掉就不发；你加了截图时，截图也随这封邮件发出。网站不保存反馈的内容和截图，只记当天反馈了几次；在 Rally约球 上还有建群申请和改名的通知与结果、群被停用或恢复的通知、停用的群快到删除日期的提醒和删除后的通知、网站发给所有群主的公告，以及群主重设密码或安全 PIN、网站管理员和超级管理员设置管理 PIN 时的验证码。",
            "Telegram：给群主、管理员和组织者发活动通知，内容包括成员名字和金额。",
            "AI 服务：拍照登记、球场图、AI 记比分和查数据用的 AI 模型，由网站选用，目前是微软 Azure 或 Anthropic；换成别的公司时，会先更新这里。",
            "OpenStreetMap 的公共查询服务（Photon 和 Overpass）：活动填了新的球馆地址时，网站把这个地址发给它们查一次位置和周围的街道，画成活动卡片上的地图。只发地址，不发是哪个群、哪场活动和谁会去；你的手机不会连到它们。半年没有活动用到这个地址，地图就删除。",
            "美国人口普查局的公共地址查询服务：OpenStreetMap 查不到的美国球馆地址，网站改问它在哪里。同样只发地址，由网站发出。",
            "浏览器的推送服务（Apple、Google 或 Mozilla）：转送推送通知，内容是加密的。",
            "Google 表格：群主自己的 Google 表格每天同步一份网站数据，作为备份和对账用。",
            "Rally约球（badminton.llmat.dev，由同一位网站维护者运营）：群在 Rally约球 上时，它保存上面说的账号记录、建群申请和群的概况。你在 Rally约球 或 App 里看「群组」和「活动」时，它向你所在的每个群问你在那个群的名字、身份、未付金额和近期活动，只用来显示给你，不另外保存。你从 Rally约球 或 App 打开一个群时，它给那个群一张只能用 2 分钟的登录凭证，让你不用再登录一次；你退出 App 时，它记下那次登录的编号，让那张凭证作废。还在用自己网址的群，也是用同样的办法接入的。",
          ],
        ],
      },
      {
        h: "保存多久",
        body: [
          [
            "成员资料和活动记录：在你是成员期间一直保存。",
            "群里的记录：群操作记录和活动操作记录保存 2 年；每次使用 AI 的记录（时间、模型和用量，不含照片和你说的话）保存 1 年。",
            "Rally约球 的账号记录：只要你还是某个群的成员，或者提交过建群申请，就一直保存；你不再属于任何一个群、也没有申请记录时，账号记录随之删除；登录后一直没有加入任何群、也没有申请过建群的，90 天后删除。",
            "建群申请、改名申请、对群的备注和「管理」里的操作记录（Rally约球）：没通过的建群申请 90 天后删除；通过的，90 天后只留下群名、群号、打球的地方、大概人数和审核的记录（谁批准的、时间、写给你的话、你同意的条款版本），介绍和你在群里用的名字会删掉。改名申请留着新旧群名、申请人的名字和审核结果，申请人的邮箱在审核结果发出后删除。「管理」里的操作记录保存 2 年；网站给所有群主发公告时，会记下发给了哪些群主的邮箱、每封是否发出，只有超级管理员能看，和公告一起保存 2 年；对群的备注一直保存。这些用来说明一个群是怎么建的、谁批准的、为什么被停用。被停用的群，资料原样保留，可以恢复；停用满 90 天仍没有恢复的，超级管理员确认后永久删除，包括它的备份。停用时、到期前 30 天和前 7 天会发邮件提醒群主导出资料。删除后只留下群号和编号，不再给别的群使用。",
            "卡路里：保存到你自己删除为止，删除后立即从网站移除。",
            "球场排队：球馆账号（用户名和密码）、登记的球场和照片识别结果只在这场活动期间保存，活动结束 3 小时后（排队卡片消失时）全部删除。",
            "退群后：你可以随时自己退出一个群，马上生效。没有欠款的，资料在群里再保留一段时间（默认 30 天，群主可以改成 1–365 天），这期间你可以重新加入；到期后按下面「删除账号后」的做法自动删除。还有费用没付清，或者还在没结算的活动名单上的，资料会保留到付清、由群主处理为止，网站每周用推送提醒你一次（如果你开着推送）。",
            "删除账号后（你自己删除，或群主删除成员）：登录、名字、昵称、邮箱、头像、申请留言、备注、推送订阅、卡路里、点赞和自付费用记录立即删除，你带的朋友的名字也一并删除；你参加的比赛里，你那一队和它的比分也会删除。过去活动的名单、账单和收到的付款记录会留着，因为账目需要完整，但上面只显示「已删除成员」和成员编号。已经做好的数据库备份里的内容会随备份在 90 天内删除。",
            "登录状态保存 30 天；App 的登录凭证 90 天没打开 App 就失效，最长一年；你退出 App 后，总入口记下的作废编号在 90 天后删除；移到回收站的 Venmo 收款 30 天后永久删除；付款邮件的处理日志（只有时间和结果）120 天后删除；群主开启付款记录诊断后，还会保存邮件标题、付款人、交易编号、备注和处理步骤，仅群主可见，不保存完整邮件正文，诊断记录 14 天后删除；数据库备份 90 天后删除；Rally约球 上数据库最近 30 天的改动记录到期自动清除。",
          ],
        ],
      },
      {
        h: "你的选择",
        body: [
          "你可以在「个人信息」里修改名字和邮箱、开关推送通知、删除自己的卡路里记录，也可以随时退出 Google 登录；在 App 里退出登录会退出所有的群，并让那次登录的凭证作废。你还可以在「个人信息」里自己删除账号（有未付清的费用，或还在没结算的活动名单上时，要先处理完）。想查看、更正或删除你的个人信息，请联系网站维护者（见下面的「联系我们」）。群在 Rally约球 上时，在一个群里删除账号只删那个群里的资料，不影响你在其他群；想把整个账号删掉，在 Rally约球 的「我的」›「账号」里点「删除账号」：你在每个群里的资料、Rally约球 的账号记录和建群申请一起删除，各台设备上的登录也一起退出。",
          "本网站不面向 13 岁以下的儿童。",
        ],
      },
      {
        h: "政策变更",
        body: ["本政策更新时，会修改上面的日期；重要变化会在羽毛球群里通知。"],
      },
      {
        h: "联系我们",
        body: [`有关隐私或账号的问题，请联系网站维护者：${CONTACT}。`],
      },
    ],
  },
  "zh-TW": {
    updated: "最後更新：2027 年 1 月 1 日",
    sections: [
      {
        h: "這個網站是誰的",
        body: [
          "{site}（{host}）是休閒羽毛球群用來報名和記帳的網站。每個群由它自己的群主個人經營，不是公司，也不營利。網站的程式和伺服器由網站維護者（見下面的「聯絡我們」）提供和維護；維護者能接觸到網站的全部資料，只用於維護網站。群在 Rally約球（badminton.llmat.dev）上時，各群共用同一個網站和同一次登入，下面寫著「Rally約球」的幾條說的就是這一部分。本政策說明網站收集哪些資訊、拿來做什麼、誰能看到、保存多久。",
          "本網站不向華盛頓州提供服務。如果你住在華盛頓州，請不要註冊或使用本網站。",
        ],
      },
      {
        h: "我們收集的資訊",
        body: [
          [
            "申請入群：你填寫的使用者名稱、暱稱和給群主的留言（選填，申請通過或被拒絕後刪除）；以前用電子郵件註冊的成員還有電子郵件。",
            "Google 登入：Google 帳號編號、電子郵件和頭像連結。網站只請求最基本的登入資訊，讀不到你的 Gmail 郵件、聯絡人、雲端硬碟或其他 Google 資料。",
            "Badminton Rally App（iPhone 和 Android）：你可以用 Apple 或 Google 在 App 裡登入一次，App 就用這個帳號進入你所有的群。Apple 登入時，網站得到 Apple 帳號編號和電子郵件（你可以選擇隱藏郵件，用 Apple 轉寄的地址）；Google 登入同上。App 在手機上保存一張登入憑證，90 天內打開過 App 就自動續期，最長一年後要重新登入。",
            "Rally約球 的帳號：群在 Rally約球 上時，網站在各群之外另存一份帳號記錄：你的 Google 或 Apple 帳號編號、電子郵件和名字，你在哪些群、在每個群裡是什麼身分，以及你選的外觀和你用的語言。靠它，你登入一次就能進自己所有的群，「群組」也是照它列出來的。一個帳號可以綁定 Google 和 Apple 兩種登入方式（「我的 › 登入方式」），後綁定的那一種也只存帳號編號和電子郵件。如果 Apple 登入給的是你的真實電子郵件，並且和你 Google 帳號的電子郵件相同，網站會自動把兩者綁成同一個帳號；你可以隨時在那裡解除綁定。",
            "申請建群（Rally約球）：你填的群名、群號、主題色、入群要不要審核、你在群裡用的名字、打球的地方、大概人數和介紹，連同你的帳號電子郵件；還有你同意的是哪一版《群主條款》、審核的結果、審核的人寫給你的話和時間。群建好以後有人申請改群名時，也會記下新舊群名、申請人的名字和電子郵件，以及審核結果。",
            "群的概況（Rally約球）：每個群會把一組只關於整個群的數字交給 Rally約球：成員人數、最近來打球的人數、活動場數和平均人數、常去的球館、還沒結束的活動數和 AI 用量。裡面沒有任何成員的名字，也沒有任何帳單或付款的資訊。",
            "邀請碼和分享連結（Rally約球）：每個群每天有一個邀請碼，過了群主定的有效期（1、3 或 7 天）就不能再用；每場活動有一個隨機的分享連結。這些都不含任何人的資訊。填錯邀請碼時，只記下是哪個帳號在什麼時間填錯的，儲存一天，用來防止有人一個一個地試；建群時查一個群號能不能用，也同樣只記帳號和時間，儲存一天。你從活動分享連結報名、而入群還要審核時，會記下你想報的是哪一場，審核通過後替你報上，隨後刪除；沒通過的，和申請一起刪除。",
            "頭像：預設用你 Google 帳號的頭像；你也可以上傳一張照片（在手機上裁成小方圖後再上傳儲存），或者選擇不用頭像。群在 Rally約球 上時，頭像跟著帳號走：你換頭像或選不用，你所在的每個群都一起換。頭像只給登入的成員看（排行榜、活動的名單和卡片，以及「最常一起打球」），沒登入的訪客看不到。",
            "活動記錄：報名和取消、帶的朋友（人數和你填的名字）、你填的到場和離開時間、出席、應付金額和付款狀態。",
            "比賽（活動是比賽時）：雙打裡你和誰搭檔，抽籤後你在哪一隊，每場的比分（沒打完的，記下哪一隊沒來或中途退賽），是誰記的、什麼時候確認的。報名頁只寫這個項目誰可以報，網站不問也不記你的性別。",
            "平時的比分（群開啟比分記錄時）：你和誰一起打、每局的比分、誰記的、你有沒有確認。場上有不是成員的人時，只儲存記分的人填的名字，也可以不填。確認過的比分，報了這場活動的成員都看得到。",
            "AI 記比分（自願）：你說一句、寫一句或拍一張計分紙時，這句話或這張照片會交給 AI 服務辨識，幫你填好比分；同時傳過去的有能選的人的名字：平時的活動是這場來打球的成員，比賽是各隊的隊員。照片裡可能有別人的名字。話和照片辨識完都不保存，只保存你核對後提交的比分。說話用的是你手機鍵盤內建的聽寫，網站不錄音。",
            "群積分（群主開啟時）：網站從已經有的記錄裡算出每個人的積分，用到出席、開活動、幫忙排隊、帶朋友、收到讚和確認過的比分。每次打開時現算，不另外儲存。登入的成員看得到總分，以及打球、貢獻、球技各佔多少；每一週的明細只有你自己看得到。「水平新高」也從比分算出來，水平的數值不儲存，也不給任何人看。",
            "球場排隊（活動開了排隊時）：成員填的球館帳號使用者名稱和密碼、登記的球場和排隊情況，以及拍照登記時上傳的球館螢幕照片。照片會交給 AI 服務辨識，同時傳過去的還有這場的球館帳號使用者名稱（不含密碼）；照片裡可能有其他人的球館使用者名稱。照片本身不保存：辨識完只留在你的手機網頁上，直到你儲存球場。",
            "付款通知：活動的收款人把 Venmo 收款通知郵件轉寄給網站，網站從中讀出付款人名字、金額、備註和時間，用來自動對帳；郵件的原文不保存。付款人可能不是成員，例如替別人付款的人。Zelle 付款由收款人手動標記。網站碰不到你的銀行或 Venmo 帳戶，也不保存你的銀行卡號或 Venmo 密碼。",
            "推播通知：你開啟推播時，保存瀏覽器提供的推播位址和金鑰。在 Rally約球 的「我的」裡開啟推播時，這個推播位址會交給你所在的每個群，你可以一個群一個群地關掉。每個群裡可以選擇接收哪幾類通知，群只保存你關掉了哪幾類。",
            "卡路里（自願）：你在 iPhone 上點「讀取」時，App（在瀏覽器裡是捷徑）從「健康」讀出這場活動時間段內的活動能量，網站只保存一個總數，只有你自己看得到；你選擇加入能量榜後，首頁會顯示你的名字和今年的總數。網站讀不到「健康」裡的其他資料。你可以在「個人資訊」裡刪除某一場或全部卡路里記錄。",
            "按讚：活動結束後，來打球的成員可以給一起打球的人按讚。按讚時可以再選稱號（比如「救球王」，群主和管理員可以給自己的群加稱號）。網站保存誰給誰按了讚、選了什麼稱號；收到讚的人只看得到收到幾個讚、每個稱號幾個，其他成員只看得到讚的數量，都看不到是誰按的。",
            "自付費用（自願）：你可以在「我的花費」裡記下自己在球館另外付的錢，只有你自己看得到。",
            "抽獎（群裡辦抽獎時）：抽獎名單按入群先後列出成員的名字和頭像，登入的成員都能看到；網站還記錄誰在看、打氣的次數、你是否選擇不參加，以及中獎結果。在看和打氣的記錄在抽獎結束後刪除。",
            "群通知：群主或管理員可以給全群發通知，有標題、內文和最多 4 張圖片。只有這個群裡狀態正常的成員登入後才能看到；被停用、已退群、已刪除的帳號和群外的人都看不到。圖片存放在 Cloudflare 的私有檔案儲存空間裡。通知到了「顯示到」的時間約 6 個月後，連同圖片一起刪除；群主和管理員也可以隨時刪除。你點「知道了」只記在你自己的手機或瀏覽器裡，網站不記錄誰看過通知。",
            "球場圖：群主或管理員可以拍一張球館張貼的場地平面圖，交給 AI 服務辨識成球場圖。照片辨識完就刪除，只保存畫出來的圖。",
            "查資料（自願）：群主或管理員可以問一句關於本群的話（比如「這個月誰來了三次以上」）。這句話會交給 AI 服務，寫成一段查詢；傳過去的只有這句話和當天的日期，成員名單和查出來的結果都不交給 AI。查詢在一份臨時的副本上執行，副本裡只有本群成員的名字和入群日期、活動、報名和出勤，沒有費用、電子郵件和誰給誰按了讚，查完就刪。AI 還會把這段查詢翻回白話，那一次也不帶名單和結果。這句話和結果都不保存。",
            "技術資訊：登入用的 Cookie；語言等偏好存在你自己的瀏覽器裡；在 Rally約球 上，外觀還會跟著帳號保存，換一支手機也一樣，你用的語言也會記在帳號上，網站寄電子郵件給你時就用這種語言。在 Rally約球 上，網站還會數每天有多少個瀏覽器打開過它，按系統和瀏覽器的種類和版本號（例如「iOS 18 · Safari」「Android · Chrome 124」）各記一個總數，用來發現哪一類手機上顯示有問題；只有數字，不記是誰，也不記 IP 位址。為了讓一個瀏覽器一天只算一次，網站會在瀏覽器裡放一個只寫著日期的 Cookie。網站還按同樣的種類記頁面打開後有沒有正常跑起來。這些數字 90 天後刪除。每場活動另外按系統的大類（iPhone / iPad、Android、電腦）各記三個總數：打開過這場活動頁面的、活動正常顯示出來的、報名的，同樣不記是誰；管這場活動的人能看到，活動結束 90 天後刪除。為了讓一個瀏覽器在一場活動裡只算一次，你的瀏覽器裡會記下哪幾場已經算過，這個記號留在你的瀏覽器裡，不會傳給網站。人很少的活動裡，這些總數有可能讓人猜出某個人用的是哪一類手機。網站沒有廣告，也不用第三方統計工具；網站不追蹤你在其他網站上的活動，所以對瀏覽器的「不要追蹤」（Do Not Track）訊號不做區別處理。",
          ],
        ],
      },
      {
        h: "這些資訊用來做什麼",
        body: [
          "只用於經營這個羽毛球群：登入和識別成員、審核入群申請、寄送審核結果郵件、組織活動、計算和催收費用、自動對帳、傳送你開啟的推播通知，以及維護網站。我們不出售個人資訊，也不用於廣告。",
        ],
      },
      {
        h: "誰能看到",
        body: [
          [
            "沒加入群的人：看不到群裡的活動、成員和排行榜，憑群的網址也打不開群的任何頁面。只有兩種情況能看到一點，都要有成員給你：拿到邀請碼或邀請二維碼的人，登入後能看到群名、成員人數和入群要不要審核；拿到某一場活動的分享連結的人，不用登入就能看到群名和這一場的日期、時間、球館名、詳細地址和報名人數，看不到名單、備註和別的活動。分享連結在這場活動結束後失效；群主可以關掉「成員可以把活動分享到群外」，組織這場活動的人也可以讓它的連結提前失效。",
            "其他成員：報了名的成員能看到這場活動的完整名單，包括名字、帶的朋友和填的到場離開時間；活動是比賽時，還能看到各隊是誰、比分和名次；活動開了球場排隊時，還能看到大家填的球館帳號和密碼（沒經過審核就入群的新成員，要來打過一次球之後才看得到別人填的密碼）。第一次來這個群打球的人，名單上會標「第一次來」，那場活動結束後就不標了。沒報名的成員看不到名單，只在活動卡片上看到常和自己一起打球的人（最近 90 天一起打過 3 次以上）裡誰報了名，最多 3 位，有名字和頭像。登入的成員能在首頁看到群主或管理員公開的排行榜：出席、在場時長、進步、連續、帶朋友、排隊幫忙、早報名的次數和名次，群主開啟群積分時的積分，以及自願加入的能量榜。你可以在「個人資訊 › 設定 › 隱私」裡關掉任何一個榜，關掉後那個榜上就沒有你的名字和頭像，群主和管理員也看不到。別人看不到你的帳單、電子郵件或暱稱。",
            "群主：能看到全部資訊，用於管理活動和成員。",
            "管理員（如果群主任命了管理員）：能看到所有成員和入群申請的資料、所有活動的費用和付款，用於幫群主管理活動和成員。",
            "組織者（如果群主任命了組織者）：可以查看所有成員和入群申請的資料，包括電子郵件、暱稱、申請留言、群主寫的備註名和出席記錄；還能看到他們自己負責的活動的費用和付款，以及付到他們自己 Venmo 或 Zelle 帳戶的收款。",
            "Rally約球 的審核員（由超級管理員任命）：能看到建群申請和改名申請，包括申請人的名字，待審核時還有申請人的電子郵件；也能看到每個群的概況：群名、群號、群主的名字、成員人數和上面說的那組數字。看不到群裡的成員、名單、帳單和付款，也看不到群主的電子郵件。",
            "Rally約球 的網站管理員和超級管理員：除了審核員能看到的，還能看到群主的電子郵件和全站的 AI 花費；他們可以停用或恢復一個群，停用時要寫明原因。超級管理員目前就是網站維護者，還能看到審核員和網站管理員在「管理」裡做過什麼。這幾種身分可以給一個群寫備註，備註只有他們自己看得到；他們在「管理」裡不能刪除任何群的資料。",
            "群被停用時（Rally約球）：成員打不開群裡的頁面，只看到停用的日期和網站維護者的聯絡方式；停用的原因只給群主和管理員看。",
          ],
          "網站靠以下服務運作，它們只在提供服務所需的範圍內處理資料：",
          [
            "Cloudflare：網站託管、資料庫、接收轉寄的付款郵件，以及存放資料庫備份：每次發布新版本前和每週各備份一次，備份加密後放在私有的儲存空間裡，保存 90 天。Cloudflare 會記錄 IP 位址等存取日誌。群在 Rally約球 上時，每個群的資料庫和帳號記錄每週各備份一次，同樣加密、保存 90 天；另外 Cloudflare 會保留資料庫最近 30 天的改動，用來在出問題時復原。在 Rally約球 上，你上傳的頭像照片存放在 Cloudflare 的私有檔案儲存裡；你換頭像、選不用頭像或刪除帳號後，這份照片在一小時左右刪除。",
            "Google：Google 登入。",
            "Apple：在 App 裡用 Apple 登入。",
            "Resend：寄送審核結果郵件；你在「隱私」裡檢舉不當內容時，把你寫的話連同你的名字寄給群主和網站維護者（檢舉群或群主時只寄給網站維護者），網站不保存檢舉的內容，只記當天檢舉了幾次；你在「我的」›「問題回報」裡回報問題時，把你寫的話連同你的名字、電子郵件和你加入的群的名字傳給網站維護者；「附上裝置資訊」開著時，還有頁面上先顯示給你看的那段裝置資訊（系統和瀏覽器的種類和版本、螢幕大小、語言、時區等），關掉就不傳；你加了截圖時，截圖也隨這封電子郵件傳出。網站不保存回報的內容和截圖，只記當天回報了幾次；在 Rally約球 上還有建群申請和改名的通知與結果、群被停用或恢復的通知、停用的群快到刪除日期的提醒和刪除後的通知、網站發給所有群主的公告，以及群主重設密碼或安全 PIN、網站管理員和超級管理員設定管理 PIN 時的驗證碼。",
            "Telegram：給群主、管理員和組織者傳送活動通知，內容包括成員名字和金額。",
            "AI 服務：拍照登記、球場圖、AI 記比分和查資料用的 AI 模型，由網站選用，目前是微軟 Azure 或 Anthropic；換成別的公司時，會先更新這裡。",
            "OpenStreetMap 的公共查詢服務（Photon 和 Overpass）：活動填了新的球館地址時，網站把這個地址傳給它們查一次位置和周圍的街道，畫成活動卡片上的地圖。只傳地址，不傳是哪個群、哪場活動和誰會去；你的手機不會連到它們。半年沒有活動用到這個地址，地圖就刪除。",
            "美國人口普查局的公共地址查詢服務：OpenStreetMap 查不到的美國球館地址，網站改問它在哪裡。同樣只傳地址，由網站發出。",
            "瀏覽器的推播服務（Apple、Google 或 Mozilla）：轉送推播通知，內容是加密的。",
            "Google 試算表：群主自己的 Google 試算表每天同步一份網站資料，作為備份和對帳用。",
            "Rally約球（badminton.llmat.dev，由同一位網站維護者經營）：群在 Rally約球 上時，它保存上面說的帳號記錄、建群申請和群的概況。你在 Rally約球 或 App 裡看「群組」和「活動」時，它向你所在的每個群問你在那個群的名字、身分、未付金額和近期活動，只用來顯示給你，不另外保存。你從 Rally約球 或 App 打開一個群時，它給那個群一張只能用 2 分鐘的登入憑證，讓你不用再登入一次；你登出 App 時，它記下那次登入的編號，讓那張憑證作廢。還在用自己網址的群，也是用同樣的辦法接入的。",
          ],
        ],
      },
      {
        h: "保存多久",
        body: [
          [
            "成員資料和活動記錄：在你是成員期間一直保存。",
            "群裡的記錄：群操作記錄和活動操作記錄保存 2 年；每次使用 AI 的記錄（時間、模型和用量，不含照片和你說的話）保存 1 年。",
            "Rally約球 的帳號記錄：只要你還是某個群的成員，或者提交過建群申請，就一直保存；你不再屬於任何一個群、也沒有申請記錄時，帳號記錄隨之刪除；登入後一直沒有加入任何群、也沒有申請過建群的，90 天後刪除。",
            "建群申請、改名申請、對群的備註和「管理」裡的操作記錄（Rally約球）：沒通過的建群申請 90 天後刪除；通過的，90 天後只留下群名、群號、打球的地方、大概人數和審核的記錄（誰核准的、時間、寫給你的話、你同意的條款版本），介紹和你在群裡用的名字會刪掉。改名申請留著新舊群名、申請人的名字和審核結果，申請人的電子郵件在審核結果寄出後刪除。「管理」裡的操作記錄保存 2 年；網站給所有群主發公告時，會記下發給了哪些群主的電子郵件、每封是否寄出，只有超級管理員能看，和公告一起保存 2 年；對群的備註一直保存。這些用來說明一個群是怎麼建的、誰核准的、為什麼被停用。被停用的群，資料原樣保留，可以恢復；停用滿 90 天仍沒有恢復的，超級管理員確認後永久刪除，包括它的備份。停用時、到期前 30 天和前 7 天會寄信提醒群主匯出資料。刪除後只留下群號和編號，不再給別的群使用。",
            "卡路里：保存到你自己刪除為止，刪除後立即從網站移除。",
            "球場排隊：球館帳號（使用者名稱和密碼）、登記的球場和照片辨識結果只在這場活動期間保存，活動結束 3 小時後（排隊卡片消失時）全部刪除。",
            "退群後：你可以隨時自己退出一個群，馬上生效。沒有欠款的，資料在群裡再保留一段時間（預設 30 天，群主可以改成 1–365 天），這期間你可以重新加入；到期後按下面「刪除帳號後」的做法自動刪除。還有費用沒付清，或者還在沒結算的活動名單上的，資料會保留到付清、由群主處理為止，網站每週用推播提醒你一次（如果你開著推播）。",
            "刪除帳號後（你自己刪除，或群主刪除成員）：登入、名字、暱稱、電子郵件、頭像、申請留言、備註、推播訂閱、卡路里、按讚和自付費用記錄立即刪除，你帶的朋友的名字也一併刪除；你參加的比賽裡，你那一隊和它的比分也會刪除。過去活動的名單、帳單和收到的付款記錄會留著，因為帳目需要完整，但上面只顯示「已刪除成員」和成員編號。已經做好的資料庫備份裡的內容會隨備份在 90 天內刪除。",
            "登入狀態保存 30 天；App 的登入憑證 90 天沒打開 App 就失效，最長一年；你登出 App 後，總入口記下的作廢編號在 90 天後刪除；移到資源回收筒的 Venmo 收款 30 天後永久刪除；付款郵件的處理日誌（只有時間和結果）120 天後刪除；群主開啟付款記錄診斷後，還會保存郵件標題、付款人、交易編號、備註和處理步驟，僅群主可見，不保存完整郵件正文，診斷記錄 14 天後刪除；資料庫備份 90 天後刪除；Rally約球 上資料庫最近 30 天的改動記錄到期自動清除。",
          ],
        ],
      },
      {
        h: "你的選擇",
        body: [
          "你可以在「個人資訊」裡修改名字和電子郵件、開關推播通知、刪除自己的卡路里記錄，也可以隨時登出 Google；在 App 裡登出會登出所有的群，並讓那次登入的憑證作廢。你還可以在「個人資訊」裡自己刪除帳號（有未付清的費用，或還在沒結算的活動名單上時，要先處理完）。想查看、更正或刪除你的個人資訊，請聯絡網站維護者（見下面的「聯絡我們」）。群在 Rally約球 上時，在一個群裡刪除帳號只刪那個群裡的資料，不影響你在其他群；想把整個帳號刪掉，在 Rally約球 的「我的」›「帳號」裡點「刪除帳號」：你在每個群裡的資料、Rally約球 的帳號記錄和建群申請一起刪除，各台裝置上的登入也一起登出。",
          "本網站不以 13 歲以下的兒童為對象。",
        ],
      },
      {
        h: "政策變更",
        body: ["本政策更新時，會修改上面的日期；重要變化會在羽毛球群裡通知。"],
      },
      {
        h: "聯絡我們",
        body: [`有關隱私或帳號的問題，請聯絡網站維護者：${CONTACT}。`],
      },
    ],
  },
  en: {
    updated: "Last updated: January 1, 2027",
    sections: [
      {
        h: "Who runs this site",
        body: [
          '{site} ({host}) is a sign-up and bookkeeping site for casual badminton groups. Each group is run by its own owner as an individual, not by a company, and makes no money. The site\'s software and servers are provided and maintained by the site maintainer (see "Contact" below), who can access all of the site\'s data and uses it only to keep the site running. Groups on Badminton Rally (badminton.llmat.dev) share one website and one sign-in; the items below marked "Badminton Rally" are about that shared part. This policy explains what the site collects, what it is used for, who can see it, and how long it is kept.',
          "This site does not offer its service in Washington State. If you live in Washington State, please do not sign up for or use this site.",
        ],
      },
      {
        h: "Information we collect",
        body: [
          [
            "When you apply to join: the username, nickname and optional note to the group owner that you enter (the note is deleted once the application is approved or refused), plus the email address of members who signed up by email before.",
            "When you sign in with Google: your Google account ID, email address and profile photo link. The site asks only for basic sign-in information and cannot read your Gmail, contacts, Drive or any other Google data.",
            "Badminton Rally app (iPhone and Android): you can sign in once in the app with Apple or Google, and the app opens all your groups with that account. With Apple, the site gets your Apple account ID and email address (you may hide your email and use Apple's relay address); with Google, the same as above. The app keeps a sign-in pass on your phone, renewed whenever you open the app within 90 days, and asks you to sign in again after a year at most.",
            'Your Badminton Rally account: for groups on Badminton Rally, the site keeps an account record beside the groups: your Google or Apple account ID, email address and name, which groups you are in and your role in each, and the appearance and language you chose. With it you sign in once for all your groups, and "My groups" is listed from it. One account can have both Google and Apple as sign-in methods ("Me › Sign-in methods"); for the one linked later the site also keeps only the account ID and email address. If Apple gives the site your real email address and it is the same as the one of your Google account, the site links the two as one account automatically; you can unlink it there at any time.',
            "Applying to start a group (Badminton Rally): the group name, Group ID, colour, whether joining needs approval, the name you use in the group, where you play, the rough size and the introduction you enter, together with your account's email address; and which version of the Owner Terms you agreed to, the decision, what the person who decided wrote to you, and when. When someone later asks to rename a group, the old and new names, the name and email address of who asked, and the decision are recorded too.",
            "A group's overview (Badminton Rally): each group hands Badminton Rally a set of figures about the group as a whole: number of members, how many played recently, number of events and average turnout, the venues it uses most, events not yet over, and AI usage. It holds no member's name and nothing about bills or payments.",
            "Invite codes and share links (Badminton Rally): each group has one invite code a day, which stops working after the time the Owner chose (1, 3 or 7 days); each event has one random share link. Neither holds anything about a person. When a wrong invite code is entered, only which account entered it and when is recorded, for one day, so that nobody can try codes one after another; asking whether a Group ID is free when starting a group is recorded the same way, account and time only, for one day. When you sign up from an event's share link and joining still needs approval, the event you asked for is recorded, you are signed up once approved, and the record is then deleted; if you are not approved, it is deleted with your application.",
            "Profile photo: your Google account's photo by default; you can instead upload a photo (cropped to a small square on your phone before it is uploaded and stored), or choose none. For groups on Badminton Rally the photo goes with your account: a new photo, or the choice of none, is applied in every group you are in. Only signed-in members see it (on the leaderboards, on event rosters and cards, and in Played with most); visitors who aren't signed in don't.",
            "Event records: sign-ups and cancellations, friends you bring (how many, and any names you enter), the arrival and leaving times you enter, attendance, amounts owed and payment status.",
            "Competitions (when an event is one): whom you play doubles with, the side you are on after the draw, the score of each match (or, when it wasn't finished, which side didn't come or retired), who recorded it and when it was confirmed. The sign-up page only says who may enter; the site neither asks for nor records your gender.",
            "Everyday scores (when the group has score recording on): whom you played with and against, the score of each game, who recorded it and whether you confirmed it. For a player who isn't a member, only the name the recorder typed is kept, and it can be left empty. Confirmed scores are shown to the members signed up for that event.",
            "AI score entry (voluntary): when you say or type a sentence or photograph a score sheet, that sentence or photo goes to an AI service, which fills in the scores for you. The names that can be picked go with it: at an ordinary event the members who came to play, in a competition the players of each side. A photo may show other people's names. Neither the sentence nor the photo is kept once read; only the scores you check and submit are. Speaking uses your phone keyboard's own dictation; the site records no sound.",
            "Group points (when the group owner turns them on): the site works out everyone's points from records it already has: attendance, running events, helping with the court queue, bringing friends, likes received and confirmed scores. They are worked out each time they are opened and not stored. Signed-in members see the total and how much of it comes from playing, helping and skill; only you see your week-by-week details. A new personal best level is also worked out from scores; the level itself is neither stored nor shown to anyone.",
            "Court queue (when an event uses it): the gym account usernames and passwords members enter, the courts and queue places recorded, and photos of the gym's screen taken with Read from photo. Photos are read by an AI service, together with the event's gym account usernames (never the passwords); a photo may show other people's gym usernames. The photo itself is never stored: after it is read it stays only on your phone's page until you save the courts.",
            "Payment notices: an event's payee forwards their Venmo payment notification emails to the site, which reads the payer's name, the amount, the note and the time to match payments automatically; the email's text is not kept. A payer may not be a member, for example someone paying on another person's behalf. Zelle payments are marked by hand by the payee. The site never touches your bank or Venmo account and stores no card numbers or Venmo passwords.",
            'Push notifications: if you turn them on, the push address and keys your browser provides. When you turn notifications on under "Me" in Badminton Rally, that push address is given to each group you are in; you can turn any single group off. In each group you can choose which kinds of notification you get; the group keeps only the kinds you turned off.',
            'Calories (optional): when you tap "Read" on an iPhone, the app (in a browser, a shortcut) reads the active energy during that event from Apple Health and the site keeps only the total, visible only to you. If you join the Energy board, the home page shows your name and this year\'s total. The site can\'t read anything else in Apple Health. You can delete one event\'s calories or all of them under "Profile".',
            "Likes: after an event, members who played can like others who played with them. A like can carry titles, such as Super saver; the group owner and admins can add titles of their own group. The site keeps who liked whom and the title picked; the person liked only sees how many likes and how many of each title they got, and other members only the number of likes, never who gave them.",
            'Own costs (optional): under "My spending" you can note what you paid at the venue yourself. Only you can see it.',
            "Prize draws (when the group holds one): the list shows members' names and avatars in the order they joined, to signed-in members; the site also records who is watching, how often they cheered, whether you chose not to take part, and the winners. Watching and cheering records are deleted when the draw is over.",
            "Group notices: the group owner or an admin can send a notice to the whole group, with a title, text and up to 4 pictures. Only signed-in members in good standing in that group can see it; suspended, departed or deleted accounts and people outside the group cannot. The pictures are kept in Cloudflare's private file storage. About 6 months after a notice's “Show until” time it is deleted together with its pictures; the owner and admins can also delete it at any time. Tapping “Got it” is remembered only on your own phone or browser: the website keeps no record of who has read a notice.",
            "Court maps: the group owner or an admin can photograph the floor plan posted at a venue and have an AI service turn it into a court map. The photo is deleted once it has been read; only the drawn map is kept.",
            "Asking the data (voluntary): the group owner or an admin can ask a question about their group, such as who came three times or more this month. The sentence goes to an AI service, which writes a query from it; only the sentence and the day's date are sent, and neither the list of members nor what the query finds goes to the AI. The query runs on a temporary copy that holds only this group's members' names and the day each joined, its events, sign-ups and attendance, with no money, email addresses or who liked whom, and the copy is deleted once the answer is read. The AI also puts the query back into plain words, again without members or results. Neither the sentence nor the answer is kept.",
            'Technical information: cookies that keep you signed in. Preferences such as language stay in your own browser; on Badminton Rally your appearance is also kept with your account, so it is the same on another phone, and so is the language you use, so that the site emails you in it. On Badminton Rally the site also counts how many browsers open it each day, as one total per kind of system and browser with its version number (for example "iOS 18 · Safari" or "Android · Chrome 124"), to notice when one kind of phone shows the site wrongly. These are numbers only: not who, and no IP address. So that a browser is counted once a day, the site puts a cookie in it that holds nothing but the date. By the same kinds, the site also counts whether the page started properly after it was opened. The numbers are deleted after 90 days. For each event the site also keeps three totals per broad kind of system (iPhone / iPad, Android, computer): how often the event\'s page was opened, how often the event then showed properly, and how many signed up, again not who. Those who run the event can see them, and they are deleted 90 days after the event ends. So that a browser is counted once per event, your browser notes which events were already counted; that note stays in your browser and is not sent to the site. At an event with very few people, these totals may let someone guess which kind of phone a person uses. The site has no ads and no third-party analytics. It does not track you across other sites, so it does not respond differently to a browser\'s Do Not Track signal.',
          ],
        ],
      },
      {
        h: "How it is used",
        body: [
          "Only to run the badminton group: signing in and recognizing members, reviewing applications, emailing application results, organizing events, working out and collecting costs, matching payments, sending the push notifications you turned on, and keeping the site running. We do not sell personal information or use it for advertising.",
        ],
      },
      {
        h: "Who can see it",
        body: [
          [
            "People who are not in a group: they see none of its events, members or leaderboards, and the group's address opens no page for them. There are two cases in which they see a little, and in both a member has to give them something: with an invite code or invite QR code, once signed in, they see the group's name, how many members it has and whether joining needs approval; with the share link of one event, without signing in, they see the group's name and that event's date, time, venue name, street address and number of sign-ups, but not the roster, the notes or any other event. A share link stops working when its event is over; the Owner can turn off “Members can share events outside the group”, and whoever runs the event can end its link early.",
            "Other members: members signed up for an event see its full roster, with names, the friends each person brings and the arrival and leaving times entered; when the event is a competition, also who is on each side, the scores and the standings; when the event uses the court queue, they also see the gym accounts and passwords everyone entered (a new member who joined without being approved sees the passwords others entered only after playing one event). Someone playing with the group for the first time is marked First time on the roster until that event is over. Members who haven't signed up don't see the roster; an event's card only tells them which of the people they often play with (3 or more times in the last 90 days) are signed up, at most 3, with name and photo. Signed-in members see the leaderboards the group owner or an admin made public on the home page: ranks and counts for attendance, hours played, improvement, streaks, bringing friends, helping with the court queue and signing up early, points when the group owner turns group points on, and the opt-in Energy board. You can turn any board off under Profile › Settings › Privacy; you are then not on that board at all, also for the group owner and admins. Nobody else sees your bills, email address or nickname.",
            "The group owner: everything, to manage events and members.",
            "Admins, if the group owner appoints any: the details of all members and applicants, and every event's costs and payments, to help manage events and members.",
            "Organizers, if the group owner appoints any: the details of all members and applicants, including email addresses, nicknames, application notes, the owner's notes and attendance; and, for the events they run, the costs and payments, plus the payments made to their own Venmo or Zelle account.",
            "Badminton Rally's reviewers (appointed by the super admin): applications to start or rename a group, with the applicant's name and, while the application is waiting, their email address; and each group's overview: its name, Group ID, the owner's name, number of members and the figures above. They do not see a group's members, rosters, bills or payments, nor the owner's email address.",
            "Badminton Rally's site admins and the super admin: what reviewers see, plus the owner's email address and the whole site's AI spending. They can stop a group or open it again, and must give a reason when stopping one. The super admin, currently the site maintainer, also sees what reviewers and site admins did under \"Manage\". All of these roles can write memos on a group, which only they see; none of them can delete a group's data under \"Manage\".",
            "When a group is stopped (Badminton Rally): members cannot open the group's pages and see only the date it was stopped and how to reach the site maintainer; the reason is shown to the group's owner and admins only.",
          ],
          "The site runs on these services, which handle data only as needed to provide their service:",
          [
            "Cloudflare: hosting, the database, receiving forwarded payment emails, and storing database backups: one before each new version of the site is released and one every week, encrypted, in private storage, kept for 90 days. Cloudflare keeps access logs such as IP addresses. For groups on Badminton Rally, each group's database and the account records are backed up once a week, encrypted and kept for 90 days in the same way; Cloudflare also keeps the last 30 days of changes to the databases, to restore them if something goes wrong. On Badminton Rally, a photo you upload as your avatar is kept in private file storage at Cloudflare; when you change your avatar, choose none or delete your account, that photo is deleted within about an hour.",
            "Google: Google sign-in.",
            "Apple: Sign in with Apple in the app.",
            'Resend: sending application-result emails; when you report a problem under "Privacy", what you wrote goes with your name to the group\'s Owner and the site maintainer (about the group or its Owner, to the site maintainer only), and the site keeps none of it, only how many reports you made that day; when you use "Report a bug" under "Me", what you wrote goes to the site maintainer with your name, your email and the names of the groups you are in; while "Include device info" is on, so does the device info the page shows you first (the kind and version of your system and browser, screen size, language, time zone and the like), and nothing of it when you turn that off; screenshots, if you add any, go with the same email. The site keeps none of the report or the screenshots, only how many you sent that day; on Badminton Rally also notices and results of applications to start or rename a group, notices that a group was stopped or opened again, reminders that a stopped group is about to be deleted and the notice that it was, announcements the website sends to every Owner, and the code sent when an owner resets their password or Security PIN, or when a site admin or the super admin sets their Admin PIN.',
            "Telegram: event notifications to the group owner, admins and organizers, which include member names and amounts.",
            "AI services: the AI models behind Read from photo, court maps, AI score entry and asking the data. The site picks them; at present they run on Microsoft Azure or Anthropic, and this list is updated before another company is used.",
            "OpenStreetMap's public lookup services (Photon and Overpass): when an event has a new venue address, the website sends them that address once, to find where it is and the streets around it, and draws the map on the event's card. Only the address is sent, not which group or event it is or who is going; your phone never connects to them. The map is deleted when no event has used the address for half a year.",
            "The US Census Bureau's public address lookup: a US venue address that OpenStreetMap doesn't have is looked up there instead. Again only the address is sent, and by the website.",
            "Your browser's push service (Apple, Google or Mozilla): delivers push notifications, whose content is encrypted.",
            "Google Sheets: the group owner's own Google Sheet receives a daily copy of the site's data, as a backup and for bookkeeping.",
            'Badminton Rally (badminton.llmat.dev, run by the same site maintainer): for groups on Badminton Rally, it keeps the account records, applications and group overviews described above. When you look at "My groups" and "Events" in Badminton Rally or the app, it asks each group you are in for your name, role, unpaid amount and upcoming events there, only to show them to you, and does not keep them. When you open a group from Badminton Rally or the app, it gives that group a sign-in pass good for 2 minutes so that you need not sign in again; when you sign out of the app it records that sign-in\'s number, so its pass stops working. Groups that still have an address of their own are connected in the same way.',
          ],
        ],
      },
      {
        h: "How long it is kept",
        body: [
          [
            "Member details and event records: for as long as you are a member.",
            "A group's records: the group's log and each event's log are kept for 2 years; the record of each use of AI (time, model and usage, no photo and nothing you said) for 1 year.",
            "Your Badminton Rally account record: for as long as you are a member of any group or have applied to start one; once you are in no group and have no application on record, it is deleted, and one that never joined a group or applied for one is deleted after 90 days.",
            'Applications to start or rename a group, memos on groups and the record of what was done under "Manage" (Badminton Rally): an application to start a group that was refused is deleted after 90 days; of one that was approved, after 90 days only the group\'s name, Group ID, where it plays, its rough size and the record of the review (who approved it, when, what they wrote to you, which version of the terms you agreed to) remain, and the introduction and your name in the group are deleted. A rename keeps the old and new names, the name of who asked and the result; their email address is deleted once the result has been sent. The record of what was done under "Manage" is kept for 2 years; when the website sends an announcement to every owner, it notes which email addresses of owners it went to and whether each email went out, which only the super admin can read and which is kept with the announcement for 2 years; memos on groups are kept. These show how a group came to be, who approved it and why it was stopped. A stopped group\'s data stays as it is and the group can be opened again; one that has been stopped for 90 days is deleted for good, backups included, once the super admin confirms it. The owner is emailed to export the data when the group is stopped and again 30 and 7 days before the 90 days are up. After that only its group ID and number remain, and they are never given to another group.',
            "Calories: until you delete them; deleting removes them from the site at once.",
            "Court queue: gym accounts (usernames and passwords), recorded courts and what photos showed are kept only for the event, and all deleted 3 hours after it ends (when the queue card goes away).",
            "After you leave a group: you can leave a group yourself at any time, and it takes effect at once. If you owe nothing, your details stay in the group a while longer (30 days by default; the group owner can set 1–365 days), during which you can rejoin; after that they are deleted automatically as described under account deletion below. If you still owe money, or are on the list of an event that is not finalized, your details are kept until it is paid and the group owner sees to it, and the website reminds you once a week by push notification (if you have it on).",
            'When an account is deleted (by you, or by the group owner): the sign-in, name, nickname, email address, avatar, application message, notes, push subscriptions, calories, likes and own-cost records are removed at once, and so are the names of friends you brought and, in competitions, your side and its scores. Past rosters, bills and records of payments received stay, because the accounts must stay complete, but they show only "Deleted member" and the member number. What is already in a database backup goes when that backup is deleted, within 90 days.',
            "Sign-ins last 30 days. The app's sign-in pass stops working if the app isn't opened for 90 days, and after a year at most; after you sign out of the app, the number the hub records is deleted after 90 days. Venmo payments moved to the trash are deleted for good after 30 days. The payment email log (time and outcome only) is deleted after 120 days. If the Owner enables payment diagnostics, email subjects, payer names, transaction IDs, notes and processing steps are also stored, visible only to the Owner; full email bodies are not retained, and diagnostic records are deleted after 14 days. Database backups are deleted after 90 days; on Badminton Rally the last 30 days of changes to the databases expire on their own.",
          ],
        ],
      },
      {
        h: "Your choices",
        body: [
          'You can change your name and email address and turn push notifications on or off and delete your calorie records under "Profile", and sign out of Google at any time; signing out in the app signs you out of every group and makes that sign-in’s pass stop working. You can also delete your account yourself under "Profile" (first settle anything you owe and any event that is not billed yet). To see, correct or delete your personal information, contact the site maintainer (see "Contact" below). For groups on Badminton Rally, deleting your account in one group removes only what that group holds and leaves your other groups as they are; to delete your whole account, tap "Delete account" under "Me" › "Account" in Badminton Rally: what every group holds about you, your Badminton Rally account record and your applications are deleted together, and you are signed out on every device.',
          "This site is not meant for children under 13.",
        ],
      },
      {
        h: "Changes to this policy",
        body: [
          "When this policy changes, the date at the top changes too; important changes are announced in the badminton group.",
        ],
      },
      {
        h: "Contact",
        body: [`For questions about privacy or your account, contact the site maintainer: ${CONTACT}.`],
      },
    ],
  },
};

export const TERMS: Record<Lang, LegalDoc> = {
  "zh-CN": {
    updated: "最后更新：2026 年 12 月 30 日",
    sections: [
      {
        h: "服务是什么",
        body: [
          "{site} 是羽毛球群成员报名活动、查看名单、出勤和费用的工具，由群主个人免费提供。使用本网站即表示你同意这些条款。",
          "群在 Rally约球（badminton.llmat.dev）上时：网站的程序和服务器由网站维护者免费提供，每个群由它自己的群主运营。群里的活动、收款和成员的事请找群主；Rally约球 不参与这些事，也不为任何一个群担保。",
          "本网站不向华盛顿州提供服务。如果你住在华盛顿州，请不要注册或使用本网站。",
        ],
      },
      {
        h: "账号",
        body: [
          [
            "每人一个账号，请用群里能认出你的名字，并提供真实的资料。",
            "请保管好你用来登录的 Google 账号：能登录它的人就能用你的身份报名和取消。如果被别人登录了，请联系群主。",
            "不要冒用他人身份、反复提交申请或干扰网站运行。群主可以停用或删除违反这些条款的账号。",
          ],
        ],
      },
      {
        h: "建群和群主的责任（Rally约球）",
        body: [
          [
            "这一节的详细版是《群主条款》（badminton.llmat.dev/owner-terms），申请建群时要一并同意。",
            "建群要先申请，由 Rally约球 的超级管理员、网站管理员或审核员批准。请如实填写；群名和群号不能冒用别的群、球馆或 Rally约球 的名义。",
            "群号和编号建好以后不能改，也不会再给别的群用。群名可以申请改，批准之前用原来的名字。",
            "群主对自己的群负责：活动、收款和成员审核，以及群主任命的管理员和组织者做的事。",
            "成员的资料只用来组织打球，不外传，也不拿来做广告。只收大家分摊的场地费和球费，账目让成员看得到。",
            "群主要保管好登录用的 Google 账号和安全 PIN。安全 PIN 只用来确认危险操作，比如改收款账户、清空数据，不能用来登录。",
            "群主可以把群交给一位管理员，对方接受后生效，原来的群主成为管理员。群主联系不上时，超级管理员可以指定一位管理员接任。从那时起，群主的责任由新群主承担。",
            "拍照识别等 AI 功能的费用由网站承担，所以每个群每天有用量上限，网站可以调整这个上限。",
            "违反这些条款的群，网站管理员或超级管理员可以停用：成员暂时打不开群的页面，资料保留。群主会收到写明原因的邮件，有异议可以联系网站维护者。停用满 90 天仍没有恢复的群，超级管理员确认后会被永久删除，之前会发邮件提醒群主导出资料。",
          ],
        ],
      },
      {
        h: "报名和费用",
        body: [
          [
            "活动的时间、地点、名额和带朋友的上限以网站上的信息为准。",
            "报名截止前（活动没设截止时间的，到活动结束前）可以随时修改或取消报名。截止后名单锁定，需要修改请联系活动的组织者。",
            "活动开了球场排队时，你填的球馆账号必须是你自己有权使用、也同意分享给这场报名的人的；它的密码这场报名的人都能看到，请不要填在其他地方也用的密码。共享账号是否符合球馆的规定，由你自己负责。",
            "最终名单上的人（包括朋友）平摊场地费，实际到场的人再平摊球费。报了名没来，仍要付场地费。",
            "你带的朋友的费用算在你的账单上。取消报名时，你名下的朋友会一起取消。",
            "活动取消不收费。每个人的金额以结算后网站上的账单为准。",
          ],
        ],
      },
      {
        h: "付款",
        body: [
          "网站不经手任何钱。请按账单上的说明，用 Venmo 或 Zelle 直接付给这场活动的收款人；网站只记录付款状态。自动对账可能出错，是否付清以收款人的确认为准，付错或多付请联系收款人。使用 Venmo 和 Zelle 时还要遵守它们各自的条款。",
        ],
      },
      {
        h: "参加活动的风险",
        body: [
          "羽毛球是体育运动，有受伤的风险。参加活动是你自愿的，请量力而行，并遵守场馆的规定。在法律允许的范围内，群主和组织者只负责组织报名和记账，不对活动中的受伤、财物丢失或损坏承担责任。",
        ],
      },
      {
        h: "服务按现状提供",
        body: [
          "本网站免费提供，可能有错误，也可能临时中断。群主可以根据群里的需要调整功能，或停止提供服务；重要变化会在网站或羽毛球群里通知。网站维护者也可以调整或停止 Rally约球；停止之前会尽量提前通知各群的群主。",
        ],
      },
      {
        h: "条款变更",
        body: ["条款更新时会修改上面的日期。更新后继续使用本网站，即表示你同意新的条款。"],
      },
      {
        h: "联系我们",
        body: [`如对这些条款有疑问，请联系网站维护者：${CONTACT}。`],
      },
    ],
  },
  "zh-TW": {
    updated: "最後更新：2026 年 12 月 30 日",
    sections: [
      {
        h: "服務是什麼",
        body: [
          "{site} 是羽毛球群成員報名活動、查看名單、出席和費用的工具，由群主個人免費提供。使用本網站即表示你同意這些條款。",
          "群在 Rally約球（badminton.llmat.dev）上時：網站的程式和伺服器由網站維護者免費提供，每個群由它自己的群主經營。群裡的活動、收款和成員的事請找群主；Rally約球 不參與這些事，也不為任何一個群擔保。",
          "本網站不向華盛頓州提供服務。如果你住在華盛頓州，請不要註冊或使用本網站。",
        ],
      },
      {
        h: "帳號",
        body: [
          [
            "每人一個帳號，請用群裡能認出你的名字，並提供真實的資料。",
            "請保管好你用來登入的 Google 帳號：能登入它的人就能用你的身分報名和取消。如果被別人登入了，請聯絡群主。",
            "不要冒用他人身分、反覆提交申請或干擾網站運作。群主可以停用或刪除違反這些條款的帳號。",
          ],
        ],
      },
      {
        h: "建群和群主的責任（Rally約球）",
        body: [
          [
            "這一節的詳細版是《群主條款》（badminton.llmat.dev/owner-terms），申請建群時要一併同意。",
            "建群要先申請，由 Rally約球 的超級管理員、網站管理員或審核員核准。請如實填寫；群名和群號不能冒用別的群、球館或 Rally約球 的名義。",
            "群號和編號建好以後不能改，也不會再給別的群用。群名可以申請改，核准之前用原來的名字。",
            "群主對自己的群負責：活動、收款和成員審核，以及群主任命的管理員和組織者做的事。",
            "成員的資料只用來組織打球，不外傳，也不拿來做廣告。只收大家分攤的場地費和球費，帳目讓成員看得到。",
            "群主要保管好登入用的 Google 帳號和安全 PIN。安全 PIN 只用來確認危險操作，比如改收款帳戶、清空資料，不能用來登入。",
            "群主可以把群交給一位管理員，對方接受後生效，原來的群主成為管理員。群主聯絡不上時，超級管理員可以指定一位管理員接任。從那時起，群主的責任由新群主承擔。",
            "拍照辨識等 AI 功能的費用由網站負擔，所以每個群每天有用量上限，網站可以調整這個上限。",
            "違反這些條款的群，網站管理員或超級管理員可以停用：成員暫時打不開群的頁面，資料保留。群主會收到寫明原因的郵件，有異議可以聯絡網站維護者。停用滿 90 天仍沒有恢復的群，超級管理員確認後會被永久刪除，之前會寄信提醒群主匯出資料。",
          ],
        ],
      },
      {
        h: "報名和費用",
        body: [
          [
            "活動的時間、地點、名額和帶朋友的上限以網站上的資訊為準。",
            "報名截止前（活動沒設截止時間的，到活動結束前）可以隨時修改或取消報名。截止後名單鎖定，需要修改請聯絡活動的組織者。",
            "活動開了球場排隊時，你填的球館帳號必須是你自己有權使用、也同意分享給這場報名的人的；它的密碼這場報名的人都能看到，請不要填在其他地方也用的密碼。共享帳號是否符合球館的規定，由你自己負責。",
            "最終名單上的人（包括朋友）平攤場地費，實際到場的人再平攤球費。報了名沒來，仍要付場地費。",
            "你帶的朋友的費用算在你的帳單上。取消報名時，你名下的朋友會一起取消。",
            "活動取消不收費。每個人的金額以結算後網站上的帳單為準。",
          ],
        ],
      },
      {
        h: "付款",
        body: [
          "網站不經手任何錢。請按帳單上的說明，用 Venmo 或 Zelle 直接付給這場活動的收款人；網站只記錄付款狀態。自動對帳可能出錯，是否付清以收款人的確認為準，付錯或多付請聯絡收款人。使用 Venmo 和 Zelle 時還要遵守它們各自的條款。",
        ],
      },
      {
        h: "參加活動的風險",
        body: [
          "羽毛球是體育運動，有受傷的風險。參加活動是你自願的，請量力而行，並遵守場館的規定。在法律允許的範圍內，群主和組織者只負責組織報名和記帳，不對活動中的受傷、財物遺失或損壞承擔責任。",
        ],
      },
      {
        h: "服務按現狀提供",
        body: [
          "本網站免費提供，可能有錯誤，也可能暫時中斷。群主可以根據群裡的需要調整功能，或停止提供服務；重要變化會在網站或羽毛球群裡通知。網站維護者也可以調整或停止 Rally約球；停止之前會盡量提前通知各群的群主。",
        ],
      },
      {
        h: "條款變更",
        body: ["條款更新時會修改上面的日期。更新後繼續使用本網站，即表示你同意新的條款。"],
      },
      {
        h: "聯絡我們",
        body: [`如對這些條款有疑問，請聯絡網站維護者：${CONTACT}。`],
      },
    ],
  },
  en: {
    updated: "Last updated: December 30, 2026",
    sections: [
      {
        h: "What the service is",
        body: [
          "{site} is where members of a badminton group sign up for events and see rosters, attendance and costs. The group owner provides it for free as an individual. By using the site you agree to these terms.",
          "For groups on Badminton Rally (badminton.llmat.dev): the site's software and servers are provided for free by the site maintainer, and each group is run by its own owner. For anything about a group's events, payments or members, ask the group owner; Badminton Rally takes no part in these and does not vouch for any group.",
          "This site does not offer its service in Washington State. If you live in Washington State, please do not sign up for or use this site.",
        ],
      },
      {
        h: "Your account",
        body: [
          [
            "One account per person. Use a name the group recognizes you by, and give accurate details.",
            "Keep the Google account you sign in with safe: anyone who can sign in to it can sign up and cancel as you. If someone else gets in, contact the group owner.",
            "Don't pretend to be someone else, submit applications over and over, or interfere with the site. The group owner may deactivate or delete accounts that break these terms.",
          ],
        ],
      },
      {
        h: "Starting a group and what its owner answers for (Badminton Rally)",
        body: [
          [
            "The long form of this section is the Owner Terms (badminton.llmat.dev/owner-terms), which an application to start a group also agrees to.",
            "A group is started by an application, approved by Badminton Rally's super admin, a site admin or a reviewer. Fill it in truthfully; a group's name and Group ID must not pass it off as another group, a venue or Badminton Rally itself.",
            "A group's Group ID and number never change once it is made and are never given to another group. A new name can be applied for; the group keeps its name until the new one is approved.",
            "The owner answers for their group: its events, payments and who may join, and what the admins and organizers they appoint do.",
            "Members' details are for organizing games only: never passed on, never used for ads. Collect only each person's share of courts and shuttles, with accounts members can see.",
            "The owner keeps the Google account they sign in with and the Security PIN safe. The Security PIN only confirms dangerous actions, such as changing the payment account or clearing data; it does not sign anyone in.",
            "The owner may hand the group to one of its admins; it takes effect when that admin accepts, and the former owner becomes an admin. When an owner cannot be reached, the super admin may name one of the group's admins as the new owner. From then on the new owner answers for the group.",
            "The site pays for AI features such as reading photos, so each group has a daily limit, which the site may change.",
            "A site admin or the super admin may stop a group that breaks these terms: members cannot open its pages for the time being, and its data is kept. The owner is emailed the reason and may contact the site maintainer to object. A group that has been stopped for 90 days is deleted for good once the super admin confirms it; before that the owner is emailed reminders to export its data.",
          ],
        ],
      },
      {
        h: "Sign-ups and costs",
        body: [
          [
            "Event times, places, spots and the limit on friends are as shown on the site.",
            "You can change or cancel your sign-up any time before the sign-up deadline (or, for an event without one, before it ends). After the deadline the roster is locked; to change it, contact the event's organizer.",
            "When an event uses the court queue, any gym account you enter must be one you may use and agree to share with the people signed up for that event; they can all see its password, so don't enter a password you use anywhere else. Whether sharing the account is allowed by the gym's rules is your own responsibility.",
            "Everyone on the final roster, friends included, splits the court fee, and everyone who actually comes also splits the cost of shuttlecocks. If you sign up and don't come, you still pay your share of the court fee.",
            "Friends you bring are billed to you. If you cancel, the friends under your name are cancelled too.",
            "A cancelled event costs nothing. What each person owes is the bill shown on the site after the event is settled.",
          ],
        ],
      },
      {
        h: "Payments",
        body: [
          "The site never handles money. Pay the event's payee directly with Venmo or Zelle as your bill explains; the site only records whether you have paid. Automatic matching can make mistakes, so the payee's confirmation is what counts. If you paid the wrong amount or paid twice, contact the payee. Venmo and Zelle have their own terms, which also apply.",
        ],
      },
      {
        h: "Playing at your own risk",
        body: [
          "Badminton is a sport, and you can get hurt. You take part of your own free will; play within your limits and follow the venue's rules. To the extent the law allows, the group owner and organizers only arrange sign-ups and bookkeeping, and are not responsible for injuries or for lost or damaged belongings at events.",
        ],
      },
      {
        h: "Provided as is",
        body: [
          "The site is free and may have mistakes or be unavailable for a while. The group owner may change its features or stop providing it as the group needs; important changes are announced on the site or in the badminton group. The site maintainer may also change or stop Badminton Rally, and will try to tell the groups' owners in advance before stopping it.",
        ],
      },
      {
        h: "Changes to these terms",
        body: [
          "When these terms change, the date at the top changes too. Using the site after an update means you accept the new terms.",
        ],
      },
      {
        h: "Contact",
        body: [`For questions about these terms, contact the site maintainer: ${CONTACT}.`],
      },
    ],
  },
};

/**
 * 群主条款: the long form of the four 群主须知 on the application to start a group, and of the terms'
 * own section on it. It says only what the site does; change OWNER_TERMS_VERSION (shared/ownerTerms.ts)
 * with the text, which is the version an application records.
 */
export const OWNER_TERMS: Record<Lang, LegalDoc> = {
  "zh-CN": {
    updated: "最后更新：2027 年 1 月 1 日",
    sections: [
      {
        h: "一、这份条款管什么",
        body: [
          [
            "这份条款适用于在 Rally约球（badminton.llmat.dev）上申请建群的人，以及每个群的群主。它是《使用条款》里「建群和群主的责任」一节的详细版，要和《使用条款》《隐私政策》一起读；这里没写到的，按那两份来。",
            "提交建群申请时勾选同意，就表示你同意这份条款。群建好以后，只要你还是群主，它就一直适用；你把群交给别人之后，由新群主遵守。",
            "群主须年满 18 岁。",
            "Rally约球 的程序和服务器由网站维护者免费提供。每个群由它自己的群主个人运营，Rally约球 不参与群里的活动、收款和成员的事，也不为任何一个群担保。",
            "本网站不向华盛顿州提供服务。如果你住在华盛顿州，请不要申请建群。",
          ],
        ],
      },
      {
        h: "二、申请和审核",
        body: [
          [
            "请如实填写申请：群名、群号、你在群里用的名字、在哪里打球、大概多少人和群的介绍。",
            "申请由 Rally约球 的超级管理员、网站管理员或审核员审核，可以批准，也可以不批准。结果会发到你登录账号的邮箱。",
            "同一时间只能有一个待审核的申请。等待期间你可以修改它，也可以撤回；撤回或没通过时，你占着的群号会放出来。",
            "30 天内有两次申请没通过的，要在最后一次没通过的 3 天之后才能再申请。",
            "申请通过只表示这个群可以在 Rally约球 上建起来，不表示网站为群主或这个群做担保。",
            "审核的人能看到你在申请里填的内容和你的名字，待审核期间还能看到你的邮箱。没通过的申请 90 天后删除。通过的申请，90 天后只留下群名、群号、打球的地方、大概人数、审核结果、审核的人写给你的话和你同意的是哪一版条款，用来说明这个群是怎么建的、谁批准的。",
          ],
        ],
      },
      {
        h: "三、群名、群号和编号",
        body: [
          [
            "群名和群号不能冒用别的群、球馆或 Rally约球 的名义。",
            "群号（群网址里的那一段）和编号在群建好以后不能改，也不会再给别的群用；群被停用或删除以后也一样。",
            "群名可以申请改。改名要经过审核，批准之前用原来的名字。",
          ],
        ],
      },
      {
        h: "四、群里的事由群主负责",
        body: [
          [
            "群主对自己的群负责：办什么活动、谁能入群、收多少钱，以及群主任命的管理员和组织者做的事。",
            "成员对活动、名单或费用有疑问或争议时，由群主（或那场活动的组织者）处理。Rally约球 不裁决群里的争议。",
            "群里的活动要遵守球馆的规定和当地的法律。活动开了球场排队时，成员共享球馆账号是否符合球馆的规定，由填账号的人和群主自己负责。",
            "羽毛球有受伤的风险。网站只是报名和记账的工具，不对活动中的受伤、财物丢失或损坏承担责任。",
            "群主不能用群做和组织打球无关的事，比如做广告、推销，或者收集成员的资料另作他用。",
          ],
        ],
      },
      {
        h: "五、收款",
        body: [
          [
            "网站不经手任何钱。成员按账单用 Venmo 或 Zelle 直接付给那场活动的收款人，也就是发起这场活动的群主、管理员或组织者；钱进收款人自己的账户。",
            "只收大家分摊的场地费和球费，不借群营利。账目要让成员看得到：每场活动结算后，成员能在网站上看到自己的账单。",
            "自动对账（读 Venmo 收款通知邮件）可能出错。是否付清以收款人的确认为准；付错、多付和退款由收款人和成员自己处理。",
            "收款人使用 Venmo 和 Zelle 时，要遵守它们各自的条款。收款产生的任何税务或法律上的义务，由收款人自己负责。",
            "活动结束后请及时结算。超过群里设置的结算期限仍没有结算的活动，网站会自动归档。",
          ],
        ],
      },
      {
        h: "六、成员的资料",
        body: [
          [
            "成员的资料（名字、昵称、邮箱、头像、报名和出勤、账单和付款）只用来组织打球，不外传，不卖，也不拿来做广告。",
            "群主、管理员和组织者各自能看到哪些资料，写在《隐私政策》的「谁能看到」里。群主要让自己任命的人也只把资料用在组织打球上。",
            "群主打开 Google 表格同步时，群里的数据每天会复制一份到群主自己的 Google 表格。这份表格和群主导出的数据由群主自己保管，不要分享给不需要的人。",
            "Telegram 通知里有成员的名字和金额，请只绑定自己的聊天，不要把通知转到公开的群里。",
            "成员要求查看、更正或删除自己的资料时，请群主配合。成员可以自己删除账号；群主删除成员时，网站按《隐私政策》的办法处理：个人资料立即删除，过去活动的账目留着，但只显示「已删除成员」。",
            "是否把排行榜公开给没登录的人看，由群主或管理员决定，这个开关默认关闭；打开之前请想清楚成员是否愿意。",
          ],
        ],
      },
      {
        h: "七、管理员和组织者",
        body: [
          [
            "群主可以任命管理员和组织者，也可以随时撤销。管理员能像群主一样管理整个群，只有任命管理员、清空数据、密钥和备份、永久删除这几件事仍然只有群主能做。组织者能发起活动，并负责自己那几场活动的收款。",
            "任命之前，请确认对方值得信任：他们能看到成员的资料，组织者和管理员发起的活动，钱进他们自己的账户。",
            "他们在群里做的事，由群主一起负责。谁通过了申请、改了设置、导出了数据，网站会记在「群操作记录」里，群主可以查看；记录保存 2 年。",
          ],
        ],
      },
      {
        h: "八、账号和安全 PIN",
        body: [
          [
            "群主用 Google 账号登录。能登录这个 Google 账号的人，就能以群主的身份管理群，请保管好。",
            "安全 PIN 只用来确认危险操作：改收款账户、永久删除活动、清空已删除的收款和清空所有数据。它不能用来登录。",
            "安全 PIN 由群主自己设置；忘了可以用发到账号邮箱的验证码重设。请不要把 PIN 告诉别人。",
            "发现账号或 PIN 可能被别人用了，请马上重设 PIN，并联系网站维护者。",
          ],
        ],
      },
      {
        h: "九、更换群主",
        body: [
          [
            "群主可以把群交给一位管理员。交出时要输入安全 PIN，对方接受之后才生效；14 天内没有接受，这次交接就作废。",
            "交接生效后，原来的群主成为管理员；他负责的活动和收款仍然归他。安全 PIN 会清空，由新群主重新设置。",
            "群主联系不上时，超级管理员可以指定这个群的一位管理员接任。",
            "从交接生效起，这份条款里群主的责任由新群主承担；之前的活动和收款，仍由当时负责的人负责。",
          ],
        ],
      },
      {
        h: "十、AI 功能和用量",
        body: [
          [
            "拍照登记球场、识别球场图、AI 记比分和查数据用到 AI 模型，费用由网站承担。所以每个群每天有用量上限，目前默认是每天 30 张照片；AI 记比分和查数据各自另外算，每天同样多次。",
            "网站可以调整某个群或所有群的上限，也可以暂停某个群的 AI 功能。到了上限，当天就不能再用 AI 识别，其他功能不受影响。",
            "AI 识别的结果可能出错，请在保存之前核对。",
            "球场图的照片每个球馆、每个人每月各有次数上限，只有群主和管理员可以拍。",
          ],
        ],
      },
      {
        h: "十一、网站能看到什么、能做什么",
        body: [
          [
            "每个群会把一组只关于整个群的数字交给 Rally约球：成员人数、最近来打球的人数、活动场数和平均人数、常去的球馆、还没结束的活动数和 AI 用量。里面没有成员的名字，也没有任何账单或付款的信息。群主和管理员自己也能看到本群的这组数字。",
            "审核员能看到每个群的群名、群号、群主的名字、成员人数和这组数字，可以把有问题的群连同原因报给网站管理员。网站管理员和超级管理员还能看到群主的邮箱和全站的 AI 花销。",
            "这几种身份在「管理」里看不到群里的成员、名单、账单和付款，也不能删除任何群的数据。他们可以给一个群写备注，备注只有他们自己看得到。",
            "网站维护者为了维护网站，能接触到网站的全部数据，只用于维护网站。",
            "网站可以给所有群主发邮件公告，比如功能或条款有重要变化的时候。",
          ],
        ],
      },
      {
        h: "十二、停用、恢复和删除",
        body: [
          [
            "违反这份条款或《使用条款》的群，网站管理员或超级管理员可以停用，停用时要写明原因。",
            "停用期间，成员打不开群的页面，只看到停用的日期和网站维护者的联系方式；群的资料原样保留。停用的原因只给群主和管理员看。",
            "群主会收到写明原因的邮件。有异议可以联系网站维护者；问题解决后，网站管理员或超级管理员可以恢复这个群。",
            "停用满 90 天仍没有恢复的群，超级管理员确认后会被永久删除，包括它的备份。停用时、到期前 30 天和前 7 天，网站会发邮件提醒群主导出资料。",
            "删除之后不能恢复，只留下群号和编号，不再给别的群使用。",
          ],
        ],
      },
      {
        h: "十三、服务按现状提供",
        body: [
          [
            "Rally约球 免费提供，可能有错误，也可能临时中断；网站不保证一直可用，也不保证数据永远不丢。重要的数据请群主自己留一份，比如打开 Google 表格同步或定期导出。",
            "网站维护者可以调整功能，也可以停止 Rally约球；停止之前会尽量提前通知各群的群主。",
            "在法律允许的范围内，网站维护者不对群里的活动、收款、成员之间的争议，以及网站出错或中断造成的损失承担责任。",
          ],
        ],
      },
      {
        h: "十四、条款变更",
        body: ["这份条款更新时，会修改上面的日期；重要变化会发邮件通知群主。更新后继续当群主，即表示你同意新的条款。"],
      },
      {
        h: "十五、联系我们",
        body: [`对这份条款有疑问，或对停用有异议，请联系网站维护者：${CONTACT}。`],
      },
    ],
  },
  "zh-TW": {
    updated: "最後更新：2027 年 1 月 1 日",
    sections: [
      {
        h: "一、這份條款管什麼",
        body: [
          [
            "這份條款適用於在 Rally約球（badminton.llmat.dev）上申請建群的人，以及每個群的群主。它是《使用條款》裡「建群和群主的責任」一節的詳細版，要和《使用條款》《隱私政策》一起讀；這裡沒寫到的，按那兩份來。",
            "提交建群申請時勾選同意，就表示你同意這份條款。群建好以後，只要你還是群主，它就一直適用；你把群交給別人之後，由新群主遵守。",
            "群主須年滿 18 歲。",
            "Rally約球 的程式和伺服器由網站維護者免費提供。每個群由它自己的群主個人營運，Rally約球 不參與群裡的活動、收款和成員的事，也不為任何一個群擔保。",
            "本網站不向華盛頓州提供服務。如果你住在華盛頓州，請不要申請建群。",
          ],
        ],
      },
      {
        h: "二、申請和審核",
        body: [
          [
            "請如實填寫申請：群名、群號、你在群裡用的名字、在哪裡打球、大概多少人和群的介紹。",
            "申請由 Rally約球 的超級管理員、網站管理員或審核員審核，可以核准，也可以不核准。結果會寄到你登入帳號的電子郵件。",
            "同一時間只能有一個待審核的申請。等待期間你可以修改它，也可以撤回；撤回或沒通過時，你佔著的群號會放出來。",
            "30 天內有兩次申請沒通過的，要在最後一次沒通過的 3 天之後才能再申請。",
            "申請通過只表示這個群可以在 Rally約球 上建起來，不表示網站為群主或這個群做擔保。",
            "審核的人能看到你在申請裡填的內容和你的名字，待審核期間還能看到你的電子郵件。沒通過的申請 90 天後刪除。通過的申請，90 天後只留下群名、群號、打球的地方、大概人數、審核結果、審核的人寫給你的話和你同意的是哪一版條款，用來說明這個群是怎麼建的、誰核准的。",
          ],
        ],
      },
      {
        h: "三、群名、群號和編號",
        body: [
          [
            "群名和群號不能冒用別的群、球館或 Rally約球 的名義。",
            "群號（群網址裡的那一段）和編號在群建好以後不能改，也不會再給別的群用；群被停用或刪除以後也一樣。",
            "群名可以申請改。改名要經過審核，核准之前用原來的名字。",
          ],
        ],
      },
      {
        h: "四、群裡的事由群主負責",
        body: [
          [
            "群主對自己的群負責：辦什麼活動、誰能入群、收多少錢，以及群主任命的管理員和組織者做的事。",
            "成員對活動、名單或費用有疑問或爭議時，由群主（或那場活動的組織者）處理。Rally約球 不裁決群裡的爭議。",
            "群裡的活動要遵守球館的規定和當地的法律。活動開了球場排隊時，成員共享球館帳號是否符合球館的規定，由填帳號的人和群主自己負責。",
            "羽毛球有受傷的風險。網站只是報名和記帳的工具，不對活動中的受傷、財物遺失或損壞承擔責任。",
            "群主不能用群做和組織打球無關的事，比如做廣告、推銷，或者收集成員的資料另作他用。",
          ],
        ],
      },
      {
        h: "五、收款",
        body: [
          [
            "網站不經手任何錢。成員按帳單用 Venmo 或 Zelle 直接付給那場活動的收款人，也就是發起這場活動的群主、管理員或組織者；錢進收款人自己的帳戶。",
            "只收大家分攤的場地費和球費，不藉群營利。帳目要讓成員看得到：每場活動結算後，成員能在網站上看到自己的帳單。",
            "自動對帳（讀 Venmo 收款通知郵件）可能出錯。是否付清以收款人的確認為準；付錯、多付和退款由收款人和成員自己處理。",
            "收款人使用 Venmo 和 Zelle 時，要遵守它們各自的條款。收款產生的任何稅務或法律上的義務，由收款人自己負責。",
            "活動結束後請及時結算。超過群裡設定的結算期限仍沒有結算的活動，網站會自動歸檔。",
          ],
        ],
      },
      {
        h: "六、成員的資料",
        body: [
          [
            "成員的資料（名字、暱稱、電子郵件、頭像、報名和出勤、帳單和付款）只用來組織打球，不外傳，不賣，也不拿來做廣告。",
            "群主、管理員和組織者各自能看到哪些資料，寫在《隱私政策》的「誰能看到」裡。群主要讓自己任命的人也只把資料用在組織打球上。",
            "群主打開 Google 表格同步時，群裡的資料每天會複製一份到群主自己的 Google 表格。這份表格和群主匯出的資料由群主自己保管，不要分享給不需要的人。",
            "Telegram 通知裡有成員的名字和金額，請只綁定自己的聊天，不要把通知轉到公開的群裡。",
            "成員要求查看、更正或刪除自己的資料時，請群主配合。成員可以自己刪除帳號；群主刪除成員時，網站按《隱私政策》的辦法處理：個人資料立即刪除，過去活動的帳目留著，但只顯示「已刪除成員」。",
            "是否把排行榜公開給沒登入的人看，由群主或管理員決定，這個開關預設關閉；打開之前請想清楚成員是否願意。",
          ],
        ],
      },
      {
        h: "七、管理員和組織者",
        body: [
          [
            "群主可以任命管理員和組織者，也可以隨時撤銷。管理員能像群主一樣管理整個群，只有任命管理員、清空資料、金鑰和備份、永久刪除這幾件事仍然只有群主能做。組織者能發起活動，並負責自己那幾場活動的收款。",
            "任命之前，請確認對方值得信任：他們能看到成員的資料，組織者和管理員發起的活動，錢進他們自己的帳戶。",
            "他們在群裡做的事，由群主一起負責。誰通過了申請、改了設定、匯出了資料，網站會記在「群操作記錄」裡，群主可以查看；記錄保存 2 年。",
          ],
        ],
      },
      {
        h: "八、帳號和安全 PIN",
        body: [
          [
            "群主用 Google 帳號登入。能登入這個 Google 帳號的人，就能以群主的身分管理群，請保管好。",
            "安全 PIN 只用來確認危險操作：改收款帳戶、永久刪除活動、清空已刪除的收款和清空所有資料。它不能用來登入。",
            "安全 PIN 由群主自己設定；忘了可以用寄到帳號電子郵件的驗證碼重設。請不要把 PIN 告訴別人。",
            "發現帳號或 PIN 可能被別人用了，請馬上重設 PIN，並聯絡網站維護者。",
          ],
        ],
      },
      {
        h: "九、更換群主",
        body: [
          [
            "群主可以把群交給一位管理員。交出時要輸入安全 PIN，對方接受之後才生效；14 天內沒有接受，這次交接就作廢。",
            "交接生效後，原來的群主成為管理員；他負責的活動和收款仍然歸他。安全 PIN 會清空，由新群主重新設定。",
            "群主聯絡不上時，超級管理員可以指定這個群的一位管理員接任。",
            "從交接生效起，這份條款裡群主的責任由新群主承擔；之前的活動和收款，仍由當時負責的人負責。",
          ],
        ],
      },
      {
        h: "十、AI 功能和用量",
        body: [
          [
            "拍照登記球場、辨識球場圖、AI 記比分和查資料用到 AI 模型，費用由網站負擔。所以每個群每天有用量上限，目前預設是每天 30 張照片；AI 記比分和查資料各自另外算，每天同樣多次。",
            "網站可以調整某個群或所有群的上限，也可以暫停某個群的 AI 功能。到了上限，當天就不能再用 AI 辨識，其他功能不受影響。",
            "AI 辨識的結果可能出錯，請在儲存之前核對。",
            "球場圖的照片每個球館、每個人每月各有次數上限，只有群主和管理員可以拍。",
          ],
        ],
      },
      {
        h: "十一、網站能看到什麼、能做什麼",
        body: [
          [
            "每個群會把一組只關於整個群的數字交給 Rally約球：成員人數、最近來打球的人數、活動場數和平均人數、常去的球館、還沒結束的活動數和 AI 用量。裡面沒有成員的名字，也沒有任何帳單或付款的資訊。群主和管理員自己也能看到本群的這組數字。",
            "審核員能看到每個群的群名、群號、群主的名字、成員人數和這組數字，可以把有問題的群連同原因報給網站管理員。網站管理員和超級管理員還能看到群主的電子郵件和全站的 AI 花費。",
            "這幾種身分在「管理」裡看不到群裡的成員、名單、帳單和付款，也不能刪除任何群的資料。他們可以給一個群寫備註，備註只有他們自己看得到。",
            "網站維護者為了維護網站，能接觸到網站的全部資料，只用於維護網站。",
            "網站可以給所有群主寄郵件公告，比如功能或條款有重要變化的時候。",
          ],
        ],
      },
      {
        h: "十二、停用、恢復和刪除",
        body: [
          [
            "違反這份條款或《使用條款》的群，網站管理員或超級管理員可以停用，停用時要寫明原因。",
            "停用期間，成員打不開群的頁面，只看到停用的日期和網站維護者的聯絡方式；群的資料原樣保留。停用的原因只給群主和管理員看。",
            "群主會收到寫明原因的郵件。有異議可以聯絡網站維護者；問題解決後，網站管理員或超級管理員可以恢復這個群。",
            "停用滿 90 天仍沒有恢復的群，超級管理員確認後會被永久刪除，包括它的備份。停用時、到期前 30 天和前 7 天，網站會寄信提醒群主匯出資料。",
            "刪除之後不能恢復，只留下群號和編號，不再給別的群使用。",
          ],
        ],
      },
      {
        h: "十三、服務按現狀提供",
        body: [
          [
            "Rally約球 免費提供，可能有錯誤，也可能臨時中斷；網站不保證一直可用，也不保證資料永遠不遺失。重要的資料請群主自己留一份，比如打開 Google 表格同步或定期匯出。",
            "網站維護者可以調整功能，也可以停止 Rally約球；停止之前會盡量提前通知各群的群主。",
            "在法律允許的範圍內，網站維護者不對群裡的活動、收款、成員之間的爭議，以及網站出錯或中斷造成的損失承擔責任。",
          ],
        ],
      },
      {
        h: "十四、條款變更",
        body: ["這份條款更新時，會修改上面的日期；重要變化會寄郵件通知群主。更新後繼續當群主，即表示你同意新的條款。"],
      },
      {
        h: "十五、聯絡我們",
        body: [`對這份條款有疑問，或對停用有異議，請聯絡網站維護者：${CONTACT}。`],
      },
    ],
  },
  en: {
    updated: "Last updated: January 1, 2027",
    sections: [
      {
        h: "1. What these terms cover",
        body: [
          [
            "These terms apply to anyone who applies to start a group on Badminton Rally (badminton.llmat.dev) and to every group's owner. They are the long form of the section “Starting a group and what its owner answers for” in the Terms of Use, and are read together with the Terms of Use and the Privacy Policy; those two apply to anything not written here.",
            "Ticking the box when you send an application means you agree to these terms. Once the group is made they apply for as long as you are its owner; after you hand the group over, the new owner keeps to them.",
            "An owner must be at least 18 years old.",
            "Badminton Rally's software and servers are provided for free by the site maintainer. Each group is run by its own owner as an individual; Badminton Rally takes no part in a group's events, payments or members' matters and does not vouch for any group.",
            "This site is not offered in Washington State. If you live in Washington State, please do not apply to start a group.",
          ],
        ],
      },
      {
        h: "2. Applying and review",
        body: [
          [
            "Fill in the application truthfully: the group's name, its Group ID, your name in the group, where you play, roughly how many people, and the introduction.",
            "Applications are reviewed by Badminton Rally's super admin, a site admin or a reviewer, who may approve or decline them. The result is sent to the email of the account you sign in with.",
            "You can have one application waiting at a time. While it waits you can change it or take it back; when it is taken back or declined, the Group ID it held is free again.",
            "After two applications are declined within 30 days, you can apply again 3 days after the last one was declined.",
            "An approval only means the group can be made on Badminton Rally. It does not mean the site vouches for the owner or the group.",
            "Whoever reviews it sees what you wrote in the application and your name, and your email while it waits. An application that was refused is deleted after 90 days. Of one that was approved, after 90 days only the group's name, Group ID, where it plays, its rough size, the result, what the reviewer wrote to you and which version of these terms you agreed to remain, to show how the group was started and who approved it.",
          ],
        ],
      },
      {
        h: "3. Name, Group ID and number",
        body: [
          [
            "A group's name and Group ID must not pass it off as another group, a venue or Badminton Rally itself.",
            "The Group ID (the part in the group's address) and the number never change once the group is made and are never given to another group, also after the group is stopped or deleted.",
            "A new name can be applied for. It is reviewed, and the group keeps its name until the new one is approved.",
          ],
        ],
      },
      {
        h: "4. The owner answers for the group",
        body: [
          [
            "The owner answers for their group: which events it holds, who may join, how much is collected, and what the admins and organizers they appoint do.",
            "Members' questions and disputes about events, rosters or costs are handled by the owner (or that event's organizer). Badminton Rally does not settle disputes inside a group.",
            "A group's events must follow the venue's rules and local law. When an event uses the court queue, whether sharing venue accounts is allowed by the venue is up to whoever enters the account and the owner.",
            "Badminton carries a risk of injury. The site is only a tool for sign-ups and accounts, and is not responsible for injuries, or for lost or damaged belongings, at events.",
            "The owner must not use the group for anything other than organizing games, such as advertising, selling, or collecting members' details for another purpose.",
          ],
        ],
      },
      {
        h: "5. Collecting money",
        body: [
          [
            "The site never handles money. Members pay their bill by Venmo or Zelle straight to that event's payee: the owner, admin or organizer who started the event. The money goes to the payee's own account.",
            "Collect only each person's share of courts and shuttles, and do not run the group for profit. Members must be able to see the accounts: once an event is settled, each member sees their own bill on the site.",
            "Automatic matching (reading Venmo's payment emails) can be wrong. Whether a bill is paid is the payee's call; wrong payments, overpayments and refunds are between the payee and the member.",
            "Payees must follow Venmo's and Zelle's own terms. Any tax or legal duty that comes from collecting money is the payee's own.",
            "Please settle events soon after they end. An event still not settled after the group's settlement deadline is archived by the site.",
          ],
        ],
      },
      {
        h: "6. Members' details",
        body: [
          [
            "Members' details (name, nickname, email, picture, sign-ups and attendance, bills and payments) are for organizing games only: never passed on, never sold, never used for ads.",
            "What the owner, admins and organizers each see is set out under “Who can see it” in the Privacy Policy. The owner makes sure the people they appoint also use the details only for organizing games.",
            "When the owner turns on Google Sheets sync, the group's data is copied to the owner's own Google Sheet every day. The owner looks after that sheet and anything they export, and does not share them with people who do not need them.",
            "Telegram notices contain members' names and amounts. Bind only your own chat, and do not forward the notices to public groups.",
            "When a member asks to see, correct or delete their details, the owner should help. Members can delete their own account; when the owner deletes a member, the site does what the Privacy Policy says: personal details are deleted at once, and the accounts of past events stay but show only “deleted member”.",
            "Whether leaderboards are shown to people who are not signed in is up to the owner or an admin, and is off by default; think about whether members would want it before turning it on.",
          ],
        ],
      },
      {
        h: "7. Admins and organizers",
        body: [
          [
            "The owner may appoint admins and organizers, and remove them at any time. An admin can manage the whole group as the owner does, except appointing admins, clearing data, keys and backups, and deleting for good, which stay with the owner. An organizer can start events and collects the money for their own events.",
            "Before appointing someone, be sure you trust them: they can see members' details, and the money for events that organizers and admins start goes to their own accounts.",
            "The owner answers for what they do in the group together with them. The site records who approved applications, changed settings or exported data in the Group activity log, which the owner can read; the log is kept for 2 years.",
          ],
        ],
      },
      {
        h: "8. Account and Security PIN",
        body: [
          [
            "The owner signs in with a Google account. Anyone who can sign in to that Google account can manage the group as its owner, so keep it safe.",
            "The Security PIN only confirms dangerous actions: changing the payment account, deleting an event for good, emptying deleted payments, and clearing all data. It does not sign anyone in.",
            "The owner sets the Security PIN; a forgotten one is reset with a code sent to the account's email. Do not tell anyone your PIN.",
            "If someone else may have used your account or PIN, reset the PIN at once and contact the site maintainer.",
          ],
        ],
      },
      {
        h: "9. Changing the owner",
        body: [
          [
            "The owner may hand the group to one of its admins. It asks for the Security PIN and takes effect only when that admin accepts; an offer not accepted within 14 days lapses.",
            "After that the former owner becomes an admin, and the events and payments they are in charge of stay theirs. The Security PIN is cleared for the new owner to set.",
            "When an owner cannot be reached, the super admin may name one of the group's admins as the new owner.",
            "From then on the new owner carries the owner's duties under these terms; earlier events and payments stay with whoever was in charge of them.",
          ],
        ],
      },
      {
        h: "10. AI features and limits",
        body: [
          [
            "Registering courts by photo, reading court maps, AI score entry and asking the data use an AI model, which the site pays for. So each group has a daily limit, currently 30 photos a day by default; AI score entry and asking the data are each counted separately, with the same number a day.",
            "The site may change the limit for one group or for all, and may pause a group's AI features. Once the limit is reached, nothing more is read that day; everything else works as usual.",
            "What the AI reads can be wrong. Check it before saving.",
            "Court map photos are limited per venue and per person each month, and only the owner and admins can take them.",
          ],
        ],
      },
      {
        h: "11. What the site can see and do",
        body: [
          [
            "Each group gives Badminton Rally a set of figures about the group as a whole: how many members, how many played recently, how many events and their average size, the venues it uses most, events not yet over, and AI use. They contain no member's name and nothing about bills or payments. The owner and admins see the same figures for their own group.",
            "A reviewer sees each group's name, Group ID, owner's name, number of members and these figures, and can report a group with a reason to the site admins. Site admins and the super admin also see the owner's email and the whole site's AI spending.",
            "None of these roles sees a group's members, rosters, bills or payments in Manage, and none can delete any group's data. They can write notes about a group, which only they see.",
            "The site maintainer can reach all of the site's data in order to maintain the site, and uses it only for that.",
            "The site may email announcements to all owners, for example when features or these terms change in an important way.",
          ],
        ],
      },
      {
        h: "12. Stopping, resuming and deleting a group",
        body: [
          [
            "A site admin or the super admin may stop a group that breaks these terms or the Terms of Use, and must give the reason.",
            "While a group is stopped, members cannot open its pages and see only the date it was stopped and how to reach the site maintainer; its data is kept as it is. The reason is shown only to the owner and admins.",
            "The owner is emailed the reason and may contact the site maintainer to object. Once the problem is solved, a site admin or the super admin can resume the group.",
            "A group that has been stopped for 90 days is deleted for good, with its backups, once the super admin confirms it. The site emails the owner a reminder to export the data when the group is stopped, and 30 days and 7 days before that date.",
            "A deleted group cannot be brought back. Only its Group ID and number remain, and they are not given to another group.",
          ],
        ],
      },
      {
        h: "13. The service is provided as is",
        body: [
          [
            "Badminton Rally is free and may have mistakes or be unavailable for a while; the site does not promise to be always available or never to lose data. Owners should keep their own copy of data that matters, for example with Google Sheets sync or regular exports.",
            "The site maintainer may change features or stop Badminton Rally, and will try to tell owners in advance before stopping it.",
            "To the extent the law allows, the site maintainer is not liable for a group's events, payments or disputes between members, or for loss caused by the site's mistakes or downtime.",
          ],
        ],
      },
      {
        h: "14. Changes to these terms",
        body: [
          "When these terms change, the date above changes, and owners are emailed about important changes. Staying on as an owner after a change means you agree to the new terms.",
        ],
      },
      {
        h: "15. Contact",
        body: [`Questions about these terms, or an objection to a stop: contact the site maintainer at ${CONTACT}.`],
      },
    ],
  },
};
