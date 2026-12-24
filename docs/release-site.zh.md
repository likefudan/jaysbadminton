# 总入口 Rally 和发布管理网站

https://badminton.llmat.dev 的首页是所有群的总入口 **Rally约球**（英文 Badminton Rally，下面简称 Rally）：任何人用 Google 登录后，看到这个账号加入的群和近期活动（底部导航：我的群 / 活动 / 我的）。

**发布管理网站**（站点管理 / Release Service）只在自己的网址 https://badminton-release.llmat.dev ，Rally 上没有入口，它也不链接回 Rally。下面说的都是它。

两者是同一份代码（`ops/`），但从 2026-12-24 起是两个 Worker（Ke Li：「rally需要发布」「发布网站用独立的」）：

- 发布管理网站 = `jaysbadminton-ops`（`ops/wrangler.jsonc`），合并到 main 时自动部署（CI 的 `deploy-ops`）。它自己不能靠自己发布，所以不跟着正式版走。
- Rally = `jaysbadminton-rally`（`scripts/rally-config.mjs` 从上面的配置生成 `ops/wrangler.rally.json`），**跟着站点 `groups`（Rally约球，同一个网址）一起发布**：在发布网站上发布 `groups` 时，CI 先发各群的网站，再发 Rally，然后检查 `https://badminton.llmat.dev/health` 报的版本。它挂在路由 `badminton.llmat.dev/*` 上，排在 `jaysbadminton-ops` 的自定义域名前面（自定义域名留着，是这个网址的 DNS 记录，不能删）；各群网站更具体的路由（`/g/*` 等）又排在 Rally 前面。用户名单、各群信任的签名密钥、App 的退出记录都在 `jaysbadminton-ops` 的 Durable Object `OpsUsers` 里，Rally 通过 `script_name` 用同一个，不搬数据。
- Rally 第一次发布之前，badminton.llmat.dev 仍由 `jaysbadminton-ops` 回答（也就是 main 上的代码）。第一次发布后网页上的登录要重新登一次（Rally 有自己的 `OPS_SESSION_KEY`），App 不受影响。

用手机或电脑打开 https://badminton-release.llmat.dev ，用 Google 登录。GitHub secret `OPS_EMAIL` 里的邮箱是超级管理员（Ke Li），什么都能做。

## 用户和权限

- 其他人用 Google 登录后只看到一张申请表（名字 + 可不填的说明），看不到任何站点、版本或部署信息。提交后开发群收到一条「📝 谁 申请使用发布管理网站」。
- 超级管理员在首页「用户和权限」（有新申请时带红色数字）里处理：**批准（只读）**、**批准为发布工程师**、**拒绝**；之后可以随时改为只读、设为发布工程师、取消权限；被拒绝或取消的人不能再申请，「删除」后可以重新申请。只有超级管理员能看到和改这里。
- **只读**：能看整个页面（新改动、各站点版本、所有版本和发布说明、最近的部署），但没有发布按钮，也不能选版本。
- **发布工程师**：和超级管理员一样可以发布、回滚、恢复备份，只是不能管理用户。开发群的发布通知会写是谁开始的。
- 权限每次请求都重新读，取消后对方马上不能再用（不用等 7 天的登录过期）。名单存在这个 Worker 自己的 Durable Object（`OpsUsers`）里，不需要另外设置；最多 200 个账号（含申请中的）。

- **新版本可以发布**：main 上还没发布的改动。勾选要发布的站点，按「发布 v…」。测试站的 CI 没通过时按钮是灰的。发布的就是页面上列出的这些改动：如果页面打开之后 main 上又合并了新的改动，会提示并刷新，看过再按一次。
- **各站点**：每个站点正在跑的版本（读它的 `/api/health`）、能不能打开、落后几个版本。「升到最新」把最新版本发到这个站点；「更换版本」可以选别的版本，包括回滚。早于这个站点数据库迁移的版本会锁住（要先恢复备份，见 README「回滚的限制」）；只加新表、旧版本不读的迁移列在 `scripts/rollback-safe-migrations.json` 里，不会锁，回到旧版本时 Release 先把它们放到一边，下次升级再执行一次，CI 部署前还会再检查一次。换到已有的版本不再重跑测试（它当初在 main 上通过了）。`v2026.11.09` 和更早的版本太旧，不能在这里换（见 README「回滚」）。站点还没用新流程发布过时显示「版本未知」，发布一次之后就有了。
- **最近的部署**：每次部署到了哪些站点，点开看 GitHub 上的运行记录。有站点失败时，每个站点后面各有 ✓ 或 ✗。

