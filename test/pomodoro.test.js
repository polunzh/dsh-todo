/**
 * 番茄钟状态机测试（test/pomodoro.test.js）
 *
 * 覆盖：
 *  - 启动、暂停、继续、放弃、跳过；
 *  - tick 递减并在到点时自动切到短休 / 专注；
 *  - 4 个专注后长休（默认 longBreakEvery: 4）；
 *  - 自定义时长（设置）；
 *  - 任务绑定与解绑；
 *  - 恢复非法/损坏状态（normalizePomodoro）。
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const SOURCE = readFileSync(join(root, "lib", "client.js"), "utf8");

function loadClient() {
  let exported = null;
  const listeners = new Map();
  // 模块闭包里引用的 window 就是这里传进去的这个对象。
  const window = {
    addEventListener(type, handler) {
      const set = listeners.get(type) || new Set();
      set.add(handler);
      listeners.set(type, set);
    },
    removeEventListener(type, handler) {
      const set = listeners.get(type);
      if (set) set.delete(handler);
    },
    __ModuleLoader__: {
      load(registration) {
        exported = registration.factory((name) => {
          assert.equal(name, "react");
          return {};
        });
      },
    },
  };
  new Function("window", SOURCE)(window);
  return { preview: exported.__preview, listeners };
}

const { preview, listeners: windowListeners } = loadClient();
const { pomodoroReducer, freshPomodoro, normalizePomodoro, modeMinutes, pomodoroRemaining } = preview;

const DEFAULT_SETTINGS = {
  focusMinutes: 25,
  shortBreakMinutes: 5,
  longBreakMinutes: 15,
  longBreakEvery: 4,
  autoStartNext: false,
};

const MS_FOCUS = 25 * 60 * 1000;
const MS_SHORT = 5 * 60 * 1000;
const MS_LONG = 15 * 60 * 1000;

function reduce(state, action, extra) {
  return pomodoroReducer(state, { settings: DEFAULT_SETTINGS, ...(extra || {}), ...action });
}

/* ============================ 基础流转 ============================ */

test("初始状态为未运行的 25 分钟专注", () => {
  const initial = freshPomodoro(DEFAULT_SETTINGS);
  assert.equal(initial.mode, "focus");
  assert.equal(initial.running, false);
  assert.equal(initial.remainingMs, MS_FOCUS);
  assert.equal(initial.endsAt, null);
  assert.equal(initial.cycle, 0);
  assert.equal(initial.taskId, null);
});

test("start 设定 endsAt 并转为 running", () => {
  const s0 = freshPomodoro(DEFAULT_SETTINGS);
  const s1 = reduce(s0, { type: "start", now: 1000 });
  assert.equal(s1.running, true);
  assert.equal(s1.endsAt, 1000 + MS_FOCUS);
  assert.equal(s1.remainingMs, MS_FOCUS);
  // 重复 start 无副作用
  assert.equal(reduce(s1, { type: "start", now: 2000 }), s1);
});

test("pause 暂停并保留剩余时间", () => {
  const s0 = freshPomodoro(DEFAULT_SETTINGS);
  const s1 = reduce(s0, { type: "start", now: 0 });
  const s2 = reduce(s1, { type: "pause", now: 60 * 1000 });
  assert.equal(s2.running, false);
  assert.equal(s2.endsAt, null);
  assert.equal(s2.remainingMs, MS_FOCUS - 60 * 1000);
  // 已暂停时再 pause 无副作用
  assert.equal(reduce(s2, { type: "pause", now: 120 * 1000 }), s2);
});

test("resume 从暂停点继续倒计时", () => {
  const s0 = freshPomodoro(DEFAULT_SETTINGS);
  const s1 = reduce(s0, { type: "start", now: 0 });
  const s2 = reduce(s1, { type: "pause", now: 60 * 1000 });
  const s3 = reduce(s2, { type: "resume", now: 200 * 1000 });
  assert.equal(s3.running, true);
  assert.equal(s3.endsAt, 200 * 1000 + (MS_FOCUS - 60 * 1000));
  assert.equal(s3.remainingMs, MS_FOCUS - 60 * 1000);
});

test("toggle 切换 running 状态", () => {
  const s0 = freshPomodoro(DEFAULT_SETTINGS);
  const s1 = reduce(s0, { type: "toggle", now: 0 });
  assert.equal(s1.running, true);
  const s2 = reduce(s1, { type: "toggle", now: 1000 });
  assert.equal(s2.running, false);
});

test("abandon 重置到初始专注", () => {
  const s0 = freshPomodoro(DEFAULT_SETTINGS);
  const s1 = reduce(s0, { type: "start", now: 0 });
  const s2 = reduce(s1, { type: "abandon" });
  assert.equal(s2.mode, "focus");
  assert.equal(s2.running, false);
  assert.equal(s2.endsAt, null);
  assert.equal(s2.remainingMs, MS_FOCUS);
});

/* ============================ 倒计时与切段 ============================ */

test("tick 递减剩余时间", () => {
  const s0 = freshPomodoro(DEFAULT_SETTINGS);
  const s1 = reduce(s0, { type: "start", now: 0 });
  const s2 = reduce(s1, { type: "tick", now: 5000 });
  assert.equal(s2.remainingMs, MS_FOCUS - 5000);
  assert.equal(s2.running, true);
});

test("未运行时 tick 无副作用", () => {
  const s0 = freshPomodoro(DEFAULT_SETTINGS);
  assert.equal(reduce(s0, { type: "tick", now: 1000 }), s0);
});

test("专注到点切到短休（未开自动开始则停止）", () => {
  const s0 = freshPomodoro(DEFAULT_SETTINGS);
  const s1 = reduce(s0, { type: "start", now: 0 });
  const s2 = reduce(s1, { type: "tick", now: MS_FOCUS });
  assert.equal(s2.mode, "short");
  assert.equal(s2.cycle, 1);
  assert.equal(s2.running, false);
  assert.equal(s2.endsAt, null);
  assert.equal(s2.remainingMs, MS_SHORT);
});

test("开启 autoStartNext 时到点直接开始下一段", () => {
  const settings = { ...DEFAULT_SETTINGS, autoStartNext: true };
  const s0 = freshPomodoro(settings);
  const s1 = pomodoroReducer(s0, { type: "start", now: 0, settings });
  const s2 = pomodoroReducer(s1, { type: "tick", now: MS_FOCUS, settings });
  assert.equal(s2.mode, "short");
  assert.equal(s2.running, true);
  assert.equal(s2.endsAt, MS_FOCUS + MS_SHORT);
  assert.equal(s2.remainingMs, MS_SHORT);
});

