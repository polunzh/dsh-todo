# 实施计划：专注森林 & 小比熊图书馆（手绘写实素材 + 全屏大图）

## 阶段 1：静态美术素材入库（`assets/`）

1. 将设计阶段确认的高清透明 WebP 素材迁入 `assets/`：
   - 风景底图：`forest-bg-light.webp`、`forest-bg-dark.webp`
   - 6 种手绘树木：`tree-1.webp` ~ `tree-6.webp`
   - 8 款手绘 2.5D 精装书：`book-1.webp` ~ `book-8.webp`
   - 保留 `buddy-bichon-3.webp` 用于小比熊书桌伴读头像。
2. 清理不再使用的静态资源（`receipt-bichon.webp`、`badges-badminton.webp`、`terrarium*.webp`、`buddy-bichon-1/2/4/5.webp` 等）及 `lib/index.js` / `preview/server.mjs` 中的对应引用，减小插件包体积。

## 阶段 2：数据模型与纯计算函数（`lib/client.js`）

1. 收敛 `FUN_WIDGETS = ["terrarium", "buddy", "none"]`，`resolveFunWidget()` 将历史值 `receipt` / `badges` 平滑回退到 `terrarium`。
2. 移除已废弃的小票（`buildTodayReceipt`）、九星章匣（`evaluateBadges`）与五阶演化图鉴（`computeCompanionEvolution`、`EvolutionGalleryModal`）。
3. 实现 `buildForestModel(sessions, tasks, projects, today)`：
   - 仅统计已完成会话，生成树木对象（编号、树种 `1..6`、确定性草坡坐标 `xPct`/`yPct`、`depth`、时长缩放系数、项目/任务/时间、今日标记）。
   - 每 60 棵划分为一片林区（`groves[]`），计算森林规模称号与下一里程碑。
4. 实现 `buildLibraryModel(sessions, tasks, projects, today, perShelf)`：
   - 生成藏书对象（编号、书款 `1..8` 按项目映射、高度比例、今日丝带标记、项目/任务/时间）。
   - 根据卡片/全屏宽度动态自动分页成 `shelves[]`（放满即自动新增楼层，最少展示 2 层空架），计算图书馆规模称号。

## 阶段 3：主卡片、全屏沉浸视图与悬浮小窗（`lib/client.js`）

1. **`FocusForestScene` 组件**：开放草坡背景 + 按 `yPct` 排序的手绘树木层 + 落地阴影 + 暗色月夜萤火 + 悬停/点击单树铭牌 + 点击画幅或 `[⤢]` 打开全屏。
2. **`BichonLibraryScene` 组件**：胡桃木自动扩展书架 + 负边距无缝咬合 2.5D 手绘精装书 + 专注中虚线装帧槽 + 底部暖光书桌小比熊伴读 + 点击画幅或 `[⤢]` 打开全屏。
3. **`CompanionFullscreenModal` 组件**：
   - 全屏视口（`position: fixed; inset: 0; z-index: 10002`），支持 `Esc` 或右上角关闭按钮退出。
   - 森林全屏：16:9 沉浸山谷 + 大尺寸树木群 + 林区切换 + 底部悬停铭牌。
   - 图书馆全屏：全宽多层自动扩展实木书架（可纵向滚动）+ 顶栏按项目筛选高亮 + 底部暖光书桌铭牌。
4. **悬浮伴侣小窗（`buildCompanionPodHtml`）**：同步更新为手绘微缩森林景 / 最新一层手绘精装书脊。
5. 更新设置面板 `FunWidgetPicker`、CSS 样式与中英文双语字典（`lib/client.js`、`locale/zh.json`、`locale/en.json`）。

## 阶段 4：测试、截图、文档与发版

1. 补充并运行 `npm test`（覆盖 `buildForestModel`、`buildLibraryModel`、旧配置回退、i18n 完整性）。
2. 更新 `scripts/screenshot.mjs` 并运行 `npm run screenshot`，人工检查所有生成截图。
3. 更新 `README.md` 与 `README.zh-CN.md` 的文案与截图。
4. 递增 `package.json` 版本号（`0.4.1 → 0.5.0`），commit 并 push 到 `main` 触发自动发版。
