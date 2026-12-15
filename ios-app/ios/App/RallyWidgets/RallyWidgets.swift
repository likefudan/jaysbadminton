import ActivityKit
import SwiftUI
import WidgetKit

/// The Home Screen widgets (Ke Li 2026-12-15, 方案 B): 「下一场」 in two sizes and 「我的数据」.
///
/// A widget can't sign in to a group's site. Each group's page, while open in the app, hands the app
/// what to draw (src/web/widget.ts → WidgetPlugin in the app → the shared defaults below): words
/// already in the member's language, and each event's start and end so that one that is over drops
/// off by itself. So a widget shows what was true when the app last had that group open.
let appGroup = "group.dev.llmat.badminton"
let snapshotsKey = "widget.snapshots"
let latestKey = "widget.latest"

struct Snapshot: Decodable {
    let origin: String
    let site: String
    let colors: [String]
    let member: String
    let events: [Event]
    let stats: [Stat]
    let owe: Owe?
    let empty: String
}

struct Event: Decodable {
    let chip: String
    let signedUp: Bool
    let day: String
    let when: String
    let title: String
    let place: String
    let count: String
    let faces: [String]
    let url: String
    let startsAt: String
    let endsAt: String

    var start: Date { parse(startsAt) ?? .distantFuture }
    var end: Date { parse(endsAt) ?? .distantPast }
}

struct Stat: Decodable {
    let value: String
    let unit: String
    let label: String
}

struct Owe: Decodable {
    let amount: String
    let text: String
    let action: String
    let url: String
}

private func parse(_ iso: String) -> Date? {
    let withFraction = ISO8601DateFormatter()
    withFraction.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
    return withFraction.date(from: iso) ?? ISO8601DateFormatter().date(from: iso)
}

/// Every group's snapshot the app has, and the group that was open last.
struct Store {
    let snapshots: [Snapshot]
    let latest: Snapshot?

    static func load() -> Store {
        let defaults = UserDefaults(suiteName: appGroup)
        let raw = defaults?.dictionary(forKey: snapshotsKey) as? [String: String] ?? [:]
        let all = raw.values.compactMap { json in
            json.data(using: .utf8).flatMap { try? JSONDecoder().decode(Snapshot.self, from: $0) }
        }
        let last = defaults?.string(forKey: latestKey)
        return Store(snapshots: all, latest: all.first { $0.origin == last } ?? all.first)
    }

    /// The next event at `date`: the nearest one the member is on, in any group; else the nearest
    /// one open to sign up for.
    func next(at date: Date) -> (Event, Snapshot)? {
        let ahead = snapshots.flatMap { s in s.events.filter { $0.end > date }.map { ($0, s) } }
        let mine = ahead.filter { $0.0.signedUp }.min { $0.0.start < $1.0.start }
        return mine ?? ahead.min { $0.0.start < $1.0.start }
    }

    /// When what is drawn changes by itself: each time an event ends.
    func ends(after date: Date) -> [Date] {
        snapshots.flatMap { $0.events.map { $0.end } }.filter { $0 > date }.sorted()
    }
}

struct Entry: TimelineEntry {
    let date: Date
    let store: Store
}

struct Provider: TimelineProvider {
    func placeholder(in context: Context) -> Entry { Entry(date: Date(), store: Store.load()) }

    func getSnapshot(in context: Context, completion: @escaping (Entry) -> Void) {
        completion(Entry(date: Date(), store: Store.load()))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<Entry>) -> Void) {
        let store = Store.load()
        let now = Date()
        let dates = [now] + store.ends(after: now).prefix(8)
        // The app reloads the widgets whenever a page hands it something new; this is the fallback.
        let again = Calendar.current.date(byAdding: .hour, value: 6, to: dates.last ?? now) ?? now
        completion(Timeline(entries: dates.map { Entry(date: $0, store: store) }, policy: .after(again)))
    }
}

/// The page a tap opens, through the app (App.swift): `badmintonrally://open?url=…`.
func link(_ page: String?) -> URL? {
    var parts = URLComponents()
    parts.scheme = "badmintonrally"
    parts.host = "open"
    if let page = page { parts.queryItems = [URLQueryItem(name: "url", value: page)] }
    return parts.url
}

extension Color {
    /// "#d38a6c"
    init(hex: String, fallback: Color) {
        let digits = hex.trimmingCharacters(in: CharacterSet(charactersIn: "#"))
        guard digits.count == 6, let value = UInt32(digits, radix: 16) else {
            self = fallback
            return
        }
        self = Color(
            red: Double((value >> 16) & 0xFF) / 255,
            green: Double((value >> 8) & 0xFF) / 255,
            blue: Double(value & 0xFF) / 255
        )
    }
}

