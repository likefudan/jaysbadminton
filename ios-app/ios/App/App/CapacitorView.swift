import SwiftUI
import Capacitor
import HealthKit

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
