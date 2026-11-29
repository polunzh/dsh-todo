# 番茄钟统计、精工趣味插画与全局悬浮伴侣 实施计划

已完成宿主全局挂载机制调研与设计规格升级，接下来制定覆盖精工视觉资产、全局悬浮伴侣舱、跨应用置顶画中画与统计面板的完整实施计划。

## 1. 静态精工插画资产与同源路由（`assets/`、`lib/index.js`、`package.json`）

1. **打包收藏级 `.webp` 视觉资产（`assets/`）**：
   - 将审核确认的四套高精度插画经 `cwebp` 压缩收录至项目 `assets/` 目录（合计约 200 KB）：
     - `terrarium.webp`（微缩玻璃生态景观瓶）
     - `buddy-bichon.webp`（深夜书房戴哑光米白耳机、系暖砖红针织围巾、伴焦糖陶杯且无桌面旗帜的陪工小比熊）
     - `receipt-bichon.webp`（小票顶部专属系领巾小比熊头像复古铜版画徽记）
     - `badges-badminton.webp`（`3×3` 九宫格羽坛传奇球星透明通道破框瓷釉徽章雪碧图：林丹、李宗伟、谌龙、陶菲克、盖德、李梓嘉、桃田贤斗、志田千阳、黄雅琼）
   - 在 `package.json` 的 `files` 数组加入 `"assets"`，随插件包离线分发，运行期零外部网络请求。
2. **宿主与预览同源静态路由（`lib/index.js`、`preview/server.mjs`）**：
   - 在 `lib/index.js` 新增白名单只读路由 `GET /todo/api/assets/<filename>`（严格校验文件名正则 `/^[a-z0-9-]+\.webp$/`，杜绝路径穿越），返回 `image/webp` 与本地缓存头。
   - 在 `preview/server.mjs` 同步映射 `/todo/api/assets/*` 到 `assets/`，确保预览、截图脚本、DSH 主窗口与 `documentPictureInPicture` 子窗口同源直读。

## 2. 存储层与工具设置扩展（`lib/store.js`、`lib/index.js`）

1. **新增两个持久化设置字段（`lib/store.js`）**：
   - `FUN_WIDGETS = Object.freeze(["terrarium", "buddy", "receipt", "badges", "none"])`，默认 `funWidget: "terrarium"`。
   - `COMPANION_FLOATS = Object.freeze(["smart", "always", "off"])`，默认 `companionFloat: "smart"`（专注/休息活跃时自动跨页面悬浮）。
   - 在 `normalizeSettings` 与 `updateSettings` 完成白名单校验与旧 `state.json` 无损回退。
2. **`todo` 工具同步暴露（`lib/index.js`）**：
   - `settings` 动作与 JSON Schema 同步支持 `funWidget` 与 `companionFloat`。

## 3. 全局悬浮伴侣舱与跨应用画中画（`lib/client.js`）

1. **DSH 内跨页面全局悬浮舱（`createGlobalCompanionMount`）**：
   - 在 `apply(ctx)` 中通过 `ctx.effect` 向 `document.body` 挂载独立容器 `#dsh-todo-companion-float`（测试无 `document.body` 环境安全跳过，销毁时完整移除节点与监听）。
   - 实时订阅 `pomodoroEngine`、`dataStore` 与当前面板激活状态：当用户在 DSH 内**阅读 PDF、浏览代码、查看讲义或对话**时，按 `companionFloat` 策略自动浮现当前所选趣味形象 + 实时 `mm:ss` 倒计时 + 绑定任务 + 暂停/继续控制；当处于「待办 → 番茄钟」主视图时自动隐藏，避免同屏双份展示。
   - 支持指针拖拽停靠并记忆坐标（`localStorage["dsh-todo/companion-pos"]`），以及一键折叠为 `36px` 贴边微胶囊，不遮挡 PDF 正文或图表。
2. **跨应用系统级置顶画中画小窗（`openCompanionPiP`）**：
   - 特性检测 `window.documentPictureInPicture` 可用时，在趣味卡片头部与全局悬浮舱提供「独立置顶小窗（⧉）」按钮。
   - 点击后调用 `documentPictureInPicture.requestWindow({ width: 268, height: 318 })`，同步拷贝插件 `<style>` 令牌与当前亮暗/主题属性，实时渲染精工插画与计时控制，满足切去 macOS 预览、Zotero 等外部阅读器读 PDF 时的置顶陪伴；插件卸载或窗口关闭时自动释放。

## 4. 统计派生与番茄钟视图重构（`lib/client.js`）

1. **纯前端实时派生指标**：
   - `bestStreak` 与 `isNewRecord`（历史最佳连胜判定）；
   - `computeMastery`（六阶生涯专注等级与进度差额）；
   - `buildHeatmap`（近 12 周 84 天 5 档浓度矩阵）；
   - `computeFocusRhythm`（12 档两小时节律柱与四类峰值时段标签）；
   - `computeProjectShare`（多色项目时长占比）；
   - `evaluateBadges`（9 枚羽坛传奇球星徽章解锁状态、达成次数与首次点亮日期）；
   - `buildTodayReceipt`（锯齿热敏小票任务明细、核验印章、EAN 条码与纯文本复制串）。
2. **双栏布局与组件升级**：
   - 左栏（`364px`）：计时盘 + 四选一精工趣味卡片（生态瓶叠合动态光合状态与生长阶段胶囊；陪工小比熊叠合实时温暖状态气泡；热敏小票配比熊头像铜版画抬头、点状引导线明细、双圈印章与一键复制；羽坛星章匣配 `3×3` 九宫格球星破框瓷釉雪碧图与称号展签栏）。
   - 右栏：今日收获舱（闭合目标环 + 实体印章槽 + 连胜 + 生涯进度条）、趋势柱状图（保留 `.todo-stats-range-btn` 与 `.todo-pom-bar` + 目标虚线 + 单日筛选胶囊）、12 周热力×时段节律 Bento、多色项目版图、纵向足迹时间轴。
   - 侧边栏 `.todo-nav-stats` 升级为微缩闭合环 + 连胜胶囊，点击直达番茄钟视图。
   - `PluginSettingsDrawer` 新增 `FunWidgetPicker` 与 `CompanionFloatPicker`。

## 5. 测试、截图与交付验证

1. `test/store.test.js`、`test/route.test.js`、`test/tool.test.js`：覆盖 `funWidget`、`companionFloat` 与 `/todo/api/assets/*.webp` 静态路由及安全边界校验。
2. `test/pomodoro.test.js`、`test/client-i18n.test.js`：覆盖新增统计与勋章派生纯函数、双语字典一致性、零硬编码中文、`brand-palette` 色彩约束及全局浮窗 `ctx.effect` 销毁清理。
3. 执行 `npm test`、`node --check`、`npm run screenshot` 与 `impeccable detect`，更新双语 README 与截图后按规范提交并推送。
