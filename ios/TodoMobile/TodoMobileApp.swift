import SwiftUI
import AuthenticationServices

@main
struct TodoMobileApp: App {
    var body: some Scene {
        WindowGroup {
            RootView()
        }
    }
}

private struct RootView: View {
    @State private var session = AppSession()

    var body: some View {
        Group {
            if session.isSignedIn {
                mainTabs
            } else {
                SignInView(session: session)
            }
        }
        .task { await session.resume() }
    }

    private var mainTabs: some View {
        TabView {
            NavigationStack {
                TodayView(tasks: session.tasks, message: session.message)
            }
            .tabItem { Label("今天", systemImage: "checkmark.circle") }

            NavigationStack {
                UpcomingView(tasks: session.tasks)
            }
            .tabItem { Label("即将到来", systemImage: "calendar") }

            NavigationStack {
                FocusView()
            }
            .tabItem { Label("专注", systemImage: "timer") }

            NavigationStack {
                MoreView(session: session)
            }
            .tabItem { Label("更多", systemImage: "square.grid.2x2") }
        }
        .tint(Color(red: 0.04, green: 0.50, blue: 0.37))
    }
}

private struct SignInView: View {
    let session: AppSession

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            Spacer()
            Image(systemName: "checkmark.circle.fill")
                .font(.system(size: 54))
                .foregroundStyle(Color(red: 0.04, green: 0.50, blue: 0.37))
                .accessibilityHidden(true)
            Text("任务和番茄钟")
                .font(.largeTitle.bold())
            Text("登录后，任务和专注记录会自动同步。")
                .foregroundStyle(.secondary)
            Spacer()
            Text("开始使用")
                .font(.headline)
            Text("在这里添加任务、开始番茄钟。")
                .foregroundStyle(.secondary)
            SignInWithAppleButton(.signIn) { request in
                request.requestedScopes = []
                request.nonce = session.nonce
            } onCompletion: { result in
                switch result {
                case .success(let authorization):
                    guard let credential = authorization.credential as? ASAuthorizationAppleIDCredential,
                          let data = credential.identityToken,
                          let token = String(data: data, encoding: .utf8) else {
                        session.message = "登录失败，请重试"
                        return
                    }
                    Task { await session.signIn(identityToken: token) }
                case .failure:
                    session.message = "登录失败，请重试"
                }
            }
            .frame(height: 52)
            .disabled(session.nonce == nil || session.isLoading)
            if let message = session.message {
                Text(message)
                    .font(.subheadline)
                    .foregroundStyle(.red)
                Button("重试") { Task { await session.prepareNonce() } }
            }
        }
        .padding(24)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color(red: 0.97, green: 0.98, blue: 0.97))
    }
}

private struct TodayView: View {
    let tasks: [CloudTask]
    let message: String?

    var body: some View {
        let today = Date.now.formatted(.iso8601.year().month().day().dateSeparator(.dash))
        let visible = tasks.filter { !$0.done && ($0.due?.date ?? "9999") <= today }
        Group {
            if visible.isEmpty {
                ContentUnavailableView("今天没有待办", systemImage: "checkmark.circle")
            } else {
                List(visible) { item in TaskRow(task: item) }
            }
        }
        .navigationTitle("今天")
        .toolbar {
            if let message {
                ToolbarItem(placement: .topBarTrailing) {
                    Image(systemName: "wifi.exclamationmark")
                        .accessibilityLabel(message)
                }
            }
        }
    }
}

private struct UpcomingView: View {
    let tasks: [CloudTask]

    var body: some View {
        let today = Date.now.formatted(.iso8601.year().month().day().dateSeparator(.dash))
        let visible = tasks.filter { !$0.done && ($0.due?.date ?? "") > today }
            .sorted { ($0.due?.date ?? "") < ($1.due?.date ?? "") }
        Group {
            if visible.isEmpty {
                ContentUnavailableView("没有即将到来的任务", systemImage: "calendar")
            } else {
                List(visible) { item in TaskRow(task: item) }
            }
        }
        .navigationTitle("即将到来")
    }
}

private struct TaskRow: View {
    let task: CloudTask

    var body: some View {
        HStack(spacing: 12) {
            Image(systemName: "circle")
                .foregroundStyle(Color(red: 0.04, green: 0.50, blue: 0.37))
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 4) {
                Text(task.title)
                if let due = task.due {
                    Text(due.date)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
            }
        }
        .accessibilityElement(children: .combine)
    }
}

private struct FocusView: View {
    var body: some View {
        ContentUnavailableView("专注", systemImage: "timer", description: Text("选择任务，开始专注"))
            .navigationTitle("专注")
    }
}

private struct MoreView: View {
    let session: AppSession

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
                Button("检查同步") { Task { await session.loadSnapshot() } }
                Button("退出登录", role: .destructive) { session.signOut() }
            }
        }
        .navigationTitle("更多")
    }
}
