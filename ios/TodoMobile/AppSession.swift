import Foundation
import Observation

@MainActor
@Observable
final class AppSession {
    private let api = CloudAPI()
    private var credentials = KeychainStore.read()
    private var cache = LocalCache()
    private var syncRequested = false
    private var refreshTask: Task<Credentials, Error>?

    var nonce: String?
    var tasks: [CloudTask] = []
    var revision = 0
    var pendingCount = 0
    var devices: [AuthorizedDevice] = []
    var isLoading = false
    var message: String?

    var isSignedIn: Bool { credentials != nil }
    var currentDeviceId: String? { credentials?.deviceId }

    init() {
        if let credentials, let url = try? LocalCache.url(for: credentials.accountId) {
            cache = LocalCache.read(from: url)
            tasks = cache.tasks
            revision = cache.revision
            pendingCount = cache.pending.count
        }
    }

    func prepareNonce(clearMessage: Bool = true) async {
        guard nonce == nil else { return }
        do {
            nonce = try await api.nonce()
            if clearMessage { message = nil }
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
            message = signInFailureMessage(for: error)
            await prepareNonce(clearMessage: false)
        }
    }

    private func signInFailureMessage(for error: Error) -> String {
        let generic = String(localized: "登录失败，请重试")
        #if DEBUG
        switch error {
        case CloudError.server(let status, let code): return "\(generic) (HTTP \(status), \(code ?? "unknown"))"
        case CloudError.unauthorized: return "\(generic) (HTTP 401)"
        default:
            let value = error as NSError
            return "\(generic) (\(value.domain) \(value.code))"
        }
        #else
        return generic
        #endif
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
        if let refreshTask { return try await refreshTask.value }
        let current = try await validCredentials()
        let task = Task {
            let next = try await api.refresh(current.refreshToken)
            try KeychainStore.save(next)
            credentials = next
            return next
        }
        refreshTask = task
        defer { refreshTask = nil }
        return try await task.value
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

    func loadDevices() async {
        do {
            let current = try await validCredentials()
            do {
                devices = try await api.devices(accessToken: current.accessToken)
            } catch CloudError.unauthorized {
                devices = try await api.devices(accessToken: (try await refreshedCredentials()).accessToken)
            }
        } catch {
            message = String(localized: "加载设备失败")
        }
    }

    func lookupPairingCode(_ code: String) async throws -> PairingPreview {
        let current = try await validCredentials()
        do {
            return try await api.lookupPairing(code, accessToken: current.accessToken)
        } catch CloudError.unauthorized {
            return try await api.lookupPairing(code, accessToken: (try await refreshedCredentials()).accessToken)
        }
    }

    func decidePairingCode(_ code: String, approve: Bool) async throws {
        let current = try await validCredentials()
        do {
            try await api.decidePairing(code, approve: approve, accessToken: current.accessToken)
        } catch CloudError.unauthorized {
            try await api.decidePairing(code, approve: approve, accessToken: (try await refreshedCredentials()).accessToken)
        }
        await loadDevices()
    }

    func revokeDevice(_ id: String) async {
        do {
            let current = try await validCredentials()
            do {
                try await api.revokeDevice(id, accessToken: current.accessToken)
            } catch CloudError.unauthorized {
                try await api.revokeDevice(id, accessToken: (try await refreshedCredentials()).accessToken)
            }
            if id == current.deviceId { clearLocalSession() }
            else { await loadDevices() }
        } catch {
            message = String(localized: "撤销失败，请重试")
        }
    }

    func signOut() async {
        guard pendingCount == 0 else {
            message = String(localized: "有待同步改动，稍后再退出")
            return
        }
        guard let deviceId = credentials?.deviceId else { return }
        await revokeDevice(deviceId)
    }

    func deleteAccount() async {
        do {
            let current = try await validCredentials()
            do {
                try await api.deleteAccount(accessToken: current.accessToken)
            } catch CloudError.unauthorized {
                try await api.deleteAccount(accessToken: (try await refreshedCredentials()).accessToken)
            }
            clearLocalSession()
        } catch {
            message = String(localized: "删除失败，请重试")
        }
    }

    private func clearLocalSession() {
        if let accountId = credentials?.accountId, let url = try? LocalCache.url(for: accountId) {
            try? FileManager.default.removeItem(at: url)
        }
        KeychainStore.remove()
        credentials = nil
        cache = LocalCache()
        tasks = []
        revision = 0
        pendingCount = 0
        devices = []
        nonce = nil
        message = nil
    }
}
