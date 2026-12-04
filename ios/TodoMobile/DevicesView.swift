import SwiftUI

struct DevicesView: View {
    let session: AppSession
    @State private var showPairing = false
    @State private var selectedDevice: AuthorizedDevice?
    @State private var showRevoke = false

    var body: some View {
        List {
            Section("这台 iPhone") {
                ForEach(session.devices.filter { $0.id == session.currentDeviceId }) { device in
                    deviceRow(device)
                }
            }
            Section("其他设备") {
                ForEach(session.devices.filter { $0.id != session.currentDeviceId }) { device in
                    deviceRow(device)
                        .swipeActions {
                            Button("撤销访问", role: .destructive) {
                                selectedDevice = device
                                showRevoke = true
                            }
                        }
                }
            }
            Section {
                Button("允许新电脑", systemImage: "plus") { showPairing = true }
            }
        }
        .navigationTitle("设备")
        .task { await session.loadDevices() }
        .sheet(isPresented: $showPairing) {
            NavigationStack { ApproveDeviceView(session: session) }
        }
        .confirmationDialog("撤销这台设备？", isPresented: $showRevoke, titleVisibility: .visible) {
            Button("撤销访问", role: .destructive) {
                if let selectedDevice { Task { await session.revokeDevice(selectedDevice.id) } }
            }
        } message: {
            Text("撤销后，这台设备将无法继续同步。")
        }
    }

    private func deviceRow(_ device: AuthorizedDevice) -> some View {
        VStack(alignment: .leading, spacing: 5) {
            Text(device.name)
                .font(.headline)
            Text(Date(timeIntervalSince1970: device.lastSeenAt / 1000).formatted(date: .abbreviated, time: .shortened))
                .font(.caption)
                .foregroundStyle(.secondary)
        }
        .padding(.vertical, 5)
    }
}

struct ApproveDeviceView: View {
    @Environment(\.dismiss) private var dismiss
    let session: AppSession
    @State private var code = ""
    @State private var preview: PairingPreview?
    @State private var isBusy = false
    @State private var errorMessage: String?

    var body: some View {
        Form {
            Section {
                TextField("6 位配对码", text: $code)
                    .keyboardType(.numberPad)
                    .textContentType(.oneTimeCode)
                    .font(.title2.monospacedDigit())
                    .onChange(of: code) { _, newValue in
                        code = String(newValue.filter(\.isNumber).prefix(6))
                        preview = nil
                    }
                Button("查看申请") { Task { await lookup() } }
                    .disabled(code.count != 6 || isBusy)
            } header: {
                Text("配对码")
            } footer: {
                Text("配对码 10 分钟内有效。")
            }

            if let preview {
                Section("申请设备") {
                    Text(preview.deviceName)
                        .font(.headline)
                    Text("这台电脑将能查看和修改你的任务、项目与专注记录。")
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                    Button("允许此设备") { Task { await decide(approve: true) } }
                        .disabled(isBusy)
                    Button("拒绝", role: .destructive) { Task { await decide(approve: false) } }
                        .disabled(isBusy)
                }
            }
            if let errorMessage {
                Text(errorMessage)
                    .foregroundStyle(.red)
            }
        }
        .navigationTitle("允许电脑同步")
        .toolbar { ToolbarItem(placement: .cancellationAction) { Button("取消") { dismiss() } } }
    }

    private func lookup() async {
        isBusy = true
        defer { isBusy = false }
        do {
            preview = try await session.lookupPairingCode(code)
            errorMessage = nil
        } catch {
            errorMessage = String(localized: "配对码无效或已过期")
        }
    }

    private func decide(approve: Bool) async {
        isBusy = true
        defer { isBusy = false }
        do {
            try await session.decidePairingCode(code, approve: approve)
            dismiss()
        } catch {
            errorMessage = String(localized: "操作失败，请重试")
        }
    }
}
