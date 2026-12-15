import UIKit

// Deliberately empty. SwiftUI owns the window, and a scene delegate that implements
// scene(_:openURLContexts:) would take URL delivery away from App.swift's .onOpenURL.
// This exists so per-scene UIKit APIs that SwiftUI does not surface have somewhere to go.
class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    // The app icon's long-press menu (AppDelegate.registerQuickActions): the item's type is the page.
    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        if let item = connectionOptions.shortcutItem { PageLinks.openInLastGroup(item.type) }
    }

    func windowScene(
        _ windowScene: UIWindowScene,
        performActionFor shortcutItem: UIApplicationShortcutItem,
        completionHandler: @escaping (Bool) -> Void
    ) {
        PageLinks.openInLastGroup(shortcutItem.type)
        completionHandler(true)
    }
}
