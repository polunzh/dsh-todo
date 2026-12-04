import Foundation
import Observation

@MainActor
@Observable
final class AppSession {
    private let api = CloudAPI()
    private var credentials = KeychainStore.read()

    var nonce: String?
    var tasks: [CloudTask] = []
    var revision = 0
    var isLoading = false
    var message: String?

    var isSignedIn: Bool { credentials != nil }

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
            message = nil
            await loadSnapshot()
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
        await loadSnapshot()
    }

    func loadSnapshot() async {
        guard let credentials else { return }
        isLoading = true
        defer { isLoading = false }
        do {
            let snapshot: CloudSnapshot
            do {
                snapshot = try await api.snapshot(accessToken: credentials.accessToken)
            } catch CloudError.unauthorized {
                let renewed = try await api.refresh(credentials.refreshToken)
                try KeychainStore.save(renewed)
                self.credentials = renewed
                snapshot = try await api.snapshot(accessToken: renewed.accessToken)
            }
            tasks = snapshot.state.tasks
            revision = snapshot.revision
            message = nil
        } catch {
            message = String(localized: "同步失败，稍后再试")
        }
    }

    func signOut() {
        KeychainStore.remove()
        credentials = nil
        tasks = []
        revision = 0
        nonce = nil
        message = nil
    }
}
