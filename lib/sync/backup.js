import { createHash, randomUUID } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { dataDir, dataFile } from "../store.js";

/** Preserve the exact bytes of state.json before an account can be paired. */
export function ensureStateBackup(opts = {}) {
  const source = dataFile(opts);
  if (!existsSync(source)) return null;
  const bytes = readFileSync(source);
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const directory = join(dataDir(opts), "backups");
  const path = join(directory, `state-${sha256}.json`);
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  chmodSync(directory, 0o700);
  if (existsSync(path)) {
    const existingHash = createHash("sha256").update(readFileSync(path)).digest("hex");
    if (existingHash !== sha256) throw new Error("state-backup-corrupt");
    return { path, sha256 };
  }
  const temporary = join(directory, `.state-${randomUUID()}.tmp`);
  try {
    writeFileSync(temporary, bytes, { flag: "wx", mode: 0o600 });
    chmodSync(temporary, 0o600);
    renameSync(temporary, path);
  } catch (error) {
    try { unlinkSync(temporary); } catch { /* No temporary file remains. */ }
    throw error;
  }
  return { path, sha256 };
}
