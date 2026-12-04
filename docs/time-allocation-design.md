# 「时间去向」模块重构设计方案与实施计划

## 1. 背景与现状问题

原统计模块「投入版图」（`lib/client.js` Module 4）在实际使用中存在 4 个核心问题：

1. **视觉大面积全灰**：`computeProjectShare` 与 `taskProjectColor` 对收件箱任务、未绑定任务以及已删除任务一律返回 `"slate"`（`--dsw-alias-label-tertiary`）。当大量番茄集中在收件箱或历史任务已被删除时，整张卡片几乎全灰。
2. **项目色映射错配 Bug**：`lib/client.js` 中存在三套各自独立的调色映射：
   - `ProjectDot` / `.todo-color-*`：`.todo-color-sky` 指向 `var(--todo-accent)`（默认主题为绿），`.todo-color-grape` 为红+主题混合；
   - `.todo-project-seg` / `.todo-pom-dist-fill`：`.todo-color-sky` 指向 `var(--todo-info)`（蓝），`.todo-color-grape` 指向 `var(--todo-accent)`（绿）；
   - `PROJECT_COLOR_HEX`：使用固定十六进制色。
   结果出现图例圆点为绿色、堆叠条为蓝色的视觉冲突。
3. **同名任务刷屏**：按 `taskId` 聚合导致多天重复生成的同名任务（如 `30 minutes every day`）占据排行前 4 行，挤掉其他项目任务。
4. **标题与图表表达单一**：「投入版图」偏宏观，与「专注趋势 / 专注时段 / 专注足迹」的个人时间叙事不一致；顶部 9px 堆叠条与下方长条各自独立，缺少交互联动。

---

## 2. 设计方案

### 2.1 文案与信息层级

| Key | 原中文 | 新中文 | 新英文 |
| --- | --- | --- | --- |
| `pom.investTitle` | 投入版图 | **时间去向** | **Time Allocation** |
| `pom.investSub` | 按项目与任务统计时长 | **项目占比与任务投入** | **Projects & top tasks** |
| 新增 `pom.allocViewList` | — | **分布** | **Breakdown** |
| 新增 `pom.allocViewGalaxy` | — | **星图** | **Constellation** |
| 新增 `pom.allocMergeSame` | — | **合并同名** | **Group same-name** |
| 新增 `pom.allocFilterClear` | — | **仅看：{name}** | **Filtered: {name}** |
| 新增 `pom.allocDeletedBadge` | — | **已归档** | **Archived** |

* `docs/design.md` 与 `README*.md` 中的对应描述在执行阶段同步更新。

### 2.2 统一色彩体系（Single Source of Truth）

在 `.todo-root` 与 `body[data-ds-dark-theme]` 上统一定义项目语义色 CSS 变量，使侧边栏圆点、新建项目色块、2.5D 伴侣、`时间去向` 环形图与排行条保持 100% 一致：

| 语义键 | 亮色值 | 暗色值 | 用途 |
| --- | --- | --- | --- |
| `tomato` | `var(--todo-danger)` (`#ec1313`) | `var(--todo-danger)` (`#f25a5a`) | 番茄红项目 |
| `amber` | `#d97706` | `#f59e0b` | 琥珀黄项目 |
| `lime` | `#10a37f` / `var(--todo-ok)` | `#34d399` | 青翠绿项目 |
| `sky` | `#4176e6` (`var(--todo-info)`) | `#7aaaff` | 天空蓝项目 |
| `grape` | `#8b5cf6` | `#a78bfa` | 葡萄紫项目 |
| `slate` | `#64748b` | `#94a3b8` | 石板灰项目 |
| `inbox`（新增专属角色） | `#5b7396`（柔靛蓝灰） | `#7e97bd` | 收件箱 / 未绑定任务 |
| `deleted`（新增状态修饰） | 虚线描边圆点 + 柔灰斜纹轨道条 | 同左（暗色透明度适配） | 已删除任务历史归档感 |

