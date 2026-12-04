import { execFileSync } from "node:child_process";

const SERVICE = "com.polunzh.dsh-todo.cloud";
const ACCOUNT = "device-credentials";

export class MacKeychainCredentialStore {
  constructor({ execute = execFileSync } = {}) {
    this.execute = execute;
  }

  get() {
    try {
      const text = this.execute("/usr/bin/security", ["find-generic-password", "-a", ACCOUNT, "-s", SERVICE, "-w"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
      return JSON.parse(text.trimEnd());
    } catch {
      return null;
    }
  }

  set(credentials) {
    const value = JSON.stringify(credentials);
    this.execute("/usr/bin/security", ["add-generic-password", "-a", ACCOUNT, "-s", SERVICE, "-U", "-w"], {
      input: `${value}\n${value}\n`,
      encoding: "utf8",
      stdio: ["pipe", "pipe", "pipe"],
    });
  }

  clear() {
    try {
      this.execute("/usr/bin/security", ["delete-generic-password", "-a", ACCOUNT, "-s", SERVICE], { stdio: ["ignore", "ignore", "ignore"] });
    } catch { /* Already absent. */ }
  }
}
