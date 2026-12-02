# 精细积累型专注伴侣设计：专注森林 & 小比熊图书馆

## 1. 核心变更与目标

本次重构以**「1 轮完成专注 = 1 个真实手绘实体」**为核心，并支持**点击画幅直接全屏浏览完整森林或完整大图书馆**：

1. **只保留两款伴侣**：**专注森林（`terrarium`）** 与 **小比熊图书馆（`buddy`）**（另保留关闭选项 `none`）；移除锯齿小票（`receipt`）与羽坛九星章匣（`badges`），旧配置自动回退为 `terrarium`。
2. **去除生态瓶，改为开放山坡森林**：直接以开放式水彩草坡与远山为画幅（亮色为晨光草坡、暗色为月夜星谷），每完成 1 个番茄在山坡上种下 1 棵手绘植物学树木，随专注次数自然长成一片茂密森林。
3. **真实质感精装书图书馆**：每完成 1 个番茄在实木书架上添加 1 本手绘 2.5D 精装书（可见立体书脊、烫金压纹与顶部乳白纸页），书架放满自动向上/向下添加新层，逐步成长为宏大图书馆。
4. **点击进入全屏大图**：点击森林画幅或图书馆书架（或右上角 `[⤢]` 按钮），直接展开全屏沉浸视图（`position: fixed; inset: 0`），呈现更开阔完整的森林全景与多层大图书馆。

底层数据源完全复用 `state.sessions`（保留最多 10,000 条单次专注记录），不改动后端存储结构。

---

## 2. 专注森林（`terrarium`）

### 2.1 手绘写实素材体系
- **开放风景底图**：`assets/forest-bg-light.webp`（晨光起伏绿坡与远山）、`assets/forest-bg-dark.webp`（月夜星空草坡与山谷薄雾）。
- **6 种透明手绘树种素材**（`assets/tree-1.webp` ~ `assets/tree-6.webp`）：雪松、阔叶橡树、金叶银杏、红枫、山樱、蓝绿冷杉，均具备自然枝叶层次与树皮质感。

### 2.2 映射与排布规则（1 番茄 = 1 棵树）
- **计入范围**：所有已完成的专注会话（`completed !== false`），按 `startedAt` 升序编号 `#1 ... #N`。
- **树种与大小**：基于项目与 `session.id` 稳定映射 6 种树种；专注时长越长（25' / 45' / 60'+）树体越挺拔高大。
- **景深与接地**：每棵树按确定性坐标落在起伏草坡（远坡 → 中坡 → 近坡），按 `y` 由远及近排序，配底部柔和落地阴影；远坡树木略缩小并带空气透视，暗色模式同步月夜调色并点缀萤火微光。
- **实时反馈**：今日新种树木带柔和晨光光晕；倒计时进行中提示「正在种下第 N+1 棵」。
- **林区无上限扩展**：单片林区容纳 **60 棵树**，满 60 棵自动封存并开启第 2 片、第 3 片林区，支持随时切换翻阅。

### 2.3 点击全屏浏览
- 点击主卡片森林画幅或 `[⤢]` 按钮，弹出全屏沉浸森林视图：
  - 全视口展开 16:9 完整山谷画卷，更大尺寸呈现整片林区 60 棵树；
  - 顶部悬浮极简胶囊条（森林规模称号 + 林区切换 + 退出全屏 / `Esc` 退出）；
  - 底部悬浮单树铭牌（悬停或点击任意树木即展示编号、任务名、项目、树种、时长与时间）。

---

## 3. 小比熊图书馆（`buddy`）

### 3.1 手绘写实精装书素材
- **8 款 2.5D 手绘精装书素材**（`assets/book-1.webp` ~ `assets/book-8.webp`）：绯红布面、赤陶皮面、森林绿布面、鼠尾草绿、暖赭硬壳、牛津深蓝皮面、雾蓝布面、燕麦亚麻，均带真实纸页顶边、立体书脊与烫金压纹。
- **无缝排架**：相邻书本通过适度负边距与递增层级紧密咬合，前书露出清晰立体书脊与顶部纸页，最右侧书本露出完整 3D 侧封面，还原真实书架的厚重质感。

### 3.2 书架自动扩展机制（1 番茄 = 1 本书）
- **颜色与高度**：书本款式按绑定任务的项目映射，高度随专注时长（25' / 45' / 60'+）与自然错落微调；今日新书顶部挂丝带书签；专注进行中在末尾空位显示虚线装帧进度。
- **书架不够自动添加**：按当前容器宽度自动排满每层书架，放满即自动新增一层实木书架（`1F`、`2F`、`3F`… 无上限）。主卡片内默认展示最多 3 层可见高度，超出自动支持顺滑滚动并锚定最新一层；底部暖光书桌保留小比熊伴读头像与实时状态。

### 3.3 点击全屏大图书馆
- 点击主卡片书架区或 `[⤢]` 按钮，全屏展开「小比熊大图书馆」：
  - 宽幅展示全部自动扩展的多层实木书架（单层可排 50–60 册，超出 4 层支持纵向流畅滚动）；
  - 顶栏提供**按项目高亮筛选**（点击项目胶囊，对应藏书向上微抽高亮，其余淡化）；
  - 底部固定暖光书桌与藏书铭牌，悬停或点击任意书本实时查看馆藏编号、任务、项目与专注时间。

---

## 4. 设置面板、悬浮小窗与响应式

- **设置精简**：`FUN_WIDGETS = ["terrarium", "buddy", "none"]`，设置页仅展示「专注森林」「小比熊图书馆」「不显示」。
- **悬浮伴侣小窗（`[⧉]`）**：保留 Document PiP / 页面右下角可拖拽悬浮舱双通道，同步展示微缩森林景或最新一层手绘精装书脊与倒计时。
- **移动端（390px）**：单列堆叠全宽展示，点击单棵树/单本书切换铭牌，点击 `[⤢]` 同样进入全屏浏览。

---

## 5. 高保真设计图

- 桌面端亮色总览：[forest-and-library-light.png](file:///Users/zhenqiang/Documents/project/dsh-plugins/dsh-todo/docs/design-mockups/forest-and-library-light.png)
- 桌面端暗色总览：[forest-and-library-dark.png](file:///Users/zhenqiang/Documents/project/dsh-plugins/dsh-todo/docs/design-mockups/forest-and-library-dark.png)
- 全屏专注森林：[forest-fullscreen-light.png](file:///Users/zhenqiang/Documents/project/dsh-plugins/dsh-todo/docs/design-mockups/forest-fullscreen-light.png)
- 全屏小比熊大图书馆：[library-fullscreen-light.png](file:///Users/zhenqiang/Documents/project/dsh-plugins/dsh-todo/docs/design-mockups/library-fullscreen-light.png)
- 移动端响应式：[forest-and-library-mobile.png](file:///Users/zhenqiang/Documents/project/dsh-plugins/dsh-todo/docs/design-mockups/forest-and-library-mobile.png)
- 交互原型源码：[forest-and-library.html](file:///Users/zhenqiang/Documents/project/dsh-plugins/dsh-todo/docs/design-mockups/forest-and-library.html)
