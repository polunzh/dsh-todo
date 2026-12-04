import Foundation

enum CloudError: Error {
    case unauthorized
    case server(Int, String?)
    case invalidResponse
}

private struct CloudErrorReply: Decodable {
    let error: String
}

struct Credentials: Codable, Sendable {
    let accountId: String
    let deviceId: String
    let accessToken: String
    let refreshToken: String
    let expiresIn: Int
}

struct CloudTask: Codable, Identifiable, Sendable {
    struct Due: Codable, Sendable {
        let date: String
        let time: String?
    }

    let id: String
    let title: String
    var done: Bool
    let due: Due?
}

struct CloudSnapshot: Decodable, Sendable {
    struct State: Decodable, Sendable {
        let tasks: [CloudTask]
    }

    let revision: Int
    let state: State
}

struct PendingOperation: Codable, Identifiable, Sendable {
    struct Payload: Codable, Sendable {
        let title: String?
        let due: CloudTask.Due?
    }

    let opId: String
    let deviceId: String
    let baseRevision: Int
    let kind: String
    let entityId: String
    let payload: Payload

    var id: String { opId }
}

struct OperationReply: Decodable, Sendable {
    struct Result: Decodable, Sendable {
        let opId: String
        let status: String
    }

    let results: [Result]
}

struct PairingPreview: Decodable, Sendable {
    let deviceName: String
    let expiresIn: Int
}

struct AuthorizedDevice: Decodable, Identifiable, Sendable {
    let id: String
    let name: String
    let kind: String
    let createdAt: Double
    let lastSeenAt: Double
}

struct CloudAPI {
    private let baseURL = URL(string: "https://dsh-todo-cloud.polunzh.workers.dev")!

    func nonce() async throws -> String {
        struct Reply: Decodable { let nonce: String }
        let reply: Reply = try await call("/v1/auth/nonce", method: "POST")
        return reply.nonce
    }

    func login(identityToken: String, nonce: String) async throws -> Credentials {
        struct Body: Encodable {
            let identityToken: String
            let nonce: String
            let deviceName: String
        }
        return try await call("/v1/auth/apple", method: "POST", body: JSONEncoder().encode(Body(identityToken: identityToken, nonce: nonce, deviceName: "iPhone")))
    }

    func refresh(_ refreshToken: String) async throws -> Credentials {
        struct Body: Encodable { let refreshToken: String }
        return try await call("/v1/auth/refresh", method: "POST", body: JSONEncoder().encode(Body(refreshToken: refreshToken)))
    }

    func snapshot(accessToken: String) async throws -> CloudSnapshot {
        try await call("/v1/snapshot", bearer: accessToken)
    }

    func submit(_ operation: PendingOperation, accessToken: String) async throws -> OperationReply {
        struct Body: Encodable { let operations: [PendingOperation] }
        return try await call("/v1/operations", method: "POST", bearer: accessToken,
                              body: JSONEncoder().encode(Body(operations: [operation])))
    }

    func devices(accessToken: String) async throws -> [AuthorizedDevice] {
        struct Reply: Decodable { let devices: [AuthorizedDevice] }
        let reply: Reply = try await call("/v1/devices", bearer: accessToken)
        return reply.devices
    }

    func lookupPairing(_ code: String, accessToken: String) async throws -> PairingPreview {
        struct Body: Encodable { let userCode: String }
        return try await call("/v1/auth/device/lookup", method: "POST", bearer: accessToken,
                              body: JSONEncoder().encode(Body(userCode: code)))
    }

    func decidePairing(_ code: String, approve: Bool, accessToken: String) async throws {
        struct Body: Encodable { let userCode: String }
        struct Reply: Decodable { let approved: Bool?; let rejected: Bool? }
        let path = approve ? "/v1/auth/device/approve" : "/v1/auth/device/reject"
        let _: Reply = try await call(path, method: "POST", bearer: accessToken,
                                      body: JSONEncoder().encode(Body(userCode: code)))
    }

    func revokeDevice(_ id: String, accessToken: String) async throws {
        struct Reply: Decodable { let revoked: Bool }
        let _: Reply = try await call("/v1/devices/\(id)", method: "DELETE", bearer: accessToken)
    }

    func deleteAccount(accessToken: String) async throws {
        struct Body: Encodable { let confirm: String }
        struct Reply: Decodable { let deleted: Bool }
        let _: Reply = try await call("/v1/account", method: "DELETE", bearer: accessToken,
                                      body: JSONEncoder().encode(Body(confirm: "DELETE")))
    }

    private func call<T: Decodable>(
        _ path: String,
        method: String = "GET",
        bearer: String? = nil,
        body: Data? = nil
    ) async throws -> T {
        var request = URLRequest(url: baseURL.appending(path: path))
        request.httpMethod = method
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        if let bearer { request.setValue("Bearer \(bearer)", forHTTPHeaderField: "Authorization") }
        if let body {
            request.httpBody = body
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        }
        let (data, response) = try await URLSession.shared.data(for: request)
        guard let response = response as? HTTPURLResponse else { throw CloudError.invalidResponse }
        if response.statusCode == 401 { throw CloudError.unauthorized }
        guard (200..<300).contains(response.statusCode) else {
            let code = try? JSONDecoder().decode(CloudErrorReply.self, from: data).error
            throw CloudError.server(response.statusCode, code)
        }
        return try JSONDecoder().decode(T.self, from: data)
    }
}
