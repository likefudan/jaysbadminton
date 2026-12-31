# 给另一个群开独立站点

每个群一个独立站点：自己的 Worker、自己的 D1 数据库、自己的域名和 Telegram 机器人，代码和 Jay's 正式站是同一份。两个站点的数据完全分开。

站点列在仓库根目录的 `sites.json` 里，每个站点一行：

```json
[{ "id": "sbbc", "domain": "sbbc.llmat.dev", "name": "SBBC 羽毛球", "icon": "blue" }]
```

- `id`：站点代号，定了就不要改（Worker 叫 `jaysbadminton-<id>`，数据库同名，密钥也由它算出来）。
- `domain`：站点地址，用 `llmat.dev` 的子域名最省事。
- `name`：网站名，群主可以在设置里改。
- `sponsor`（可不写）：页脚「AI 服务由 … 赞助」那一行。不写就和正式站一样（Z3 Enterprise）；写 `null` 不显示；写 `{ "name": "…", "url": "https://…" }` 换成别的赞助商。
- `icon`（可不写）：图标颜色。不写就是正式站的珊瑚色；写 `"blue"`、`"green"` 或 `"purple"` 用 `src/web/public/site-icons/<颜色>/` 里的蓝色、绿色或淡紫色图标（标签页、主屏幕 App、分享卡、链接预览和顶栏 logo 都换）。要别的颜色，先用 `node scripts/site-icons.cjs <名字> <浅色> <深色> <山的颜色>` 生成一套。

每次发布（Actions → Release，「站点」默认 `all`，也可以只选几个，如 `sbbc, groups`）对选中的每个站点各做一遍：备份数据库（`db-encrypted-<id>-<版本>`，用 `BACKUP_KEY` 加密）、迁移、部署、冒烟测试、给这个站点的群主和管理员发更新通知。

## 共用的两个 GitHub secret（只设一次）

- `SITES_KEY`：一串随机字符（例如 `openssl rand -base64 32`）。每个站点的加密密钥由它和站点代号算出来，所以它就是所有站点的密钥备份，丢了站点里的链接就打不开了，请存进密码管理器。
- `SITES_ADMIN_PASSWORD`：新站点第一次设置用的群主密码。群主设置好以后在「设置」里改成自己的。以后改这个 secret 会把所有站点的群主密码重置成它。

没有这两个 secret 时，发布照常进行，只是跳过这些站点。

## 加一个新站点

1. 在 `sites.json` 加一行，合并，然后发布。第一次发布会自动建 Worker、数据库和域名。
2. Google 登录：Google Cloud → 凭据 → 现有的 OAuth 客户端 → 已获授权的重定向 URI，加上 `https://<domain>/api/auth/google/callback`。
3. Google Maps key 如果限制了网站来源，加上 `https://<domain>/*`。
4. 收 Venmo 邮件：Cloudflare → `llmat.dev` → Email Routing，给子域名 `<domain>` 开启邮件路由，再加规则 `venmo@<domain>` → Send to a Worker → `jaysbadminton-<id>`。
5. 新群现在都在 Rally 上申请和建立，群主就是申请人的 Google 账号。单独的网站没有首次设置页，群主要由网站维护者写进数据库（本地的写法见 `scripts/seed-owner.mjs`）。群主用 Google 登录后在「设置」里：改密码（开始时是 `SITES_ADMIN_PASSWORD`）、填 Venmo、在「Telegram 通知」里粘贴自己用 @BotFather 建的机器人 token 并连接。
6. 群主在自己的 Gmail 里加过滤器，把 `venmo@venmo.com` 的邮件转发到 `venmo@<domain>`。

站点的加密密钥不需要另外备份：它由 GitHub secret `SITES_KEY` 生成，每次部署都会核对。

## 所有群的网站：badminton.llmat.dev/g/…

