// 繁體 and English for the errors the Worker answers with that the pages don't already translate
// (src/web/messages.ts, adminMessages.ts): errorText.ts looks in all three. Keyed, like those, by the
// Simplified Chinese in the code, with {name} for what changes. test/errorText.test.ts fails when an
// error has no entry here or there.
// English terms as on the pages: 活动 event, 球馆 venue, 球场 court, 群主 Owner, 结算 finalize.

export const ERROR_MESSAGES: Record<string, { tw: string; en: string }> = {
  这个链接已经失效: { tw: "這個連結已經失效", en: "This link no longer works" },
  "打开的人太多了，请过一会儿再试": {
    tw: "開啟的人太多了，請過一會兒再試",
    en: "Too many people are opening this. Please try again in a while.",
  },
  "你的账号已停用，不能邀请别人": {
    tw: "你的帳號已停用，不能邀請別人",
    en: "Your account is inactive and can't invite others.",
  },
  "这个群已经停用，不能邀请别人": {
    tw: "這個群已經停用，不能邀請別人",
    en: "This group has been stopped, so nobody can be invited.",
  },
  "你的账号已停用，不能分享活动": {
    tw: "你的帳號已停用，不能分享活動",
    en: "Your account is inactive and can't share events.",
  },
  "邀请码是 8 位字母和数字": { tw: "邀請碼是 8 位字母和數字", en: "An invite code is 8 letters and digits" },
  "邀请码不对，请核对后再试": {
    tw: "邀請碼不對，請核對後再試",
    en: "That invite code isn't right. Please check it and try again.",
  },
  "这个邀请码已经过期，请向邀请你的人要一个新的": {
    tw: "這個邀請碼已經過期，請向邀請你的人要一個新的",
    en: "This invite code has expired. Ask whoever invited you for a new one.",
  },
  "加入这个群需要邀请码，请向群里的朋友要一个": {
    tw: "加入這個群需要邀請碼，請向群裡的朋友要一個",
    en: "Joining this group takes an invite code. Ask a friend in the group for one.",
  },
  "试的次数太多了，请一小时后再试": {
    tw: "試的次數太多了，請一小時後再試",
    en: "Too many tries. Please try again in an hour.",
  },
  "邀请码有效期请选 1、3 或 7 天": {
    tw: "邀請碼有效期請選 1、3 或 7 天",
    en: "Choose 1, 3 or 7 days for the invite code",
  },
  只有这个群的成员能邀请: {
    tw: "只有這個群的成員能邀請",
    en: "Only members of this group can invite people",
  },
  只有群主和管理员能更换邀请码: {
    tw: "只有群主和管理員能更換邀請碼",
    en: "Only the Owner and admins can change the invite code",
  },
  // Anyone
  "正在搬到新网址，请几分钟后再试": {
    tw: "正在搬到新網址，請幾分鐘後再試",
    en: "This group is moving to a new address. Please try again in a few minutes.",
  },
  "这个群已经搬到新网址，请重新打开页面": {
    tw: "這個群已經搬到新網址，請重新打開頁面",
    en: "This group has moved to a new address. Please open the page again.",
  },
  超级管理员不能删除自己的账号: {
    tw: "超級管理員不能刪除自己的帳號",
    en: "The super admin can't delete their own account",
  },
  "你还有网站管理员或审核员身份，请先让超级管理员撤销，再删除账号": {
    tw: "你還有網站管理員或審核員身分，請先讓超級管理員撤銷，再刪除帳號",
    en: "You are still a site admin or reviewer. Ask the super admin to remove that role first, then delete your account.",
  },
  请选择举报的是什么: { tw: "請選擇檢舉的是什麼", en: "Choose what the report is about" },
  请写下哪里不合适: { tw: "請寫下哪裡不合適", en: "Say what is wrong" },
  "举报内容请不要超过 {n} 个字": { tw: "檢舉內容請不要超過 {n} 個字", en: "Keep the report under {n} characters" },
  "今天举报的次数已满，请明天再试，或者写邮件给网站维护者：{contact}": {
    tw: "今天檢舉的次數已滿，請明天再試，或者寫郵件給網站維護者：{contact}",
    en: "No more reports today. Try again tomorrow, or email the site maintainer: {contact}",
  },
  "举报没有发出去，请直接写邮件给网站维护者：{contact}": {
    tw: "檢舉沒有送出，請直接寫郵件給網站維護者：{contact}",
    en: "The report could not be sent. Please email the site maintainer: {contact}",
  },
  请写下遇到了什么问题: { tw: "請寫下遇到了什麼問題", en: "Say what went wrong" },
  "请不要超过 {n} 个字": { tw: "請不要超過 {n} 個字", en: "Keep it under {n} characters" },
  "截图最多 {n} 张": { tw: "截圖最多 {n} 張", en: "At most {n} screenshots" },
  "截图太大了，请换一张": { tw: "截圖太大了，請換一張", en: "The screenshot is too large. Please pick another." },
  "截图读不出来，请换一张": {
    tw: "截圖讀不出來，請換一張",
    en: "The screenshot could not be read. Please pick another.",
  },
  设备信息太长了: { tw: "裝置資訊太長了", en: "The device info is too long" },
  "今天反馈的次数已满，请明天再试，或者写邮件给网站维护者：{contact}": {
    tw: "今天回報的次數已滿，請明天再試，或者寫郵件給網站維護者：{contact}",
    en: "No more reports today. Try again tomorrow, or email the site maintainer: {contact}",
  },
  "反馈没有发出去，请直接写邮件给网站维护者：{contact}": {
    tw: "回報沒有送出，請直接寫郵件給網站維護者：{contact}",
    en: "This could not be sent. Please email the site maintainer: {contact}",
  },
  找不到这个地址: { tw: "找不到這個網址", en: "Page not found" },
  请选择一种: { tw: "請選擇一種", en: "Please pick one" },
  这个群没有老网址: { tw: "這個群沒有舊網址", en: "This group has no old address" },
  "这个群已停用，不发消息；可以直接停用它的老机器人": {
    tw: "這個群已停用，不發訊息；可以直接停用它的舊機器人",
    en: "This group is stopped, so no message is sent. You can switch off its old bot directly.",
  },
  "这个网站所有的群共用一个机器人，不能换成自己的": {
    tw: "這個網站所有的群共用一個機器人，不能換成自己的",
    en: "All groups on this website share one bot. A group can't use its own.",
  },
  这个群没有自己的机器人: { tw: "這個群沒有自己的機器人", en: "This group has no bot of its own" },
  没有这个外观: { tw: "沒有這個外觀", en: "No such look" },
  没有这种推送: { tw: "沒有這種推送", en: "No such kind of notification" },
  模型单价填得不对: { tw: "模型單價填得不對", en: "The model prices are not filled in correctly" },
  请填模型的名字: { tw: "請填模型的名稱", en: "Enter the model's name" },
  "单价请填 0–10000 的数": { tw: "單價請填 0–10000 的數", en: "Enter a price from 0 to 10000" },
  "服务器出错了，请稍后再试": {
    tw: "伺服器出錯了，請稍後再試",
    en: "Something went wrong on the server. Please try again later.",
  },
  "登录失败，请重试": { tw: "登入失敗，請重試", en: "Sign-in failed. Please try again." },
  "专属链接已停止找回，请用 Google 登录": {
    tw: "專屬連結已停止找回，請用 Google 登入",
    en: "Personal links can no longer be recovered. Please sign in with Google.",
  },
  "这个网站还不支持 App 登录": {
    tw: "這個網站還不支援 App 登入",
    en: "This site doesn't support signing in from the app yet",
  },
  "这个网站还不支持 Apple 登录": {
    tw: "這個網站還不支援 Apple 登入",
    en: "This site doesn't support Sign in with Apple yet",
  },
  "请在 Apple 登录时选择分享或隐藏邮箱，不要取消邮箱": {
    tw: "請在 Apple 登入時選擇分享或隱藏電子郵件，不要取消電子郵件",
    en: "When signing in with Apple, choose to share or hide your email. Don't turn email off.",
  },
  "你已经关联了另一个 Apple 账号": {
    tw: "你已經關聯了另一個 Apple 帳號",
    en: "You've already linked a different Apple ID",
  },
  "这个 Apple 账号已经关联了另一位成员": {
    tw: "這個 Apple 帳號已經關聯了另一位成員",
    en: "This Apple ID is already linked to another member",
  },
  "这个网站还不支持 App 推送": {
    tw: "這個網站還不支援 App 推播",
    en: "This site doesn't support app notifications yet",
  },
  "App 的推送信息不对，请重试": {
    tw: "App 的推播資訊不對，請重試",
    en: "The app's notification details are invalid. Please try again.",
  },
  总入口的请求无效: { tw: "總入口的請求無效", en: "Invalid request from the app hub" },
  "你的账号已停用。有疑问请联系 {name}。": {
    tw: "你的帳號已停用。有疑問請聯繫 {name}。",
    en: "Your account has been deactivated. Please contact {name} with any questions.",
  },
  "这个读取链接已经用过或者过期了，请回到活动页再点一次「读取」": {
    tw: "這個讀取連結已經用過或者過期了，請回到活動頁再點一次「讀取」",
    en: "This read link has been used or has expired. Go back to the event page and tap Read again.",
  },
  这场活动已经在历史活动里了: { tw: "這場活動已經在歷史活動裡了", en: "This event is already in Past events" },
  卡路里数字不对: { tw: "卡路里數字不對", en: "Invalid calorie number" },
  这场活动不在你的花费记录里: { tw: "這場活動不在你的花費記錄裡", en: "This event isn't in your spending records" },
  "金额要在 $0 到 ${max} 之间": { tw: "金額要在 $0 到 ${max} 之間", en: "The amount must be between $0 and ${max}" },

  // Signing up, friends
  不能带自己: { tw: "不能帶自己", en: "You can't bring yourself" },
  只能带正常状态的群友: { tw: "只能帶正常狀態的群友", en: "You can only bring active members" },
  群友名单格式不对: { tw: "群友名單格式不對", en: "Invalid member list" },
  "{name} 已经在名单上了": { tw: "{name} 已經在名單上了", en: "{name} is already on the list" },
  "{name} 已经被 {by} 带了": { tw: "{name} 已經被 {by} 帶了", en: "{name} is already being brought by {by}" },
  "{name} 自己带了群友，不能再被带": {
    tw: "{name} 自己帶了群友，不能再被帶",
    en: "{name} is bringing other members, so they can't be brought",
  },
  "{name} 是别人带来的，不能再带朋友": {
    tw: "{name} 是別人帶來的，不能再帶朋友",
    en: "{name} was brought by someone else and can't bring friends",
  },
  "{names} 刚刚已经报名了，没能带上；其他的已经保存": {
    tw: "{names} 剛剛已經報名了，沒能帶上；其他的已經儲存",
    en: "{names} just signed up themselves, so they weren't added; everything else was saved",
  },
  "{name} 已经带你报名了。要自己报名，请先点「我不去了」": {
    tw: "{name} 已經帶你報名了。要自己報名，請先點「我不去了」",
    en: "{name} has already signed you up. To sign up yourself, first tap “I can't make it”",
  },
  "{name} 已经带你报名了。要自己报名，请先在名单里把你删掉": {
    tw: "{name} 已經帶你報名了。要自己報名，請先在名單裡把你刪掉",
    en: "{name} has already signed you up. To sign up yourself, first remove yourself from the list",
  },
  到的时间不在活动时间内: { tw: "到的時間不在活動時間內", en: "The arrival time is outside the event's hours" },
  请先选到的时间: { tw: "請先選到的時間", en: "Please pick an arrival time first" },
  "走的时间要在到的时间之后、活动结束之前": {
    tw: "走的時間要在到的時間之後、活動結束之前",
    en: "The leaving time must be after the arrival time and before the event ends",
  },

  // 球场排队
  请选择在打还是排第几组: { tw: "請選擇在打還是排第幾組", en: "Please choose playing or a place in the queue" },
  "时间请填 {min}–{max} 分钟": { tw: "時間請填 {min}–{max} 分鐘", en: "Please enter {min}–{max} minutes" },
  "每轮时间请填 {min}–{max} 分钟": {
    tw: "每輪時間請填 {min}–{max} 分鐘",
    en: "Please enter {min}–{max} minutes per round",
  },
  找不到这条记录: { tw: "找不到這筆記錄", en: "Entry not found" },
  "密码最多 {n} 个字": { tw: "密碼最多 {n} 個字", en: "Passwords can be at most {n} characters" },
  "要删除哪一场？": { tw: "要刪除哪一場？", en: "Which court should be deleted?" },

  // Creating and changing events
  请选择日期: { tw: "請選擇日期", en: "Please pick a date" },
  请填写开始和结束时间: { tw: "請填寫開始和結束時間", en: "Please enter the start and end times" },
  请填写场馆: { tw: "請填寫場館", en: "Please enter the venue" },
  "场馆名最多 60 个字": { tw: "場館名最多 60 個字", en: "Venue names can be at most 60 characters" },
  "地址最多 200 个字": { tw: "地址最多 200 個字", en: "Addresses can be at most 200 characters" },
  "活动标题最多 {n} 个字": { tw: "活動標題最多 {n} 個字", en: "Event titles can be at most {n} characters" },
  "备注最多 1000 个字": { tw: "備註最多 1000 個字", en: "Notes can be at most 1000 characters" },
  "备注最多 {n} 个字": { tw: "備註最多 {n} 個字", en: "Notes can be at most {n} characters" },
  场地编号不对: { tw: "場地編號不對", en: "Invalid court number" },
  同一天的活动太多了: { tw: "同一天的活動太多了", en: "Too many events on the same day" },
  "同时创建的活动太多，请稍后再试": {
    tw: "同時建立的活動太多，請稍後再試",
    en: "Too many events are being created at once. Please try again later.",
  },
  "截止时间请选择提前 0–14 天、0–23 小时": {
    tw: "截止時間請選擇提前 0–14 天、0–23 小時",
    en: "Please set the deadline 0–14 days and 0–23 hours before the start",
  },
  这个活动已经开始了: { tw: "這個活動已經開始了", en: "This event has already started" },
  这个活动已经结束了: { tw: "這個活動已經結束了", en: "This event has already ended" },
  "已经开始的活动最多补建 {n} 天内的": {
    tw: "已經開始的活動最多補建 {n} 天內的",
    en: "Events that have already started can only be added up to {n} days back",
  },
  "按这个提前量算出的截止时间已经过了，请调整": {
    tw: "按這個提前量算出的截止時間已經過了，請調整",
    en: "The deadline this works out to has already passed. Please adjust it.",
  },
  "这个活动刚刚有了变化，请刷新后再改": {
    tw: "這個活動剛剛有了變化，請重新整理後再改",
    en: "This event just changed. Please refresh and try again.",
  },
  "活动已经结算，不能再改场地": {
    tw: "活動已經結算，不能再改場地",
    en: "This event has been finalized, so the courts can't be changed",
  },
  已经结算的活动不能改成无需收款: {
    tw: "已經結算的活動不能改成無需收款",
    en: "A finalized event can't be switched to no fees",
  },
  "已经结算，不能再改自己的报名；需要调整请直接改名单": {
    tw: "已經結算，不能再改自己的報名；需要調整請直接改名單",
    en: "This event has been finalized, so you can't change your sign-up. Edit the list instead.",
  },
  找不到你本人的成员记录: { tw: "找不到你本人的成員記錄", en: "Your own member record wasn't found" },
  只能在结算之前取消活动: { tw: "只能在結算之前取消活動", en: "Events can only be cancelled before they're finalized" },
  只能删除已收齐归档或已取消的活动: {
    tw: "只能刪除已收齊歸檔或已取消的活動",
    en: "Only fully paid and archived, or cancelled, events can be deleted",
  },
  只有报名中的活动可以提前截止: {
    tw: "只有報名中的活動可以提前截止",
    en: "Only events open for sign-up can be closed early",
  },
  "只能重新开放已截止、还没结算的活动": {
    tw: "只能重新開放已截止、還沒結算的活動",
    en: "Only closed events that haven't been finalized can be reopened",
  },
  请填写新的截止时间: { tw: "請填寫新的截止時間", en: "Please enter the new deadline" },
  新的截止时间必须晚于现在: { tw: "新的截止時間必須晚於現在", en: "The new deadline must be in the future" },
  截止时间最晚只能到活动结束: {
    tw: "截止時間最晚只能到活動結束",
    en: "The deadline can be no later than the end of the event",
  },
  只能添加正常状态的成员: { tw: "只能新增正常狀態的成員", en: "Only active members can be added" },
  请选择要添加的人: { tw: "請選擇要新增的人", en: "Please choose who to add" },
  只能修改朋友的名字: { tw: "只能修改朋友的名字", en: "Only friends' names can be changed" },
  "这个活动需要结算收款，请在下面填写费用后点「结算费用」": {
    tw: "這個活動需要結算收款，請在下面填寫費用後點「結算費用」",
    en: "This event collects fees. Enter the costs below and tap Finalize.",
  },
  "报名还没截止，请先截止报名再结束活动": {
    tw: "報名還沒截止，請先截止報名再結束活動",
    en: "Sign-up is still open. Close sign-up before ending the event.",
  },
  已收齐归档或已取消的活动不能转交: {
    tw: "已收齊歸檔或已取消的活動不能轉交",
    en: "Fully paid and archived, or cancelled, events can't be handed over",
  },
  "只能转给群主、管理员或现任组织者": {
    tw: "只能轉給群主、管理員或現任組織者",
    en: "Events can only be handed to the Owner, an admin or a current organizer",
  },

  // Finalizing and payments
  "请填写场地总费用（美元）": { tw: "請填寫場地總費用（美元）", en: "Please enter the total court cost (USD)" },
  请填写用球个数: { tw: "請填寫用球個數", en: "Please enter the number of shuttles used" },
  "请填写羽毛球单价（美元）": { tw: "請填寫羽毛球單價（美元）", en: "Please enter the price per shuttle (USD)" },
  "场地总费用超过 ${max}，请检查是否多打了一个 0": {
    tw: "場地總費用超過 ${max}，請檢查是否多打了一個 0",
    en: "The court cost is over ${max}. Please check for an extra 0.",
  },
  "羽毛球单价超过 ${max}，请检查是否填错": {
    tw: "羽毛球單價超過 ${max}，請檢查是否填錯",
    en: "The shuttle price is over ${max}. Please check it.",
  },
  "这个活动无需收款，不用结算": {
    tw: "這個活動無需收款，不用結算",
    en: "This event has no fees, so it doesn't need finalizing",
  },
  "报名还没截止，不能结算": {
    tw: "報名還沒截止，不能結算",
    en: "Sign-up is still open, so the event can't be finalized",
  },
  "名单是空的，不能结算": { tw: "名單是空的，不能結算", en: "The list is empty, so the event can't be finalized" },
  "已经结算的活动不能把名单删空，否则费用没人分摊。如果活动其实没办成，请先在下面把费用都改成 0 并保存": {
    tw: "已經結算的活動不能把名單刪空，否則費用沒人分攤。如果活動其實沒辦成，請先在下面把費用都改成 0 並儲存",
    en: "A finalized event can't have an empty list, or no one would share the cost. If the event didn't happen, first set the costs below to 0 and save.",
  },
  "这样就没有人到场了，球费没人分摊。如果确实没人用球，请先在下面把用球个数改成 0 并保存": {
    tw: "這樣就沒有人到場了，球費沒人分攤。如果確實沒人用球，請先在下面把用球個數改成 0 並儲存",
    en: "Then no one attended and no one would share the shuttle cost. If no shuttles were used, first set the number of shuttles below to 0 and save.",
  },
  "这场活动的状态刚刚变了，请刷新页面后再试": {
    tw: "這場活動的狀態剛剛變了，請重新整理頁面後再試",
    en: "This event's status just changed. Please refresh the page and try again.",
  },
  "这场活动的负责人或收款人刚刚换了，请刷新页面后再试": {
    tw: "這場活動的負責人或收款人剛剛換了，請重新整理頁面後再試",
    en: "This event's organizer or payee just changed. Please refresh the page and try again.",
  },
  找不到这笔应付款: { tw: "找不到這筆應付款", en: "Amount due not found" },
  这笔已经付清了: { tw: "這筆已經付清了", en: "This has already been paid in full" },
  找不到这笔付款记录: { tw: "找不到這筆付款記錄", en: "Payment record not found" },
  找不到这笔收款: { tw: "找不到這筆收款", en: "Payment not found" },
  这笔收款已经处理过了: { tw: "這筆收款已經處理過了", en: "This payment has already been handled" },
  这笔没有需要退的钱: { tw: "這筆沒有需要退的錢", en: "There's nothing to refund on this one" },
  这笔应付款不能关联: { tw: "這筆應付款不能關聯", en: "This amount due can't be matched" },
  这个活动还没结算: { tw: "這個活動還沒結算", en: "This event hasn't been finalized yet" },
  "这个活动已收齐归档，只能撤销多付的 Venmo 付款": {
    tw: "這個活動已收齊歸檔，只能撤銷多付的 Venmo 付款",
    en: "This event is fully paid and archived; only Venmo overpayments can be undone",
  },
  "这个活动归档已超过 {n} 天，不能再撤销": {
    tw: "這個活動歸檔已超過 {n} 天，不能再撤銷",
    en: "This event was archived more than {n} days ago and can no longer be undone",
  },
  "这个活动归档已超过 {n} 天，不能再关联": {
    tw: "這個活動歸檔已超過 {n} 天，不能再關聯",
    en: "This event was archived more than {n} days ago and can no longer be matched",
  },
  "{name}本人的账单自动记为已付，不用撤销": {
    tw: "{name}本人的帳單自動記為已付，不用撤銷",
    en: "{name}'s own bill is marked paid automatically and doesn't need undoing",
  },
  "{name}本人的账单不用关联": { tw: "{name}本人的帳單不用關聯", en: "{name}'s own bill doesn't need matching" },
  "这个成员已删除，他付清的账单不能再关联": {
    tw: "這個成員已刪除，他付清的帳單不能再關聯",
    en: "This member has been deleted, so their paid bills can no longer be matched",
  },
  "这笔收款没有金额，请改用「标记已付」": {
    tw: "這筆收款沒有金額，請改用「標記已付」",
    en: "This payment has no amount. Use Mark as paid instead.",
  },
  "这笔付款已经记在一张账单上了，不能再移回待确认；需要改的话请在那张账单里撤销": {
    tw: "這筆付款已經記在一張帳單上了，不能再移回待確認；需要改的話請在那張帳單裡撤銷",
    en: "This payment is already on a bill and can't go back to To confirm. To change it, undo it on that bill.",
  },
  只能把已忽略的收款移回待确认: {
    tw: "只能把已忽略的收款移回待確認",
    en: "Only ignored payments can be moved back to To confirm",
  },
  "只能删除待确认或已忽略的收款；已关联的请在账单里撤销": {
    tw: "只能刪除待確認或已忽略的收款；已關聯的請在帳單裡撤銷",
    en: "Only payments that are to confirm or ignored can be deleted; undo matched ones on their bill",
  },
  "这笔收款不在「已删除」里": { tw: "這筆收款不在「已刪除」裡", en: "This payment isn't in Deleted" },
  "只有已结算、还没收齐的活动才能停止账单提醒": {
    tw: "只有已結算、還沒收齊的活動才能停止帳單提醒",
    en: "Bill reminders can only be stopped for finalized events that aren't fully paid",
  },

  // Payment settings (Venmo)
  "Venmo 用户名格式不对（不用加 @）": {
    tw: "Venmo 使用者名稱格式不對（不用加 @）",
    en: "Invalid Venmo username (leave out the @)",
  },
  "请填写 Venmo 通知邮箱（Venmo 账户里登记的邮箱）": {
    tw: "請填寫 Venmo 通知信箱（Venmo 帳戶裡登記的信箱）",
    en: "Please enter the Venmo notification email (the email on your Venmo account)",
  },
  "Venmo 通知邮箱格式不对": { tw: "Venmo 通知信箱格式不對", en: "Invalid Venmo notification email" },
  "这个 Venmo 用户名已经是群主或其他组织者的收款账户（或 {n} 天内用过），请换一个": {
    tw: "這個 Venmo 使用者名稱已經是群主或其他組織者的收款帳戶（或 {n} 天內用過），請換一個",
    en: "This Venmo username already belongs to the Owner or another organizer (or was used in the last {n} days). Please use another.",
  },
  "这个 Venmo 通知邮箱已经是群主或其他组织者的收款账户（或 {n} 天内用过），请换一个": {
    tw: "這個 Venmo 通知信箱已經是群主或其他組織者的收款帳戶（或 {n} 天內用過），請換一個",
    en: "This Venmo notification email already belongs to the Owner or another organizer (or was used in the last {n} days). Please use another.",
  },
  "这个 Venmo 账户已经是其他人的收款账户，请换一个": {
    tw: "這個 Venmo 帳戶已經是其他人的收款帳戶，請換一個",
    en: "This Venmo account already belongs to someone else. Please use another.",
  },
  "还有 {n} 张账单没收齐，不能清空 Venmo 用户名；可以换成新的账户": {
    tw: "還有 {n} 張帳單沒收齊，不能清空 Venmo 使用者名稱；可以換成新的帳戶",
    en: "{n} bills are still unpaid, so the Venmo username can't be cleared; you can switch to a new account",
  },
  "请先在收款设置里填好 Venmo 和通知邮箱": {
    tw: "請先在收款設定裡填好 Venmo 和通知信箱",
    en: "Please fill in Venmo and the notification email in Payment settings first",
  },
  "本场收款人 {name} 还没在收款设置里填好 Venmo 和通知邮箱": {
    tw: "本場收款人 {name} 還沒在收款設定裡填好 Venmo 和通知信箱",
    en: "This event's payee, {name}, hasn't filled in Venmo and the notification email in Payment settings yet",
  },
  "这场已经结算发出账单，收款人不能再换": {
    tw: "這場已經結算發出帳單，收款人不能再換",
    en: "This event has been finalized and billed, so the payee can't change",
  },
  "群主的收款设置请在「设置 › 收款设置」里修改（需要群主密码）": {
    tw: "群主的收款設定請在「設定 › 收款設定」裡修改（需要群主密碼）",
    en: "Change the Owner's payment settings in Settings › Payment settings (needs the Owner password)",
  },

  // Members, roles
  找不到这个成员: { tw: "找不到這個成員", en: "Member not found" },
  找不到群主的成员记录: { tw: "找不到群主的成員記錄", en: "The Owner's member record wasn't found" },
  这个成员不是正常状态: { tw: "這個成員不是正常狀態", en: "This member isn't active" },
  不能停用群主本人: { tw: "不能停用群主本人", en: "The Owner can't be deactivated" },
  只能恢复已停用的成员: { tw: "只能恢復已停用的成員", en: "Only deactivated members can be restored" },
  只能删除已停用的成员: { tw: "只能刪除已停用的成員", en: "Only deactivated members can be deleted" },
  只能拒绝待审核的申请: { tw: "只能拒絕待審核的申請", en: "Only pending applications can be declined" },
  这个申请已经处理过了: { tw: "這個申請已經處理過了", en: "This application has already been handled" },
  "只能向已通过审核、留了邮箱的成员发送通知": {
    tw: "只能向已通過審核、留了信箱的成員發送通知",
    en: "Notices can only be sent to approved members who left an email",
  },
  只能给正常或已停用的成员生成链接: {
    tw: "只能給正常或已停用的成員產生連結",
    en: "Links can only be made for active or deactivated members",
  },
  "这位成员已绑定 Google 账号，不再使用专属链接": {
    tw: "這位成員已綁定 Google 帳號，不再使用專屬連結",
    en: "This member has linked a Google account and no longer uses a personal link",
  },
  这个成员目前没有有效链接: { tw: "這個成員目前沒有有效連結", en: "This member has no valid link right now" },
  "这个链接已无法显示（网站密钥换过），请点「重新生成」给他一个新链接": {
    tw: "這個連結已無法顯示（網站金鑰換過），請點「重新產生」給他一個新連結",
    en: "This link can no longer be shown (the site key changed). Tap Regenerate to give them a new one.",
  },
  "刚才有别的操作改了他的状态，请刷新页面后再试": {
    tw: "剛才有別的操作改了他的狀態，請重新整理頁面後再試",
    en: "Something else just changed this member's status. Please refresh the page and try again.",
  },
  "刚才有别的操作改了他的身份或状态，请刷新页面后再试": {
    tw: "剛才有別的操作改了他的身分或狀態，請重新整理頁面後再試",
    en: "Something else just changed this member's role or status. Please refresh the page and try again.",
  },
  "{name} 还有 ${amount} 没付清，付清或标记已付后才能删除": {
    tw: "{name} 還有 ${amount} 沒付清，付清或標記已付後才能刪除",
    en: "{name} still owes ${amount}. They can be deleted once it's paid or marked as paid.",
  },
  "{name} 还在 {date} 活动的名单上，这场还没收齐，费用还可能变。请等这场收齐归档，或者把这个人从名单上删掉，再删除成员":
    {
      tw: "{name} 還在 {date} 活動的名單上，這場還沒收齊，費用還可能變。請等這場收齊歸檔，或者把這個人從名單上刪掉，再刪除成員",
      en: "{name} is still on the list for the {date} event, which isn't fully paid and whose fees may still change. Wait until it's archived, or remove them from the list, then delete the member.",
    },
  "{name} 还在 {date} 活动的名单上，这场还没结算。请先结算这场，或者把这个人从名单上删掉，再删除成员": {
    tw: "{name} 還在 {date} 活動的名單上，這場還沒結算。請先結算這場，或者把這個人從名單上刪掉，再刪除成員",
    en: "{name} is still on the list for the {date} event, which hasn't been finalized. Finalize it, or remove them from the list, then delete the member.",
  },
  "{name} 还有管理员身份。请先「恢复」（会撤销管理员身份），再停用、删除": {
    tw: "{name} 還有管理員身分。請先「恢復」（會撤銷管理員身分），再停用、刪除",
    en: "{name} is still an admin. Restore them first (which removes the admin role), then deactivate and delete.",
  },
  "{name} 还有组织者身份。请先「恢复」（会撤销组织者身份），再停用、删除": {
    tw: "{name} 還有組織者身分。請先「恢復」（會撤銷組織者身分），再停用、刪除",
    en: "{name} is still an organizer. Restore them first (which removes the organizer role), then deactivate and delete.",
  },
  "{name} 是 {date} 活动的收款人，这场还没收齐归档。请等这场收齐归档后再删除成员": {
    tw: "{name} 是 {date} 活動的收款人，這場還沒收齊歸檔。請等這場收齊歸檔後再刪除成員",
    en: "{name} is the payee of the {date} event, which isn't fully paid and archived yet. Delete the member once it is.",
  },
  "{name} 是 {date} 活动的负责人，这场还没收齐归档。请等这场收齐归档（或把它转交给别人）后再删除成员": {
    tw: "{name} 是 {date} 活動的負責人，這場還沒收齊歸檔。請等這場收齊歸檔（或把它轉交給別人）後再刪除成員",
    en: "{name} runs the {date} event, which isn't fully paid and archived yet. Delete the member once it is (or hand the event to someone else).",
  },
  群主本来就有全部权限: { tw: "群主本來就有全部權限", en: "The Owner already has every permission" },
  只能任命状态正常的成员: { tw: "只能任命狀態正常的成員", en: "Only active members can be appointed" },
  "{name} 已经是管理员了": { tw: "{name} 已經是管理員了", en: "{name} is already an admin" },
  "{name} 已经是组织者了": { tw: "{name} 已經是組織者了", en: "{name} is already an organizer" },
  "{name} 不是管理员": { tw: "{name} 不是管理員", en: "{name} isn't an admin" },
  "{name} 不是组织者": { tw: "{name} 不是組織者", en: "{name} isn't an organizer" },
  "{name} 不是组织者或管理员": { tw: "{name} 不是組織者或管理員", en: "{name} isn't an organizer or admin" },
  "{name} 还没有关联 Google 账号。请他先用 Google 登录关联，再任命": {
    tw: "{name} 還沒有關聯 Google 帳號。請他先用 Google 登入關聯，再任命",
    en: "{name} hasn't linked a Google account yet. Ask them to sign in with Google first, then appoint them.",
  },
  "请先「恢复」这个成员（会撤销管理员身份）": {
    tw: "請先「恢復」這個成員（會撤銷管理員身分）",
    en: "Restore this member first (which removes the admin role)",
  },
  "请先「恢复」这个成员（会撤销组织者身份）": {
    tw: "請先「恢復」這個成員（會撤銷組織者身分）",
    en: "Restore this member first (which removes the organizer role)",
  },
  只有组织者或管理员可以这样做: { tw: "只有組織者或管理員可以這樣做", en: "Only organizers and admins can do this" },
  只有群主可以对群主或管理员做这个操作: {
    tw: "只有群主可以對群主或管理員做這個操作",
    en: "Only the Owner can do this to the Owner or an admin",
  },
  组织者功能还没有开放: { tw: "組織者功能還沒有開放", en: "Organizers aren't available yet" },
  这一行不在这场活动的名单上: { tw: "這一行不在這場活動的名單上", en: "This row isn't on this event's list" },
  成员编号计数器缺失: { tw: "成員編號計數器缺失", en: "The member number counter is missing" },

  // Signing in to the admin pages
  "请用群主、管理员或组织者的 Google 账号登录": {
    tw: "請用群主、管理員或組織者的 Google 帳號登入",
    en: "Please sign in with the Google account of the Owner, an admin or an organizer",
  },
  请输入群主密码: { tw: "請輸入群主密碼", en: "Please enter the Owner password" },
  群主密码不正确: { tw: "群主密碼不正確", en: "The Owner password is incorrect" },
  "你的账号没有邮箱，请联系网站维护者": {
    tw: "你的帳號沒有信箱，請聯絡網站維護者",
    en: "Your account has no email address. Please contact the site's maintainer",
  },
  "刚检查过，请等一分钟再试": {
    tw: "剛檢查過，請等一分鐘再試",
    en: "It was just checked. Please wait a minute and try again",
  },
  "这个网站没有打开备份，不能检查": {
    tw: "這個網站沒有開啟備份，不能檢查",
    en: "This website has no backups turned on, so there is nothing to check",
  },
  "刚发过验证码，请等一分钟再试": {
    tw: "剛發過驗證碼，請等一分鐘再試",
    en: "A code was just sent. Please wait a minute and try again",
  },
  "验证码没能发出，请稍后再试": {
    tw: "驗證碼沒能寄出，請稍後再試",
    en: "The code couldn't be sent. Please try again later",
  },
  "验证码已经失效，请重新发送": {
    tw: "驗證碼已經失效，請重新發送",
    en: "This code is no longer valid. Please send a new one",
  },
  验证码不对: { tw: "驗證碼不對", en: "Wrong code" },
  "还没有设置管理 PIN，请先设置": {
    tw: "還沒有設定管理 PIN，請先設定",
    en: "No admin PIN is set yet. Please set one first",
  },
  "请输入管理 PIN": { tw: "請輸入管理 PIN", en: "Please enter your admin PIN" },
  "管理 PIN 不对": { tw: "管理 PIN 不對", en: "Wrong admin PIN" },
  "管理 PIN 是 6 位数字": { tw: "管理 PIN 是 6 位數字", en: "The admin PIN is 6 digits" },
  "PIN 输错次数太多，请 15 分钟后再试，或者用邮箱验证码重新设置": {
    tw: "PIN 輸錯次數太多，請 15 分鐘後再試，或者用信箱驗證碼重新設定",
    en: "Too many wrong PINs. Try again in 15 minutes, or set a new one with a code sent by email",
  },
  密码不正确: { tw: "密碼不正確", en: "Incorrect password" },
  当前密码不正确: { tw: "目前密碼不正確", en: "The current password is incorrect" },
  "密码错误次数过多，请 {n} 分钟后再试": {
    tw: "密碼錯誤次數過多，請 {n} 分鐘後再試",
    en: "Too many wrong passwords. Please try again in {n} minutes.",
  },
  系统尚未配置群主密码: { tw: "系統尚未設定群主密碼", en: "The Owner password hasn't been set up" },
  管理链接已经设置过了: { tw: "管理連結已經設定過了", en: "The admin link has already been set up" },
  请先使用开发者登录: { tw: "請先使用開發者登入", en: "Please use the developer sign-in first" },
  "请先在这个浏览器登录 Google": {
    tw: "請先在這個瀏覽器登入 Google",
    en: "Please sign in to Google in this browser first",
  },
  "群主已经绑定了一个 Google 账号，请先解除绑定": {
    tw: "群主已經綁定了一個 Google 帳號，請先解除綁定",
    en: "The Owner already has a Google account linked. Unlink it first.",
  },
  "这个 Google 账号已经属于成员「{name}」，一个 Google 账号只能对应一个人": {
    tw: "這個 Google 帳號已經屬於成員「{name}」，一個 Google 帳號只能對應一個人",
    en: "This Google account already belongs to the member “{name}”; each Google account can belong to one person only",
  },
  "这个 Google 账号的邮箱已经登记在另一位成员（或待审核的申请）名下，请先处理那条记录或换一个账号": {
    tw: "這個 Google 帳號的信箱已經登記在另一位成員（或待審核的申請）名下，請先處理那筆記錄或換一個帳號",
    en: "This Google account's email is already registered to another member (or a pending application). Deal with that record first or use another account.",
  },
  "请输入「{phrase}」确认": { tw: "請輸入「{phrase}」確認", en: "Type “{phrase}” to confirm" },

  // 设置
  "带朋友上限请填 0–10": { tw: "帶朋友上限請填 0–10", en: "Please enter a friend limit of 0–10" },
  "补建天数请填 1–{max}": { tw: "補建天數請填 1–{max}", en: "Please enter 1–{max} days for adding past events" },
  "读取卡路里天数请填 1–{max}": {
    tw: "讀取卡路里天數請填 1–{max}",
    en: "Please enter 1–{max} days for reading calories",
  },
  "空闲账号比例请填 0–100（0 是关闭）": {
    tw: "空閒帳號比例請填 0–100（0 是關閉）",
    en: "Please enter an idle account percentage of 0–100 (0 turns it off)",
  },
  球馆账号显示方式不对: { tw: "球館帳號顯示方式不對", en: "Invalid way to show venue accounts" },
  "请填 iCloud 快捷指令链接（https://www.icloud.com/shortcuts/…）": {
    tw: "請填 iCloud 捷徑連結（https://www.icloud.com/shortcuts/…）",
    en: "Please enter an iCloud Shortcut link (https://www.icloud.com/shortcuts/…)",
  },
  "版本号请填 1–999": { tw: "版本號請填 1–999", en: "Please enter a version number of 1–999" },
  请选择模型: { tw: "請選擇模型", en: "Please choose a model" },
  请选择思考强度: { tw: "請選擇思考強度", en: "Please choose a thinking effort" },
  请选择平台: { tw: "請選擇平台", en: "Please choose a platform" },
  "网站标题最多 {n} 个字": { tw: "網站標題最多 {n} 個字", en: "Site titles can be at most {n} characters" },
  问候语的显示方式不对: { tw: "問候語的顯示方式不對", en: "Invalid greeting style" },
  桌面图标名称格式不对: { tw: "桌面圖示名稱格式不對", en: "Invalid home-screen icon name" },
  排行榜格式不对: { tw: "排行榜格式不對", en: "Invalid leaderboard settings" },
  没有这个配色: { tw: "沒有這個配色", en: "No such color scheme" },
  没有这个透明度: { tw: "沒有這個透明度", en: "No such transparency level" },
  "截止前提醒请填 1–72 小时": {
    tw: "截止前提醒請填 1–72 小時",
    en: "Please enter 1–72 hours for the deadline reminder",
  },
  "账单提醒时间请选 0–23 点": { tw: "帳單提醒時間請選 0–23 點", en: "Please pick an hour of 0–23 for bill reminders" },
  "结算期限请填 1–{max} 小时": {
    tw: "結算期限請填 1–{max} 小時",
    en: "Please enter a finalize deadline of 1–{max} hours",
  },
  "AI 模型和上限由网站统一设置": {
    tw: "AI 模型和上限由網站統一設定",
    en: "The AI models and limit are set for the whole site",
  },
  "每月预算请填 1–{max} 的整数，或者留空": {
    tw: "每月預算請填 1–{max} 的整數，或者留空",
    en: "Please enter a whole number from 1 to {max} for the monthly budget, or leave it empty",
  },
  "AI 每天上限请填 {min}–{max}": {
    tw: "AI 每天上限請填 {min}–{max}",
    en: "Please enter an AI daily limit of {min}–{max}",
  },
  "没有查到 AI 模型，请稍后再试": {
    tw: "沒有查到 AI 模型，請稍後再試",
    en: "No AI models were found. Please try again later.",
  },
  "没有查到 Azure 上的模型，请稍后再试": {
    tw: "沒有查到 Azure 上的模型，請稍後再試",
    en: "No models were found on Azure. Please try again later.",
  },
  没有这个表: { tw: "沒有這個表", en: "No such table" },
  诊断分页编号无效: { tw: "診斷分頁編號無效", en: "Invalid diagnostics page number" },
  请选择开启或关闭诊断: { tw: "請選擇開啟或關閉診斷", en: "Please choose to turn diagnostics on or off" },

  // Telegram
  "还没有配置 Telegram 机器人：请群主在设置里填上机器人的 token": {
    tw: "還沒有設定 Telegram 機器人：請群主在設定裡填上機器人的 token",
    en: "No Telegram bot is set up yet: the Owner needs to enter the bot's token in Settings",
  },
  "连接 Telegram 失败：{reason}": { tw: "連接 Telegram 失敗：{reason}", en: "Couldn't connect to Telegram: {reason}" },
  "设置 Telegram 回调失败：{reason}": {
    tw: "設定 Telegram 回呼失敗：{reason}",
    en: "Couldn't set up the Telegram webhook: {reason}",
  },
  "这个网站的机器人由 GitHub secret 设置，不能在这里改": {
    tw: "這個網站的機器人由 GitHub secret 設定，不能在這裡改",
    en: "This site's bot is set by a GitHub secret and can't be changed here",
  },
  "token 格式不对：应该是 BotFather 给的「数字:字母」那一串": {
    tw: "token 格式不對：應該是 BotFather 給的「數字:字母」那一串",
    en: "Invalid token: it should be the “numbers:letters” string from BotFather",
  },
  "Telegram 不认这个 token：{reason}": {
    tw: "Telegram 不認這個 token：{reason}",
    en: "Telegram doesn't accept this token: {reason}",
  },
  "发送失败：请先连接 Telegram，或检查机器人是否被停用": {
    tw: "發送失敗：請先連接 Telegram，或檢查機器人是否被停用",
    en: "Couldn't send: connect Telegram first, or check whether the bot was blocked",
  },

  // Starting a group (directory.ts)
  请填写群名称: { tw: "請填寫群名稱", en: "Enter the group's name" },
  "群名称最多 {n} 个字": { tw: "群名稱最多 {n} 個字", en: "The group's name can be at most {n} characters" },
  请填写在哪里打球: { tw: "請填寫在哪裡打球", en: "Enter where you play" },
  "打球的地方最多 {n} 个字": { tw: "打球的地方最多 {n} 個字", en: "Where you play can be at most {n} characters" },
  请介绍一下你的群: { tw: "請介紹一下你的群", en: "Tell us about your group" },
  "介绍最多 {n} 个字": { tw: "介紹最多 {n} 個字", en: "The introduction can be at most {n} characters" },
  请选择大概多少人: { tw: "請選擇大概多少人", en: "Choose about how many people" },
  你已经有一个建群申请了: { tw: "你已經有一個建群申請了", en: "You already have an application to start a group" },
  "现在等待审核的申请太多了，请过几天再试": {
    tw: "現在等待審核的申請太多了，請過幾天再試",
    en: "Too many applications are waiting right now. Please try again in a few days.",
  },
  // 管理 (manage.ts)
  "最多写 {n} 个字": { tw: "最多寫 {n} 個字", en: "At most {n} characters" },
  请写一下原因: { tw: "請寫一下原因", en: "Please say why" },
  请写点什么: { tw: "請寫點什麼", en: "Please write something" },
  找不到这个申请: { tw: "找不到這個申請", en: "No such application" },
  "这条标记已经处理过了，请刷新页面": {
    tw: "這條標記已經處理過了，請重新整理頁面",
    en: "This flag has already been handled. Refresh the page.",
  },
  "这个申请已经处理过了，请刷新页面": {
    tw: "這個申請已經處理過了，請重新整理頁面",
    en: "This application has already been decided. Refresh the page.",
  },
  "请先同意《群主须知》": { tw: "請先同意《群主須知》", en: "Please agree to the Owner's guidelines first" },
  "请先用 Google 登录": { tw: "請先用 Google 登入", en: "Please sign in with Google first" },
  请填写正确的邮箱: { tw: "請填寫正確的信箱", en: "Enter a valid email address" },
  你没有审核的权限: { tw: "你沒有審核的權限", en: "You can't review applications" },
  卡路里快捷指令由网站统一设置: {
    tw: "卡路里捷徑由網站統一設定",
    en: "The calories Shortcut is set once for the whole website",
  },
  只有超级管理员和网站管理员能做这个操作: {
    tw: "只有超級管理員和網站管理員能做這個操作",
    en: "Only the super admin and the site admins can do this",
  },
  超级管理员不用再任命: { tw: "超級管理員不用再任命", en: "The super admin needs no other role" },
  请填写标题和内容: { tw: "請填寫標題和內容", en: "Give it a subject and a message" },
  公告太长了: { tw: "公告太長了", en: "The announcement is too long" },
  "刚发过同样标题的公告，请过几分钟再发": {
    tw: "剛發過同樣標題的公告，請過幾分鐘再發",
    en: "An announcement with this subject was just sent. Wait a few minutes before sending it again",
  },
  只有超级管理员能做这个操作: {
    tw: "只有超級管理員能做這個操作",
    en: "Only the super admin can do this",
  },
  "不能审核自己的申请，请等其他人处理": {
    tw: "不能審核自己的申請，請等其他人處理",
    en: "You can't review your own application. Someone else has to.",
  },
  "群号只能用小写字母、数字和中间的 -，并以字母开头": {
    tw: "群號只能用小寫字母、數字和中間的 -，並以字母開頭",
    en: "A group ID has only lowercase letters, numbers and - in between, and starts with a letter",
  },
  "群号要 4 到 30 个字符": { tw: "群號要 4 到 30 個字元", en: "A group ID must be 4 to 30 characters" },
  "这个群号已经有人用了，请换一个": {
    tw: "這個群號已經有人用了，請換一個",
    en: "This group ID is taken. Choose another.",
  },
  "没有找到这个群，请检查群号": {
    tw: "沒有找到這個群，請檢查群號",
    en: "No group has this ID. Check it and try again.",
  },
  "这个群已经停用，有问题请联系网站维护者": {
    tw: "這個群已經停用，有問題請聯絡網站維護者",
    en: "This group has been stopped. Contact the site's maintainer with any questions.",
  },
  找不到这个群: { tw: "找不到這個群", en: "No such group" },
  没有这个颜色: { tw: "沒有這個顏色", en: "No such colour" },
  你不在这个群里: { tw: "你不在這個群裡", en: "You are not in this group" },
  要先申请并通过审核才能建群: {
    tw: "要先申請並通過審核才能建群",
    en: "You need an approved application before starting a group",
  },
  "这个群用账号登录，不用密码": {
    tw: "這個群用帳號登入，不用密碼",
    en: "This group is entered with your account, not a password",
  },
  "这个群号刚刚被别的群用了，请拒绝这个申请并请申请人换一个": {
    tw: "這個群號剛剛被別的群用了，請拒絕這個申請並請申請人換一個",
    en: "That group ID was just taken by another group. Please reject this application and ask the applicant to pick another.",
  },
  "这个申请已经处理过了，或者别人正在处理，请刷新页面": {
    tw: "這個申請已經處理過了，或者別人正在處理，請重新整理頁面",
    en: "This application has been handled, or someone else is handling it. Please refresh the page.",
  },
  "这个申请不完整，不能建群": {
    tw: "這個申請不完整，不能建群",
    en: "This application is incomplete, so the group can't be made",
  },
  "还没有设置安全 PIN，请先设置": {
    tw: "還沒有設定安全 PIN，請先設定",
    en: "No security PIN is set yet. Please set one first.",
  },
  "安全 PIN 不对": { tw: "安全 PIN 不對", en: "Wrong security PIN" },
  "当前的安全 PIN 不对": { tw: "目前的安全 PIN 不對", en: "The current security PIN is wrong" },
  "这个改名申请已经处理过了，或者群主又改了，请刷新页面": {
    tw: "這個改名申請已經處理過了，或者群主又改了，請重新整理頁面",
    en: "This rename request has been handled or replaced. Please refresh the page.",
  },
  "不能审核自己群的改名申请，请等其他人处理": {
    tw: "不能審核自己群的改名申請，請等其他人處理",
    en: "You can't review your own group's rename. Please wait for someone else.",
  },
  这个群还不能删除: { tw: "這個群還不能刪除", en: "This group can't be deleted yet" },
  请输入这个群的群号来确认: { tw: "請輸入這個群的群號來確認", en: "Type the group's ID to confirm" },
  这个网站不能删除群: { tw: "這個網站不能刪除群", en: "Groups can't be deleted on this site" },
  请选择时区: { tw: "請選擇時區", en: "Please choose a time zone" },
  这个网站的时区不能改: { tw: "這個網站的時區不能改", en: "This site's time zone can't be changed" },
  "最近两次申请都没有通过，请过几天再申请": {
    tw: "最近兩次申請都沒有通過，請過幾天再申請",
    en: "Your last two applications were not approved. Please apply again in a few days.",
  },
  这个群还没有群主: { tw: "這個群還沒有群主", en: "This group has no Owner yet" },
  只能交给这个群现在的管理员: {
    tw: "只能交給這個群現在的管理員",
    en: "The group can only go to one of its current admins",
  },
  没有等你接受的邀请: { tw: "沒有等你接受的邀請", en: "There is no invitation waiting for you" },
  "这个邀请已经失效，请让群主再发一次": {
    tw: "這個邀請已經失效，請讓群主再發一次",
    en: "This invitation is no longer valid. Ask the Owner to send it again.",
  },
  "刚才有别的操作改了群主或管理员，请刷新页面后再试": {
    tw: "剛才有別的操作改了群主或管理員，請重新整理頁面後再試",
    en: "The Owner or an admin was just changed by something else. Refresh the page and try again.",
  },
  请填写新群主账号的邮箱: { tw: "請填寫新群主帳號的電子郵件", en: "Enter the email of the new Owner's account" },
  这个邮箱不是这个群现在的管理员: {
    tw: "這個電子郵件不是這個群現在的管理員",
    en: "This email is not one of the group's current admins",
  },
  // 登录方式 (logins.ts)
  "一个账号只能有一个 Google 和一个 Apple 登录方式": {
    tw: "一個帳號只能有一個 Google 和一個 Apple 登入方式",
    en: "An account can have one Google and one Apple sign-in method",
  },
  这个登录方式已经绑定在另一个账号上: {
    tw: "這個登入方式已經綁定在另一個帳號上",
    en: "This sign-in method is already linked to another account",
  },
  "这是注册账号时用的登录方式，不能解绑": {
    tw: "這是註冊帳號時用的登入方式，不能解除綁定",
    en: "This is the sign-in method the account was made with, so it can't be unlinked",
  },
  请选择登录方式: {
    tw: "請選擇登入方式",
    en: "Choose a sign-in method",
  },
  // 比赛 (tournament.ts)
  "已经抽签，不能再改计分": { tw: "已經抽籤，不能再改計分", en: "The draw is done, so the scoring can't change." },
  只有组织者可以抽签: { tw: "只有組織者可以抽籤", en: "Only the organizer can do the draw." },
  这个活动不用选搭档: { tw: "這個活動不用選搭檔", en: "This event doesn't use partners." },
  "已经抽签，不能再换搭档": { tw: "已經抽籤，不能再換搭檔", en: "The draw is done, so partners can't change." },
  请先报名: { tw: "請先報名", en: "Please sign up first." },
  搭档不能是自己: { tw: "搭檔不能是自己", en: "You can't be your own partner." },
  "这位群友已经有搭档了，或者不能报名": {
    tw: "這位群友已經有搭檔了，或者不能報名",
    en: "That member already has a partner or can't sign up.",
  },
  这个活动不是比赛: { tw: "這個活動不是比賽", en: "This event isn't a tournament." },
  现在的队数不能用这种赛制: { tw: "現在的隊數不能用這種賽制", en: "This many sides can't play that format." },
  这场的对手还没定: { tw: "這場的對手還沒定", en: "It isn't decided yet who plays this match." },
  "后面的比赛已经有比分了，这个改动会换掉对手，不能改": {
    tw: "後面的比賽已經有比分了，這個改動會換掉對手，不能改",
    en: "A later match already has a score, and this change would replace who played it.",
  },
  "已经抽签，不用再确认名单": {
    tw: "已經抽籤，不用再確認名單",
    en: "It has been drawn already, so the list needn't be confirmed.",
  },
  报名截止后才能确认名单: { tw: "報名截止後才能確認名單", en: "The list can be confirmed once sign-up has closed." },
  请先确认名单: { tw: "請先確認名單", en: "Please confirm the list first." },
  只有组织者可以确认名单: { tw: "只有組織者可以確認名單", en: "Only the organizer can confirm the list." },
  "请填写每人报名费（美元）": { tw: "請填寫每人報名費（美元）", en: "Please enter the entry fee per player (USD)." },
  "报名费超过 ${max}，请检查是否多打了一个 0": {
    tw: "報名費超過 ${max}，請檢查是否多打了一個 0",
    en: "The entry fee is over ${max}. Please check for an extra 0.",
  },
  "已经结算，不能再改报名费": {
    tw: "已經結算，不能再改報名費",
    en: "Already finalized, so the entry fee can't change.",
  },
  "对面没来，请组织者来记": {
    tw: "對面沒來，請組織者來記",
    en: "If the other side didn't come, ask the organizer to record it",
  },
  报名截止后才能抽签: { tw: "報名截止後才能抽籤", en: "The draw opens once sign-up has closed." },
  "已经有比分了，不能重新抽签": {
    tw: "已經有比分了，不能重新抽籤",
    en: "There are scores already, so it can't be drawn again.",
  },
  "至少要 {n} 队才能比赛，现在有 {m} 队": {
    tw: "至少要 {n} 隊才能比賽，現在有 {m} 隊",
    en: "The draw needs at least {n} teams; there are {m} now.",
  },
  请说一句或写一句这场打得怎么样: {
    tw: "請說一句或寫一句這場打得怎麼樣",
    en: "Say or write how the match went first.",
  },
  "没有看懂，请换个说法或手动填写": {
    tw: "沒有看懂，請換個說法或手動填寫",
    en: "That couldn't be understood. Try other words, or fill it in by hand.",
  },
  "AI 记比分还没有开通，请手动填写": {
    tw: "AI 記比分還沒有開通，請手動填寫",
    en: "AI score entry isn't available. Please fill it in by hand.",
  },
  "今天的 AI 记比分已经用完（每天最多 {n} 次），请手动填写，明天再用": {
    tw: "今天的 AI 記比分已經用完（每天最多 {n} 次），請手動填寫，明天再用",
    en: "Today's AI score entries are used up (at most {n} a day). Please fill it in by hand and try again tomorrow.",
  },
  还没有抽签: { tw: "還沒有抽籤", en: "The draw hasn't been made yet." },
  只有组织者可以一次记几场比分: {
    tw: "只有組織者可以一次記幾場比分",
    en: "Only the organizer can enter several scores at once.",
  },
  现在没有要记的比分: { tw: "現在沒有要記的比分", en: "No match is waiting for a score." },
  请填比分: { tw: "請填比分", en: "Enter the score." },
  找不到这场比赛: { tw: "找不到這場比賽", en: "That match can't be found." },
  只有这场比赛的人可以记比分: {
    tw: "只有這場比賽的人可以記比分",
    en: "Only the players in this match can enter its score.",
  },
  "比分已经确认，要改请找组织者": {
    tw: "比分已經確認，要改請找組織者",
    en: "The score is confirmed. Ask the organizer to change it.",
  },
  "比分不对，请按这场的计分规则核对": {
    tw: "比分不對，請按這場的計分規則核對",
    en: "That score isn't possible under this match's scoring.",
  },
  "比分刚刚有了变化，请刷新后再看": {
    tw: "比分剛剛有了變化，請重新整理後再看",
    en: "The score just changed. Refresh and look again.",
  },
  这场比分不用确认了: { tw: "這場比分不用確認了", en: "This score no longer needs confirming." },
  要由对面的人确认: { tw: "要由對面的人確認", en: "The other side has to confirm." },
};
