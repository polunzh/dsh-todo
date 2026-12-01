# 全宽页面布局适配 实施计划

设计见 [design-full-width-layout.md](./design-full-width-layout.md)。

## 步骤

- [x] `lib/client.js`：移除 `.todo-workspace`、`.todo-pane`、`.todo-pom`、`.todo-calendar` 的 `max-width` 与水平居中，调整 `.todo-workspace` 右栏和 `.todo-pom` 左栏为 `clamp(...)` 流式宽度。
- [x] `lib/client.js`：调整 `.todo-heatmap-grid` 在宽屏下的列宽上限与均匀分布，并在 `<= 860px` 断点恢复等分列宽。
- [x] 验证：`node --check lib/client.js`、`npm test`、`npm run screenshot`，检查宽屏与窄屏下番茄钟、今天、日历视图的对齐与比例。
- [x] 更新 README 截图（若界面宽度变化影响展示图）并提交推送。

## 验收标准

1. 宽屏下番茄钟、任务列表、日历三个视图与顶栏左右边界对齐，两侧无多余留白。
2. 番茄钟左侧计时器与生态瓶卡片比例自然，右侧 12 周热力图格子不被拉伸变形。
3. `<= 1180px` 与 `<= 860px` 响应式断点切换正常，移动端单栏显示完整。
