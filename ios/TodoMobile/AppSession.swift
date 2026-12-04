import Foundation
import Observation

@MainActor
@Observable
final class AppSession {
    private let api = CloudAPI()
    private var credentials = KeychainStore.read()
    private var cache = LocalCache()
    private var syncRequested = false

    var nonce: String?
    var tasks: [CloudTask] = []
    var revision = 0
    var pendingCount = 0
    var isLoading = false
    var message: String?

    var isSignedIn: Bool { credentials != nil }

    init() {
        if let credentials, let url = try? LocalCache.url(for: credentials.accountId) {
            cache = LocalCache.read(from: url)
            tasks = cache.tasks
            revision = cache.revision
            pendingCount = cache.pending.count
        }
    }

    func prepareNonce() async {
        guard nonce == nil else { return }
        do {
            nonce = try await api.nonce()
            message = nil
        } catch {
            message = String(localized: "连接失败，请重试")
        }
    }

    func signIn(identityToken: String) async {
        guard let nonce else { return }
        isLoading = true
        defer { isLoading = false }
        do {
            let next = try await api.login(identityToken: identityToken, nonce: nonce)
            try KeychainStore.save(next)
            credentials = next
            self.nonce = nil
            if let url = try? LocalCache.url(for: next.accountId) {
                cache = LocalCache.read(from: url)
                tasks = cache.tasks
                revision = cache.revision
                pendingCount = cache.pending.count
            }
            message = nil
            isLoading = false
            await sync()
        } catch {
            self.nonce = nil
            message = String(localized: "登录失败，请重试")
            await prepareNonce()
        }
    }

    func resume() async {
        guard isSignedIn else {
            await prepareNonce()
            return
        }
        await sync()
    }

    func addTask(title: String, dueDate: String?) {
        guard let credentials else { return }
        let trimmed = title.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }
        let id = UUID().uuidString
        let due = dueDate.map { CloudTask.Due(date: $0, time: nil) }
        let operation = PendingOperation(opId: UUID().uuidString, deviceId: credentials.deviceId,
                                         baseRevision: cache.revision, kind: "task.create", entityId: id,
                                         payload: .init(title: trimmed, due: due))
        var next = cache
        next.tasks.append(CloudTask(id: id, title: trimmed, done: false, due: due))
        next.pending.append(operation)
        guard persist(next) else { return }
        if isLoading { syncRequested = true }
        Task { await sync() }
    }

    func completeTask(id: String) {
        guard let credentials, let index = cache.tasks.firstIndex(where: { $0.id == id && !$0.done }) else { return }
        let operation = PendingOperation(opId: UUID().uuidString, deviceId: credentials.deviceId,
                                         baseRevision: cache.revision, kind: "task.complete", entityId: id,
                                         payload: .init(title: nil, due: nil))
        var next = cache
        next.tasks[index].done = true
        next.pending.append(operation)
        guard persist(next) else { return }
        if isLoading { syncRequested = true }
        Task { await sync() }
    }

    @discardableResult
    private func persist(_ next: LocalCache) -> Bool {
        guard let credentials, let url = try? LocalCache.url(for: credentials.accountId) else { return false }
        do {
            try next.write(to: url)
            cache = next
            tasks = next.tasks
            revision = next.revision
            pendingCount = next.pending.count
            message = pendingCount > 0 ? String(localized: "等待同步") : nil
            return true
        } catch {
            message = String(localized: "保存失败，请重试")
            return false
        }
    }

    private func validCredentials() async throws -> Credentials {
        guard let credentials else { throw CloudError.unauthorized }
        return credentials
    }

    private func refreshedCredentials() async throws -> Credentials {
        let current = try await validCredentials()
        let next = try await api.refresh(current.refreshToken)
        try KeychainStore.save(next)
        credentials = next
        return next
    }

    private func submit(_ operation: PendingOperation) async throws -> OperationReply {
        let current = try await validCredentials()
        do {
            return try await api.submit(operation, accessToken: current.accessToken)
        } catch CloudError.unauthorized {
            return try await api.submit(operation, accessToken: (try await refreshedCredentials()).accessToken)
        }
    }

    private func snapshot() async throws -> CloudSnapshot {
        let current = try await validCredentials()
        do {
            return try await api.snapshot(accessToken: current.accessToken)
        } catch CloudError.unauthorized {
            return try await api.snapshot(accessToken: (try await refreshedCredentials()).accessToken)
        }
    }

    func sync() async {
        guard credentials != nil, !isLoading else { return }
        isLoading = true
        defer {
            isLoading = false
            if syncRequested {
                syncRequested = false
                Task { await sync() }
            }
        }
        do {
            while let operation = cache.pending.first {
                let reply = try await submit(operation)
                guard let result = reply.results.first,
                      result.opId == operation.opId,
                      ["applied", "duplicate"].contains(result.status) else {
                    message = String(localized: "需要处理同步冲突")
                    return
                }
                var next = cache
                next.pending.removeFirst()
                guard persist(next) else { throw CloudError.invalidResponse }
            }
            let remote = try await snapshot()
            guard cache.pending.isEmpty else { return }
            guard persist(LocalCache(revision: remote.revision, tasks: remote.state.tasks, pending: [])) else { throw CloudError.invalidResponse }
            message = nil
        } catch {
            message = pendingCount > 0 ? String(localized: "等待同步") : String(localized: "同步失败，稍后再试")
        }
    }

    func loadSnapshot() async { await sync() }

    func signOut() {
        KeychainStore.remove()
        credentials = nil
        cache = LocalCache()
        tasks = []
        revision = 0
        pendingCount = 0
        nonce = nil
        message = nil
    }
}