test("短休到点切回专注，cycle 不递增", () => {
  let s = freshPomodoro(DEFAULT_SETTINGS);
  s = reduce(s, { type: "start", now: 0 });
  s = reduce(s, { type: "tick", now: MS_FOCUS });
  assert.equal(s.mode, "short");
  assert.equal(s.cycle, 1);
  // 开始短休并走完
  s = reduce(s, { type: "start", now: MS_FOCUS });
  s = reduce(s, { type: "tick", now: MS_FOCUS + MS_SHORT });
  assert.equal(s.mode, "focus");
  assert.equal(s.cycle, 1);
  assert.equal(s.remainingMs, MS_FOCUS);
  assert.equal(s.running, false);
});

test("完整 4 个专注后切到长休（15 分钟）", () => {
  let s = freshPomodoro(DEFAULT_SETTINGS);
  let now = 0;
  for (let cycle = 1; cycle <= 4; cycle += 1) {
    // 专注
    s = reduce(s, { type: "start", now });
    now += MS_FOCUS;
    s = reduce(s, { type: "tick", now });
    assert.equal(s.cycle, cycle);
    if (cycle < 4) {
      assert.equal(s.mode, "short", `第 ${cycle} 个专注后应为短休`);
      // 短休走完
      s = reduce(s, { type: "start", now });
      now += MS_SHORT;
      s = reduce(s, { type: "tick", now });
      assert.equal(s.mode, "focus");
    }
  }
  // 第 4 个专注走完应该进长休
  assert.equal(s.mode, "long");
  assert.equal(s.remainingMs, MS_LONG);
  assert.equal(s.cycle, 4);

  // 长休走完切回专注，cycle 仍为 4，第 5 个重新记起
  s = reduce(s, { type: "start", now });
  now += MS_LONG;
  s = reduce(s, { type: "tick", now });
  assert.equal(s.mode, "focus");
  assert.equal(s.cycle, 4);
});

test("skip 手动跳过当前段", () => {
  const s0 = freshPomodoro(DEFAULT_SETTINGS);
  const s1 = reduce(s0, { type: "skip" });
  assert.equal(s1.mode, "short");
  assert.equal(s1.cycle, 1);
  assert.equal(s1.running, false);
  assert.equal(s1.remainingMs, MS_SHORT);

  // 短休 skip 切回专注
  const s2 = reduce(s1, { type: "skip" });
  assert.equal(s2.mode, "focus");
  assert.equal(s2.cycle, 1);
  assert.equal(s2.remainingMs, MS_FOCUS);
});

test("bind 绑定与解绑任务", () => {
  const s0 = freshPomodoro(DEFAULT_SETTINGS);
  const s1 = reduce(s0, { type: "bind", taskId: "t-123" });
  assert.equal(s1.taskId, "t-123");
  const s2 = reduce(s1, { type: "bind", taskId: null });
  assert.equal(s2.taskId, null);
});

test("setMode 手动切换模式并重置倒计时", () => {
  const s0 = freshPomodoro(DEFAULT_SETTINGS);
  const s1 = reduce(s0, { type: "setMode", mode: "short" });
  assert.equal(s1.mode, "short");
  assert.equal(s1.remainingMs, MS_SHORT);
  const s2 = reduce(s1, { type: "setMode", mode: "long" });
  assert.equal(s2.mode, "long");
  assert.equal(s2.remainingMs, MS_LONG);
});

/* ============================ 设置与恢复 ============================ */

test("支持自定义时长设置", () => {
  const custom = {
    focusMinutes: 50,
    shortBreakMinutes: 10,
    longBreakMinutes: 30,
    longBreakEvery: 2,
    autoStartNext: false,
  };
  assert.equal(modeMinutes("focus", custom), 50);
  assert.equal(modeMinutes("short", custom), 10);
  assert.equal(modeMinutes("long", custom), 30);

  let s = freshPomodoro(custom);
  assert.equal(s.remainingMs, 50 * 60 * 1000);
  s = pomodoroReducer(s, { type: "start", now: 0, settings: custom });
  // 第 1 个走完是短休
  s = pomodoroReducer(s, { type: "tick", now: 50 * 60 * 1000, settings: custom });
  assert.equal(s.mode, "short");
  assert.equal(s.remainingMs, 10 * 60 * 1000);
  // 短休走完
  s = pomodoroReducer(s, { type: "start", now: 50 * 60 * 1000, settings: custom });
  s = pomodoroReducer(s, { type: "tick", now: 60 * 60 * 1000, settings: custom });
  assert.equal(s.mode, "focus");
  // 第 2 个走完应直接进长休（longBreakEvery = 2）
  s = pomodoroReducer(s, { type: "start", now: 60 * 60 * 1000, settings: custom });
  s = pomodoroReducer(s, { type: "tick", now: 110 * 60 * 1000, settings: custom });
  assert.equal(s.mode, "long");
  assert.equal(s.remainingMs, 30 * 60 * 1000);
});

test("normalizePomodoro 容忍损坏/缺失的 localStorage 数据", () => {
  assert.deepEqual(normalizePomodoro(null, DEFAULT_SETTINGS), freshPomodoro(DEFAULT_SETTINGS));
  assert.deepEqual(normalizePomodoro("corrupted", DEFAULT_SETTINGS), freshPomodoro(DEFAULT_SETTINGS));
  assert.deepEqual(normalizePomodoro({}, DEFAULT_SETTINGS), freshPomodoro(DEFAULT_SETTINGS));

  // 运行中的正常状态保留 endsAt
  const running = normalizePomodoro(
    { mode: "focus", endsAt: 100000, remainingMs: 50000, running: true, taskId: "t-1", cycle: 2 },
    DEFAULT_SETTINGS,
  );
  assert.equal(running.running, true);
  assert.equal(running.endsAt, 100000);
  assert.equal(running.taskId, "t-1");
  assert.equal(running.cycle, 2);

  // running 为 true 但 endsAt 非法时自动纠正为暂停
  const fixed = normalizePomodoro(
    { mode: "focus", endsAt: null, remainingMs: 50000, running: true, taskId: null, cycle: 0 },
    DEFAULT_SETTINGS,
  );
  assert.equal(fixed.running, false);
  assert.equal(fixed.endsAt, null);

  // 专注记账字段：非法值归零；休息模式不保留
  assert.equal(normalizePomodoro({ mode: "focus", focusElapsedMs: -5, focusStartedAt: "x" }, DEFAULT_SETTINGS).focusElapsedMs, 0);
  assert.equal(normalizePomodoro({ mode: "short", focusElapsedMs: 90000 }, DEFAULT_SETTINGS).focusElapsedMs, 0);
  const paused = normalizePomodoro({ mode: "focus", focusElapsedMs: 300000, focusStartedAt: 5 }, DEFAULT_SETTINGS);
  assert.equal(paused.focusElapsedMs, 300000);
  assert.equal(paused.focusStartedAt, null);
});