`sites.json` 里 `"groups": true` 的那一行（`groups`）不是一个群，而是装下所有新群的网站：群主申请时把群名称、群号、颜色都填好，审批通过时群自动建好，不用再加站点。每个群有一个永久编号（Jay's 0、SBBC 1、Coco 2、Be With You 3，新群从 4 起，停用了也不给别的群用）；群名可以改，改了要审核，群号和编号不变。这里的群没有群主密码：群主用账号登录，改收款账户、永久删除这类危险操作用 6 位数字的「安全 PIN」确认，PIN 用发到群主邮箱的验证码设置和重设。

- 它和「总入口」共用 `badminton.llmat.dev`。总入口（`ops/`）仍是这个域名的主人，这个 Worker 用路由排在它前面，只接 `/g/*`、`/groups*` 和自己需要的文件和接口（清单在 `scripts/site-config.mjs`），其余的照旧由总入口回答。
- 从独立站点搬过来的群（Actions → Move group），旧网址会跳到新网址。Jay's 和 `sites.json` 里写了 `"keepsAddress": true` 的群，旧网址还能直接用：在 `<旧域名>/*` 加一条路由到这个 Worker，打开的是同一个群、同一份数据，旧的桌面图标、登录和推送都照常。发布时会保留这些路由（`scripts/worker-routes.mjs`），旧域名和旧 Worker 不要删。
- 每个群的数据在自己的 Durable Object 里，群的名单（directory）也是。它们每周自己备份到 R2 的 `jaysbadminton-groups`；恢复用 Actions → Group backups（site 选 `groups`），不用发布网站的「恢复」。D1 里只有谁登录了。
- 每次发布之后，以及每天一次（Actions → Group check），会把所有的群检查一遍：数据库有没有升级到这个版本、每周备份有没有按时做、定时任务（催款、截止、提醒）有没有在跑。有问题时开发者的 Telegram 群会收到是哪个群、什么问题。某个群升级失败时，这次发布会显示失败：别的群照常，这个群要修好才能打开。
- 不发更新通知，因为网站本身没有群主。

第一次发布之前：

1. Google 登录的重定向 URI 加上 `https://badminton.llmat.dev/api/auth/google/callback`。
2. 用 @BotFather 新建一个机器人，token 存成 GitHub secret `GROUPS_TELEGRAM_BOT_TOKEN`（不能和别的站点共用）。没有它网站照常能用，只是各群要自己建机器人。

第一次发布之后：收 Venmo 邮件，给 `badminton.llmat.dev` 开启邮件路由和子地址（subaddressing），加规则 `venmo@badminton.llmat.dev` → Send to a Worker → `jaysbadminton-groups`。每个群的地址是 `venmo+<群网址>@badminton.llmat.dev`。

## Rally 的测试站：badminton-staging.llmat.dev

和 `badminton.llmat.dev` 的结构完全一样，用来在发布之前试 Rally 的全部功能（我的群、活动、我的、管理、从 Rally 进群）。它不在 `sites.json` 里，不参加发布，定义在 `scripts/sites.mjs`，每次合并到 main 由 CI 的 `deploy-test-rally` 部署。

- 所有群的网站：Worker `jaysbadminton-groups-test`，有自己的 D1、Durable Object 和 R2（`jaysbadminton-groups-test`），路由和正式站同一份清单（`scripts/site-config.mjs`）。
- Rally：Worker `jaysbadminton-rally-test`（`scripts/rally-config.mjs --test`），是这个网址的自定义域名，有自己的用户名单和签名密钥，只认识上面这一个网站，不会去问正式站的任何群。页面右上角有紫色的「测试站」。
- 和正式站的数据、登录、密钥都不相通。里面的群是测试用的，在 `badminton-staging.llmat.dev/groups` 申请和建群。
- 没有 Telegram 机器人，也不收 Venmo 邮件。

第一次部署之前，Google 登录的重定向 URI 加上 `https://badminton-staging.llmat.dev/auth/callback` 和 `https://badminton-staging.llmat.dev/api/auth/google/callback`。

原来的测试站 `staging.jaysbadminton.llmat.dev` 不再更新（2026-12-29 起合并到 `main` 只部署这个测试站），它的数据还留着。备份恢复演练（Actions → Group backups，站点选 `test`）也在这个测试站上做。