let coral = Color(red: 0.83, green: 0.54, blue: 0.42)
let coralDeep = Color(red: 0.77, green: 0.48, blue: 0.36)

/// The block of the group's colour, lighter at the top left and deeper at the bottom right.
func groupColour(_ snapshot: Snapshot?) -> some View {
    let first = snapshot.flatMap { $0.colors.first }.map { Color(hex: $0, fallback: coral) } ?? coral
    let second = snapshot.flatMap { $0.colors.last }.map { Color(hex: $0, fallback: coralDeep) } ?? coralDeep
    return ZStack {
        LinearGradient(colors: [first, second], startPoint: .topLeading, endPoint: .bottomTrailing)
        LinearGradient(
            colors: [Color.white.opacity(0.14), Color.clear, Color.black.opacity(0.22)],
            startPoint: .topLeading,
            endPoint: .bottomTrailing
        )
    }
}

extension View {
    /// The widget's own background: iOS 17 asks for it this way, iOS 16 takes it behind the content.
    @ViewBuilder func widgetBackground<B: View>(_ background: B) -> some View {
        if #available(iOSApplicationExtension 17.0, *) {
            containerBackground(for: .widget) { background }
        } else {
            padding(14).background(background)
        }
    }

    /// On the Lock Screen: nothing behind the words, the phone tints them itself.
    @ViewBuilder func lockScreenBackground() -> some View {
        if #available(iOSApplicationExtension 17.0, *) {
            containerBackground(for: .widget) { Color.clear }
        } else {
            self
        }
    }
}

extension WidgetFamily {
    /// The Lock Screen's sizes (beside the clock, under it, the line above it).
    var onLockScreen: Bool {
        self == .accessoryRectangular || self == .accessoryInline || self == .accessoryCircular
    }
}

struct Chip: View {
    let text: String
    var body: some View {
        Text(text)
            .font(.system(size: 11, weight: .bold))
            .lineLimit(1)
            .padding(.horizontal, 8)
            .padding(.vertical, 3)
            .background(Color.white.opacity(0.24), in: Capsule())
    }
}

struct Faces: View {
    let letters: [String]
    var body: some View {
        HStack(spacing: -7) {
            ForEach(Array(letters.prefix(4).enumerated()), id: \.offset) { _, letter in
                Text(letter)
                    .font(.system(size: 11, weight: .heavy))
                    .frame(width: 24, height: 24)
                    .background(Color.white.opacity(0.28), in: Circle())
                    .overlay(Circle().stroke(Color.white, lineWidth: 1.5))
            }
        }
    }
}

struct NextEventView: View {
    @Environment(\.widgetFamily) var family
    let entry: Entry

    var body: some View {
        let next = entry.store.next(at: entry.date)
        if family.onLockScreen {
            lockScreen(next)
                .lockScreenBackground()
                .widgetURL(link(next?.0.url ?? entry.store.latest?.origin))
        } else {
            homeScreen(next)
        }
    }

    /// Under the clock: three short lines; above the clock: one line.
    @ViewBuilder private func lockScreen(_ next: (Event, Snapshot)?) -> some View {
        if let next = next {
            let event = next.0
            if family == .accessoryInline {
                Text("\(event.day) \(event.when) \(event.place)")
            } else {
                VStack(alignment: .leading, spacing: 1) {
                    Text(chip(event, next.1)).font(.system(size: 12, weight: .semibold)).lineLimit(1)
                    Text("\(event.day) \(event.when)").font(.system(size: 16, weight: .heavy)).lineLimit(1)
                    Text(event.place).font(.system(size: 12)).lineLimit(1)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
        } else {
            Text(entry.store.latest?.empty ?? "Badminton Rally").font(.system(size: 13, weight: .semibold))
        }
    }

    private func homeScreen(_ next: (Event, Snapshot)?) -> some View {
        Group {
            if let next = next {
                if family == .systemSmall {
                    small(next.0, next.1)
                } else {
                    medium(next.0, next.1)
                }
            } else {
                VStack(alignment: .leading, spacing: 6) {
                    Text(entry.store.latest?.site ?? "Badminton Rally").font(.system(size: 13, weight: .bold))
                    Spacer()
                    Text(entry.store.latest?.empty ?? "Open the app to see your next event")
                        .font(.system(size: 15, weight: .semibold))
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
            }
        }
        .foregroundColor(.white)
        .widgetBackground(groupColour(next?.1 ?? entry.store.latest))
        .widgetURL(link(next?.0.url ?? entry.store.latest?.origin))
    }

    /// More than one group on this phone: say whose event it is.
    private func chip(_ event: Event, _ snapshot: Snapshot) -> String {
        entry.store.snapshots.count > 1 ? "\(snapshot.site) · \(event.chip)" : event.chip
    }

    private func small(_ event: Event, _ snapshot: Snapshot) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Chip(text: chip(event, snapshot))
            Text(event.day).font(.system(size: 34, weight: .heavy)).minimumScaleFactor(0.6).lineLimit(1)
            Text(event.when).font(.system(size: 14, weight: .bold)).lineLimit(1)
            Text(event.place).font(.system(size: 12)).opacity(0.9).lineLimit(1)
            Spacer(minLength: 0)
            Text(event.count).font(.system(size: 12, weight: .bold))
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }

    private func medium(_ event: Event, _ snapshot: Snapshot) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            Chip(text: chip(event, snapshot))
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                Text(event.day).font(.system(size: 34, weight: .heavy)).lineLimit(1)
                Text(event.when).font(.system(size: 17, weight: .bold)).lineLimit(1)
            }
            Text(event.title.isEmpty ? event.place : "\(event.title) · \(event.place)")
                .font(.system(size: 13))
                .opacity(0.92)
                .lineLimit(1)
            Spacer(minLength: 0)
            HStack(spacing: 10) {
                Faces(letters: event.faces)
                Text(event.count).font(.system(size: 12, weight: .bold))
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }
}

struct StatsView: View {
    @Environment(\.widgetFamily) var family
    @Environment(\.colorScheme) var scheme
    let entry: Entry

