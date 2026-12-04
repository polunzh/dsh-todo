import Foundation

enum CloudError: Error {
    case unauthorized
    case server(Int)
    case invalidResponse
}

struct Credentials: Codable, Sendable {
    let accountId: String
    let deviceId: String
    let accessToken: String
    let refreshToken: String
    let expiresIn: Int
}

struct CloudTask: Decodable, Identifiable, Sendable {
    struct Due: Decodable, Sendable {
        let date: String
        let time: String?
    }

    let id: String
    let title: String
    let done: Bool
    let due: Due?
}

struct CloudSnapshot: Decodable, Sendable {
    struct State: Decodable, Sendable {
        let tasks: [CloudTask]
    }

    let revision: Int
    let state: State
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
        guard (200..<300).contains(response.statusCode) else { throw CloudError.server(response.statusCode) }
        return try JSONDecoder().decode(T.self, from: data)
    }
}
