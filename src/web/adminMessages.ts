// Translations for the admin pages (群主, 管理员, 组织者), keyed by the Simplified Chinese in the code.
// zh-TW was converted from Simplified (OpenCC, Taiwan phrasing, same word choices as messages.ts)
// and then read over by hand. Kept apart from messages.ts only to keep each file a readable size.

export const ADMIN_MESSAGES: Record<string, { tw: string; en: string }> = {
  邀请码有效期: {
    tw: "邀請碼有效期",
    en: "Invite code validity",
  },
  "邀请码和二维码每天换一个新的。每个码出来以后还能用几天：": {
    tw: "邀請碼和 QR Code 每天換一個新的。每個碼出來以後還能用幾天：",
    en: "The invite code and its QR code change every day. How many more days each one keeps working:",
  },
  "改了以后只影响新出的码，已经发出去的按原来的日期到期。": {
    tw: "改了以後只影響新出的碼，已經發出去的按原來的日期到期。",
    en: "This applies to new codes only; those already given out end on their original day.",
  },
  "超过期限没结算的活动自动归档，不出账单。": {
    tw: "超過期限沒結算的活動自動歸檔，不出帳單。",
    en: "Events not settled by the deadline are archived, with no bills.",
  },
  "出勤率 = 来的场数 ÷ 入群后办的场数": {
    tw: "出勤率 = 來的場數 ÷ 入群後辦的場數",
    en: "Attendance rate = events attended ÷ events held since joining",
  },
  // 出勤统计 on 成员 (2026-11-19)
  "近 30 天": { tw: "近 30 天", en: "Last 30 days" },
  "近 90 天": { tw: "近 90 天", en: "Last 90 days" },
  最近来过: { tw: "最近來過", en: "Most recent" },
  次数最多: { tw: "次數最多", en: "Most events" },
  出勤率最高: { tw: "出勤率最高", en: "Best attendance" },
  入群先后: { tw: "入群先後", en: "Join order" },
  "全部@members": { tw: "全部", en: "All" },
  活跃: { tw: "活躍", en: "Active" },
  少来: { tw: "少來", en: "Rarely" },
  不活跃: { tw: "不活躍", en: "Inactive" },
  从没来过: { tw: "從沒來過", en: "Never came" },
  今天: { tw: "今天", en: "Today" },
  "{n} 个月没来": { tw: "{n} 個月沒來", en: "{n} months away" },
  "{n} 天前": { tw: "{n} 天前", en: "{n} days ago" },
  按活跃程度筛选: { tw: "按活躍程度篩選", en: "Filter by activity" },
  统计时间: { tw: "統計時間", en: "Period" },
  "共办 {n} 场": { tw: "共辦 {n} 場", en: "{n} events held" },
  排序: { tw: "排序", en: "Sort" },
  "参加（共办 {n} 场）": { tw: "參加（共辦 {n} 場）", en: "Came (of {n} held)" },
  出勤率: { tw: "出勤率", en: "Attendance" },
  上次来: { tw: "上次來", en: "Last came" },
  报了名没来: { tw: "報了名沒來", en: "No-shows" },
  "小格子：近 12 周，一格一周": { tw: "小格子：近 12 週，一格一週", en: "Squares: last 12 weeks, one a week" },
  少: { tw: "少", en: "Less" },
  多: { tw: "多", en: "More" },
  "近 12 周，一格一周": { tw: "近 12 週，一格一週", en: "Last 12 weeks, one square a week" },
  "出勤率 = 来了几场 ÷ 入群以后这段时间办了几场（取消的不算）。30 天内来过算活跃，30–90 天算少来，更久没来算不活跃。": {
    tw: "出勤率 = 來了幾場 ÷ 入群以後這段時間辦了幾場（取消的不算）。30 天內來過算活躍，30–90 天算少來，更久沒來算不活躍。",
    en: "Attendance = events they came to ÷ events held in this period since they joined (cancelled ones don't count). Came in the last 30 days: active; 30–90 days: rarely; longer: inactive.",
  },
  // 抽奖
  抽奖: { tw: "抽獎", en: "Lucky draw" },
  百人庆祝抽奖: { tw: "百人慶祝抽獎", en: "100-member celebration draw" },
  "参加的人：前多少名入群的": {
    tw: "參加的人：前多少名入群的",
    en: "Who takes part: the first how many members to join",
  },
  "，去掉 {x} 人，{k} 人参加": { tw: "，去掉 {x} 人，{k} 人參加", en: ", {x} taken off, {k} taking part" },
  "查看名单，选不参加的人": { tw: "查看名單，選不參加的人", en: "See the list, untick who won't take part" },
  历次抽奖: { tw: "歷次抽獎", en: "Past draws" },
  "中奖 {n} 人": { tw: "中獎 {n} 人", en: "{n} winners" },
  "参加的 {n} 人": { tw: "參加的 {n} 人", en: "{n} took part" },
  "不参加的 {n} 人": { tw: "不參加的 {n} 人", en: "{n} left out" },
  "{k} 人参加": { tw: "{k} 人參加", en: "{k} taking part" },
  "· {x} 人不参加": { tw: "· {x} 人不參加", en: "· {x} not taking part" },
  " · {x} 人不参加": { tw: " · {x} 人不參加", en: " · {x} not taking part" },
  "去掉勾的人不参加抽奖，号码不变，也不会有别人补上。": {
    tw: "去掉勾的人不參加抽獎，號碼不變，也不會有別人補上。",
    en: "Unticked members don't take part. Numbers stay the same and nobody takes their place.",
  },
  "{name} 参加": { tw: "{name} 參加", en: "{name} takes part" },
  不参加: { tw: "不參加", en: "Out" },
  "开奖放完后，预演推送会发到你的 {n} 台设备和 Telegram": {
    tw: "開獎放完後，預演推播會發到你的 {n} 台裝置和 Telegram",
    en: "When the draw has played, the rehearsal push goes to your {n} device(s) and Telegram",
  },
  "开奖放完后，预演结果会发到你的 Telegram（你还没开推送）": {
    tw: "開獎放完後，預演結果會發到你的 Telegram（你還沒開推播）",
    en: "When the draw has played, the rehearsal result goes to your Telegram (push is off for you)",
  },
  "预演通知没发出去，请再预演一次": {
    tw: "預演通知沒發出去，請再預演一次",
    en: "The rehearsal notices weren't sent. Please rehearse again",
  },
  "预演已经过期，请再预演一次": {
    tw: "預演已經過期，請再預演一次",
    en: "This rehearsal has expired. Please rehearse again",
  },
  自己选择不参加: { tw: "自己選擇不參加", en: "Chose to sit out" },
  "（{x} 人不参加）": { tw: "（{x} 人不參加）", en: " ({x} not taking part)" },
  "名单有误，请刷新": { tw: "名單有誤，請重新整理", en: "The list is out of date, please refresh" },
  "按入群通过的先后算，群主和管理员也算，已停用的成员保留名次。": {
    tw: "按入群通過的先後算，群主和管理員也算，已停用的成員保留名次。",
    en: "In the order people were let in. The owner and admins count, and deactivated members keep their place.",
  },
  "奖品（按开奖顺序，压轴的放最后）": {
    tw: "獎品（按開獎順序，壓軸的放最後）",
    en: "Prizes (in draw order, the big one last)",
  },
  "例如：黑航空 一桶": { tw: "例如：黑航空 一桶", en: "e.g. a tube of shuttles" },
  奖品名称: { tw: "獎品名稱", en: "Prize" },
  数量: { tw: "數量", en: "Quantity" },
  "＋ 再加一种奖品": { tw: "＋ 再加一種獎品", en: "+ Add a prize" },
  开奖日期: { tw: "開獎日期", en: "Draw date" },
  开奖时间: { tw: "開獎時間", en: "Draw time" },
  "公布后名单就锁定了，大家会收到推送。确定公布吗？": {
    tw: "公布後名單就鎖定了，大家會收到推送。確定公布嗎？",
    en: "Announcing locks the list and sends everyone a notification. Announce it?",
  },
  新的抽奖: { tw: "新的抽獎", en: "New draw" },
  "名单（公布时锁定）": { tw: "名單（公布時鎖定）", en: "The list (locked when announced)" },
  "现在的前 {n} 名：{k} 人": { tw: "現在的前 {n} 名：{k} 人", en: "The first {n} right now: {k} people" },
  "（群里一共只有 {k} 人）": { tw: "（群裡一共只有 {k} 人）", en: "(the group has only {k})" },
  "开了推送的成员：{n} 人。公布、开奖前半小时和开奖时会推送给他们。": {
    tw: "開了推送的成員：{n} 人。公布、開獎前半小時和開獎時會推送給他們。",
    en: "Members with notifications on: {n}. They're notified when it's announced, half an hour before and at the draw.",
  },
  "预演一遍（只有你看得到）": { tw: "預演一遍（只有你看得到）", en: "Rehearse (only you see it)" },
  公布抽奖: { tw: "公布抽獎", en: "Announce the draw" },
  已公布: { tw: "已公布", en: "Announced" },
  已开奖: { tw: "已開獎", en: "Drawn" },
  "🔒 群主已锁定": { tw: "🔒 群主已鎖定", en: "🔒 Locked by the owner" },
  "{time} 倒计时结束自动开奖": { tw: "{time} 倒數結束自動開獎", en: "Draws itself when the countdown ends, {time}" },
  "{time} 开的奖": { tw: "{time} 開的獎", en: "Drawn {time}" },
  看倒计时: { tw: "看倒數", en: "Watch the countdown" },
  开奖时间要在现在之后: { tw: "開獎時間要在現在之後", en: "The draw time must be in the future" },
  "名单 {n} 人 · 奖品 {k} 份 · {w} 人在看": {
    tw: "名單 {n} 人 · 獎品 {k} 份 · {w} 人在看",
    en: "{n} on the list · {k} prizes · {w} watching",
  },
  修改时间和奖品: { tw: "修改時間和獎品", en: "Change time and prizes" },
  解锁: { tw: "解鎖", en: "Unlock" },
  "锁定（锁定后谁都不能改时间、奖品或取消）": {
    tw: "鎖定（鎖定後誰都不能改時間、獎品或取消）",
    en: "Lock (then nobody can change the time or prizes, or cancel it)",
  },
  "群主锁定了这个抽奖，要改请找群主解锁。": {
    tw: "群主鎖定了這個抽獎，要改請找群主解鎖。",
    en: "The owner locked this draw. Ask them to unlock it to make changes.",
  },
  "取消这个抽奖？": { tw: "取消這個抽獎？", en: "Cancel this draw?" },
  取消抽奖: { tw: "取消抽獎", en: "Cancel the draw" },
  看开奖: { tw: "看開獎", en: "Watch the draw" },
  "从大家的「我的活动」里收起这次的结果？": {
    tw: "從大家的「我的活動」裡收起這次的結果？",
    en: "Take these results off everyone's My events?",
  },
  从我的活动收起: { tw: "從我的活動收起", en: "Take off My events" },
  修改抽奖: { tw: "修改抽獎", en: "Change the draw" },
  预演: { tw: "預演", en: "Rehearsal" },
  检查结果: { tw: "檢查結果", en: "Checks" },
  "名单 {n} 人，人数够": { tw: "名單 {n} 人，人數夠", en: "{n} on the list, enough" },
  "名单只有 {n} 人，不到 {size} 人": {
    tw: "名單只有 {n} 人，不到 {size} 人",
    en: "Only {n} on the list, fewer than {size}",
  },
  每个人都有头像: { tw: "每個人都有頭像", en: "Everyone has a profile photo" },
  "{n} 人没有头像，墙上显示名字的第一个字": {
    tw: "{n} 人沒有頭像，牆上顯示名字的第一個字",
    en: "{n} have no profile photo; the wall shows the first letter of their name",
  },
  "预演推送已发到你的 {n} 台设备，看看收到没有": {
    tw: "預演推送已發到你的 {n} 台裝置，看看收到沒有",
    en: "A rehearsal notification went to your {n} devices. Check that it arrived",
  },
  "你还没开推送，收不到预演推送": {
    tw: "你還沒開推送，收不到預演推送",
    en: "Your notifications are off, so no rehearsal notification",
  },
  "预演结果已发到你的 Telegram，里面有可复制到微信的文字": {
    tw: "預演結果已發到你的 Telegram，裡面有可複製到微信的文字",
    en: "The rehearsal results went to your Telegram, with text to copy to WeChat",
  },
  "Telegram 没发出去（没绑定或机器人没设置）": {
    tw: "Telegram 沒發出去（沒綁定或機器人沒設定）",
    en: "Telegram didn't go out (not connected, or the bot isn't set up)",
  },
  "开了推送的成员：{n} 人": { tw: "開了推送的成員：{n} 人", en: "Members with notifications on: {n}" },
  "这次预演用的是另一个随机数，和正式开奖的结果没有关系；别人看不到，也收不到通知。": {
    tw: "這次預演用的是另一個隨機數，和正式開獎的結果沒有關係；別人看不到，也收不到通知。",
    en: "This rehearsal used a different random number and says nothing about the real result. Nobody else sees it or gets notified.",
  },
  请填写抽奖的名字: { tw: "請填寫抽獎的名字", en: "Please name the draw" },
  "名字最多 {n} 个字": { tw: "名字最多 {n} 個字", en: "The name can be at most {n} characters" },
  "参加人数请填 1 到 {n}": { tw: "參加人數請填 1 到 {n}", en: "Number taking part: 1 to {n}" },
  请至少填一个奖品: { tw: "請至少填一個獎品", en: "Please add at least one prize" },
  "最多 {n} 种奖品": { tw: "最多 {n} 種獎品", en: "Up to {n} kinds of prizes" },
  请填写奖品名称: { tw: "請填寫獎品名稱", en: "Please name each prize" },
  "奖品名称最多 {n} 个字": { tw: "獎品名稱最多 {n} 個字", en: "Prize names can be at most {n} characters" },
  "每种奖品的数量请填 1 到 100": { tw: "每種獎品的數量請填 1 到 100", en: "Each prize's quantity: 1 to 100" },
  奖品比参加的人还多: { tw: "獎品比參加的人還多", en: "There are more prizes than people taking part" },
  请填写开奖时间: { tw: "請填寫開獎時間", en: "Please fill in the draw time" },
  "已经有一个抽奖在进行，先开奖或取消它": {
    tw: "已經有一個抽獎在進行，先開獎或取消它",
    en: "A draw is already under way. Draw or cancel it first",
  },
  "抽奖的状态已经变了，请刷新": { tw: "抽獎的狀態已經變了，請重新整理", en: "The draw has changed. Please refresh" },
  "群主已锁定这个抽奖，解锁后才能修改": {
    tw: "群主已鎖定這個抽獎，解鎖後才能修改",
    en: "The owner locked this draw. It can be changed once unlocked",
  },
  找不到这个抽奖: { tw: "找不到這個抽獎", en: "Draw not found" },
  "打开后，来打球的人可以在活动卡片下记录单打、双打比分；对方有一人确认就算数。关闭后卡片上不再显示比分。": {
    tw: "打開後，來打球的人可以在活動卡片下記錄單打、雙打比分；對方有一人確認就算數。關閉後卡片上不再顯示比分。",
    en: "When on, people who played can record singles and doubles scores under the event card; a score counts once one player on the other side confirms it. When off, cards show no scores.",
  },
  活动地图: { tw: "活動地圖", en: "Event maps" },
  活动详情页显示球馆附近地图: {
    tw: "活動詳情頁顯示球館附近地圖",
    en: "Show a small map beside the address on an event's page",
  },
  "新地址的地图要过一会儿才画好。": {
    tw: "新地址的地圖要過一會兒才畫好。",
    en: "The map for a new address takes a while to appear.",
  },
  活动结束后多少小时内可以点赞: {
    tw: "活動結束後多少小時內可以點讚",
    en: "Hours after an event during which likes can be given",
  },
  "每人最多给百分之几的人点赞（%）": {
    tw: "每人最多給百分之幾的人點讚（%）",
    en: "Share of players each person can like (%)",
  },
  "按到场人数算，向上取整。比如 10 人、15% 就是每人 2 个，20 人是 3 个。自己不能给自己点赞。": {
    tw: "按到場人數算，向上取整。比如 10 人、15% 就是每人 2 個，20 人是 3 個。自己不能給自己點讚。",
    en: "Counted from the players who came, rounded up: at 15%, 10 players get 2 likes each and 20 get 3. Nobody can like themselves.",
  },
  "点赞时间请填 1–{n} 小时": { tw: "點讚時間請填 1–{n} 小時", en: "Enter 1–{n} hours for likes" },
  "点赞比例请填 1–100": { tw: "點讚比例請填 1–100", en: "Enter 1–100 for the share of likes" },
  "拖动调整「{name}」的顺序，或用上下方向键": {
    tw: "拖動調整「{name}」的順序，或用上下方向鍵",
    en: "Drag to reorder “{name}”, or use the up and down arrow keys",
  },
  排行榜顺序格式不对: { tw: "排行榜順序格式不對", en: "Invalid leaderboard order" },
  首页公开: { tw: "首頁公開", en: "On home page" },
  还没有人上榜: { tw: "還沒有人上榜", en: "Nobody yet" },
  "在首页公开「{name}」": { tw: "在首頁公開「{name}」", en: "Show “{name}” on the home page" },
  没登录也能看: { tw: "沒登入也能看", en: "Visible without signing in" },
  "首页不显示排行榜。": { tw: "首頁不顯示排行榜。", en: "The home page shows no leaderboard." },
  "所有人打开首页都能看到公开的排行榜，包括没登录的访客。": {
    tw: "所有人打開首頁都能看到公開的排行榜，包括沒登入的訪客。",
    en: "Everyone who opens the home page sees the public boards, visitors who aren't signed in too.",
  },
  "只有登录的成员能在首页看到公开的排行榜。": {
    tw: "只有登入的成員能在首頁看到公開的排行榜。",
    en: "Only signed-in members see the public boards on the home page.",
  },
  "公开 {n} 个": { tw: "公開 {n} 個", en: "{n} public" },
  不公开: { tw: "不公開", en: "Hidden" },
  前往开发者登录: { tw: "前往開發者登入", en: "Go to developer sign-in" },
  链接无效: { tw: "連結無效", en: "Invalid link" },
  "这个管理链接已失效。": { tw: "這個管理連結已失效。", en: "This admin link no longer works." },
  收款: { tw: "收款", en: "Payments" },
  管理页登录: { tw: "管理頁登入", en: "Admin sign-in" },
  群主登录: { tw: "群主登入", en: "Owner sign-in" },
  "当前登录的 Google 账号 {email} 不是群主绑定的账号，也不是管理员或组织者。": {
    tw: "當前登入的 Google 帳號 {email} 不是群主綁定的帳號，也不是管理員或組織者。",
    en: "The Google account you're signed in with ({email}) isn't the one the owner linked, and isn't an admin or organizer.",
  },
  "当前登录的 Google 账号 {email} 不是群主绑定的账号。": {
    tw: "當前登入的 Google 帳號 {email} 不是群主綁定的帳號。",
    en: "The Google account you're signed in with ({email}) isn't the one the owner linked.",
  },
  "换一个 Google 账号登录": { tw: "換一個 Google 帳號登入", en: "Sign in with a different Google account" },
  "使用 Google 登录": { tw: "使用 Google 登入", en: "Sign in with Google" },
  "群主在管理页「设置」里绑定过的 Google 账号，以及管理员和组织者自己的 Google 账号能进。群主没绑定的话，请用管理链接和密码登录。":
    {
      tw: "群主在管理頁「設定」裡綁定過的 Google 帳號，以及管理員和組織者自己的 Google 帳號能進。群主沒綁定的話，請用管理連結和密碼登入。",
      en: "The Google account the owner linked under Settings on the admin page can get in, and so can admins and organizers with their own Google accounts. If the owner hasn't linked one, sign in with the admin link and password.",
    },
  "只有在管理页「设置」里绑定过的那个 Google 账号能进。没绑定的话，请用管理链接和密码登录。": {
    tw: "只有在管理頁「設定」裡綁定過的那個 Google 帳號能進。沒綁定的話，請用管理連結和密碼登入。",
    en: "Only the Google account linked under Settings on the admin page can get in. If none is linked, sign in with the admin link and password.",
  },
  群主密码: { tw: "群主密碼", en: "Owner password" },
  登录: { tw: "登入", en: "Sign in" },
  "备注：{note}": { tw: "備註：{note}", en: "Note: {note}" },
  群主: { tw: "群主", en: "Owner" },
  我管理的其他群: { tw: "我管理的其他群", en: "Other groups I run" },
  全站管理: { tw: "全站管理", en: "The whole site" },
  管理员: { tw: "管理員", en: "Admin" },
  组织者: { tw: "組織者", en: "Organizer" },
  "昵称：{name}": { tw: "暱稱：{name}", en: "Nickname: {name}" },
  " · 邮箱：{email}": { tw: " · 電子郵件：{email}", en: " · Email: {email}" },
  专属链接: { tw: "專屬連結", en: "personal link" },
  审核通知: { tw: "審核通知", en: "approval notice" },
  "专属链接已发到对方的邮箱。": {
    tw: "專屬連結已發到對方的電子郵件。",
    en: "The personal link was sent to their email.",
  },
  "审核通知已发送至对方的 Google 邮箱。": {
    tw: "審核通知已傳送至對方的 Google 電子郵件。",
    en: "The approval notice was sent to their Google email.",
  },
  "成员已通过审核，但邮件服务尚未配置，{what}没有发出。配置后可在成员列表重试，或者把链接私发给对方。": {
    tw: "成員已通過審核，但郵件服務尚未設定，{what}沒有發出。設定後可在成員列表重試，或者把連結私發給對方。",
    en: "Member approved, but email isn't set up, so the {what} wasn't sent. Once it is, retry from the member list, or send them the link privately.",
  },
  "成员已通过审核，但{what}邮件发送失败。可以在成员列表重试，或者把链接私发给对方。": {
    tw: "成員已通過審核，但{what}郵件傳送失敗。可以在成員列表重試，或者把連結私發給對方。",
    en: "Member approved, but the {what} email failed to send. Retry from the member list, or send them the link privately.",
  },
  "成员已通过审核，可以使用 Google 账号登录。": {
    tw: "成員已通過審核，可以使用 Google 帳號登入。",
    en: "Member approved. They can sign in with their Google account.",
  },
  "确定拒绝并删除 {name} 的申请吗？": {
    tw: "確定拒絕並刪除 {name} 的申請嗎？",
    en: "Reject and delete {name}'s application?",
  },
  "{name} 的专属链接": { tw: "{name} 的專屬連結", en: "{name}'s personal link" },
  "已自动发到 {email}；对方没收到时，可以把链接或二维码私发给对方。": {
    tw: "已自動發到 {email}；對方沒收到時，可以把連結或 QR 碼私發給對方。",
    en: "Sent automatically to {email}. If they didn't get it, send them the link or QR code privately.",
  },
  "通过微信私聊发给对方（链接或二维码都可以）。": {
    tw: "透過微信私訊發給對方（連結或 QR 碼都可以）。",
    en: "Send it to them in a WeChat private chat (the link or the QR code).",
  },
  "已通过 {name}": { tw: "已通過 {name}", en: "Approved {name}" },
  "对方是用 Google（{email}）申请的，不用发链接：用这个 Google 账号登录网站就能报名。": {
    tw: "對方是用 Google（{email}）申請的，不用發連結：用這個 Google 帳號登入網站就能報名。",
    en: "They applied with Google ({email}), so there's no link to send: they sign in with that Google account to sign up for events.",
  },
  完成: { tw: "完成", en: "Done" },
  "只有群主和管理员可以通过或拒绝申请。": {
    tw: "只有群主和管理員可以通過或拒絕申請。",
    en: "Only the owner and admins can approve or reject applications.",
  },
  "待审核申请（{n}）": { tw: "待審核申請（{n}）", en: "Applications ({n})" },
  "留言：{message}": { tw: "留言：{message}", en: "Message: {message}" },
  通过: { tw: "通過", en: "Approve" },
  拒绝: { tw: "拒絕", en: "Reject" },
  "还没用 Google 登录（{n}）": { tw: "還沒用 Google 登入（{n}）", en: "Not signed in with Google yet ({n})" },
  "Google 登录": { tw: "Google 登入", en: "Google sign-in" },
  "✓ 所有成员都已绑定 Google 账号。": {
    tw: "✓ 所有成員都已綁定 Google 帳號。",
    en: "✓ Every member has linked a Google account.",
  },
  "用入群时登记的邮箱登录 Google，会自动绑上。没登记邮箱的，打开自己的专属链接，在个人信息里点「绑定 Google 账号」。": {
    tw: "用入群時登記的信箱登入 Google，會自動綁上。沒登記信箱的，開啟自己的專屬連結，在個人資訊裡點「綁定 Google 帳號」。",
    en: 'Signing in with Google by the email they joined with links it automatically. Those with no email on file open their personal link and tap "Link Google account" under Profile.',
  },
  "另有 {n} 个已停用的成员没有绑定 Google。": {
    tw: "另有 {n} 個已停用的成員沒有綁定 Google。",
    en: "{n} more deactivated member(s) haven't linked Google.",
  },
  "现在还有 {links} 个专属链接有效。": {
    tw: "現在還有 {links} 個專屬連結有效。",
    en: "{links} personal link(s) still work.",
  },
  "已经没有有效的专属链接。": { tw: "已經沒有有效的專屬連結。", en: "No personal links work any more." },
  "重新生成后，{name} 的旧链接会立即失效。继续吗？": {
    tw: "重新生成後，{name} 的舊連結會立即失效。繼續嗎？",
    en: "After regenerating, {name}'s old link stops working right away. Continue?",
  },
  "\n\n{name} 是{title}，停用会先撤销{title}身份。{revokeSummary}": {
    tw: "\n\n{name} 是{title}，停用會先撤銷{title}身份。{revokeSummary}",
    en: "\n\n{name} is {title}; deactivating removes the {title} role first. {revokeSummary}",
  },
  "停用后 {name} 不能再报名，正在报名中的活动会被取消报名；他的链接还能用来付清欠款。{revoke}\n\n继续吗？": {
    tw: "停用後 {name} 不能再報名，正在報名中的活動會被取消報名；他的連結還能用來付清欠款。{revoke}\n\n繼續嗎？",
    en: "Once deactivated, {name} can't sign up any more and is removed from events still open for sign-up; their link still works for paying what they owe.{revoke}\n\nContinue?",
  },
  "把 {name} 设为组织者？\n\n他用 Google 登录后可以发起活动、管理自己的活动，钱付到他自己的 Venmo；也能只读查看成员和待审核。":
    {
      tw: "把 {name} 設為組織者？\n\n他用 Google 登入後可以發起活動、管理自己的活動，錢付到他自己的 Venmo；也能只讀查看成員和待審核。",
      en: "Make {name} an organizer?\n\nAfter signing in with Google they can create events and run their own events, with money paid to their own Venmo. They can also view the member and pending lists, read-only.",
    },
  "{name} 已成为组织者，已发邮件告诉他用 Google 登录后在「管理」里发起活动。": {
    tw: "{name} 已成為組織者，已發郵件告訴他用 Google 登入後在「管理」裡發起活動。",
    en: "{name} is now an organizer. We emailed them to sign in with Google and create events under Admin.",
  },
  "{name} 已成为组织者，但{emailProblem}。请你自己告诉他：用 Google 登录后打开 {origin}/admin/google，先填好收款设置。":
    {
      tw: "{name} 已成為組織者，但{emailProblem}。請你自己告訴他：用 Google 登入後開啟 {origin}/admin/google，先填好收款設定。",
      en: "{name} is now an organizer, but {emailProblem}. Please tell them yourself: sign in with Google, open {origin}/admin/google, and fill in the payment settings first.",
    },
  "撤销 {name} 的{title}身份？{revokeSummary}\n\n撤销后他马上进不了管理页，系统会发邮件告诉他。": {
    tw: "撤銷 {name} 的{title}身份？{revokeSummary}\n\n撤銷後他馬上進不了管理頁，系統會發郵件告訴他。",
    en: "Remove {name}'s {title} role?{revokeSummary}\n\nThey lose access to the admin page right away, and we'll email them.",
  },
  "\n\n他原来的活动、收款设置和 Telegram 都保留。": {
    tw: "\n\n他原來的活動、收款設定和 Telegram 都保留。",
    en: "\n\nTheir existing events, payment settings and Telegram stay as they are.",
  },
  "把 {name} 设为管理员？\n\n他用 Google 登录后可以像群主一样管理整个群：审核和管理成员、任命组织者、管理所有活动和付款、修改设置、导出数据。只有任命管理员、清空数据、密钥和备份、永久删除仍然只有你能做。{kept}":
    {
      tw: "把 {name} 設為管理員？\n\n他用 Google 登入後可以像群主一樣管理整個群：審核和管理成員、任命組織者、管理所有活動和付款、修改設定、匯出資料。只有任命管理員、清空資料、金鑰和備份、永久刪除仍然只有你能做。{kept}",
      en: "Make {name} an admin?\n\nAfter signing in with Google they can run the whole group like the owner: approve and manage members, appoint organizers, manage all events and payments, change settings, and export data. Only you can appoint admins, clear all data, handle keys and backups, and delete permanently.{kept}",
    },
  "{name} 已成为管理员，已发邮件告诉他用 Google 登录后打开管理页。": {
    tw: "{name} 已成為管理員，已發郵件告訴他用 Google 登入後開啟管理頁。",
    en: "{name} is now an admin. We emailed them to sign in with Google and open the admin page.",
  },
  "{name} 已成为管理员，但{emailProblem}。请你自己告诉他：用 Google 登录后打开 {origin}/admin/google。": {
    tw: "{name} 已成為管理員，但{emailProblem}。請你自己告訴他：用 Google 登入後開啟 {origin}/admin/google。",
    en: "{name} is now an admin, but {emailProblem}. Please tell them yourself: sign in with Google and open {origin}/admin/google.",
  },
  "把 {name} 从管理员改为组织者？\n\n他只能管理自己的活动，不再管理成员、别人的活动和设置。他的活动、收款设置和 Telegram 都保留。":
    {
      tw: "把 {name} 從管理員改為組織者？\n\n他只能管理自己的活動，不再管理成員、別人的活動和設定。他的活動、收款設定和 Telegram 都保留。",
      en: "Change {name} from admin to organizer?\n\nThey'll only run their own events, no longer members, other people's events or settings. Their events, payment settings and Telegram stay as they are.",
    },
  "{name} 已改为组织者，并发邮件告诉了他。": {
    tw: "{name} 已改為組織者，並發郵件告訴了他。",
    en: "{name} is now an organizer, and we emailed them.",
  },
  "{name} 已改为组织者，但{emailProblem}。": {
    tw: "{name} 已改為組織者，但{emailProblem}。",
    en: "{name} is now an organizer, but {emailProblem}.",
  },
  "恢复 {name} 为正常成员？": { tw: "恢復 {name} 為正常成員？", en: "Restore {name} as an active member?" },
  "删除 {name}？他的登录、名字、头像、邮箱和个人记录会全部删掉，不能恢复；以前的名单和账单会留着，只显示为「已删除成员」。":
    {
      tw: "刪除 {name}？他的登入、名字、頭像、電子郵件和個人記錄會全部刪掉，不能復原；以前的名單和帳單會留著，只顯示為「已刪除成員」。",
      en: 'Delete {name}? Their sign-in, name, avatar, email and personal records are removed for good. Past rosters and bills stay, shown only as "Deleted member".',
    },
  "已生成新链接，旧链接已失效。请重新发给对方。": {
    tw: "已生成新連結，舊連結已失效。請重新發給對方。",
    en: "New link created; the old one no longer works. Please send it to them again.",
  },
  "成员（{n}）": { tw: "成員（{n}）", en: "Members ({n})" },
  还没有成员: { tw: "還沒有成員", en: "No members yet" },
  重试审核邮件: { tw: "重試審核郵件", en: "Resend approval email" },
  链接: { tw: "連結", en: "Link" },
  重新生成: { tw: "重新生成", en: "Regenerate" },
  生成备用链接: { tw: "生成備用連結", en: "Create backup link" },
  设为组织者: { tw: "設為組織者", en: "Make organizer" },
  升为管理员: { tw: "升為管理員", en: "Promote to admin" },
  设为管理员: { tw: "設為管理員", en: "Make admin" },
  撤销组织者: { tw: "撤銷組織者", en: "Remove organizer" },
  降为组织者: { tw: "降為組織者", en: "Change to organizer" },
  撤销管理员: { tw: "撤銷管理員", en: "Remove admin" },
  停用: { tw: "停用", en: "Deactivate" },
  "已停用（{n}）": { tw: "已停用（{n}）", en: "Deactivated ({n})" },
  "已停用的成员不能报名，但还能打开专属链接付清欠款。": {
    tw: "已停用的成員不能報名，但還能開啟專屬連結付清欠款。",
    en: "Deactivated members can't sign up, but can still open their personal link to pay what they owe.",
  },
  "欠 {amount}": { tw: "欠 {amount}", en: "Owes {amount}" },
  生成链接: { tw: "生成連結", en: "Create link" },
  恢复: { tw: "恢復", en: "Restore" },
  "已删除（{n}）": { tw: "已刪除（{n}）", en: "Deleted ({n})" },
  "专属链接已失效；以前的报名和付款记录仍然保留在统计和导出里。": {
    tw: "專屬連結已失效；以前的報名和付款記錄仍然保留在統計和匯出裡。",
    en: "Personal links no longer work; past sign-ups and payments stay in the stats and exports.",
  },
  群操作记录: { tw: "群操作記錄", en: "Group activity log" },
  还没有记录: { tw: "還沒有記錄", en: "Nothing logged yet" },
  显示更早的记录: { tw: "顯示更早的記錄", en: "Show older entries" },
  通知邮件发送失败: { tw: "通知郵件傳送失敗", en: "the notice email failed to send" },
  "他没有可以收信的邮箱，通知邮件没有发出": {
    tw: "他沒有可以收信的電子郵件，通知郵件沒有發出",
    en: "they have no email address we can send to, so no notice email went out",
  },
  "邮件服务没有配置，通知邮件没有发出": {
    tw: "郵件服務沒有設定，通知郵件沒有發出",
    en: "email isn't set up, so no notice email went out",
  },
  "已撤销 {name} 的{title}身份，并发邮件告诉了他。": {
    tw: "已撤銷 {name} 的{title}身份，並發郵件告訴了他。",
    en: "Removed {name}'s {title} role and emailed them.",
  },
  "已撤销 {name} 的{title}身份，但{emailProblem}。请你自己告诉他：还在收款的活动钱继续付到他的账户，收到后和你核对；之后可以删掉 Venmo 邮件转发。":
    {
      tw: "已撤銷 {name} 的{title}身份，但{emailProblem}。請你自己告訴他：還在收款的活動錢繼續付到他的帳戶，收到後和你核對；之後可以刪掉 Venmo 郵件轉發。",
      en: "Removed {name}'s {title} role, but {emailProblem}. Please tell them yourself: payments for events still collecting keep going to their account, so check with them once they arrive; after that they can delete the Venmo email forwarding.",
    },
  "管理员和组织者（{n}）": { tw: "管理員和組織者（{n}）", en: "Admins and organizers ({n})" },
  "组织者（{n}）": { tw: "組織者（{n}）", en: "Organizers ({n})" },
  "还没有组织者。在下面的成员列表点「设为组织者」。": {
    tw: "還沒有組織者。在下面的成員列表點「設為組織者」。",
    en: 'No organizers yet. Tap "Make organizer" in the member list below.',
  },
  还没有组织者: { tw: "還沒有組織者", en: "No organizers yet" },
  "{time} 任命 · ": { tw: "{time} 任命 · ", en: "Appointed {time} · " },
  收款设置已填好: { tw: "收款設定已填好", en: "Payment settings done" },
  收款设置没填好: { tw: "收款設定沒填好", en: "Payment settings not done" },
  "{time} 之后没收到 Venmo 邮件，但有 {n} 笔欠款，转发可能中断": {
    tw: "{time} 之後沒收到 Venmo 郵件，但有 {n} 筆欠款，轉發可能中斷",
    en: "No Venmo email since {time}, but {n} bill(s) are unpaid; forwarding may be broken",
  },
  "没收到 Venmo 邮件，但有 {n} 笔欠款，转发可能中断": {
    tw: "沒收到 Venmo 郵件，但有 {n} 筆欠款，轉發可能中斷",
    en: "No Venmo email received, but {n} bill(s) are unpaid; forwarding may be broken",
  },
  "转发已生效（{time}）": { tw: "轉發已生效（{time}）", en: "Forwarding works ({time})" },
  "还没收到 Venmo 邮件": { tw: "還沒收到 Venmo 郵件", en: "No Venmo email received yet" },
  "Telegram 已连接": { tw: "Telegram 已連線", en: "Telegram connected" },
  "Telegram 未连接": { tw: "Telegram 未連線", en: "Telegram not connected" },
  " · 负责 {events} 场未归档活动": { tw: " · 負責 {events} 場未歸檔活動", en: " · runs {events} unarchived event(s)" },
  撤销: { tw: "撤銷", en: "Remove" },
  "已撤销，还有 {n} 场在收款": { tw: "已撤銷，還有 {n} 場在收款", en: "Removed; {n} event(s) still collecting" },
  "＋ 新建活动": { tw: "＋ 新建活動", en: "＋ New event" },
  负责人: { tw: "負責人", en: "Run by" },
  所有负责人: { tw: "所有負責人", en: "Everyone" },
  "群主（{name}）": { tw: "群主（{name}）", en: "Owner ({name})" },
  "{name}（已卸任）": { tw: "{name}（已卸任）", en: "{name} (stepped down)" },
  进行中: { tw: "進行中", en: "Current" },
  活动和点赞: { tw: "活動和點讚", en: "Events and likes" },
  "补建 {n} 天": { tw: "補建 {n} 天", en: "Back {n} days" },
  开: { tw: "開", en: "On" },
  关: { tw: "關", en: "Off" },
  "AI 和快捷指令": { tw: "AI 和捷徑", en: "AI and Shortcut" },
  没有进行中的活动: { tw: "沒有進行中的活動", en: "No current events" },
  已结束: { tw: "已結束", en: "Ended" },
  结算期限: { tw: "結算期限", en: "Settlement deadline" },
  超过期限自动归档: { tw: "超過期限自動歸檔", en: "Archive when the deadline passes" },
  活动结束后几小时内必须结算: { tw: "活動結束後幾小時內必須結算", en: "Hours after the end to settle by" },
  "超过结算期限没有结算，已自动归档：没有出账单，不收费，不能再结算。": {
    tw: "超過結算期限沒有結算，已自動歸檔：沒有出帳單，不收費，不能再結算。",
    en: "Not finalized by the settlement deadline, so it was archived: no bills, no charge, and it can't be settled now.",
  },
  显示更早的活动: { tw: "顯示更早的活動", en: "Show older events" },
  "负责人：{name}": { tw: "負責人：{name}", en: "Run by: {name}" },
  新建活动: { tw: "新建活動", en: "New event" },
  我自己也报名: { tw: "我自己也報名", en: "I'm playing too" },
  活动标题: { tw: "活動標題", en: "Event title" },
  日期: { tw: "日期", en: "Date" },
  时间: { tw: "時間", en: "Time" },
  开始: { tw: "開始", en: "Start" },
  结束: { tw: "結束", en: "End" },
  报名截止时间: { tw: "報名截止時間", en: "Sign-up deadline" },
  活动开始前: { tw: "活動開始前", en: "Before the event starts" },
  "{n} 天": { tw: "{n} 天", en: "{n} days" },
  "{n} 小时": { tw: "{n} 小時", en: "{n} hours" },
  创建活动: { tw: "建立活動", en: "Create event" },
  排队系统: { tw: "排隊系統", en: "Court queue" },
  每轮多少分钟: { tw: "每輪多少分鐘", en: "Minutes per round" },
  每轮: { tw: "每輪", en: "Each round" },
  "需要收款 + 自动对账": { tw: "需要收款 + 自動對帳", en: "Collect fees" },
  "备注（选填）": { tw: "備註（選填）", en: "Notes (optional)" },
  最近的场馆: { tw: "最近的場館", en: "Recent venues" },
  "从最近的场馆中删除「{name}」": { tw: "從最近的場館中刪除「{name}」", en: 'Remove "{name}" from recent venues' },
  "✓ 已报名，带 {n} 人": { tw: "✓ 已報名，帶 {n} 人", en: "✓ Signed up, +{n}" },
  "✓ 已报名": { tw: "✓ 已報名", en: "✓ Signed up" },
  "没报名，带 {n} 人": { tw: "沒報名，帶 {n} 人", en: "Not signed up, bringing {n}" },
  没报名: { tw: "沒報名", en: "Not signed up" },
  还没填: { tw: "還沒填", en: "Not set" },
  "＋ 添加": { tw: "＋ 新增", en: "+ Add" },
  "✓ 都已绑定": { tw: "✓ 都已綁定", en: "✓ All linked" },
  // 使用指南 / 给管理员的说明 / 给组织者的说明 (2026-11-13: 开始使用 + 怎么做)
  去设置: { tw: "去設定", en: "Set up" },
  开始使用: { tw: "開始使用", en: "Getting started" },
  " · 还差 {n} 步": { tw: " · 還差 {n} 步", en: " · {n} to go" },
  " · 都做好了 ✓": { tw: " · 都做好了 ✓", en: " · all done ✓" },
  办一场活动: { tw: "辦一場活動", en: "Run an event" },
  "「活动」里点「＋ 新建活动」，选日期和场馆，点「创建活动」。": {
    tw: "「活動」裡點「＋ 新建活動」，選日期和場館，點「建立活動」。",
    en: 'In Events tap "＋ New event", pick the date and venue, then tap "Create event".',
  },
  "点「复制活动链接」，发到微信群，大家点开就能报名。": {
    tw: "點「複製活動連結」，發到微信群，大家點開就能報名。",
    en: 'Tap "Copy event link" and post it in the WeChat group; people open it to sign up.',
  },
  "订好场地后，在活动页的「预定场地」填上场号。报名的人开始前 10 分钟会收到提醒。": {
    tw: "訂好場地後，在活動頁的「預定場地」填上場號。報名的人開始前 10 分鐘會收到提醒。",
    en: 'Once the courts are booked, enter their numbers under "Booked courts" on the event page. Everyone signed up gets a reminder 10 minutes before the start.',
  },
  "有人临时要来：点名单右上角的「＋ 添加」。": {
    tw: "有人臨時要來：點名單右上角的「＋ 新增」。",
    en: 'Someone joins at the last minute: tap "+ Add" at the top right of the sign-up list.',
  },
  "打完球，填场地费和用球数，先点「预览每人金额」，再点「结算费用」，每个人就收到账单。": {
    tw: "打完球，填場地費和用球數，先點「預覽每人金額」，再點「結算費用」，每個人就收到帳單。",
    en: 'After playing, enter the court fee and shuttles used, tap "Preview amounts per person", then "Finalize"; everyone gets their bill.',
  },
  "大家用 Venmo 付款，系统自动记账。全部付清后活动自动归档。": {
    tw: "大家用 Venmo 付款，系統自動記帳。全部付清後活動自動歸檔。",
    en: "People pay by Venmo and payments are matched automatically. When everyone has paid, the event is archived by itself.",
  },
  "没结算的话每 30 分钟提醒你一次。超过结算期限（默认 48 小时{where}）活动自动归档，不再收费。": {
    tw: "沒結算的話每 30 分鐘提醒你一次。超過結算期限（預設 48 小時{where}）活動自動歸檔，不再收費。",
    en: "Until you finalize, you are reminded every 30 minutes. Past the settlement deadline (48 hours by default{where}) the event is archived and nothing is charged.",
  },
  "这场不收钱，到场自付": { tw: "這場不收錢，到場自付", en: "No fees for this event: everyone pays at the door" },
  "新建活动时关掉「需要收款 + 自动对账」。": {
    tw: "新建活動時關掉「需要收款 + 自動對帳」。",
    en: 'When creating the event, turn off "Collect fees".',
  },
  "每个人到球馆自己付钱。活动结束 1 小时后自动结束，不用结算。": {
    tw: "每個人到球館自己付錢。活動結束 1 小時後自動結束，不用結算。",
    en: "Everyone pays the venue themselves. The event ends by itself an hour after its end time; there is nothing to finalize.",
  },
  "有人付了钱，系统没记上": { tw: "有人付了錢，系統沒記上", en: "Someone paid but it wasn't recorded" },
  "Venmo 付款：到「收款 › 待确认」找到那一笔，点「关联」，选他的账单。": {
    tw: "Venmo 付款：到「收款 › 待確認」找到那一筆，點「關聯」，選他的帳單。",
    en: 'Venmo: find the payment under "Payments › To confirm", tap "Match" and pick their bill.',
  },
  "Zelle 或现金：在活动页他的账单上点「标记已付」。": {
    tw: "Zelle 或現金：在活動頁他的帳單上點「標記已付」。",
    en: 'Zelle or cash: tap "Mark as paid" on their bill on the event page.',
  },
  "最常见的原因是付款备注里没带付款编号，提醒大家照付款页上的编号填。": {
    tw: "最常見的原因是付款備註裡沒帶付款編號，提醒大家照付款頁上的編號填。",
    en: "The usual cause is a payment note without the payment code; remind people to copy the code from the payment page.",
  },
  用球场排队: { tw: "用球場排隊", en: "Use the court queue" },
  "新建活动时打开「排队系统」，填每轮多少分钟。同一个场馆下次会记住。": {
    tw: "新建活動時打開「排隊系統」，填每輪多少分鐘。同一個場館下次會記住。",
    en: 'When creating the event, turn on "Court queue" and enter the minutes per round. The venue remembers it next time.',
  },
  "大家在活动页的「球馆账号」里加自己的账号，在球场上登记在打或排队。": {
    tw: "大家在活動頁的「球館帳號」裡加自己的帳號，在球場上登記在打或排隊。",
    en: 'People add their accounts under "Venue accounts" on the event page and mark themselves as playing or queuing on a court.',
  },
  "空着的账号太多时页面会提醒，比例在「设置 › 高级设置 › 球场排队」里改。": {
    tw: "空著的帳號太多時頁面會提醒，比例在「設定 › 進階設定 › 球場排隊」裡改。",
    en: 'The page warns when too many accounts sit idle; change the share under "Settings › Advanced › Court queue".',
  },
  "空着的账号太多时页面会提醒你。": {
    tw: "空著的帳號太多時頁面會提醒你。",
    en: "The page warns you when too many accounts sit idle.",
  },
  "成员把钱付到这个 Venmo": { tw: "成員把錢付到這個 Venmo", en: "Members pay to this Venmo" },
  "提醒和收款异常发到这里，忘了管理链接也靠它找回": {
    tw: "提醒和收款異常發到這裡，忘了管理連結也靠它找回",
    en: "Reminders and payment problems arrive here; it also recovers a lost admin link",
  },
  成员付款后自动记账: { tw: "成員付款後自動記帳", en: "Payments are recorded automatically" },
  看步骤: { tw: "看步驟", en: "See steps" },
  每天把数据备份到你自己的表格: { tw: "每天把資料備份到你自己的表格", en: "A daily backup to your own spreadsheet" },
  怎么做: { tw: "怎麼做", en: "How to" },
  "把登录页发到微信群：": { tw: "把登入頁發到微信群：", en: "Post the sign-in page in the WeChat group:" },
  "在「活动」页最下面点「邀请朋友加入」，把图片或邀请码发到微信群。群里每位成员都可以这样邀请。": {
    tw: "在「活動」頁最下面點「邀請朋友加入」，把圖片或邀請碼發到微信群。群裡每位成員都可以這樣邀請。",
    en: "At the bottom of Events, tap Invite friends and post the picture or the invite code in your chat group. Every member can invite this way.",
  },
  "新成员扫码或打开邀请链接，用 Google 账号登录后申请加入。": {
    tw: "新成員掃碼或打開邀請連結，用 Google 帳號登入後申請加入。",
    en: "New members scan the code or open the invite link, sign in with Google and ask to join.",
  },
  "邀请码每天自动换新的，过期后要重新发；有效期在「设置 › 高级设置 › 邀请和分享」里改。": {
    tw: "邀請碼每天自動換新的，過期後要重新發；有效期在「設定 › 進階設定 › 邀請和分享」裡改。",
    en: "The invite code changes every day and has to be sent again once it expires. Set how long it lasts in Settings › Advanced › Invites and sharing.",
  },
  "新成员点「登录 / 注册」，用 Google 账号申请。": {
    tw: "新成員點「登入 / 註冊」，用 Google 帳號申請。",
    en: 'Newcomers tap "Sign in / Register" and apply with their Google account.',
  },
  "你在「成员」最上面的待审核申请里点「通过」，对方用 Google 登录就能报名。": {
    tw: "你在「成員」最上面的待審核申請裡點「通過」，對方用 Google 登入就能報名。",
    en: 'Tap "Approve" on the application at the top of "Members"; they can then sign in with Google and sign up.',
  },
  "不想每个都审：在「设置 › 入群和报名」关掉「入群要审核」。": {
    tw: "不想每個都審：在「設定 › 入群和報名」關掉「入群要審核」。",
    en: 'To skip approving each one: turn off "Joining needs approval" under "Settings › Joining & sign-ups".',
  },
  "，在「设置 › 收款设置」里改": { tw: "，在「設定 › 收款設定」裡改", en: ', set under "Settings › Payment settings"' },
  "Venmo 自动记账（邮件转发）": { tw: "Venmo 自動記帳（郵件轉發）", en: "Automatic Venmo matching (email forwarding)" },
  "系统读 Venmo 发来的收款通知邮件，按备注里的付款编号记账。你的邮箱密码系统拿不到，只是让 Gmail 把 Venmo 的邮件转过来；和羽毛球无关的收款会被忽略，不保存。":
    {
      tw: "系統讀 Venmo 發來的收款通知郵件，按備註裡的付款編號記帳。你的信箱密碼系統拿不到，只是讓 Gmail 把 Venmo 的郵件轉過來；和羽毛球無關的收款會被忽略，不儲存。",
      en: "The site reads Venmo's payment emails and records each by the payment code in its note. It never gets your mailbox password: Gmail only forwards Venmo's emails. Payments that have nothing to do with badminton are ignored and not kept.",
    },
  提醒什么时候发: { tw: "提醒什麼時候發", en: "When reminders go out" },
  "报名截止前几小时提醒：「设置 › 高级设置」。": {
    tw: "報名截止前幾小時提醒：「設定 › 進階設定」。",
    en: 'Hours before the sign-up deadline: "Settings › Advanced".',
  },
  "每天几点催没付的账单：「设置 › 收款设置」。": {
    tw: "每天幾點催沒付的帳單：「設定 › 收款設定」。",
    en: 'Daily time for unpaid-bill reminders: "Settings › Payment settings".',
  },
  "请人帮忙管理（组织者、管理员）": {
    tw: "請人幫忙管理（組織者、管理員）",
    en: "Get help running things (organizers, admins)",
  },
  "「成员」里点开那个人，点「设为组织者」或「设为管理员」。他要先用 Google 登录过。": {
    tw: "「成員」裡點開那個人，點「設為組織者」或「設為管理員」。他要先用 Google 登入過。",
    en: 'Open the person under Members and tap "Make organizer" or "Make admin". They must have signed in with Google first.',
  },
  "组织者只管自己发起的活动，钱进他自己的 Venmo，你去打他的球也付给他。": {
    tw: "組織者只管自己發起的活動，錢進他自己的 Venmo，你去打他的球也付給他。",
    en: "An organizer runs only their own events and is paid to their own Venmo; you pay them too when you play at theirs.",
  },
  "管理员和你一样管整个群：审核、成员、所有活动和收款、群设置，也能发起自己的活动。": {
    tw: "管理員和你一樣管整個群：審核、成員、所有活動和收款、群設定，也能發起自己的活動。",
    en: "An admin runs the whole group like you: approvals, members, every event and payment, group settings; they can run their own events too.",
  },
  "他在自己的「设置」里填收款、设邮件转发、连 Telegram。成员页最上面能看到他做好了没有。": {
    tw: "他在自己的「設定」裡填收款、設郵件轉發、連 Telegram。成員頁最上面能看到他做好了沒有。",
    en: "They fill in payment settings, email forwarding and Telegram in their own Settings. The top of the Members page shows whether they have.",
  },
  "他的活动的提醒发给他，你只收到三条抄送：发起、结算完成、收齐。": {
    tw: "他的活動的提醒發給他，你只收到三條副本：發起、結算完成、收齊。",
    en: "Reminders for their events go to them; you get three copies only: created, finalized, fully paid.",
  },
  "撤销时页面会先列出受影响的活动：没结算的转给你，在收款的钱继续付到他账户直到收齐。": {
    tw: "撤銷時頁面會先列出受影響的活動：沒結算的轉給你，在收款的錢繼續付到他帳戶直到收齊。",
    en: "Revoking first lists the events affected: ones not yet finalized pass to you; ones being collected keep paying into their account until fully paid.",
  },
  "只有你能做：任命和撤销管理员、群主密码和管理链接、清空数据、永久删除活动和收款、删除成员。谁做了什么都记在「设置 › 高级设置 › 群操作记录」。":
    {
      tw: "只有你能做：任命和撤銷管理員、群主密碼和管理連結、清空資料、永久刪除活動和收款、刪除成員。誰做了什麼都記在「設定 › 進階設定 › 群操作記錄」。",
      en: 'Only you can: appoint and revoke admins, change the owner password and admin link, clear data, permanently delete events and payments, delete members. Who did what is in "Settings › Advanced › Group activity log".',
    },
  忘了管理链接或密码: { tw: "忘了管理連結或密碼", en: "Lost the admin link or password" },
  "忘了链接：在 Telegram 里给机器人发「管理页面」，它把链接发给你。": {
    tw: "忘了連結：在 Telegram 裡給機器人發「管理頁面」，它把連結發給你。",
    en: 'Lost the link: send "admin" to the bot in Telegram and it sends you the link.',
  },
  "没连 Telegram：请网站维护者重置管理链接，然后打开 {code}，用群主密码重新生成。": {
    tw: "沒連 Telegram：請網站維護者重置管理連結，然後打開 {code}，用群主密碼重新產生。",
    en: "No Telegram: ask the site maintainer to reset the admin link, then open {code} and create a new one with the owner password.",
  },
  "不用管理链接也能进来：用你的账号登录，就能打开管理页。": {
    tw: "不用管理連結也能進來：用你的帳號登入，就能打開管理頁。",
    en: "You don't need the admin link: sign in with your account to open the admin page.",
  },
  "忘了密码：到「设置 › 账号与安全」点「忘记当前密码」，用发到你邮箱的验证码设一个新的。": {
    tw: "忘了密碼：到「設定 › 帳號與安全」點「忘記目前密碼」，用寄到你信箱的驗證碼設一個新的。",
    en: 'Lost the password: under "Settings › Account & security", tap "Forgot the current password" and set a new one with the code sent to your email.',
  },
  "忘了密码：请网站维护者重置群主密码，用新密码登录后，到「设置 › 账号与安全」改成你自己的。所有设备会退出登录。": {
    tw: "忘了密碼：請網站維護者重置群主密碼，用新密碼登入後，到「設定 › 帳號與安全」改成你自己的。所有裝置會登出。",
    en: 'Lost the password: ask the site maintainer to reset the owner password, sign in with the new one, then change it under "Settings › Account & security". Every device is signed out.',
  },
  "给网站维护者：GitHub › Actions › CI › Run workflow，「Use workflow from」选最新的版本标签（v 开头，测试环境选 main）。重置链接勾选 reset_admin_link；重置密码先改仓库的 ADMIN_PASSWORD（测试环境是 ADMIN_PASSWORD_STAGING）再运行。":
    {
      tw: "給網站維護者：GitHub › Actions › CI › Run workflow，「Use workflow from」選最新的版本標籤（v 開頭，測試環境選 main）。重置連結勾選 reset_admin_link；重置密碼先改儲存庫的 ADMIN_PASSWORD（測試環境是 ADMIN_PASSWORD_STAGING）再執行。",
      en: 'For the site maintainer: GitHub › Actions › CI › Run workflow, with "Use workflow from" set to the latest version tag (starting with v; main for staging). To reset the link, tick reset_admin_link; to reset the password, change the repository\'s ADMIN_PASSWORD first (ADMIN_PASSWORD_STAGING for staging), then run it.',
    },
  "换手机、交接给新群主": { tw: "換手機、交接給新群主", en: "New phone, or handing over to a new owner" },
  "换手机：用管理链接打开，输入群主密码。每台设备记住登录 30 天，所以管理链接要收藏好。": {
    tw: "換手機：用管理連結打開，輸入群主密碼。每台裝置記住登入 30 天，所以管理連結要收藏好。",
    en: "New phone: open the admin link and enter the owner password. Each device stays signed in for 30 days, so keep the admin link bookmarked.",
  },
  "还在用初始密码的话，到「设置 › 账号与安全 › 修改群主密码」改成你自己的。": {
    tw: "還在用初始密碼的話，到「設定 › 帳號與安全 › 修改群主密碼」改成你自己的。",
    en: 'If you still use the initial password, change it under "Settings › Account & security › Change owner password".',
  },
  "交接：用「设置 › 账号与安全」里的「清空所有数据」重置网站，新群主在 {code} 用群主密码重新设置。": {
    tw: "交接：用「設定 › 帳號與安全」裡的「清空所有資料」重置網站，新群主在 {code} 用群主密碼重新設定。",
    en: 'Handing over: reset the site with "Clear all data" under "Settings › Account & security"; the new owner sets it up again at {code} with the owner password.',
  },
  "要收场地费才需要，成员把钱付到这里": {
    tw: "要收場地費才需要，成員把錢付到這裡",
    en: "Only needed to collect court fees; members pay here",
  },
  "在上面的「我的收款设置」，要收场地费才需要": {
    tw: "在上面的「我的收款設定」，要收場地費才需要",
    en: 'In "My payment settings" above; only needed to collect court fees',
  },
  "付款自动记账，第一封收款邮件到了就算做好": {
    tw: "付款自動記帳，第一封收款郵件到了就算做好",
    en: "Payments are recorded automatically; done once the first payment email arrives",
  },
  "照上面「Venmo 邮件转发」的步骤，付款自动记账": {
    tw: "照上面「Venmo 郵件轉發」的步驟，付款自動記帳",
    en: 'Follow "Venmo email forwarding" above; payments are then recorded automatically',
  },
  你的活动的提醒和新成员申请发给你: {
    tw: "你的活動的提醒和新成員申請發給你",
    en: "Reminders for your events and new applications come to you",
  },
  "在上面的「我的 Telegram」，没连接时提醒发给群主": {
    tw: "在上面的「我的 Telegram」，沒連接時提醒發給群主",
    en: 'In "My Telegram" above; until connected, reminders go to the owner',
  },
  管理整个群: { tw: "管理整個群", en: "Running the whole group" },
  "你和群主一样能审核申请、管理成员、任命组织者、管理和转交所有活动、确认所有收款、改群设置、导出数据。": {
    tw: "你和群主一樣能審核申請、管理成員、任命組織者、管理和轉交所有活動、確認所有收款、改群設定、匯出資料。",
    en: "Like the owner, you can approve applications, manage members, appoint organizers, manage and hand over every event, confirm every payment, change group settings and export data.",
  },
  "不想每个申请都审：在「设置 › 入群和报名」关掉「入群要审核」，每天有人数上限。": {
    tw: "不想每個申請都審：在「設定 › 入群和報名」關掉「入群要審核」，每天有人數上限。",
    en: 'To skip approving each application: turn off "Joining needs approval" under "Settings › Joining & sign-ups"; there is a daily cap.',
  },
  "球场排队里你还能批量删除球场、清空账号。": {
    tw: "球場排隊裡你還能批次刪除球場、清空帳號。",
    en: "In the court queue you can also delete courts in bulk and clear the accounts.",
  },
  "只有群主能做：任命管理员、密码和管理链接、清空数据、永久删除，以及修改群主和管理员的成员记录。": {
    tw: "只有群主能做：任命管理員、密碼和管理連結、清空資料、永久刪除，以及修改群主和管理員的成員記錄。",
    en: "Only the owner can: appoint admins, change the password and admin link, clear data, delete permanently, and change the owner's and admins' member records.",
  },
  不再当管理员: { tw: "不再當管理員", en: "Step down as admin" },
  "点下面的「不再当管理员」，弹窗会先列出你的活动会怎么处理。": {
    tw: "點下面的「不再當管理員」，彈窗會先列出你的活動會怎麼處理。",
    en: 'Tap "Step down as admin" below; a dialog first lists what happens to your events.',
  },
  我能看到什么: { tw: "我能看到什麼", en: "What I can see" },
  "你管自己发起的活动和进了你账户的收款，看不到别人的活动和收款。": {
    tw: "你管自己發起的活動和進了你帳戶的收款，看不到別人的活動和收款。",
    en: "You run the events you created and the payments into your account; you can't see other people's events and payments.",
  },
  "「成员」和待审核申请只能看。": { tw: "「成員」和待審核申請只能看。", en: "Members and applications are read-only." },
  "群主和管理员能看到并修改你的活动；群主会收到发起、结算完成、收齐三条抄送。": {
    tw: "群主和管理員能看到並修改你的活動；群主會收到發起、結算完成、收齊三條副本。",
    en: "The owner and admins can see and change your events; the owner gets three copies: created, finalized, fully paid.",
  },
  不再当组织者: { tw: "不再當組織者", en: "Step down as organizer" },
  "点下面的「不再当组织者」，弹窗会先列出你的活动会怎么处理。": {
    tw: "點下面的「不再當組織者」，彈窗會先列出你的活動會怎麼處理。",
    en: 'Tap "Step down as organizer" below; a dialog first lists what happens to your events.',
  },
  标题和备注: { tw: "標題和備註", en: "Title and notes" },
  选填: { tw: "選填", en: "Optional" },
  "取消后这次活动不产生费用，也不计入统计。确定取消吗？": {
    tw: "取消後這次活動不產生費用，也不計入統計。確定取消嗎？",
    en: "Cancelling means this event costs nothing and isn't counted in stats. Cancel it?",
  },
  "从名单中删除「{name}」？": { tw: "從名單中刪除「{name}」？", en: 'Remove "{name}" from the list?' },
  "朋友的名字（留空则显示为默认名字）": {
    tw: "朋友的名字（留空則顯示為預設名字）",
    en: "Friend's name (leave blank for the default name)",
  },
  复制活动链接: { tw: "複製活動連結", en: "Copy event link" },
  "名单（{n}）": { tw: "名單（{n}）", en: "Sign-ups ({n})" },
  还没有人报名: { tw: "還沒有人報名", en: "No one has signed up yet" },
  "{name} 带的朋友": { tw: "{name} 帶的朋友", en: "{name}'s friend" },
  "{name} 带的群友，{name} 付钱": { tw: "{name} 帶的群友，{name} 付錢", en: "Member brought by {name}; {name} pays" },
  到场: { tw: "到場", en: "Attended" },
  改名: { tw: "改名", en: "Rename" },
  取消这次活动: { tw: "取消這次活動", en: "Cancel this event" },
  恢复活动: { tw: "恢復活動", en: "Restore event" },
  只能恢复已取消的活动: { tw: "只能恢復已取消的活動", en: "Only a cancelled event can be restored" },
  "活动结束已超过结算期限，不能再恢复": {
    tw: "活動結束已超過結算期限，不能再恢復",
    en: "This event is past its settlement deadline, so it can't be restored",
  },
  "恢复这次活动？名单上的人仍然报了名，会收到通知。": {
    tw: "恢復這次活動？名單上的人仍然報了名，會收到通知。",
    en: "Restore this event? Everyone on the list is still signed up and will be notified.",
  },
  拍照登记用量: { tw: "拍照登記用量", en: "Photo reading usage" },
  系统: { tw: "系統", en: "System" },
  安卓: { tw: "Android", en: "Android" },
  电脑: { tw: "電腦", en: "Computer" },
  其他系统: { tw: "其他系統", en: "Other" },
  打开活动: { tw: "打開活動", en: "Opened" },
  正常显示: { tw: "正常顯示", en: "Shown" },
  "{system}有 {n} 次打开了但没有显示出活动": {
    tw: "{system}有 {n} 次打開了但沒有顯示出活動",
    en: "{system}: opened {n} times without the event showing",
  },
  张照片: { tw: "張照片", en: "photos" },
  "估价（不全）": { tw: "估價（不全）", en: "Estimate (partial)" },
  估价: { tw: "估價", en: "Estimate" },
  备用: { tw: "備用", en: "Fallback" },
  "{n} 张": { tw: "{n} 張", en: "{n} photos" },
  "{input} 入 / {output} 出": { tw: "{input} 入 / {output} 出", en: "{input} in / {output} out" },
  "其中 {failed} 张识别失败（也计入用量）。": {
    tw: "其中 {failed} 張識別失敗（也計入用量）。",
    en: "{failed} of them failed to read (still counted in usage).",
  },
  "按 Anthropic 公开价估算：{prices}。": {
    tw: "按 Anthropic 公開價估算：{prices}。",
    en: "Estimated at Anthropic's public prices: {prices}.",
  },
  "按网站设置的单价估算：{prices}。": {
    tw: "按網站設定的單價估算：{prices}。",
    en: "Estimated at the prices the website has set: {prices}.",
  },
  "{name} 每百万 token 输入 {input}、输出 {output}": {
    tw: "{name} 每百萬 token 輸入 {input}、輸出 {output}",
    en: "{name}: input {input}, output {output} per million tokens",
  },
  "；": { tw: "；", en: "; " },
  "{models} 没有价格，只算了 token。": {
    tw: "{models} 沒有價格，只算了 token。",
    en: "{models} have no price; only tokens are counted.",
  },
  "、": { tw: "、", en: ", " },
  "实际账单以 Azure 为准。": { tw: "實際帳單以 Azure 為準。", en: "Azure's bill is the final word." },
  操作记录: { tw: "操作記錄", en: "Change log" },
  "账单已经发出，收款人仍是 {name}，只换负责人。": {
    tw: "帳單已經發出，收款人仍是 {name}，只換負責人。",
    en: "Bills have already gone out, so the payee stays {name}; only the manager changes.",
  },
  "收款人也一起换成 {label}，结算后成员把钱付给他（{payee}本人和挂在名下的朋友也要付）。": {
    tw: "收款人也一起換成 {label}，結算後成員把錢付給他（{payee}本人和掛在名下的朋友也要付）。",
    en: "The payee also changes to {label}: once billed, members pay them ({payee} and the friends under them pay too).",
  },
  "{label} 还没填好收款设置，填好之前这场不能结算。": {
    tw: "{label} 還沒填好收款設定，填好之前這場不能結算。",
    en: "{label} hasn't finished their payment settings; this event can't be billed until they do.",
  },
  "把这场活动转给 {label}？\n\n{money}": {
    tw: "把這場活動轉給 {label}？\n\n{money}",
    en: "Hand this event over to {label}?\n\n{money}",
  },
  "负责人：{manager} · 收款人：{payee}": {
    tw: "負責人：{manager} · 收款人：{payee}",
    en: "Manager: {manager} · Payee: {payee}",
  },
  转给: { tw: "轉給", en: "Hand over to" },
  选择一位组织者或群主: { tw: "選擇一位組織者或群主", en: "Choose an organizer or the owner" },
  "已经结算：只换负责人，钱仍然付给原来的收款人，直到收齐。": {
    tw: "已經結算：只換負責人，錢仍然付給原來的收款人，直到收齊。",
    en: "Already billed: only the manager changes; payments still go to the original payee until everyone has paid.",
  },
  "还没结算：负责人和收款人一起换。": {
    tw: "還沒結算：負責人和收款人一起換。",
    en: "Not billed yet: the manager and payee change together.",
  },
  转交: { tw: "轉交", en: "Hand over" },
  "最后确认：永久删除 {label} 这次活动？删除后无法恢复。": {
    tw: "最後確認：永久刪除 {label} 這次活動？刪除後無法恢復。",
    en: "Final check: permanently delete {label}? This can't be undone.",
  },
  危险操作: { tw: "危險操作", en: "Danger zone" },
  "比如测试用的活动。只有已收齐归档或已取消的活动可以删除。删除后不再计入排行榜、成员花费和 Google Sheets 同步。": {
    tw: "比如測試用的活動。只有已收齊歸檔或已取消的活動可以刪除。刪除後不再計入排行榜、成員花費和 Google Sheets 同步。",
    en: "For example, test events. Only archived (fully paid) or cancelled events can be deleted. Once deleted, it no longer counts toward leaderboards, member spending or Google Sheets sync.",
  },
  从数据库永久删除: { tw: "從資料庫永久刪除", en: "Permanently delete from the database" },
  "这次活动的报名名单、账单、付款记录和匹配到的 Venmo 收款都会被一并删除，无法恢复。": {
    tw: "這次活動的報名名單、帳單、付款記錄和匹配到的 Venmo 收款都會被一併刪除，無法恢復。",
    en: "The event's sign-up list, bills, payment records and matched Venmo payments will all be deleted. This can't be undone.",
  },
  永久删除: { tw: "永久刪除", en: "Delete permanently" },
  的朋友: { tw: "的朋友", en: "'s friend " },
  "取消你自己和带的 {n} 个朋友的报名？": {
    tw: "取消你自己和帶的 {n} 個朋友的報名？",
    en: "Cancel your sign-up and your {n} friend(s)?",
  },
  "取消你自己的报名？": { tw: "取消你自己的報名？", en: "Cancel your sign-up?" },
  "✓ {broughtBy} 带你报名，费用由 {broughtBy} 付": {
    tw: "✓ {broughtBy} 帶你報名，費用由 {broughtBy} 付",
    en: "✓ {broughtBy} signed you up; {broughtBy} pays",
  },
  "✓ 你已报名，带 {n} 个朋友（{names}）": {
    tw: "✓ 你已報名，帶 {n} 個朋友（{names}）",
    en: "✓ You're signed up, with {n} friend(s) ({names})",
  },
  "✓ 你已报名": { tw: "✓ 你已報名", en: "✓ You're signed up" },
  "你没有报名，但名单上有你带的 {n} 个朋友": {
    tw: "你沒有報名，但名單上有你帶的 {n} 個朋友",
    en: "You're not signed up, but {n} of your friends are on the list",
  },
  你还没有报名: { tw: "你還沒有報名", en: "You haven't signed up" },
  我的报名: { tw: "我的報名", en: "My sign-up" },
  "场地编号请填 1–{BOOKED_COURT_MAX}": {
    tw: "場地編號請填 1–{BOOKED_COURT_MAX}",
    en: "Court numbers must be 1–{BOOKED_COURT_MAX}",
  },
  预定场地: { tw: "預定場地", en: "Booked courts" },
  "{n} 号": { tw: "{n} 號", en: "Court {n}" },
  "去掉 {n} 号": { tw: "去掉 {n} 號", en: "Remove court {n}" },
  还没有填场地: { tw: "還沒有填場地", en: "No courts yet" },
  添加场地: { tw: "新增場地", en: "Add court" },
  "选择或输入 1–{BOOKED_COURT_MAX}": { tw: "選擇或輸入 1–{BOOKED_COURT_MAX}", en: "Pick or type 1–{BOOKED_COURT_MAX}" },
  选择场地: { tw: "選擇場地", en: "Choose courts" },
  "添加 {n} 号": { tw: "新增 {n} 號", en: "Add court {n}" },
  "最多 {n} 块场地": { tw: "最多 {n} 塊場地", en: "At most {n} courts" },
  保存场地: { tw: "儲存場地", en: "Save courts" },
  重新开放报名: { tw: "重新開放報名", en: "Reopen sign-up" },
  截止日期: { tw: "截止日期", en: "Closing date" },
  截止时间: { tw: "截止時間", en: "Closing time" },
  重新开放: { tw: "重新開放", en: "Reopen" },
  添加人员: { tw: "新增人員", en: "Add people" },
  "场地 {courts}": { tw: "場地 {courts}", en: "Courts {courts}" },
  截止报名: { tw: "截止報名", en: "Close sign-up" },
  请选择: { tw: "請選擇", en: "Choose" },
  这个成员本人也来: { tw: "這個成員本人也來", en: "This member is coming too" },
  挂在他名下的朋友: { tw: "掛在他名下的朋友", en: "Friends under them" },
  "立即截止后，成员不能再报名或修改。之后如有需要可以重新开放。确定吗？": {
    tw: "立即截止後，成員不能再報名或修改。之後如有需要可以重新開放。確定嗎？",
    en: "Once closed, members can't sign up or make changes. You can reopen it later if needed. Close now?",
  },
  立即截止报名: { tw: "立即截止報名", en: "Close sign-up now" },
  "修改会立即显示在活动页和成员页，但不会自动通知任何人，请自己在群里说明。活动代号和已发出的链接不变。确定修改吗？": {
    tw: "修改會立即顯示在活動頁和成員頁，但不會自動通知任何人，請自己在群裡說明。活動代號和已發出的連結不變。確定修改嗎？",
    en: "Changes show on the event and member pages right away, but no one is notified; please tell the group yourself. The event code and links already sent stay the same. Save changes?",
  },
  修改活动: { tw: "修改活動", en: "Edit event" },
  更多: { tw: "更多", en: "More" },
  编辑: { tw: "編輯", en: "Edit" },
  负责人和收款人: { tw: "負責人和收款人", en: "Runs it / gets paid" },
  搜索名字或昵称: { tw: "搜尋名字或暱稱", en: "Search by name or nickname" },
  没有找到成员: { tw: "沒有找到成員", en: "No members found" },
  "在左边选一个活动，或者新建一个": {
    tw: "在左邊選一個活動，或者新建一個",
    en: "Pick an event on the left, or create one",
  },
  在左边选一位成员: { tw: "在左邊選一位成員", en: "Pick a member on the left" },
  在左边选一项设置: { tw: "在左邊選一項設定", en: "Pick a setting on the left" },
  审核邮件没发出: { tw: "審核郵件沒發出", en: "Approval email not sent" },
  "只在场地变更、时间临时调整等紧急情况使用。修改后请在微信群里通知大家。": {
    tw: "只在場地變更、時間臨時調整等緊急情況使用。修改後請在微信群裡通知大家。",
    en: "Only for emergencies such as a venue change or a last-minute time change. Let everyone know in the WeChat group afterwards.",
  },
  导出数据: { tw: "匯出資料", en: "Export data" },
  "金额为美元，时间为{zone}。": {
    tw: "金額為美元，時間為{zone}。",
    en: "Amounts are in US dollars; times are {zone}.",
  },
  "重新生成后，旧脚本立即失效，需要把新脚本粘贴到 Google 表格里。继续吗？": {
    tw: "重新生成後，舊腳本立即失效，需要把新腳本貼上到 Google 表格裡。繼續嗎？",
    en: "After regenerating, the old script stops working right away and the new one needs to be pasted into Google Sheets. Continue?",
  },
  "关闭后，Google 表格将无法再同步（表格里已有的数据保留）。继续吗？": {
    tw: "關閉後，Google 表格將無法再同步（表格裡已有的資料保留）。繼續嗎？",
    en: "After turning it off, Google Sheets can no longer sync (data already in the sheet stays). Continue?",
  },
  "Google 表格同步": { tw: "Google 表格同步", en: "Google Sheets sync" },
  "没有开启。": { tw: "沒有開啟。", en: "Off." },
  "✓ 已开启，上次同步：{fmtInstant}": { tw: "✓ 已開啟，上次同步：{fmtInstant}", en: "✓ On, last synced {fmtInstant}" },
  "已开启，还没有同步过。": { tw: "已開啟，還沒有同步過。", en: "On, not synced yet." },
  "网站密钥换过，需要群主重新生成同步脚本。": {
    tw: "網站金鑰換過，需要群主重新生成同步腳本。",
    en: "The site key changed; the owner needs to regenerate the sync script.",
  },
  "开启、关闭同步和查看脚本只有群主能做。": {
    tw: "開啟、關閉同步和查看腳本只有群主能做。",
    en: "Only the owner can turn sync on or off and see the script.",
  },
  "每天自动把所有数据（活动、报名、结算、付款、成员等）复制一份到你自己的 Google 表格，作为备份和存档。网站不需要你的 Google 账号；表格只读取，不会改动网站的数据。":
    {
      tw: "每天自動把所有資料（活動、報名、結算、付款、成員等）複製一份到你自己的 Google 表格，作為備份和存檔。網站不需要你的 Google 帳號；表格只讀取，不會改動網站的資料。",
      en: "Every day, copies all data (events, sign-ups, settlements, payments, members and more) to your own Google Sheet as a backup and archive. The site never needs your Google account; the sheet only reads and never changes the site's data.",
    },
  开启同步: { tw: "開啟同步", en: "Turn on sync" },
  "网站密钥换过，同步脚本已无法显示。请点下面的「重新生成密钥」，再把新脚本粘贴到 Google 表格里（旧脚本在那之前还能继续同步）。":
    {
      tw: "網站金鑰換過，同步腳本已無法顯示。請點下面的「重新生成金鑰」，再把新腳本貼上到 Google 表格裡（舊腳本在那之前還能繼續同步）。",
      en: 'The site key changed, so the sync script can\'t be shown. Tap "Regenerate key" below and paste the new script into Google Sheets (the old script keeps syncing until then).',
    },
  "✓ 上次同步：{fmtInstant}": { tw: "✓ 上次同步：{fmtInstant}", en: "✓ Last synced {fmtInstant}" },
  "还没有同步过。按下面的步骤设置好后会自动同步。": {
    tw: "還沒有同步過。按下面的步驟設定好後會自動同步。",
    en: "Not synced yet. It syncs automatically once you've followed the steps below.",
  },
  "新建一个 Google 表格（sheets.new）。": {
    tw: "新建一個 Google 表格（sheets.new）。",
    en: "Create a new Google Sheet (sheets.new).",
  },
  "菜单「扩展程序」→「Apps Script」，删掉里面原有的内容。": {
    tw: "選單「擴充功能」→「Apps Script」，刪掉裡面原有的內容。",
    en: 'Menu "Extensions" → "Apps Script", and delete what\'s already there.',
  },
  "复制下面的脚本，粘贴进去，点保存。": {
    tw: "複製下面的腳本，貼上進去，點儲存。",
    en: "Copy the script below, paste it in, and save.",
  },
  "在顶部选择函数 {code}，点「运行」，按提示授权。看到「Google 尚未验证此应用」时，点「高级」→「转到…（不安全）」→「允许」。":
    {
      tw: "在頂部選擇函式 {code}，點「執行」，按提示授權。看到「Google 尚未驗證此應用」時，點「進階」→「轉到…（不安全）」→「允許」。",
      en: 'At the top, choose the function {code}, click "Run" and authorize when asked. When you see "Google hasn\'t verified this app", click "Advanced" → "Go to … (unsafe)" → "Allow".',
    },
  "完成后表格里会出现各个标签页，以后每天凌晨 3 点自动更新。": {
    tw: "完成後表格裡會出現各個標籤頁，以後每天凌晨 3 點自動更新。",
    en: "The sheet then gets its tabs and updates automatically at 3 a.m. every day.",
  },
  复制脚本: { tw: "複製腳本", en: "Copy script" },
  "脚本里含有同步密钥，请不要发给别人。万一泄露，点「重新生成密钥」后粘贴新脚本即可。": {
    tw: "腳本裡含有同步金鑰，請不要發給別人。萬一洩露，點「重新生成金鑰」後貼上新腳本即可。",
    en: 'The script contains the sync key; don\'t send it to anyone. If it leaks, tap "Regenerate key" and paste the new script.',
  },
  重新生成密钥: { tw: "重新生成金鑰", en: "Regenerate key" },
  关闭同步: { tw: "關閉同步", en: "Turn off sync" },
  可选: { tw: "可選", en: "Optional" },
  "Venmo App →「Settings → Notifications」，确认收款（You receive a payment）的{b}是打开的。": {
    tw: "Venmo App →「Settings → Notifications」，確認收款（You receive a payment）的{b}是開啟的。",
    en: 'In the Venmo app → "Settings → Notifications", make sure {b} for "You receive a payment" is on.',
  },
  邮件通知: { tw: "郵件通知", en: "email notifications" },
  "电脑上打开 Gmail →「设置 ⚙ → 查看所有设置 → 转发和 POP/IMAP → 添加转发地址」，填：": {
    tw: "電腦上開啟 Gmail →「設定 ⚙ → 查看所有設定 → 轉寄和 POP/IMAP → 新增轉寄地址」，填：",
    en: 'On a computer, open Gmail → "Settings ⚙ → See all settings → Forwarding and POP/IMAP → Add a forwarding address" and enter:',
  },
  "回到 Gmail，在搜索框输入 {code} → 点搜索框右边的「显示搜索选项」→「创建过滤器」→ 勾选「转发到」并选择上面的地址（建议同时加一个「Venmo」标签，{b}勾删除）→ 创建过滤器。":
    {
      tw: "回到 Gmail，在搜尋框輸入 {code} → 點搜尋框右邊的「顯示搜尋選項」→「建立篩選器」→ 勾選「轉寄到」並選擇上面的地址（建議同時加一個「Venmo」標籤，{b}勾刪除）→ 建立篩選器。",
      en: 'Back in Gmail, type {code} in the search box → click "Show search options" at the right of the search box → "Create filter" → check "Forward it to" and choose the address above (we suggest adding a "Venmo" label too, and {b} check delete) → Create filter.',
    },
  不要: { tw: "不要", en: "don't" },
  "Venmo 通知邮箱不是 Gmail 的话（例如 Outlook），在那个邮箱里设一条规则，把 venmo@venmo.com 发来的邮件自动转发到上面的地址。":
    {
      tw: "Venmo 通知電子郵件不是 Gmail 的話（例如 Outlook），在那個電子郵件裡設一條規則，把 venmo@venmo.com 發來的郵件自動轉發到上面的地址。",
      en: "If your Venmo notification email isn't Gmail (Outlook, for example), set up a rule there that forwards mail from venmo@venmo.com to the address above.",
    },
  "{b}：请朋友用 Venmo 付你 $1（备注随便写，之后退回），过一两分钟刷新本页，看下面的「转发状态」。": {
    tw: "{b}：請朋友用 Venmo 付你 $1（備註隨便寫，之後退回），過一兩分鐘重新整理本頁，看下面的「轉發狀態」。",
    en: '{b}: ask a friend to Venmo you $1 (any note; refund it later), wait a minute or two, refresh this page and check "Forwarding status" below.',
  },
  测试: { tw: "測試", en: "Test" },
  使用指南: { tw: "使用指南", en: "User guide" },
  "一、第一次设置后要做的事": { tw: "一、第一次設定後要做的事", en: "1. To do after first-time setup" },
  "{b}。打开管理页需要「管理链接 + 群主密码」两样。如果是用初始密码登录的，请在「设置 → 账号与安全 → 修改群主密码」里改成你自己的。":
    {
      tw: "{b}。開啟管理頁需要「管理連結 + 群主密碼」兩樣。如果是用初始密碼登入的，請在「設定 → 帳號與安全 → 修改群主密碼」裡改成你自己的。",
      en: '{b}. Opening the admin page takes both the admin link and the owner password. If you signed in with the initial password, change it to your own under "Settings → Account & security → Change owner password".',
    },
  收藏管理链接: { tw: "收藏管理連結", en: "Bookmark the admin link" },
  "{b}（「设置 → 高级设置 → 通知」→ 连接，然后发送测试消息）。所有提醒、账单提醒、收款异常都发到这里{x}；以后忘了管理链接也能在这里找回。":
    {
      tw: "{b}（「設定 → 進階設定 → 通知」→ 連線，然後傳送測試訊息）。所有提醒、帳單提醒、收款異常都發到這裡{x}；以後忘了管理連結也能在這裡找回。",
      en: '{b} ("Settings → Advanced → Notifications" → connect, then send a test message). All reminders, bill reminders and payment problems come here{x}; if you forget the admin link you can get it back here too.',
    },
  "连接 Telegram": { tw: "連線 Telegram", en: "Connect Telegram" },
  "（组织者负责的活动的提醒发给组织者，见第四部分）": {
    tw: "（組織者負責的活動的提醒發給組織者，見第四部分）",
    en: " (reminders for events run by organizers go to the organizers; see part 4)",
  },
  "{b}（「设置 → 收款设置」，保存时要输入群主密码）：Venmo 用户名、Venmo 通知邮箱（Venmo 账户里登记的、收款通知发到的那个邮箱），Zelle 选填。":
    {
      tw: "{b}（「設定 → 收款設定」，儲存時要輸入群主密碼）：Venmo 使用者名稱、Venmo 通知電子郵件（Venmo 帳戶裡登記的、收款通知發到的那個電子郵件），Zelle 選填。",
      en: '{b} ("Settings → Payment settings"; saving asks for the owner password): Venmo username, Venmo notification email (the email on your Venmo account that payment notices go to); Zelle is optional.',
    },
  填写收款设置: { tw: "填寫收款設定", en: "Fill in payment settings" },
  "{b}，让系统自动对账，见下面第二部分。": {
    tw: "{b}，讓系統自動對帳，見下面第二部分。",
    en: "{b} so payments are matched automatically; see part 2 below.",
  },
  "设置 Venmo 邮件转发": { tw: "設定 Venmo 郵件轉發", en: "Set up Venmo email forwarding" },
  "{b}（「设置 → 高级设置」和「设置 → 收款设置」）：截止前几小时提醒、每天几点发账单提醒。": {
    tw: "{b}（「設定 → 進階設定」和「設定 → 收款設定」）：截止前幾小時提醒、每天幾點發帳單提醒。",
    en: '{b} ("Settings → Advanced" and "Settings → Payment settings"): the reminder a few hours before sign-up closes, and what time bill reminders go out each day.',
  },
  检查提醒设置: { tw: "檢查提醒設定", en: "Check reminder settings" },
  "{b}（「设置 → 高级设置 → 导出数据 → Google 表格同步」）：每天把数据备份到你自己的 Google 表格。": {
    tw: "{b}（「設定 → 進階設定 → 匯出資料 → Google 表格同步」）：每天把資料備份到你自己的 Google 表格。",
    en: '{b} ("Settings → Advanced → Export data → Google Sheets sync"): back up the data to your own Google Sheet every day.',
  },
  "{b}（「设置 → 外观和公共页面」）：网站标题和配色。": {
    tw: "{b}（「設定 → 外觀和公共頁面」）：網站標題和配色。",
    en: '{b} ("Settings → Look & public page"): site title and colors.',
  },
  "{b}：把网站首页发到微信群，大家点「登录 / 注册」，用 Google 账号申请（新成员只能用 Google）。在「成员」里通过申请后，对方直接用 Google 登录就能报名。":
    {
      tw: "{b}：把網站首頁發到微信群，大家點「登入 / 註冊」，用 Google 帳號申請（新成員只能用 Google）。在「成員」裡通過申請後，對方直接用 Google 登入就能報名。",
      en: '{b}: post the home page in the WeChat group; people tap "Sign in / Register" and apply with a Google account (new members can only use Google). Once you approve them under "Members", they sign in with Google and can sign up.',
    },
  邀请成员: { tw: "邀請成員", en: "Invite members" },
  "{b}：在「活动」里新建，然后点「复制活动链接」发到群里。": {
    tw: "{b}：在「活動」裡新建，然後點「複製活動連結」發到群裡。",
    en: '{b}: create one under "Events", then tap "Copy event link" and post it in the group.',
  },
  "二、Venmo 收款邮件转发：设置与测试": {
    tw: "二、Venmo 收款郵件轉發：設定與測試",
    en: "2. Venmo payment email forwarding: setup and testing",
  },
  "系统读取 Venmo 发来的收款通知邮件，按备注里的付款编号自动记账。你的邮箱密码系统拿不到，只是用 Gmail 把 Venmo 的邮件转发过来；和羽毛球无关的收款会被忽略，不会保存。":
    {
      tw: "系統讀取 Venmo 發來的收款通知郵件，按備註裡的付款編號自動記帳。你的電子郵件密碼系統拿不到，只是用 Gmail 把 Venmo 的郵件轉發過來；和羽毛球無關的收款會被忽略，不會儲存。",
      en: "The site reads Venmo's payment notification emails and records payments by the payment code in the note. It never gets your email password; Gmail just forwards Venmo's emails. Payments unrelated to badminton are ignored and not saved.",
    },
  "Gmail 会往这个地址发一封确认邮件，系统会把它{b}（需要先连接 Telegram）。把里面的确认码填回 Gmail，或打开里面的确认链接。":
    {
      tw: "Gmail 會往這個地址發一封確認郵件，系統會把它{b}（需要先連線 Telegram）。把裡面的確認碼填回 Gmail，或開啟裡面的確認連結。",
      en: "Gmail sends a confirmation email to this address, and the site {b} (connect Telegram first). Enter the confirmation code back in Gmail, or open the confirmation link in it.",
    },
  "转到你的 Telegram": { tw: "轉到你的 Telegram", en: "forwards it to your Telegram" },
  "转发状态：": { tw: "轉發狀態：", en: "Forwarding status: " },
  "{time} 收到 —— {outcome}": { tw: "{time} 收到 —— {outcome}", en: "{time} received: {outcome}" },
  还没有收到过邮件: { tw: "還沒有收到過郵件", en: "No email received yet" },
  "成员付款时，备注里要带他专属页面上显示的付款编号（例如 xiaoming-jbm20261007-m002），系统才能自动记到他的账上。对不上的会进入「收款 → 待确认」，由你手动关联。":
    {
      tw: "成員付款時，備註裡要帶他專屬頁面上顯示的付款編號（例如 xiaoming-jbm20261007-m002），系統才能自動記到他的帳上。對不上的會進入「收款 → 待確認」，由你手動關聯。",
      en: "When members pay, the note must include the payment code shown on their personal page (e.g. xiaoming-jbm20261007-m002) so it's recorded to them automatically. Anything that doesn't match goes to \"Payments → To confirm\" for you to match by hand.",
    },
  "三、忘记密码或管理链接怎么办": { tw: "三、忘記密碼或管理連結怎麼辦", en: "3. Forgot the password or admin link" },
  "{b}：在 Telegram 里给机器人发送「管理页面」，它会把链接发给你（只回复已连接的那个账号）。没连 Telegram 的话，请网站维护者在 GitHub → Actions → CI → Run workflow，「Use workflow from」选最新的版本标签（v 开头），勾选 reset_admin_link 运行一次（测试环境则选 main），然后打开 {code} {x}":
    {
      tw: "{b}：在 Telegram 裡給機器人傳送「管理頁面」，它會把連結發給你（只回覆已連線的那個帳號）。沒連 Telegram 的話，請網站維護者在 GitHub → Actions → CI → Run workflow，「Use workflow from」選最新的版本標籤（v 開頭），勾選 reset_admin_link 執行一次（測試環境則選 main），然後開啟 {code} {x}",
      en: '{b}: send "admin" to the bot in Telegram and it sends you the link (it only answers the connected account). Without Telegram, ask the site maintainer to go to GitHub → Actions → CI → Run workflow, choose the latest version tag (starting with v) under "Use workflow from", check reset_admin_link and run it once (choose main for the test site), then open {code} {x}',
    },
  忘记管理链接: { tw: "忘記管理連結", en: "Forgot the admin link" },
  "用当前的群主密码重新生成（没在管理页改过密码的话，就是 GitHub 里的 ADMIN_PASSWORD，测试环境是 ADMIN_PASSWORD_STAGING）。":
    {
      tw: "用當前的群主密碼重新生成（沒在管理頁改過密碼的話，就是 GitHub 裡的 ADMIN_PASSWORD，測試環境是 ADMIN_PASSWORD_STAGING）。",
      en: "and create a new one with the current owner password (if it was never changed on the admin page, it's ADMIN_PASSWORD on GitHub, or ADMIN_PASSWORD_STAGING for the test site).",
    },
  "{b}：网站维护者把 GitHub 仓库里的 ADMIN_PASSWORD 改成一个新密码，然后在 Actions → CI → Run workflow 运行一次（「Use workflow from」选最新的版本标签，v 开头）。部署完成后用新密码登录，再到这里改成你自己的密码。所有设备会被退出登录。":
    {
      tw: "{b}：網站維護者把 GitHub 倉庫裡的 ADMIN_PASSWORD 改成一個新密碼，然後在 Actions → CI → Run workflow 執行一次（「Use workflow from」選最新的版本標籤，v 開頭）。部署完成後用新密碼登入，再到這裡改成你自己的密碼。所有裝置會被退出登入。",
      en: '{b}: the site maintainer changes ADMIN_PASSWORD in the GitHub repository to a new password, then runs Actions → CI → Run workflow once (choose the latest version tag, starting with v, under "Use workflow from"). After the deploy, sign in with the new password, then change it to your own here. All devices are signed out.',
    },
  忘记密码: { tw: "忘記密碼", en: "Forgot the password" },
  "{b}：用管理链接打开，输入密码即可；每台设备记住登录 30 天。": {
    tw: "{b}：用管理連結開啟，輸入密碼即可；每臺裝置記住登入 30 天。",
    en: "{b}: open the admin link and enter the password; each device stays signed in for 30 days.",
  },
  换一部手机: { tw: "換一部手機", en: "New phone" },
  "{b}：用「设置 → 账号与安全」里的「清空所有数据」重置网站，新群主用群主密码在 {code} 做初次设置，再按本指南走一遍。":
    {
      tw: "{b}：用「設定 → 帳號與安全」裡的「清空所有資料」重置網站，新群主用群主密碼在 {code} 做初次設定，再按本指南走一遍。",
      en: '{b}: reset the site with "Clear all data" under "Settings → Account & security"; the new owner then does first-time setup at {code} with the owner password and goes through this guide again.',
    },
  交接给新的群主: { tw: "交接給新的群主", en: "Handing over to a new owner" },
  "四、组织者": { tw: "四、組織者", en: "4. Organizers" },
  "{b}：在「成员」里点对方的「设为组织者」。对方要是正常状态的成员，并且已经关联了 Google 账号（组织者只能用 Google 账号进入管理页）。系统会发邮件告诉他；邮件服务没配置时页面会提示，你要自己告诉他。":
    {
      tw: "{b}：在「成員」裡點對方的「設為組織者」。對方要是正常狀態的成員，並且已經關聯了 Google 帳號（組織者只能用 Google 帳號進入管理頁）。系統會發郵件告訴他；郵件服務沒設定時頁面會提示，你要自己告訴他。",
      en: '{b}: tap "Make organizer" on their row under "Members". They must be an active member with a linked Google account (organizers can only reach the admin page with Google). We email them; if email isn\'t set up, the page tells you and you let them know yourself.',
    },
  任命: { tw: "任命", en: "Appointing" },
  "{b}（他的「设置」里有「给组织者的说明」）：填自己的收款设置（Venmo 用户名和通知邮箱，不填不能结算）、在自己的 Gmail 里设同样的 Venmo 邮件转发{x}。成员页最上面的「组织者」区块显示每个人做好了没有。":
    {
      tw: "{b}（他的「設定」裡有「給組織者的說明」）：填自己的收款設定（Venmo 使用者名稱和通知電子郵件，不填不能結算）、在自己的 Gmail 裡設同樣的 Venmo 郵件轉發{x}。成員頁最上面的「組織者」區塊顯示每個人做好了沒有。",
      en: '{b} (their "Settings" has "Notes for organizers"): fill in their own payment settings (Venmo username and notification email; they can\'t bill without them) and set up the same Venmo email forwarding in their own Gmail{x}. The "Organizers" box at the top of the members page shows who has finished.',
    },
  他要做的事: { tw: "他要做的事", en: "What they need to do" },
  "、连接自己的 Telegram": { tw: "、連線自己的 Telegram", en: ", and connect their own Telegram" },
  "{b}：他发起的活动（以及结算前转交给他的），成员把钱付到他的 Venmo，他自己的账单自动算已付；你去打他的球也要付钱给他。":
    {
      tw: "{b}：他發起的活動（以及結算前轉交給他的），成員把錢付到他的 Venmo，他自己的帳單自動算已付；你去打他的球也要付錢給他。",
      en: "{b}: for events they create (and ones handed to them before billing), members pay their Venmo, and their own bill counts as paid automatically. If you play at their event, you pay them too.",
    },
  钱进谁的账户: { tw: "錢進誰的帳戶", en: "Whose account the money goes to" },
  "{b}：他的活动的提醒发给他；他没连 Telegram 时改发给你，消息开头写明原因。你另外收到三条抄送：发起、结算完成、收齐。":
    {
      tw: "{b}：他的活動的提醒發給他；他沒連 Telegram 時改發給你，訊息開頭寫明原因。你另外收到三條抄送：發起、結算完成、收齊。",
      en: "{b}: reminders for their events go to them; if they haven't connected Telegram, they go to you, with the reason at the top. You also get three copies: created, finalized and fully paid.",
    },
  通知: { tw: "通知", en: "Notifications" },
  "{b}：只能管理自己负责的活动和进了自己账户的收款；「成员」和待审核申请只读，看不到成员的专属链接。你能看到、也能修改他的活动，每场的「操作记录」里写着谁改了什么。":
    {
      tw: "{b}：只能管理自己負責的活動和進了自己帳戶的收款；「成員」和待審核申請只讀，看不到成員的專屬連結。你能看到、也能修改他的活動，每場的「操作記錄」裡寫著誰改了什麼。",
      en: '{b}: they can only manage events they run and payments into their own account; "Members" and applications are read-only, without members\' personal links. You can see and change their events; each event\'s "Change log" says who changed what.',
    },
  他能看到什么: { tw: "他能看到什麼", en: "What they can see" },
  "{b}：活动页的「转交」把活动交给另一位组织者或你自己；成员页的「撤销组织者」会先列出受影响的活动：还没结算的转给你，已经在收款的由你接手管理，钱继续付到他的账户直到收齐。":
    {
      tw: "{b}：活動頁的「轉交」把活動交給另一位組織者或你自己；成員頁的「撤銷組織者」會先列出受影響的活動：還沒結算的轉給你，已經在收款的由你接手管理，錢繼續付到他的帳戶直到收齊。",
      en: '{b}: "Hand over" on the event page gives the event to another organizer or to you. "Remove organizer" on the members page first lists the affected events: unbilled ones move to you; ones already collecting are managed by you, with payments still going to their account until everyone has paid.',
    },
  转交和撤销: { tw: "轉交和撤銷", en: "Handing over and removing" },
  "五、管理员": { tw: "五、管理員", en: "5. Admins" },
  "{b}：在「成员」里点「设为管理员」（组织者那一行是「升为管理员」，他原来的活动、收款设置和 Telegram 都保留）。条件和组织者一样：正常状态、已关联 Google。只有你能任命、降为组织者或撤销管理员。":
    {
      tw: "{b}：在「成員」裡點「設為管理員」（組織者那一行是「升為管理員」，他原來的活動、收款設定和 Telegram 都保留）。條件和組織者一樣：正常狀態、已關聯 Google。只有你能任命、降為組織者或撤銷管理員。",
      en: '{b}: tap "Make admin" under "Members" (on an organizer\'s row it\'s "Promote to admin"; their events, payment settings and Telegram stay). Same conditions as organizers: active, with Google linked. Only you can appoint admins, change them to organizers or remove them.',
    },
  "{b}：和你一样管理整个群：审核申请、管理成员、任命和撤销组织者、管理和转交所有活动、确认所有收款、修改群设置、导出数据、查看表格同步状态。他也能发起自己的活动，钱进他自己的 Venmo，和组织者一样要填收款设置、设 Gmail 转发。":
    {
      tw: "{b}：和你一樣管理整個群：審核申請、管理成員、任命和撤銷組織者、管理和轉交所有活動、確認所有收款、修改群設定、匯出資料、查看表格同步狀態。他也能發起自己的活動，錢進他自己的 Venmo，和組織者一樣要填收款設定、設 Gmail 轉發。",
      en: "{b}: run the whole group like you: review applications, manage members, appoint and remove organizers, manage and hand over all events, confirm all payments, change group settings, export data and check the sheet sync. They can also create their own events, with money going to their own Venmo; like organizers, they fill in payment settings and set up Gmail forwarding.",
    },
  他能做什么: { tw: "他能做什麼", en: "What they can do" },
  "{b}：任命和撤销管理员、群主密码和管理链接、备份密钥、清空数据、你自己的 Google 绑定和收款设置、表格同步的开关和脚本、付款诊断、永久删除活动和收款、删除成员。管理员也不能动你和其他管理员的成员记录（链接、停用）。":
    {
      tw: "{b}：任命和撤銷管理員、群主密碼和管理連結、備份金鑰、清空資料、你自己的 Google 綁定和收款設定、表格同步的開關和腳本、付款診斷、永久刪除活動和收款、刪除成員。管理員也不能動你和其他管理員的成員記錄（連結、停用）。",
      en: "{b}: appointing and removing admins, the owner password and admin link, backing up the key, clearing all data, your own Google link and payment settings, turning sheet sync on or off and its script, payment diagnostics, permanently deleting events and payments, and deleting members. Admins also can't touch your or other admins' member records (links, deactivating).",
    },
  只有你能做: { tw: "只有你能做", en: "Only you can" },
  "{b}：新成员申请发给你和每位连了 Telegram 的管理员；他的活动的发起、结算完成、收齐抄送给你。别人把你收款的活动转走时你会收到通知。":
    {
      tw: "{b}：新成員申請發給你和每位連了 Telegram 的管理員；他的活動的發起、結算完成、收齊抄送給你。別人把你收款的活動轉走時你會收到通知。",
      en: "{b}: new applications go to you and every admin with Telegram connected; you get copies when their events are created, finalized and fully paid. You're notified when someone hands over an event you collect for.",
    },
  "{b}：「设置 › 高级设置 › 群操作记录」写着谁通过了申请、停用了谁、任命了谁、改了什么设置、导出了什么。": {
    tw: "{b}：「設定 › 進階設定 › 群操作記錄」寫著誰通過了申請、停用了誰、任命了誰、改了什麼設定、匯出了什麼。",
    en: '{b}: "Settings › Advanced › Group activity log" shows who approved applications, deactivated or appointed whom, changed which settings, and exported what.',
  },
  给管理员的说明: { tw: "給管理員的說明", en: "Notes for admins" },
  给组织者的说明: { tw: "給組織者的說明", en: "Notes for organizers" },
  "一、开始前要做的事": { tw: "一、開始前要做的事", en: "1. Before you start" },
  "{b}（「设置 › 收款设置」）：要收场地费才需要。填 Venmo 用户名和通知邮箱，Zelle 选填，成员把钱付到这里。不填也能办不收款的活动。":
    {
      tw: "{b}（「設定 › 收款設定」）：要收場地費才需要。填 Venmo 使用者名稱和通知電子郵件，Zelle 選填，成員把錢付到這裡。不填也能辦不收款的活動。",
      en: '{b} ("Settings › Payment settings"): only needed to collect court fees. Enter your Venmo username and notification email (Zelle optional); members pay you there. Without it you can still run events with no fees.',
    },
  "{b}（上面的「我的收款设置」）：要收场地费才需要。填 Venmo 用户名和通知邮箱，Zelle 选填，成员把钱付到这里。不填也能办不收款的活动。":
    {
      tw: "{b}（上面的「我的收款設定」）：要收場地費才需要。填 Venmo 使用者名稱和通知電子郵件，Zelle 選填，成員把錢付到這裡。不填也能辦不收款的活動。",
      en: '{b} ("My payment settings" above): only needed to collect court fees. Enter your Venmo username and notification email (Zelle optional); members pay you there. Without it you can still run events with no fees.',
    },
  填好收款设置: { tw: "填好收款設定", en: "Fill in payment settings" },
  "{b}（「设置 › 收款设置」里的步骤）：要收场地费才需要，设好后付款自动记账，第一封收款邮件到了会显示「已生效」。": {
    tw: "{b}（「設定 › 收款設定」裡的步驟）：要收場地費才需要，設好後付款自動記帳，第一封收款郵件到了會顯示「已生效」。",
    en: '{b} (the steps in "Settings › Payment settings"): only needed to collect court fees. Once set up, payments are recorded automatically; when the first payment email arrives it shows "Forwarding works".',
  },
  "{b}（上面「Venmo 邮件转发」的步骤）：要收场地费才需要，设好后付款自动记账，第一封收款邮件到了会显示「已生效」。": {
    tw: "{b}（上面「Venmo 郵件轉發」的步驟）：要收場地費才需要，設好後付款自動記帳，第一封收款郵件到了會顯示「已生效」。",
    en: '{b} (the "Venmo email forwarding" steps above): only needed to collect court fees. Once set up, payments are recorded automatically; when the first payment email arrives it shows "Forwarding works".',
  },
  "{b}（「设置 › 高级设置」）：你的活动的提醒和新成员申请发给你。": {
    tw: "{b}（「設定 › 進階設定」）：你的活動的提醒和新成員申請發給你。",
    en: '{b} ("Settings › Advanced"): reminders for your events and new member applications come to you.',
  },
  "{b}（上面的「我的 Telegram」）：你的活动的提醒发给你；没连接时发给群主。": {
    tw: "{b}（上面的「我的 Telegram」）：你的活動的提醒發給你；沒連線時發給群主。",
    en: '{b} ("My Telegram" above): reminders for your events come to you; if you\'re not connected, they go to the owner.',
  },
  "连接你的 Telegram": { tw: "連線你的 Telegram", en: "Connect your Telegram" },
  "二、怎么组织一场活动": { tw: "二、怎麼組織一場活動", en: "2. How to run an event" },
  "{b}：「活动 › ＋ 新建活动」，你就是这场的负责人和收款人；建好后「复制活动链接」发到群里。": {
    tw: "{b}：「活動 › ＋ 新建活動」，你就是這場的負責人和收款人；建好後「複製活動連結」發到群裡。",
    en: '{b}: "Events › ＋ New event"; you\'re its manager and payee. Then tap "Copy event link" and post it in the group.',
  },
  新建: { tw: "新建", en: "Create" },
  "{b}：「需要收款 + 自动对账」关掉的话，每人到场自付，活动结束 1 小时后自动结束，不用结算；「排队系统」打开球场排队；「报名截止时间」关掉的话，活动结束前一直能报名。{x}":
    {
      tw: "{b}：「需要收款 + 自動對帳」關掉的話，每人到場自付，活動結束 1 小時後自動結束，不用結算；「排隊系統」打開球場排隊；「報名截止時間」關掉的話，活動結束前一直能報名。{x}",
      en: '{b}: with "Collect fees" off, everyone pays at the venue and the event ends by itself 1 hour after it finishes, with no billing. "Court queue" turns on court queuing. With "Sign-up deadline" off, people can sign up until the event ends. {x}',
    },
  三个开关: { tw: "三個開關", en: "Three switches" },
  "已经开始的活动也能补建，建好就是截止状态，不发通知。": {
    tw: "已經開始的活動也能補建，建好就是截止狀態，不發通知。",
    en: "You can also add an event that has already started; it's created closed, with no notifications.",
  },
  "{b}：「预定场地」填上场号，报名的人都能看到，开始前 10 分钟会收到提醒。成员报名时可以选几点到、几点走，名单上有每 15 分钟的人数图。":
    {
      tw: "{b}：「預定場地」填上場號，報名的人都能看到，開始前 10 分鐘會收到提醒。成員報名時可以選幾點到、幾點走，名單上有每 15 分鐘的人數圖。",
      en: '{b}: enter the court numbers under "Booked courts"; everyone signed up sees them and gets a reminder 10 minutes before the start. Members can pick when they arrive and leave when signing up, and the list shows a chart of how many are there every 15 minutes.',
    },
  活动当天: { tw: "活動當天", en: "On the day" },
  "{b}：大家在「球馆账号」里加账号，在球场上登记在打或排队；空着的账号太多时会提醒你。{x}": {
    tw: "{b}：大家在「球館帳號」裡加帳號，在球場上登記在打或排隊；空著的帳號太多時會提醒你。{x}",
    en: '{b}: everyone adds accounts under "Venue accounts" and marks courts as playing or queued; you get an alert when too many accounts sit idle. {x}',
  },
  球场排队: { tw: "球場排隊", en: "Court queue" },
  "提醒比例在「设置 › 高级设置 › 球场排队」；你还能批量删除球场、清空账号。": {
    tw: "提醒比例在「設定 › 進階設定 › 球場排隊」；你還能批次刪除球場、清空帳號。",
    en: 'Set the alert level in "Settings › Advanced › Court queue". You can also delete courts in bulk and remove all accounts.',
  },
  "{b}：活动结束后填场地费和用球数，预览后点「结算费用」，成员就能看到账单付钱给你。没结算前每 30 分钟提醒一次，超过结算期限（{x}默认 48 小时）自动归档，不再收费。":
    {
      tw: "{b}：活動結束後填場地費和用球數，預覽後點「結算費用」，成員就能看到帳單付錢給你。沒結算前每 30 分鐘提醒一次，超過結算期限（{x}預設 48 小時）自動歸檔，不再收費。",
      en: "{b}: after the event, enter the court fee and shuttlecocks used, preview and tap Finalize; members then see their bills and pay you. Until then you're reminded every 30 minutes; past the settlement deadline ({x}48 hours by default) the event is archived with no charge.",
    },
  "「设置 › 收款设置」，": { tw: "「設定 › 收款設定」，", en: '"Settings › Payment settings", ' },
  "{b}：没自动对上的 Venmo 付款在「收款 › 待确认」里关联到账单；Zelle 和现金在账单里手动标记已付。全部付清后自动归档。":
    {
      tw: "{b}：沒自動對上的 Venmo 付款在「收款 › 待確認」裡關聯到帳單；Zelle 和現金在帳單裡手動標記已付。全部付清後自動歸檔。",
      en: '{b}: match Venmo payments that weren\'t matched automatically to a bill under "Payments › To confirm"; mark Zelle and cash as paid by hand in the bills. Once everyone has paid, the event is archived automatically.',
    },
  "三、管理整个群": { tw: "三、管理整個群", en: "3. Running the group" },
  "三、你能看到什么": { tw: "三、你能看到什麼", en: "3. What you can see" },
  "和群主一样：审核申请、管理成员、任命组织者、管理和转交所有活动、确认所有收款、修改群设置、导出数据。": {
    tw: "和群主一樣：審核申請、管理成員、任命組織者、管理和轉交所有活動、確認所有收款、修改群設定、匯出資料。",
    en: "Like the owner: review applications, manage members, appoint organizers, manage and hand over all events, confirm all payments, change group settings and export data.",
  },
  "{b}：在「设置 › 入群和报名」里打开，新成员申请后直接入群，每天有人数上限。": {
    tw: "{b}：在「設定 › 入群和報名」裡打開，新成員申請後直接入群，每天有人數上限。",
    en: '{b}: turn it on in "Settings › Joining & sign-ups"; new applicants join straight away, up to a daily limit.',
  },
  "{b}：任命管理员、密码和密钥、清空数据、永久删除，以及修改群主和管理员的成员记录。": {
    tw: "{b}：任命管理員、密碼和金鑰、清空資料、永久刪除，以及修改群主和管理員的成員記錄。",
    en: "{b}: appointing admins, passwords and keys, clearing all data, permanent deletes, and changing the owner's and admins' member records.",
  },
  只有群主能做: { tw: "只有群主能做", en: "Only the owner can" },
  "群主和管理员能看到并修改你的活动；群主会收到发起、结算完成、收齐三条抄送。你看不到别人的活动和收款，「成员」和待审核申请只能看。":
    {
      tw: "群主和管理員能看到並修改你的活動；群主會收到發起、結算完成、收齊三條抄送。你看不到別人的活動和收款，「成員」和待審核申請只能看。",
      en: "The owner and admins can see and change your events; the owner gets three copies: created, finalized and fully paid. You can't see other people's events or payments; \"Members\" and applications are view-only.",
    },
  "不想再当管理员时，点下面的「不再当管理员」，弹窗会先列出你的活动会怎么处理。": {
    tw: "不想再當管理員時，點下面的「不再當管理員」，彈窗會先列出你的活動會怎麼處理。",
    en: 'To stop being an admin, tap "Step down as admin" below; it first lists what happens to your events.',
  },
  "不想再当组织者时，点下面的「不再当组织者」，弹窗会先列出你的活动会怎么处理。": {
    tw: "不想再當組織者時，點下面的「不再當組織者」，彈窗會先列出你的活動會怎麼處理。",
    en: 'To stop being an organizer, tap "Step down as organizer" below; it first lists what happens to your events.',
  },
  "Venmo 收款邮件自动对账：编号和名字对上的自动记到这个人的账上：付够了标记已付，不够的显示「部分付款」等补付，多付的列在「需要退款」里；备注里没有本群付款编号的收款直接忽略，不会出现在这里。":
    {
      tw: "Venmo 收款郵件自動對帳：編號和名字對上的自動記到這個人的帳上：付夠了標記已付，不夠的顯示「部分付款」等補付，多付的列在「需要退款」裡；備註裡沒有本群付款編號的收款直接忽略，不會出現在這裡。",
      en: 'Venmo payment emails are matched automatically: when the code and name match, the payment goes to that person\'s bill. Paid in full is marked paid, short shows "Part paid" until topped up, and overpaid is listed under "Refunds due". Payments without this group\'s payment code in the note are ignored and don\'t show here.',
    },
  "已忽略 ({n})": { tw: "已忽略 ({n})", en: "Ignored ({n})" },
  "忽略错了可以移回待确认，再关联到账单；不需要的可以删除。": {
    tw: "忽略錯了可以移回待確認，再關聯到帳單；不需要的可以刪除。",
    en: "If ignored by mistake, move it back to To confirm and match it to a bill; delete the ones you don't need.",
  },
  最近关联的: { tw: "最近關聯的", en: "Recently matched" },
  "已关联到 {x}（{x2}）": { tw: "已關聯到 {x}（{x2}）", en: "Matched to {x} ({x2})" },
  "（未知付款人）": { tw: "（未知付款人）", en: "(unknown payer)" },
  " · 交易 {txnId}": { tw: " · 交易 {txnId}", en: " · transaction {txnId}" },
  " · 进了 {payee} 的账户": { tw: " · 進了 {payee} 的帳戶", en: " · paid into {payee}'s account" },
  待确认: { tw: "待確認", en: "To confirm" },
  没有需要确认的付款: { tw: "沒有需要確認的付款", en: "No payments to confirm" },
  未付清: { tw: "未付清", en: "Not fully paid" },
  "已付清（多付的钱列入需要退款）": {
    tw: "已付清（多付的錢列入需要退款）",
    en: "Paid (the extra goes to refunds due)",
  },
  "这笔已经付清，多出的钱会列入「需要退款」。": {
    tw: "這筆已經付清，多出的錢會列入「需要退款」。",
    en: 'This bill is already paid; the extra will be listed under "Refunds due".',
  },
  "多出的钱会列入「需要退款」。": {
    tw: "多出的錢會列入「需要退款」。",
    en: 'The extra will be listed under "Refunds due".',
  },
  "把这笔{amount}算作 {memberName}（{eventLabel}）的付款？{what}": {
    tw: "把這筆{amount}算作 {memberName}（{eventLabel}）的付款？{what}",
    en: "Count this {amount} as {memberName}'s payment ({eventLabel})?{what}",
  },
  "忽略这笔收款？之后不会再提醒；忽略错了可以在「已忽略」里移回待确认。": {
    tw: "忽略這筆收款？之後不會再提醒；忽略錯了可以在「已忽略」裡移回待確認。",
    en: 'Ignore this payment? You won\'t be reminded again; if it was a mistake, move it back to To confirm from "Ignored".',
  },
  "关联到谁的应付款…": { tw: "關聯到誰的應付款…", en: "Match to whose bill…" },
  "还差 {dollars}": { tw: "還差 {dollars}", en: "{dollars} still due" },
  "已付 {paid}（应付 {due}，已多付）": {
    tw: "已付 {paid}（應付 {due}，已多付）",
    en: "Paid {paid} (owed {due}, overpaid)",
  },
  "已付 {paid}": { tw: "已付 {paid}", en: "Paid {paid}" },
  关联: { tw: "關聯", en: "Match" },
  忽略: { tw: "忽略", en: "Ignore" },
  移回待确认: { tw: "移回待確認", en: "Move back to To confirm" },
  未知付款人: { tw: "未知付款人", en: "Unknown payer" },
  "恢复 {what} 这笔收款？它会回到原来的列表。": {
    tw: "恢復 {what} 這筆收款？它會回到原來的列表。",
    en: "Restore the payment {what}? It goes back to its original list.",
  },
  "永久删除 {what} 这笔收款？删除后无法恢复。": {
    tw: "永久刪除 {what} 這筆收款？刪除後無法恢復。",
    en: "Permanently delete the payment {what}? This can't be undone.",
  },
  "永久删除「已删除」里的全部 {n} 笔收款？删除后无法恢复。": {
    tw: "永久刪除「已刪除」裡的全部 {n} 筆收款？刪除後無法恢復。",
    en: 'Permanently delete all {n} payment(s) in "Deleted"? This can\'t be undone.',
  },
  "已删除 ({n})": { tw: "已刪除 ({n})", en: "Deleted ({n})" },
  "删除的收款保留 {n} 天，之后自动永久删除。": {
    tw: "刪除的收款保留 {n} 天，之後自動永久刪除。",
    en: "Deleted payments are kept for {n} days, then deleted permanently.",
  },
  "{n} 天后永久删除": { tw: "{n} 天后永久刪除", en: "Deleted permanently in {n} days" },
  清空: { tw: "清空", en: "Empty" },
  "永久删除全部 {x} 笔": { tw: "永久刪除全部 {x} 筆", en: "Permanently delete all {x}" },
  "已经把 {dollars} 退给 {memberName} 了？": {
    tw: "已經把 {dollars} 退給 {memberName} 了？",
    en: "Have you refunded {dollars} to {memberName}?",
  },
  "需要退款 ({n})": { tw: "需要退款 ({n})", en: "Refunds due ({n})" },
  需退: { tw: "需退", en: "is owed" },
  "{event} · 应付 {due} · 共收到 {paid}": {
    tw: "{event} · 應付 {due} · 共收到 {paid}",
    en: "{event} · owed {due} · received {paid}",
  },
  已退款: { tw: "已退款", en: "Refunded" },
  退款: { tw: "退款", en: "Refund" },
  手动标记: { tw: "手動標記", en: "Marked by hand" },
  " · 钱在 {elsewhere} 的账户": { tw: " · 錢在 {elsewhere} 的帳戶", en: " · money is in {elsewhere}'s account" },
  "处理中（若一直未完成，处理可能中断）": {
    tw: "處理中（若一直未完成，處理可能中斷）",
    en: "Processing (if it never finishes, processing may have stopped)",
  },
  处理异常: { tw: "處理異常", en: "Processing error" },
  邮件过大: { tw: "郵件過大", en: "Email too large" },
  不是收款通知: { tw: "不是收款通知", en: "Not a payment notice" },
  签名验证失败: { tw: "簽名驗證失敗", en: "Signature check failed" },
  收款字段解析失败: { tw: "收款欄位解析失敗", en: "Couldn't read the payment fields" },
  收款账户不匹配: { tw: "收款帳戶不匹配", en: "Wrong receiving account" },
  重复交易: { tw: "重複交易", en: "Duplicate transaction" },
  已忽略: { tw: "已忽略", en: "Ignored" },
  "多付，需要退款": { tw: "多付，需要退款", en: "Overpaid, refund due" },
  未通过: { tw: "未通過", en: "Failed" },
  需留意: { tw: "需留意", en: "Check" },
  付款记录诊断: { tw: "付款記錄診斷", en: "Payment diagnostics" },
  "默认关闭。开启后记录新收到的 Venmo 邮件处理步骤，包括忽略和失败的邮件。记录最多保留 14 天，关闭后也会自动清理。不会保存完整邮件正文。":
    {
      tw: "預設關閉。開啟後記錄新收到的 Venmo 郵件處理步驟，包括忽略和失敗的郵件。記錄最多保留 14 天，關閉後也會自動清理。不會儲存完整郵件正文。",
      en: "Off by default. When on, it records how each new Venmo email is processed, including ignored and failed ones. Records are kept for at most 14 days and are cleared when turned off. Full email bodies are never saved.",
    },
  开启付款记录诊断: { tw: "開啟付款記錄診斷", en: "Turn on payment diagnostics" },
  "仅群主可查看。诊断记录本身不代表付款已入账，请查看记录里的入账步骤。": {
    tw: "僅群主可查看。診斷記錄本身不代表付款已入帳，請查看記錄裡的入帳步驟。",
    en: "Only the owner can see this. A record doesn't mean the payment was recorded; check the recording step in it.",
  },
  刷新诊断: { tw: "重新整理診斷", en: "Refresh" },
  返回最新记录: { tw: "返回最新記錄", en: "Back to latest" },
  "暂未收到新的 Venmo 邮件": { tw: "暫未收到新的 Venmo 郵件", en: "No new Venmo emails yet" },
  "暂无记录，开启后开始记录新邮件": {
    tw: "暫無記錄，開啟後開始記錄新郵件",
    en: "Nothing recorded; new emails are recorded once it's on",
  },
  查看更早记录: { tw: "查看更早記錄", en: "Show older records" },
  "停在：{x}{x2}": { tw: "停在：{x}{x2}", en: "Stopped at: {x}{x2}" },
  "标题：{subject}": { tw: "標題：{subject}", en: "Subject: {subject}" },
  "（空）": { tw: "（空）", en: "(empty)" },
  "实际：{value}": { tw: "實際：{value}", en: "Actual: {value}" },
  "期望：{value}": { tw: "期望：{value}", en: "Expected: {value}" },
  "只显示已执行的步骤；提前结束后，后续步骤不会执行。签名失败或未完成验证的邮件内容不可信。": {
    tw: "只顯示已執行的步驟；提前結束後，後續步驟不會執行。簽名失敗或未完成驗證的郵件內容不可信。",
    en: "Only steps that ran are shown; after an early stop, later steps don't run. Don't trust the content of emails that failed or didn't finish the signature check.",
  },
  两次输入的新密码不一致: { tw: "兩次輸入的新密碼不一致", en: "The two new passwords don't match" },
  "重新生成后，当前管理链接立即失效。继续吗？": {
    tw: "重新生成後，當前管理連結立即失效。繼續嗎？",
    en: "After regenerating, the current admin link stops working right away. Continue?",
  },
  活动详情: { tw: "活動詳情", en: "Event" },
  外观和公共页面: { tw: "外觀和公共頁面", en: "Look & public page" },
  标签颜色和公共页面: { tw: "標籤顏色和公共頁面", en: "Tag color & public page" },
  入群和报名: { tw: "入群和報名", en: "Joining & sign-ups" },
  入群要审核: { tw: "入群要審核", en: "Joining needs approval" },
  高级设置: { tw: "進階設定", en: "Advanced" },
  小工具: { tw: "小工具", en: "Tools" },
  "球场图 · 抽奖": { tw: "球場圖 · 抽獎", en: "Court map · Lucky draw" },
  账号与安全: { tw: "帳號與安全", en: "Account & security" },
  版本和更新记录: { tw: "版本和更新記錄", en: "Version & release notes" },
  当前版本: { tw: "目前版本", en: "Current version" },
  当前: { tw: "目前", en: "Current" },
  未知: { tw: "未知", en: "Unknown" },
  "{date}发布": { tw: "{date}發布", en: "Released {date}" },
  更新记录: { tw: "更新記錄", en: "Release notes" },
  "还没有正式版的更新记录。": { tw: "還沒有正式版的更新記錄。", en: "No release notes yet." },
  "这次没有大家能看到的变化，只是内部改进。": {
    tw: "這次沒有大家看得到的變化，只是內部改進。",
    en: "Nothing you can see changed; only behind-the-scenes improvements.",
  },
  "这次没有记下改动。": { tw: "這次沒有記下改動。", en: "No changes were recorded for this one." },
  收款账户: { tw: "收款帳戶", en: "Payment accounts" },
  "🔒 修改收款账户（需要群主密码）": {
    tw: "🔒 修改收款帳戶（需要群主密碼）",
    en: "🔒 Change payment accounts (owner password needed)",
  },
  账单提醒: { tw: "帳單提醒", en: "Bill reminders" },
  "每天把数据备份到你自己的 Google 表格": {
    tw: "每天把資料備份到你自己的 Google 表格",
    en: "Back up the data to your own Google Sheet every day",
  },
  "修改后所有设备都会退出登录。": { tw: "修改後所有裝置都會登出。", en: "Changing it signs out every device." },
  忘记当前密码: { tw: "忘記目前密碼", en: "Forgot the current password" },
  重设群主密码: { tw: "重設群主密碼", en: "Reset owner password" },
  "我们会把验证码发到你登录用的邮箱，用它设一个新密码。": {
    tw: "我們會把驗證碼寄到你登入用的信箱，用它設一個新密碼。",
    en: "We'll email a code to the address you sign in with. Use it to set a new password.",
  },
  "验证码已发到 {email}，15 分钟内有效。没收到的话看一下垃圾邮件。": {
    tw: "驗證碼已寄到 {email}，15 分鐘內有效。沒收到的話看一下垃圾郵件。",
    en: "A code was sent to {email}. It's good for 15 minutes. If you don't see it, check your spam folder.",
  },
  验证码: { tw: "驗證碼", en: "Code" },
  发送验证码: { tw: "發送驗證碼", en: "Send code" },
  重新发送验证码: { tw: "重新發送驗證碼", en: "Send a new code" },
  修改群主密码: { tw: "修改群主密碼", en: "Change owner password" },
  当前密码: { tw: "當前密碼", en: "Current password" },
  新密码: { tw: "新密碼", en: "New password" },
  再输一次新密码: { tw: "再輸一次新密碼", en: "New password again" },
  保存新密码: { tw: "儲存新密碼", en: "Save new password" },
  "修改后所有设备都会退出登录。忘记密码时，改 GitHub 里的 ADMIN_PASSWORD 并重新部署即可重置。": {
    tw: "修改後所有裝置都會退出登入。忘記密碼時，改 GitHub 裡的 ADMIN_PASSWORD 並重新部署即可重置。",
    en: "All devices are signed out after the change. If you forget the password, change ADMIN_PASSWORD on GitHub and redeploy to reset it.",
  },
  管理链接: { tw: "管理連結", en: "Admin link" },
  新的管理链接: { tw: "新的管理連結", en: "New admin link" },
  "旧链接已失效，请收藏新链接。": {
    tw: "舊連結已失效，請收藏新連結。",
    en: "The old link no longer works; bookmark the new one.",
  },
  打开新链接: { tw: "開啟新連結", en: "Open new link" },
  重新生成管理链接: { tw: "重新生成管理連結", en: "Regenerate admin link" },
  看看每天的备份是否正常: { tw: "看看每天的備份是否正常", en: "Check that the daily backups are working" },
  我的收款设置: { tw: "我的收款設定", en: "My payment settings" },
  "（未填）": { tw: "（未填）", en: "(not set)" },
  通知邮箱: { tw: "通知電子郵件", en: "Notification email" },
  "还没填好 Venmo 用户名和通知邮箱，你的活动不能结算。": {
    tw: "還沒填好 Venmo 使用者名稱和通知電子郵件，你的活動不能結算。",
    en: "Your Venmo username and notification email aren't filled in, so your events can't be billed.",
  },
  修改收款设置: { tw: "修改收款設定", en: "Change payment settings" },
  "\n\n你还有 {open} 张账单没收齐：60 天内付到旧账户的钱仍然会自动记账。": {
    tw: "\n\n你還有 {open} 張帳單沒收齊：60 天內付到舊帳戶的錢仍然會自動記帳。",
    en: "\n\nYou still have {open} unpaid bill(s): payments to the old account within 60 days are still recorded automatically.",
  },
  "修改后，成员付款页上的收款账号会立即改变。确定修改吗？{note}": {
    tw: "修改後，成員付款頁上的收款帳號會立即改變。確定修改嗎？{note}",
    en: "The account on members' payment pages changes right away. Save the change?{note}",
  },
  "你负责的活动，成员把钱付到这里。填好 Venmo 用户名和通知邮箱之前，你的活动可以报名，但不能结算。": {
    tw: "你負責的活動，成員把錢付到這裡。填好 Venmo 使用者名稱和通知電子郵件之前，你的活動可以報名，但不能結算。",
    en: "Members pay here for events you run. Until your Venmo username and notification email are filled in, your events can take sign-ups but can't be billed.",
  },
  "你的 Venmo 用户名": { tw: "你的 Venmo 使用者名稱", en: "Your Venmo username" },
  "不用加 @": { tw: "不用加 @", en: "Without the @" },
  "Venmo 通知邮箱": { tw: "Venmo 通知電子郵件", en: "Venmo notification email" },
  "Venmo 账户里登记的、接收收款通知的邮箱。只有发到这个邮箱的 Venmo 收款邮件才会自动对账": {
    tw: "Venmo 帳戶裡登記的、接收收款通知的電子郵件。只有發到這個電子郵件的 Venmo 收款郵件才會自動對帳",
    en: "The email on your Venmo account that receives payment notices. Only Venmo payment emails sent to it are matched automatically",
  },
  "你的 Zelle 账号（选填）": { tw: "你的 Zelle 帳號（選填）", en: "Your Zelle account (optional)" },
  "手机号或邮箱，显示在付款页作为备选；Zelle 收款需要你手动标记已付": {
    tw: "手機號或電子郵件，顯示在付款頁作為備選；Zelle 收款需要你手動標記已付",
    en: "Phone number or email, shown on the payment page as an alternative; you mark Zelle payments as paid by hand",
  },
  保存收款设置: { tw: "儲存收款設定", en: "Save payment settings" },
  "Venmo 邮件转发": { tw: "Venmo 郵件轉發", en: "Venmo email forwarding" },
  "系统读取 Venmo 发给你的收款通知邮件，按备注里的付款编号自动记账。你的邮箱密码系统拿不到，只是把 Venmo 的邮件转发过来；和羽毛球无关的收款会被忽略，不会保存。没设好转发的话，成员付款后要你手动标记已付。":
    {
      tw: "系統讀取 Venmo 發給你的收款通知郵件，按備註裡的付款編號自動記帳。你的電子郵件密碼系統拿不到，只是把 Venmo 的郵件轉發過來；和羽毛球無關的收款會被忽略，不會儲存。沒設好轉發的話，成員付款後要你手動標記已付。",
      en: "The site reads the payment notification emails Venmo sends you and records payments by the payment code in the note. It never gets your email password; Venmo's emails are just forwarded. Payments unrelated to badminton are ignored and not saved. Without forwarding, you mark members' payments as paid by hand.",
    },
  "{b}：设好以后，成员用 Venmo 付你负责的活动的账单时，账单会自动变成已付；没变的话，先看「收款 › 待确认」里有没有这笔，再检查上面几步；实在对不上，可以在活动的账单里手动标记已付。":
    {
      tw: "{b}：設好以後，成員用 Venmo 付你負責的活動的帳單時，帳單會自動變成已付；沒變的話，先看「收款 › 待確認」裡有沒有這筆，再檢查上面幾步；實在對不上，可以在活動的帳單裡手動標記已付。",
      en: "{b}: once set up, when members pay your events' bills with Venmo, the bills turn paid automatically. If one doesn't, first look for it under \"Payments › To confirm\", then check the steps above; if it still won't match, mark it paid by hand in the event's bills.",
    },
  "Gmail 会往这个地址发一封确认邮件，里面有确认码。系统收到后会显示在下面（保留 24 小时），连了 Telegram 的话也会发给你。把确认码填回 Gmail，或打开里面的确认链接。":
    {
      tw: "Gmail 會往這個地址發一封確認郵件，裡面有確認碼。系統收到後會顯示在下面（保留 24 小時），連了 Telegram 的話也會發給你。把確認碼填回 Gmail，或開啟裡面的確認連結。",
      en: "Gmail sends a confirmation email with a code to this address. Once it arrives it shows below (kept for 24 hours), and is also sent to your Telegram if connected. Enter the code back in Gmail, or open the confirmation link in it.",
    },
  "{b}（{x} 收到）：": { tw: "{b}（{x} 收到）：", en: "{b} (received {x}):" },
  "Gmail 转发确认邮件": { tw: "Gmail 轉發確認郵件", en: "Gmail forwarding confirmation" },
  "已生效（最近一封在 {fmtInstant} 收到）": {
    tw: "已生效（最近一封在 {fmtInstant} 收到）",
    en: "Working (latest received {fmtInstant})",
  },
  "还没收到你的 Venmo 账户的邮件": { tw: "還沒收到你的 Venmo 帳戶的郵件", en: "No email from your Venmo account yet" },
  "有 {x} 笔账单发出好几天了，却一直没收到你的 Venmo 邮件。如果有人已经用 Venmo 付过款，说明转发可能断了：请按上面的步骤检查 Gmail 的转发地址和过滤器。":
    {
      tw: "有 {x} 筆帳單發出好幾天了，卻一直沒收到你的 Venmo 郵件。如果有人已經用 Venmo 付過款，說明轉發可能斷了：請按上面的步驟檢查 Gmail 的轉寄地址和篩選器。",
      en: "{x} bill(s) went out days ago, but no Venmo email of yours has arrived. If someone has already paid with Venmo, forwarding may be broken: check the forwarding address and filter in Gmail using the steps above.",
    },
  "确定不再当{title}？{revokeSummary}\n\n之后你就进不了管理页了，想再当{title}要请群主重新任命。": {
    tw: "確定不再當{title}？{revokeSummary}\n\n之後你就進不了管理頁了，想再當{title}要請群主重新任命。",
    en: "Step down as {title}?{revokeSummary}\n\nYou'll lose access to the admin page; to become {title} again, ask the owner to reappoint you.",
  },
  "不再当{title}": { tw: "不再當{title}", en: "Step down as {title}" },
  "你负责的活动会交给群主。已经结算的活动，成员的钱仍然付到你的账户，直到收齐。": {
    tw: "你負責的活動會交給群主。已經結算的活動，成員的錢仍然付到你的帳戶，直到收齊。",
    en: "Events you run go to the owner. For events already billed, members still pay into your account until everyone has paid.",
  },
  清空所有数据: { tw: "清空所有資料", en: "Clear all data" },
  "清空后，所有成员、活动、报名、付款记录和设置都会被删除，网站回到初次设置状态。确定要继续吗？": {
    tw: "清空後，所有成員、活動、報名、付款記錄和設定都會被刪除，網站回到初次設定狀態。確定要繼續嗎？",
    en: "Clearing deletes all members, events, sign-ups, payment records and settings, and returns the site to first-time setup. Continue?",
  },
  "最后确认：真的清空所有数据？": { tw: "最後確認：真的清空所有資料？", en: "Final check: really clear all data?" },
  "把网站重置成全新状态。只保留群主密码，清空后用它在 /admin 重新做初次设置。": {
    tw: "把網站重置成全新狀態。只保留群主密碼，清空後用它在 /admin 重新做初次設定。",
    en: "Resets the site to brand new. Only the owner password is kept; use it at /admin to do first-time setup again.",
  },
  "所有成员、活动、报名、付款记录、设置都会被删除，管理链接和所有成员链接都会失效。": {
    tw: "所有成員、活動、報名、付款記錄、設定都會被刪除，管理連結和所有成員連結都會失效。",
    en: "All members, events, sign-ups, payment records and settings will be deleted, and the admin link and all member links will stop working.",
  },
  "请输入「{phrase}」": { tw: "請輸入「{phrase}」", en: 'Type "{phrase}"' },
  确认清空: { tw: "確認清空", en: "Clear everything" },
  公共页面: { tw: "公共頁面", en: "Public pages" },
  网站标题: { tw: "網站標題", en: "Site title" },
  请填写网站标题: { tw: "請填寫網站標題", en: "Please enter a site title" },
  名称: { tw: "名稱", en: "Names" },
  "最多 {n} 个字。已添加的图标要删掉重新添加才会变。": {
    tw: "最多 {n} 個字。已加好的圖示要刪掉重新加入才會變。",
    en: "At most {n} characters. Icons already added keep the old name until removed and added again.",
  },
  桌面图标名称: { tw: "桌面圖示名稱", en: "Home-screen icon name" },
  "桌面图标名称最多 {n} 个字": { tw: "桌面圖示名稱最多 {n} 個字", en: "Each icon name can be at most {n} characters" },
  入群设置: { tw: "入群設定", en: "Joining" },
  入群不需要审核: { tw: "入群不需要審核", en: "Join without approval" },
  "打开后，申请加入的人直接成为成员，不用审核": {
    tw: "開啟後，申請加入的人直接成為成員，不用審核",
    en: "When on, people who apply become members right away, without approval",
  },
  每天最多自动通过几人: { tw: "每天最多自動通過幾人", en: "Most people let in automatically per day" },
  "1–{n}，超过的申请要在「成员」里审核": {
    tw: "1–{n}，超過的申請要在「成員」裡審核",
    en: '1–{n}; applications beyond that wait for approval under "Members"',
  },
  报名设置: { tw: "報名設定", en: "Sign-up settings" },
  每人最多带几个朋友: { tw: "每人最多帶幾個朋友", en: "Friends each member can bring" },
  补建活动和卡路里: { tw: "補建活動和卡路里", en: "Past events and calories" },
  空闲账号提醒: { tw: "空閒帳號提醒", en: "Idle account alert" },
  球馆账号显示方式: { tw: "球館帳號顯示方式", en: "Venue accounts layout" },
  列在登记球场里: { tw: "列在登記球場裡", en: "In the court form" },
  分成两个标签: { tw: "分成兩個標籤", en: "Two tabs" },
  活动卡片上的球场按钮: { tw: "活動卡片上的球場按鈕", en: "Court buttons on event cards" },
  只在活动当天: { tw: "只在活動當天", en: "Event day only" },
  一直显示: { tw: "一直顯示", en: "Always" },
  "登记球场时，每个账号下面直接显示密码，没有的账号点「＋ 新账号」添加；删除和批量添加在右上角「账号管理」。": {
    tw: "登記球場時，每個帳號下面直接顯示密碼，沒有的帳號點「＋ 新帳號」新增；刪除和批次新增在右上角「帳號管理」。",
    en: 'When entering a court, each account shows its password underneath; add a missing one with "+ New account". Deleting and bulk adding are under "Manage accounts" at the top right.',
  },
  "登记球场的页面顶部分成「登记球场」和「球馆账号」两个标签，账号和密码在第二个标签里。": {
    tw: "登記球場的頁面頂部分成「登記球場」和「球館帳號」兩個標籤，帳號和密碼在第二個標籤裡。",
    en: 'The court form has two tabs at the top, "Add court" and "Venue accounts"; the accounts and passwords are on the second.',
  },
  "空闲账号达到多少 % 时提醒": { tw: "空閒帳號達到多少 % 時提醒", en: "Alert when this % of accounts is idle" },
  "活动进行中，登记的球馆账号里没在打、也没在排队的达到这个比例，球场页面上就会显示黄色提示。填 0 关闭。": {
    tw: "活動進行中，登記的球館帳號裡沒在打、也沒在排隊的達到這個比例，球場頁面上就會顯示黃色提示。填 0 關閉。",
    en: "During an event, when this share of the venue accounts is neither on a court nor queued, the Courts section shows a yellow notice. 0 turns it off.",
  },
  可以补建多少天前开始的活动: { tw: "可以補建多少天前開始的活動", en: "How many days back an event can be created" },
  活动开始后多少天内可以读取卡路里: {
    tw: "活動開始後多少天內可以讀取卡路里",
    en: "Days after an event during which calories can be read",
  },
  "快捷指令的名字必须是「{x}」。改了快捷指令以后：把发送的 v 加一，重新分享拿到新的 iCloud 链接，两样一起填在这里。用旧版本读取过的人，活动卡片上会提示更新。":
    {
      tw: "快捷指令的名字必須是「{x}」。改了快捷指令以後：把傳送的 v 加一，重新分享拿到新的 iCloud 連結，兩樣一起填在這裡。用舊版本讀取過的人，活動卡片上會提示更新。",
      en: 'The Shortcut must be named "{x}". After changing the Shortcut, add one to the v it sends, share it again to get a new iCloud link, and enter both here. People who read with an older version see an update prompt on the event card.',
    },
  "iCloud 链接": { tw: "iCloud 連結", en: "iCloud link" },
  "版本号（快捷指令发送的 v）": { tw: "版本號（快捷指令傳送的 v）", en: "Version (the v the Shortcut sends)" },
  "读球馆排队屏幕的照片，要能看图": {
    tw: "讀球館排隊螢幕的照片，要能看圖",
    en: "Reads photos of the venue's queue screen; needs vision",
  },
  "正式版发布后，把改动写成 Telegram 通知": {
    tw: "正式版發布後，把改動寫成 Telegram 通知",
    en: "Writes the changes as a Telegram notice after a production release",
  },
  "低（快）": { tw: "低（快）", en: "Low (fast)" },
  中: { tw: "中", en: "Medium" },
  "高（慢）": { tw: "高（慢）", en: "High (slow)" },
  "AI 模型": { tw: "AI 模型", en: "AI models" },
  "还没有设置 Azure 或 Claude Platform 的 key：拍照登记暂时用不了，发版说明直接列改动标题。": {
    tw: "還沒有設定 Azure 或 Claude Platform 的 key：拍照登記暫時用不了，發版說明直接列改動標題。",
    en: "No Azure or Claude Platform key yet: reading from photos doesn't work for now, and release notes just list the change titles.",
  },
  模型: { tw: "模型", en: "Model" },
  "{m}（未部署）": { tw: "{m}（未部署）", en: "{m} (not deployed)" },
  思考强度: { tw: "思考強度", en: "Thinking effort" },
  "首选出错时自动改用备选。Kimi、DeepSeek 等模型没有思考强度，选了也不起作用。": {
    tw: "首選出錯時自動改用備選。Kimi、DeepSeek 等模型沒有思考強度，選了也不起作用。",
    en: "If the first choice fails, the backup is used. Models such as Kimi and DeepSeek have no thinking effort, so that setting does nothing for them.",
  },
  首选: { tw: "首選", en: "First choice" },
  备选: { tw: "備選", en: "Backup" },
  平台: { tw: "平台", en: "Platform" },
  "{p}（没有 key）": { tw: "{p}（沒有 key）", en: "{p} (no key)" },
  "{p} 暂时查不到模型，请稍后再试": {
    tw: "{p} 暫時查不到模型，請稍後再試",
    en: "Couldn't load the models on {p}. Please try again later.",
  },
  收款设置: { tw: "收款設定", en: "Payment settings" },
  "修改后，成员付款页上的收款账号会立即改变。确定修改吗？": {
    tw: "修改後，成員付款頁上的收款帳號會立即改變。確定修改嗎？",
    en: "The account on members' payment pages changes right away. Save the change?",
  },
  "不用加 @，例如 JayVenmo": { tw: "不用加 @，例如 JayVenmo", en: "Without the @, e.g. JayVenmo" },
  "手机号或邮箱，显示在付款页作为备选": {
    tw: "手機號或電子郵件，顯示在付款頁作為備選",
    en: "Phone number or email, shown on the payment page as an alternative",
  },
  "为防止误改，保存收款设置需要输入群主密码": {
    tw: "為防止誤改，儲存收款設定需要輸入群主密碼",
    en: "To prevent accidental changes, saving payment settings needs the owner password",
  },
  默认外观: { tw: "預設外觀", en: "Default look" },
  "加到主屏幕的 App 底部的导航栏。全群统一，每个人看到的都一样。": {
    tw: "加到主畫面的 App 底部的導覽列。全群統一，每個人看到的都一樣。",
    en: "The tab bar at the bottom of the app on the home screen. One choice for the whole group: everyone sees the same.",
  },
  我的活动页的问候语: { tw: "我的活動頁的問候語", en: "Greeting on My events" },
  大标题: { tw: "大標題", en: "Large" },
  小字: { tw: "小字", en: "Small" },
  不显示: { tw: "不顯示", en: "Hidden" },
  "页面顶部用大字显示「你好，名字」。": {
    tw: "頁面頂部用大字顯示「你好，名字」。",
    en: "“Hi, name” in large type at the top of the page.",
  },
  "「你好，名字」用小字放在「我的活动」「个人信息」按钮左边，省出一行。": {
    tw: "「你好，名字」用小字放在「我的活動」「個人資訊」按鈕左邊，省出一行。",
    en: "“Hi, name” in smaller type to the left of the My events and Profile buttons, saving a line.",
  },
  "不显示「你好，名字」，按钮直接在顶部。": {
    tw: "不顯示「你好，名字」，按鈕直接在頂部。",
    en: "No “Hi, name”; the buttons sit at the top.",
  },
  "（你自己选了别的外观，所以这里换了你看不到变化。）": {
    tw: "（你自己選了別的外觀，所以這裡換了你看不到變化。）",
    en: "(You picked a different look for yourself, so you won't see changes made here.)",
  },
  "解除后不能再用这个 Google 账号进入管理页（管理链接和密码照常可用）。继续吗？": {
    tw: "解除後不能再用這個 Google 帳號進入管理頁（管理連結和密碼照常可用）。繼續嗎？",
    en: "After unlinking, this Google account can no longer open the admin page (the admin link and password still work). Continue?",
  },
  "用 Google 登录管理页": { tw: "用 Google 登入管理頁", en: "Sign in to the admin page with Google" },
  "已绑定 {strong}。用这个账号登录后，在首页或 /admin 就能直接进入管理页，不用链接和密码。": {
    tw: "已綁定 {strong}。用這個帳號登入後，在首頁或 /admin 就能直接進入管理頁，不用連結和密碼。",
    en: "Linked to {strong}. Signed in with this account, you can open the admin page from the home page or /admin without the link and password.",
  },
  "Google 账号": { tw: "Google 帳號", en: "Google account" },
  解除绑定: { tw: "解除綁定", en: "Unlink" },
  "绑定一个 Google 账号（只能一个），以后用它登录就能直接进入管理页。管理链接和密码仍然可用。": {
    tw: "綁定一個 Google 帳號（只能一個），以後用它登入就能直接進入管理頁。管理連結和密碼仍然可用。",
    en: "Link one Google account (only one) to open the admin page just by signing in with it. The admin link and password still work.",
  },
  "当前登录的 {x} 已经属于成员「{x2}」，一个 Google 账号只能对应一个人。请换一个账号。": {
    tw: "當前登入的 {x} 已經屬於成員「{x2}」，一個 Google 帳號只能對應一個人。請換一個帳號。",
    en: '{x}, which you\'re signed in with, already belongs to member "{x2}"; a Google account can only belong to one person. Please use another account.',
  },
  "当前浏览器登录的 Google 账号：{email}": {
    tw: "當前瀏覽器登入的 Google 帳號：{email}",
    en: "Google account signed in on this browser: {email}",
  },
  "绑定 {x}": { tw: "綁定 {x}", en: "Link {x}" },
  "换一个 Google 账号": { tw: "換一個 Google 帳號", en: "Use another Google account" },
  "先登录 Google": { tw: "先登入 Google", en: "Sign in to Google first" },
  "请给这个 Google 账号开启两步验证：绑定后它就是进入管理页的钥匙。": {
    tw: "請給這個 Google 帳號開啟兩步驗證：綁定後它就是進入管理頁的鑰匙。",
    en: "Please turn on 2-Step Verification for this Google account: once linked, it's the key to the admin page.",
  },
  "（{n} 份 {amount}）": { tw: "（{n} 份 {amount}）", en: " ({n} at {amount})" },
  "所有人都标成了未出席，球费不会算进任何人的账单。\n": {
    tw: "所有人都標成了未出席，球費不會算進任何人的帳單。\n",
    en: "Everyone is marked absent, so the shuttlecock cost won't go on anyone's bill.\n",
  },
  "保存后，所有人的金额都会按新数据重新计算；已付款的人会显示还差多少或多付多少。继续吗？": {
    tw: "儲存後，所有人的金額都會按新資料重新計算；已付款的人會顯示還差多少或多付多少。繼續嗎？",
    en: "After saving, everyone's amount is recalculated from the new figures; people who already paid will show how much is still due or overpaid. Continue?",
  },
  "结算后，成员就能看到应付金额和付款链接。确定吗？": {
    tw: "結算後，成員就能看到應付金額和付款連結。確定嗎？",
    en: "After Finalize, members see what they owe and the payment links. Go ahead?",
  },
  结算费用: { tw: "結算費用", en: "Finalize" },
  "费用（已结算，可修改）": { tw: "費用（已结算，可修改）", en: "Costs (finalized, can be changed)" },
  "比赛报名费总额（美元）": { tw: "比賽報名費總額（美元）", en: "Total entry fees (USD)" },
  "名单上的人平摊。": { tw: "名單上的人平攤。", en: "Split evenly among everyone on the list." },
  "名单 {x} 人 · 每人报名费 {x3}": {
    tw: "名單 {x} 人 · 每人報名費 {x3}",
    en: "{x} on the list \u00b7 entry fee each {x3}",
  },
  每人报名费: { tw: "每人報名費", en: "Entry fee each" },
  不收费: { tw: "不收費", en: "Free" },
  "每人报名费 {amount}，名单上 {n} 人。": {
    tw: "每人報名費 {amount}，名單上 {n} 人。",
    en: "Entry fee {amount} each, {n} on the list.",
  },
  "场地总费用（美元）": { tw: "場地總費用（美元）", en: "Total court fee (USD)" },
  用球个数: { tw: "用球個數", en: "Shuttlecocks used" },
  "球单价（美元）": { tw: "球單價（美元）", en: "Price per shuttlecock (USD)" },
  预览每人金额: { tw: "預覽每人金額", en: "Preview amounts per person" },
  "报名 {x} 人 · 到场 {x2} 人 · 每人场地费 {x3} · 每人球费 {x4}": {
    tw: "報名 {x} 人 · 到場 {x2} 人 · 每人場地費 {x3} · 每人球費 {x4}",
    en: "{x} signed up · {x2} attended · court fee {x3} each · shuttlecocks {x4} each",
  },
  "（含 {n} 个朋友）": { tw: "（含 {n} 個朋友）", en: " (incl. {n} friend(s))" },
  "合计应收 {amount}": { tw: "合計應收 {amount}", en: "Total due {amount}" },
  "所有人都标成了未出席，球费不会算进任何人的账单。": {
    tw: "所有人都標成了未出席，球費不會算進任何人的帳單。",
    en: "Everyone is marked absent, so the shuttlecock cost won't go on anyone's bill.",
  },
  "确认收到 {memberName} 的 {dollars}（现金、Zelle 等），标记已付清？": {
    tw: "確認收到 {memberName} 的 {dollars}（現金、Zelle 等），標記已付清？",
    en: "Received {dollars} from {memberName} (cash, Zelle, etc.)? Mark as paid?",
  },
  "退款 {dollars}": { tw: "退款 {dollars}", en: "Refund {dollars}" },
  "这笔 Venmo 付款会回到待确认，可以再关联到正确的账单。": {
    tw: "這筆 Venmo 付款會回到待確認，可以再關聯到正確的帳單。",
    en: "This Venmo payment goes back to To confirm, where you can match it to the right bill.",
  },
  // Words that mean something else elsewhere (撤销 a role, 进行中 events, 通过 an application): see lookup().
  "撤销@undo": { tw: "撤銷", en: "Undo" },
  "进行中@step": { tw: "進行中", en: "In progress" },
  "通过@step": { tw: "通過", en: "Passed" },
  "撤销 {memberName} 的这笔{what}？{back}": {
    tw: "撤銷 {memberName} 的這筆{what}？{back}",
    en: "Undo {memberName}'s {what}? {back}",
  },
  "停止后不再发送这个活动的每日收款汇总和账单提醒，但未付记录保留、活动不归档。继续吗？": {
    tw: "停止後不再傳送這個活動的每日收款彙總和帳單提醒，但未付記錄保留、活動不歸檔。繼續嗎？",
    en: "Once stopped, this event's daily payment summary and bill reminders stop, but unpaid records stay and the event isn't archived. Continue?",
  },
  "✓ 已收齐，活动已归档": { tw: "✓ 已收齊，活動已歸檔", en: "✓ Fully paid; event archived" },
  收款看板: { tw: "收款看板", en: "Payment board" },
  "已收 / 应收": { tw: "已收 / 應收", en: "Received / owed" },
  每人金额: { tw: "每人金額", en: "Each person pays" },
  "还差 {n} 人 · {amount}": { tw: "還差 {n} 人 · {amount}", en: "{n} still to pay · {amount}" },
  合计应收: { tw: "合計應收", en: "Total owed" },
  都付了: { tw: "都付了", en: "Everyone has paid" },
  应收: { tw: "應收", en: "Due" },
  已收: { tw: "已收", en: "Received" },
  未付: { tw: "未付", en: "Unpaid" },
  没有应付款: { tw: "沒有應付款", en: "Nothing owed" },
  收款人: { tw: "收款人", en: "Payee" },
  "✓ 已付 {dollars}": { tw: "✓ 已付 {dollars}", en: "✓ Paid {dollars}" },
  "部分付款 {dollars} / {dollars2}": { tw: "部分付款 {dollars} / {dollars2}", en: "Part paid {dollars} / {dollars2}" },
  "未付 {dollars}": { tw: "未付 {dollars}", en: "Unpaid {dollars}" },
  "还差 {amount}": { tw: "還差 {amount}", en: "{amount} still due" },
  "多付 {amount}，需要退款": { tw: "多付 {amount}，需要退款", en: "Overpaid {amount}; refund due" },
  补齐已付: { tw: "補齊已付", en: "Mark rest as paid" },
  标记已付: { tw: "標記已付", en: "Mark as paid" },
  "已停止账单提醒 · 点此恢复": { tw: "已停止帳單提醒 · 點此恢復", en: "Bill reminders stopped · tap to resume" },
  停止账单提醒: { tw: "停止帳單提醒", en: "Stop bill reminders" },
  "也可以使用你的专属管理链接进入管理页。": {
    tw: "也可以使用你的專屬管理連結進入管理頁。",
    en: "You can also open the admin page with your own admin link.",
  },
  "管理链接丢失时，可在 GitHub Actions 里手动运行部署并勾选「reset_admin_link」（正式环境选最新的版本标签，测试环境选 main），然后回到这里用群主密码重新设置。":
    {
      tw: "管理連結丟失時，可在 GitHub Actions 裡手動執行部署並勾選「reset_admin_link」（正式環境選最新的版本標籤，測試環境選 main），然後回到這裡用群主密碼重新設定。",
      en: 'If the admin link is lost, run the deploy by hand in GitHub Actions with "reset_admin_link" checked (choose the latest version tag for production, main for the test site), then come back here and set it up again with the owner password.',
    },
  进入管理页: { tw: "進入管理頁", en: "Open admin page" },
  "需要先在管理页「设置」里绑定你的 Google 账号。": {
    tw: "需要先在管理頁「設定」裡綁定你的 Google 帳號。",
    en: "First link your Google account under Settings on the admin page.",
  },
  设置完成: { tw: "設定完成", en: "Setup complete" },
  你的管理链接: { tw: "你的管理連結", en: "Your admin link" },
  "请收藏这个链接，管理页只能从这里进入。": {
    tw: "請收藏這個連結，管理頁只能從這裡進入。",
    en: "Bookmark this link; it's the only way into the admin page.",
  },
  "你自己报名打球也在管理页里：打开某个活动，在「我的报名」里报名、带朋友。": {
    tw: "你自己報名打球也在管理頁裡：開啟某個活動，在「我的報名」裡報名、帶朋友。",
    en: 'You sign up to play from the admin page too: open an event and sign up or bring friends under "My sign-up".',
  },
  首次设置: { tw: "首次設定", en: "First-time setup" },
  "当前的群主密码（第一次部署时就是 GitHub 里的 ADMIN_PASSWORD；在管理页改过的话用改后的）": {
    tw: "當前的群主密碼（第一次部署時就是 GitHub 裡的 ADMIN_PASSWORD；在管理頁改過的話用改後的）",
    en: "The current owner password (ADMIN_PASSWORD on GitHub at first deploy; if changed on the admin page, the new one)",
  },
  你的用户名: { tw: "你的使用者名稱", en: "Your username" },
  你作为成员报名时显示的名字: { tw: "你作為成員報名時顯示的名字", en: "The name shown when you sign up as a member" },
  你的微信昵称: { tw: "你的微信暱稱", en: "Your WeChat nickname" },
  "设置中…": { tw: "設定中…", en: "Setting up…" },
  生成管理链接: { tw: "生成管理連結", en: "Create admin link" },
  "断开后，你负责的活动的提醒会改发给群主。继续吗？": {
    tw: "斷開後，你負責的活動的提醒會改發給群主。繼續嗎？",
    en: "After disconnecting, reminders for your events go to the owner instead. Continue?",
  },
  "断开后不再收到任何通知。继续吗？": {
    tw: "斷開後不再收到任何通知。繼續嗎？",
    en: "After disconnecting you won't get any notifications. Continue?",
  },
  "我的 Telegram": { tw: "我的 Telegram", en: "My Telegram" },
  "Telegram 通知": { tw: "Telegram 通知", en: "Telegram notifications" },
  "还没有配置机器人，请群主在设置里填上机器人的 token。": {
    tw: "還沒有設定機器人，請群主在設定裡填上機器人的 token。",
    en: "No bot yet; the owner needs to enter the bot token in Settings.",
  },
  "还没有配置机器人。请网站维护者在 GitHub secret 里加上 TELEGRAM_BOT_TOKEN 并重新部署。": {
    tw: "還沒有設定機器人。請網站維護者在 GitHub secret 里加上 TELEGRAM_BOT_TOKEN 並重新部署。",
    en: "No bot yet. Ask the site maintainer to add TELEGRAM_BOT_TOKEN as a GitHub secret and redeploy.",
  },
  "✓ 已连接：{strong}{x}": { tw: "✓ 已連線：{strong}{x}", en: "✓ Connected: {strong}{x}" },
  "（机器人 @{bot}）": { tw: "（機器人 @{bot}）", en: " (bot @{bot})" },
  "还没有连接。点下面的按钮会打开 Telegram，在机器人对话里点「Start / 开始」即可。": {
    tw: "還沒有連線。點下面的按鈕會開啟 Telegram，在機器人對話裡點「Start / 開始」即可。",
    en: 'Not connected. The button below opens Telegram; tap "Start" in the bot chat.',
  },
  "连接后，你负责的活动的报名截止、结算和收款提醒{x}会发到这里；没连接时活动的提醒发给群主。": {
    tw: "連線後，你負責的活動的報名截止、結算和收款提醒{x}會發到這裡；沒連線時活動的提醒發給群主。",
    en: "Once connected, sign-up closing, billing and payment reminders for your events{x} come here; when not connected, event reminders go to the owner.",
  },
  "，以及新成员的入群申请": { tw: "，以及新成員的入群申請", en: ", plus new members' applications," },
  "你负责的活动的提醒和账单通知、组织者活动的抄送（发起、结算完成、收齐），以及入群申请等全群的通知发到连接的这个账号。":
    {
      tw: "你負責的活動的提醒和帳單通知、組織者活動的抄送（發起、結算完成、收齊），以及入群申請等全群的通知發到連線的這個帳號。",
      en: "Reminders and bill notices for your events, copies of organizers' events (created, finalized, fully paid), and group-wide notices such as applications go to the connected account.",
    },
  "所有提醒和账单通知只发给连接的这一个账号。": {
    tw: "所有提醒和帳單通知只發給連線的這一個帳號。",
    en: "All reminders and bill notices go only to this one connected account.",
  },
  "等待你在 Telegram 里点 Start…（10 分钟内有效）": {
    tw: "等待你在 Telegram 裡點 Start…（10 分鐘內有效）",
    en: "Waiting for you to tap Start in Telegram… (valid for 10 minutes)",
  },
  "已发送，请在 Telegram 里查看。": { tw: "已傳送，請在 Telegram 裡查看。", en: "Sent; check Telegram." },
  "换一个 Telegram 账号": { tw: "換一個 Telegram 帳號", en: "Use another Telegram account" },
  "原来的机器人已停用，现在收不到通知。点下面的按钮，在新机器人里点「Start / 开始」就恢复。": {
    tw: "原來的機器人已停用，現在收不到通知。點下面的按鈕，在新機器人裡點「Start / 開始」就恢復。",
    en: "The old bot is switched off, so no notices reach you now. Tap the button below, then tap Start in the new bot.",
  },
  "所有的群要共用一个机器人了。点下面的按钮，在新机器人里点「Start / 开始」就换好；换好之前通知照常发到原来的机器人。":
    {
      tw: "所有的群要共用一個機器人了。點下面的按鈕，在新機器人裡點「Start / 開始」就換好；換好之前通知照常發到原來的機器人。",
      en: "All groups are moving to one shared bot. Tap the button below, then tap Start in the new bot. Until then, notices keep coming from the old bot.",
    },
  换到新的机器人: { tw: "換到新的機器人", en: "Move to the new bot" },
  "等待你在 Telegram 里点 Start…": {
    tw: "等待你在 Telegram 裡點 Start…",
    en: "Waiting for you to tap Start in Telegram…",
  },
  发送测试消息: { tw: "傳送測試訊息", en: "Send test message" },
  断开连接: { tw: "斷開連線", en: "Disconnect" },
  更换机器人: { tw: "更換機器人", en: "Change bot" },
  "换成新机器人后，群主和组织者都要重新连接 Telegram。继续吗？": {
    tw: "換成新機器人後，群主和組織者都要重新連線 Telegram。繼續嗎？",
    en: "After changing the bot, the owner and organizers all need to reconnect Telegram. Continue?",
  },
  "在 Telegram 里找 @BotFather，发送 /newbot 建一个机器人，把它给的 token 粘贴到这里。之后群主和组织者各自连接这个机器人接收通知。":
    {
      tw: "在 Telegram 裡找 @BotFather，傳送 /newbot 建一個機器人，把它給的 token 貼上到這裡。之後群主和組織者各自連線這個機器人接收通知。",
      en: "In Telegram, find @BotFather, send /newbot to create a bot, and paste the token it gives you here. The owner and organizers then each connect to this bot for notifications.",
    },
  "机器人 token": { tw: "機器人 token", en: "Bot token" },
  保存机器人: { tw: "儲存機器人", en: "Save bot" },
  提醒设置: { tw: "提醒設定", en: "Reminders" },
  报名截止前提醒: { tw: "報名截止前提醒", en: "Reminder before sign-up closes" },
  截止前几小时提醒: { tw: "截止前幾小時提醒", en: "Hours before closing" },
  "账单提醒时间（{zone}）": { tw: "帳單提醒時間（{zone}）", en: "Bill reminder time ({zone})" },
  "结算 24 小时后每天这时发，直到收齐。": {
    tw: "結算 24 小時後每天這時發，直到收齊。",
    en: "Sent at this time every day from 24 hours after Finalize until everyone has paid.",
  },
  每周一发送健康简报: { tw: "每週一傳送健康簡報", en: "Send a health report every Monday" },
  在收款设置的账单提醒时间发送: {
    tw: "在收款設定的帳單提醒時間傳送",
    en: "Sent at the bill reminder time set in Payment settings",
  },
  拍照登记: { tw: "拍照登記", en: "Read from photo" },
  发版说明: { tw: "發版說明", en: "Release notes" },
  "密码至少 {n} 位": { tw: "密碼至少 {n} 位", en: "Passwords need at least {n} characters" },
  "每天最多自动通过的人数请填 1–{n}": {
    tw: "每天最多自動通過的人數請填 1–{n}",
    en: "The daily limit for automatic joins must be 1–{n}",
  },
  无需收款: { tw: "無需收款", en: "No fees to collect" },
  "大家在球场各付各的，这次活动不用结算。活动结束 1 小时后（{time}）会自动结束，存进历史活动。": {
    tw: "大家在球場各付各的，這次活動不用結算。活動結束 1 小時後（{time}）會自動結束，存進歷史活動。",
    en: "Everyone pays the venue themselves, so there is nothing to settle. The event ends by itself 1 hour after it finishes ({time}) and moves to past events.",
  },
  现在结束活动: { tw: "現在結束活動", en: "End event now" },
  "结束后活动存进历史活动，名单不能再改。确定结束吗？": {
    tw: "結束後活動存進歷史活動，名單不能再改。確定結束嗎？",
    en: "Once ended, the event moves to past events and its list can't be changed. End it now?",
  },
  "每个球馆一张图，按地址对应。活动卡片上的「球场图」只能看，在这里添加和修改。": {
    tw: "每個球館一張圖，按地址對應。活動卡片上的「球場圖」只能看，在這裡新增和修改。",
    en: "One map per venue, matched by address. The Court map button on an event card only shows it; add and change maps here.",
  },
  "还没有球馆。点「添加球馆」，填上名称和地址。": {
    tw: "還沒有球館。點「新增球館」，填上名稱和地址。",
    en: "No venues yet. Tap “Add venue” and enter its name and address.",
  },
  "＋ 添加球馆": { tw: "＋ 新增球館", en: "+ Add venue" },
  添加球馆: { tw: "新增球館", en: "Add venue" },
  下一步: { tw: "下一步", en: "Next" },
  历史活动的球馆: { tw: "歷史活動的球館", en: "Venues of past events" },
  或者自己填写: { tw: "或者自己填寫", en: "Or enter one" },
  "最近活动 {day}": { tw: "最近活動 {day}", en: "Last event {day}" },
  "球场图按地址对应活动，地址请和活动里填的一样。": {
    tw: "球場圖按地址對應活動，地址請和活動裡填的一樣。",
    en: "A court map goes with events by address, so enter it as the events have it.",
  },
  "{n} 片 · {day}": { tw: "{n} 片 · {day}", en: "{n} courts · {day}" },
  未添加: { tw: "未新增", en: "Not added" },
  "正在识别…": { tw: "正在辨識…", en: "Reading…" },
  "识别好了，待核对": { tw: "辨識好了，待核對", en: "Read, to be checked" },
  没有识别出来: { tw: "沒有辨識出來", en: "Couldn't be read" },
  "任何人都能自己加入并报名。没审核过的新成员要来打过一次球，才能看到球馆账号密码和用拍照登记。": {
    tw: "任何人都能自己加入並報名。沒審核過的新成員要來打過一次球，才能看到球館帳號密碼和用拍照登記。",
    en: "Anyone can join and sign up on their own. New members nobody approved see gym account passwords and get photo entry only after they have played one event.",
  },
  "请填 1–{n} 的整数": {
    tw: "請填 1–{n} 的整數",
    en: "Enter a whole number from 1 to {n}",
  },
  "AI 每天上限": { tw: "AI 每天上限", en: "AI daily limit" },
  全站每天最多识别几张照片: {
    tw: "全站每天最多辨識幾張照片",
    en: "Most photos the whole site may read per day",
  },
  "拍照登记和球场图一起算，到了上限当天改为手动填写。今天已用 {n} 张": {
    tw: "拍照登記和球場圖一起算，到了上限當天改為手動填寫。今天已用 {n} 張",
    en: "Photo entry and court maps count together. At the limit, entry is by hand for the rest of the day. Used today: {n}",
  },
  "AI 每天上限请填 1–{n}": {
    tw: "AI 每天上限請填 1–{n}",
    en: "Enter 1–{n} for the AI daily limit",
  },
  "安全 PIN": { tw: "安全 PIN", en: "Security PIN" },
  "安全 PIN 是 6 位数字": { tw: "安全 PIN 是 6 位數字", en: "The security PIN is 6 digits" },
  "PIN 设好了，已经替你填上。": { tw: "PIN 設好了，已經替你填上。", en: "Your PIN is set and filled in for you." },
  "PIN 设好了。": { tw: "PIN 設好了。", en: "Your PIN is set." },
  "忘了 PIN？": { tw: "忘了 PIN？", en: "Forgot your PIN?" },
  "这类操作要用安全 PIN 确认，你还没有设过。我们把验证码发到你登录用的邮箱，用它设一个 6 位数字的 PIN。": {
    tw: "這類操作要用安全 PIN 確認，你還沒有設過。我們把驗證碼寄到你登入用的信箱，用它設一個 6 位數字的 PIN。",
    en: "Actions like this are confirmed with a security PIN, and you haven't set one yet. We'll email a code to the address you sign in with. Use it to set a 6-digit PIN.",
  },
  "我们把验证码发到你登录用的邮箱，用它设一个新的 6 位数字的 PIN。": {
    tw: "我們把驗證碼寄到你登入用的信箱，用它設一個新的 6 位數字的 PIN。",
    en: "We'll email a code to the address you sign in with. Use it to set a new 6-digit PIN.",
  },
  "新的安全 PIN": { tw: "新的安全 PIN", en: "New security PIN" },
  "6 位数字，只用来确认危险操作": {
    tw: "6 位數字，只用來確認危險操作",
    en: "6 digits, used only to confirm risky actions",
  },
  "设好 PIN": { tw: "設好 PIN", en: "Set PIN" },
  "设置 PIN": { tw: "設定 PIN", en: "Set a PIN" },
  "重设 PIN": { tw: "重設 PIN", en: "Reset PIN" },
  "已经设置。": { tw: "已經設定。", en: "A PIN is set." },
  "还没有设置。": { tw: "還沒有設定。", en: "No PIN set yet." },
  "6 位数字，只在改收款账户、永久删除这类危险操作时用来确认是你本人。它不是登录密码：进这个群用你的账号。": {
    tw: "6 位數字，只在改收款帳戶、永久刪除這類危險操作時用來確認是你本人。它不是登入密碼：進這個群用你的帳號。",
    en: "6 digits that confirm it's you for risky actions such as changing the payment account or deleting for good. It isn't a sign-in password: you get into this group with your account.",
  },
  "这个群还在用搬来之前的群主密码做确认。设了 PIN 之后，就只用 PIN。": {
    tw: "這個群還在用搬來之前的群主密碼做確認。設了 PIN 之後，就只用 PIN。",
    en: "This group still confirms with the Owner password it had before it moved here. Once you set a PIN, only the PIN is used.",
  },
  "为防止误改，保存收款设置需要输入安全 PIN": {
    tw: "為防止誤改，儲存收款設定需要輸入安全 PIN",
    en: "To prevent accidental changes, saving payment settings needs your security PIN",
  },
  "🔒 修改收款账户（需要安全 PIN）": {
    tw: "🔒 修改收款帳戶（需要安全 PIN）",
    en: "🔒 Change payment accounts (security PIN needed)",
  },
  "把这个群清空成刚建好的样子：只留下你这位群主、群名、颜色和安全 PIN。": {
    tw: "把這個群清空成剛建好的樣子：只留下你這位群主、群名、顏色和安全 PIN。",
    en: "Empties this group back to how it was when it was made. Only you as the Owner, its name, its colour and the security PIN stay.",
  },
  撤回这次改名: { tw: "撤回這次改名", en: "Withdraw this rename" },
  "改群名要审核，通过之前还用现在的名字。群号和编号不会变。": {
    tw: "改群名要審核，通過之前還用現在的名字。群號和編號不會變。",
    en: "A new name is reviewed first, and until it's approved the group keeps its current name. The group ID and number never change.",
  },
  "新名字「{name}」正在审核，通过之前还用现在的名字。": {
    tw: "新名字「{name}」正在審核，通過之前還用現在的名字。",
    en: "The new name “{name}” is under review. Until it's approved the group keeps its current name.",
  },
  "编号 {no} · 群号 {slug}": { tw: "編號 {no} · 群號 {slug}", en: "{no} · group ID {slug}" },
  "群号 {slug}": { tw: "群號 {slug}", en: "Group ID {slug}" },
  "活动的日期和时间都按这个时区，和大家手机所在的时区无关。": {
    tw: "活動的日期和時間都按這個時區，和大家手機所在的時區無關。",
    en: "Event dates and times are in this time zone, wherever members' phones are.",
  },
  修改时区: { tw: "修改時區", en: "Change time zone" },
  新的时区: { tw: "新的時區", en: "New time zone" },
  "改了以后，所有活动的日期和钟点都不变（原来写晚上 7 点的还是晚上 7 点），只是换成新时区的时间。": {
    tw: "改了以後，所有活動的日期和鐘點都不變（原來寫晚上 7 點的還是晚上 7 點），只是換成新時區的時間。",
    en: "Every event keeps its date and clock time (7 pm stays 7 pm), now read in the new time zone.",
  },
  保存时区: { tw: "儲存時區", en: "Save time zone" },
  把群交给别人: {
    tw: "把群交給別人",
    en: "Hand the group over",
  },
  "已经请 {name} 来当群主，等对方接受。": {
    tw: "已經請 {name} 來當群主，等對方接受。",
    en: "{name} has been asked to become the Owner and hasn't answered yet.",
  },
  "对方接受之前什么都不会变。邀请到 {until} 为止。": {
    tw: "對方接受之前什麼都不會變。邀請到 {until} 為止。",
    en: "Nothing changes until they accept. The invitation is good until {until}.",
  },
  撤回邀请: {
    tw: "撤回邀請",
    en: "Withdraw the invitation",
  },
  "不再管这个群的时候，可以请一位管理员来当群主。对方接受以后才生效，你会变成管理员。": {
    tw: "不再管這個群的時候，可以請一位管理員來當群主。對方接受以後才生效，你會變成管理員。",
    en: "When you no longer run this group, you can ask an admin to become its Owner. It takes effect once they accept, and you become an admin.",
  },
  "群只能交给一位管理员。请先在「成员」里把接手的人设为管理员。": {
    tw: "群只能交給一位管理員。請先在「成員」裡把接手的人設為管理員。",
    en: "The group can only go to an admin. First make the person an admin under Members.",
  },
  选一位管理员: {
    tw: "選一位管理員",
    en: "Choose an admin",
  },
  交给谁: {
    tw: "交給誰",
    en: "Hand over to",
  },
  "{name} 接受以后才生效，在那之前你可以撤回。": {
    tw: "{name} 接受以後才生效，在那之前你可以撤回。",
    en: "It takes effect once {name} accepts. Until then you can withdraw it.",
  },
  "你会变成管理员：你负责的活动、你收的钱、你的收款设置和 Telegram 都不变。": {
    tw: "你會變成管理員：你負責的活動、你收的錢、你的收款設定和 Telegram 都不變。",
    en: "You become an admin: your events, the money you collect, your payment settings and your Telegram stay as they are.",
  },
  "任命管理员、改时区、清空数据、永久删除这些只有群主能做的事，以后由 {name} 来做。": {
    tw: "任命管理員、改時區、清空資料、永久刪除這些只有群主能做的事，以後由 {name} 來做。",
    en: "What only the Owner can do (appointing admins, changing the time zone, clearing data, deleting for good) is up to {name} from then on.",
  },
  "现在的安全 PIN 会作废，{name} 要设一个新的。": {
    tw: "現在的安全 PIN 會作廢，{name} 要設一個新的。",
    en: "The current security PIN stops working, and {name} sets a new one.",
  },
  "请 {name} 来当群主": {
    tw: "請 {name} 來當群主",
    en: "Ask {name} to become the Owner",
  },
  "接受以后，你就是这个群的群主，{from} 变成管理员。确定接受？": {
    tw: "接受以後，你就是這個群的群主，{from} 變成管理員。確定接受？",
    en: "Once you accept, you are this group's Owner and {from} becomes an admin. Accept?",
  },
  "{from} 想请你来当群主": {
    tw: "{from} 想請你來當群主",
    en: "{from} asks you to become the Owner",
  },
  "接受以后你就是群主：任命管理员、改时区、清空数据、永久删除这些只有群主能做的事由你来做。": {
    tw: "接受以後你就是群主：任命管理員、改時區、清空資料、永久刪除這些只有群主能做的事由你來做。",
    en: "Once you accept, you are the Owner: appointing admins, changing the time zone, clearing data and deleting for good are up to you.",
  },
  "{from} 会变成管理员，{from} 负责的活动和收的钱不变。": {
    tw: "{from} 會變成管理員，{from} 負責的活動和收的錢不變。",
    en: "{from} becomes an admin, and the events and money {from} is in charge of stay as they are.",
  },
  "你的活动、收款设置和 Telegram 都不变。": {
    tw: "你的活動、收款設定和 Telegram 都不變。",
    en: "Your events, payment settings and Telegram stay as they are.",
  },
  "原来的安全 PIN 会作废，接受后请在「账号与安全」里设一个新的。": {
    tw: "原來的安全 PIN 會作廢，接受後請在「帳號與安全」裡設一個新的。",
    en: "The old security PIN stops working. After accepting, set a new one under Account & security.",
  },
  "你不接受，什么都不会变。邀请到 {until} 为止。": {
    tw: "你不接受，什麼都不會變。邀請到 {until} 為止。",
    en: "If you don't accept, nothing changes. The invitation is good until {until}.",
  },
  "接受，当群主": {
    tw: "接受，當群主",
    en: "Accept and become the Owner",
  },
  不接受: {
    tw: "不接受",
    en: "Decline",
  },
  "让这场活动已经发出去的分享链接立刻失效？群里的人照常能看到和报名。": {
    tw: "讓這場活動已經發出去的分享連結立刻失效？群裡的人照常能看到和報名。",
    en: "End the share link already given out for this event? Members can still see it and sign up.",
  },
  重新允许分享到群外: {
    tw: "重新允許分享到群外",
    en: "Allow sharing outside again",
  },
  让分享链接失效: {
    tw: "讓分享連結失效",
    en: "End the share link",
  },
  分享链接已失效: {
    tw: "分享連結已失效",
    en: "Share link ended",
  },
  成员可以分享到群外: {
    tw: "成員可以分享到群外",
    en: "Members can share it outside",
  },
  邀请和分享: {
    tw: "邀請和分享",
    en: "Invites and sharing",
  },
  分享活动: {
    tw: "分享活動",
    en: "Sharing events",
  },
  成员可以把活动分享到群外: {
    tw: "成員可以把活動分享到群外",
    en: "Members can share events outside the group",
  },
  "拿到链接的人只能看到那一场的时间、球馆和人数，并可以由此申请入群。活动结束后链接失效。": {
    tw: "拿到連結的人只能看到那一場的時間、球館和人數，並可以由此申請入群。活動結束後連結失效。",
    en: "Whoever has the link sees only that event's time, venue and head count, and can ask to join through it. The link stops working when the event ends.",
  },
  "活动只有群里的人能看到；已经发出去的活动链接都打不开。": {
    tw: "活動只有群裡的人能看到；已經發出去的活動連結都打不開。",
    en: "Only members can see events; event links already given out no longer open.",
  },
  // 退群: 成员 › 已退群, 退群设置
  "{day} 退群 · 有欠款，等你处理": {
    tw: "{day} 退群 · 有欠款，等你處理",
    en: "Left {day} · owes money, needs you",
  },
  "{day} 退群 · {due} 自动归档": {
    tw: "{day} 退群 · {due} 自動歸檔",
    en: "Left {day} · archived automatically {due}",
  },
  "想重新加入，同意请点「恢复」": {
    tw: "想重新加入，同意請點「恢復」",
    en: "Wants to rejoin. Tap Restore to agree",
  },
  "已退群（{n}）": {
    tw: "已退群（{n}）",
    en: "Left ({n})",
  },
  "自己退群的成员。没有欠款的，{days} 天后自动归档（删除资料，名单和账单保留）；有欠款的不会自动归档，收齐或标记已付之后请手动删除。想让他回来，点「恢复」。":
    {
      tw: "自己退群的成員。沒有欠款的，{days} 天後自動歸檔（刪除資料，名單和帳單保留）；有欠款的不會自動歸檔，收齊或標記已付之後請手動刪除。想讓他回來，點「恢復」。",
      en: "Members who left by themselves. Those who owe nothing are archived automatically after {days} days (details deleted, rosters and bills kept). Those who owe money are never archived automatically: once it is collected or marked paid, delete them by hand. To let someone back in, tap Restore.",
    },
  退群设置: {
    tw: "退群設定",
    en: "Leaving",
  },
  退群后几天自动归档: {
    tw: "退群後幾天自動歸檔",
    en: "Days after leaving until archived",
  },
  "1–{n}。成员可以自己退群：没有欠款的，到期自动归档（删除资料，名单和账单保留），这之前可以回来；有欠款的不会自动归档，在「成员 › 已退群」等你处理。":
    {
      tw: "1–{n}。成員可以自己退群：沒有欠款的，到期自動歸檔（刪除資料，名單和帳單保留），這之前可以回來；有欠款的不會自動歸檔，在「成員 › 已退群」等你處理。",
      en: "1–{n}. Members can leave by themselves. Those who owe nothing are archived when the days are up (details deleted, rosters and bills kept) and can come back before then. Those who owe money are never archived automatically and wait for you under Members › Left.",
    },
  "退群后自动归档的天数请填 1–{n}": {
    tw: "退群後自動歸檔的天數請填 1–{n}",
    en: "Enter 1–{n} days until someone who left is archived",
  },
  // 比赛 in 新建活动 and on the event's page in 管理
  抽签和比分: { tw: "抽籤和比分", en: "Draw and scores" },
  在活动页: { tw: "在活動頁", en: "On the event page" },
  再开一个项目: { tw: "再開一個項目", en: "Add another category" },
  "时间、场馆照抄": { tw: "時間、場館照抄", en: "Same time and venue" },
  活动类型: { tw: "活動類型", en: "Type of event" },
  自由打球: { tw: "自由打球", en: "Open play" },
  项目: { tw: "項目", en: "Category" },
  创建比赛: { tw: "建立比賽", en: "Create tournament" },
  计分: { tw: "計分", en: "Scoring" },
  // 高级设置 › 群积分 (2026-12-30)
  群积分: { tw: "群積分", en: "Group points" },
  打开群积分: { tw: "開啟群積分", en: "Turn on group points" },
  "排行榜上多一个「积分」，群友能看到排名和怎么得分。": {
    tw: "排行榜上多一個「積分」，群友能看到排名和怎麼得分。",
    en: "Adds Points to the leaderboard, where members see the ranking and how points work.",
  },
  "打开时会一起打开「比分记录」，不然记分的球没法得分。": {
    tw: "開啟時會一起開啟「比分記錄」，不然記分的球沒辦法得分。",
    en: "This also turns on score recording, or scored matches couldn't earn points.",
  },
  "只有群主可以改。": { tw: "只有群主可以改。", en: "Only the Owner can change this." },
  排名: { tw: "排名", en: "Ranking" },
  看最近几周: { tw: "看最近幾週", en: "Weeks looked at" },
  取最好几周: { tw: "取最好幾週", en: "Best weeks counted" },
  每周最多: { tw: "每週最多", en: "Most in a week" },
  "取得比看的少，偶尔缺几周不吃亏，每周都来也不会一直往上加。没有活动的周不算在内。": {
    tw: "取得比看的少，偶爾缺幾週不吃虧，每週都來也不會一直往上加。沒有活動的週不算在內。",
    en: "Counting fewer weeks than are looked at means missing a few costs nothing, and coming every week doesn't add up forever. Weeks without events are skipped.",
  },
  "后面几次给少一点，天天来就不会自动第一。填 0 就是不算分，下面也一样。": {
    tw: "後面幾次給少一點，天天來就不會自動第一。填 0 就是不算分，下面也一樣。",
    en: "Give less for later visits, so coming every day doesn't win by itself. 0 means no points, here and below.",
  },
  "每一项一场活动只算一次。开活动要结算了、而且有别人来才算。": {
    tw: "每一項一場活動只算一次。開活動要結算了、而且有別人來才算。",
    en: "Each counts once per event. Running an event counts once it is finalized and only if someone else came.",
  },
  "对方确认过的比分才算。水平新高是跟自己以前比，不算在每周最多里。": {
    tw: "對方確認過的比分才算。水平新高是跟自己以前比，不算在每週最多裡。",
    en: "Only scores the other side confirmed count. A new best level compares people with their own past, and is on top of the weekly limit.",
  },
  恢复默认: { tw: "恢復預設", en: "Reset to defaults" },
  保存后的排名: { tw: "儲存後的排名", en: "Ranking after saving" },
  现在的排名: { tw: "現在的排名", en: "Ranking now" },
  "这样设，只有来打球能得分，来得最多的人会排第一。": {
    tw: "這樣設，只有來打球能得分，來得最多的人會排第一。",
    en: "With these numbers only coming to play earns points, so whoever comes most often will be first.",
  },
  "这样设，天天来的人光靠出勤就能排第一，别人再帮忙、再打记分的球也追不上。": {
    tw: "這樣設，天天來的人光靠出勤就能排第一，別人再幫忙、再打記分的球也追不上。",
    en: "With these numbers someone who comes every day can be first by attendance alone, and others can't catch up by helping or playing scored matches.",
  },
  "排名没算出来，请检查网络": {
    tw: "排名沒算出來，請檢查網路",
    en: "The ranking couldn't be worked out. Please check your connection.",
  },
  "正在算…": { tw: "正在算…", en: "Working it out…" },
  "还没有结算过的活动，暂时没有排名。": {
    tw: "還沒有結算過的活動，暫時沒有排名。",
    en: "No finalized events yet, so there is no ranking.",
  },
  "以前的周也按新规则重算。还没保存，只有你看得到。": {
    tw: "以前的週也按新規則重算。還沒儲存，只有你看得到。",
    en: "Past weeks are worked out again under the new rules. Not saved yet, only you see this.",
  },
  取最好的周数不能比看的周数多: {
    tw: "取最好的週數不能比看的週數多",
    en: "You can't count more best weeks than are looked at",
  },
  "周数请填 {min}–{max} 的整数": {
    tw: "週數請填 {min}–{max} 的整數",
    en: "Weeks must be a whole number from {min} to {max}",
  },
  "分数请填 0–100 的整数": { tw: "分數請填 0–100 的整數", en: "Points must be a whole number from 0 to 100" },
};