每个按钮做的事和在 GitHub → Actions → Release 里手动运行完全一样：先备份每个选中站点的数据库，再迁移、部署、冒烟测试、发更新通知。代码在 `ops/`，发布管理网站合并到 main 时自动部署（CI 的 `deploy-ops`），它不跟着正式版发布走（Rally 跟着 `groups` 发布，见上）；它部署失败不会挡住正式站发布，开发者的 Telegram 群会收到一条提醒。

## 更换 Rally 的签名钥匙

Rally 向各个群证明「登录的人是谁」、给 App 发通行证，用的是同一把签名钥匙（ES256）。它第一次用到时自动生成，存在 `OpsUsers` 这个 Durable Object 里（键 `hubkey`），公开的一半在 `https://badminton.llmat.dev/.well-known/jwks.json`。平时不用管它。

**只有怀疑钥匙泄露了才更换。** 超级管理员在发布网站首页点「用户和权限」，拉到最下面「Rally 的签名钥匙」，点「更换签名钥匙」并确认。

更换之后：

- 旧钥匙的私钥马上删掉，新的问题和通行证都用新钥匙签。别的 Worker 实例最多再用旧钥匙 1 分钟（它们每分钟重读一次）。
- 旧钥匙的公钥在 jwks.json 里再留 5 分钟（`HUB_KEY_OVERLAP_MS`），让刚签出去的东西还能通过；群那边缓存的公钥最多 10 分钟后也会换掉。所以这几分钟里 Rally 的「群组」「活动」偶尔会提示有的群读不到，再试一次就好。
- 用旧钥匙签的 App 通行证全部失效：App 里的每个人要重新登录一次。网页上已经登录的人不受影响。
- 日志里只记是谁换的、新旧钥匙编号的前 8 位，不记钥匙本身。

不需要重新发布任何站点。

## 第一次设置（只做一次）

1. **GitHub 令牌**：GitHub → 右上角头像 → Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token。Repository access 选 Only select repositories → `jaysbadminton`；Permissions 里 Actions 选 Read and write，Contents 选 Read-only。有效期可以选 1 年（到期后重新生成一个，替换下面的 secret）。生成后复制。
2. 仓库 → Settings → Secrets and variables → Actions → New repository secret：
   - `OPS_GITHUB_TOKEN`：上一步的令牌。
   - `OPS_EMAIL`：超级管理员的 Google 邮箱（批准别人、给发布工程师权限的人）。
3. **Google 登录**：Google Cloud → APIs & Services → Credentials → 现有的 OAuth 客户端 → Authorized redirect URIs 加上 `https://badminton.llmat.dev/auth/callback` 和 `https://badminton-release.llmat.dev/auth/callback`。
4. 重新运行一次 main 上的 CI（或者等下一次合并），secret 就会推到网站上。

登录密钥 `OPS_SESSION_KEY` 由 CI 第一次部署时自动生成，不需要备份（丢了只是要重新登录）。登录 7 天有效；「退出」只清这台设备的登录，要让所有设备的登录马上失效，在 Cloudflare 里删掉这个 Worker 的 `OPS_SESSION_KEY` 再重新运行一次 main 上的 CI。

GitHub 令牌到期后页面会显示「GitHub …: 401」，按第 1、2 步换一个新的就行；建议在到期前设一个提醒。这个令牌除了发布，还能删除 Actions 的运行记录和产物（数据库备份就在里面），所以 `BACKUP_KEY` 和重要的备份最好自己另存一份。

## 恢复备份并换版本

被锁住（「需恢复 🔒」）的版本也可以选：按钮变成红色的「恢复备份并换到 …」，确认时要输入站点代号（例如 `jays`）。然后 Actions 里的 Restore 工作流会：先把这个站点现在的数据库加密备份（Artifacts，保存 90 天）；用 Cloudflare D1 的时间回溯把数据库恢复到它第一次执行这个版本没有的迁移之前一分钟（只能回到 30 天以内）；再用 Release 把这个版本发到这个站点。恢复点之后这个站点的报名、付款和设置改动会丢失，其他站点不受影响。开始时开发群会收到通知。