    var body: some View {
        let snapshot = entry.store.latest
        if family.onLockScreen {
            lockScreen(snapshot)
                .lockScreenBackground()
                .widgetURL(link(snapshot.map { "\($0.origin)/me/profile" }))
        } else {
            homeScreen(snapshot)
        }
    }

    /// Beside the clock: 连续出勤 as one number in a ring.
    @ViewBuilder private func lockScreen(_ snapshot: Snapshot?) -> some View {
        let stats = snapshot?.stats ?? []
        let streak = stats.count > 1 ? stats[1] : stats.first
        ZStack {
            AccessoryWidgetBackground()
            VStack(spacing: 0) {
                Text(streak?.value ?? "–").font(.system(size: 20, weight: .heavy)).lineLimit(1).minimumScaleFactor(0.6)
                Text(streak?.unit ?? "").font(.system(size: 10, weight: .bold))
            }
        }
    }

    private func homeScreen(_ snapshot: Snapshot?) -> some View {
        Group {
            if let snapshot = snapshot, !snapshot.stats.isEmpty {
                if family == .systemSmall {
                    small(snapshot)
                } else {
                    medium(snapshot)
                }
            } else {
                Text("Open the app to see your numbers")
                    .font(.system(size: 14, weight: .semibold))
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
            }
        }
        .widgetBackground(Color(UIColor.systemBackground))
        .widgetURL(link(snapshot?.owe?.url ?? snapshot.map { "\($0.origin)/me/profile" }))
    }

