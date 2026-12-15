import SwiftUI
import Capacitor
import HealthKit
import WidgetKit

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        AppViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}

/// The app's own plugins, registered here rather than shipped as packages.
class AppViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(CaloriesPlugin())
        bridge?.registerPluginInstance(WidgetPlugin())
        PageLinks.controller = self
    }
}

/// A page of a group's site asked for from outside the page: a tap on a Home Screen widget
/// (`badmintonrally://open?url=…`). With the app up, that page opens at once (a group signed out
/// of comes back through the launcher by itself, as any page of it does); while the app is still
/// starting, the launcher asks for it (WidgetPlugin.pendingUrl) and goes there instead of to
/// 「我的群」. Only pages of the groups' own sites.
enum PageLinks {
    static weak var controller: AppViewController?
    static var pending: String?

    static func allowed(_ url: URL) -> Bool {
        url.scheme == "https" && (url.host ?? "").hasSuffix(".llmat.dev")
    }

    /// False when the link is not one of ours.
    static func open(_ link: URL) -> Bool {
        guard link.scheme == "badmintonrally" else { return false }
        let items = URLComponents(url: link, resolvingAgainstBaseURL: false)?.queryItems
        guard let text = items?.first(where: { $0.name == "url" })?.value,
              let page = URL(string: text), allowed(page) else { return true }
        go(page)
        return true
    }

    private static func go(_ page: URL) {
        if let web = controller?.bridge?.webView, web.url != nil {
            web.load(URLRequest(url: page))
        } else {
            pending = page.absoluteString
        }
    }

    /// A page of the group that was open last (the app icon's long-press menu, AppDelegate.swift):
    /// `path` as "/me". With no group opened yet on this phone the app just opens as always.
    static func openInLastGroup(_ path: String) {
        guard let origin = UserDefaults(suiteName: "group.dev.llmat.badminton")?.string(forKey: "widget.latest"),
              let page = URL(string: origin + path), allowed(page) else { return }
        go(page)
    }
}

/// The Home Screen widgets (RallyWidgets). A group's page hands over what its widgets draw
/// (src/web/widget.ts); it is kept where the widgets can read it and they are drawn afresh.
@objc(WidgetPlugin)
public class WidgetPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "WidgetPlugin"
    public let jsName = "Widget"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "set", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clear", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "pendingUrl", returnType: CAPPluginReturnPromise),
    ]
    private let defaults = UserDefaults(suiteName: "group.dev.llmat.badminton")
    private let snapshotsKey = "widget.snapshots"
    private let latestKey = "widget.latest"

    /// `origin`: the group's site; `json`: its snapshot, or empty to take the group off the widgets.
    @objc func set(_ call: CAPPluginCall) {
        guard let origin = call.getString("origin"), !origin.isEmpty else { return call.reject("no_origin") }
        let json = call.getString("json") ?? ""
        var all = defaults?.dictionary(forKey: snapshotsKey) as? [String: String] ?? [:]
        if json.isEmpty {
            all.removeValue(forKey: origin)
        } else {
            all[origin] = json
            defaults?.set(origin, forKey: latestKey)
        }
        defaults?.set(all, forKey: snapshotsKey)
        WidgetCenter.shared.reloadAllTimelines()
        call.resolve()
    }

    /// Signed out of the app: the widgets show nobody's events.
    @objc func clear(_ call: CAPPluginCall) {
        defaults?.removeObject(forKey: snapshotsKey)
        defaults?.removeObject(forKey: latestKey)
        WidgetCenter.shared.reloadAllTimelines()
        call.resolve()
    }

    /// The page a widget's tap asked for while the app was starting, once.
    @objc func pendingUrl(_ call: CAPPluginCall) {
        let url = PageLinks.pending
        PageLinks.pending = nil
        call.resolve(["url": url ?? ""])
    }
}

/// 卡路里 (Ke Li 2026-12-08: the app reads Apple Health itself, no Shortcut). The page asks for one
/// event's active energy between two Pacific times ("YYYY-MM-DD HH:mm", as the site gives them to the
/// Shortcut) and posts the number with its one-time code. HealthKit adds up iPhone and Watch without
/// counting twice. Only reading, only active energy.
@objc(CaloriesPlugin)
public class CaloriesPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "CaloriesPlugin"
    public let jsName = "Calories"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "available", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "read", returnType: CAPPluginReturnPromise),
    ]
    private let store = HKHealthStore()
    private let energy = HKQuantityType(.activeEnergyBurned)

    @objc func available(_ call: CAPPluginCall) {
        call.resolve(["available": HKHealthStore.isHealthDataAvailable()])
    }

    @objc func read(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable() else { return call.reject("no_health") }
        let format = DateFormatter()
        format.locale = Locale(identifier: "en_US_POSIX")
        format.timeZone = TimeZone(identifier: call.getString("timeZone") ?? "America/Los_Angeles")
        format.dateFormat = "yyyy-MM-dd HH:mm"
        guard let start = format.date(from: call.getString("start") ?? ""),
              let end = format.date(from: call.getString("end") ?? ""),
              end > start else { return call.reject("bad_time") }
        store.requestAuthorization(toShare: [], read: [energy]) { _, error in
            if error != nil { return call.reject("not_allowed") }
            // Apple never tells an app whether reading was refused: a refusal reads as no data (0).
            let range = HKQuery.predicateForSamples(withStart: start, end: end, options: [])
            let query = HKStatisticsQuery(quantityType: self.energy, quantitySamplePredicate: range, options: .cumulativeSum) { _, stats, _ in
                let kcal = stats?.sumQuantity()?.doubleValue(for: .kilocalorie()) ?? 0
                call.resolve(["kcal": Int(kcal.rounded())])
            }
            self.store.execute(query)
        }
    }
}
