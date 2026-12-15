import UIKit
import Capacitor
import UserNotifications

class AppDelegate: NSObject, UIApplicationDelegate {
    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        registerNotificationButtons()
        registerQuickActions(application)
        return true
    }

    /// 简体 / 繁體 / English, by the phone's language (the pages follow the member's own choice;
    /// outside a page the phone's language is all there is).
    private func words(_ zh: String, _ tw: String, _ en: String) -> String {
        let language = Locale.preferredLanguages.first ?? "en"
        if language.hasPrefix("zh-Hant") || language.hasPrefix("zh-TW") || language.hasPrefix("zh-HK") { return tw }
        return language.hasPrefix("zh") ? zh : en
    }

    /// Long-press on the app's icon: straight to a tab of the group that was open last
    /// (SceneDelegate → PageLinks.openInLastGroup; each item's type is the page).
    private func registerQuickActions(_ application: UIApplication) {
        application.shortcutItems = [
            UIApplicationShortcutItem(
                type: "/me", localizedTitle: words("活动", "活動", "Events"), localizedSubtitle: nil,
                icon: UIApplicationShortcutIcon(systemImageName: "calendar"), userInfo: nil),
            UIApplicationShortcutItem(
                type: "/me/boards", localizedTitle: words("排行榜", "排行榜", "Leaderboard"), localizedSubtitle: nil,
                icon: UIApplicationShortcutIcon(systemImageName: "trophy"), userInfo: nil),
            UIApplicationShortcutItem(
                type: "/me/profile", localizedTitle: words("我的", "我的", "Me"), localizedSubtitle: nil,
                icon: UIApplicationShortcutIcon(systemImageName: "person.crop.circle"), userInfo: nil),
        ]
    }

    /// 报名 on a new event's notification (pressed down or pulled open): the push names its kind
    /// EVENT_SIGNUP (src/worker/fcm.ts) and the tap comes to the page as the action SIGNUP
    /// (src/web/native.ts), which opens the event with the sign-up sheet up. In the phone's language.
    private func registerNotificationButtons() {
        let title = words("报名", "報名", "Sign up")
        let signUp = UNNotificationAction(identifier: "SIGNUP", title: title, options: [.foreground])
        let newEvent = UNNotificationCategory(identifier: "EVENT_SIGNUP", actions: [signUp], intentIdentifiers: [])
        UNUserNotificationCenter.current().setNotificationCategories([newEvent])
    }

    func application(
        _ application: UIApplication,
        configurationForConnecting connectingSceneSession: UISceneSession,
        options: UIScene.ConnectionOptions
    ) -> UISceneConfiguration {
        let configuration = UISceneConfiguration(name: nil, sessionRole: connectingSceneSession.role)
        configuration.delegateClass = SceneDelegate.self
        return configuration
    }

    // Push (Firebase Cloud Messaging, @capacitor-firebase/messaging): Apple's device token and
    // notifications go on to the plugin.
    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        NotificationCenter.default.post(name: .capacitorDidRegisterForRemoteNotifications, object: deviceToken)
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        NotificationCenter.default.post(name: .capacitorDidFailToRegisterForRemoteNotifications, object: error)
    }

    func application(
        _ application: UIApplication,
        didReceiveRemoteNotification userInfo: [AnyHashable: Any],
        fetchCompletionHandler completionHandler: @escaping (UIBackgroundFetchResult) -> Void
    ) {
        NotificationCenter.default.post(name: Notification.Name("didReceiveRemoteNotification"), object: completionHandler, userInfo: userInfo)
    }

    func application(
        _ application: UIApplication,
        supportedInterfaceOrientationsFor window: UIWindow?
    ) -> UIInterfaceOrientationMask {
        ApplicationDelegateProxy.shared.application(application, supportedInterfaceOrientationsFor: window)
    }
}
