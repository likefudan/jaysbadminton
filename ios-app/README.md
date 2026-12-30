# Badminton Rally: the iPhone app

One app for every group (Ke Li 2026-12-08). It is a [Capacitor](https://capacitorjs.com/) shell: each
group stays its own website (Worker + D1), and the app shows that website. What the app adds is what a
web page can't do on an iPhone, and what the App Store asks of an app (guideline 4.2):

| Feature | Where | Status |
| --- | --- | --- |
| One sign-in for every group (Ke Li 2026-12-09, 方案 A): the app signs in once with Apple or Google, on the website's own page for it (Rally's 群组 page, signed out; its buttons open the phone's Apple / Google sheet, and the 总入口, badminton.llmat.dev, gives the app its pass). From then on the app opens Rally's pages and every group already signed in (a two-minute note from the 总入口, `POST /api/auth/app`); opening the app goes to Rally's 活动, every group's (Ke Li 2026-12-26; before, the group open last time). Signing out is of every group | `www/launcher.js`, `ops/src/app.ts`, `src/web/native.ts` (`appAccountSignIn`, `appStart`), `src/web/pages/Groups.tsx`, `src/worker/googleAuth.ts` | built |
| Sign in with Apple (App Store 4.8) and with the phone's Google account | `src/web/native.ts` → `POST /api/auth/native/apple` / `google` | built, Google needs the iOS client ID |
| Push through Firebase (FCM → APNs): 个人信息 › 推送通知 turns it on per group; a tap opens the page, of any group | `src/web/Push.tsx`, `native.ts`, `src/worker/fcm.ts` | built, needs `GoogleService-Info.plist` + `FCM_SERVICE_ACCOUNT` |
| Read calories from Apple Health with one tap (no Shortcut) | `ios/App/App/CapacitorView.swift` (CaloriesPlugin), `src/web/Calories.tsx` | built |
| Join a group by scanning its QR code (its share card, an event link) or by its 群号: the website's 加群 page, whose 扫二维码 opens the phone's scanner in the app | `src/web/pages/Groups.tsx` (`Join`), `appScan` in `src/web/native.ts` (`@capacitor/barcode-scanner`) | built |
| The app's version in 问题反馈's 设备信息 (「App: ios 1.0 (12)」; Ke Li 2026-12-30): Capacitor's App plugin answers the website's page | `@capacitor/app`, `src/web/public/device.js` | built, in the app from the next package on |
| App icon and launch screen: the coral shuttlecock of the sites, on the sites' warm white | `ios/App/App/Assets.xcassets` | built |

**No pages in the package** (Ke Li 2026-12-25: the app and the website stay the same, and a change is made
once). Everything people see is a page of the website (`src/web`), the same in a browser and in the app; what
only a phone can do is reached from those pages through `src/web/native.ts`. `www/` holds the app's first page,
which shows nothing: it keeps the app's pass, opens the website signed in, and opens the page a notification
or a widget asked for. The one thing it draws is 「连不上网」 with 再试一次, when the website can't be reached.
`test/appShell.test.ts` fails when the package grows a page again: build the page in `src/web` instead.

Store name 「Badminton Rally - 约球」, name under the icon 「Badminton Rally」, bundle ID
`dev.llmat.badminton` (the same as the Android app).

## What has to be filled in (not secrets)

| What | Where | From |
| --- | --- | --- |
| Google iOS client ID | `www/config.js` `googleIosClientId`, and reversed in `ios/App/App/Info.plist` (`com.googleusercontent.apps.…`) | Google Cloud › 凭据 › OAuth client of type iOS |
| Same ID on the site | `GOOGLE_NATIVE_CLIENT_IDS` in `wrangler.jsonc` (test site first) | as above |
| Team ID | chosen in Xcode › Signing & Capabilities › Team | developer.apple.com › Membership |
| `GoogleService-Info.plist` | put the file in `ios/App/App/` (not in the repository). A build step copies it into the app; without it notifications are off, and a Release build stops | Firebase › 项目设置 › iOS app |

Deleting an account also gives the app's Apple access back to Apple (App Store 5.1.1(v),
`src/worker/appleTokens.ts`). That needs the Sign in with Apple key: the `.p8` file's text as the
GitHub secret `APPLE_SIGNIN_KEY` (never in the repo or chat), and its `APPLE_TEAM_ID` / `APPLE_KEY_ID`
as vars in `wrangler.jsonc`. Until then deleting works as before, without telling Apple.

