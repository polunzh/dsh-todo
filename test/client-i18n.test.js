/**
 * 客户端契约与 i18n 测试（test/client-i18n.test.js）
 *
 * 校验：
 *  - 模块结构：__ModuleLoader__ 注册、inject、只 require react、两个 slot；
 *  - 中英字典键完全一致、模板占位符一致、源码里用到的键都有翻译；
 *  - DICT 之外没有遗留硬编码中文（输入解析词汇与注释除外）；
 *  - 样式全部走宿主 --dsw-* token，没有硬编码黑白颜色；
 *  - 销毁时清掉样式、定时器、window 监听与 locale 注册。
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const CLIENT_PATH = join(root, "lib", "client.js");
const SOURCE = readFileSync(CLIENT_PATH, "utf8");
const STORAGE_KEY = "dsh-todo/pomodoro";
const PANEL_ID = "dsh-todo";
const PACKAGE_NAME = "@polunzh/dsh-todo";

/* ============================ 运行环境 ============================ */

function installGlobals(stubs) {
  const saved = new Map();
  for (const [key, value] of Object.entries(stubs)) {
    saved.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  }
  return () => {
    for (const [key, descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  };
}

function createEnv(options = {}) {
  const env = {
    styles: [],
    intervals: new Map(),
    timeouts: new Map(),
    listeners: new Map(),
    effects: [],
    disposals: 0,
    registrations: [],
    injections: [],
    localeRegistrations: [],
    localeDisposeCount: 0,
    requireNames: [],
    snapshot: { active: options.activeLocale || "zh-CN" },
    seed: options.seed,
  };
  let nextId = 1;
  const storage = new Map();
  if (options.seed) storage.set(STORAGE_KEY, JSON.stringify(options.seed));

  env.document = {
    baseURI: "http://127.0.0.1:51671/",
    head: { append: (node) => env.styles.push(node) },
    createElement(tag) {
      const node = { tagName: String(tag).toUpperCase(), id: "", textContent: "" };
      node.remove = () => {
        const index = env.styles.indexOf(node);
        if (index >= 0) env.styles.splice(index, 1);
      };
      return node;
    },
    getElementById(id) {
      return env.styles.find((node) => node.id === id) || null;
    },
  };

  env.localStorage = {
    getItem: (key) => (storage.has(key) ? storage.get(key) : null),
    setItem: (key, value) => storage.set(key, String(value)),
    removeItem: (key) => storage.delete(key),
    clear: () => storage.clear(),
  };
  env.storage = storage;

  env.window = {
    addEventListener(type, handler) {
      const set = env.listeners.get(type) || new Set();
      set.add(handler);
      env.listeners.set(type, set);
    },
    removeEventListener(type, handler) {
      const set = env.listeners.get(type);
      if (set) set.delete(handler);
    },
    __dshTodoPreview: options.demo,
  };

  env.timers = {
    setInterval(callback, ms) {
      const id = nextId++;
      env.intervals.set(id, { callback, ms });
      return id;
    },
    clearInterval(id) {
      env.intervals.delete(id);
    },
    setTimeout(callback, ms) {
      const id = nextId++;
      env.timeouts.set(id, { callback, ms });
      return id;
    },
    clearTimeout(id) {
      env.timeouts.delete(id);
    },
  };

  env.load = () => {
    let registration = null;
    env.window.__ModuleLoader__ = {
      load(value) {
        registration = value;
      },
    };
    // 在同一个 realm 里执行，window 作为参数传进去（模块闭包引用的就是它）。
    new Function("window", SOURCE)(env.window);
    assert.ok(registration, "没有调用 window.__ModuleLoader__.load");
    env.registration = registration;
    env.exports = registration.factory((name) => {
      env.requireNames.push(name);
      if (name !== "react") throw new Error(`不允许 require ${name}`);
      // 只需要 createElement：测试会直接调用注册出来的组件来检查 props 转发。
      return {
        createElement: (type, props, ...children) => ({ type, props: props || {}, children }),
      };
    });
  };

  env.makeContext = (localeAvailable = options.localeAvailable !== false) => {
    const ctx = {
      get(name) {
        return options.services ? options.services[name] : undefined;
      },
      effect(fn) {
        const disposer = fn();
        if (typeof disposer === "function") env.effects.push(disposer);
        return disposer;
      },
      slots: {
        inject(name, callback) {
          env.injections.push(name);
          callback();
        },
        register(opts, Component) {
          env.registrations.push({ opts, Component });
          return () => {
            env.registrations = env.registrations.filter((item) => item.Component !== Component);
          };
        },
      },
    };
    if (localeAvailable) {
      ctx.locale = {
        register(namespace, dict) {
          env.localeRegistrations.push({ namespace, dict });
          return () => {
            env.localeDisposeCount += 1;
          };
        },
        bind() {
          return null;
        },
        getSnapshot() {
          return env.snapshot;
        },
        subscribe() {
          return () => {};
        },
      };
    }
    env.ctx = ctx;
    return ctx;
  };

  env.disposeAll = () => {
    env.effects.forEach((disposer) => {
      env.disposals += 1;
      disposer();
    });
    env.effects = [];
  };

  return env;
}

/** 装好全局桩 → 加载模块 → apply → 跑断言 → 全部销毁并还原全局。 */
function withPlugin(options, run) {
  const env = createEnv(options);
  const restore = installGlobals({
    document: env.document,
    localStorage: env.localStorage,
    fetch: () => Promise.reject(new Error("offline")),
    setInterval: env.timers.setInterval,
    clearInterval: env.timers.clearInterval,
    setTimeout: env.timers.setTimeout,
    clearTimeout: env.timers.clearTimeout,
  });
  try {
    env.load();
    env.exports.apply(env.makeContext());
    return { result: run(env), env };
  } finally {
    env.disposeAll();
    restore();
  }
}

/* ============================ 模块结构 ============================ */

test("模块注册 id、inject 与仅 require react", () => {
  withPlugin({}, (env) => {
    assert.equal(env.registration.id, PACKAGE_NAME);
    assert.deepEqual(env.exports.inject, ["slots", "locale"]);
    assert.deepEqual(env.requireNames, ["react"], "工厂函数只能 require react");
    assert.equal(env.exports.__preview.PANEL_ID, PANEL_ID);
    assert.equal(env.exports.__preview.API, "todo/api/");
    assert.equal(env.registration.factory.length, 1);
  });
});

test("__preview 暴露契约要求的 8 个入口", () => {
  withPlugin({}, (env) => {
    const preview = env.exports.__preview;
    assert.equal(typeof preview.TodoPage, "function");
    assert.equal(typeof preview.parseQuickAdd, "function");
    assert.equal(typeof preview.pomodoroReducer, "function");
    assert.equal(typeof preview.DICT, "object");
    assert.equal(typeof preview.PANEL_ID, "string");
    assert.equal(typeof preview.API, "string");
    assert.equal(typeof preview.localDate, "function");
    assert.equal(typeof preview.formatDue, "function");
    assert.equal(env.window.__preview, preview, "window.__preview 应该可被预览页取到");
  });
});

test("任务行播放按钮复用直接启动专注路径且不切换视图", () => {
  const start = SOURCE.indexOf("const handleStartFocus = (task) => {");
  const end = SOURCE.indexOf("const handleAddSubtask", start);
  assert.ok(start > 0 && end > start, "找不到直接启动专注处理器");
  const body = SOURCE.slice(start, end);
  assert.match(body, /pomodoroEngine\.dispatch\(\{ type: "bind", taskId: task\.id \}\)/, "必须绑定所选任务");
  assert.match(body, /pomodoroEngine\.dispatch\(\{ type: "setMode", mode: "focus" \}\)/, "空闲时必须切入专注模式");
  assert.match(
    body,
    /pomodoroEngine\.dispatch\(minutes \? \{ type: "start", minutes \} : \{ type: "start" \}\)/,
    "空闲时必须直接开始倒计时，任务级专注时长优先",
  );
  assert.equal(/setView\(/.test(body), false, "直接启动不应跳转番茄钟视图");
  assert.match(SOURCE, /onFocus: handleStartFocus/, "任务行播放按钮必须复用直接启动处理器");
});

test("优先级渲染在行首左栏，右栏不再放优先级标签", () => {
  assert.match(SOURCE, /function PriorityFlag\(props\)/, "需要 PriorityFlag 左栏组件");
  assert.match(SOURCE, /h\(PriorityFlag, \{ priority \}\)/, "任务行首位渲染 PriorityFlag");
  // 无优先级时保留空列占位，标题不左右跳动
  assert.match(
    SOURCE,
    /return h\("span", \{ className: "todo-priority-col", "aria-hidden": "true" \}\)/,
    "无优先级必须渲染空 todo-priority-col 占位",
  );
  // 旧的右侧标签与 2px 色条彻底移除
  assert.equal(SOURCE.includes("todo-priority-bar"), false, "旧版 todo-priority-bar 必须删除");
  const taskRowStart = SOURCE.indexOf("function TaskRow");
  const taskRowBody = SOURCE.slice(taskRowStart, taskRowStart + 9000);
  assert.equal(taskRowBody.includes("todo-priority-label"), false, "标题行内不应再渲染优先级标签");
  // 左栏列与标签样式
  assert.match(SOURCE, /\.todo-priority-col \{\s*\n\s*flex: none; width: 22px;/, "左栏固定 22px 列宽");
  assert.match(SOURCE, /font-variant-numeric: tabular-nums;\s*\n\}/, "标签数字必须等宽");
  assert.match(SOURCE, /padding: 0 4px; border-radius: 5px; line-height: 16px; font-size: 10\.5px;/, "P0 胶囊用 4px 内边距");
});

test("番茄钟模式按钮垂直居中，且没有无用的沉浸模式入口", () => {
  assert.match(SOURCE, /\.todo-pom-mode \{\s*display: inline-flex; align-items: center; justify-content: center;/, "模式按钮必须垂直居中");
  assert.match(SOURCE, /height: 32px; padding: 0 14px;/, "模式按钮需要稳定的点击高度与水平内边距");
  assert.equal(/immersive|Immersive/.test(SOURCE), false, "番茄钟不应保留沉浸模式状态、控件或文案");
});

test("任务详情抽屉覆盖当前页面，并使用轻量透明遮罩", () => {
  assert.match(SOURCE, /\.todo-drawer-overlay \{\s*position: fixed; inset: 0; z-index: 30;/, "抽屉必须覆盖宿主视口");
  assert.match(SOURCE, /background: color-mix\(in oklab, var\(--dsw-alias-label-primary\) 10%, transparent\);/, "遮罩必须保留当前页面内容可见");
  assert.equal(/var\(--dsw-alias-bg-overlay/.test(SOURCE), false, "抽屉不能使用不透明的宿主 overlay 色块");
});

test("注册 sidebar.panellist、main 与会话右上角的番茄钟工具", () => {
  const { env } = withPlugin({}, () => {});
  assert.deepEqual(env.injections, ["sidebar.panellist", "main", "conversation.session.header.utilities"]);
  assert.equal(env.registrations.length, 3);

  const sidebar = env.registrations.find((item) => item.opts.name === "sidebar.panellist");
  assert.ok(sidebar, "缺少 sidebar.panellist 注册");
  assert.equal(sidebar.opts.id, PANEL_ID);
  assert.equal(sidebar.opts.order, 22);
  assert.equal(typeof sidebar.opts.label, "function", "label 必须是函数，跟随语言切换");
  assert.equal(typeof sidebar.Component, "function");

  const main = env.registrations.find((item) => item.opts.name === "main");
  assert.ok(main, "缺少 main 注册");
  assert.equal(main.opts.key, PANEL_ID);
  assert.equal(typeof main.Component, "function");

  const headerTimer = env.registrations.find((item) => item.opts.name === "conversation.session.header.utilities");
  assert.ok(headerTimer, "缺少 conversation.session.header.utilities 注册");
  assert.equal(headerTimer.opts.id, "dsh-todo-pomodoro");
  assert.equal(headerTimer.opts.order, 5);
  assert.equal(typeof headerTimer.Component, "function");
});

test("会话顶栏倒计时独立于打开面板入口，并始终优先保留", () => {
  const start = SOURCE.indexOf("function PomodoroHeaderTimer()");
  const end = SOURCE.indexOf("function TopBar", start);
  assert.ok(start > 0 && end > start, "找不到会话顶栏番茄钟组件");
  const body = SOURCE.slice(start, end);
  assert.match(body, /const timerText = formatClock\(remaining\)/, "顶栏读数必须使用 mm:ss");
  assert.match(body, /h\("span", \{ className: "todo-header-timer-readout" \}, timerText\)/, "顶栏读数必须是独立元素");
  assert.match(body, /role: "group",[\s\S]*?"aria-label": timerLabel/, "顶栏容器必须提供当前模式和时间的可访问名称");
  assert.match(body, /className: "todo-header-timer-main",[\s\S]*?onClick: openPanel/, "原有主入口必须继续打开待办面板");
  assert.match(SOURCE, /\.todo-header-timer-readout \{[\s\S]*?display: inline-flex; flex: none;[\s\S]*?min-width: 4\.5ch;[\s\S]*?font-variant-numeric: tabular-nums;/, "读数必须显式显示、禁止收缩并保持表格数字");
  assert.match(SOURCE, /@media \(max-width: 920px\) \{ \.todo-header-timer-skip \{ display: none; \} \}/, "空间不足时应先收起跳过按钮");
});

test("侧边栏倒计时用 mm:ss，休息带模式名，展开时挂到所在行右端", () => {
  const start = SOURCE.indexOf("function sidebarBadge(");
  assert.ok(start > 0, "找不到 sidebarBadge");
  const end = SOURCE.indexOf("/* ============================ 小组件", start);
  const body = SOURCE.slice(start, end);
  assert.match(body, /formatClock\(/, "倒计时必须走 formatClock（mm:ss）");
  assert.equal(/String\(minutes\)/.test(body), false, "旧的整分钟写法应当已经移除");
  assert.equal(/todo-panel-badge/.test(SOURCE), false, "旧的分钟角标样式应当已经移除");
  assert.match(body, /closest\("button"\)/, "展开态要挂到宿主行（button）上");
  assert.match(SOURCE, /\.todo-row-timer/, "需要行尾倒计时的样式");
  assert.match(SOURCE, /\.todo-panel-timer/, "需要收起态图标下方倒计时的样式");
  assert.match(SOURCE, /\.todo-row-timer\.is-break/, "展开态休息需要单独配色");
  assert.match(body, /sidebarRowInset\(/, "行尾倒计时要给置顶图钉一类控件让位");
  assert.match(SOURCE, /\.todo-panel-timer\.is-break/, "收起态休息需要单独配色");
});

test("展开栏倒计时给行右侧的置顶图钉让位", () => {
  const { env } = withPlugin({}, (env) => {
    const { sidebarRowInset } = env.exports.__preview;
    const row = { left: 0, right: 232, top: 100, bottom: 136 };
    const pin = { left: 206, top: 108, bottom: 128, width: 20, height: 20 };
    assert.equal(sidebarRowInset(row, [], 10), 10, "没有控件时用默认间距");
    assert.equal(sidebarRowInset(row, [pin], 10), 32, "图钉右侧 6px：6 + 20 + 6");
    assert.equal(
      sidebarRowInset(row, [{ ...pin, top: 200, bottom: 220 }], 10),
      10,
      "不在这一行上的控件不该影响间距",
    );
    assert.equal(sidebarRowInset(row, [{ ...pin, width: 0, height: 0 }], 10), 10, "隐藏的控件量不到尺寸");
    assert.equal(
      sidebarRowInset(row, [{ ...pin, left: 160, width: 72 }], 10),
      78,
      "更宽的右侧控件按它的左缘让位",
    );
    assert.equal(
      sidebarRowInset(row, [{ ...pin, left: 100, width: 132 }], 10),
      10,
      "铺开整行的浮层不算行尾控件，避免把倒计时推走",
    );
  });
  assert.ok(env.registrations.length >= 3);
});

test("侧边栏倒计时：专注未开始不打扰，休息未开始也带模式名显示", () => {
  const { env } = withPlugin({}, (env) => {
    const preview = env.exports.__preview;
    preview.setPreviewLocale("zh");
    const settings = preview.__internal.DEFAULT_SETTINGS;
    const now = Date.UTC(2026, 10, 9, 6, 0, 0);
    const focusIdle = { mode: "focus", running: false, endsAt: null, remainingMs: 25 * 60000 };
    assert.equal(preview.sidebarBadge(focusIdle, settings, now).active, false, "专注未开始应当安静");

    const focusPaused = { mode: "focus", running: false, endsAt: null, remainingMs: 10 * 60000 };
    assert.equal(preview.sidebarBadge(focusPaused, settings, now).active, true, "专注中途暂停要继续显示");

    const focusRunning = { mode: "focus", running: true, endsAt: now + 18 * 60000 + 41000, remainingMs: 25 * 60000 };
    const running = preview.sidebarBadge(focusRunning, settings, now);
    assert.equal(running.text, "18:41");
    assert.equal(running.break, false);

    const shortIdle = { mode: "short", running: false, endsAt: null, remainingMs: 5 * 60000 };
    const short = preview.sidebarBadge(shortIdle, settings, now);
    assert.equal(short.active, true, "短休未开始也要出现在侧边栏");
    assert.equal(short.break, true);
    assert.equal(short.text, "短休 05:00");
    assert.equal(short.compactText, "短休 05:00", "收起栏中文也用短标签");

    const longRunning = { mode: "long", running: true, endsAt: now + 15 * 60000, remainingMs: 15 * 60000 };
    const long = preview.sidebarBadge(longRunning, settings, now);
    assert.equal(long.text, "长休 15:00");
    assert.equal(long.break, true);

    // 收起栏只有 56px 宽：英文用短标签，完整模式名留给展开栏
    preview.setPreviewLocale("en");
    const enShort = preview.sidebarBadge(shortIdle, settings, now);
    assert.equal(enShort.text, "Short break 05:00");
    assert.equal(enShort.compactText, "Break 05:00");

    preview.setPreviewLocale(null);
  });
  assert.ok(env.registrations.length >= 3);
});

test("侧边栏组件把宿主的 size / active 原样转发（展开 16、收起 18 走不同排版）", () => {
  const { env } = withPlugin({}, (env) => {
    const sidebar = env.registrations.find((item) => item.opts.name === "sidebar.panellist");
    const wide = sidebar.Component({ size: 16, active: true });
    assert.equal(wide.props.size, 16, "宿主的 size 必须转发生效");
    assert.equal(wide.props.active, true, "宿主的 active 必须转发生效");
    const rail = sidebar.Component({ size: 18, active: false });
    assert.equal(rail.props.size, 18);
    const bare = sidebar.Component();
    assert.equal(typeof bare.type, "function", "没有 props 时也要渲染组件");
  });
  assert.ok(env.registrations.length >= 3);
});

test("注册两个全局快捷键：番茄钟开关与打开面板", () => {
  const registered = [];
  const disposed = [];
  const shortcuts = {
    register(command) {
      registered.push(command);
      return () => disposed.push(command.id);
    },
  };
  const { env } = withPlugin({ services: { shortcuts } }, (inner) => {
    assert.deepEqual(
      registered.map((command) => command.id),
      ["dsh-todo.pomodoro.toggle", "dsh-todo.panel.open"],
    );
    const toggle = registered[0];
    assert.equal(toggle.label(), "开始 / 暂停番茄钟");
    assert.deepEqual(toggle.regions, ["page", "editable"]);
    for (const profile of [
      "desktop:macos",
      "desktop:windows",
      "desktop:linux",
      "web:macos",
      "web:windows",
    ]) {
      assert.ok(toggle.defaults[profile], `缺少 ${profile} 默认组合`);
      assert.deepEqual(toggle.defaults[profile].modifiers, ["primary", "alt"]);
    }
    // 运行一次：真的把番茄钟切到运行态并写进 localStorage
    const outcome = toggle.resolve({ modal: null });
    assert.equal(outcome.status, "handled");
    outcome.run();
    const stored = JSON.parse(inner.storage.get(STORAGE_KEY));
    assert.equal(stored.running, true);

    const open = registered[1];
    assert.equal(open.resolve({ modal: null }).status, "handled");
  });
  assert.equal(env.registrations.length, 3);
  // withPlugin 退出时统一销毁 effect，快捷键 disposer 必须随之调用
  assert.deepEqual(disposed, ["dsh-todo.pomodoro.toggle", "dsh-todo.panel.open"]);
});

test("没有 shortcuts 服务时不注册快捷键也不报错", () => {
  const { env } = withPlugin({}, () => {});
  assert.equal(env.registrations.length, 3);
});

test("label() 跟随宿主语言切换（zh / en）", () => {
  const { env } = withPlugin({}, (env) => {
    const sidebar = env.registrations.find((item) => item.opts.name === "sidebar.panellist");
    assert.equal(sidebar.opts.label(), "待办");
    env.snapshot.active = "en";
    assert.equal(sidebar.opts.label(), "To-do");
    env.snapshot.active = "en-US";
    assert.equal(sidebar.opts.label(), "To-do");
    env.snapshot.active = "zh-CN";
    assert.equal(sidebar.opts.label(), "待办");
  });
  assert.equal(env.localeRegistrations[0].namespace, PANEL_ID);
});

test("预览页可用 window.__dshTodoPreview.locale 覆盖语言", () => {
  withPlugin({ demo: { locale: "en" } }, (env) => {
    const sidebar = env.registrations.find((item) => item.opts.name === "sidebar.panellist");
    assert.equal(sidebar.opts.label(), "To-do");
  });
});

test("没有 locale 服务时也能取到文案", () => {
  withPlugin({ localeAvailable: false }, (env) => {
    const sidebar = env.registrations.find((item) => item.opts.name === "sidebar.panellist");
    assert.ok(["待办", "To-do"].includes(sidebar.opts.label()));
  });
});

/* ============================ 字典 ============================ */

test("中英字典键集合完全一致，且没有空文案", () => {
  withPlugin({}, (env) => {
    const { DICT } = env.exports.__preview;
    const zh = Object.keys(DICT.zh).sort();
    const en = Object.keys(DICT.en).sort();
    assert.ok(zh.length > 150, `字典太小：${zh.length}`);
    assert.deepEqual(en, zh, "中英字典键必须一一对应");
    for (const key of zh) {
      assert.equal(typeof DICT.zh[key], "string", `zh.${key} 不是字符串`);
      assert.equal(typeof DICT.en[key], "string", `en.${key} 不是字符串`);
      assert.ok(DICT.zh[key].trim().length > 0, `zh.${key} 是空的`);
      assert.ok(DICT.en[key].trim().length > 0, `en.${key} 是空的`);
    }
  });
});

test("同一个键的 {占位符} 中英一致", () => {
  withPlugin({}, (env) => {
    const { DICT } = env.exports.__preview;
    const placeholders = (value) => [...String(value).matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();
    for (const key of Object.keys(DICT.zh)) {
      assert.deepEqual(placeholders(DICT.en[key]), placeholders(DICT.zh[key]), `${key} 的占位符不一致`);
    }
  });
});

test("源码里的 t(\"key\") 都在字典里", () => {
  withPlugin({}, (env) => {
    const { DICT } = env.exports.__preview;
    const literalKeys = new Set([...SOURCE.matchAll(/\bt\(\s*"([^"]+)"/g)].map((match) => match[1]));
    assert.ok(literalKeys.size > 100, `静态文案键太少：${literalKeys.size}`);
    const missing = [...literalKeys].filter((key) => !DICT.zh[key] || !DICT.en[key]);
    assert.deepEqual(missing, [], `这些键没有翻译：${missing.join(", ")}`);

    // t(`prefix.${...}`) 这种动态键，至少前缀要在字典里
    const dynamicPrefixes = new Set([...SOURCE.matchAll(/\bt\(\s*`([^`$]*)\$\{/g)].map((match) => match[1]));
    for (const prefix of dynamicPrefixes) {
      const covered = Object.keys(DICT.zh).some((key) => key.startsWith(prefix));
      assert.ok(covered, `动态键前缀没有对应文案：${prefix}`);
    }
  });
});

test("枚举型命名空间覆盖完整（view / rec / weekday / month / color / pom.mode / error）", () => {
  withPlugin({}, (env) => {
    const { DICT } = env.exports.__preview;
    const has = (key) => assert.ok(DICT.zh[key] && DICT.en[key], `缺少 ${key}`);

    ["today", "upcoming", "inbox", "completed", "projects", "calendar", "pomodoro", "search"].forEach((view) =>
      has(`view.${view}`),
    );
    ["none", "daily", "weekday", "weekly", "monthly"].forEach((freq) => has(`rec.${freq}`));
    for (let weekday = 0; weekday <= 6; weekday += 1) {
      has(`weekday.${weekday}`);
      has(`weekday.short.${weekday}`);
    }
    for (let month = 1; month <= 12; month += 1) has(`date.monthShort.${month}`);
    ["tomato", "amber", "lime", "sky", "grape", "slate"].forEach((color) => has(`project.color.${color}`));
    ["focus", "short", "long"].forEach((mode) => has(`pom.mode.${mode}`));

    // contract 第 2 节的错误码都要有可读文案
    [
      "invalid-body",
      "invalid-title",
      "title-too-long",
      "invalid-due",
      "invalid-priority",
      "invalid-labels",
      "invalid-parent",
      "invalid-recurrence",
      "invalid-id",
      "invalid-project",
      "invalid-settings",
      "invalid-session",
      "not-found",
      "method-not-allowed",
      "already-exists",
      "tasks-limit",
      "projects-limit",
      "project-not-empty",
      "body-too-large",
      "internal",
      "network",
      "unknown",
    ].forEach((code) => has(`error.${code}`));
  });
});

/* ============================ 无硬编码文案 ============================ */

/** 去掉 DICT 字面量与自然语言解析词汇（输入关键词，不是界面文案），再去掉注释。 */
function codeWithoutDictionaryOrComments(source) {
  const dictStart = source.indexOf("const DICT = {");
  const dictEnd = source.indexOf("let localeApi = null;", dictStart);
  assert.ok(dictStart > 0 && dictEnd > dictStart, "找不到 DICT 区域");

  const parseStart = source.indexOf("const PARSE_WORDS = {");
  const parseEnd = source.indexOf("/* ============================ 番茄钟状态机", parseStart);
  assert.ok(parseStart > 0 && parseEnd > parseStart, "找不到自然语言解析词汇区域");

  return (source.slice(0, dictStart) + source.slice(dictEnd, parseStart) + source.slice(parseEnd))
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");
}

test("DICT 之外没有遗留硬编码中文", () => {
  const code = codeWithoutDictionaryOrComments(SOURCE);
  const leftovers = [];
  for (const match of code.matchAll(/(["'`])((?:\\.|[^\\])*?)\1/g)) {
    if (/[\u4e00-\u9fa5]/.test(match[2])) leftovers.push(match[2]);
  }
  assert.deepEqual(leftovers, [], `界面文案必须走 t()，发现硬编码：${leftovers.join(" / ")}`);
  assert.equal(/[\u4e00-\u9fa5]/.test(code), false);
});

test("解析词汇区域确实包含中文关键词（上面的排除不是空档）", () => {
  const parseStart = SOURCE.indexOf("const PARSE_WORDS = {");
  const parseEnd = SOURCE.indexOf("/* ============================ 番茄钟状态机", parseStart);
  const region = SOURCE.slice(parseStart, parseEnd);
  for (const word of ["今天", "明天", "周五", "每天", "下午"]) {
    assert.ok(region.includes(word), `解析词汇里缺少 ${word}`);
  }
});

/* ============================ 样式 ============================ */

test("样式只用 --dsw-* token，字面色值只允许集中在 brand-palette", () => {
  const cssStart = SOURCE.indexOf("const CSS = `");
  const cssEnd = SOURCE.indexOf("\n`;", cssStart);
  assert.ok(cssStart > 0 && cssEnd > cssStart, "找不到 CSS 字符串");
  const css = SOURCE.slice(cssStart, cssEnd);

  assert.ok(css.includes("--dsw-alias-bg-base"), "应使用宿主背景 token");
  assert.ok(css.includes("--dsw-alias-label-primary"), "应使用宿主字色 token");
  assert.ok(css.includes("--dsw-alias-border-l1"), "应使用宿主边框 token");
  assert.ok(/--dsw-radius-/.test(css), "应使用宿主圆角 token");
  assert.ok(/--dsw-shadow-/.test(css), "应使用宿主阴影 token");

  // 品牌强调色集中在一个可审计的 brand-palette 区块；区块之外禁止任何字面色值
  const brandStart = css.indexOf("/* brand-palette:start */");
  const brandEnd = css.indexOf("/* brand-palette:end */");
  assert.ok(brandStart > 0 && brandEnd > brandStart, "缺少 brand-palette 区块");
  const outside =
    css.slice(0, brandStart) + css.slice(brandEnd + "/* brand-palette:end */".length);

  assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(outside), false, "brand-palette 之外不允许硬编码十六进制颜色");
  assert.equal(/\brgba?\(/.test(outside), false, "brand-palette 之外不允许硬编码 rgb 颜色");
  assert.equal(/:\s*(white|black)\s*[;}]/.test(outside), false, "brand-palette 之外不允许硬编码黑白色");
  assert.equal(/\b(background|color|border-color)\s*:\s*(white|black)\b/.test(outside), false);

  // 品牌区块外，自定义变量必须由宿主 token 派生
  for (const match of outside.matchAll(/(--todo-[a-z-]+)\s*:\s*([^;]+);/g)) {
    assert.match(match[2], /var\(--dsw-/, `${match[1]} 必须由 --dsw-* token 派生`);
  }
  // 暗色差异只交给品牌强调色，且必须落在 brand-palette 区块内
  assert.equal(/data-ds-dark-theme/.test(outside), false, "暗色分支只应出现在 brand-palette 内");
});

test("插件设置从顶栏统一打开，不在番茄钟视图重复", () => {
  assert.match(SOURCE, /function PluginSettingsDrawer\(props\)/, "需要统一设置面板组件");
  assert.match(SOURCE, /className: "todo-icon-btn todo-open-settings"/, "顶栏必须提供设置入口");
  assert.match(SOURCE, /onClick: ui\.onOpenSettings/, "顶栏设置入口必须可打开面板");
  assert.match(SOURCE, /settingsOpen \? h\(PluginSettingsDrawer/, "根节点需要渲染统一设置面板");
  assert.match(SOURCE, /role: "dialog"/, "设置面板必须声明对话框语义");
  assert.match(SOURCE, /closeOnEscape/, "设置面板必须支持 Escape 关闭");
  const pomodoroStart = SOURCE.indexOf("function PomodoroView(props)");
  const pomodoroEnd = SOURCE.indexOf("function SettingNumber", pomodoroStart);
  assert.equal(SOURCE.slice(pomodoroStart, pomodoroEnd).includes("todo-pom-settings"), false, "番茄钟视图不应重复设置控件");
});

test("主题选择器提供五个持久化主题与无障碍键盘交互", () => {
  withPlugin({}, (env) => {
    const { THEMES, resolveThemeId } = env.exports.__preview.__internal;
    assert.deepEqual(
      THEMES.map((theme) => theme.id),
      ["studio-vivid", "deep-teal", "warm-orange", "navy-blue", "rose-warm-gray"],
    );
    assert.equal(resolveThemeId("unknown"), "studio-vivid");
  });

  assert.match(SOURCE, /data-todo-theme": resolveThemeId\(state\.settings\.theme\)/, "主题应挂在应用根节点");
  assert.match(SOURCE, /role: "listbox"/, "主题弹层必须是 listbox");
  assert.match(SOURCE, /role: "option"/, "主题项必须是 option");
  assert.match(SOURCE, /"aria-haspopup": "listbox"/, "触发器必须声明 listbox");
  assert.match(SOURCE, /"aria-expanded": open/, "触发器必须暴露展开状态");
  assert.match(SOURCE, /"pointerdown"/, "打开时点击外部应关闭选择器");
  assert.match(SOURCE, /event\.key === "Escape"/, "Escape 应关闭选择器");
  assert.match(SOURCE, /event\.key === "ArrowDown"/, "方向键应移动选项焦点");
  assert.match(SOURCE, /ui\.onTheme\(id\)/, "选择主题需要立即保存");
  assert.match(SOURCE, /updateTheme\(theme\)/, "主题写入需要单独处理乐观更新与回滚");
  assert.match(SOURCE, /min-height: 44px/, "窄屏主题触控目标至少 44px");
  assert.match(SOURCE, /width: 320px/, "桌面主题弹层保持紧凑宽度");
});

test("主题调色板覆盖五个主题、深浅宿主模式与宿主入口令牌", () => {
  for (const id of ["studio-vivid", "deep-teal", "warm-orange", "navy-blue", "rose-warm-gray"]) {
    assert.match(SOURCE, new RegExp(`data-todo-theme=\\"${id}\\"`), `缺少 ${id} 的主题令牌`);
  }
  assert.match(SOURCE, /body\[data-ds-dark-theme\] \.todo-root\[data-todo-theme="deep-teal"\]/);
  assert.match(SOURCE, /:root:has\(\.todo-root\[data-todo-theme="warm-orange"\]\)/);
  assert.match(SOURCE, /--dsh-todo-accent/, "面板外的宿主入口应使用同步令牌");
  assert.match(SOURCE, /--todo-on-accent/, "强调按钮必须有显式对比色");
});

test("设置里的嘀嗒声开关与试听共用合成函数", () => {
  assert.match(SOURCE, /t\("settings\.tickSound"\)/, "设置行需要嘀嗒声文案");
  assert.match(SOURCE, /t\("settings\.tickSoundHint"\)/, "设置行需要说明文案");
  assert.match(SOURCE, /settings\.tickSound === true/, "开关应回显持久化的 tickSound");
  assert.match(SOURCE, /ui\.onSettings\(\{ tickSound: event\.target\.checked \}\)/, "开关改动应立刻保存");
  assert.match(SOURCE, /onClick: playTickPreview/, "试听按钮与真实嘀嗒共用合成函数");
  assert.match(SOURCE, /settingsSnapshot\(\)\.tickSound && state\.mode === "focus"/, "只在专注模式读实时开关");
});

test("完成音效开关与结束提示音分开", () => {
  assert.match(SOURCE, /t\("settings\.completeSound"\)/, "设置行需要完成音效文案");
  assert.match(SOURCE, /t\("settings\.completeSoundHint"\)/, "设置行需要完成音效说明");
  assert.match(SOURCE, /settings\.completeSound === true/, "开关应回显持久化的 completeSound");
  assert.match(SOURCE, /ui\.onSettings\(\{ completeSound: event\.target\.checked \}\)/, "开关改动应立刻保存");
  assert.match(SOURCE, /onClick: playCompletionChime/, "完成音效的试听与真实完成音共用同一函数");
  assert.match(SOURCE, /state\.settings\.completeSound\) playCompletionChime\(\)/, "完成任务只受 completeSound 控制");
  assert.match(SOURCE, /onClick: playChime/, "结束提示音的试听仍播结束音");
  assert.match(SOURCE, /t\("settings\.soundHint"\)/, "结束提示音需要独立说明");
});

test("完成与保存反馈包含专属结构、撤销与共享提示音", () => {
  assert.match(SOURCE, /kind: "completed"/, "完成提示需要专属 kind");
  assert.match(SOURCE, /actionLabel: t\("toast\.undo"\)/, "完成提示需要撤销动作");
  assert.match(SOURCE, /duration: 6000/, "完成提示需要保留六秒撤销窗口");
  assert.match(SOURCE, /pauseToast/, "提示计时应可在悬停或聚焦时暂停");
  assert.match(SOURCE, /playCompletionChime\(\)/, "完成成功后应播放专属确认音");
  assert.match(SOURCE, /primeAudio\(\)/, "勾选任务的用户手势应预热音频");
  assert.match(SOURCE, /todo-drawer-save/, "详情抽屉需要显式保存按钮");
  assert.match(SOURCE, /event\.metaKey \|\| event\.ctrlKey/, "详情抽屉需要支持 Cmd\/Ctrl + Enter");
  assert.match(SOURCE, /saveQueueRef/, "手动保存与自动保存需要串行化");
});

test("全量按钮均配备悬停说明（data-tip 或 title），且全局即时气泡挂载与销毁无泄漏", () => {
  const lines = SOURCE.split("\n");
  const missing = [];
  for (let i = 0; i < lines.length; i += 1) {
    const two = `${lines[i]} ${lines[i + 1] || ""}`;
    const prevTwo = `${lines[i - 1] || ""} ${lines[i]}`;
    if (/h\(\s*"button"/.test(two) && !/h\(\s*"button"/.test(prevTwo)) {
      const chunk = lines.slice(i, i + 18).join("\n");
      if (!/(?:\btitle|"data-tip")\s*:/.test(chunk)) {
        missing.push(i + 1);
      }
    }
  }
  assert.deepEqual(missing, [], `以下行号的按钮缺少悬停说明：${missing.join(", ")}`);

  withPlugin({}, (env) => {
    const docListeners = new Map();
    const bodyChildren = [];
    const origCreate = env.document.createElement.bind(env.document);
    env.document.createElement = (tag) => {
      const node = origCreate(tag);
      node.style = { setProperty() {} };
      node.setAttribute = (k, v) => {
        node[k] = v;
      };
      node.removeAttribute = (k) => {
        delete node[k];
      };
      node.getBoundingClientRect = () => ({ width: 140, height: 28 });
      return node;
    };
    env.document.body = {
      appendChild(node) {
        bodyChildren.push(node);
        node.remove = () => {
          const idx = bodyChildren.indexOf(node);
          if (idx >= 0) bodyChildren.splice(idx, 1);
        };
        return node;
      },
    };
    env.document.addEventListener = (type, fn) => {
      const set = docListeners.get(type) || new Set();
      set.add(fn);
      docListeners.set(type, set);
    };
    env.document.removeEventListener = (type, fn) => {
      const set = docListeners.get(type);
      if (set) set.delete(fn);
    };

    const disposeTip = env.exports.__preview.createGlobalTooltipMount();
    assert.equal(bodyChildren.length, 1);
    assert.equal(bodyChildren[0].id, "dsh-todo-tooltip");
    assert.equal(bodyChildren[0].hidden, true);

    // 模拟鼠标悬停在带原生 title 的按钮上：自动迁移为 data-tip 并打开即时气泡
    const attrs = new Map([
      ["title", "打开设置"],
      ["data-tip-kbd", "⌘⌥J"],
    ]);
    const fakeBtn = {
      tagName: "BUTTON",
      isConnected: true,
      getAttribute: (k) => (attrs.has(k) ? attrs.get(k) : null),
      setAttribute: (k, v) => attrs.set(k, String(v)),
      removeAttribute: (k) => attrs.delete(k),
      closest: (sel) => {
        if (sel.includes(".todo-root")) return { id: "root" };
        if (sel.includes("[data-tip]")) return fakeBtn;
        return null;
      },
      contains: () => false,
      getBoundingClientRect: () => ({ left: 200, top: 120, bottom: 150, width: 32, height: 30 }),
    };

    const overHandlers = [...(docListeners.get("pointerover") || [])];
    assert.equal(overHandlers.length, 1);
    overHandlers[0]({ target: fakeBtn, pointerType: "mouse" });
    assert.equal(attrs.has("title"), false, "原生 title 应被移除以避免系统慢速黄框叠出");
    assert.equal(attrs.get("data-tip"), "打开设置");
    // 触发 150ms 首次悬停定时器
    for (const [, entry] of env.timeouts) entry.callback();
    env.timeouts.clear();
    assert.equal(bodyChildren[0].hidden, false);
    assert.match(bodyChildren[0].innerHTML, /打开设置/);
    assert.match(bodyChildren[0].innerHTML, /⌘⌥J/);

    disposeTip();
    assert.equal(bodyChildren.length, 0, "销毁后应移除 #dsh-todo-tooltip 节点");
    for (const [, set] of docListeners) {
      assert.equal(set.size, 0, "销毁后应移除全部 document 事件监听");
    }
  });
});

/* ============================ 销毁清理 ============================ */

test("销毁时清理样式、定时器、storage 监听与 locale 注册", () => {
  const now = Date.now();
  const { env } = withPlugin(
    {
      seed: {
        mode: "focus",
        endsAt: now + 60 * 1000,
        remainingMs: 60 * 1000,
        running: true,
        taskId: null,
        cycle: 1,
      },
    },
    (env) => {
      // apply 之后：注入了样式、挂了倒计时、监听了 storage、注册了字典
      assert.equal(env.styles.length, 1, "应注入一份样式");
      assert.equal(env.styles[0].id, "dsh-todo-style");
      assert.equal(env.intervals.size, 1, "运行中的番茄钟应有定时器");
      assert.equal((env.listeners.get("storage") || new Set()).size, 1, "应监听 storage");
      assert.equal(env.localeRegistrations.length, 1, "应注册中英字典");
      assert.ok(env.effects.length >= 3, "样式 / 字典 / 引擎都应挂在 ctx.effect 上");
    },
  );

  // withPlugin 结束时已执行所有 disposer
  assert.equal(env.disposals, env.effects.length + env.disposals);
  assert.equal(env.styles.length, 0, "销毁后样式节点应移除");
  assert.equal(env.intervals.size, 0, "销毁后不应有残留 interval");
  assert.equal(env.timeouts.size, 0, "销毁后不应有残留 timeout");
  assert.equal((env.listeners.get("storage") || new Set()).size, 0, "销毁后不应残留 storage 监听");
  assert.equal(env.localeDisposeCount, 1, "销毁后应释放 locale 字典注册");
  assert.equal(env.disposals >= 3, true);
});
