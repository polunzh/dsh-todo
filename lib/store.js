/**
 * 本机 state.json 适配层。任务规则在 domain/store.js；这里负责文件读写。
 */
import { randomUUID } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import * as domain from "./domain/store.js";

export {
  LIMITS, COLORS, PRIORITIES, THEMES, FUN_WIDGETS, COMPANION_FLOATS,
  DEFAULT_SETTINGS, StoreError, STATE_VERSION, nowOf, localDate, todayOf,
  isId, normalizeDue, normalizeFocusMinutes, streakOf,
} from "./domain/store.js";

const NS = "dsh-todo";

function dshHome() {
  return process.env.DSH_HOME || join(homedir(), ".dsh");
}

export function dataDir(opts = {}) {
  if (typeof opts.dataDir === "string" && opts.dataDir.trim()) return opts.dataDir;
  return join(dshHome(), "storages", "todo");
}

export function dataFile(opts = {}) {
  return join(dataDir(opts), "state.json");
}

function quarantine(file, logger) {
  const target = `${file}.corrupt-${Date.now()}`;
  try {
    renameSync(file, target);
    logger?.warn?.(`${NS}: 数据文件损坏，已改名为 ${target}`);
  } catch (error) {
    logger?.warn?.(`${NS}: 数据文件损坏且无法改名：${error instanceof Error ? error.message : error}`);
  }
  return domain.emptyState();
}

/** 文件不存在或损坏时返回空状态。 */
export function readState(opts = {}) {
  const file = dataFile(opts);
  if (!existsSync(file)) return domain.emptyState();
  let text;
  try {
    text = readFileSync(file, "utf8");
  } catch {
    return domain.emptyState();
  }
  if (!text.trim()) return quarantine(file, opts.logger);
  let raw;
  try {
    raw = JSON.parse(text);
  } catch {
    return quarantine(file, opts.logger);
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return quarantine(file, opts.logger);
  return domain.normalizeState(raw);
}

/** 临时文件加 rename 原子写入；目录 0o700，文件 0o600。 */
export function writeState(state, opts = {}) {
  const dir = dataDir(opts);
  const file = dataFile(opts);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  try { chmodSync(dir, 0o700); } catch { /* 文件系统可能不支持权限 */ }
  const payload = `${JSON.stringify(state, null, 2)}\n`;
  const tmp = join(dir, `.state.${process.pid}.${randomUUID()}.tmp`);
  writeFileSync(tmp, payload, { encoding: "utf8", mode: 0o600 });
  try { chmodSync(tmp, 0o600); } catch { /* 文件系统可能不支持权限 */ }
  renameSync(tmp, file);
  return state;
}

function mutate(operation, input, opts) {
  const state = readState(opts);
  const result = operation(input, { ...opts, state });
  writeState(state, opts);
  return result;
}

export const createTask = (input = {}, opts = {}) => mutate(domain.createTask, input, opts);
export const updateTask = (input = {}, opts = {}) => mutate(domain.updateTask, input, opts);
export const toggleTask = (input = {}, opts = {}) => mutate(domain.toggleTask, input, opts);
export const deleteTask = (input = {}, opts = {}) => mutate(domain.deleteTask, input, opts);
export const restoreTask = (input = {}, opts = {}) => mutate(domain.restoreTask, input, opts);
export const moveTask = (input = {}, opts = {}) => mutate(domain.moveTask, input, opts);
export const createProject = (input = {}, opts = {}) => mutate(domain.createProject, input, opts);
export const updateProject = (input = {}, opts = {}) => mutate(domain.updateProject, input, opts);
export const deleteProject = (input = {}, opts = {}) => mutate(domain.deleteProject, input, opts);
export const updateSettings = (input = {}, opts = {}) => mutate(domain.updateSettings, input, opts);
export const recordSession = (input = {}, opts = {}) => mutate(domain.recordSession, input, opts);

export function summary(opts = {}) {
  return domain.summary({ ...opts, state: readState(opts) });
}

export function stateSnapshot(opts = {}) {
  return domain.stateSnapshot({ ...opts, state: readState(opts) });
}
