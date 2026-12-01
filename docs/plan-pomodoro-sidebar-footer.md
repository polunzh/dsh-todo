# 番茄钟迁移到侧边栏左下角：实施计划

对应设计：`docs/design-pomodoro-sidebar-footer.md`。

## 改动文件

- `lib/client.js`
  - 新增 `PomodoroFooterTimer`（宽栏行 ＋ 收起栏图标两种形态，按 `props.wide` 切换），复用 `pomodoroEngine`、`MODE_KEYS`、`formatClock`、`pomodoroRemaining`、`openPanel`、`requestNotifyPermission`。
  - `apply()`：新增 `ctx.slots.inject("sidebar.footer.action", …)` 注册；`ctx.slots.inject("conversation.session.header.utilities", …)` 删除。
  - 简化 `PanelIcon`：删掉行尾 `todo-row-timer` 与轨道下方 `todo-panel-timer` 的挂载／定位逻辑，以及仅它们用到的 `sidebarBadge`／`sidebarRowInset`。
  - CSS：新增 `.todo-footer-timer*`（宽栏）与 `.todo-footer-rail*`（收起栏）；删除 `.todo-header-timer*`、`.todo-panel-timer*`、`.todo-row-timer*`。复用主题强调色变量，不写字面色值。
  - 工具提示白名单 `SCOPE_SEL` 增加 `.todo-footer-timer`（去掉 `.todo-header-timer`、`.todo-panel-icon` 若不再需要）。
- `preview/index.html`
  - 增加 `?mode=footer` 模拟：在侧边栏账户行上方渲染 footer 挂载点，按 `wide` 渲染计时。
  - fake slots 捕获 `sidebar.footer.action` 注册；不再捕获 `conversation.session.header.utilities`。
- `scripts/screenshot.mjs`
  - 用 `footer-timer-*` 场景替换 `header-timer-*` 与 `sidebar-badge*` 场景：宽栏／收起栏、亮／暗、专注／短休／空闲、中英文。
- 测试
  - `test/client-i18n.test.js`：断言改为注册 `sidebar.footer.action`（含 `id`／`order`），不再有 `conversation.session.header.utilities`；更新对 `PomodoroHeaderTimer` 源码结构的断言为 `PomodoroFooterTimer`。
  - `test/e2e/native-slot.js`：`SLOT` 改为 `sidebar.footer.action`，`id` 断言改为 `dsh-todo-pomodoro`，注册工厂随新组件调用。
  - `test/pomodoro.test.js`、`test/preview.test.js`：跟随插槽／mount 变更调整。
- `README.md` / `README.zh-CN.md`
  - 入口描述从“会话右上角”改为“侧边栏左下角，每个界面可见”；替换截图引用。

## 步骤

1. 先写 `PomodoroFooterTimer` 与注册，跑通 `sidebar.footer.action` 挂载（临时保留旧 header 注册做对照）。
2. 全部改完再删旧 header 注册与行内倒计时，清掉关联 CSS 与 `sidebarBadge`／`sidebarRowInset`。
3. 改 preview（`mode=footer`）与 screenshot 场景。
4. 改测试断言；补 README 双语与截图。
5. 本地 `npm test`、`npm run test:native`、`npm run screenshot` 全绿；人工在真实 Desktop app 里确认会话页、插件页、设置页左下角都在。

## 验证

- `npm test`（含 `client-i18n`、`pomodoro`、`preview`）。
- `npm run test:native`（真实宿主 register 契约：`sidebar.footer.action` 接受带 id 的注册）。
- `npm run screenshot`：新的 `footer-timer-*` 图存在、尺寸达标、关键状态覆盖。
- 真实宿主走查：切换会话页／待办面板／插件页／设置页，确认控件常驻且可操作。

## 发版

- 按 semver 递增 `package.json` `version`（本次为界面位置调整，`minor`）。
- commit（英文信息）→ push `main` → 触发 `publish.yml` 发布（staged：需在 npmjs.com 点 Approve）。
