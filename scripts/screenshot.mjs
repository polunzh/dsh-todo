#!/usr/bin/env node
/**
 * dsh-todo · screenshots via headless Chrome CDP
 *
 *   node scripts/screenshot.mjs
 *   node scripts/screenshot.mjs --keep
 *
 * Writes panel, calendar, pomodoro, header and sidebar screenshots to
 * preview/screenshots/ (1440×900 unless noted).
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { startPreviewServer } from "../preview/server.mjs";

const here = fileURLToPath(new URL(".", import.meta.url));
const root = resolve(here, "..");
const outDir = join(root, "preview", "screenshots");
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const keepAlive = process.argv.includes("--keep");
const settleMs = 1200;
const minPngBytes = 20 * 1024;

mkdirSync(outDir, { recursive: true });

const shots = [
  {
    name: "panel-light",
    width: 1440,
    height: 900,
    url: "?view=today&theme=light&locale=zh",
    narrative: "中文 · 今天视图（亮色，分逾期与今天，展示优先级条与番茄徽标）",
  },
  {
    name: "panel-dark",
    width: 1440,
    height: 900,
    url: "?view=today&theme=dark&locale=zh",
    narrative: "中文 · 今天视图（暗色，自适应宿主深色主题）",
  },
  {
    name: "panel-light-en",
    width: 1440,
    height: 900,
    url: "?view=today&theme=light&locale=en",
    narrative: "English · Today view (light theme, full English translations)",
  },
  {
    name: "calendar",
    width: 1440,
    height: 900,
    url: "?view=calendar&theme=light&locale=zh",
    narrative: "日历视图（月历网格，高亮当天并带任务圆点，右侧任务联动）",
  },
  {
    name: "pomodoro",
    width: 1440,
    height: 1380,
    url: "?view=pomodoro&theme=light&locale=zh&fun=terrarium",
    narrative: "中文 · 番茄钟工作台（专注森林：每番茄种一棵手绘树 + 今日收获舱与统计）",
  },
  {
    name: "pomodoro-en",
    width: 1440,
    height: 1380,
    url: "?view=pomodoro&theme=light&locale=en&fun=terrarium",
    narrative: "English · Pomodoro workspace (Focus Forest: 1 tree per pomodoro + 5 focus statistics modules)",
  },
  {
    name: "pomodoro-buddy-dark",
    width: 1440,
    height: 1380,
    url: "?view=pomodoro&theme=dark&locale=zh&todoTheme=navy-blue&fun=buddy&popout=1&hover=.todo-fun-tool-btn.is-active",
    narrative: "中文 · 暗色番茄钟（小比熊图书馆：自动扩展精装书架 + 悬浮小窗与即时 Hover 说明）",
  },
  {
    name: "pomodoro-buddy-dark-en",
    width: 1440,
    height: 1380,
    url: "?view=pomodoro&theme=dark&locale=en&todoTheme=navy-blue&fun=buddy&popout=1&hover=.todo-fun-tool-btn.is-active",
    narrative: "English · Dark Pomodoro workspace with Bichon Library, active pop-out pod & instant tooltip",
  },
  {
    name: "pomodoro-forest-full",
    width: 1440,
    height: 900,
    url: "?view=pomodoro&theme=light&locale=zh&fun=terrarium&fullscreen=1",
    narrative: "中文 · 专注森林全屏全景（点击画幅展开完整山谷与全部手绘树木）",
  },
  {
    name: "pomodoro-forest-full-en",
    width: 1440,
    height: 900,
    url: "?view=pomodoro&theme=light&locale=en&fun=terrarium&fullscreen=1",
    narrative: "English · Fullscreen Focus Forest panorama",
  },
  {
    name: "pomodoro-library-full",
    width: 1440,
    height: 900,
    url: "?view=pomodoro&theme=light&locale=zh&fun=buddy&fullscreen=1",
    narrative: "中文 · 小比熊大图书馆全屏全景（自动扩展多层精装书架与项目筛选）",
  },
  {
    name: "pomodoro-library-full-en",
    width: 1440,
    height: 900,
    url: "?view=pomodoro&theme=light&locale=en&fun=buddy&fullscreen=1",
    narrative: "English · Fullscreen Bichon Grand Library panorama",
  },
  {
    name: "pomodoro-forest-macro",
    width: 1440,
    height: 900,
    url: "?view=pomodoro&theme=light&locale=zh&fun=terrarium&fullscreen=1&macro=1",
    narrative: "中文 · 专注森林宏观国家公园沙盘（山谷林区地标 + 生态构成 + 一键下钻）",
  },
  {
    name: "pomodoro-forest-macro-en",
    width: 1440,
    height: 900,
    url: "?view=pomodoro&theme=light&locale=en&fun=terrarium&fullscreen=1&macro=1",
    narrative: "English · Focus Forest Macro Park Map panorama",
  },
  {
    name: "pomodoro-library-macro",
    width: 1440,
    height: 900,
    url: "?view=pomodoro&theme=light&locale=zh&fun=buddy&fullscreen=1&macro=1",
    narrative: "中文 · 小比熊大图书馆宏观建筑剖面导览（分馆导航 + 楼层直达电梯）",
  },
  {
    name: "pomodoro-library-macro-en",
    width: 1440,
    height: 900,
    url: "?view=pomodoro&theme=light&locale=en&fun=buddy&fullscreen=1&macro=1",
    narrative: "English · Bichon Grand Library Hall Map & Floor Elevator",
  },
  {
    name: "pomodoro-stats-30d",
    width: 1440,
    height: 1380,
    url: "?view=pomodoro&theme=light&locale=zh",
    afterReady: `new Promise((resolve) => { document.querySelectorAll(".todo-stats-range-btn")[1]?.click(); setTimeout(resolve, 120); })`,
    narrative: "中文 · 统计区切到 30 天（按周聚合柱状图 + 任务分布 + 专注记录）",
  },
  {
    name: "pomodoro-stats-day",
    width: 1440,
    height: 1380,
    url: "?view=pomodoro&theme=light&locale=zh",
    afterReady: `new Promise((resolve) => { [...document.querySelectorAll(".todo-pom-bar")].at(-1)?.click(); setTimeout(resolve, 120); })`,
    narrative: "中文 · 点柱选中单日（当日汇总 + 分布与记录跟随 + 中断会话标签）",
  },
  {
    name: "pomodoro-galaxy",
    width: 1440,
    height: 1380,
    url: "?view=pomodoro&theme=light&locale=zh",
    afterReady: `new Promise((resolve) => { const btns = [...document.querySelectorAll(".todo-alloc-seg-btn")]; btns.at(-1)?.click(); setTimeout(resolve, 260); })`,
    narrative: "中文 · 时间去向星图（气泡面积 ∝ 时长，标题与时长自动收进气泡内）",
  },
  {
    name: "pomodoro-galaxy-en",
    width: 1440,
    height: 1380,
    url: "?view=pomodoro&theme=light&locale=en",
    afterReady: `new Promise((resolve) => { const btns = [...document.querySelectorAll(".todo-alloc-seg-btn")]; btns.at(-1)?.click(); setTimeout(resolve, 260); })`,
    narrative: "English · Time Allocation Constellation (labels fitted inside bubbles)",
  },
  {
    name: "pomodoro-galaxy-dark",
    width: 1440,
    height: 1380,
    url: "?view=pomodoro&theme=dark&locale=zh&todoTheme=navy-blue",
    afterReady: `new Promise((resolve) => { const btns = [...document.querySelectorAll(".todo-alloc-seg-btn")]; btns.at(-1)?.click(); setTimeout(resolve, 260); })`,
    narrative: "中文 · 暗色星图（气泡使用深色底，白字对比度 ≥ 4.5:1）",
  },
  {
    name: "pomodoro-mobile",
    width: 390,
    height: 1400,
    url: "?view=pomodoro&theme=light&locale=zh",
    narrative: "窄屏番茄钟：计时盘在上，统计区在下依次堆叠",
  },
  {
    name: "settings-sound",
    width: 1440,
    height: 900,
    url: "?view=pomodoro&theme=light&locale=zh",
    afterReady: `new Promise((resolve) => { document.querySelector(".todo-open-settings")?.click(); setTimeout(resolve, 120); })`,
    narrative: "中文 · 插件设置：完成音效、结束提示音与嘀嗒声三个开关，默认开启",
  },
  {
    name: "settings-sound-en",
    width: 1440,
    height: 900,
    url: "?view=pomodoro&theme=light&locale=en",
    afterReady: `new Promise((resolve) => { document.querySelector(".todo-open-settings")?.click(); setTimeout(resolve, 120); })`,
    narrative: "English · Plugin settings with the Completion, End alert and Ticking switches, all on",
  },
  {
    name: "theme-switcher",
    width: 1440,
    height: 900,
    url: "?view=pomodoro&theme=light&locale=zh",
    afterReady: `new Promise((resolve) => { document.querySelector(".todo-open-settings")?.click(); setTimeout(() => { document.querySelector(".todo-theme-trigger")?.click(); resolve(); }, 80); })`,
    narrative: "中文 · 顶栏插件设置中的主题选择器（五套主题、当前选择与色板预览）",
  },
  {
    name: "theme-switcher-en",
    width: 1440,
    height: 900,
    url: "?view=pomodoro&theme=light&locale=en&todoTheme=navy-blue",
    afterReady: `new Promise((resolve) => { document.querySelector(".todo-open-settings")?.click(); setTimeout(() => { document.querySelector(".todo-theme-trigger")?.click(); resolve(); }, 80); })`,
    narrative: "English · Theme picker with Navy Blue selected",
  },
  {
    name: "theme-switcher-mobile",
    width: 390,
    height: 844,
    url: "?view=pomodoro&theme=light&locale=zh",
    afterReady: `new Promise((resolve) => { document.querySelector(".todo-open-settings")?.click(); setTimeout(() => { document.querySelector(".todo-theme-trigger")?.click(); resolve(); }, 80); })`,
    narrative: "中文 · 窄屏主题选择器（全宽锚定弹层与 44px 触控项）",
  },
  {
    name: "footer-timer",
    width: 1440,
    height: 900,
    url: "?mode=footer&pom=running&bound=LLM&fun=buddy&theme=light&locale=zh",
    narrative: "侧边栏左下角常驻番茄钟（专注中）+ 右下角小比熊全局悬浮伴侣舱",
  },
  {
    name: "footer-timer-dark",
    width: 1440,
    height: 900,
    url: "?mode=footer&pom=running&bound=LLM&fun=buddy&theme=dark&locale=zh",
    narrative: "侧边栏左下角番茄钟与全局悬浮伴侣舱（深色主题）",
  },
  {
    name: "footer-timer-idle",
    width: 1440,
    height: 900,
    url: "?mode=footer&pom=idle&bound=LLM&theme=light&locale=zh",
    narrative: "宽栏空闲：低强调的「专注 25:00」与幽灵播放键",
  },
  {
    name: "footer-timer-break",
    width: 1440,
    height: 900,
    url: "?mode=footer&pom=short-running&theme=light&locale=zh",
    narrative: "宽栏短休：蓝色进度环与短休读数，与专注一眼可分",
  },
  {
    name: "footer-timer-en",
    width: 1440,
    height: 900,
    url: "?mode=footer&pom=running&bound=Review&fun=buddy&theme=light&locale=en",
    narrative: "English · Persistent pomodoro at the sidebar foot + global Bichon companion pod",
  },
  {
    name: "footer-timer-rail",
    width: 1440,
    height: 900,
    url: "?mode=footer-rail&pom=running&theme=light&locale=zh",
    narrative: "收起侧边栏：设置图标上方的番茄图标环与秒数，单击暂停",
  },
  {
    name: "footer-timer-rail-dark",
    width: 1440,
    height: 900,
    url: "?mode=footer-rail&pom=running&theme=dark&locale=zh",
    narrative: "收起侧边栏的番茄图标环（深色主题）",
  },
  {
    name: "task-focus",
    width: 1440,
    height: 900,
    url: "?view=today&theme=light&locale=zh",
    afterReady: `new Promise((resolve) => {
      const row = [...document.querySelectorAll(".todo-item")].find((item) => item.querySelector(".todo-chip-focus"));
      row?.querySelector(".todo-item-title")?.click();
      setTimeout(resolve, 320);
    })`,
    narrative: "任务级专注时长：任务行带 15′ 徽标，详情抽屉是唯一设置入口",
  },
  {
    name: "task-focus-en",
    width: 1440,
    height: 900,
    url: "?view=today&theme=light&locale=en",
    afterReady: `new Promise((resolve) => {
      const row = [...document.querySelectorAll(".todo-item")].find((item) => item.querySelector(".todo-chip-focus"));
      row?.querySelector(".todo-item-title")?.click();
      setTimeout(resolve, 320);
    })`,
    narrative: "English · Per-task focus length with the 15′ chip and drawer field",
  },
  {
    name: "subtask-edit",
    width: 1440,
    height: 900,
    url: "?view=today&theme=light&locale=zh",
    afterReady: `new Promise((resolve) => {
      const row = [...document.querySelectorAll(".todo-item")].find((item) => item.querySelector(".todo-chip-button"));
      row?.querySelector(".todo-item-title")?.click();
      setTimeout(() => {
        const titles = document.querySelectorAll(".todo-drawer-subtask-title");
        titles[titles.length - 1]?.click();
        setTimeout(resolve, 260);
      }, 320);
    })`,
    narrative: "子任务就地编辑：抽屉里点标题直接改名，Enter 提交、Esc 取消",
  },
  {
    name: "subtask-edit-en",
    width: 1440,
    height: 900,
    url: "?view=today&theme=light&locale=en",
    afterReady: `new Promise((resolve) => {
      const row = [...document.querySelectorAll(".todo-item")].find((item) => item.querySelector(".todo-chip-button"));
      row?.querySelector(".todo-item-title")?.click();
      setTimeout(() => {
        const titles = document.querySelectorAll(".todo-drawer-subtask-title");
        titles[titles.length - 1]?.click();
        setTimeout(resolve, 260);
      }, 320);
    })`,
    narrative: "English · Renaming a subtask in place from the drawer",
  },
  {
    name: "mobile",
    width: 390,
    height: 844,
    url: "?view=today&theme=light&locale=zh",
    narrative: "窄屏视图（移动端 390×844，折叠侧栏为顶部下拉）",
  },
];

async function launchChrome(port) {
  const profileDir = `/tmp/dsh-todo-chrome-${Date.now()}`;
  const args = [
    "--headless=new",
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profileDir}`,
    // 无 GUI/受限沙箱环境（CI、agent 终端）下也能起浏览器并连上 CDP
    "--no-sandbox",
    "--remote-allow-origins=*",
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-background-networking",
    "--disable-sync",
    "--disable-translate",
    "--hide-scrollbars",
    "--metrics-recording-only",
    "--mute-audio",
    "about:blank",
  ];
  const proc = spawn(CHROME, args, { stdio: "ignore" });
  proc.on("error", (err) => {
    console.error("Failed to launch Chrome:", err);
    process.exit(1);
  });
  // Wait until debug endpoint is listening
  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 100));
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (res.ok) return { proc, port, profileDir };
    } catch {}
  }
  throw new Error("Chrome debug port failed to respond");
}

function cdpClient(wsUrl) {
  const ws = new WebSocket(wsUrl);
  let id = 1;
  const pending = new Map();
  const eventListeners = new Set();

  const openPromise = new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });

  ws.onmessage = (event) => {
    try {
      const data = JSON.parse(event.data);
      if (data.id && pending.has(data.id)) {
        const { resolve, reject } = pending.get(data.id);
        pending.delete(data.id);
        if (data.error) reject(new Error(data.error.message || JSON.stringify(data.error)));
        else resolve(data.result);
      } else {
        for (const fn of eventListeners) fn(data);
      }
    } catch (err) {
      console.error("CDP parse error", err);
    }
  };

  async function send(method, params = {}) {
    await openPromise;
    const reqId = id++;
    return new Promise((resolve, reject) => {
      pending.set(reqId, { resolve, reject });
      ws.send(JSON.stringify({ id: reqId, method, params }));
    });
  }

  function onEvent(fn) {
    eventListeners.add(fn);
    return () => eventListeners.delete(fn);
  }

  function close() {
    try {
      ws.close();
    } catch {}
  }

  return { send, onEvent, close };
}

async function captureShot(cdp, baseUrl, spec) {
  const targetUrl = baseUrl + spec.url;
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width: spec.width,
    height: spec.height,
    deviceScaleFactor: 2,
    mobile: spec.width < 500,
  });

  const pageErrors = [];
  const off = cdp.onEvent((ev) => {
    if (ev.method === "Runtime.exceptionThrown") {
      pageErrors.push(ev.params?.exceptionDetails?.text || "runtime exception");
    }
  });

  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  // 无头浏览器默认认为页面没有焦点，:focus 样式不生效；截图需要真实的聚焦边框。
  await cdp.send("Emulation.setFocusEmulationEnabled", { enabled: true });

  // Reset ready flag on current execution context if any
  try {
    await cdp.send("Runtime.evaluate", {
      expression: `(() => { if (typeof window !== "undefined") { window.__previewReady = false; delete document.documentElement.dataset.ready; } })()`,
    });
  } catch {}

  // Wait for load event
  let pageLoaded = false;
  const loadPromise = new Promise((resolve) => {
    const unsub = cdp.onEvent((ev) => {
      if (ev.method === "Page.loadEventFired") {
        unsub();
        pageLoaded = true;
        resolve();
      }
    });
  });

  await cdp.send("Page.navigate", { url: targetUrl });
  await Promise.race([loadPromise, new Promise((r) => setTimeout(r, 4000))]);

  // Poll for ready
  let ready = false;
  const start = Date.now();
  while (Date.now() - start < 10000) {
    await new Promise((r) => setTimeout(r, 150));
    const evalRes = await cdp.send("Runtime.evaluate", {
      expression: `Boolean(window.__previewReady && document.documentElement.dataset.ready === "1" && !window.__previewLoadError)`,
      returnByValue: true,
    });
    if (evalRes?.result?.value === true) {
      ready = true;
      break;
    }
    const errRes = await cdp.send("Runtime.evaluate", {
      expression: `window.__previewLoadError ? String(window.__previewLoadError.stack || window.__previewLoadError) : null`,
      returnByValue: true,
    });
    if (errRes?.result?.value) {
      throw new Error(`Page script load error: ${errRes.result.value}`);
    }
  }

  if (!ready) throw new Error(`Timed out waiting for preview readiness on ${spec.url}`);
  await new Promise((r) => setTimeout(r, settleMs));
  if (spec.afterReady) {
    await cdp.send("Runtime.evaluate", { expression: spec.afterReady, awaitPromise: true });
    await new Promise((r) => setTimeout(r, 150));
  }

  // Assert banner is hidden
  const bannerVisible = await cdp.send("Runtime.evaluate", {
    expression: `(() => { const b = document.getElementById("preview-banner"); if (!b) return false; const r = b.getBoundingClientRect(); return r.width > 0 && r.height > 0 && window.getComputedStyle(b).display !== "none"; })()`,
    returnByValue: true,
  });
  if (bannerVisible?.result?.value === true) {
    throw new Error("preview-banner is unexpectedly visible in screenshot!");
  }

  // Take screenshot
  const shotData = await cdp.send("Page.captureScreenshot", {
    format: "png",
    fromSurface: true,
    captureBeyondViewport: false,
  });

  off();

  const buffer = Buffer.from(shotData.data, "base64");
  const outFile = join(outDir, `${spec.name}.png`);
  writeFileSync(outFile, buffer);
  const tooSmall = buffer.length < minPngBytes;
  console.log(`${tooSmall ? "!" : "✓"} ${spec.name}.png (${(buffer.length / 1024).toFixed(1)} KB) — ${spec.narrative}`);
  if (tooSmall) {
    const bodyText = await cdp.send("Runtime.evaluate", {
      expression: `({ text: (document.body.innerText || "").slice(0, 600), html: document.getElementById("main-mount")?.innerHTML?.length || 0, ready: window.__previewReady })`,
      returnByValue: true,
    });
    console.warn("  suspiciously small screenshot; page state:", JSON.stringify(bodyText?.result?.value));
    return false;
  }

  if (pageErrors.length > 0) {
    console.warn(`  [warning] page threw exceptions: ${pageErrors.join("; ")}`);
  }
  return true;
}

async function main() {
  const chromePort = 59000 + Math.floor(Math.random() * 800);
  const { server, url } = await startPreviewServer(0);
  console.log(`Preview server running at ${url}`);

  const chrome = await launchChrome(chromePort);
  console.log(`Chrome launched with remote debug port ${chromePort}`);

  try {
    const listRes = await fetch(`http://127.0.0.1:${chromePort}/json/list`);
    const tabs = await listRes.json();
    let pageTarget = tabs.find((tab) => tab.type === "page" && tab.webSocketDebuggerUrl);
    if (!pageTarget) {
      const created = await fetch(`http://127.0.0.1:${chromePort}/json/new?about:blank`, { method: "PUT" });
      pageTarget = await created.json();
    }
    if (!pageTarget || !pageTarget.webSocketDebuggerUrl) throw new Error("No usable Chrome page target found");

    const cdp = cdpClient(pageTarget.webSocketDebuggerUrl);

    const failures = [];
    for (const spec of shots) {
      const ok = await captureShot(cdp, url, spec);
      if (!ok) failures.push(spec.name);
    }

    cdp.close();
    console.log(`\n${shots.length - failures.length}/${shots.length} screenshots written to preview/screenshots/`);
    if (failures.length > 0) {
      throw new Error(`Screenshots too small or blank: ${failures.join(", ")}`);
    }
  } finally {
    if (!keepAlive) {
      chrome.proc.kill("SIGKILL");
      server.close();
    } else {
      console.log(`--keep enabled. Server: ${url}`);
    }
  }
}

main().catch((err) => {
  console.error("Screenshot generation failed:", err);
  process.exit(1);
});
