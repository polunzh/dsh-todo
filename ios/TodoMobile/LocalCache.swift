import Foundation

struct LocalCache: Codable {
    var revision: Int = 0
    var tasks: [CloudTask] = []
    var pending: [PendingOperation] = []

    static func url(for accountId: String) throws -> URL {
        let directory = try FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask,
                                                    appropriateFor: nil, create: true)
        return directory.appending(path: "todo-\(accountId).json")
    }

    static func read(from url: URL) -> LocalCache {
        guard let data = try? Data(contentsOf: url),
              let cache = try? JSONDecoder().decode(LocalCache.self, from: data) else { return LocalCache() }
        return cache
    }

    func write(to url: URL) throws {
        let data = try JSONEncoder().encode(self)
        try data.write(to: url, options: .atomic)
    }
}
