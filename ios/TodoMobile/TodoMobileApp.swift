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
    @Environment(\.scenePhase) private var scenePhase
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
        .onChange(of: scenePhase) { _, phase in
            if phase == .active { Task { await session.resume() } }
        }
        .task(id: session.isSignedIn) {
            guard session.isSignedIn else { return }
            while !Task.isCancelled {
                try? await Task.sleep(for: .seconds(60))
                if Task.isCancelled { break }
                if scenePhase == .active { await session.sync() }
            }
        }
    }

    private var mainTabs: some View {
        TabView {
            NavigationStack {
                TodayView(session: session)
            }
            .tabItem { Label("今天", systemImage: "checkmark.circle") }

            NavigationStack {
                UpcomingView(session: session)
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
                case .failure(let error):
                    #if DEBUG
                    let value = error as NSError
                    session.message = "\(String(localized: "登录失败，请重试")) (Apple \(value.code))"
                    #else
                    session.message = String(localized: "登录失败，请重试")
                    #endif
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
    let session: AppSession
    @State private var isAdding = false

    var body: some View {
        let today = Date.now.formatted(.iso8601.year().month().day().dateSeparator(.dash))
        let visible = session.tasks.filter { !$0.done && ($0.due?.date ?? "9999") <= today }
        Group {
            if visible.isEmpty {
                ContentUnavailableView("今天没有待办", systemImage: "checkmark.circle")
            } else {
                List(visible) { item in TaskRow(task: item, onComplete: { session.completeTask(id: item.id) }) }
            }
        }
        .navigationTitle("今天")
        .safeAreaInset(edge: .bottom) {
            Button { isAdding = true } label: {
                Label("添加任务", systemImage: "plus")
                    .font(.headline)
                    .frame(maxWidth: .infinity)
                    .padding(12)
            }
            .buttonStyle(.borderedProminent)
            .padding(.horizontal)
            .padding(.bottom, 8)
        }
        .sheet(isPresented: $isAdding) { QuickAddView(session: session, dueDate: today) }
        .toolbar { ToolbarItem(placement: .topBarTrailing) { SyncStatusView(session: session) } }
    }
}

private struct UpcomingView: View {
    let session: AppSession

    var body: some View {
        let today = Date.now.formatted(.iso8601.year().month().day().dateSeparator(.dash))
        let visible = session.tasks.filter { !$0.done && ($0.due?.date ?? "") > today }
            .sorted { ($0.due?.date ?? "") < ($1.due?.date ?? "") }
        Group {
            if visible.isEmpty {
                ContentUnavailableView("没有即将到来的任务", systemImage: "calendar")
            } else {
                List(visible) { item in TaskRow(task: item, onComplete: { session.completeTask(id: item.id) }) }
            }
        }
        .navigationTitle("即将到来")
    }
}

private struct TaskRow: View {
    let task: CloudTask
    let onComplete: () -> Void

    var body: some View {
        HStack(spacing: 12) {
            Button(action: onComplete) {
                Image(systemName: "circle")
                    .foregroundStyle(Color(red: 0.04, green: 0.50, blue: 0.37))
            }
            .buttonStyle(.plain)
            .accessibilityLabel("完成任务")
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

private struct QuickAddView: View {
    @Environment(\.dismiss) private var dismiss
    let session: AppSession
    let dueDate: String?
    @State private var title = ""

    var body: some View {
        NavigationStack {
            Form {
                TextField("任务名称", text: $title)
                    .submitLabel(.done)
                    .onSubmit(add)
            }
            .navigationTitle("添加任务")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("取消") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) { Button("添加") { add() }.disabled(title.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty) }
            }
        }
        .presentationDetents([.medium])
    }

    private func add() {
        guard !title.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return }
        session.addTask(title: title, dueDate: dueDate)
        dismiss()
    }
}

private struct SyncStatusView: View {
    let session: AppSession

    var body: some View {
        if let message = session.message {
            Image(systemName: session.pendingCount > 0 ? "arrow.triangle.2.circlepath" : "wifi.exclamationmark")
                .accessibilityLabel(message)
        }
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
    @State private var isAdding = false
    @State private var isConfirmingAccountDeletion = false

    var body: some View {
        List {
            Section("待办") {
                NavigationLink {
                    List(session.tasks.filter { !$0.done && $0.due == nil }) { item in
                        TaskRow(task: item, onComplete: { session.completeTask(id: item.id) })
                    }
                    .navigationTitle("收件箱")
                    .toolbar { Button("添加任务", systemImage: "plus") { isAdding = true } }
                    .sheet(isPresented: $isAdding) { QuickAddView(session: session, dueDate: nil) }
                } label: {
                    Label("收件箱", systemImage: "tray")
                }
            }
            Section("账号") {
                NavigationLink {
                    DevicesView(session: session)
                } label: {
                    Label("设备", systemImage: "iphone.gen3")
                }
                Button("检查同步") { Task { await session.loadSnapshot() } }
                Button("退出登录", role: .destructive) { Task { await session.signOut() } }
                Button("删除账号", role: .destructive) { isConfirmingAccountDeletion = true }
            }
        }
        .navigationTitle("更多")
        .confirmationDialog("删除账号和所有数据？", isPresented: $isConfirmingAccountDeletion) {
            Button("永久删除", role: .destructive) { Task { await session.deleteAccount() } }
        } message: {
            Text("此操作会删除云端任务、专注记录和所有设备的同步权限，无法撤销。")
        }
    }
}
