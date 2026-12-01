# 全宽页面布局适配

## 问题定位

顶栏 `.todo-topbar` 已按 `padding: 13px 30px` 撑满整个内容区宽度，而 `.todo-body` 内的三个主视图容器均带有固定 `max-width` 和水平居中 `margin: 0 auto`：

- 番茄钟 `.todo-pom`：`max-width: 1096px; margin: 0 auto;`
- 任务工作区 `.todo-workspace`：`max-width: 1140px; margin: 0 auto;`（内部 `.todo-pane` 进一步限制 `max-width: 764px`）
- 日历 `.todo-calendar`：`max-width: 980px; margin: 0 auto;`

宽屏窗口下（例如桌面端内容区宽度 1350px–1650px），主内容区与顶栏左右边界错位，两侧出现大片空白。

## 布局方案

统一移除主视图容器的居中定宽限制，使所有视图与 `.todo-topbar` 保持一致的左右 30px 边距（窄屏 `<= 860px` 保持 14px）：

1. **番茄钟视图 `.todo-pom`**
   - 容器：`max-width: none; width: 100%; margin: 0;`
   - 两栏比例：`grid-template-columns: clamp(364px, 29%, 432px) minmax(0, 1fr);`（左侧计时器与生态瓶/伴侣卡在宽屏下适度放宽至 432px，右侧统计区自由延展）
   - 12 周热力图 `.todo-heatmap-grid`：`grid-template-columns: repeat(12, minmax(0, 26px)); justify-content: space-between;` 防止宽屏下热力格子被拉成扁长条；`<= 860px` 时恢复 `repeat(12, minmax(0, 1fr))`
2. **任务视图 `.todo-workspace` 与 `.todo-pane`**（今天 / 即将到来 / 收件箱 / 已完成 / 项目）
   - `.todo-workspace`：`max-width: none; width: 100%; margin: 0; grid-template-columns: minmax(0, 1fr) clamp(272px, 22%, 340px); gap: 24px;`
   - `.todo-pane`：`max-width: none; width: 100%; margin: 0;`（消除主列表与右侧统计栏之间的多余空隙，并在 `<= 1180px` 隐藏右栏时铺满整行）
3. **日历视图 `.todo-calendar`**
   - 容器：`max-width: none; width: 100%; margin: 0;`

## 响应式断点

- `> 1180px`：任务视图双栏、番茄钟双栏、日历全宽，均与顶栏左右对齐。
- `861px–1180px`：任务视图切为单栏（隐藏 `.todo-rail`），`.todo-pane` 占满 100%；番茄钟保持双栏（左栏保持 364px）。
- `<= 860px`：番茄钟切为单栏，`.todo-body` 左右内边距收紧为 14px，热力图恢复等分列宽。

## 高保真稿

### 宽屏桌面 · 番茄钟（1680×1180）

![宽屏番茄钟高保真稿](./design-mockups/full-width-pomodoro-wide.png)

### 宽屏桌面 · 今天任务工作区（1680×920）

![宽屏任务工作区高保真稿](./design-mockups/full-width-today-wide.png)

### 宽屏桌面 · 日历（1680×920）

![宽屏日历高保真稿](./design-mockups/full-width-calendar-wide.png)

### 窄屏移动 · 番茄钟（430×932）

![窄屏番茄钟高保真稿](./design-mockups/full-width-pomodoro-mobile.png)