test("pomodoroRemaining 计算当前剩余毫秒数", () => {
  const stopped = { running: false, endsAt: null, remainingMs: 12000 };
  assert.equal(pomodoroRemaining(stopped, 0), 12000);

  const running = { running: true, endsAt: 10000, remainingMs: 10000 };
  assert.equal(pomodoroRemaining(running, 4000), 6000);
  assert.equal(pomodoroRemaining(running, 12000), 0);
});

/* ============================ 引擎：localStorage 与定时器 ============================ */

const STORAGE_KEY = preview.STORAGE_KEY;
assert.equal(STORAGE_KEY, "dsh-todo/pomodoro", "番茄钟状态键名必须是 dsh-todo/pomodoro");

function withGlobals(stubs, fn) {
  const saved = new Map();
  for (const [key, value] of Object.entries(stubs)) {
    saved.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  }
  try {
    return fn();
  } finally {
    for (const [key, descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  }
}

/** 建一个干净的浏览器环境（假定时器 + 假 localStorage），跑一段引擎逻辑并在结束后 release。 */
function withEngine(options, fn) {
  const seed = options.seed;
  const storage = new Map(seed ? [[STORAGE_KEY, JSON.stringify(seed)]] : []);
  const intervals = new Map();
  const timeouts = new Map();
  let nextId = 1;

  const localStorageStub = {
    getItem: (key) => (storage.has(key) ? storage.get(key) : null),
    setItem: (key, value) => storage.set(key, String(value)),
    removeItem: (key) => storage.delete(key),
  };
  const stubs = {
    localStorage: localStorageStub,
    fetch: () => Promise.reject(new Error("offline")),
    setInterval: (callback, ms) => {
      const id = nextId++;
      intervals.set(id, { callback, ms });
      return id;
    },
    clearInterval: (id) => intervals.delete(id),
    setTimeout: (callback, ms) => {
      const id = nextId++;
      timeouts.set(id, { callback, ms });
      return id;
    },
    clearTimeout: (id) => timeouts.delete(id),
  };

  const result = withGlobals(stubs, () => {
    const engine = preview.createPomodoroEngine();
    engine.setSettings({ ...DEFAULT_SETTINGS, ...(options.settings || {}) });
    engine.setTasks(options.tasks || []);
    const release = engine.retain();
    let value;
    try {
      value = fn({ engine, storage, intervals, localStorage: localStorageStub });
    } finally {
      release();
    }
    return value;
  });

  return { value: result, storage, intervals };
}

test("刷新后按 localStorage 里的 endsAt 继续倒计时", () => {
  const now = Date.now();
  const seed = {
    mode: "focus",
    endsAt: now + 60 * 1000,
    remainingMs: 60 * 1000,
    running: true,
    taskId: "t-1",
    cycle: 2,
  };
  const { value, intervals: liveIntervals } = withEngine({ seed }, ({ engine, intervals }) => {
    const state = engine.get();
    assert.equal(state.running, true);
    assert.equal(state.taskId, "t-1");
    assert.equal(state.cycle, 2);
    assert.ok(engine.remaining() > 0, "剩余时间应继续递减");
    assert.equal(engine.hasTimer(), true, "运行中应挂上定时器");
    assert.equal(intervals.size, 1);
    assert.equal(windowListeners.get("storage").size, 1, "应监听 storage 事件以跨标签页同步");
    return state;
  });
  // release 之后所有定时器与监听器都要清掉
  assert.equal(liveIntervals.size, 0, "release 之后不应留下 interval");
  assert.equal(windowListeners.get("storage").size, 0, "release 之后不应留下 storage 监听");
  assert.equal(value.mode, "focus");
});

test("开始 / 暂停都会写入 dsh-todo/pomodoro", () => {
  const { value, storage } = withEngine({}, ({ engine, localStorage: storageApi }) => {
    engine.dispatch({ type: "start" });
    const started = JSON.parse(storageApi.getItem(STORAGE_KEY));
    assert.equal(started.running, true);
    assert.ok(started.endsAt > Date.now());

    engine.dispatch({ type: "pause" });
    const paused = JSON.parse(storageApi.getItem(STORAGE_KEY));
    assert.equal(paused.running, false);
    assert.equal(paused.endsAt, null);
    assert.ok(paused.remainingMs > 0 && paused.remainingMs <= MS_FOCUS);

    engine.dispatch({ type: "bind", taskId: "t-9" });
    assert.equal(JSON.parse(storageApi.getItem(STORAGE_KEY)).taskId, "t-9");
    return engine.get();
  });
  assert.equal(value.running, false);
  assert.equal(value.taskId, "t-9");
  // 内存里也只有这一份状态
  assert.equal(storage.size, 1);
});

test("到点 tick 会自动切段并停下定时器", () => {
  const seed = {
    mode: "focus",
    endsAt: Date.now() - 1000,
    remainingMs: 0,
    running: true,
    taskId: null,
    cycle: 0,
  };
  const { value, intervals: liveIntervals, storage } = withEngine({ seed }, ({ engine, intervals }) => {
    engine.tick();
    return engine.get();
  });
  assert.equal(value.mode, "short");
  assert.equal(value.cycle, 1);
  assert.equal(value.running, false);
  assert.equal(liveIntervals.size, 0, "到点后应清掉倒计时");
  const stored = JSON.parse(storage.get(STORAGE_KEY));
  assert.equal(stored.mode, "short");
  assert.equal(stored.running, false);
});

test("另一个标签页已经结束同一段时，不重复记录", () => {
  const endsAt = Date.now() - 1000;
  const seed = {
    mode: "focus",
    endsAt,
    remainingMs: 0,
    running: true,
    taskId: null,
    cycle: 0,
  };
  const { value, intervals: liveIntervals } = withEngine({ seed }, ({ engine, intervals, localStorage: storageApi }) => {
    // 模拟另一个标签页先完成：同一个 endsAt，但已经切到短休并停止
    storageApi.setItem(
      STORAGE_KEY,
      JSON.stringify({ mode: "short", endsAt: null, remainingMs: MS_SHORT, running: false, taskId: null, cycle: 1 }),
    );
    engine.tick();
    return engine.get();
  });
  assert.equal(value.mode, "short");
  assert.equal(value.cycle, 1, "沿用先写入的那份状态，不重复计数");
  assert.equal(liveIntervals.size, 0);
});

test("configure：空闲时改时长立即刷新，运行/暂停不打断", () => {
  const s0 = freshPomodoro(DEFAULT_SETTINGS);

  const inc = pomodoroReducer(s0, {
    type: "configure",
    previousSettings: DEFAULT_SETTINGS,
    settings: { ...DEFAULT_SETTINGS, focusMinutes: 50 },
  });
  assert.equal(inc.remainingMs, 50 * 60 * 1000, "空闲调大应立即显示 50");

  const dec = pomodoroReducer(s0, {
    type: "configure",
    previousSettings: DEFAULT_SETTINGS,
    settings: { ...DEFAULT_SETTINGS, focusMinutes: 10 },
  });
  assert.equal(dec.remainingMs, 10 * 60 * 1000, "空闲调小应立即显示 10");

  const running = pomodoroReducer(s0, { type: "start", now: 0, settings: DEFAULT_SETTINGS });
  const stillRunning = pomodoroReducer(running, {
    type: "configure",
    previousSettings: DEFAULT_SETTINGS,
    settings: { ...DEFAULT_SETTINGS, focusMinutes: 50 },
  });
  assert.equal(stillRunning.running, true, "运行中不被打断");
  assert.equal(stillRunning.remainingMs, MS_FOCUS, "运行中沿用原时长");

  const paused = pomodoroReducer(running, { type: "pause", now: 5 * 60 * 1000, settings: DEFAULT_SETTINGS });
  assert.equal(paused.remainingMs, 20 * 60 * 1000);
  const kept = pomodoroReducer(paused, {
    type: "configure",
    previousSettings: DEFAULT_SETTINGS,
    settings: { ...DEFAULT_SETTINGS, focusMinutes: 50 },
  });
  assert.equal(kept.remainingMs, 20 * 60 * 1000, "暂停中保留进度");
});

test("configure：设置未变化时保持同一状态且不广播（防止顶栏空闲态渲染期死循环）", () => {
  const settings = { ...DEFAULT_SETTINGS };
  const s0 = freshPomodoro(settings);
  const same = pomodoroReducer(s0, { type: "configure", previousSettings: settings, settings });
  assert.equal(same, s0, "剩余量未变时返回同一状态引用");

  const engine = preview.createPomodoroEngine();
  const release = engine.retain();
  let emits = 0;
  engine.subscribe(() => { emits += 1; });

  engine.setSettings(settings);
  engine.setSettings(settings);
  assert.equal(emits, 0, "空闲态重复写入相同设置不应唤醒订阅者");

  engine.dispatch({ type: "start" });
  emits = 0;
  engine.setSettings(settings);
  assert.equal(emits, 0, "运行态写入设置也不应唤醒订阅者");
  release();
});

/* ------------------------------------------------------------------ */
/* 会话记账：休息不记、中断按实际分钟                                      */
/* ------------------------------------------------------------------ */

/** 在引擎作用域内替换 dataStore.recordSession，收集本段期间的所有会话写入。 */
function withRecording(seed, options, fn) {
  const realStore = preview.__internal.dataStore;
  const calls = [];
  const realRecord = realStore.recordSession;
  const realToast = realStore.toast;
  realStore.recordSession = (input) => {
    calls.push(input);
    return Promise.resolve({ ok: true });
  };
  realStore.toast = () => {};
  try {
    const { value } = withEngine({ seed, ...(options || {}) }, (ctx) => fn({ ...ctx, calls }));
    return { calls, result: value };
  } finally {
    realStore.recordSession = realRecord;
    realStore.toast = realToast;
  }
}

test("休息到点不写会话记录", () => {
  const { calls } = withRecording(
    { mode: "short", running: true, endsAt: Date.now() - 1000, remainingMs: 0, taskId: null, cycle: 1 },
    {},
    ({ engine }) => {
      engine.tick();
      return engine.get();
    },
  );
  assert.equal(calls.length, 0, "短休结束不应记成专注会话");
});

test("专注到点写一条完整会话", () => {
  const { calls, result } = withRecording(
    { mode: "focus", running: true, endsAt: Date.now() - 1000, remainingMs: 0, taskId: null, cycle: 0 },
    {},
    ({ engine }) => {
      engine.tick();
      return engine.get();
    },
  );
  assert.equal(calls.length, 1);
  assert.equal(calls[0].completed, true);
  assert.equal(calls[0].minutes, DEFAULT_SETTINGS.focusMinutes);
  assert.equal(calls[0].actualMinutes, undefined);
  // 到点后切换到短休并清零记账
  assert.equal(result.mode, "short");
  assert.equal(result.focusElapsedMs, 0);
});

test("放弃专注按实际分钟记中断会话", () => {
  const { calls } = withRecording(
    { mode: "focus", running: false, remainingMs: 5 * 60000, focusElapsedMs: 12 * 60000, taskId: null, cycle: 0 },
    {},
    ({ engine }) => engine.dispatch({ type: "abandon" }),
  );
  assert.equal(calls.length, 1);
  assert.equal(calls[0].completed, false);
  assert.equal(calls[0].actualMinutes, 12);
  assert.equal(calls[0].minutes >= calls[0].actualMinutes, true, "minutes 需容纳实际分钟");
});

test("不足 5 分钟的放弃与跳过不记会话", () => {
  const { calls } = withRecording(
    { mode: "focus", running: false, remainingMs: 20 * 60000, focusElapsedMs: 3 * 60000, taskId: null, cycle: 0 },
    {},
    ({ engine }) => {
      engine.dispatch({ type: "abandon" });
      engine.dispatch({ type: "start" });
      engine.dispatch({ type: "skip" });
    },
  );
  assert.equal(calls.length, 0);
});

test("跳过专注同样按实际分钟记中断会话", () => {
  const { calls } = withRecording(
    { mode: "focus", running: false, remainingMs: 0, focusElapsedMs: 9 * 60000, taskId: null, cycle: 0 },
    {},
    ({ engine }) => engine.dispatch({ type: "skip" }),
  );
  assert.equal(calls.length, 1);
  assert.equal(calls[0].completed, false);
  assert.equal(calls[0].actualMinutes, 9);
});

test("暂停期间不计时，恢复后接着累计", () => {
  const { value } = withEngine({}, ({ engine }) => {
    engine.dispatch({ type: "start", now: 0 });
    let state = engine.get();
    assert.equal(state.focusStartedAt, 0);
    engine.dispatch({ type: "pause", now: 5 * 60000 });
    state = engine.get();
    assert.equal(state.focusElapsedMs, 5 * 60000, "暂停时应把已运行时长结账");
    assert.equal(state.focusStartedAt, null);
    engine.dispatch({ type: "resume", now: 10 * 60000 });
    engine.dispatch({ type: "pause", now: 12 * 60000 });
    state = engine.get();
    assert.equal(state.focusElapsedMs, 7 * 60000, "两次运行段累加，暂停的 5 分钟不计入");
    return state;
  });
  assert.equal(value.focusElapsedMs, 7 * 60000);
});

/* ============================ 任务级专注时长 ============================ */

test("start 带 minutes 覆盖时按任务时长启动", () => {
  const s0 = freshPomodoro(DEFAULT_SETTINGS);
  const s1 = reduce(s0, { type: "start", minutes: 15, now: 1000 });
  assert.equal(s1.running, true);
  assert.equal(s1.focusMinutes, 15);
  assert.equal(s1.remainingMs, 15 * 60 * 1000);
  assert.equal(s1.endsAt, 1000 + 15 * 60 * 1000);
});

test("start 不带 minutes 时沿用全局专注时长", () => {
  const s0 = freshPomodoro(DEFAULT_SETTINGS);
  const s1 = reduce(s0, { type: "start", now: 1000 });
  assert.equal(s1.focusMinutes, null);
  assert.equal(s1.remainingMs, MS_FOCUS);
});

test("start 的 minutes 非法值被忽略，退回全局时长", () => {
  const s0 = freshPomodoro(DEFAULT_SETTINGS);
  for (const bad of [0, -5, 181, 1.5, "abc"]) {
    const s1 = reduce(s0, { type: "start", minutes: bad, now: 0 });
    assert.equal(s1.focusMinutes, null, `minutes=${String(bad)} 应被忽略`);
    assert.equal(s1.remainingMs, MS_FOCUS);
  }
});

test("break 模式不接受 minutes 覆盖", () => {
  const s0 = reduce(freshPomodoro(DEFAULT_SETTINGS), { type: "setMode", mode: "short" });
  const s1 = reduce(s0, { type: "start", minutes: 15, now: 0 });
  assert.equal(s1.focusMinutes, null);
  assert.equal(s1.remainingMs, MS_SHORT);
});

test("setMode / skip / abandon 清掉本轮覆盖，新一轮回到全局", () => {
  const started = reduce(freshPomodoro(DEFAULT_SETTINGS), { type: "start", minutes: 15, now: 0 });
  assert.equal(started.focusMinutes, 15);

  const switched = reduce(started, { type: "setMode", mode: "focus" });
  assert.equal(switched.focusMinutes, null);
  assert.equal(switched.remainingMs, MS_FOCUS);

  const skipped = reduce(started, { type: "skip", now: 0 });
  assert.equal(skipped.focusMinutes, null);

  const abandoned = reduce(started, { type: "abandon" });
  assert.equal(abandoned.focusMinutes, null);
  assert.equal(abandoned.remainingMs, MS_FOCUS);
});

test("到点切换到休息时清掉本轮覆盖", () => {
  const started = reduce(freshPomodoro(DEFAULT_SETTINGS), { type: "start", minutes: 15, now: 0 });
  const afterTick = reduce(started, { type: "tick", now: 15 * 60 * 1000 });
  assert.equal(afterTick.mode, "short");
  assert.equal(afterTick.focusMinutes, null);
  assert.equal(afterTick.remainingMs, MS_SHORT);
});

test("带覆盖的轮次不受全局时长变更影响", () => {
  const started = reduce(freshPomodoro(DEFAULT_SETTINGS), { type: "start", minutes: 15, now: 0 });
  const paused = reduce(started, { type: "pause", now: 60 * 1000 });
  const changed = pomodoroReducer(paused, {
    type: "configure",
    previousSettings: DEFAULT_SETTINGS,
    settings: { ...DEFAULT_SETTINGS, focusMinutes: 50 },
  });
  assert.equal(changed, paused, "任务级时长应屏蔽全局设置变更");
});

test("normalizePomodoro 保留任务级覆盖并按其计算满值", () => {
  const raw = { mode: "focus", remainingMs: 15 * 60 * 1000, running: false, focusMinutes: 15, cycle: 0, taskId: "t1" };
  const restored = normalizePomodoro(raw, DEFAULT_SETTINGS);
  assert.equal(restored.focusMinutes, 15);
  assert.equal(restored.remainingMs, 15 * 60 * 1000);

  // 剩余量不会超过覆盖后的满值。
  const clamped = normalizePomodoro({ ...raw, remainingMs: 40 * 60 * 1000 }, DEFAULT_SETTINGS);
  assert.equal(clamped.remainingMs, 15 * 60 * 1000);

  // 非法覆盖值退回全局口径。
  const fallback = normalizePomodoro({ ...raw, focusMinutes: 999 }, DEFAULT_SETTINGS);
  assert.equal(fallback.focusMinutes, null);
  // 覆盖失效后按全局满值（25′）归一，剩余量取分钟数不超出上限。
  assert.equal(fallback.remainingMs, 15 * 60 * 1000);
});

test("sessionMinutesOf 按任务级时长落账，休息与默认走设置值", () => {
  const { roundMinutesOf } = preview;
  const focusDone = { mode: "focus", focusMinutes: 15, taskId: "task-1" };
  assert.equal(roundMinutesOf(focusDone, DEFAULT_SETTINGS), 15, "任务级覆盖优先");

  const focusDefault = { mode: "focus", focusMinutes: null, taskId: null };
  assert.equal(roundMinutesOf(focusDefault, DEFAULT_SETTINGS), 25, "未设置时用全局专注时长");

  const shortBreak = { mode: "short", focusMinutes: null };
  assert.equal(roundMinutesOf(shortBreak, DEFAULT_SETTINGS), 5, "短休按短休时长");

  const longBreak = { mode: "long", focusMinutes: null };
  assert.equal(roundMinutesOf(longBreak, DEFAULT_SETTINGS), 15, "长休按长休时长");
});

test("统计与趣味组件派生计算（连胜纪录、生涯等级、热力图、节律、九星徽章、小票与全局悬浮）", () => {
  const {
    computeStats,
    computeMastery,
    buildHeatmap,
    computeFocusRhythm,
    computeProjectShare,
    evaluateBadges,
    buildTodayReceipt,
    shouldShowCompanionFloat,
  } = preview;

  const today = "2026-11-29";
  const sessions = [];
  let seq = 1;
  const pushSession = (dateStr, hour, min, taskId = "t-1", completed = true, actualMinutes = 25) => {
    const start = new Date(`${dateStr}T${String(hour).padStart(2, "0")}:10:00`).getTime();
    const s = {
      id: `s-${seq++}`,
      taskId,
      kind: "focus",
      startedAt: start,
      endedAt: start + (completed ? min : actualMinutes) * 60000,
      minutes: min,
      completed,
    };
    if (!completed) s.actualMinutes = actualMinutes;
    sessions.push(s);
  };

  // 连续 7 天专注（2026-11-23 .. 2026-11-29），其中周日 2026-11-29 达成 9 个超额完成 + 早鸟 + 夜航
  ["2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27", "2026-11-28"].forEach((d) => {
    pushSession(d, 10, 25);
  });
  // 周六 2026-11-28 补齐 4 个零中断番茄 -> 触发谌龙、李梓嘉、志田千阳
  pushSession("2026-11-28", 11, 25);
  pushSession("2026-11-28", 14, 25);
  pushSession("2026-11-28", 15, 25);
  // 周日 2026-11-29（今天）：9 个完整番茄（含 08:10 早鸟与 21:10 夜航）+ 1 个中断
  [8, 9, 10, 11, 13, 14, 15, 16, 21].forEach((hr) => pushSession(today, hr, 25, "t-1", true));
  pushSession(today, 17, 25, "t-2", false, 12);

  const stats = computeStats(sessions, today, 8);
  assert.equal(stats.todayCount, 9);
  assert.equal(stats.streak, 7);
  assert.equal(stats.bestStreak, 7);
  assert.equal(stats.isNewRecord, true);

  const mastery = computeMastery(3100);
  assert.equal(mastery.tier, 4);
  assert.equal(mastery.key, "pom.mastery.4");

  const heatmap = buildHeatmap(stats.byDayMap, today, 8);
  assert.equal(heatmap.cells.length, 84);
  assert.ok(heatmap.activeDays >= 7);
  assert.equal(heatmap.peakCount, 9);

  const rhythm = computeFocusRhythm(sessions);
  assert.equal(rhythm.buckets.length, 12);
  assert.ok(rhythm.totalMinutes > 0);
  assert.ok(rhythm.peakShare > 0);

  const share = computeProjectShare(
    sessions,
    [
      { id: "t-1", projectId: "p-1" },
      { id: "t-2", projectId: null },
    ],
    [{ id: "p-1", name: "工作", color: "tomato" }],
    { from: today, to: today },
  );
  assert.equal(share.items.length, 2);
  assert.equal(share.items[0].color, "tomato");

  const forest = preview.buildForestModel(
    sessions,
    [{ id: "t-1", title: "审阅路线图", projectId: "p-1" }, { id: "t-2", title: "边界测试", projectId: null }],
    [{ id: "p-1", name: "工作", color: "#d94f4f" }],
    today,
  );
  assert.equal(forest.totalTrees, 18, "仅已完成番茄种树，中断不计入");
  assert.equal(forest.todayTrees, 9);
  assert.equal(forest.groves.length, 1);
  assert.equal(forest.tierKey, "pom.forest.tier2");

  const library = preview.buildLibraryModel(
    sessions,
    [{ id: "t-1", title: "审阅路线图", projectId: "p-1" }, { id: "t-2", title: "边界测试", projectId: null }],
    [{ id: "p-1", name: "工作", color: "#d94f4f" }],
    today,
    10,
  );
  assert.equal(library.totalBooks, 18);
  assert.equal(library.todayBooks, 9);
  assert.equal(library.shelves.length, 2, "每层 10 本，18 本自动排成 2 层书架");
  assert.equal(library.tierKey, "pom.library.tier2");
  assert.equal(library.books[0].code, "No.001");

  // 全局悬浮显隐策略：smart 仅活跃时显示，在番茄钟视图内自动隐身
  const idlePom = freshPomodoro(DEFAULT_SETTINGS);
  const runningPom = { ...idlePom, running: true, endsAt: 60000 };
  assert.equal(shouldShowCompanionFloat(idlePom, { funWidget: "buddy", companionFloat: "smart" }, { mounted: false, view: "today" }, 0), false);
  assert.equal(shouldShowCompanionFloat(runningPom, { funWidget: "buddy", companionFloat: "smart" }, { mounted: false, view: "today" }, 1000), true);
  assert.equal(shouldShowCompanionFloat(runningPom, { funWidget: "buddy", companionFloat: "smart" }, { mounted: true, view: "pomodoro" }, 1000), false);
  assert.equal(shouldShowCompanionFloat(idlePom, { funWidget: "buddy", companionFloat: "always" }, { mounted: true, view: "today" }, 0), true);
  assert.equal(shouldShowCompanionFloat(runningPom, { funWidget: "buddy", companionFloat: "off" }, { mounted: false, view: "today" }, 1000), false);
  assert.equal(shouldShowCompanionFloat(runningPom, { funWidget: "none", companionFloat: "always" }, { mounted: false, view: "today" }, 1000), false);
  assert.equal(
    shouldShowCompanionFloat(idlePom, { funWidget: "buddy", companionFloat: "off" }, { mounted: true, view: "pomodoro" }, 0, true),
    true,
    "点击弹出按钮显式固定（pinned）时，即使在番茄钟页或设为 off 也应立即显示页面内悬浮小窗",
  );
});

test("森林自动分林区、书架自动添层与悬浮小窗双通道显式弹出", async () => {
  const {
    FOREST_GROVE_CAPACITY,
    buildForestModel,
    buildLibraryModel,
    toggleCompanionPopout,
    isCompanionPopoutOpen,
  } = preview;

  assert.equal(FOREST_GROVE_CAPACITY, 60);

  // 生成 65 个已完成番茄：森林自动拆为 2 片林区（60 + 5），每层 20 本书自动扩展为 4 层书架
  const manySessions = Array.from({ length: 65 }, (_, i) => ({
    id: `m-${i + 1}`,
    taskId: "t-1",
    startedAt: 1764000000000 + i * 3600000,
    endedAt: 1764000000000 + i * 3600000 + 25 * 60000,
    minutes: i % 5 === 0 ? 45 : 25,
    completed: true,
  }));
  const bigForest = buildForestModel(manySessions, [{ id: "t-1", title: "长程攻坚", projectId: "p-1" }], [{ id: "p-1", name: "工作", color: "#c94c4c" }], "2026-11-29");
  assert.equal(bigForest.totalTrees, 65);
  assert.equal(bigForest.groves.length, 2);
  assert.equal(bigForest.groves[0].trees.length, 60);
  assert.equal(bigForest.groves[1].trees.length, 5);
  assert.equal(bigForest.tierKey, "pom.forest.tier4");

  const bigLibrary = buildLibraryModel(manySessions, [{ id: "t-1", title: "长程攻坚", projectId: "p-1" }], [{ id: "p-1", name: "工作", color: "#c94c4c" }], "2026-11-29", 20);
  assert.equal(bigLibrary.totalBooks, 65);
  assert.equal(bigLibrary.shelves.length, 4, "65 本书按每层 20 本应自动添加至 4 层书架");
  assert.equal(bigLibrary.shelves[3].books.length, 5);
  assert.equal(bigLibrary.tierKey, "pom.library.tier3");

  // 模拟 Electron 宿主：window.documentPictureInPicture 存在但 requestWindow 抛错拒绝
  const origPip = globalThis.window && globalThis.window.documentPictureInPicture;
  try {
    if (globalThis.window) {
      globalThis.window.documentPictureInPicture = {
        requestWindow: async () => {
          throw new Error("NotSupportedError: DocumentPictureInPicture disabled in Electron");
        },
      };
    }
    assert.equal(isCompanionPopoutOpen(), false);
    const opened = await toggleCompanionPopout();
    assert.deepEqual(opened, { open: true, mode: "in-page" }, "PiP 被宿主拒绝时应无缝回退到页面内全局悬浮小窗");
    assert.equal(isCompanionPopoutOpen(), true);
    const toastAfterOpen = preview.__internal.dataStore.getToast();
    assert.ok(toastAfterOpen && toastAfterOpen.message.length > 0, "开启后应弹出显式 Toast 反馈");

    const closed = await toggleCompanionPopout();
    assert.deepEqual(closed, { open: false, mode: "closed" }, "再次点击应立即收起悬浮小窗");
    assert.equal(isCompanionPopoutOpen(), false);
    preview.__internal.dataStore.dismissToast();
  } finally {
    if (globalThis.window) {
      if (origPip === undefined) delete globalThis.window.documentPictureInPicture;
      else globalThis.window.documentPictureInPicture = origPip;
    }
  }
});

test("超大体量加固：万级番茄计算性能与书架虚拟滚动窗口（支持 10 万棵树 / 百万册书）", () => {
  const { buildForestModel, buildLibraryModel, computeVisibleShelfRange } = preview;

  // 1. 虚拟窗口：0 层、2 层、455 层、50000 层（百万册规模）始终只挂载常数级 DOM
  assert.deepEqual(computeVisibleShelfRange(0, 0, 640, 132, 3), { start: 0, end: 0, topSpacer: 0, bottomSpacer: 0 });
  const small = computeVisibleShelfRange(2, 0, 640, 132, 3);
  assert.equal(small.start, 0);
  assert.equal(small.end, 2);
  assert.equal(small.topSpacer, 0);
  assert.equal(small.bottomSpacer, 0);

  // 50,000 层书架（约 110 万册），滚到中间位置时，实际渲染楼层数不超过 12 层
  const millionMid = computeVisibleShelfRange(50_000, 25_000 * 132, 640, 132, 3);
  assert.ok(millionMid.end - millionMid.start <= 12, `实际挂载楼层应受控，当前为 ${millionMid.end - millionMid.start}`);
  assert.equal(millionMid.topSpacer + (millionMid.end - millionMid.start) * 132 + millionMid.bottomSpacer, 50_000 * 132);

  // 2. 10,000 条真实会话模型构建与性能校验
  const tenK = Array.from({ length: 10_000 }, (_, i) => ({
    id: `scale-${i + 1}`,
    taskId: `task-${i % 120}`,
    startedAt: 1700000000000 + i * 1800000,
    endedAt: 1700000000000 + i * 1800000 + 25 * 60000,
    minutes: 25,
    completed: true,
  }));
  const t0 = Date.now();
  const f = buildForestModel(tenK, [], [], "2026-11-29");
  const l = buildLibraryModel(tenK, [], [], "2026-11-29", 22);
  const elapsedMs = Date.now() - t0;

  assert.equal(f.totalTrees, 10_000);
  assert.equal(f.groves.length, Math.ceil(10_000 / 60));
  assert.equal(l.totalBooks, 10_000);
  assert.equal(l.shelves.length, Math.ceil(10_000 / 22));
  assert.ok(elapsedMs < 1500, `10,000 条模型构建应快速完成，实际耗时 ${elapsedMs}ms`);

  const fMacro = preview.buildForestMacroModel(f);
  assert.equal(fMacro.totalTrees, 10_000);
  assert.equal(fMacro.regions.length, 4);
  assert.equal(fMacro.breakdown.reduce((acc, b) => acc + b.count, 0), 10_000);

  const lMacro = preview.buildLibraryMacroModel(l);
  assert.equal(lMacro.totalBooks, 10_000);
  assert.equal(lMacro.floorCount, l.floorCount);
  assert.ok(lMacro.wings.length >= 1);

  // 山谷按树种独立过滤，四山谷树木总数之和等于全林总数
  const rCedar = preview.filterForestByRegion(f, "cedar");
  const rMaple = preview.filterForestByRegion(f, "maple");
  const rGinkgo = preview.filterForestByRegion(f, "ginkgo");
  const rSakura = preview.filterForestByRegion(f, "sakura");
  assert.equal(rCedar.totalTrees + rMaple.totalTrees + rGinkgo.totalTrees + rSakura.totalTrees, 10_000);
  assert.ok(rMaple.trees.every((tr) => tr.species === 4), "红枫溪谷仅包含红枫");
  assert.ok(rGinkgo.trees.every((tr) => tr.species === 3), "金叶银杏高地仅包含银杏");

  // 分馆独立紧凑排架，仅保留该分馆对应项目藏书
  const firstWing = lMacro.wings[0];
  const wingLib = preview.buildWingLibraryModel(l, firstWing.id);
  assert.equal(wingLib.totalBooks, firstWing.count);
  assert.equal(wingLib.wingIndex, 1);
  assert.ok(wingLib.books.every((b) => b.projectId === firstWing.id));
});

test("时间去向：项目与归档分离、同名任务聚合、项目下钻与星图气泡布局", () => {
  const {
    computeProjectShare,
    computeTaskDistribution,
    computeBubbleLayout,
    layoutBubbleLabel,
    bubbleTextWidth,
    bubbleChordWidth,
  } = preview;
  const baseStamp = new Date("2026-12-04T09:00:00").getTime();
  const makeSess = (id, taskId, minutes) => ({
    id,
    taskId,
    kind: "focus",
    startedAt: baseStamp,
    endedAt: baseStamp + minutes * 60000,
    minutes,
    completed: true,
  });

  const tasks = [
    { id: "t-del-keep-not-needed" },
    { id: "t-in-1", title: "30 minutes every day", projectId: null },
    { id: "t-in-2", title: "30 minutes every day", projectId: null },
    { id: "t-in-3", title: "30 minutes every day", projectId: null },
    { id: "t-in-4", title: "30 minutes every day", projectId: null },
    { id: "t-llm-1", title: "LLM Eval", projectId: "p-llm" },
  ];
  const projects = [{ id: "p-llm", name: "LLM", color: "sky" }];
  const sessions = [
    makeSess("s1", "t-missing", 200),
    makeSess("s2", "t-in-1", 50),
    makeSess("s3", "t-in-2", 30),
    makeSess("s4", "t-in-3", 30),
    makeSess("s5", "t-in-4", 30),
    makeSess("s6", "t-llm-1", 25),
  ];
  const distRange = { from: "2026-12-04", to: "2026-12-04" };

  // 1. 项目占比区分收件箱（inbox）与已删除任务（deleted），以及有色项目
  const share = computeProjectShare(sessions, tasks, projects, distRange);
  assert.equal(share.totalMinutes, 365);
  assert.equal(share.items.length, 3);
  assert.deepEqual(
    share.items.map((item) => item.color),
    ["deleted", "inbox", "sky"],
  );
  assert.equal(share.items[0].isDeleted, true);
  assert.equal(share.items[1].isInbox, true);
  assert.equal(share.items[2].name, "LLM");

  // 2. 开启同名合并后，4 条重复收件箱任务聚合为 1 行并腾出空间给 LLM
  const merged = computeTaskDistribution(sessions, tasks, projects, distRange, { mergeSameTitle: true, limit: 5 });
  assert.equal(merged.items.length, 3);
  assert.equal(merged.items[0].isDeleted, true);
  assert.equal(merged.items[1].title, "30 minutes every day");
  assert.equal(merged.items[1].minutes, 140);
  assert.equal(merged.items[1].mergedCount, 4);
  assert.equal(merged.items[2].projectName, "LLM");
  assert.equal(merged.items[2].color, "sky");

  // 3. 关闭同名合并后，按 taskId 展开并保留 limit 截断
  const unmerged = computeTaskDistribution(sessions, tasks, projects, distRange, { mergeSameTitle: false, limit: 5 });
  assert.equal(unmerged.items.length, 5);
  assert.equal(unmerged.items.filter((i) => i.title === "30 minutes every day").length, 4);

  // 4. 项目过滤下钻只返回目标项目任务
  const filtered = computeTaskDistribution(sessions, tasks, projects, distRange, { projectKey: "p-llm" });
  assert.equal(filtered.items.length, 1);
  assert.equal(filtered.items[0].taskId, "t-llm-1");

  // 5. 星图气泡布局：8 个气泡（真实截图规模）也严格落在画布内且两两不重叠
  const galaxyItems = [
    { key: "a", title: "Neuro Nexus Weekly", minutes: 25, color: "sky" },
    { key: "b", title: "多邻国和不背单词", minutes: 15, color: "inbox" },
    { key: "c", title: "30 minutes every day", minutes: 30, color: "inbox" },
    { key: "d", title: "多邻国和不背单词", minutes: 15, color: "inbox" },
    { key: "e", title: "30 minutes every day", minutes: 30, color: "inbox" },
    { key: "f", title: "多邻国和不背单词", minutes: 15, color: "inbox" },
    { key: "g", title: "30 minutes every day", minutes: 30, color: "inbox" },
    { key: "h", title: "已删除任务", minutes: 125, color: "deleted" },
  ];
  const bubbles = computeBubbleLayout(galaxyItems, 540, 212);
  assert.equal(bubbles.length, galaxyItems.length);
  for (let i = 1; i < bubbles.length; i += 1) {
    assert.ok(bubbles[i - 1].minutes >= bubbles[i].minutes, "按分钟降序返回");
  }
  for (let i = 0; i < bubbles.length; i += 1) {
    const b = bubbles[i];
    assert.ok(b.x - b.r >= 0 && b.x + b.r <= 540, "气泡水平不越界");
    assert.ok(b.y - b.r >= 0 && b.y + b.r <= 212, "气泡垂直不越界");
    for (let j = i + 1; j < bubbles.length; j += 1) {
      const other = bubbles[j];
      const dist = Math.hypot(other.x - b.x, other.y - b.y);
      assert.ok(dist >= b.r + other.r - 0.5, "气泡间不重叠");
    }
  }

  // 6. 气泡内文字收纳：每行文字宽度不超过所在基线的弦长，且截断必须带省略号
  for (const bubble of bubbles) {
    const fullTitle = bubble.title;
    const lines = layoutBubbleLabel(fullTitle, bubble.r, `${bubble.minutes} 分钟`);
    assert.ok(lines.length >= 1, "至少有时长行");
    for (const line of lines) {
      assert.ok(line.text.length > 0, "气泡内不留空行");
      assert.ok(
        bubbleTextWidth(line.text, line.size) <=
          bubbleChordWidth(bubble.r, line.y, line.kind === "dur" ? 0.84 : 0.7) + 0.5,
        `“${line.text}” 溢出半径 ${bubble.r.toFixed(1)} 的气泡`,
      );
    }
    const titleLines = lines.filter((line) => line.kind === "title").map((line) => line.text);
    if (titleLines.length) {
      const joined = titleLines.join("").replace(/\s+/g, "");
      const last = titleLines[titleLines.length - 1];
      assert.ok(
        joined === fullTitle.replace(/\s+/g, "") || last.endsWith("…"),
        "标题要么完整展示，要么截断带省略号",
      );
    }
  }

  // 7. 极小气泡只显示时长，不硬塞标题
  const tinyLabel = layoutBubbleLabel("很长的标题", 20, "1 分钟");
  assert.equal(tinyLabel[0].kind, "dur");
  assert.equal(tinyLabel[0].text, "1 分钟");
});