    private func number(_ stat: Stat, size: CGFloat) -> some View {
        VStack(alignment: .leading, spacing: 1) {
            HStack(alignment: .firstTextBaseline, spacing: 2) {
                Text(stat.value).font(.system(size: size, weight: .heavy)).lineLimit(1).minimumScaleFactor(0.6)
                Text(stat.unit).font(.system(size: 12, weight: .bold))
            }
            Text(stat.label).font(.system(size: 11, weight: .semibold)).foregroundColor(.secondary).lineLimit(1)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    /// 连续出勤 big, the other two in a line under it.
    private func small(_ snapshot: Snapshot) -> some View {
        let streak = snapshot.stats.count > 1 ? snapshot.stats[1] : snapshot.stats[0]
        let rest = snapshot.stats.enumerated().filter { $0.offset != 1 }.map { $0.element }
        return VStack(alignment: .leading, spacing: 2) {
            Text(streak.label).font(.system(size: 12, weight: .bold)).foregroundColor(.secondary)
            HStack(alignment: .firstTextBaseline, spacing: 3) {
                Text(streak.value).font(.system(size: 52, weight: .heavy)).lineLimit(1).minimumScaleFactor(0.6)
                Text(streak.unit).font(.system(size: 16, weight: .bold))
            }
            Spacer(minLength: 0)
            Text(rest.map { "\($0.label) \($0.value)\($0.unit)" }.joined(separator: " · "))
                .font(.system(size: 11, weight: .semibold))
                .foregroundColor(.secondary)
                .lineLimit(2)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }

    private func medium(_ snapshot: Snapshot) -> some View {
        VStack(spacing: 8) {
            HStack(alignment: .top, spacing: 8) {
                ForEach(Array(snapshot.stats.prefix(3).enumerated()), id: \.offset) { _, stat in
                    number(stat, size: 28)
                }
            }
            Spacer(minLength: 0)
            if let owe = snapshot.owe {
                HStack(spacing: 6) {
                    Text(owe.amount).font(.system(size: 16, weight: .heavy))
                    Text(owe.text).font(.system(size: 12)).lineLimit(1)
                    Spacer(minLength: 4)
                    Text(owe.action)
                        .font(.system(size: 12, weight: .heavy))
                        .foregroundColor(.white)
                        .padding(.horizontal, 12)
                        .padding(.vertical, 6)
                        .background(Color(hex: snapshot.colors.first ?? "", fallback: coral), in: Capsule())
                }
                .padding(.leading, 12)
                .padding(.trailing, 7)
                .padding(.vertical, 7)
                .foregroundColor(scheme == .dark ? .black : .white)
                .background(
                    scheme == .dark ? Color.white.opacity(0.94) : Color.black.opacity(0.92),
                    in: RoundedRectangle(cornerRadius: 14, style: .continuous)
                )
            } else {
                Text(snapshot.site)
                    .font(.system(size: 12, weight: .semibold))
                    .foregroundColor(.secondary)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
    }
}

struct NextEventWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "NextEvent", provider: Provider()) { entry in
            NextEventView(entry: entry)
        }
        .configurationDisplayName("下一场 Next event")
        .description("你报了名的下一场活动，或者可以报名的那一场。Your next event, or the next one open for sign-up.")
        .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular, .accessoryInline])
    }
}

struct StatsWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "Stats", provider: Provider()) { entry in
            StatsView(entry: entry)
        }
        .configurationDisplayName("我的数据 My numbers")
        .description("本月出勤、连续几周、排名，还有没付的账单。This month, your streak, your rank, and what is still to pay.")
        .supportedFamilies([.systemSmall, .systemMedium, .accessoryCircular])
    }
}

/// One court: 「6号 上场 · 20:55」 and the time left, counting down by itself.
struct CourtLine: View {
    let line: CourtLiveAttributes.ContentState.Line
    var body: some View {
        HStack(spacing: 8) {
            Text(line.court).font(.system(size: 16, weight: .heavy)).lineLimit(1)
            Text(line.text).font(.system(size: 13, weight: .semibold)).opacity(0.85).lineLimit(1)
            Text(line.at, style: .time).font(.system(size: 13)).opacity(0.7).lineLimit(1)
            Spacer(minLength: 4)
            Countdown(to: line.at)
                .font(.system(size: 18, weight: .heavy))
                .foregroundColor(line.playing ? .white : coral)
                .frame(width: 70, alignment: .trailing)
        }
    }
}

/// The time left until `to`; stays at 0:00 once it has passed.
struct Countdown: View {
    let to: Date
    var body: some View {
        if to > Date() {
            Text(timerInterval: Date()...to, countsDown: true).monospacedDigit().multilineTextAlignment(.trailing)
        } else {
            Text("0:00").monospacedDigit()
        }
    }
}

struct CourtLiveView: View {
    let title: String
    let lines: [CourtLiveAttributes.ContentState.Line]
    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text("🏸 \(title)").font(.system(size: 12, weight: .bold)).opacity(0.8).lineLimit(1)
            ForEach(Array(lines.prefix(4).enumerated()), id: \.offset) { _, line in
                CourtLine(line: line)
            }
        }
        .foregroundColor(.white)
    }
}

/// 球场排队 on the Lock Screen and in the Dynamic Island (CourtLive.swift).
struct CourtLiveWidget: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: CourtLiveAttributes.self) { context in
            CourtLiveView(title: context.attributes.title, lines: context.state.lines)
                .padding(14)
                .activityBackgroundTint(Color.black.opacity(0.78))
                .activitySystemActionForegroundColor(.white)
                .widgetURL(link(context.attributes.url))
        } dynamicIsland: { context in
            let first = context.state.lines.first
            return DynamicIsland {
                DynamicIslandExpandedRegion(.bottom) {
                    CourtLiveView(title: context.attributes.title, lines: Array(context.state.lines.prefix(3)))
                }
            } compactLeading: {
                Text(first?.court ?? "🏸").font(.system(size: 13, weight: .heavy)).foregroundColor(coral)
            } compactTrailing: {
                if let first = first {
                    Countdown(to: first.at).font(.system(size: 13, weight: .bold)).frame(width: 46)
                }
            } minimal: {
                Text("🏸")
            }
            .widgetURL(link(context.attributes.url))
        }
    }
}

@main
struct RallyWidgets: WidgetBundle {
    var body: some Widget {
        NextEventWidget()
        StatsWidget()
        CourtLiveWidget()
    }
}