Sign in with Apple needs nothing filled in: the site checks Apple's token against the bundle ID
(`APPLE_NATIVE_CLIENT_IDS`, on the test site already).

## Building on a Mac and running it on your iPhone

No App Store Connect record is needed for this (Ke Li 2026-12-09: listing comes last).

1. Install Xcode from the App Store, open it once, and sign in under Xcode › Settings › Accounts with
   the Apple developer account.
2. Install Node.js 24 or newer (`brew install node`).
3. In this folder:
   ```sh
   cd ios-app
   npm install
   npx cap sync ios
   npx cap open ios
   ```
4. In Xcode: select the **App** target › **Signing & Capabilities** › Team: your name (Personal
   Team is not enough: pick the paid developer account). Xcode makes the signing certificate itself.
5. Plug the iPhone in with a cable, trust the Mac on the phone, then on the phone turn on
   Settings › Privacy & Security › **Developer Mode** (it appears after the first connection) and restart.
6. Choose the iPhone at the top of Xcode and press ▶. The first time, the phone asks you to trust the
   developer under Settings › General › VPN & Device Management.

The app opens its sign-in page. To try it on the test site, name it in `www/config.js` `groups` (the comment there shows how) in your own copy; the build for the App Store names no group.

After changing anything in `www/` or the plugins, run `npx cap sync ios` again. Changes to the
websites need nothing: the app always shows the live site.

## Home Screen widgets and the 报名 button on notifications

- **Widgets** (`ios/App/RallyWidgets/`, a second target, `dev.llmat.badminton.RallyWidgets`, built
  into the app): 「下一场」 and 「我的数据」, each small and medium. A widget can't sign in to a
  group's site, so each group's page hands the app what to draw while it is open
  (`src/web/widget.ts` → `WidgetPlugin` in `CapacitorView.swift` → the App Group
  `group.dev.llmat.badminton`, which both targets have in their entitlements). They show what was
  true when the app last had that group open; an event that is over drops off by itself. With
  automatic signing Xcode makes the App Group and the widget's App ID the first time it builds.
- 「下一场」 also has the Lock Screen's sizes (under the clock, and the line above it); 「我的数据」
  has the round one beside the clock (连续出勤).
- Long-press on the app's icon: 活动 / 排行榜 / 我的 of the group that was open last
  (`AppDelegate.registerQuickActions` → `SceneDelegate` → `PageLinks.openInLastGroup`).
- **球场排队 as a Live Activity** (Lock Screen and Dynamic Island): 锁屏显示 on the 球场排队 card
  hands the courts over (`src/web/courtLive.ts` → `CourtLivePlugin` → `CourtLive.swift`, which is in
  both targets, → `CourtLiveWidget`). Each line counts down to its own moment by itself; nothing is
  pushed to the phone, so what others enter shows once the card is open again. iOS 16.2 or later.
- A tap on a widget opens its page through `badmintonrally://open?url=…` (`PageLinks`; only pages
  of `*.llmat.dev`).
- **报名 on a notification**: a new event's push is of the kind `EVENT_SIGNUP`
  (`src/worker/fcm.ts`); `AppDelegate.swift` gives that kind a 报名 button, and tapping it opens the
  event's page with the sign-up sheet up (`#signup`). The sign-up itself is still confirmed on
  the page.

## The Android app (`android/`)

The same shell, the same `www/` launcher and the same plugins, built for Android (it replaces the
earlier Chrome-based test app; same app ID `dev.llmat.badminton`). What differs:

- **Sign-in**: Google only, with Android's own account sheet (Google Play asks for no Apple sign-in).
  Needs `googleWebClientId` in `www/config.js`, and an OAuth client of type Android in Google Cloud
  for `dev.llmat.badminton` with the SHA-1 of the signing key (the test key from the repository's
  secrets, later the Play key). The site accepts the web client ID already.
- **Calories**: from Health Connect (`android/app/src/main/java/dev/llmat/badminton/CaloriesPlugin.kt`),
  the same `Calories.read` as on the iPhone.
- **Push**: Firebase needs the Android app's `google-services.json`, as the GitHub secret
  `ANDROID_GOOGLE_SERVICES_JSON`. Without it the app runs, and turning push on says it can't.

GitHub Actions builds it (`.github/workflows/android.yml`) on every change here and keeps the
installable APK as the artifact `badminton-rally-test-apk`, signed with the test key so each build
installs over the last. To build on a computer: Node 24, JDK 21, Android Studio;
`npm ci && npm run sync:android`, then open `android/` in Android Studio.