* **番茄圆点 Pips**：`.todo-dist-pips i` 不再写死为绿色 `--todo-accent`，而是跟随当前任务行所属项目色（`inbox` 使用柔靛蓝灰，`deleted` 使用柔和空心/半透明点）；超过 6 颗时展示 `+N` 数字徽标避免行内拥挤。

### 2.3 核心布局：「左环右榜 · 可下钻项目罗盘」

默认视图（`分布`）采用双栏结构，在单张卡片内同时解答“项目怎么分”与“具体做了什么任务”：

1. **左列（208px）：交互式项目环形图（Donut Compass）**
   * `148×148` SVG 圆环，扇区之间保留细微缝隙；单项目 100% 时绘制完整圆环无断点；极小占比（如 1%–5%）保证最小可视弧长以便识别与点击。
   * **中心焦点信息**：默认显示当前时间窗总时长（如 `8h 50m`）与去向数（`2 个去向`）；Hover 或选中某项目扇区时，中心实时切换为该项目名称、占比（`5%`）与时长（`25分钟`）。
   * **可点击下钻筛选**：点击任意扇区或下方图例行，切换为仅看该项目（其余扇区淡化为 `opacity: 0.35`），顶栏出现可一键清除的 `仅看：LLM ×` 胶囊。
2. **右列（自适应）：任务投入 Top 5 排行**
   * **同名任务智能聚合**：默认开启「合并同名」（可通过右上角开关切换按单条实例），同一项目下（或同在收件箱且未删除）标题相同的任务自动合并累计时长与番茄数，并在标题旁显示 `×4` 次数徽标，避免重复日常任务占满榜单。
   * **每行信息架构**：
     - 状态点（项目色实心点 / 收件箱柔靛点 / 已删除虚线空心点）
     - 任务标题 + 可选 `×N` 合并徽标 + 所属项目胶囊（如 `LLM`、`收件箱`、`已归档`）
     - 跟随项目色的番茄圆点（最多 6 颗 + `+N`）
     - 右对齐：`时长 · N 个番茄`
     - 下方 `6px` 圆角进度条（已删除任务采用 `45°` 细斜纹填充）

### 2.4 惊喜彩蛋视图：「星图（Constellation）」

针对「标签地球」的探索需求，右上角提供轻量模式切换（`分布` | `星图`）：

* **确定性星云气泡布局**（纯 JS `computeBubbleLayout` + SVG，无第三方依赖）：
  * 以气泡面积（半径 `r ∝ √minutes`）严格编码专注时长，解决文字长短干扰视觉权重的问题。
  * 气泡按项目色填充，表面带细腻径向高光与柔和边框；点击任意气泡同样支持按所属项目高亮/筛选。
  * Hover 气泡展示完整任务/项目详情浮层或底部摘要条。

### 2.5 响应式与关键状态

* **宽屏桌面（`> 860px`）**：环形图与任务排行左右并排（`208px + 1fr`）。
* **窄屏 / 移动端（`<= 860px`）**：自动折行上下布局——环形图居中配横向换行图例，下方全宽展示 Top 5 任务条，保证长任务名与数字不碰撞。
* **空状态 / 单一去向 / 暗色模式**：100% 基于 `--dsw-alias-*` 与项目色 token，确保亮暗主题下文字对比度 ≥ 4.5:1。

---

## 3. 高保真设计稿

* 交互原型 HTML：[time-allocation-mockup.html](./design-mockups/time-allocation-mockup.html)
* 桌面亮色高保真截图（默认分布 / 项目筛选 / 星图模式）：[time-allocation-desktop-light.png](./design-mockups/time-allocation-desktop-light.png)
* 桌面暗色与移动端响应截图：[time-allocation-dark-mobile.png](./design-mockups/time-allocation-dark-mobile.png)

---

## 4. 实施计划

