import UIKit
import Capacitor
import UserNotifications

class AppDelegate: NSObject, UIApplicationDelegate {
    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        registerNotificationButtons()
        return true
    }

    /// 报名 on a new event's notification (pressed down or pulled open): the push names its kind
    /// EVENT_SIGNUP (src/worker/fcm.ts) and the tap comes to the page as the action SIGNUP
    /// (src/web/native.ts), which opens the event with the sign-up sheet up. In the phone's language.
    private func registerNotificationButtons() {
        let language = Locale.preferredLanguages.first ?? "en"
        let title: String
        if language.hasPrefix("zh-Hant") || language.hasPrefix("zh-TW") || language.hasPrefix("zh-HK") {
            title = "報名"
        } else if language.hasPrefix("zh") {
            title = "报名"
        } else {
            title = "Sign up"
        }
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
