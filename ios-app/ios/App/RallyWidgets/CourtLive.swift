import ActivityKit
import Foundation

/// 球场排队 as a Live Activity (Lock Screen and Dynamic Island). In both targets: the app starts
/// and updates it (CourtLivePlugin in CapacitorView.swift), the widget extension draws it
/// (CourtLiveWidget in RallyWidgets.swift). The page hands over the lines (src/web/courtLive.ts);
/// each counts down to its own moment by itself, so nothing has to be pushed to the phone.
@available(iOS 16.2, *)
struct CourtLiveAttributes: ActivityAttributes {
    struct ContentState: Codable, Hashable {
        struct Line: Codable, Hashable {
            /// "6号"
            var court: String
            /// "上场" / "下场"
            var text: String
            var at: Date
            var playing: Bool
        }
        var lines: [Line]
    }

    /// The event: its title or venue.
    var title: String
    /// The event's page, opened by a tap.
    var url: String
}
