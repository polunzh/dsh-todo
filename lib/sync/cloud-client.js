import { MacKeychainCredentialStore } from "./keychain.js";
import { ensureStateBackup } from "./backup.js";
import { readState } from "../store.js";

const DEFAULT_URL = "https://dsh-todo-cloud.polunzh.workers.dev";

export class CloudError extends Error {
  constructor(status, code) {
    super(code || `HTTP ${status}`);
    this.status = status;
    this.code = code;
  }
}

export class CloudSyncClient {
  constructor({ baseUrl = DEFAULT_URL, fetchImpl = fetch, credentialStore = new MacKeychainCredentialStore(), ensureBackup = ensureStateBackup, readLocalState = readState } = {}) {
    this.baseUrl = baseUrl.replace(/\/$/, "");
    this.fetchImpl = fetchImpl;
    this.credentialStore = credentialStore;
    this.ensureBackup = ensureBackup;
    this.readLocalState = readLocalState;
    this.pendingDeviceCode = null;
  }

  get status() {
    const credentials = this.credentialStore.get();
    return { paired: Boolean(credentials), deviceId: credentials?.deviceId ?? null, accountId: credentials?.accountId ?? null, pairing: Boolean(this.pendingDeviceCode) };
  }

  async request(path, { method = "GET", body, token } = {}) {
    const response = await this.fetchImpl(`${this.baseUrl}${path}`, {
      method,
      headers: { ...(body === undefined ? {} : { "content-type": "application/json" }), ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new CloudError(response.status, payload.error);
    return payload;
  }

  async startPairing(deviceName) {
    this.ensureBackup();
    const pair = await this.request("/v1/auth/device", { method: "POST", body: { deviceName } });
    this.pendingDeviceCode = pair.deviceCode;
    return { userCode: pair.userCode, expiresIn: pair.expiresIn, interval: pair.interval };
  }

  async pollPairing() {
    if (!this.pendingDeviceCode) return { status: "idle" };
    try {
      const credentials = await this.request("/v1/auth/token", { method: "POST", body: { deviceCode: this.pendingDeviceCode } });
      this.credentialStore.set(credentials);
      this.pendingDeviceCode = null;
      return { status: "paired", accountId: credentials.accountId, deviceId: credentials.deviceId };
    } catch (error) {
      if (error instanceof CloudError && error.code === "pairing-pending") return { status: "pending" };
      if (error instanceof CloudError && ["pairing-expired", "pairing-already-used"].includes(error.code)) {
        this.pendingDeviceCode = null;
        return { status: "expired" };
      }
      throw error;
    }
  }

  async authorized(path, options = {}) {
    let credentials = this.credentialStore.get();
    if (!credentials) throw new CloudError(401, "not-paired");
    try {
      return await this.request(path, { ...options, token: credentials.accessToken });
    } catch (error) {
      if (!(error instanceof CloudError) || error.status !== 401) throw error;
      credentials = await this.request("/v1/auth/refresh", { method: "POST", body: { refreshToken: credentials.refreshToken } });
      this.credentialStore.set(credentials);
      return this.request(path, { ...options, token: credentials.accessToken });
    }
  }

  snapshot() { return this.authorized("/v1/snapshot"); }
  changes(after, limit = 100) { return this.authorized(`/v1/changes?after=${after}&limit=${limit}`); }
  operations(operations) { return this.authorized("/v1/operations", { method: "POST", body: { operations } }); }

  previewLocalImport() {
    this.ensureBackup();
    return this.authorized("/v1/import/preview", { method: "POST", body: { state: this.readLocalState() } });
  }

  commitLocalImport(previewToken, mode) {
    this.ensureBackup();
    return this.authorized("/v1/import/commit", { method: "POST", body: { state: this.readLocalState(), previewToken, mode } });
  }

  async unpair() {
    const deviceId = this.credentialStore.get()?.deviceId;
    if (deviceId) {
      try {
        await this.authorized(`/v1/devices/${encodeURIComponent(deviceId)}`, { method: "DELETE" });
      } catch (error) {
        if (!(error instanceof CloudError) || ![400, 401, 404].includes(error.status)) throw error;
      }
    }
    this.pendingDeviceCode = null;
    this.credentialStore.clear();
  }
}
