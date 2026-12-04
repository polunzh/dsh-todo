import Foundation
import Testing
@testable import TodoMobile

@Test func offlineOperationSurvivesReload() throws {
    let url = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
    defer { try? FileManager.default.removeItem(at: url) }
    let task = CloudTask(id: "task-123456", title: "离线任务", done: false, due: nil)
    let operation = PendingOperation(opId: "operation-123456", deviceId: "device-123456",
                                     baseRevision: 7, kind: "task.create", entityId: task.id,
                                     payload: .init(title: task.title, due: nil))
    try LocalCache(revision: 7, tasks: [task], pending: [operation]).write(to: url)

    let restored = LocalCache.read(from: url)
    #expect(restored.revision == 7)
    #expect(restored.tasks.first?.title == "离线任务")
    #expect(restored.pending.first?.opId == operation.opId)
    #expect(restored.pending.first?.baseRevision == 7)
}