1. **提取与新增纯数据函数（`lib/client.js`）**
   * 更新 `PROJECT_COLOR_HEX` 与 CSS 变量，统一 6 色 + `inbox` + `deleted` 视觉规范；
   * 优化 `computeProjectShare`（区分 `inbox` 与 `deleted` 或保留 `isInbox` 语义并确保百分比之和自然对齐）；
   * 新增 `computeTaskDistribution(sessions, tasks, projects, distRange, options)`：支持 `mergeSameTitle`（默认 `true`）、`projectKey` 过滤与返回项目元数据（`projectColor`、`projectName`、`isInbox`、`isDeleted`、`mergedCount`）；
   * 新增 `computeBubbleLayout(items, width, height)`：确定性黄金螺旋碰撞布局，供「星图」视图与单元测试复用；
   * 暴露新纯函数到 `__preview`（不影响宿主契约）。
2. **更新中英双语词典（`lib/client.js` `DICT`）**
   * 更新 `pom.investTitle`、`pom.investSub` 与新增视图/筛选/合并文案，保证 `zh` / `en` 键完全对齐。
3. **重构 Module 4 UI 与样式（`lib/client.js`）**
   * 实现「时间去向」卡片：头部模式切换（分布 / 星图）+ 合并同名开关 + 项目筛选胶囊；
   * 实现 SVG Donut 环形图组件（Hover 焦点、点击下钻、单项目 100% 特殊处理）；
   * 实现带项目胶囊、项目色 Pips 与已删除斜纹条的任务排行；
   * 实现「星图」SVG 气泡视图；
   * 添加移动端 `<= 860px` 与暗色主题 CSS 样式。
4. **补充与运行测试（`test/`）**
   * 在 `test/pomodoro.test.js` 新增单元测试：`computeTaskDistribution` 同名合并/项目过滤/已删除归类、`computeBubbleLayout` 边界与不重叠验证、`PROJECT_COLOR_HEX` 一致性检查；
   * 运行 `npm test` 确认全部测试（含 `client-i18n.test.js`、`preview.test.js`、`pomodoro.test.js`）通过。
5. **更新预览与文档并发版**
   * 运行 `npm run screenshot` 检查真实渲染截图（含中英文、亮暗主题）；
   * 更新 `docs/design.md`、`README.md`、`README.zh-CN.md`；
   * 按 `AGENTS.md` 递增 `package.json` minor 版本号（`0.6.1` -> `0.7.0`），commit 并 push 到 `main`。

---

## 5. v0.7.1 修订：星图文字收纳与配色

**问题**：真实数据（8 个气泡、大量同名收件箱任务）下，星图标题按 `半径 × 0.25` 估算字数，长中文标题直接冲出气泡；同时收件箱与石板灰都偏灰蓝，整张图糊成一团。

**修订**：

- **排布**：`computeBubbleLayout` 改为确定性螺旋装箱——先按最大半径试排，排不下就整体缩小重试，保证气泡两两不重叠、不出画布、间距 9px；再整体居中。
- **文字**：`layoutBubbleLabel` 按实际字宽估算（CJK 记全角、拉丁按字母/数字/标点分类）逐档试字号，标题最多两行、优先断在标点或空格处，超出才截断并补省略号；时长行单独放宽留白并逐档缩字号，保证「2 小时 30 分」不被截断。
- **配色**：保留「颜色 = 项目」。收件箱从灰蓝 `#5b7396` 改为靛蓝 `#5468c4`；气泡填充改用独立 token `--todo-gal-fill-*`，亮暗主题分开取值，白字对比度 ≥ 4.5:1；气泡外圈用底色描边分隔，已归档气泡改为斜纹填充 + 虚线描边 + 降低透明度。
- **交互**：hover / 下钻的高亮环画在气泡之上，选中态不再被底色描边盖住。

设计稿：[constellation-refine.html](./design-mockups/constellation-refine.html) · [constellation-refine.png](./design-mockups/constellation-refine.png)
