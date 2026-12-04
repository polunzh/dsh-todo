import SwiftUI

@main
struct TodoMobileApp: App {
    var body: some Scene {
        WindowGroup {
            RootView()
        }
    }
}

private struct RootView: View {
    var body: some View {
        TabView {
            NavigationStack {
                TodayView()
            }
            .tabItem { Label("今天", systemImage: "checkmark.circle") }

            NavigationStack {
                UpcomingView()
            }
            .tabItem { Label("即将到来", systemImage: "calendar") }

            NavigationStack {
                FocusView()
            }
            .tabItem { Label("专注", systemImage: "timer") }

            NavigationStack {
                MoreView()
            }
            .tabItem { Label("更多", systemImage: "square.grid.2x2") }
        }
        .tint(Color(red: 0.04, green: 0.50, blue: 0.37))
    }
}

private struct TodayView: View {
    var body: some View {
        ContentUnavailableView("今天", systemImage: "checkmark.circle", description: Text("登录后查看你的待办"))
            .navigationTitle("今天")
    }
}

private struct UpcomingView: View {
    var body: some View {
        ContentUnavailableView("即将到来", systemImage: "calendar", description: Text("接下来的任务会显示在这里"))
            .navigationTitle("即将到来")
    }
}

private struct FocusView: View {
    var body: some View {
        ContentUnavailableView("专注", systemImage: "timer", description: Text("选择任务，开始专注"))
            .navigationTitle("专注")
    }
}

private struct MoreView: View {
    var body: some View {
        List {
            Section("待办") {
                Label("收件箱", systemImage: "tray")
                Label("项目", systemImage: "folder")
                Label("月历", systemImage: "calendar")
                Label("已完成", systemImage: "checkmark.seal")
            }
            Section("账号") {
                Label("设备", systemImage: "iphone.gen3")
            }
        }
        .navigationTitle("更多")
    }
}
