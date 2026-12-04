/**
 * dsh-todo：浏览器侧。
 *
 * 结构：
 *  - 注册侧边栏入口（sidebar.panellist，id "dsh-todo"）、主面板（main，key "dsh-todo"）
 *    与左下角常驻番茄钟（sidebar.footer.action，id "dsh-todo-pomodoro"）；
 *  - 主面板自绘：顶部胶囊 + 视图导航 + 任务列表 + 详情抽屉 + 日历 + 番茄钟；
 *  - 数据全部走同源 `/todo/api/*`，番茄钟状态只落 localStorage；
 *  - 所有文案走 DICT（zh / en），无 locale 服务时按浏览器语言兜底；
 *  - 样式一次性注入，颜色/圆角/阴影只用宿主 `--dsw-*` token。
 */
window.__ModuleLoader__.load({
  id: "@polunzh/dsh-todo",
  factory(require) {
    const React = require("react");
    const h = React.createElement;
    const {
      useState,
      useEffect,
      useMemo,
      useRef,
      useCallback,
      useReducer,
    } = React;

    const NS = "dsh-todo";
    const PANEL_ID = "dsh-todo";
    const API = "todo/api/";
    const STORAGE_KEY = "dsh-todo/pomodoro";
    /** 优先级：0 = P0 最紧急，4 = P4；null 表示无。 */
    const PRIORITY_VALUES = [0, 1, 2, 3, 4];
    /** 任务详情里「专注时长」的快捷选项（分钟）。 */
    const FOCUS_MINUTE_PRESETS = [15, 25, 45];
    /** 筛选里代表「无优先级」的占位值，避开真实的 P0 = 0。 */
    const PRIORITY_NONE = 5;
    /** 主题 id 与服务端存储层保持一致；展示文案全部交给 DICT。 */
    const THEMES = Object.freeze([
      { id: "studio-vivid", nameKey: "settings.theme.studio-vivid" },
      { id: "deep-teal", nameKey: "settings.theme.deep-teal" },
      { id: "warm-orange", nameKey: "settings.theme.warm-orange" },
      { id: "navy-blue", nameKey: "settings.theme.navy-blue" },
      { id: "rose-warm-gray", nameKey: "settings.theme.rose-warm-gray" },
    ]);
    const THEME_IDS = new Set(THEMES.map((theme) => theme.id));
    function resolveThemeId(value) {
      return THEME_IDS.has(value) ? value : "studio-vivid";
    }
    function themeById(value) {
      const id = resolveThemeId(value);
      return THEMES.find((theme) => theme.id === id) || THEMES[0];
    }

    /* ============================ 文案（中/英） ============================ */

    const DICT = {
      zh: {
        "panel.title": "待办",
        "panel.subtitle": "任务、项目、日历与番茄钟",

        "view.today": "今天",
        "view.upcoming": "即将到来",
        "view.inbox": "收件箱",
        "view.completed": "已完成",
        "view.projects": "项目",
        "view.calendar": "日历",
        "view.pomodoro": "番茄钟",
        "view.search": "搜索",

        "group.overdue": "逾期",
        "group.today": "今天",
        "group.upcoming": "即将到来",
        "group.inbox": "收件箱",
        "group.project": "项目",
        "group.completed": "已完成",
        "group.calendar": "日历",
        "group.pomodoro": "番茄钟",
        "group.searchResults": "搜索结果",
        "group.completedSection": "已完成",
        "group.noDueDate": "无日期",

        "nav.title": "视图",
        "nav.projects": "项目",

        "rail.overview": "今日概览",
        "rail.done": "完成",
        "rail.progress": "已完成 {done} / {total}",
        "rail.remaining": "还剩 {n} 项",
        "rail.focusWeek": "近 7 天专注",
        "rail.all": "全部",
        "rail.todayPomo": "今日番茄",
        "rail.focusMin": "专注时长",
        "rail.streak": "连续天数",
        "rail.minutes": "{n} 分钟",
        "rail.days": "{n} 天",
        "rail.upcoming": "接下来",
        "rail.nothingUpcoming": "接下来没有排期。",
        "nav.addProject": "新建项目",
        "nav.projectPlaceholder": "项目名称",
        "nav.projectDelete": "删除项目",
        "nav.projectDeleteConfirm": "删除项目「{name}」？其中的任务会移到收件箱。",
        "nav.projectColor": "更换颜色",
        "nav.collapsed": "视图",
        "nav.rename": "双击重命名",
        "nav.noProjects": "还没有项目。",

        "topbar.day": "第 {n} 天",
        "topbar.progress": "今日 {done}/{total}",
        "topbar.allDone": "今天的任务都完成了",
        "topbar.today": "今天",
        "topbar.searchPlaceholder": "搜索标题、备注、标签…",
        "topbar.searchAria": "搜索任务",
        "topbar.priorityFilter": "优先级筛选",
        "topbar.clearFilter": "清除筛选",
        "topbar.refresh": "刷新",
        "topbar.settings": "插件设置",
        "topbar.sync": "同步中…",
        "topbar.error": "数据加载失败：{message}",
        "topbar.retry": "重试",

        "quick.placeholder": "添加任务：明天 15:00 写周报 #工作 !p1 ~weekly",
        "quick.placeholderSimple": "添加任务…",
        "quick.add": "添加",
        "quick.aria": "快速添加任务",
        "quick.hint": "Enter 添加 · Esc 清空",
        "quick.parsedDue": "{date}",
        "quick.parsedTime": "{date} {time}",
        "quick.parsedProject": "#{name}",
        "quick.parsedLabels": "标签 {labels}",
        "quick.invalid": "标题不能为空",
        "quick.newProject": "将新建项目 {name}",

        "empty.today": "今天没有任务，享受这份清静。",
        "empty.upcoming": "接下来没有排期。",
        "empty.inbox": "收件箱是空的。",
        "empty.completed": "还没有完成的任务。",
        "empty.project": "这个项目还没有任务。",
        "empty.search": "没有匹配的任务。",
        "empty.day": "这一天没有任务。",
        "empty.filtered": "当前筛选下没有任务。",
        "empty.loading": "读取中…",
        "empty.calendar": "本月没有任务。",

        "task.toggleDone": "标记完成",
        "task.toggleUndone": "标记未完成",
        "task.open": "打开详情",
        "task.moveUp": "上移",
        "task.moveDown": "下移",
        "task.subtasks": "子任务 {done}/{total}",
        "task.subtasksToggle": "展开 / 收起子任务",
        "task.recurring": "重复任务",
        "task.pomodoros": "{n} 个番茄",
        "task.focus": "开始专注",
        "task.focusFor": "开始专注 · {n} 分钟",
        "task.focusBadge": "{n}′",
        "task.inbox": "收件箱",
        "task.noDue": "无日期",
        "task.priority": "优先级 P{n}",

        "toast.completed": "已完成「{title}」",
        "toast.next": "下一次：{date}",
        "toast.deleted": "已删除「{title}」",
        "toast.projectDeleted": "已删除项目「{name}」",
        "toast.undo": "撤销",
        "toast.dismiss": "关闭",
        "toast.added": "已添加「{title}」",
        "toast.focusStarted": "已开始专注「{title}」",
        "toast.focusStartedFor": "已开始 {n} 分钟专注「{title}」",
        "toast.error": "操作失败：{message}",

        "pom.mode.focus": "专注",
        "pom.mode.short": "短休",
        "pom.mode.long": "长休",
        "pom.badge.short": "短休",
        "pom.badge.long": "长休",
        "pom.start": "开始",
        "pom.pause": "暂停",
        "pom.resume": "继续",
        "pom.abandon": "放弃",
        "pom.skip": "跳过",
        "pom.capsule": "番茄钟",
        "pom.open": "打开番茄钟",
        "shortcut.togglePomodoro": "开始 / 暂停番茄钟",
        "shortcut.openPanel": "打开待办面板",
        "pom.bindTask": "绑定任务",
        "pom.noTask": "未绑定任务",
        "pom.cycle": "第 {n}/{total} 个专注",
        "pom.cycleDone": "今日已完成 {n} 个专注",
        "pom.idleHint": "选一个任务，开始 {n} 分钟专注。",
        "pom.finishedFocus": "这个番茄结束了，休息一下。",
        "pom.finishedBreak": "休息结束，回到专注吧。",
        "pom.today": "今日番茄",
        "pom.todayMinutes": "今日专注",
        "pom.goal": "目标 {n}",
        "pom.goalDone": "今日目标达成",
        "pom.week": "近 7 天",
        "pom.streak": "连续 {n} 天",
        "pom.settings": "番茄设置",
        "pom.settingsHint": "空闲时立即生效，进行中的番茄沿用原时长。",
        "pom.focusLength": "专注时长",
        "pom.focusCustom": "自定义分钟",
        "pom.notifyTitleFocus": "专注结束",
        "pom.notifyBodyFocus": "休息 5 分钟，或者直接开始下一个番茄。",
        "pom.notifyTitleBreak": "休息结束",
        "pom.notifyBodyBreak": "回来继续专注吧。",
        "pom.noTaskBound": "未绑定任务",
        "pom.bindFirst": "先绑定一个任务再开始专注。",
        "pom.sessions": "专注记录",
        "pom.sessionRow": "{minutes} 分钟 · {time}",
        "pom.emptySessions": "还没有专注记录。",
        "pom.minutesShort": "{n} 分钟",
        "pom.minutesUnit": "分钟",
        "pom.hoursShort": "{h} 小时 {m} 分",
        "pom.rangeLabel": "统计范围",
        "pom.range7": "7 天",
        "pom.range30": "30 天",
        "pom.rangeAll": "全部",
        "pom.byDay": "按日",
        "pom.byWeek": "按周",
        "pom.backTo": "‹ 返回{range}",
        "pom.rangeTotal": "共 {n} 个 · {time}",
        "pom.barTitle": "{label} · {n} 个 · {time}",
        "pom.daySummary": "{date} · {count} 个 · {minutes} 分钟",
        "pom.daySummaryInterrupted": "{date} · {count} 个 · {minutes} 分钟 · 中断 {n}",
        "pom.streakLabel": "连续天数",
        "pom.daysUnit": "天",
        "pom.minutesWithInterrupted": "分钟 · 含中断 {n}",
        "pom.interrupted": "中断",
        "pom.distTitle": "专注分布 · {range}",
        "pom.distCount": "{n} 个番茄",
        "pom.distCountInterrupted": "{n} 个 · 含中断",
        "pom.distOnlyInterrupted": "仅中断 {n} 分钟",
        "pom.noTaskBound": "未绑定任务",
        "pom.deletedTask": "已删除任务",
        "pom.logToday": "今日",
        "pom.logAll": "全部",
        "pom.showMore": "显示更多（还有 {n} 条）",
        "pom.showLess": "收起",
        "pom.heroGoalCap": "今日目标",
        "pom.heroProgress": "已完成 {pct}%",
        "pom.heroGoalBonus": "今日目标已达成 +{n}",
        "pom.stampProgress": "已盖 {done} 枚印章，再专注 {left} 轮闭合目标环",
        "pom.stampGoalMet": "今日 {goal} 枚番茄印章已集齐",
        "pom.stampBonus": "已达成今日目标，超额 {n} 枚番茄印章",
        "pom.bestStreak": "历史最佳 {n} 天",
        "pom.newRecord": "新纪录",
        "pom.mastery.1": "初涉专注",
        "pom.mastery.2": "渐入佳境",
        "pom.mastery.3": "深度潜行",
        "pom.mastery.4": "心流工匠",
        "pom.mastery.5": "时间主理人",
        "pom.mastery.6": "宗师境界",
        "pom.masteryTotal": "{tier} · 累计 {hours} 小时",
        "pom.masteryNext": "距「{next} {target}h」差 {left}h",
        "pom.masteryMax": "已登顶最高专注境界",
        "pom.trendTitle": "专注趋势",
        "pom.selectedChip": "已选 {date} · {n} 个",
        "pom.clearDate": "清除单日筛选",
        "pom.heatmapTitle": "近 12 周热力",
        "pom.heatmapActive": "活跃 {active}/{total} 天",
        "pom.heatmapPeak": "单日最高 {n} 个番茄",
        "pom.heatmapLess": "少",
        "pom.heatmapMore": "多",
        "pom.rhythmTitle": "专注时段",
        "pom.rhythm.morning": "晨间心流",
        "pom.rhythm.afternoon": "午后推进",
        "pom.rhythm.evening": "傍晚沉浸",
        "pom.rhythm.night": "深夜潜航",
        "pom.rhythmSummary": "黄金窗口 {window}，贡献 {pct}% 专注时长",
        "pom.rhythmEmpty": "完成首轮专注后解锁时段节律",
        "pom.investTitle": "时间去向",
        "pom.investSub": "项目占比与任务投入",
        "pom.allocViewList": "分布",
        "pom.allocViewGalaxy": "星图",
        "pom.allocMergeSame": "合并同名",
        "pom.allocMergeSameTip": "将同一项目下标题相同的任务合并统计",
        "pom.allocFilterClear": "仅看：{name}",
        "pom.allocDeletedLabel": "已归档任务",
        "pom.allocDeletedBadge": "已归档",
        "pom.allocDestinations": "{n} 个去向",
        "pom.allocPomsShort": "{n} 个",
        "pom.allocGalaxyHint": "气泡面积按投入时长比例缩放 · 点击气泡按项目下钻",
        "pom.allocGalaxyFocusCount": "{n} 项活跃焦点",
        "pom.allocAllProjects": "全部去向",
        "pom.allocEmptyFilter": "当前筛选暂无任务记录",
        "pom.timelineTitle": "专注足迹",
        "pom.interruptedMinutes": "中断 {n}′",
        "pom.plusMinutes": "+{n}′",
        "pom.fun.terrarium": "专注森林",
        "pom.fun.terrariumDesc": "每完成 1 个番茄在山坡草地种下 1 棵树，逐步积累成森林，点击可全屏浏览",
        "pom.fun.buddy": "小比熊图书馆",
        "pom.fun.buddyDesc": "每完成 1 个番茄上架 1 本精装书，书架不够自动添加新层，点击可全屏浏览",
        "pom.fun.receipt": "比熊工坊锯齿小票",
        "pom.fun.receiptDesc": "比熊头像铜版画抬头、锯齿热敏明细与核验印章，支持一键复制",
        "pom.fun.badges": "羽坛传奇星章匣",
        "pom.fun.badgesDesc": "林丹、李宗伟、谌龙、陶菲克等九大球星破框肖像收藏章",
        "pom.fun.none": "关闭趣味组件",
        "pom.fun.noneDesc": "仅展示番茄计时盘与右侧数据统计面板",
        "pom.funSwitch": "打开插件设置（切换伴侣、音效与主题）",
        "pom.pipOpen": "弹出系统置顶画中画小窗（跨应用可见）",
        "pom.terrarium.stage1": "阶段 1 · 破土初芽",
        "pom.terrarium.stage2": "阶段 2 · 舒叶幼苗",
        "pom.terrarium.stage3": "阶段 3 · 繁枝花苞",
        "pom.terrarium.stage4": "阶段 4 · 红果盈枝",
        "pom.terrarium.stage5": "阶段 5 · 参天古木",
        "pom.terrarium.live": "光合呼吸中 · 今日 {n} 分钟",
        "pom.terrarium.liveGoal": "生机盎然 · 今日目标已达成",
        "pom.terrarium.species1": "传家宝红番茄株",
        "pom.terrarium.species2": "海岸迷迭香丛",
        "pom.terrarium.species3": "云雾迎客松",
        "pom.terrarium.species4": "星辉水晶树",
        "pom.terrarium.speciesLine": "盆景：{name}",
        "pom.terrarium.vitality": "活力 {n}m",
        "pom.buddy.tagIdle": "温暖待命中",
        "pom.buddy.tagFocus": "专注伴读中",
        "pom.buddy.tagStreak": "学院雾蓝围巾 · 连胜伴读",
        "pom.buddy.liveFocus": "米白耳机 · 正在安静陪伴专注",
        "pom.buddy.liveBreak": "热拿铁冒气中 · 小憩片刻",
        "pom.buddy.liveGoal": "今日目标达成 · 热拿铁已备好",
        "pom.buddy.liveIdle": "书桌台灯已亮 · 随时准备深造",
        "pom.buddy.taskNow": "正在推进：{title}",
        "pom.buddy.scarf": "围巾 学院雾蓝",
        "pom.buddy.scarfLocked": "累计专注晋升学位",
        "pom.evo.terrarium.1.short": "初芽",
        "pom.evo.terrarium.1.name": "破土初芽",
        "pom.evo.terrarium.1.desc": "火山石苔藓间破土而出的两叶嫩芽与晶莹晨露",
        "pom.evo.terrarium.2.short": "幼苗",
        "pom.evo.terrarium.2.name": "舒叶幼苗",
        "pom.evo.terrarium.2.desc": "抽出挺拔新茎与鲜绿锯齿新叶，根系扎入泥炭",
        "pom.evo.terrarium.3.short": "花苞",
        "pom.evo.terrarium.3.name": "繁枝花苞",
        "pom.evo.terrarium.3.desc": "木质枝冠丰满，绿叶间绽放纯白五瓣小花与花苞",
        "pom.evo.terrarium.4.short": "红果",
        "pom.evo.terrarium.4.name": "红果盈枝",
        "pom.evo.terrarium.4.desc": "茂密枝叶挂满红润透亮果实，苔原萌出金色小菇",
        "pom.evo.terrarium.5.short": "古木",
        "pom.evo.terrarium.5.name": "参天古木奇观",
        "pom.evo.terrarium.5.desc": "虬根盘石、苔阶石灯、繁花红果与流萤交织",
        "pom.evo.buddy.1.short": "启蒙",
        "pom.evo.buddy.1.name": "启蒙小学童",
        "pom.evo.buddy.1.desc": "系柔和奶黄小领巾趴在桌沿好奇张望，配练习本与温牛奶",
        "pom.evo.buddy.1.live": "奶黄小领巾 · 温牛奶启蒙伴读",
        "pom.evo.buddy.2.short": "本科",
        "pom.evo.buddy.2.name": "本科伴读生",
        "pom.evo.buddy.2.desc": "戴哑光米白耳机与清雅学院雾蓝细纺羊绒围巾敲字苦读",
        "pom.evo.buddy.2.live": "学院雾蓝围巾 · 通识课程苦读中",
        "pom.evo.buddy.3.short": "硕士",
        "pom.evo.buddy.3.name": "硕士研究生",
        "pom.evo.buddy.3.desc": "架起圆框细边眼镜、围学院雾蓝细纹围巾精研文献期刊",
        "pom.evo.buddy.3.live": "圆框眼镜 · 精研文献与热拿铁",
        "pom.evo.buddy.4.short": "博研",
        "pom.evo.buddy.4.name": "博士候选人",
        "pom.evo.buddy.4.desc": "穿米白学院针织背心系雾蓝领结，手冲咖啡与暖光书墙攻坚",
        "pom.evo.buddy.4.live": "手冲咖啡 · 博士课题深度攻坚",
        "pom.evo.buddy.5.short": "博士",
        "pom.evo.buddy.5.name": "满贯大博士",
        "pom.evo.buddy.5.desc": "头戴深海蓝博士方帽、披雾蓝丝绒垂布博士服，手伴学位卷轴",
        "pom.evo.buddy.5.live": "深海蓝博士帽 · 学位卷轴加冕",
        "pom.evo.receipt.1.short": "试营",
        "pom.evo.receipt.1.name": "试营业白票",
        "pom.evo.receipt.1.desc": "初启单线抬头与见习核验方章",
        "pom.evo.receipt.1.stamp": "TRIAL",
        "pom.evo.receipt.2.short": "熟客",
        "pom.evo.receipt.2.name": "熟客铜章票",
        "pom.evo.receipt.2.desc": "双线点状引导明细与熟客核验章",
        "pom.evo.receipt.2.stamp": "REGULAR",
        "pom.evo.receipt.3.short": "主理",
        "pom.evo.receipt.3.name": "主理人红章票",
        "pom.evo.receipt.3.desc": "比熊铜版画抬头与斜盖双圈核验章",
        "pom.evo.receipt.3.stamp": "VERIFIED",
        "pom.evo.receipt.4.short": "特调",
        "pom.evo.receipt.4.name": "特调典藏票",
        "pom.evo.receipt.4.desc": "典藏双框纹饰与工坊特调星级编码",
        "pom.evo.receipt.4.stamp": "RESERVE",
        "pom.evo.receipt.5.short": "殿堂",
        "pom.evo.receipt.5.name": "殿堂火漆票",
        "pom.evo.receipt.5.desc": "殿堂铭牌边框与大师火漆核验印鉴",
        "pom.evo.receipt.5.stamp": "MASTER",
        "pom.evo.unlockedShort": "已达成",
        "pom.evo.currentShort": "当前",
        "pom.evo.previewShort": "预览中",
        "pom.evo.reqHours": "{h}h",
        "pom.evo.previewTag": "预览 Lv.{stage} · {name}",
        "pom.evo.currentTag": "Lv.{stage} · {name}",
        "pom.evo.previewBanner": "✦ 未来预览 · Lv.{stage} {name}（差 {left}h）",
        "pom.evo.pastBanner": "✦ 已解锁阶段回看 · Lv.{stage} {name}",
        "pom.evo.backCurrent": "回到当前",
        "pom.evo.nextProgress": "距 Lv.{next} {name} 还差 {left} 小时",
        "pom.evo.maxReached": "已解锁 Lv.5 终极形态 · 累计 {hours}h",
        "pom.evo.hoursPair": "{cur}h / {target}h",
        "pom.evo.galleryBtn": "打开成长演化全图鉴（一览全部阶段未来形态与解锁进度）",
        "pom.evo.galleryTitle": "专注伴侣成长演化全图鉴",
        "pom.evo.galleryCareer": "累计专注 {hours} 小时 · 当前 Lv.{stage}",
        "pom.evo.gallerySub": "生涯累计时长永久驱动演化（不会按日清零）· 点击任意阶段卡片即可在主界面预览",
        "pom.evo.statusDone": "已解锁 ✓",
        "pom.evo.statusNow": "当前阶段",
        "pom.evo.statusLeft": "差 {left}h",
        "pom.badges.peekColor": "预览彩色真容",
        "pom.badges.peekActive": "退出彩色预览",
        "pom.badges.progressMeta": "当前进度 {progress} / {target}（{pct}%）",
        "pom.popout.openTip": "弹出悬浮伴侣小窗（切去读 PDF 或对话页持续陪伴）",
        "pom.popout.closeTip": "收起悬浮伴侣小窗（当前已开启）",
        "pom.popout.closeMini": "关闭悬浮伴侣小窗",
        "pom.popout.toastInPage": "已开启悬浮伴侣小窗 · 可拖拽位置，切去读 PDF 或对话页持续陪伴",
        "pom.popout.toastPip": "已弹出系统置顶画中画小窗 · 切到其他软件也可在桌面最上层陪伴",
        "pom.popout.toastClosed": "已收起悬浮伴侣小窗",
        "tip.mode.focus": "切换到专注倒计时模式（{n} 分钟）",
        "tip.mode.short": "切换到短休放松模式（{n} 分钟）",
        "tip.mode.long": "切换到长休恢复模式（{n} 分钟）",
        "tip.preset": "将默认专注时长设为 {n} 分钟",
        "tip.pomToggleStart": "开始当前倒计时",
        "tip.pomTogglePause": "暂停当前倒计时",
        "tip.pomToggleResume": "继续当前倒计时",
        "tip.pomSkip": "跳过当前阶段，直接进入下一轮",
        "tip.pomAbandon": "结束并放弃本轮（专注满 5 分钟计为中断记录）",
        "tip.funSettings": "打开插件设置（切换伴侣、音效与主题）",
        "tip.evoStepDone": "查看 Lv.{stage}「{name}」（已解锁）",
        "tip.evoStepFuture": "提前预览未来 Lv.{stage}「{name}」（累计 {h}h 解锁）",
        "tip.rcpQuote": "随机切换底部专注签语",
        "tip.rcpCopy": "复制今日小票纯文本明细到剪贴板",
        "tip.starCell": "查看「{name} · {title}」徽章详情与解锁进度",
        "tip.range.7d": "查看最近 7 天每日专注趋势",
        "tip.range.30d": "查看最近 30 天专注趋势",
        "tip.range.all": "按月份汇总查看历史全部专注记录",
        "tip.navView": "切换到「{name}」视图",
        "tip.navProject": "筛选项目「{name}」下的待办事项",
        "tip.filterAll": "显示全部优先级任务",
        "tip.filterPrio": "筛选或取消 P{n} 优先级任务",
        "tip.soundTest": "试听该提示音效果",
        "tip.themePick": "展开切换界面主题色",
        "tip.themeOpt": "应用「{name}」主题配色",
        "tip.funOpt": "将专注伴侣切换为「{name}」",
        "tip.floatOpt.smart": "仅在专注或休息进行中自动于角落悬浮",
        "tip.floatOpt.always": "离开番茄钟页时始终在屏幕角落悬浮陪伴",
        "tip.floatOpt.off": "关闭页面角落自动悬浮（仍可点伴侣卡按钮手动弹出）",
        "tip.calToday": "回到今天所在的月份并选中今日",
        "tip.detailFocusPreset": "将该任务的专属专注时长设为 {n} 分钟",
        "tip.detailFocusDefault": "清除任务专属时长，恢复跟随全局设置",
        "tip.railMore": "跳转到「即将到来」查看全部日程",
        "pom.receipt.brand": "BICHON FOCUS ATELIER",
        "pom.receipt.meta": "{date} · 连胜 {streak} 天",
        "pom.receipt.empty": "01 等待今日首轮专注落印",
        "pom.receipt.interruptedPrefix": "[中断] ",
        "pom.receipt.stamps": "今日番茄印章",
        "pom.receipt.stampsVal": "{done} / {goal} STAMPS",
        "pom.receipt.net": "NET FOCUS TIME",
        "pom.receipt.verified": "VERIFIED",
        "pom.receipt.nextQuote": "换一句签语",
        "pom.receipt.copy": "复制纯文本小票",
        "pom.receipt.copied": "已复制今日专注小票",
        "pom.quote.0": "“把大象装进冰箱只需三步，今天小比熊陪你稳稳走了新的一步。”",
        "pom.quote.1": "“真正的心流，是把注意力温柔而坚定地留在当下这一页。”",
        "pom.quote.2": "“每一枚盖下的番茄印章，都是留给未来自己的复利凭证。”",
        "pom.quote.3": "“慢即是稳，稳即是快；再难的硬骨头也经不起一轮轮拆解。”",
        "pom.quote.4": "“灯火温润，茶香尚暖，你只管往前推进。”",
        "pom.badges.lit": "已点亮 {done} / {total}",
        "pom.badges.unlockedAt": "{name} ·「{title}」· {date} 点亮",
        "pom.badges.lockedAt": "{name} ·「{title}」· 待点亮（{progress}/{target}）",
        "pom.star.lindan.name": "林丹",
        "pom.star.lindan.title": "双圈全满贯",
        "pom.star.lindan.desc": "左手突击霸主 · 累计完成 100 个专注番茄解锁（已达成 {n} 个）",
        "pom.star.lcw.name": "李宗伟",
        "pom.star.lcw.title": "弹簧步法",
        "pom.star.lcw.desc": "腾空剪刀脚劈杀 · 连续专注满 7 天解锁（历史最佳 {n} 天）",
        "pom.star.chenlong.name": "谌龙",
        "pom.star.chenlong.title": "铜墙铁壁",
        "pom.star.chenlong.desc": "沉稳防守大师 · 单日达成 4 个零中断完整番茄（累计 {n} 次）",
        "pom.star.taufik.name": "陶菲克",
        "pom.star.taufik.title": "反手之神",
        "pom.star.taufik.desc": "写意转身反拍重杀 · 单日超额完成每日番茄目标（累计 {n} 次）",
        "pom.star.gade.name": "盖德",
        "pom.star.gade.title": "常青大师",
        "pom.star.gade.desc": "丹麦假动作艺术 · 生涯累计专注满 50 小时解锁（当前 {n}h）",
        "pom.star.lzj.name": "李梓嘉",
        "pom.star.lzj.title": "重炮突击",
        "pom.star.lzj.desc": "暴力重杀破防 · 单日达成 4 个以上完整番茄（累计 {n} 次）",
        "pom.star.momota.name": "桃田贤斗",
        "pom.star.momota.title": "控网大师",
        "pom.star.momota.desc": "左手细腻斗网 · 09:00 前完成专注轮次（累计 {n} 次）",
        "pom.star.shida.name": "志田千阳",
        "pom.star.shida.title": "灵动连贯",
        "pom.star.shida.desc": "女双高速轮转连贯 · 周末单日完成至少 4 个番茄（累计 {n} 次）",
        "pom.star.hyq.name": "黄雅琼",
        "pom.star.hyq.title": "封网女王",
        "pom.star.hyq.desc": "混双网前闪电封网 · 21:00 后完成深度学习专注（累计 {n} 次）",
        "pom.float.collapse": "折叠为迷你胶囊",
        "pom.float.expand": "展开专注伴侣舱",
        "pom.float.drag": "拖拽移动位置",
        "pom.float.stamps": "今日 {done}/{goal} 枚印章",

        "detail.title": "任务详情",
        "detail.close": "关闭",
        "detail.taskTitle": "标题",
        "detail.note": "备注",
        "detail.notePlaceholder": "补充说明、链接、验收标准…",
        "detail.due": "截止时间",
        "detail.dueDate": "日期",
        "detail.dueTime": "时刻",
        "detail.clearDue": "清除日期",
        "detail.priority": "优先级",
        "detail.priorityNone": "无",
        "detail.focusMinutes": "专注时长",
        "detail.focusDefault": "默认",
        "detail.focusFollow": "留空跟随全局设置",
        "detail.focusUnit": "分钟",
        "detail.focusCustom": "自定义分钟数",
        "detail.project": "项目",
        "detail.projectNone": "收件箱",
        "detail.labels": "标签",
        "detail.labelsPlaceholder": "用逗号分隔，如：工作, 汇报",
        "detail.recurrence": "重复",
        "detail.recurrenceInterval": "间隔",
        "detail.subtasks": "子任务",
        "detail.subtaskPlaceholder": "添加子任务…",
        "detail.subtaskAdd": "添加子任务",
        "detail.subtaskEdit": "编辑子任务：{title}",
        "detail.subtaskEditHint": "点击标题即可修改",
        "detail.subtaskTitle": "子任务标题",
        "detail.delete": "删除任务",
        "detail.deleteConfirm": "删除「{title}」？",
        "detail.created": "创建于 {date}",
        "detail.pomodoros": "已累计 {n} 个番茄",
        "detail.startFocus": "开始专注此任务",
        "detail.saveHint": "自动保存已开启",
        "detail.save": "保存",
        "detail.retry": "重试保存",
        "detail.saving": "保存中…",
        "detail.saved": "已保存",
        "detail.unsaved": "有未保存的修改",
        "detail.saveFailed": "保存失败，请重试",

        "rec.none": "不重复",
        "rec.daily": "每天",
        "rec.weekday": "工作日",
        "rec.weekly": "每周",
        "rec.monthly": "每月",
        "rec.everyDays": "每 {n} 天",
        "rec.everyWeeks": "每 {n} 周",
        "rec.everyMonths": "每 {n} 个月",
        "rec.interval": "间隔 {n}",
        "rec.yearly": "每年",
        "rec.everyYears": "每 {n} 年",
        "rec.weekdaysOn": "每周{days}",
        "rec.everyNthWeekdays": "每 {n} 周{days}",
        "rec.modeDate": "每月同一天",
        "rec.modeLastDay": "每月最后一天",
        "rec.modeNthWeekday": "每月第 N 个星期几",
        "rec.nthWeekdayLabel": "每月{nth}{weekday}",
        "rec.everyNthMonthsNth": "每 {n} 个月{nth}{weekday}",
        "rec.everyNthMonthsLastDay": "每 {n} 个月最后一天",
        "rec.nthUnit": "第{n}个",
        "rec.lastUnit": "最后一个",
        "rec.nthLabel": "第几个",
        "rec.weekdayPick": "星期几",
        "rec.weekdaysHint": "不选=沿用截止日",

        "cal.prev": "上个月",
        "cal.next": "下个月",
        "cal.today": "回到今天",
        "cal.month": "{year} 年 {month} 月",
        "cal.dayTasks": "{date} 的任务",
        "cal.more": "+{n} 项",
        "cal.pick": "选择日期",
        "cal.selected": "已选 {date}",

        "project.name": "项目名称",
        "project.create": "创建",
        "project.cancel": "取消",
        "project.color.tomato": "红",
        "project.color.amber": "橙",
        "project.color.lime": "绿",
        "project.color.sky": "蓝",
        "project.color.grape": "紫",
        "project.color.slate": "灰",

        "settings.title": "插件设置",
        "sync.title": "云端同步",
        "sync.local": "当前任务保存在这台电脑。",
        "sync.connect": "获取配对码",
        "sync.instruction": "在 iPhone 打开“更多 → 设备 → 允许新电脑”，输入配对码。",
        "sync.waiting": "等待手机确认",
        "sync.paired": "已配对，待确认首次同步方式。",
        "sync.expired": "配对码已过期，请重新获取。",
        "sync.unpair": "解除配对",
        "sync.unpairHint": "解除后停止同步，本机数据保留。",
        "sync.error": "连接失败，请重试。",
        "settings.close": "关闭设置",
        "settings.focusMinutes": "专注时长（分钟）",
        "settings.shortBreakMinutes": "短休（分钟）",
        "settings.longBreakMinutes": "长休（分钟）",
        "settings.longBreakEvery": "每几个专注后长休",
        "settings.autoStartNext": "自动开始下一段",
        "settings.completeSound": "完成音效",
        "settings.completeSoundHint": "勾选完成一个任务时轻响一声，默认开启",
        "settings.sound": "结束提示音",
        "settings.soundTest": "试听",
        "settings.soundHint": "番茄结束时轻响一声，默认开启",
        "settings.tickSound": "嘀嗒声",
        "settings.tickSoundHint": "专注计时每秒轻响，默认开启",
        "settings.dailyGoal": "每日番茄目标",
        "settings.appearance": "外观",
        "settings.theme": "主题",
        "settings.themeSelect": "选择主题",
        "settings.theme.studio-vivid": "明亮工作室绿",
        "settings.theme.deep-teal": "深青专业",
        "settings.theme.warm-orange": "暖橙能量",
        "settings.theme.navy-blue": "海军蓝稳重",
        "settings.theme.rose-warm-gray": "玫瑰暖灰",
        "settings.funWidget": "专注趣味组件",
        "settings.companionFloat": "全局悬浮展示（读 PDF / 对话页可见）",
        "settings.companionHint": "切去阅读 PDF、浏览代码或对话页时在角落陪伴；支持自由拖拽、收起为胶囊或弹出跨应用置顶小窗。",
        "settings.float.smart": "专注时悬浮",
        "settings.float.always": "全局常驻",
        "settings.float.off": "仅面板内",

        "error.load": "无法连接宿主：{message}",
        "error.invalid-title": "标题不能为空",
        "error.title-too-long": "标题太长",
        "error.invalid-due": "日期格式不对",
        "error.invalid-priority": "优先级不合法",
        "error.invalid-labels": "标签不合法",
        "error.invalid-parent": "子任务层级不合法",
        "error.invalid-recurrence": "重复规则不合法",
        "error.invalid-id": "任务 id 不合法",
        "error.invalid-body": "请求内容不合法",
        "error.invalid-project": "项目不合法",
        "error.invalid-settings": "设置不合法",
        "error.invalid-session": "专注记录不合法",
        "error.not-found": "找不到这条记录",
        "error.method-not-allowed": "不支持这个操作",
        "error.already-exists": "已经存在",
        "error.tasks-limit": "任务数已达上限",
        "error.projects-limit": "项目数已达上限",
        "error.project-not-empty": "项目里还有任务",
        "error.body-too-large": "内容太大",
        "error.internal": "宿主内部错误",
        "error.network": "网络请求失败",
        "error.unknown": "未知错误",

        "weekday.0": "日",
        "weekday.1": "一",
        "weekday.2": "二",
        "weekday.3": "三",
        "weekday.4": "四",
        "weekday.5": "五",
        "weekday.6": "六",
        "weekday.short.1": "周一",
        "weekday.short.2": "周二",
        "weekday.short.3": "周三",
        "weekday.short.4": "周四",
        "weekday.short.5": "周五",
        "weekday.short.6": "周六",
        "weekday.short.0": "周日",
        "date.today": "今天",
        "date.tomorrow": "明天",
        "date.yesterday": "昨天",
        "date.monthDay": "{month} 月 {day} 日",
        "date.monthDayWeekday": "{month} 月 {day} 日 {weekday}",
        "date.yearMonthDay": "{year} 年 {month} 月 {day} 日",
        "date.monthShort.1": "1",
        "date.monthShort.2": "2",
        "date.monthShort.3": "3",
        "date.monthShort.4": "4",
        "date.monthShort.5": "5",
        "date.monthShort.6": "6",
        "date.monthShort.7": "7",
        "date.monthShort.8": "8",
        "date.monthShort.9": "9",
        "date.monthShort.10": "10",
        "date.monthShort.11": "11",
        "date.monthShort.12": "12",
        "pom.todayShort": "今日",
        "pom.minUnit": "分钟",
        "pom.companion.openFullTip": "全屏浏览完整画面",
        "pom.companion.openFullShort": "点击全屏",
        "pom.companion.exitFull": "退出全屏",
        "pom.forest.tier0": "静待初苗",
        "pom.forest.tier1": "孤木初林",
        "pom.forest.tier2": "晨雾小林",
        "pom.forest.tier3": "葱郁幽林",
        "pom.forest.tier4": "连绵林海",
        "pom.forest.tier5": "无垠森境",
        "pom.forest.species1": "雪松",
        "pom.forest.species2": "阔叶橡树",
        "pom.forest.species3": "金叶银杏",
        "pom.forest.species4": "红枫",
        "pom.forest.species5": "山樱",
        "pom.forest.species6": "冷杉",
        "pom.forest.countPill": "{tier} · {n} 棵",
        "pom.forest.groveBadge": "第 {grove} 片林区 · {count} / {cap} 棵",
        "pom.forest.groveBtn": "第 {grove} 片林区（{count} / {cap}）",
        "pom.forest.growingNext": "正在种下第 {n} 棵",
        "pom.forest.empty": "完成首个番茄，在山坡种下你的第 1 棵树",
        "pom.forest.expandHint": "点击全屏看完整森林",
        "pom.forest.openFull": "点击全屏浏览完整专注森林",
        "pom.forest.fullTitle": "专注森林 · 完整全景",
        "pom.forest.clickFullNote": "点击画幅进入全屏大图",
        "pom.forest.todayPlanted": "今日新种 +{n} 棵",
        "pom.forest.nextGoal": "距「{name} {target} 棵」还差 {left} 棵",
        "pom.forest.grandReached": "已成就无垠森境 · 累计 {n} 棵",
        "pom.library.tier0": "空白书桌",
        "pom.library.tier1": "私家书角",
        "pom.library.tier2": "暖光书房",
        "pom.library.tier3": "阁楼书库",
        "pom.library.tier4": "双层藏书阁",
        "pom.library.tier5": "大图书馆",
        "pom.library.countPill": "{tier} · {n} 册 · {floors} 层",
        "pom.library.empty": "完成首个番茄，为书架添上第 1 本藏书",
        "pom.library.openFull": "点击全屏浏览小比熊大图书馆",
        "pom.library.fullTitle": "小比熊大图书馆 · 完整全景",
        "pom.library.filterAll": "全部 {n}",
        "pom.library.autoExpandHint": "每完成 1 个番茄自动入馆 1 本精装书，书架放满自动续建新层",
        "pom.library.autoExpandShort": "满层自动添加新书架",
        "pom.library.todayAdded": "今日新入馆 +{n} 册",
        "pom.library.nextGoal": "距「{name} {target} 册」还差 {left} 册",
        "pom.library.grandReached": "已建成大图书馆 · 累计 {n} 册",
        "pom.forest.grovePager": "第 {grove} / {total} 片林区（{count} / {cap}）",
        "pom.forest.prevGrove": "上一片林区",
        "pom.forest.nextGrove": "下一片林区",
        "pom.forest.latestGrove": "最新林区",
        "pom.library.jumpTop": "↑ 1F",
        "pom.library.jumpLatest": "↓ {floor}F",
        "pom.macro.forest.title": "专注森林 · 国家公园沙盘",
        "pom.macro.forest.tabMacro": "宏观沙盘",
        "pom.macro.forest.tabDetail": "林区坡地",
        "pom.macro.forest.cedar": "翠松主峰",
        "pom.macro.forest.maple": "红枫溪谷",
        "pom.macro.forest.ginkgo": "金叶银杏高地",
        "pom.macro.forest.sakura": "樱花长廊",
        "pom.macro.species.cedar": "雪松 & 冷杉",
        "pom.macro.species.maple": "红枫",
        "pom.macro.species.ginkgo": "金叶银杏",
        "pom.macro.species.sakura": "山樱 & 橡树",
        "pom.macro.forest.regionMeta": "{count} 棵 · {groves} 片林区 · 点击进入",
        "pom.macro.forest.enterRegion": "进入该山谷林区查看单棵树木",
        "pom.macro.forest.cardTitle": "林海生态构成（{n} 棵）",
        "pom.macro.forest.treeUnit": "{n} 棵",
        "pom.macro.forest.cardHint": "点击任意山谷地标，切入该区域 60 棵手绘树木坡地并回溯单次专注。",
        "pom.macro.forest.dockSummary": "累计 {n} 棵 · {groves} 片林区 · 专注 {hours} 小时",
        "pom.macro.lib.title": "小比熊大图书馆 · 建筑剖面导览",
        "pom.macro.lib.tabMacro": "分馆导览",
        "pom.macro.lib.tabDetail": "书柜楼层",
        "pom.macro.lib.wing1": "东翼",
        "pom.macro.lib.wing2": "西翼",
        "pom.macro.lib.wing3": "南馆",
        "pom.macro.lib.wingMeta": "{count} 册（{pct}%）· 点击直达书架",
        "pom.macro.lib.enterWing": "进入该分馆并高亮对应藏书",
        "pom.macro.lib.domeTitle": "穹顶珍本阁 · 最新馆藏",
        "pom.macro.lib.domeMeta": "累计 {n} 册 · 共 {floors} 层书架",
        "pom.macro.lib.domeTip": "直达最新入馆楼层",
        "pom.macro.lib.elevatorTitle": "馆藏楼层电梯（共 {floors} 层）",
        "pom.macro.lib.jumpLabel": "直达楼层",
        "pom.macro.lib.jumpGo": "跳转到指定楼层",
        "pom.macro.lib.cardHint": "支持虚拟滚动与楼层直达，十万级藏书也能 60fps 顺滑翻阅。",
        "pom.macro.lib.dockSummary": "累计 {n} 册 · {floors} 层书架 · 专注 {hours} 小时",
        "pom.macro.forest.allRegions": "全部林区",
        "pom.macro.forest.regionEmpty": "{name}静待第 1 棵对应树木，完成专注即可点亮此山谷",
      },
      en: {
        "panel.title": "To-do",
        "panel.subtitle": "Tasks, projects, calendar and pomodoro",

        "view.today": "Today",
        "view.upcoming": "Upcoming",
        "view.inbox": "Inbox",
        "view.completed": "Completed",
        "view.projects": "Projects",
        "view.calendar": "Calendar",
        "view.pomodoro": "Pomodoro",
        "view.search": "Search",

        "group.overdue": "Overdue",
        "group.today": "Today",
        "group.upcoming": "Upcoming",
        "group.inbox": "Inbox",
        "group.project": "Project",
        "group.completed": "Completed",
        "group.calendar": "Calendar",
        "group.pomodoro": "Pomodoro",
        "group.searchResults": "Results",
        "group.completedSection": "Completed",
        "group.noDueDate": "No date",

        "nav.title": "Views",
        "nav.projects": "Projects",

        "rail.overview": "Today",
        "rail.done": "done",
        "rail.progress": "{done} of {total} done",
        "rail.remaining": "{n} left",
        "rail.focusWeek": "Focus · last 7 days",
        "rail.all": "All",
        "rail.todayPomo": "Pomodoros",
        "rail.focusMin": "Focus time",
        "rail.streak": "Streak",
        "rail.minutes": "{n} min",
        "rail.days": "{n} days",
        "rail.upcoming": "Upcoming",
        "rail.nothingUpcoming": "Nothing scheduled ahead.",
        "nav.addProject": "New project",
        "nav.projectPlaceholder": "Project name",
        "nav.projectDelete": "Delete project",
        "nav.projectDeleteConfirm": "Delete project “{name}”? Its tasks move to the inbox.",
        "nav.projectColor": "Change colour",
        "nav.collapsed": "Views",
        "nav.rename": "Double-click to rename",
        "nav.noProjects": "No projects yet.",

        "topbar.day": "Day {n}",
        "topbar.progress": "Today {done}/{total}",
        "topbar.allDone": "All of today is done",
        "topbar.today": "Today",
        "topbar.searchPlaceholder": "Search titles, notes, labels…",
        "topbar.searchAria": "Search tasks",
        "topbar.priorityFilter": "Filter by priority",
        "topbar.clearFilter": "Clear filters",
        "topbar.refresh": "Refresh",
        "topbar.settings": "Plugin settings",
        "topbar.sync": "Syncing…",
        "topbar.error": "Could not load data: {message}",
        "topbar.retry": "Retry",

        "quick.placeholder": "Add a task: tomorrow 15:00 write report #work !p1 ~weekly",
        "quick.placeholderSimple": "Add a task…",
        "quick.add": "Add",
        "quick.aria": "Quick add a task",
        "quick.hint": "Enter to add · Esc to clear",
        "quick.parsedDue": "{date}",
        "quick.parsedTime": "{date} {time}",
        "quick.parsedProject": "#{name}",
        "quick.parsedLabels": "labels {labels}",
        "quick.invalid": "A title is required",
        "quick.newProject": "New project {name}",

        "empty.today": "Nothing due today. Enjoy the quiet.",
        "empty.upcoming": "Nothing scheduled ahead.",
        "empty.inbox": "Your inbox is empty.",
        "empty.completed": "No completed tasks yet.",
        "empty.project": "No tasks in this project yet.",
        "empty.search": "No matching tasks.",
        "empty.day": "Nothing on this day.",
        "empty.filtered": "Nothing matches the current filters.",
        "empty.loading": "Loading…",
        "empty.calendar": "No tasks this month.",

        "task.toggleDone": "Mark done",
        "task.toggleUndone": "Mark not done",
        "task.open": "Open details",
        "task.moveUp": "Move up",
        "task.moveDown": "Move down",
        "task.subtasks": "Subtasks {done}/{total}",
        "task.subtasksToggle": "Show / hide subtasks",
        "task.recurring": "Recurring task",
        "task.pomodoros": "{n} pomodoros",
        "task.focus": "Start focus",
        "task.focusFor": "Start focus · {n} min",
        "task.focusBadge": "{n}′",
        "task.inbox": "Inbox",
        "task.noDue": "No date",
        "task.priority": "Priority P{n}",

        "toast.completed": "Done “{title}”",
        "toast.next": "Next: {date}",
        "toast.deleted": "Deleted “{title}”",
        "toast.projectDeleted": "Deleted project “{name}”",
        "toast.undo": "Undo",
        "toast.dismiss": "Dismiss",
        "toast.added": "Added “{title}”",
        "toast.focusStarted": "Focus started: “{title}”",
        "toast.focusStartedFor": "{n} min focus started: “{title}”",
        "toast.error": "Action failed: {message}",

        "pom.mode.focus": "Focus",
        "pom.mode.short": "Short break",
        "pom.mode.long": "Long break",
        "pom.badge.short": "Break",
        "pom.badge.long": "Long",
        "pom.start": "Start",
        "pom.pause": "Pause",
        "pom.resume": "Resume",
        "pom.abandon": "Give up",
        "pom.skip": "Skip",
        "pom.capsule": "Pomodoro",
        "pom.open": "Open pomodoro",
        "shortcut.togglePomodoro": "Start or pause the pomodoro",
        "shortcut.openPanel": "Open the to-do panel",
        "pom.bindTask": "Linked task",
        "pom.noTask": "No linked task",
        "pom.cycle": "Focus {n}/{total}",
        "pom.cycleDone": "{n} focus sessions completed today",
        "pom.idleHint": "Pick a task and start a {n} minute focus.",
        "pom.finishedFocus": "Focus finished. Take a break.",
        "pom.finishedBreak": "Break over. Back to focus.",
        "pom.today": "Pomodoros today",
        "pom.todayMinutes": "Focused today",
        "pom.goal": "Goal {n}",
        "pom.goalDone": "Daily goal reached",
        "pom.week": "Last 7 days",
        "pom.streak": "{n} day streak",
        "pom.settings": "Pomodoro settings",
        "pom.settingsHint": "Applies immediately when idle; a running session keeps its length.",
        "pom.focusLength": "Focus length",
        "pom.focusCustom": "Custom minutes",
        "pom.notifyTitleFocus": "Focus finished",
        "pom.notifyBodyFocus": "Take five, or start the next pomodoro.",
        "pom.notifyTitleBreak": "Break finished",
        "pom.notifyBodyBreak": "Time to focus again.",
        "pom.noTaskBound": "No linked task",
        "pom.bindFirst": "Link a task before starting focus.",
        "pom.sessions": "Focus log",
        "pom.sessionRow": "{minutes} min · {time}",
        "pom.emptySessions": "No focus sessions yet.",
        "pom.minutesShort": "{n} min",
        "pom.minutesUnit": "min",
        "pom.hoursShort": "{h}h {m}m",
        "pom.rangeLabel": "Stats range",
        "pom.range7": "7 days",
        "pom.range30": "30 days",
        "pom.rangeAll": "All",
        "pom.byDay": "by day",
        "pom.byWeek": "by week",
        "pom.backTo": "‹ Back to {range}",
        "pom.rangeTotal": "{n} · {time}",
        "pom.barTitle": "{label} · {n} · {time}",
        "pom.daySummary": "{date} · {count} · {minutes} min",
        "pom.daySummaryInterrupted": "{date} · {count} · {minutes} min · interrupted {n}",
        "pom.streakLabel": "Streak",
        "pom.daysUnit": "days",
        "pom.minutesWithInterrupted": "min · incl. {n} interrupted",
        "pom.interrupted": "interrupted",
        "pom.distTitle": "Focus by task · {range}",
        "pom.distCount": "{n} pomodoros",
        "pom.distCountInterrupted": "{n} · incl. interrupted",
        "pom.distOnlyInterrupted": "interrupted only · {n} min",
        "pom.noTaskBound": "No task bound",
        "pom.deletedTask": "Deleted task",
        "pom.logToday": "Today",
        "pom.logAll": "All",
        "pom.showMore": "Show more ({n} more)",
        "pom.showLess": "Show less",
        "pom.heroGoalCap": "Daily goal",
        "pom.heroProgress": "{pct}% complete",
        "pom.heroGoalBonus": "Daily goal met +{n}",
        "pom.stampProgress": "{done} stamps collected · {left} more to close the ring",
        "pom.stampGoalMet": "All {goal} focus stamps collected today",
        "pom.stampBonus": "Daily goal met with +{n} bonus stamps",
        "pom.bestStreak": "Best {n} days",
        "pom.newRecord": "Record",
        "pom.mastery.1": "Initiate",
        "pom.mastery.2": "Steady Flow",
        "pom.mastery.3": "Deep Diver",
        "pom.mastery.4": "Flow Artisan",
        "pom.mastery.5": "Time Curator",
        "pom.mastery.6": "Grandmaster",
        "pom.masteryTotal": "{tier} · {hours}h total",
        "pom.masteryNext": "{left}h to {next} ({target}h)",
        "pom.masteryMax": "Highest focus mastery unlocked",
        "pom.trendTitle": "Focus trend",
        "pom.selectedChip": "Selected {date} · {n}",
        "pom.clearDate": "Clear date filter",
        "pom.heatmapTitle": "12-week heatmap",
        "pom.heatmapActive": "Active {active}/{total} days",
        "pom.heatmapPeak": "Peak {n} pomodoros/day",
        "pom.heatmapLess": "Less",
        "pom.heatmapMore": "More",
        "pom.rhythmTitle": "Focus rhythm",
        "pom.rhythm.morning": "Morning flow",
        "pom.rhythm.afternoon": "Afternoon drive",
        "pom.rhythm.evening": "Evening immersion",
        "pom.rhythm.night": "Night voyage",
        "pom.rhythmSummary": "Golden window {window} · {pct}% of focus time",
        "pom.rhythmEmpty": "Complete a focus session to unlock hourly rhythm",
        "pom.investTitle": "Time Allocation",
        "pom.investSub": "Projects & top tasks",
        "pom.allocViewList": "Breakdown",
        "pom.allocViewGalaxy": "Constellation",
        "pom.allocMergeSame": "Group same-name",
        "pom.allocMergeSameTip": "Merge tasks with the same title inside each project",
        "pom.allocFilterClear": "Filtered: {name}",
        "pom.allocDeletedLabel": "Archived tasks",
        "pom.allocDeletedBadge": "Archived",
        "pom.allocDestinations": "{n} buckets",
        "pom.allocPomsShort": "{n} pom",
        "pom.allocGalaxyHint": "Bubble area scales with focus time · click to filter",
        "pom.allocGalaxyFocusCount": "{n} active foci",
        "pom.allocAllProjects": "All buckets",
        "pom.allocEmptyFilter": "No task sessions in this bucket",
        "pom.timelineTitle": "Focus timeline",
        "pom.interruptedMinutes": "Interrupted {n}′",
        "pom.plusMinutes": "+{n}′",
        "pom.fun.terrarium": "Focus Forest",
        "pom.fun.terrariumDesc": "Plant 1 hand-painted tree per completed pomodoro across sunlit hills; click for fullscreen",
        "pom.fun.buddy": "Bichon Library",
        "pom.fun.buddyDesc": "Shelve 1 hardcover book per completed pomodoro with auto-expanding wood shelves; click for fullscreen",
        "pom.fun.receipt": "Bichon Focus Receipt",
        "pom.fun.receiptDesc": "Copperplate Bichon crest, sawtooth thermal itemization, verified stamp & text copy",
        "pom.fun.badges": "Badminton Legends Case",
        "pom.fun.badgesDesc": "9 collector portrait medallions: Lin Dan, Lee Chong Wei, Chen Long, Taufik & more",
        "pom.fun.none": "Hide fun companion",
        "pom.fun.noneDesc": "Show only the pomodoro timer ring and statistics workspace",
        "pom.funSwitch": "Open plugin settings (companions, sounds & themes)",
        "pom.pipOpen": "Pop out system Picture-in-Picture window (above other apps)",
        "pom.terrarium.stage1": "Stage 1 · Morning Sprout",
        "pom.terrarium.stage2": "Stage 2 · Leafy Sapling",
        "pom.terrarium.stage3": "Stage 3 · Blooming Canopy",
        "pom.terrarium.stage4": "Stage 4 · Fruiting Harvest",
        "pom.terrarium.stage5": "Stage 5 · Ancient Spirit Tree",
        "pom.terrarium.live": "Photosynthesizing · {n}m today",
        "pom.terrarium.liveGoal": "Thriving vitality · daily goal met",
        "pom.terrarium.species1": "Heirloom Cherry Tomato",
        "pom.terrarium.species2": "Coastal Rosemary",
        "pom.terrarium.species3": "Cloud Pine Bonsai",
        "pom.terrarium.species4": "Starlight Crystal Tree",
        "pom.terrarium.speciesLine": "Bonsai: {name}",
        "pom.terrarium.vitality": "Vitality {n}m",
        "pom.buddy.tagIdle": "Warmly standing by",
        "pom.buddy.tagFocus": "Studying together",
        "pom.buddy.tagStreak": "Sky-blue scarf · streak buddy",
        "pom.buddy.liveFocus": "Cream headphones · studying quietly with you",
        "pom.buddy.liveBreak": "Hot latte steaming · short breather",
        "pom.buddy.liveGoal": "Daily goal met · hot latte ready",
        "pom.buddy.liveIdle": "Desk lamp lit · ready for deep study",
        "pom.buddy.taskNow": "Working on: {title}",
        "pom.buddy.scarf": "Scarf · Sky Blue",
        "pom.buddy.scarfLocked": "Focus hours advance degree",
        "pom.evo.terrarium.1.short": "Sprout",
        "pom.evo.terrarium.1.name": "Morning Sprout",
        "pom.evo.terrarium.1.desc": "Two tender leaves with crystal morning dew emerging through volcanic moss",
        "pom.evo.terrarium.2.short": "Sapling",
        "pom.evo.terrarium.2.name": "Leafy Sapling",
        "pom.evo.terrarium.2.desc": "Upright stem unfurling serrated leaves as roots anchor into dark peat",
        "pom.evo.terrarium.3.short": "Bloom",
        "pom.evo.terrarium.3.name": "Blooming Canopy",
        "pom.evo.terrarium.3.desc": "Woody branches crowned with pure white five-petal blossoms & buds",
        "pom.evo.terrarium.4.short": "Harvest",
        "pom.evo.terrarium.4.name": "Fruiting Harvest",
        "pom.evo.terrarium.4.desc": "Branches heavy with glossy ruby fruits above golden moss mushrooms",
        "pom.evo.terrarium.5.short": "Ancient",
        "pom.evo.terrarium.5.name": "Ancient Spirit Tree",
        "pom.evo.terrarium.5.desc": "Gnarled roots over mossy stone lantern, blossoms, ruby fruit & fireflies",
        "pom.evo.buddy.1.short": "Pupil",
        "pom.evo.buddy.1.name": "Elementary Pupil",
        "pom.evo.buddy.1.desc": "Baby Bichon in pastel butter kerchief peeking over exercise book & warm milk",
        "pom.evo.buddy.1.live": "Butter kerchief · warm milk study",
        "pom.evo.buddy.2.short": "B.A.",
        "pom.evo.buddy.2.name": "Undergrad Scholar",
        "pom.evo.buddy.2.desc": "Matte cream headphones & Oxford sky-blue cashmere scarf typing lecture notes",
        "pom.evo.buddy.2.live": "Sky-blue scarf · undergrad study flow",
        "pom.evo.buddy.3.short": "M.A.",
        "pom.evo.buddy.3.name": "Master's Researcher",
        "pom.evo.buddy.3.desc": "Round reading glasses & striped sky-blue cashmere scarf reviewing journals",
        "pom.evo.buddy.3.live": "Reading glasses · journal seminar & latte",
        "pom.evo.buddy.4.short": "Cand.",
        "pom.evo.buddy.4.name": "PhD Candidate",
        "pom.evo.buddy.4.desc": "Oatmeal knit vest, sky-blue tie & pour-over coffee beside library shelves",
        "pom.evo.buddy.4.live": "Pour-over coffee · PhD thesis deep work",
        "pom.evo.buddy.5.short": "Ph.D.",
        "pom.evo.buddy.5.name": "Grand PhD Doctor",
        "pom.evo.buddy.5.desc": "Midnight-navy mortarboard cap, sky-blue velvet doctoral hood & diploma scroll",
        "pom.evo.buddy.5.live": "Doctoral cap · diploma scroll crowned",
        "pom.evo.receipt.1.short": "Trial",
        "pom.evo.receipt.1.name": "Trial Slip",
        "pom.evo.receipt.1.desc": "Clean starter header & apprentice verification stamp",
        "pom.evo.receipt.1.stamp": "TRIAL",
        "pom.evo.receipt.2.short": "Regular",
        "pom.evo.receipt.2.name": "Regular Slip",
        "pom.evo.receipt.2.desc": "Double-rule dotted itemization & regular member seal",
        "pom.evo.receipt.2.stamp": "REGULAR",
        "pom.evo.receipt.3.short": "Curator",
        "pom.evo.receipt.3.name": "Curator Receipt",
        "pom.evo.receipt.3.desc": "Copperplate Bichon crest & rotated double-ring seal",
        "pom.evo.receipt.3.stamp": "VERIFIED",
        "pom.evo.receipt.4.short": "Reserve",
        "pom.evo.receipt.4.name": "Reserve Receipt",
        "pom.evo.receipt.4.desc": "Fine archival border & reserve edition serial",
        "pom.evo.receipt.4.stamp": "RESERVE",
        "pom.evo.receipt.5.short": "Master",
        "pom.evo.receipt.5.name": "Grand Master Receipt",
        "pom.evo.receipt.5.desc": "Grand atelier crest frame & master wax seal",
        "pom.evo.receipt.5.stamp": "MASTER",
        "pom.evo.unlockedShort": "Done",
        "pom.evo.currentShort": "Now",
        "pom.evo.previewShort": "Preview",
        "pom.evo.reqHours": "{h}h",
        "pom.evo.previewTag": "Preview Lv.{stage} · {name}",
        "pom.evo.currentTag": "Lv.{stage} · {name}",
        "pom.evo.previewBanner": "✦ Future Preview · Lv.{stage} {name} ({left}h left)",
        "pom.evo.pastBanner": "✦ Unlocked Stage · Lv.{stage} {name}",
        "pom.evo.backCurrent": "Current",
        "pom.evo.nextProgress": "{left}h left to Lv.{next} {name}",
        "pom.evo.maxReached": "Lv.5 ultimate stage unlocked · {hours}h total",
        "pom.evo.hoursPair": "{cur}h / {target}h",
        "pom.evo.galleryBtn": "Open Evolution Gallery (preview every future stage & milestone)",
        "pom.evo.galleryTitle": "Focus Companion Evolution Gallery",
        "pom.evo.galleryCareer": "{hours}h focused · Currently Lv.{stage}",
        "pom.evo.gallerySub": "Cumulative focus hours drive permanent evolution · Click any stage card to preview",
        "pom.evo.statusDone": "Unlocked ✓",
        "pom.evo.statusNow": "Current",
        "pom.evo.statusLeft": "{left}h left",
        "pom.badges.peekColor": "Preview color portrait",
        "pom.badges.peekActive": "Exit color preview",
        "pom.badges.progressMeta": "Progress {progress} / {target} ({pct}%)",
        "pom.popout.openTip": "Pop out floating companion window (stays visible over PDFs & chat)",
        "pom.popout.closeTip": "Close floating companion window (currently active)",
        "pom.popout.closeMini": "Close floating companion",
        "pom.popout.toastInPage": "Floating companion opened · Drag anywhere; stays visible over PDFs & chat",
        "pom.popout.toastPip": "Always-on-top Picture-in-Picture window opened",
        "pom.popout.toastClosed": "Floating companion closed",
        "tip.mode.focus": "Switch to focus countdown ({n} min)",
        "tip.mode.short": "Switch to short break ({n} min)",
        "tip.mode.long": "Switch to long break ({n} min)",
        "tip.preset": "Set default focus length to {n} min",
        "tip.pomToggleStart": "Start countdown",
        "tip.pomTogglePause": "Pause countdown",
        "tip.pomToggleResume": "Resume countdown",
        "tip.pomSkip": "Skip current round and advance",
        "tip.pomAbandon": "Abandon round (logged as interrupted if ≥5 min)",
        "tip.funSettings": "Open plugin settings (companions, sounds & themes)",
        "tip.evoStepDone": "View Lv.{stage} “{name}” (unlocked)",
        "tip.evoStepFuture": "Preview future Lv.{stage} “{name}” (unlocks at {h}h)",
        "tip.rcpQuote": "Cycle to another focus quote",
        "tip.rcpCopy": "Copy plain-text receipt to clipboard",
        "tip.starCell": "Inspect “{name} · {title}” badge & progress",
        "tip.range.7d": "Show daily focus trend for the past 7 days",
        "tip.range.30d": "Show focus trend for the past 30 days",
        "tip.range.all": "Show all-time monthly focus history",
        "tip.navView": "Switch to {name} view",
        "tip.navProject": "View tasks in project “{name}”",
        "tip.filterAll": "Show tasks of all priorities",
        "tip.filterPrio": "Toggle P{n} priority filter",
        "tip.soundTest": "Preview this sound alert",
        "tip.themePick": "Choose interface accent theme",
        "tip.themeOpt": "Apply “{name}” theme",
        "tip.funOpt": "Switch focus companion to “{name}”",
        "tip.floatOpt.smart": "Float in corner only while focus or break is active",
        "tip.floatOpt.always": "Always float in corner when outside Pomodoro view",
        "tip.floatOpt.off": "Disable auto-float (manual pop-out button still works)",
        "tip.calToday": "Jump back to current month and select today",
        "tip.detailFocusPreset": "Set task-specific focus length to {n} min",
        "tip.detailFocusDefault": "Clear custom length and follow global setting",
        "tip.railMore": "Open Upcoming view to see all scheduled tasks",
        "pom.receipt.brand": "BICHON FOCUS ATELIER",
        "pom.receipt.meta": "{date} · {streak}d streak",
        "pom.receipt.empty": "01 Waiting for first focus stamp today",
        "pom.receipt.interruptedPrefix": "[Part] ",
        "pom.receipt.stamps": "TODAY STAMPS",
        "pom.receipt.stampsVal": "{done} / {goal} STAMPS",
        "pom.receipt.net": "NET FOCUS TIME",
        "pom.receipt.verified": "VERIFIED",
        "pom.receipt.nextQuote": "New fortune",
        "pom.receipt.copy": "Copy text receipt",
        "pom.receipt.copied": "Copied today's focus receipt",
        "pom.quote.0": "“Step by step, your little Bichon walked another steady mile with you today.”",
        "pom.quote.1": "“True flow is keeping gentle, unwavering attention on the page in front of you.”",
        "pom.quote.2": "“Every stamped tomato is compound interest saved for your future self.”",
        "pom.quote.3": "“Slow is smooth, smooth is fast; even the hardest problem yields to steady rounds.”",
        "pom.quote.4": "“Warm lamp, steaming mug — just keep moving forward.”",
        "pom.badges.lit": "Lit {done} / {total}",
        "pom.badges.unlockedAt": "{name} · “{title}” · Lit {date}",
        "pom.badges.lockedAt": "{name} · “{title}” · Locked ({progress}/{target})",
        "pom.star.lindan.name": "Lin Dan",
        "pom.star.lindan.title": "Double Grand Slam",
        "pom.star.lindan.desc": "Left-handed smash king · Complete 100 lifetime focus pomodoros ({n} done)",
        "pom.star.lcw.name": "Lee Chong Wei",
        "pom.star.lcw.title": "Spring Footwork",
        "pom.star.lcw.desc": "Airborne scissor jump-smash · Reach a 7-day focus streak (best {n}d)",
        "pom.star.chenlong.name": "Chen Long",
        "pom.star.chenlong.title": "Iron Wall",
        "pom.star.chenlong.desc": "Impenetrable defense · 4+ pomodoros in a day with zero interruptions ({n}x)",
        "pom.star.taufik.name": "Taufik Hidayat",
        "pom.star.taufik.title": "Backhand Maestro",
        "pom.star.taufik.desc": "Iconic overhead backhand smash · Exceed your daily pomodoro goal ({n}x)",
        "pom.star.gade.name": "Peter Gade",
        "pom.star.gade.title": "Evergreen Master",
        "pom.star.gade.desc": "Nordic deception artistry · Accumulate 50 lifetime focus hours ({n}h)",
        "pom.star.lzj.name": "Lee Zii Jia",
        "pom.star.lzj.title": "Power Cannon",
        "pom.star.lzj.desc": "Explosive smash power · Complete 4+ focus pomodoros in a single day ({n}x)",
        "pom.star.momota.name": "Kento Momota",
        "pom.star.momota.title": "Net Tactician",
        "pom.star.momota.desc": "Left-handed hairpin net control · Complete a focus session before 09:00 ({n}x)",
        "pom.star.shida.name": "Chiharu Shida",
        "pom.star.shida.title": "Agile Rotation",
        "pom.star.shida.desc": "Fast doubles continuity · Complete 4+ pomodoros on a weekend day ({n}x)",
        "pom.star.hyq.name": "Huang Yaqiong",
        "pom.star.hyq.title": "Net Queen",
        "pom.star.hyq.desc": "Lightning front-court interception · Finish a focus session after 21:00 ({n}x)",
        "pom.float.collapse": "Collapse to mini pill",
        "pom.float.expand": "Expand focus companion",
        "pom.float.drag": "Drag to reposition",
        "pom.float.stamps": "{done}/{goal} stamps today",

        "detail.title": "Task details",
        "detail.close": "Close",
        "detail.taskTitle": "Title",
        "detail.note": "Notes",
        "detail.notePlaceholder": "Context, links, acceptance criteria…",
        "detail.due": "Due",
        "detail.dueDate": "Date",
        "detail.dueTime": "Time",
        "detail.clearDue": "Clear date",
        "detail.priority": "Priority",
        "detail.priorityNone": "None",
        "detail.focusMinutes": "Focus length",
        "detail.focusDefault": "Default",
        "detail.focusFollow": "Empty follows the global setting",
        "detail.focusUnit": "min",
        "detail.focusCustom": "Custom minutes",
        "detail.project": "Project",
        "detail.projectNone": "Inbox",
        "detail.labels": "Labels",
        "detail.labelsPlaceholder": "Comma separated, e.g. work, report",
        "detail.recurrence": "Repeat",
        "detail.recurrenceInterval": "Interval",
        "detail.subtasks": "Subtasks",
        "detail.subtaskPlaceholder": "Add a subtask…",
        "detail.subtaskAdd": "Add subtask",
        "detail.subtaskEdit": "Edit subtask: {title}",
        "detail.subtaskEditHint": "Click the title to rename",
        "detail.subtaskTitle": "Subtask title",
        "detail.delete": "Delete task",
        "detail.deleteConfirm": "Delete “{title}”?",
        "detail.created": "Created {date}",
        "detail.pomodoros": "{n} pomodoros so far",
        "detail.startFocus": "Focus on this task",
        "detail.saveHint": "Autosave is on",
        "detail.save": "Save",
        "detail.retry": "Retry save",
        "detail.saving": "Saving…",
        "detail.saved": "Saved",
        "detail.unsaved": "Unsaved changes",
        "detail.saveFailed": "Save failed — retry",

        "rec.none": "No repeat",
        "rec.daily": "Daily",
        "rec.weekday": "Weekdays",
        "rec.weekly": "Weekly",
        "rec.monthly": "Monthly",
        "rec.everyDays": "Every {n} days",
        "rec.everyWeeks": "Every {n} weeks",
        "rec.everyMonths": "Every {n} months",
        "rec.interval": "every {n}",
        "rec.yearly": "Yearly",
        "rec.everyYears": "Every {n} years",
        "rec.weekdaysOn": "Weekly on {days}",
        "rec.everyNthWeekdays": "Every {n} weeks on {days}",
        "rec.modeDate": "Same day each month",
        "rec.modeLastDay": "Last day of month",
        "rec.modeNthWeekday": "Nth weekday of month",
        "rec.nthWeekdayLabel": "{nth} {weekday} of month",
        "rec.everyNthMonthsNth": "Every {n} months, {nth} {weekday}",
        "rec.everyNthMonthsLastDay": "Every {n} months, last day",
        "rec.nthUnit": "#{n}",
        "rec.lastUnit": "last",
        "rec.nthLabel": "Which occurrence",
        "rec.weekdayPick": "Weekday",
        "rec.weekdaysHint": "Empty = due date's weekday",

        "cal.prev": "Previous month",
        "cal.next": "Next month",
        "cal.today": "Back to today",
        "cal.month": "{month} {year}",
        "cal.dayTasks": "Tasks on {date}",
        "cal.more": "+{n} more",
        "cal.pick": "Pick a date",
        "cal.selected": "Selected {date}",

        "project.name": "Project name",
        "project.create": "Create",
        "project.cancel": "Cancel",
        "project.color.tomato": "Red",
        "project.color.amber": "Orange",
        "project.color.lime": "Green",
        "project.color.sky": "Blue",
        "project.color.grape": "Purple",
        "project.color.slate": "Grey",

        "settings.title": "Plugin settings",
        "sync.title": "Cloud sync",
        "sync.local": "Tasks are currently stored on this computer.",
        "sync.connect": "Get pairing code",
        "sync.instruction": "On iPhone, open More → Devices → Allow another computer, then enter this code.",
        "sync.waiting": "Waiting for iPhone approval",
        "sync.paired": "Paired. Choose how to sync existing data next.",
        "sync.expired": "The code expired. Get a new one.",
        "sync.unpair": "Unpair",
        "sync.unpairHint": "Unpairing stops sync and keeps local data.",
        "sync.error": "Connection failed. Try again.",
        "settings.close": "Close settings",
        "settings.focusMinutes": "Focus length (min)",
        "settings.shortBreakMinutes": "Short break (min)",
        "settings.longBreakMinutes": "Long break (min)",
        "settings.longBreakEvery": "Focuses before a long break",
        "settings.autoStartNext": "Auto-start the next session",
        "settings.completeSound": "Completion",
        "settings.completeSoundHint": "A short ding when you check off a task; on by default",
        "settings.sound": "End alert",
        "settings.soundTest": "Test",
        "settings.soundHint": "A short ding when a Pomodoro ends; on by default",
        "settings.tickSound": "Ticking",
        "settings.tickSoundHint": "A soft tick every second while focusing; on by default",
        "settings.dailyGoal": "Daily pomodoro goal",
        "settings.appearance": "Appearance",
        "settings.theme": "Theme",
        "settings.themeSelect": "Choose theme",
        "settings.theme.studio-vivid": "Studio Vivid",
        "settings.theme.deep-teal": "Deep Teal Professional",
        "settings.theme.warm-orange": "Warm Orange Energy",
        "settings.theme.navy-blue": "Navy Blue Composure",
        "settings.theme.rose-warm-gray": "Rose Warm Gray",
        "settings.funWidget": "Focus companion widget",
        "settings.companionFloat": "Global floating companion (visible over PDFs & chat)",
        "settings.companionHint": "Floats in the corner when reading PDFs, browsing code, or chatting; drag anywhere, collapse to a pill, or pop out a cross-app PiP window.",
        "settings.float.smart": "When active",
        "settings.float.always": "Always show",
        "settings.float.off": "Panel only",

        "error.load": "Cannot reach the host: {message}",
        "error.invalid-title": "A title is required",
        "error.title-too-long": "Title is too long",
        "error.invalid-due": "Invalid date",
        "error.invalid-priority": "Invalid priority",
        "error.invalid-labels": "Invalid labels",
        "error.invalid-parent": "Invalid subtask nesting",
        "error.invalid-recurrence": "Invalid repeat rule",
        "error.invalid-id": "Invalid task id",
        "error.invalid-body": "Invalid request body",
        "error.invalid-project": "Invalid project",
        "error.invalid-settings": "Invalid settings",
        "error.invalid-session": "Invalid focus session",
        "error.not-found": "Not found",
        "error.method-not-allowed": "Unsupported action",
        "error.already-exists": "Already exists",
        "error.tasks-limit": "Task limit reached",
        "error.projects-limit": "Project limit reached",
        "error.project-not-empty": "Project still has tasks",
        "error.body-too-large": "Payload too large",
        "error.internal": "Host error",
        "error.network": "Network request failed",
        "error.unknown": "Unknown error",

        "weekday.0": "Sun",
        "weekday.1": "Mon",
        "weekday.2": "Tue",
        "weekday.3": "Wed",
        "weekday.4": "Thu",
        "weekday.5": "Fri",
        "weekday.6": "Sat",
        "weekday.short.1": "Mon",
        "weekday.short.2": "Tue",
        "weekday.short.3": "Wed",
        "weekday.short.4": "Thu",
        "weekday.short.5": "Fri",
        "weekday.short.6": "Sat",
        "weekday.short.0": "Sun",
        "date.today": "Today",
        "date.tomorrow": "Tomorrow",
        "date.yesterday": "Yesterday",
        "date.monthDay": "{month} {day}",
        "date.monthDayWeekday": "{month} {day}, {weekday}",
        "date.yearMonthDay": "{month} {day}, {year}",
        "date.monthShort.1": "Jan",
        "date.monthShort.2": "Feb",
        "date.monthShort.3": "Mar",
        "date.monthShort.4": "Apr",
        "date.monthShort.5": "May",
        "date.monthShort.6": "Jun",
        "date.monthShort.7": "Jul",
        "date.monthShort.8": "Aug",
        "date.monthShort.9": "Sep",
        "date.monthShort.10": "Oct",
        "date.monthShort.11": "Nov",
        "date.monthShort.12": "Dec",
        "pom.todayShort": "Today",
        "pom.minUnit": "min",
        "pom.companion.openFullTip": "View full screen",
        "pom.companion.openFullShort": "Fullscreen",
        "pom.companion.exitFull": "Exit Fullscreen",
        "pom.forest.tier0": "Open Meadow",
        "pom.forest.tier1": "First Saplings",
        "pom.forest.tier2": "Morning Grove",
        "pom.forest.tier3": "Lush Woodland",
        "pom.forest.tier4": "Endless Forest",
        "pom.forest.tier5": "Grand Wilderness",
        "pom.forest.species1": "Cedar",
        "pom.forest.species2": "Sunlit Oak",
        "pom.forest.species3": "Golden Ginkgo",
        "pom.forest.species4": "Red Maple",
        "pom.forest.species5": "Cherry Blossom",
        "pom.forest.species6": "Mountain Fir",
        "pom.forest.countPill": "{tier} · {n} trees",
        "pom.forest.groveBadge": "Grove {grove} · {count} / {cap}",
        "pom.forest.groveBtn": "Grove {grove} ({count} / {cap})",
        "pom.forest.growingNext": "Planting tree #{n}",
        "pom.forest.empty": "Finish your first pomodoro to plant tree #1 on the hills",
        "pom.forest.expandHint": "Click for full forest",
        "pom.forest.openFull": "Click to open fullscreen Focus Forest",
        "pom.forest.fullTitle": "Focus Forest · Full Panorama",
        "pom.forest.clickFullNote": "Click landscape for fullscreen",
        "pom.forest.todayPlanted": "+{n} planted today",
        "pom.forest.nextGoal": "{left} more to {name} ({target})",
        "pom.forest.grandReached": "Grand Wilderness · {n} trees planted",
        "pom.library.tier0": "Empty Desk",
        "pom.library.tier1": "Cozy Reading Nook",
        "pom.library.tier2": "Warm Study",
        "pom.library.tier3": "Loft Stacks",
        "pom.library.tier4": "Two-Story Archive",
        "pom.library.tier5": "Grand Library",
        "pom.library.countPill": "{tier} · {n} books · {floors}F",
        "pom.library.empty": "Finish your first pomodoro to shelve book #1",
        "pom.library.openFull": "Click to open fullscreen Bichon Grand Library",
        "pom.library.fullTitle": "Bichon Grand Library · Full Panorama",
        "pom.library.filterAll": "All {n}",
        "pom.library.autoExpandHint": "Adds 1 hardcover per pomodoro and automatically builds new shelves as you grow",
        "pom.library.autoExpandShort": "Auto-expands shelves",
        "pom.library.todayAdded": "+{n} shelved today",
        "pom.library.nextGoal": "{left} more to {name} ({target})",
        "pom.library.grandReached": "Grand Library · {n} books shelved",
        "pom.forest.grovePager": "Grove {grove} / {total} ({count} / {cap})",
        "pom.forest.prevGrove": "Previous grove",
        "pom.forest.nextGrove": "Next grove",
        "pom.forest.latestGrove": "Latest grove",
        "pom.library.jumpTop": "↑ 1F",
        "pom.library.jumpLatest": "↓ {floor}F",
        "pom.macro.forest.title": "Focus Forest · Park Panorama",
        "pom.macro.forest.tabMacro": "Macro Park",
        "pom.macro.forest.tabDetail": "Grove Hills",
        "pom.macro.forest.cedar": "Cedar Ridge",
        "pom.macro.forest.maple": "Red Maple Valley",
        "pom.macro.forest.ginkgo": "Ginkgo Plateau",
        "pom.macro.forest.sakura": "Blossom Walk",
        "pom.macro.species.cedar": "Cedar & Fir",
        "pom.macro.species.maple": "Red Maple",
        "pom.macro.species.ginkgo": "Golden Ginkgo",
        "pom.macro.species.sakura": "Cherry & Oak",
        "pom.macro.forest.regionMeta": "{count} trees · {groves} groves · Enter",
        "pom.macro.forest.enterRegion": "Zoom into this valley grove",
        "pom.macro.forest.cardTitle": "Forest Composition ({n})",
        "pom.macro.forest.treeUnit": "{n} trees",
        "pom.macro.forest.cardHint": "Click any valley pin to zoom into its 60-tree hillside and inspect individual sessions.",
        "pom.macro.forest.dockSummary": "{n} trees · {groves} groves · {hours}h focused",
        "pom.macro.lib.title": "Bichon Grand Library · Hall Map",
        "pom.macro.lib.tabMacro": "Hall Map",
        "pom.macro.lib.tabDetail": "Book Stacks",
        "pom.macro.lib.wing1": "East Wing",
        "pom.macro.lib.wing2": "West Wing",
        "pom.macro.lib.wing3": "South Wing",
        "pom.macro.lib.wingMeta": "{count} books ({pct}%) · Open stacks",
        "pom.macro.lib.enterWing": "Open stacks filtered to this wing",
        "pom.macro.lib.domeTitle": "Atrium Archive · Latest",
        "pom.macro.lib.domeMeta": "{n} books · {floors} shelves",
        "pom.macro.lib.domeTip": "Jump to the latest shelf",
        "pom.macro.lib.elevatorTitle": "Shelf Elevator ({floors}F)",
        "pom.macro.lib.jumpLabel": "Go to floor",
        "pom.macro.lib.jumpGo": "Jump to selected floor",
        "pom.macro.lib.cardHint": "Virtualized shelf rendering keeps browsing smooth even across tens of thousands of floors.",
        "pom.macro.lib.dockSummary": "{n} books · {floors} floors · {hours}h focused",
        "pom.macro.forest.allRegions": "All Groves",
        "pom.macro.forest.regionEmpty": "{name} is waiting for its first tree — finish a focus session to plant here",
      },
    };

    /** 宿主 locale 服务；apply 时注入。 */
    let localeApi = null;
    /** 宿主 Client Context，仅用于「打开待办面板」这类导航。 */
    let clientCtx = null;
    /** 宿主 bind 出来的翻译函数；缺失时用本地表兜底。 */
    let boundTranslate = null;
    /** 预览页强制语言（"zh" | "en"），只在初始化时读一次。 */
    let previewLocale = null;

    function interpolate(template, vars) {
      if (!vars) return String(template);
      return String(template).replace(/\{(\w+)\}/g, (whole, key) =>
        Object.prototype.hasOwnProperty.call(vars, key) ? String(vars[key]) : whole,
      );
    }

    /** 当前界面语言：预览强制 > 宿主 locale > navigator > 中文。 */
    function activeLocale() {
      if (previewLocale) return previewLocale;
      try {
        const snapshot = localeApi && localeApi.getSnapshot ? localeApi.getSnapshot() : null;
        const tag = snapshot && typeof snapshot.active === "string" ? snapshot.active : "";
        if (tag) return tag.toLowerCase().startsWith("zh") ? "zh" : "en";
      } catch {
        /* 宿主 locale 服务形态变化时忽略 */
      }
      const nav =
        typeof navigator !== "undefined" && typeof navigator.language === "string"
          ? navigator.language
          : "zh";
      return nav.toLowerCase().startsWith("en") ? "en" : "zh";
    }

    /** 取一条文案；宿主 bind 的结果为空或等于键名时回落到本地表。 */
    function t(key, vars) {
      let text;
      if (boundTranslate) {
        try {
          text = boundTranslate(key, vars);
        } catch {
          text = undefined;
        }
      }
      if (typeof text !== "string" || text === "" || text === key) {
        const dict = DICT[activeLocale()] || DICT.zh;
        text = dict[key] != null ? dict[key] : DICT.zh[key] != null ? DICT.zh[key] : key;
        text = interpolate(text, vars);
      }
      return text;
    }

    /* ============================ 日期工具 ============================ */

    const MS_DAY = 86400000;
    const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
    const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

    function pad2(value) {
      return String(value).padStart(2, "0");
    }

    /** epoch-ms → 本地日期字符串（YYYY-MM-DD）。 */
    function localDate(ms) {
      const date = new Date(typeof ms === "number" ? ms : Date.now());
      return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
    }

    function isValidDate(value) {
      if (typeof value !== "string" || !DATE_RE.test(value)) return false;
      const [, y, m, d] = value.match(DATE_RE);
      const date = new Date(Number(y), Number(m) - 1, Number(d));
      return date.getFullYear() === Number(y) && date.getMonth() === Number(m) - 1 && date.getDate() === Number(d);
    }

    function isValidTime(value) {
      return typeof value === "string" && TIME_RE.test(value);
    }

    /** 日期字符串 → UTC 零点毫秒（只做日期算术，不受时区影响）。 */
    function dateToMs(date) {
      const [, y, m, d] = date.match(DATE_RE);
      return Date.UTC(Number(y), Number(m) - 1, Number(d));
    }

    function msToDate(ms) {
      const date = new Date(ms);
      return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
    }

    function addDays(date, days) {
      return msToDate(dateToMs(date) + days * MS_DAY);
    }

    function addMonths(date, months) {
      const [, y, m, d] = date.match(DATE_RE);
      const year = Number(y);
      const month = Number(m) - 1 + months;
      const targetYear = year + Math.floor(month / 12);
      const targetMonth = ((month % 12) + 12) % 12;
      const lastDay = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
      return `${targetYear}-${pad2(targetMonth + 1)}-${pad2(Math.min(Number(d), lastDay))}`;
    }

    /** 0 = 周日 … 6 = 周六。 */
    function weekdayOf(date) {
      return new Date(dateToMs(date)).getUTCDay();
    }

    function diffDays(from, to) {
      return Math.round((dateToMs(to) - dateToMs(from)) / MS_DAY);
    }

    /** 周一为一周开始。 */
    function startOfWeek(date) {
      const weekday = weekdayOf(date);
      return addDays(date, -((weekday + 6) % 7));
    }

    function daysInMonth(year, month /* 1..12 */) {
      return new Date(Date.UTC(year, month, 0)).getUTCDate();
    }

    function monthKeyOf(date) {
      return typeof date === "string" && DATE_RE.test(date) ? date.slice(0, 7) : localDate().slice(0, 7);
    }

    function shiftMonth(monthKey, delta) {
      const [y, m] = monthKey.split("-").map(Number);
      const index = y * 12 + (m - 1) + delta;
      return `${Math.floor(index / 12)}-${pad2((index % 12) + 1)}`;
    }

    function formatMonthYear(monthKey) {
      const [y, m] = monthKey.split("-").map(Number);
      return t("cal.month", { year: y, month: t(`date.monthShort.${m}`) });
    }

    /** 日期标签：今天/明天/昨天/周几/月日（跨年份带年份）。 */
    function formatDue(date, today) {
      if (!isValidDate(date)) return "";
      const base = isValidDate(today) ? today : localDate();
      const delta = diffDays(base, date);
      if (delta === 0) return t("date.today");
      if (delta === 1) return t("date.tomorrow");
      if (delta === -1) return t("date.yesterday");
      const [, , month, day] = date.match(DATE_RE);
      const sameYear = date.slice(0, 4) === base.slice(0, 4);
      if (!sameYear) {
        return t("date.yearMonthDay", {
          year: date.slice(0, 4),
          month: t(`date.monthShort.${Number(month)}`),
          day: Number(day),
        });
      }
      if (delta > 1 && delta < 7) {
        return t("date.monthDayWeekday", {
          month: t(`date.monthShort.${Number(month)}`),
          day: Number(day),
          weekday: t(`weekday.short.${weekdayOf(date)}`),
        });
      }
      return t("date.monthDay", { month: t(`date.monthShort.${Number(month)}`), day: Number(day) });
    }

    function formatDateTime(due, today) {
      if (!due || !due.date) return "";
      const label = formatDue(due.date, today);
      return due.time ? `${label} ${due.time}` : label;
    }

    function dueSortValue(due) {
      if (!due || !due.date) return Number.MAX_SAFE_INTEGER;
      return dateToMs(due.date) + (due.time ? Number(due.time.slice(0, 2)) * 3600000 + Number(due.time.slice(3)) * 60000 : 0);
    }

    function isOverdue(due, today) {
      if (!due || !due.date || !isValidDate(due.date)) return false;
      if (due.date < today) return true;
      if (due.date > today) return false;
      if (!due.time) return false;
      const now = new Date();
      return `${pad2(now.getHours())}:${pad2(now.getMinutes())}` > due.time;
    }

    /* ============================ 快速添加解析 ============================ */

    /**
     * 自然语言解析的词汇表。`# 解析词汇：仅用于输入解析，不是界面文案。`
     * 这里的中文词是用户输入的关键词，不属于界面文案。
     */
    const PARSE_WORDS = {
      today: ["今天", "今日", "today"],
      tomorrow: ["明天", "明日", "tomorrow"],
      dayAfter: ["后天"],
      yesterday: ["昨天", "yesterday"],
      weekdays: {
        0: ["周日", "周天", "星期日", "星期天", "sun", "sunday"],
        1: ["周一", "星期一", "mon", "monday"],
        2: ["周二", "星期二", "tue", "tuesday"],
        3: ["周三", "星期三", "wed", "wednesday"],
        4: ["周四", "星期四", "thu", "thursday"],
        5: ["周五", "星期五", "fri", "friday"],
        6: ["周六", "星期六", "sat", "saturday"],
      },
      recurrence: {
        daily: ["~daily", "每天", "每日", "天天"],
        weekday: ["~weekday", "~weekdays", "每个工作日", "工作日"],
        weekly: ["~weekly", "每周"],
        monthly: ["~monthly", "每月"],
        yearly: ["~yearly", "~year", "每年"],
      },
      priority: ["!p0", "!p1", "!p2", "!p3", "!p4", "!0", "!1", "!2", "!3", "!4", "!high", "!medium", "!low"],
      label: ["#"],
      project: ["#"],
    };

    /** 中文星期字 → 0..6（周日=0）。 */
    const CN_WEEKDAY = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 0, 天: 0 };
    const CN_NUM = { 一: 1, 二: 2, 三: 3, 四: 4 };

    function parseWeekdayRun(chars) {
      const days = [];
      for (const ch of chars) {
        if (ch in CN_WEEKDAY) {
          const day = CN_WEEKDAY[ch];
          if (!days.includes(day)) days.push(day);
        }
      }
      days.sort((a, b) => a - b);
      return days;
    }

    /**
     * 结构化重复规则（长匹配优先）：每月最后一个周X / 每月第N个周X / 每月最后一天 /
     * 每周多选 / 周一/三/五。命中即返回 `{ recurrence, text }`，否则 null。
     */
    function extractStructuredRecurrence(text) {
      const rules = [
        [/每月最后一个(?:周|星期|礼拜)([一二三四五六日天])/u, (m) => ({ freq: "monthly", interval: 1, monthMode: "nthWeekday", nth: -1, weekday: CN_WEEKDAY[m[1]] })],
        [/每月第([一二三四])个(?:周|星期|礼拜)([一二三四五六日天])/u, (m) => ({ freq: "monthly", interval: 1, monthMode: "nthWeekday", nth: CN_NUM[m[1]], weekday: CN_WEEKDAY[m[2]] })],
        [/每月最后一天/u, () => ({ freq: "monthly", interval: 1, monthMode: "lastDay" })],
        [/每周((?:[一二三四五六日天][、,，/和]?)+)/u, (m) => {
          const days = parseWeekdayRun(m[1]);
          return days.length ? { freq: "weekly", interval: 1, weekdays: days } : null;
        }],
        [/周([一二三四五六日天](?:[、,，/][一二三四五六日天])+)/u, (m) => {
          const days = parseWeekdayRun(m[1]);
          return days.length >= 2 ? { freq: "weekly", interval: 1, weekdays: days } : null;
        }],
      ];
      for (const [re, build] of rules) {
        const match = re.exec(text);
        if (!match) continue;
        const recurrence = build(match);
        if (!recurrence) continue;
        return { recurrence, text: text.replace(match[0], " ") };
      }
      return null;
    }

    /** 从文本里摘一个词，返回 [命中的词, 去掉后的文本]。 */
    function takeWord(text, word) {
      const index = text.toLowerCase().indexOf(word.toLowerCase());
      if (index < 0) return [null, text];
      return [text.slice(index, index + word.length), `${text.slice(0, index)} ${text.slice(index + word.length)}`];
    }

    function normalizeTime(label, hour, minute) {
      let hh = hour;
      const marker = (label || "").toLowerCase();
      const isPm = marker === "pm" || marker === "下午" || marker === "晚上" || marker === "傍晚" || marker === "傍晚";
      const isNoon = marker === "中午";
      if (marker === "pm") {
        if (hh < 12) hh += 12;
      } else if (isPm) {
        if (hh < 12) hh += 12;
      } else if (marker === "am") {
        if (hh === 12) hh = 0;
      } else if (marker === "凌晨" || marker === "早上" || marker === "上午") {
        if (hh === 12) hh = 0;
      } else if (isNoon) {
        hh = 12;
      }
      if (hh > 23) hh = 0;
      return `${pad2(hh)}:${pad2(minute || 0)}`;
    }

    function nextWeekday(today, weekday, nextWeek) {
      const start = nextWeek ? addDays(startOfWeek(today), 7) : today;
      const base = weekdayOf(start);
      let delta = (weekday - base + 7) % 7;
      if (delta === 0 && !nextWeek) delta = 7;
      return addDays(start, delta);
    }

    /**
     * 解析快速添加输入。
     * `明天 15:00 写周报 #工作 !p1 ~weekly` → { title: "写周报", due: {date,time}, project: "工作", priority: 1, recurrence: {freq:"weekly",interval:1} }
     * 无法识别的部分原样留在标题里；只给时刻不给日期时默认今天。
     */
    function parseQuickAdd(input, options) {
      const opts = options || {};
      const today = isValidDate(opts.today) ? opts.today : localDate();
      const original = String(input == null ? "" : input);
      let text = ` ${original} `;
      let dueTime = null;
      let dueDate = null;
      let priority = null;
      let recurrence = null;
      const projectTokens = [];
      const labelTokens = [];

      // 1) 优先级：!p0 / !p1 / !1 / !high
      const priorityMatch = text.match(/(?:^|\s)!(?:p|P)?([0-4])(?=\s|$)/);
      if (priorityMatch) {
        priority = Number(priorityMatch[1]);
        text = text.replace(priorityMatch[0], " ");
      } else {
        const named = [
          [/!high/i, 1],
          [/!medium/i, 2],
          [/!low/i, 4],
        ];
        for (const [re, value] of named) {
          const match = text.match(re);
          if (match) {
            priority = value;
            text = text.replace(match[0], " ");
            break;
          }
        }
      }

      // 2) 重复：结构化写法优先（每周多选 / 每月模式 / 每年），再退回简单关键词
      const structured = extractStructuredRecurrence(text);
      if (structured) {
        recurrence = structured.recurrence;
        text = structured.text;
      }
      for (const [freq, words] of Object.entries(PARSE_WORDS.recurrence)) {
        for (const word of words) {
          const flags = word.startsWith("~") ? "" : "i";
          const matched = new RegExp(`(?:^|\\s)${word.replace(/[~]/g, "\\~")}(?=\\s|$)`, flags).exec(text);
          if (!matched) continue;
          if (!recurrence) recurrence = { freq, interval: 1 };
          text = text.replace(matched[0], " ");
        }
      }

      // 3) 时间：HH:mm / 3pm / 3:30pm / 下午 3 点 / 15 点
      const timePatterns = [
        /(?:^|\s)(\d{1,2}):(\d{2})\s?(am|pm|AM|PM)?(?=\s|$)/,
        /(?:^|\s)(\d{1,2})\s?(am|pm|AM|PM)(?=\s|$)/,
        /(?:^|\s)(凌晨|早上|上午|中午|下午|晚上)?\s?(\d{1,2})\s?[点时](?:\s?(\d{1,2})\s?分)?/,
      ];
      for (const pattern of timePatterns) {
        const match = text.match(pattern);
        if (!match) continue;
        if (pattern === timePatterns[0]) {
          dueTime = normalizeTime(match[3], Number(match[1]), Number(match[2]));
        } else if (pattern === timePatterns[1]) {
          dueTime = normalizeTime(match[2], Number(match[1]), 0);
        } else {
          dueTime = normalizeTime(match[1], Number(match[2]), match[3] ? Number(match[3]) : 0);
        }
        text = text.replace(match[0], " ");
        break;
      }

      // 4) 日期：今天 / 明天 / 后天 / 周五 / 下周一 / 2026-11-12 / 11月12日 / 11/12
      const useDate = (candidate) => {
        if (!dueDate && isValidDate(candidate)) dueDate = candidate;
      };
      const consume = (regex, resolve) => {
        const match = regex.exec(text);
        if (!match) return;
        useDate(resolve(match));
        text = text.replace(match[0], " ");
      };
      consume(/(?:^|\s)(\d{4})-(\d{1,2})-(\d{1,2})(?=\s|$)/, (match) =>
        `${match[1]}-${pad2(match[2])}-${pad2(match[3])}`,
      );
      consume(/(?:^|\s)(?:(\d{4})\s?年\s?)?(\d{1,2})\s?月\s?(\d{1,2})\s?[日号]/, (match) => {
        const year = match[1] ? Number(match[1]) : Number(today.slice(0, 4));
        const candidate = `${year}-${pad2(match[2])}-${pad2(match[3])}`;
        if (!match[1] && candidate < today) return addMonths(candidate, 12);
        return candidate;
      });
      consume(/(?:^|\s)(\d{1,2})\/(\d{1,2})(?=\s|$)/, (match) =>
        `${today.slice(0, 4)}-${pad2(match[1])}-${pad2(match[2])}`,
      );
      consume(/(?:^|\s)(下个?月)?\s?(\d{1,2})\s?号/, (match) => {
        const offset = match[1] ? 1 : 0;
        const day = Number(match[2]);
        if (day < 1 || day > 31) return "";
        let year = Number(today.slice(0, 4));
        let month = Number(today.slice(5, 7)) + offset;
        year += Math.floor((month - 1) / 12);
        month = ((month - 1) % 12 + 12) % 12 + 1;
        const candidate = `${year}-${pad2(month)}-${pad2(Math.min(day, daysInMonth(year, month)))}`;
        return offset === 0 && candidate < today ? addMonths(candidate, 1) : candidate;
      });

      const keywordGroups = [
        [PARSE_WORDS.today, () => today],
        [PARSE_WORDS.tomorrow, () => addDays(today, 1)],
        [PARSE_WORDS.dayAfter, () => addDays(today, 2)],
        [PARSE_WORDS.yesterday, () => addDays(today, -1)],
      ];
      keywordGroups.forEach(([words, resolve]) => {
        for (const word of words) {
          const [hit, rest] = takeWord(text, word);
          if (!hit) continue;
          useDate(resolve());
          text = rest;
          break;
        }
      });

      const WEEKDAYS = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 0, 天: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6, sun: 0 };
      consume(/(?:^|\s)(下周|下星期|next\s+week)\s?([一二三四五六日天]|mon|tue|wed|thu|fri|sat|sun)/i, (match) =>
        nextWeekday(today, WEEKDAYS[match[2].toLowerCase()], true),
      );
      consume(/(?:^|\s)(?:周|星期|礼拜)([一二三四五六日天])(?=\s|$)/, (match) =>
        nextWeekday(today, WEEKDAYS[match[1]], false),
      );
      consume(/(?:^|\s)next\s+(mon|tue|wed|thu|fri|sat|sun)(?:day)?(?=\s|$)/i, (match) =>
        nextWeekday(today, WEEKDAYS[match[1].toLowerCase()], true),
      );
      consume(/(?:^|\s)(mon|tue|wed|thu|fri|sat|sun)(?:day)?(?=\s|$)/i, (match) =>
        nextWeekday(today, WEEKDAYS[match[1].toLowerCase()], false),
      );

      // 5) 标签与项目：#项目（第一个）与 @标签
      const knownProjects = Array.isArray(opts.projects) ? opts.projects.filter(Boolean) : [];
      let projectToken = null;
      const hashMatches = [...text.matchAll(/(?:^|\s)([#@])([^\s#@]+)/g)];
      for (const match of hashMatches) {
        const value = match[2];
        const known = knownProjects.find((name) => name.toLowerCase() === value.toLowerCase());
        if (match[1] === "#" && !projectToken) projectToken = known || value;
        else labelTokens.push(value);
        text = text.replace(match[0], " ");
      }
      if (!projectToken && opts.project) projectToken = opts.project;

      const labels = [...new Set(labelTokens.map((label) => label.trim()).filter(Boolean))].slice(0, 10);
      const title = text.replace(/\s+/g, " ").trim();
      if (dueTime && !dueDate) dueDate = today;
      if (recurrence && !dueDate) dueDate = today;

      return {
        title,
        due: dueDate ? { date: dueDate, time: dueTime } : null,
        priority,
        project: projectToken,
        labels,
        recurrence,
      };
    }

    /* ============================ 番茄钟状态机 ============================ */

    const FUN_WIDGETS = ["terrarium", "buddy", "none"];
    const COMPANION_FLOATS = ["smart", "always", "off"];

    function resolveFunWidget(value) {
      return FUN_WIDGETS.includes(value) ? value : "terrarium";
    }

    function resolveCompanionFloat(value) {
      return COMPANION_FLOATS.includes(value) ? value : "smart";
    }

    const DEFAULT_SETTINGS = {
      focusMinutes: 25,
      shortBreakMinutes: 5,
      longBreakMinutes: 15,
      longBreakEvery: 4,
      autoStartNext: false,
      // 结束提示音默认开启（宿主存储里同名字段为准）
      sound: true,
      // 任务完成音效默认开启
      completeSound: true,
      // 专注倒计时的嘀嗒声，默认开启
      tickSound: true,
      dailyGoal: 8,
      theme: "studio-vivid",
      funWidget: "terrarium",
      companionFloat: "smart",
    };

    const MODE_KEYS = { focus: "pom.mode.focus", short: "pom.mode.short", long: "pom.mode.long" };

    function normalizedSettings(settings) {
      const merged = { ...DEFAULT_SETTINGS, ...(settings || {}) };
      const clamp = (value, min, max, fallback) => {
        const number = Number(value);
        if (!Number.isFinite(number)) return fallback;
        return Math.min(max, Math.max(min, Math.round(number)));
      };
      return {
        focusMinutes: clamp(merged.focusMinutes, 1, 180, 25),
        shortBreakMinutes: clamp(merged.shortBreakMinutes, 1, 60, 5),
        longBreakMinutes: clamp(merged.longBreakMinutes, 1, 120, 15),
        longBreakEvery: clamp(merged.longBreakEvery, 2, 12, 4),
        autoStartNext: Boolean(merged.autoStartNext),
        sound: merged.sound === true,
        completeSound: merged.completeSound === true,
        tickSound: merged.tickSound === true,
        dailyGoal: clamp(merged.dailyGoal, 1, 40, 8),
        theme: typeof merged.theme === "string" ? merged.theme : "studio-vivid",
        funWidget: resolveFunWidget(merged.funWidget),
        companionFloat: resolveCompanionFloat(merged.companionFloat),
      };
    }

    function modeMinutes(mode, settings) {
      const resolved = normalizedSettings(settings);
      if (mode === "short") return resolved.shortBreakMinutes;
      if (mode === "long") return resolved.longBreakMinutes;
      return resolved.focusMinutes;
    }

    /** 任务级专注时长（1–180 分钟）；不合法或为空时返回 null，表示跟随全局设置。 */
    function taskFocusMinutes(task) {
      const n = Number(task && task.focusMinutes);
      return Number.isInteger(n) && n >= 1 && n <= 180 ? n : null;
    }

    /** 一轮番茄的计划分钟数：任务级覆盖优先，否则取该模式的设置值。 */
    function roundMinutesOf(state, settings) {
      if (state.mode === "focus" && state.focusMinutes) return state.focusMinutes;
      return Math.max(1, Math.round(modeMinutes(state.mode, settings)));
    }

    function freshPomodoro(settings) {
      return {
        mode: "focus",
        endsAt: null,
        remainingMs: modeMinutes("focus", settings) * 60000,
        running: false,
        taskId: null,
        cycle: 0,
        // 本段专注的实际累计毫秒（暂停不计时）；放弃/跳过时用于记中断会话。
        focusElapsedMs: 0,
        focusStartedAt: null,
        /** 本轮的分钟数覆盖（任务级时长）；null 表示跟随设置。 */
        focusMinutes: null,
      };
    }

    /** 读 localStorage 的状态；字段不合法时退回初始状态。 */
    function normalizePomodoro(raw, settings) {
      const base = freshPomodoro(settings);
      if (!raw || typeof raw !== "object") return base;
      const mode = raw.mode === "short" || raw.mode === "long" ? raw.mode : "focus";
      const override = Number(raw.focusMinutes);
      const minutes = Number.isInteger(override) && override >= 1 && override <= 180 ? override : null;
      const full = (mode === "focus" && minutes ? minutes : modeMinutes(mode, settings)) * 60000;
      const remaining = Number(raw.remainingMs);
      const endsAt = Number(raw.endsAt);
      const running = Boolean(raw.running) && Number.isFinite(endsAt) && endsAt > 0;
      const focusElapsedMs = Number(raw.focusElapsedMs);
      return {
        mode,
        endsAt: running ? endsAt : null,
        remainingMs: Number.isFinite(remaining) ? Math.max(0, Math.min(remaining, full)) : full,
        running,
        taskId: typeof raw.taskId === "string" && raw.taskId ? raw.taskId : null,
        cycle: Number.isFinite(Number(raw.cycle)) ? Math.max(0, Math.floor(Number(raw.cycle))) : 0,
        focusElapsedMs: mode === "focus" && Number.isFinite(focusElapsedMs) ? Math.max(0, focusElapsedMs) : 0,
        focusStartedAt: running && mode === "focus" && Number.isFinite(Number(raw.focusStartedAt)) ? Number(raw.focusStartedAt) : null,
        focusMinutes: mode === "focus" ? minutes : null,
      };
    }

    const POMO_INITIAL = { type: "load" };

    /**
     * 番茄钟 reducer（纯函数）。
     * 动作：load / start / pause / resume / toggle / tick / skip / abandon /
     *       setMode / bind / configure。
     * tick 到点只做状态切换，不碰副作用。
     */
    function pomodoroReducer(state, action) {
      const settings = action && action.settings;
      const now = action && Number.isFinite(action.now) ? action.now : Date.now();
      const fullMs = modeMinutes(state.mode, settings) * 60000;
      switch (action && action.type) {
        case "load":
          return normalizePomodoro(action.alarm, settings);
        case "start":
        case "resume": {
          if (state.running) return state;
          // 任务级时长：只有显式传入时覆盖本轮满值，其它情形沿用既有剩余量。
          const requested = Number(action.minutes);
          const override =
            state.mode === "focus" && Number.isInteger(requested) && requested >= 1 && requested <= 180
              ? requested
              : null;
          const capacity = override ? override * 60000 : fullMs;
          const remaining = override ? capacity : state.remainingMs > 0 ? Math.min(state.remainingMs, capacity) : capacity;
          return {
            ...state,
            running: true,
            remainingMs: remaining,
            endsAt: now + remaining,
            focusElapsedMs: state.mode === "focus" ? state.focusElapsedMs ?? 0 : 0,
            focusStartedAt: state.mode === "focus" ? now : null,
            focusMinutes: override ?? state.focusMinutes,
          };
        }
        case "pause": {
          if (!state.running) return state;
          const remaining = Math.max(0, state.endsAt - now);
          const focusDelta = state.mode === "focus" ? now - state.focusStartedAt : 0;
          return {
            ...state,
            running: false,
            endsAt: null,
            remainingMs: remaining,
            focusElapsedMs: (state.mode === "focus" ? state.focusElapsedMs ?? 0 : 0) + Math.max(0, focusDelta),
            focusStartedAt: null,
          };
        }
        case "toggle":
          return state.running
            ? pomodoroReducer(state, { type: "pause", now, settings })
            : pomodoroReducer(state, { type: "start", now, settings });
        case "tick": {
          if (!state.running) return state;
          const remaining = Math.max(0, state.endsAt - now);
          if (remaining > 0) return { ...state, remainingMs: remaining };
          const nextMode = state.mode === "focus" ? "break" : "focus";
          const cycle = state.mode === "focus" ? state.cycle + 1 : state.cycle;
          const mode =
            nextMode === "break"
              ? cycle % normalizedSettings(settings).longBreakEvery === 0
                ? "long"
                : "short"
              : "focus";
          const duration = modeMinutes(mode, settings) * 60000;
          const autoStart = Boolean(normalizedSettings(settings).autoStartNext);
          return {
            ...state,
            mode,
            cycle,
            running: autoStart,
            endsAt: autoStart ? now + duration : null,
            remainingMs: duration,
            // 到点切换后本段专注已收尾（完整或由引擎记中断），记账清零。
            focusElapsedMs: 0,
            focusStartedAt: autoStart && mode === "focus" ? now : null,
            // 新一轮回到全局设置，任务级覆盖只作用于它启动的那一轮。
            focusMinutes: null,
          };
        }
        case "skip": {
          const cycle = state.mode === "focus" ? state.cycle + 1 : state.cycle;
          const mode =
            state.mode === "focus"
              ? cycle % normalizedSettings(settings).longBreakEvery === 0
                ? "long"
                : "short"
              : "focus";
          const duration = modeMinutes(mode, settings) * 60000;
          return {
            ...state,
            mode,
            cycle,
            running: false,
            endsAt: null,
            remainingMs: duration,
            focusElapsedMs: 0,
            focusStartedAt: null,
            focusMinutes: null,
          };
        }
        case "abandon":
          return {
            ...state,
            mode: "focus",
            running: false,
            endsAt: null,
            remainingMs: modeMinutes("focus", settings) * 60000,
            focusElapsedMs: 0,
            focusStartedAt: null,
            focusMinutes: null,
          };
        case "setMode": {
          const mode = action.mode === "short" || action.mode === "long" ? action.mode : "focus";
          return {
            ...state,
            mode,
            running: false,
            endsAt: null,
            remainingMs: modeMinutes(mode, settings) * 60000,
            focusElapsedMs: 0,
            focusStartedAt: null,
            focusMinutes: null,
          };
        }
        case "bind":
          return { ...state, taskId: typeof action.taskId === "string" && action.taskId ? action.taskId : null };
        case "configure": {
          // 带任务级覆盖的本轮不受全局时长影响。
          if (state.mode === "focus" && state.focusMinutes) return state;
          const nextFull = modeMinutes(state.mode, settings) * 60000;
          const prevFull = modeMinutes(state.mode, action.previousSettings || settings) * 60000;
          if (state.running) return state;
          // 空闲（未开始 / 已到点）立即按新满值刷新；暂停中只按新上限收紧，不改进度。
          const untouched = state.remainingMs >= prevFull - 500 || state.remainingMs <= 0;
          const remainingMs = untouched ? nextFull : Math.min(state.remainingMs, nextFull);
          // 配置没有真正改变剩余量时保持同一状态引用，避免订阅者被无谓唤醒。
          if (remainingMs === state.remainingMs) return state;
          return { ...state, remainingMs };
        }
        default:
          return state;
      }
    }

    function pomodoroRemaining(state, now) {
      if (state.running && Number.isFinite(state.endsAt)) return Math.max(0, state.endsAt - now);
      return Math.max(0, state.remainingMs);
    }

    function pomodoroFinished(state, now) {
      return Boolean(state.running) && Number.isFinite(state.endsAt) && now >= state.endsAt;
    }

    function formatClock(ms) {
      const total = Math.max(0, Math.ceil(ms / 1000));
      const minutes = Math.floor(total / 60);
      return `${pad2(minutes)}:${pad2(total % 60)}`;
    }

    /* ============================ 提示音与通知 ============================ */

    let audioContext = null;

    function getAudioContext() {
      const Ctor = typeof window !== "undefined" && (window.AudioContext || window.webkitAudioContext);
      if (!Ctor) return null;
      if (!audioContext) audioContext = new Ctor();
      return audioContext;
    }

    /** 在勾选任务的同步用户手势内唤醒，供成功后的完成音复用。 */
    function primeAudio() {
      try {
        const ctx = getAudioContext();
        if (ctx && ctx.state === "suspended" && typeof ctx.resume === "function") ctx.resume();
      } catch {
        /* 浏览器策略不支持时安静降级 */
      }
    }

    /** 完成提示：单声「叮」，三角波带一点金属感，快速起音后指数衰减。 */
    function playDing(peak) {
      try {
        const ctx = getAudioContext();
        if (!ctx) return;
        if (ctx.state === "suspended" && typeof ctx.resume === "function") ctx.resume();
        const now = ctx.currentTime;
        const oscillator = ctx.createOscillator();
        const gain = ctx.createGain();
        oscillator.type = "triangle";
        oscillator.frequency.value = 1046.5;
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(peak, now + 0.006);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.65);
        oscillator.connect(gain);
        gain.connect(ctx.destination);
        oscillator.start(now);
        oscillator.stop(now + 0.7);
      } catch {
        /* 音频被浏览器策略拦住时静默失败 */
      }
    }

    /** 番茄钟结束：一声「叮」，不再走三音上行。 */
    function playChime() {
      playDing(0.13);
    }

    /** 任务完成：同一句「叮」，比结束提示稍轻。 */
    function playCompletionChime() {
      playDing(0.1);
    }

    /** 嘀嗒声的噪声底稿：一次生成，之后每秒复用。 */
    let tickNoise = null;
    let tickPolarity = 0;

    function tickNoiseBuffer(ctx) {
      if (tickNoise && tickNoise.sampleRate === ctx.sampleRate) return tickNoise;
      const frames = Math.max(1, Math.floor(ctx.sampleRate * 0.06));
      tickNoise = ctx.createBuffer(1, frames, ctx.sampleRate);
      const data = tickNoise.getChannelData(0);
      for (let i = 0; i < frames; i += 1) {
        const decay = Math.pow(1 - i / frames, 7);
        data[i] = (Math.random() * 2 - 1) * decay;
      }
      return tickNoise;
    }

    /**
     * 机械表的一句「嘀」或「嗒」：噪声脉冲 + 带通滤波 + 快速衰减。
     * 奇数声 3.2kHz、偶数声 2.4kHz；峰值约为完成「叮」的一半。
     */
    function playTick(delay) {
      try {
        const ctx = getAudioContext();
        if (!ctx) return;
        if (ctx.state === "suspended" && typeof ctx.resume === "function") ctx.resume();
        const offset = Number.isFinite(delay) ? Math.max(0, delay) : 0;
        const at = ctx.currentTime + offset + 0.005;
        const source = ctx.createBufferSource();
        source.buffer = tickNoiseBuffer(ctx);
        const filter = ctx.createBiquadFilter();
        filter.type = "bandpass";
        filter.frequency.value = tickPolarity === 0 ? 3200 : 2400;
        filter.Q.value = 1.4;
        const gain = ctx.createGain();
        const peak = tickPolarity === 0 ? 0.25 : 0.21;
        tickPolarity = tickPolarity === 0 ? 1 : 0;
        gain.gain.setValueAtTime(0.0001, at);
        gain.gain.exponentialRampToValueAtTime(peak, at + 0.006);
        gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.05);
        source.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);
        source.start(at);
        source.stop(at + 0.06);
      } catch {
        /* 音频被浏览器策略拦住时静默失败 */
      }
    }

    /** 设置里的「试听」：三声 tick / tock，不启动番茄也能判断音量。 */
    function playTickPreview() {
      playTick(0);
      playTick(0.4);
      playTick(0.8);
    }

    function canNotify() {
      return typeof window !== "undefined" && typeof window.Notification === "function";
    }

    /** 只有用户点了开始才请求权限，不在页面加载时弹。 */
    function requestNotifyPermission() {
      try {
        if (canNotify() && window.Notification.permission === "default") {
          window.Notification.requestPermission().catch(() => {});
        }
      } catch {
        /* 忽略权限请求失败 */
      }
    }

    function sendNotification(title, body) {
      try {
        if (canNotify() && window.Notification.permission === "granted") {
          new window.Notification(title, { body, tag: `${NS}-pomodoro` });
        }
      } catch {
        /* 系统通知失败不影响页内提示 */
      }
    }

    /**
     * 番茄结束的提醒优先交给通知中心（@polunzh/dsh-task-notifier）。
     * 只认 `window.dshNotifications.post(entry)` 这条零依赖约定，不 import 那个插件；
     * 没装通知中心时返回 false，由 completeSession 走原来的本地提示。
     *
     * 已知边界（本次不改，留给以后）：
     *  - 通知中心对 plugin 来源目前统一响提示音，dsh-todo 的「提示音」开关接入后只影响兜底路径；
     *    要完全对齐需要通知中心支持 per-entry quiet/silent。
     *  - 系统/浏览器通知由通知中心统一弹出，dsh-todo 不再自己弹，避免双通知。
     */
    function publishPomodoroNotice(entry) {
      const hub = typeof window !== "undefined" ? window.dshNotifications : null;
      if (!hub || typeof hub.post !== "function") return false;
      try {
        const result = hub.post(entry);
        // post 可能是异步的，异步失败同样不能冒泡成未处理异常。
        if (result && typeof result.catch === "function") result.catch(() => {});
      } catch {
        // 通知中心自己出错时退回本地提醒，别让这一轮彻底没提醒。
        return false;
      }
      return true;
    }

    /* ============================ 番茄钟引擎 ============================ */

    /**
     * 番茄钟不绑在组件上：切视图、收起面板都继续走，刷新后按 endsAt 续算。
     * retain/release 让 apply() 与页面各持有一份，全部释放才停表。
     */
    function createPomodoroEngine() {
      let state = freshPomodoro(DEFAULT_SETTINGS);
      let hydrated = false;
      let timer = null;
      let retainCount = 0;
      const listeners = new Set();
      const settingsRef = { current: DEFAULT_SETTINGS };
      const tasksRef = { current: [] };
      let storageListener = null;

      function emit() {
        listeners.forEach((listener) => {
          try {
            listener(state);
          } catch {
            /* 单个订阅者出错不拖垮其他订阅者 */
          }
        });
      }

      function persist() {
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
        } catch {
          /* 隐私模式写不进去时只保留内存状态 */
        }
      }

      function readStorage() {
        try {
          const raw = localStorage.getItem(STORAGE_KEY);
          return raw ? JSON.parse(raw) : null;
        } catch {
          return null;
        }
      }

      function settingsSnapshot() {
        return normalizedSettings(settingsRef.current);
      }

      function setSettings(settings) {
        const previous = settingsRef.current;
        settingsRef.current = settings || DEFAULT_SETTINGS;
        dispatch({ type: "configure", previousSettings: previous }, { skipPersist: true });
      }

      /** 当前状态累计的实际专注毫秒（含运行中的增量）。 */
      function focusElapsedOf(current, now) {
        if (current.mode !== "focus") return current.focusElapsedMs ?? 0;
        const delta = current.running && current.focusStartedAt ? Math.max(0, now - current.focusStartedAt) : 0;
        return (current.focusElapsedMs ?? 0) + delta;
      }

      /**
       * 中断收尾：专注模式且已专注 ≥5 分钟时记一条 completed:false 会话。
       * 返回是否记录。分钟数四舍五入（≥5 分钟阈值用毫秒判定）。
       */
      function recordInterruptedFocus(current, now) {
        const elapsedMs = focusElapsedOf(current, now);
        if (current.mode !== "focus" || elapsedMs < 5 * 60 * 1000) return false;
        const minutes = Math.min(180, Math.round(elapsedMs / 60000));
        if (minutes < 1) return false;
        const settings = settingsSnapshot();
        const configured = roundMinutesOf(current, settings);
        const endedAt = now;
        const startedAt = endedAt - elapsedMs;
        if (dataStore) {
          dataStore
            .recordSession({
              taskId: current.taskId,
              startedAt,
              endedAt,
              minutes: Math.max(minutes, configured),
              actualMinutes: minutes,
              completed: false,
            })
            .catch(() => {});
        }
        return true;
      }

      /** 结束时记录一条会话，并给绑定任务 +1 番茄。休息到点不记录。 */
      function completeSession(finishedState, finishedAt) {
        const settings = settingsSnapshot();
        const isFocus = finishedState.mode === "focus";
        if (isFocus && dataStore) {
          const minutes = roundMinutesOf(finishedState, settings);
          const elapsedMs = focusElapsedOf(finishedState, finishedAt);
          const startedAt = finishedAt - elapsedMs;
          dataStore
            .recordSession({ taskId: finishedState.taskId, startedAt, endedAt: finishedAt, minutes, completed: true })
            .catch(() => {});
        }
        const title = isFocus ? t("pom.notifyTitleFocus") : t("pom.notifyTitleBreak");
        const body = isFocus ? t("pom.notifyBodyFocus") : t("pom.notifyBodyBreak");
        // 通知中心接走时，提示音与系统通知都由它统一发，这里不再重复弹。
        const handled = publishPomodoroNotice({
          id: `dsh-todo:pomodoro:${finishedState.endsAt}`,
          source: "plugin",
          sourceLabel: "dsh-todo",
          title,
          body,
          tone: isFocus ? "success" : "info",
        });
        if (handled === false) {
          if (settings.sound) playChime();
          sendNotification(title, body);
        }
        if (dataStore) {
          dataStore.toast(isFocus ? t("pom.finishedFocus") : t("pom.finishedBreak"));
        }
        return finishedState.taskId;
      }

      function dispatch(action, options) {
        const opts = options || {};
        if (!hydrated && action.type !== "load") {
          hydrated = true;
          state = normalizePomodoro(readStorage(), settingsSnapshot());
        }
        const previous = state;
        // 放弃 / 跳过发生在专注模式且已专注 ≥5 分钟时，先按实际分钟记一条中断会话。
        // 跳过休息 / 空闲放弃不产生任何记录。
        if (action && (action.type === "abandon" || action.type === "skip") && previous.mode === "focus") {
          recordInterruptedFocus(previous, Date.now());
        }
        const next = pomodoroReducer(state, { ...action, settings: settingsSnapshot() });
        if (next === previous) return previous;
        state = next;
        // 开始 / 继续发生在用户手势里，顺手唤醒音频，第一声嘀嗒才不会被自动播放策略拦住。
        if (!previous.running && next.running && next.mode === "focus") primeAudio();
        if (!opts.skipPersist) persist();
        ensureTimer();
        emit();
        return next;
      }

      function tick() {
        if (!state.running) return;
        const now = Date.now();
        if (pomodoroFinished(state, now)) {
          const finished = state;
          // 多标签页打开时，以最先写入 localStorage 的那个为准，避免重复记一次会话。
          const stored = readStorage();
          const someoneElseFinished =
            stored && typeof stored === "object" && stored.endsAt === finished.endsAt && stored.running === false;
          if (someoneElseFinished) {
            state = normalizePomodoro(stored, settingsSnapshot());
            emit();
            return;
          }
          completeSession(finished, now);
          dispatch({ type: "tick", now });
          return;
        }
        state = { ...state, remainingMs: Math.max(0, state.endsAt - now) };
        // 嘀嗒只跟专注倒计时；休息、暂停、到点都不响，关闭开关立即生效。
        if (settingsSnapshot().tickSound && state.mode === "focus") playTick();
        ensureTimer();
        emit();
      }

      function ensureTimer() {
        if (state.running && !timer) {
          timer = setInterval(tick, 1000);
        } else if (!state.running && timer) {
          clearInterval(timer);
          timer = null;
        }
      }

      function onStorage(event) {
        if (event && event.key !== STORAGE_KEY) return;
        state = normalizePomodoro(readStorage(), settingsSnapshot());
        ensureTimer();
        emit();
      }

      function retain() {
        retainCount += 1;
        if (retainCount === 1) {
          hydrated = true;
          state = normalizePomodoro(readStorage(), settingsSnapshot());
          if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
            storageListener = onStorage;
            window.addEventListener("storage", storageListener);
          }
          ensureTimer();
          emit();
        }
        return () => {
          retainCount = Math.max(0, retainCount - 1);
          if (retainCount === 0) {
            if (timer) clearInterval(timer);
            timer = null;
            if (storageListener) {
              window.removeEventListener("storage", storageListener);
              storageListener = null;
            }
          }
        };
      }

      return {
        get: () => state,
        settings: () => settingsSnapshot(),
        subscribe(listener) {
          listeners.add(listener);
          return () => listeners.delete(listener);
        },
        dispatch,
        retain,
        tick,
        setSettings,
        setTasks(tasks) {
          tasksRef.current = Array.isArray(tasks) ? tasks : [];
        },
        getTasks: () => tasksRef.current,
        remaining: (now) => pomodoroRemaining(state, typeof now === "number" ? now : Date.now()),
        hasTimer: () => timer !== null,
        listenerCount: () => listeners.size,
      };
    }

    /* ============================ API 与数据 store ============================ */

    class ApiError extends Error {
      constructor(code, message) {
        super(message || code);
        this.code = code || "unknown";
      }
    }

    function apiUrl(path) {
      const base = API.endsWith("/") ? API : `${API}/`;
      try {
        return new URL(`${base}${path}`, document.baseURI).toString();
      } catch {
        return `${base}${path}`;
      }
    }

    function apiErrorText(error) {
      const code = error && error.code ? String(error.code) : "unknown";
      const key = `error.${code}`;
      const dict = DICT[activeLocale()] || DICT.zh;
      if (dict[key] || DICT.zh[key]) return t(key);
      return error && error.message ? String(error.message) : t("error.unknown");
    }

    async function request(path, body) {
      const url = apiUrl(path);
      let response;
      try {
        response = await fetch(url, {
          method: body === undefined ? "GET" : "POST",
          headers: body === undefined ? undefined : { "content-type": "application/json" },
          body: body === undefined ? undefined : JSON.stringify(body),
          cache: "no-store",
          credentials: "same-origin",
        });
      } catch (cause) {
        throw new ApiError("network", cause && cause.message ? cause.message : "");
      }
      let payload = null;
      try {
        payload = await response.json();
      } catch {
        payload = null;
      }
      if (!payload || payload.ok !== true) {
        const code = payload && payload.error ? payload.error : response.ok ? "unknown" : `http-${response.status}`;
        throw new ApiError(code, payload && payload.message ? payload.message : `HTTP ${response.status}`);
      }
      return payload;
    }

    function sortTasks(tasks) {
      const priority = (task) => (typeof task.priority === "number" ? task.priority : 5);
      const order = (task) => (Number.isFinite(task.order) ? task.order : 0);
      return tasks.slice().sort((a, b) => priority(a) - priority(b) || order(a) - order(b) || String(a.id).localeCompare(String(b.id)));
    }

    function createDataStore() {
      let state = { tasks: [], projects: [], sessions: [], settings: DEFAULT_SETTINGS };
      let today = localDate();
      let status = "idle";
      let error = null;
      let toast = null;
      const listeners = new Set();
      const toastTimer = { id: null, remaining: 0, startedAt: 0 };

      function emit() {
        listeners.forEach((listener) => {
          try {
            listener();
          } catch {
            /* 忽略单个订阅者异常 */
          }
        });
      }

      function clearToastTimer() {
        if (toastTimer.id !== null) clearTimeout(toastTimer.id);
        toastTimer.id = null;
        toastTimer.startedAt = 0;
      }

      function scheduleToastDismiss() {
        if (!toast || toastTimer.remaining <= 0) return;
        toastTimer.startedAt = Date.now();
        toastTimer.id = setTimeout(() => {
          toastTimer.id = null;
          toastTimer.remaining = 0;
          toast = null;
          emit();
        }, toastTimer.remaining);
      }

      function setToast(nextToast, options) {
        const opts = options || {};
        clearToastTimer();
        toast = nextToast;
        toastTimer.remaining = nextToast && opts.duration !== 0 ? (Number.isFinite(opts.duration) ? opts.duration : 6000) : 0;
        emit();
        scheduleToastDismiss();
      }

      function pauseToast() {
        if (!toast || toastTimer.id === null) return;
        toastTimer.remaining = Math.max(0, toastTimer.remaining - (Date.now() - toastTimer.startedAt));
        clearToastTimer();
      }

      function resumeToast() {
        if (toast && toastTimer.id === null) scheduleToastDismiss();
      }

      function fail(cause, fallbackKey) {
        setToast({ message: apiErrorText(cause) || t(fallbackKey || "error.unknown"), tone: "error" });
      }

      function upsertTasks(nextTasks) {
        const map = new Map(state.tasks.map((task) => [task.id, task]));
        nextTasks.forEach((task) => {
          if (task && task.id) map.set(task.id, { ...map.get(task.id), ...task });
        });
        state = { ...state, tasks: [...map.values()] };
      }

      function removeTasks(ids) {
        const drop = new Set(ids);
        state = { ...state, tasks: state.tasks.filter((task) => !drop.has(task.id)) };
      }

      async function load() {
        status = "loading";
        error = null;
        emit();
        try {
          const payload = await request("state");
          const next = payload.state || {};
          state = {
            tasks: Array.isArray(next.tasks) ? next.tasks : [],
            projects: Array.isArray(next.projects) ? next.projects : [],
            sessions: Array.isArray(next.sessions) ? next.sessions : [],
            settings: { ...DEFAULT_SETTINGS, ...(next.settings || {}) },
          };
          today = isValidDate(payload.today) ? payload.today : localDate();
          status = "ready";
          pomodoroEngine.setSettings(state.settings);
          pomodoroEngine.setTasks(state.tasks);
          emit();
          return payload;
        } catch (cause) {
          status = "error";
          error = apiErrorText(cause);
          emit();
          throw cause;
        }
      }

      async function createTask(input) {
        try {
          const payload = await request("tasks/create", input);
          upsertTasks([payload.task]);
          emit();
          return payload.task;
        } catch (cause) {
          fail(cause);
          throw cause;
        }
      }

      async function updateTask(id, changes) {
        try {
          const payload = await request("tasks/update", { id, ...changes });
          upsertTasks([payload.task]);
          emit();
          return payload.task;
        } catch (cause) {
          fail(cause);
          throw cause;
        }
      }

      async function toggleTask(task, done) {
        try {
          const payload = await request("tasks/toggle", done === undefined ? { id: task.id } : { id: task.id, done });
          // 让勾选后的任务在写入确认后停留一瞬，列表收束才有清晰的空间反馈。
          if (payload.task && payload.task.done) await new Promise((resolve) => setTimeout(resolve, 220));
          upsertTasks([payload.task]);
          if (payload.next) upsertTasks([payload.next]);
          if (Array.isArray(payload.clones) && payload.clones.length) upsertTasks(payload.clones);
          emit();
          if (payload.task && payload.task.done) {
            setToast({
              kind: "completed",
              message: t("toast.completed", { title: payload.task.title }),
              detail: payload.next && payload.next.due ? t("toast.next", { date: formatDue(payload.next.due.date, today) }) : null,
              tone: "ok",
              actionLabel: t("toast.undo"),
              onAction: () => toggleTask(payload.task, false).catch(() => {}),
            }, { duration: 6000 });
            if (state.settings.completeSound) playCompletionChime();
          }
          return payload;
        } catch (cause) {
          fail(cause);
          throw cause;
        }
      }

      async function deleteTask(task) {
        try {
          const payload = await request("tasks/delete", { id: task.id });
          const deleted = Array.isArray(payload.tasks) ? payload.tasks : [task];
          removeTasks(deleted.map((item) => item.id));
          emit();
          setToast({
            message: t("toast.deleted", { title: task.title }),
            actionLabel: t("toast.undo"),
            onAction: async () => {
              try {
                const restored = await request("tasks/restore", { tasks: deleted });
                upsertTasks(Array.isArray(restored.tasks) ? restored.tasks : deleted);
                emit();
              } catch (cause) {
                fail(cause);
              }
            },
          });
        } catch (cause) {
          fail(cause);
          throw cause;
        }
      }

      async function moveTask(task, beforeId) {
        try {
          const payload = await request("tasks/move", { id: task.id, beforeId: beforeId === undefined ? null : beforeId });
          upsertTasks(Array.isArray(payload.tasks) ? payload.tasks : []);
          emit();
        } catch (cause) {
          fail(cause);
        }
      }

      async function createProject(name, color) {
        try {
          const payload = await request("projects/create", { name, color });
          state = { ...state, projects: [...state.projects, payload.project] };
          emit();
          return payload.project;
        } catch (cause) {
          fail(cause);
          throw cause;
        }
      }

      async function updateProject(id, changes) {
        try {
          const payload = await request("projects/update", { id, ...changes });
          state = { ...state, projects: state.projects.map((project) => (project.id === id ? payload.project : project)) };
          emit();
          return payload.project;
        } catch (cause) {
          fail(cause);
          throw cause;
        }
      }

      async function deleteProject(project) {
        const affected = state.tasks.filter((task) => task.projectId === project.id).map((task) => task.id);
        try {
          const payload = await request("projects/delete", { id: project.id, mode: "tasks-to-inbox" });
          state = {
            ...state,
            projects: state.projects.filter((item) => item.id !== project.id),
            tasks: state.tasks.map((task) =>
              task.projectId === project.id ? { ...task, projectId: null } : task,
            ),
          };
          emit();
          setToast({
            message: t("toast.projectDeleted", { name: project.name }),
            actionLabel: t("toast.undo"),
            onAction: async () => {
              try {
                const restored = await createProject(project.name, project.color);
                await Promise.all(affected.map((id) => updateTask(id, { projectId: restored.id })));
              } catch {
                /* 撤销失败时 store 已经弹过错误提示 */
              }
            },
          });
          return payload;
        } catch (cause) {
          fail(cause);
          throw cause;
        }
      }

      async function updateSettings(changes) {
        const payload = await request("settings", changes);
        state = { ...state, settings: { ...DEFAULT_SETTINGS, ...(payload.settings || {}) } };
        pomodoroEngine.setSettings(state.settings);
        emit();
        return payload.settings;
      }

      async function updateTheme(theme) {
        const nextTheme = resolveThemeId(theme);
        const previousSettings = state.settings;
        state = { ...state, settings: { ...state.settings, theme: nextTheme } };
        emit();
        try {
          const payload = await request("settings", { theme: nextTheme });
          state = { ...state, settings: { ...DEFAULT_SETTINGS, ...(payload.settings || {}) } };
          emit();
          return payload.settings;
        } catch (cause) {
          state = { ...state, settings: previousSettings };
          emit();
          fail(cause);
          throw cause;
        }
      }

      async function recordSession(input) {
        const payload = await request("sessions/record", input);
        state = {
          ...state,
          sessions: [...state.sessions, payload.session],
          tasks: payload.task
            ? state.tasks.map((task) => (task.id === payload.task.id ? payload.task : task))
            : state.tasks,
        };
        emit();
        return payload;
      }

      function ensureProject(name, color) {
        const existing = state.projects.find((project) => project.name.toLowerCase() === String(name).toLowerCase());
        if (existing) return Promise.resolve(existing);
        return createProject(name, color || "tomato");
      }

      return {
        getState: () => state,
        getToday: () => today,
        getStatus: () => status,
        getError: () => error,
        getToast: () => toast,
        subscribe(listener) {
          listeners.add(listener);
          return () => listeners.delete(listener);
        },
        load,
        createTask,
        updateTask,
        toggleTask,
        deleteTask,
        moveTask,
        createProject,
        updateProject,
        deleteProject,
        updateSettings,
        updateTheme,
        recordSession,
        ensureProject,
        setToast,
        toast: (message, options) => setToast({ message, tone: "info" }, options),
        dismissToast: () => setToast(null),
        pauseToast,
        resumeToast,
        fail,
        dispose() {
          if (toastTimer.id !== null) clearTimeout(toastTimer.id);
          toastTimer.id = null;
          listeners.clear();
          toast = null;
        },
      };
    }

    const pomodoroEngine = createPomodoroEngine();
    const dataStore = createDataStore();

    /* ============================ 派生：分组、筛选、统计 ============================ */

    function childrenOf(task, tasks) {
      return tasks
        .filter((item) => item.parentId === task.id)
        .sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0));
    }

    function subtaskProgress(task, tasks) {
      const children = childrenOf(task, tasks);
      return { done: children.filter((child) => child.done).length, total: children.length };
    }

    function projectOf(task, projects) {
      return projects.find((project) => project.id === task.projectId) || null;
    }

    function priorityOf(task) {
      return typeof task.priority === "number" && task.priority >= 0 && task.priority <= 4
        ? task.priority
        : PRIORITY_NONE;
    }

    function matchesQuery(task, query, projects) {
      if (!query) return true;
      const project = projectOf(task, projects);
      const haystack = [
        task.title,
        task.note,
        ...(Array.isArray(task.labels) ? task.labels : []),
        project ? project.name : "",
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(query.toLowerCase());
    }

    function matchesPriorities(task, priorities) {
      if (!priorities || priorities.length === 0) return true;
      return priorities.includes(priorityOf(task));
    }

    /**
     * 视图派生（UI 一致性规则见 contract 第 5 节）：
     * today 分逾期/今天两组；upcoming 按日期分组；inbox 无日期；
     * completed 按完成时间倒序取 200；project 只列该项目活跃任务；
     * calendar 返回所选日期（含已完成）的任务。
     */
    function deriveView(options) {
      const { tasks, projects, view, today, query, priorities, selectedDate } = options;
      const top = tasks.filter((task) => !task.parentId);
      const passes = (task) => matchesQuery(task, query, projects) && matchesPriorities(task, priorities);
      const groups = [];
      const push = (key, label, tone, list) => groups.push({ key, label, tone, tasks: list });

      if (view === "today") {
        const overdue = sortTasks(top.filter((task) => !task.done && task.due && task.due.date < today && passes(task)));
        const dueToday = sortTasks(top.filter((task) => !task.done && task.due && task.due.date === today && passes(task)));
        if (overdue.length) push("overdue", t("group.overdue"), "danger", overdue);
        if (dueToday.length) push("today", t("group.today"), "accent", dueToday);
      } else if (view === "upcoming") {
        const upcoming = top.filter((task) => !task.done && task.due && task.due.date > today && passes(task));
        const dates = [...new Set(upcoming.map((task) => task.due.date))].sort();
        dates.forEach((date) => {
          push(date, formatDue(date, today), "plain", sortTasks(upcoming.filter((task) => task.due.date === date)));
        });
      } else if (view === "inbox") {
        const inbox = sortTasks(top.filter((task) => !task.done && !task.due && passes(task)));
        if (inbox.length) push("inbox", t("group.inbox"), "plain", inbox);
      } else if (view === "completed") {
        const completed = tasks
          .filter((task) => task.done && passes(task))
          .sort((a, b) => (Number(b.doneAt) || 0) - (Number(a.doneAt) || 0))
          .slice(0, 200);
        const byDay = new Map();
        completed.forEach((task) => {
          const key = task.doneAt ? localDate(task.doneAt) : today;
          if (!byDay.has(key)) byDay.set(key, []);
          byDay.get(key).push(task);
        });
        [...byDay.keys()].forEach((key) => push(key, formatDue(key, today), "muted", byDay.get(key)));
      } else if (view.startsWith("project:")) {
        const projectId = view.slice("project:".length);
        const project = projects.find((item) => item.id === projectId);
        const list = sortTasks(top.filter((task) => !task.done && task.projectId === projectId && passes(task)));
        if (list.length) push(projectId, project ? project.name : t("group.project"), "plain", list);
      } else if (view.startsWith("calendar:")) {
        if (selectedDate) {
          const dayTasks = tasks
            .filter((task) => task.due && task.due.date === selectedDate && passes(task))
            .sort((a, b) => Number(a.done) - Number(b.done) || (Number(a.order) || 0) - (Number(b.order) || 0));
          if (dayTasks.length) push(selectedDate, formatDue(selectedDate, today), "plain", dayTasks);
        }
      } else if (view === "search") {
        const found = sortTasks(
          tasks.filter((task) => matchesQuery(task, query, projects) && matchesPriorities(task, priorities)),
        );
        const active = found.filter((task) => !task.done);
        const done = found.filter((task) => task.done);
        if (active.length) push("search", t("group.searchResults"), "plain", active);
        if (done.length) push("search-done", t("group.completedSection"), "muted", done);
      }
      return { groups, total: groups.reduce((sum, group) => sum + group.tasks.length, 0) };
    }

    function countToday(tasks, today) {
      const top = tasks.filter((task) => !task.parentId && !task.done && task.due && task.due.date <= today);
      return top.length;
    }

    function viewTitle(view, projects) {
      if (view === "today") return t("view.today");
      if (view === "upcoming") return t("view.upcoming");
      if (view === "inbox") return t("view.inbox");
      if (view === "completed") return t("view.completed");
      if (view === "calendar" || view.startsWith("calendar:")) return t("view.calendar");
      if (view === "pomodoro") return t("view.pomodoro");
      if (view === "search") return t("view.search");
      if (view.startsWith("project:")) {
        const project = projects.find((item) => item.id === view.slice("project:".length));
        return project ? project.name : t("view.projects");
      }
      return t("view.today");
    }

    /** 会话的时长统计口径：中断会话按 actualMinutes，完整会话按 minutes。 */
    function sessionMinutesOf(session) {
      if (session && session.completed === false && Number.isInteger(session.actualMinutes)) return session.actualMinutes;
      return Number(session && session.minutes) || 0;
    }

    /** 会话是否计入番茄个数（目标、连续天数、柱状图）。 */
    function sessionCountedOf(session) {
      return !session || session.completed !== false;
    }

    /**
     * 番茄统计。todayCount/todayMinutes 为今日口径（分钟含中断），
     * days 为近 7 天（个数口径，interruptedMinutes 供柱状图叠加段）。
     */
    function computeStats(sessions, today, goal) {
      const list = Array.isArray(sessions) ? sessions : [];
      const dayKey = (session) => {
        const stamp = Number(session.endedAt || session.startedAt) || 0;
        return localDate(stamp);
      };
      const byDay = new Map();
      list.forEach((session) => {
        const key = dayKey(session);
        const entry = byDay.get(key) || { count: 0, minutes: 0, interruptedMinutes: 0 };
        if (sessionCountedOf(session)) entry.count += 1;
        entry.minutes += sessionMinutesOf(session);
        if (session.completed === false) entry.interruptedMinutes += sessionMinutesOf(session);
        byDay.set(key, entry);
      });
      const days = [];
      for (let index = 6; index >= 0; index -= 1) {
        const date = addDays(today, -index);
        const entry = byDay.get(date) || { count: 0, minutes: 0, interruptedMinutes: 0 };
        days.push({ date, count: entry.count, minutes: entry.minutes, interruptedMinutes: entry.interruptedMinutes });
      }
      const todayEntry = byDay.get(today) || { count: 0, minutes: 0, interruptedMinutes: 0 };
      const todayCount = todayEntry.count;
      const todayMinutes = todayEntry.minutes;
      let streak = 0;
      for (let index = 0; index < 400; index += 1) {
        const date = addDays(today, -index);
        const count = (byDay.get(date) || { count: 0 }).count;
        if (count > 0) streak += 1;
        else if (index === 0) continue;
        else break;
      }
      const activeDates = [...byDay.entries()]
        .filter(([, entry]) => entry.count > 0)
        .map(([date]) => date)
        .sort();
      let bestStreak = streak;
      let run = 0;
      let prevDate = null;
      activeDates.forEach((date) => {
        if (prevDate && addDays(prevDate, 1) === date) run += 1;
        else run = 1;
        if (run > bestStreak) bestStreak = run;
        prevDate = date;
      });
      const goalValue = Number(goal) || 8;
      return {
        todayCount,
        todayMinutes,
        todayInterruptedMinutes: todayEntry.interruptedMinutes,
        days,
        streak,
        bestStreak,
        isNewRecord: streak >= 2 && streak >= bestStreak,
        goal: goalValue,
        goalRatio: Math.min(1, todayCount / goalValue),
        total: list.filter((session) => sessionCountedOf(session)).length,
        totalMinutes: list.reduce((sum, session) => sum + sessionMinutesOf(session), 0),
        byDayMap: byDay,
        sessions: list,
      };
    }

    const MASTERY_TIERS = [
      { tier: 1, minHours: 0, key: "pom.mastery.1" },
      { tier: 2, minHours: 5, key: "pom.mastery.2" },
      { tier: 3, minHours: 20, key: "pom.mastery.3" },
      { tier: 4, minHours: 50, key: "pom.mastery.4" },
      { tier: 5, minHours: 100, key: "pom.mastery.5" },
      { tier: 6, minHours: 250, key: "pom.mastery.6" },
    ];

    function computeMastery(totalMinutes) {
      const mins = Math.max(0, Number(totalMinutes) || 0);
      const totalHours = Math.round((mins / 60) * 10) / 10;
      let current = MASTERY_TIERS[0];
      let next = MASTERY_TIERS[1];
      for (let i = 0; i < MASTERY_TIERS.length; i += 1) {
        if (mins >= MASTERY_TIERS[i].minHours * 60) {
          current = MASTERY_TIERS[i];
          next = MASTERY_TIERS[i + 1] || null;
        }
      }
      if (!next) {
        return {
          tier: current.tier,
          key: current.key,
          nextKey: null,
          nextHours: null,
          totalHours,
          remainHours: 0,
          ratio: 1,
        };
      }
      const span = Math.max(1, (next.minHours - current.minHours) * 60);
      const progressed = Math.max(0, mins - current.minHours * 60);
      const remainHours = Math.max(0.1, Math.round(((next.minHours * 60 - mins) / 60) * 10) / 10);
      return {
        tier: current.tier,
        key: current.key,
        nextKey: next.key,
        nextHours: next.minHours,
        totalHours,
        remainHours,
        ratio: Math.min(1, progressed / span),
      };
    }

    function buildHeatmap(byDayMap, today, goal) {
      const map = byDayMap instanceof Map ? byDayMap : new Map();
      const target = Math.max(1, Number(goal) || 8);
      const currentWeekMonday = startOfWeek(today);
      const firstMonday = addDays(currentWeekMonday, -77);
      const cells = [];
      let activeDays = 0;
      let peakCount = 0;
      let totalDays = 0;
      for (let i = 0; i < 84; i += 1) {
        const date = addDays(firstMonday, i);
        const future = date > today;
        const entry = future ? null : map.get(date);
        const count = entry ? entry.count : 0;
        const minutes = entry ? entry.minutes : 0;
        if (!future) {
          totalDays += 1;
          if (count > 0) activeDays += 1;
          if (count > peakCount) peakCount = count;
        }
        let level = 0;
        if (count > 0) {
          const r = count / target;
          if (r >= 1) level = 4;
          else if (r >= 0.65) level = 3;
          else if (r >= 0.35) level = 2;
          else level = 1;
        }
        cells.push({ date, count, minutes, level, future });
      }
      return { cells, activeDays, peakCount, totalDays };
    }

    function computeFocusRhythm(sessions) {
      const buckets = Array.from({ length: 12 }, (_, idx) => ({
        index: idx,
        startHour: idx * 2,
        minutes: 0,
      }));
      let total = 0;
      (Array.isArray(sessions) ? sessions : []).forEach((session) => {
        const mins = sessionMinutesOf(session);
        if (mins <= 0) return;
        const stamp = Number(session.startedAt || session.endedAt) || 0;
        if (!stamp) return;
        const hour = new Date(stamp).getHours();
        const idx = Math.min(11, Math.max(0, Math.floor(hour / 2)));
        buckets[idx].minutes += mins;
        total += mins;
      });
      let peakIndex = 0;
      buckets.forEach((bucket, idx) => {
        if (bucket.minutes > buckets[peakIndex].minutes) peakIndex = idx;
      });
      const maxMinutes = Math.max(1, buckets[peakIndex].minutes);
      const peakStart = buckets[peakIndex].startHour;
      const peakWindow = `${pad2(peakStart)}:00–${pad2((peakStart + 2) % 24 || 24)}:00`;
      const peakShare = total > 0 ? Math.round((buckets[peakIndex].minutes / total) * 100) : 0;
      let personaKey = "pom.rhythm.morning";
      if (peakStart >= 12 && peakStart < 18) personaKey = "pom.rhythm.afternoon";
      else if (peakStart >= 18 && peakStart < 22) personaKey = "pom.rhythm.evening";
      else if (peakStart >= 22 || peakStart < 5) personaKey = "pom.rhythm.night";
      return {
        buckets,
        totalMinutes: total,
        maxMinutes,
        peakIndex,
        peakWindow,
        peakShare,
        personaKey,
      };
    }

    function resolveSessionBucket(session, taskMap, projectMap) {
      const task = session.taskId ? taskMap.get(session.taskId) : null;
      const proj = task && task.projectId ? projectMap.get(task.projectId) : null;
      const isDeleted = Boolean(session.taskId && !task);
      const isInbox = !proj && !isDeleted;
      const projectKey = proj ? proj.id : isDeleted ? "__deleted__" : "__inbox__";
      const color = proj ? proj.color : isDeleted ? "deleted" : "inbox";
      return {
        task,
        proj,
        isDeleted,
        isInbox,
        projectKey,
        color,
        projectName: proj ? proj.name : null,
      };
    }

    /** Aggregate focus time share by project, inbox, and archived deleted tasks. */
    function computeProjectShare(sessions, tasks, projects, distRange) {
      const taskMap = new Map((Array.isArray(tasks) ? tasks : []).map((task) => [task.id, task]));
      const projectMap = new Map((Array.isArray(projects) ? projects : []).map((proj) => [proj.id, proj]));
      const agg = new Map();
      let totalMinutes = 0;
      (Array.isArray(sessions) ? sessions : []).forEach((session) => {
        const date = localDate(Number(session.endedAt || session.startedAt) || 0);
        if (distRange && (date < distRange.from || date > distRange.to)) return;
        const mins = sessionMinutesOf(session);
        if (mins <= 0) return;
        const bucket = resolveSessionBucket(session, taskMap, projectMap);
        const cur = agg.get(bucket.projectKey) || {
          key: bucket.projectKey,
          projectId: bucket.proj ? bucket.proj.id : null,
          name: bucket.projectName,
          color: bucket.color,
          isInbox: bucket.isInbox,
          isDeleted: bucket.isDeleted,
          minutes: 0,
          count: 0,
        };
        cur.minutes += mins;
        if (sessionCountedOf(session)) cur.count += 1;
        totalMinutes += mins;
        agg.set(bucket.projectKey, cur);
      });
      const items = [...agg.values()]
        .sort((a, b) => b.minutes - a.minutes)
        .map((item) => {
          const ratio = totalMinutes > 0 ? item.minutes / totalMinutes : 0;
          return {
            ...item,
            ratio,
            pct: totalMinutes > 0 ? Math.max(1, Math.round(ratio * 100)) : 0,
          };
        });
      return { items, totalMinutes };
    }

    /** Rank task focus distribution with optional same-title merging and project filtering. */
    function computeTaskDistribution(sessions, tasks, projects, distRange, options = {}) {
      const mergeSameTitle = options.mergeSameTitle !== false;
      const projectKeyFilter = options.projectKey || null;
      const limit = Math.max(1, Number(options.limit) || 5);
      const taskMap = new Map((Array.isArray(tasks) ? tasks : []).map((task) => [task.id, task]));
      const projectMap = new Map((Array.isArray(projects) ? projects : []).map((proj) => [proj.id, proj]));
      const agg = new Map();

      (Array.isArray(sessions) ? sessions : []).forEach((session) => {
        const date = localDate(Number(session.endedAt || session.startedAt) || 0);
        if (distRange && (date < distRange.from || date > distRange.to)) return;
        const mins = sessionMinutesOf(session);
        if (mins <= 0) return;
        const bucket = resolveSessionBucket(session, taskMap, projectMap);
        if (projectKeyFilter && bucket.projectKey !== projectKeyFilter) return;

        let key;
        if (bucket.isDeleted) {
          key = `${bucket.projectKey}::deleted`;
        } else if (!bucket.task) {
          key = `${bucket.projectKey}::unbound`;
        } else if (mergeSameTitle) {
          const normTitle = String(bucket.task.title || "").trim().toLowerCase();
          key = `${bucket.projectKey}::title::${normTitle}`;
        } else {
          key = `${bucket.projectKey}::id::${bucket.task.id}`;
        }

        let entry = agg.get(key);
        if (!entry) {
          entry = {
            key,
            taskId: bucket.task ? bucket.task.id : null,
            title: bucket.task ? bucket.task.title : null,
            projectKey: bucket.projectKey,
            projectName: bucket.projectName,
            color: bucket.color,
            isInbox: bucket.isInbox,
            isDeleted: bucket.isDeleted,
            minutes: 0,
            count: 0,
            interrupted: false,
            _taskIds: new Set(),
          };
          agg.set(key, entry);
        }
        entry.minutes += mins;
        if (sessionCountedOf(session)) entry.count += 1;
        if (session.completed === false) entry.interrupted = true;
        if (session.taskId) entry._taskIds.add(session.taskId);
      });

      const sorted = [...agg.values()]
        .sort((a, b) => b.minutes - a.minutes)
        .slice(0, limit)
        .map((entry) => ({
          key: entry.key,
          taskId: entry.taskId,
          title: entry.title,
          projectKey: entry.projectKey,
          projectName: entry.projectName,
          color: entry.color,
          isInbox: entry.isInbox,
          isDeleted: entry.isDeleted,
          minutes: entry.minutes,
          count: entry.count,
          interrupted: entry.interrupted,
          mergedCount: entry._taskIds.size,
        }));
      return {
        items: sorted,
        maxMinutes: sorted.length > 0 ? Math.max(1, sorted[0].minutes) : 1,
      };
    }

    /* ---- 星图（Constellation）：文字测量 + 确定性装箱 ---- */

    const BUBBLE_CJK_RE = /[\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uff60\uffe0-\uffe6\u3000-\u303f]/;

    /** 估算字符宽度：CJK 记一个全角，拉丁按字母/数字/标点近似，用来把标题收进气泡。 */
    function bubbleGlyphWidth(ch, fontSize) {
      if (BUBBLE_CJK_RE.test(ch)) return fontSize;
      if (ch === "…") return fontSize * 0.86;
      if (ch >= "A" && ch <= "Z") return fontSize * 0.64;
      if (ch >= "0" && ch <= "9") return fontSize * 0.58;
      if (ch >= "a" && ch <= "z") return fontSize * 0.53;
      return fontSize * 0.3;
    }

    function bubbleTextWidth(text, fontSize) {
      let total = 0;
      for (const ch of String(text)) total += bubbleGlyphWidth(ch, fontSize);
      return total;
    }

    /** 气泡内某条基线可用弦长；keep 越小两侧留白越多，时长行可以放宽一点。 */
    function bubbleChordWidth(radius, offsetY, keep = 0.7) {
      const half = Math.sqrt(Math.max(0, radius * radius - offsetY * offsetY));
      return half * 2 * keep;
    }

    /** 单行收字：放不下时截断并补省略号，拉丁文本优先断在词边界。 */
    function fitBubbleText(text, maxWidth, fontSize) {
      const value = String(text || "");
      if (bubbleTextWidth(value, fontSize) <= maxWidth) return value;
      let out = "";
      for (const ch of value) {
        if (bubbleTextWidth(out + ch + "…", fontSize) > maxWidth) break;
        out += ch;
      }
      if (!out) return "";
      if (/\s/.test(value)) {
        const cut = out.lastIndexOf(" ");
        // 只丢掉末尾一两个字符的残片，避免 "Neuro N…"，又不至于把整个单词切掉
        if (cut > 0 && out.length - cut <= 2) out = out.slice(0, cut);
      }
      return `${out}…`;
    }

    /** 两行折行：两行都落在各自弦长内，拉丁文本只允许断在空格处。 */
    function wrapBubbleText(text, radius, fontSize, lineGap) {
      const value = String(text || "");
      const chars = [...value];
      const upper = bubbleChordWidth(radius, -(lineGap + fontSize * 0.72));
      const lower = bubbleChordWidth(radius, lineGap + fontSize * 0.72);
      const cuts = [];
      if (/\s/.test(value)) {
        let idx = 0;
        for (const part of value.split(/(\s+)/)) {
          idx += part.length;
          if (/^\s+$/.test(part)) cuts.push(idx);
        }
      } else {
        for (let i = 1; i < chars.length; i += 1) cuts.push(i);
      }
      const punctuation = "：:，,。.；;！!？?、）》」】…—·";
      const openers = "《「『（(“";
      const preferred = cuts.filter((cut) => punctuation.includes(chars[cut - 1] || "") || openers.includes(chars[cut] || ""));
      const pick = (candidates) => {
        let best = null;
        for (const cut of candidates) {
          const head = chars.slice(0, cut).join("").trim();
          const tail = chars.slice(cut).join("").trim();
          if (!head || !tail) continue;
          if (bubbleTextWidth(head, fontSize) > upper || bubbleTextWidth(tail, fontSize) > lower) continue;
          const score = Math.abs(bubbleTextWidth(head, fontSize) - bubbleTextWidth(tail, fontSize)) - head.length * 0.01;
          if (!best || score < best.score) best = { lines: [head, tail], score };
        }
        return best;
      };
      const preferredBest = pick(preferred);
      if (preferredBest) return preferredBest.lines;
      const best = pick(cuts);
      return best ? best.lines : null;
    }

    /**
     * 两行截断兜底：第一行尽量塞满（拉丁按完整单词，CJK 按字符），第二行收字截断。
     * 只有完整折行放不下时才用，比单行截断多展示一些标题。
     */
    function wrapBubbleTextTruncated(text, radius, fontSize, lineGap) {
      const value = String(text || "");
      if (!value) return null;
      const upper = bubbleChordWidth(radius, -(lineGap + fontSize * 0.72));
      const lower = bubbleChordWidth(radius, lineGap + fontSize * 0.72);
      const words = value.split(/\s+/).filter(Boolean);
      if (words.length > 1) {
        let head = "";
        for (const word of words) {
          const candidate = head ? `${head} ${word}` : word;
          if (bubbleTextWidth(candidate, fontSize) > upper) break;
          head = candidate;
        }
        if (head && head.length < value.trim().length && bubbleTextWidth(head, fontSize) >= upper * 0.45) {
          const rest = value.trim().slice(value.trim().indexOf(head) + head.length).trim();
          const tail = rest ? fitBubbleText(rest, lower, fontSize) : "";
          if (tail) return [head, tail];
        }
        return null;
      }
      const chars = [...value];
      let headChars = "";
      for (const ch of chars) {
        if (bubbleTextWidth(headChars + ch, fontSize) > upper) break;
        headChars += ch;
      }
      if (headChars.length >= 2 && headChars.length < chars.length) {
        const tail = fitBubbleText(chars.slice(headChars.length).join(""), lower, fontSize);
        if (tail) return [headChars, tail];
      }
      return null;
    }

    /**
     * 气泡文字块：标题最多两行 + 时长一行，字号随半径收缩。
     * 返回相对气泡圆心的基线偏移，渲染端只负责画 <text>。
     */
    function layoutBubbleLabel(text, radius, durationText) {
      const label = String(text || "");
      const r = Math.max(1, Number(radius) || 1);
      const durSize = Math.min(10.2, Math.max(8.6, r * 0.24));
      const sizes = [11.5, 11, 10.5, 10, 9.5, 9, 8.5].filter((size) => size <= r * 0.3);
      let titleSize = sizes[0] || 8.5;
      let lines = [];
      if (r >= 26) {
        // 从大到小找第一个“放得下”的字号：同一字号里单行优先，其次两行
        for (const size of sizes) {
          if (fitBubbleText(label, bubbleChordWidth(r, 0), size) === label) { lines = [label]; titleSize = size; break; }
          const wrapped = wrapBubbleText(label, r, size, 4);
          if (wrapped) { lines = wrapped; titleSize = size; break; }
        }
        if (!lines.length) {
          for (const size of sizes) {
            const wrapped = wrapBubbleTextTruncated(label, r, size, 4);
            if (wrapped) { lines = wrapped; titleSize = size; break; }
          }
        }
        if (!lines.length) {
          titleSize = sizes[0] || 8.5;
          lines = [fitBubbleText(label, bubbleChordWidth(r, 0), titleSize)];
        }
      }
      const lineHeight = Math.round(titleSize * 1.18);
      const titleHeight = lines.length ? lines.length * lineHeight + 4 : 0;
      // 时长行必须完整可读：先放宽两侧留白，再逐档缩字号，最后才截断
      let durFont = durSize;
      let blockHeight = titleHeight + durFont;
      let top = -blockHeight / 2;
      let durY = top + titleHeight + durFont * 0.8;
      const fullDuration = String(durationText || "");
      let durText = fitBubbleText(fullDuration, bubbleChordWidth(r, durY, 0.84), durFont);
      while (durText !== fullDuration && durFont > 7.8) {
        durFont = Math.max(7.8, durFont - 0.6);
        blockHeight = titleHeight + durFont;
        top = -blockHeight / 2;
        durY = top + titleHeight + durFont * 0.8;
        durText = fitBubbleText(fullDuration, bubbleChordWidth(r, durY, 0.84), durFont);
      }
      const result = lines.map((line, index) => ({
        text: line,
        size: titleSize,
        kind: "title",
        y: top + index * lineHeight + titleSize * 0.78,
      }));
      result.push({ text: durText, size: durFont, kind: "dur", y: durY });
      return result;
    }

    /** 确定性黄金角螺旋装箱：先按最大尺寸试排，排不下整体缩小重试，保证不重叠、不出界。 */
    function computeBubbleLayout(items, width = 540, height = 212) {
      const list = Array.isArray(items) ? items.filter((item) => (item.minutes || 0) > 0) : [];
      if (!list.length) return [];
      const w = Math.max(200, Number(width) || 540);
      const h = Math.max(140, Number(height) || 212);
      const gap = 9;
      const pad = 9;
      const cx = w / 2;
      const cy = h / 2;
      const sorted = [...list].sort((a, b) => (b.minutes || 0) - (a.minutes || 0));
      const maxMinutes = sorted[0].minutes || 1;
      const maxRadius = Math.min(w, h) * 0.3;

      for (let attempt = 0; attempt < 60; attempt += 1) {
        const rMax = maxRadius * Math.pow(0.965, attempt);
        const rMin = rMax * 0.44;
        const nodes = [];
        let packed = true;
        for (const item of sorted) {
          const radius = rMin + (rMax - rMin) * Math.sqrt((item.minutes || 0) / maxMinutes);
          let placed = false;
          for (let step = 0; step < 3200; step += 1) {
            const angle = step * 0.72;
            const distance = step * 0.7;
            const x = cx + Math.cos(angle) * distance;
            const y = cy + Math.sin(angle) * distance * 0.82;
            if (x - radius < pad || x + radius > w - pad || y - radius < pad || y + radius > h - pad) continue;
            if (nodes.some((node) => Math.hypot(node.x - x, node.y - y) < node.r + radius + gap)) continue;
            nodes.push({ ...item, x, y, r: radius });
            placed = true;
            break;
          }
          if (!placed) { packed = false; break; }
        }
        if (!packed) continue;
        const minX = Math.min(...nodes.map((node) => node.x - node.r));
        const maxX = Math.max(...nodes.map((node) => node.x + node.r));
        const minY = Math.min(...nodes.map((node) => node.y - node.r));
        const maxY = Math.max(...nodes.map((node) => node.y + node.r));
        const shiftX = (w - (minX + maxX)) / 2;
        const shiftY = (h - (minY + maxY)) / 2;
        for (const node of nodes) { node.x += shiftX; node.y += shiftY; }
        return nodes;
      }
      return [];
    }

    const FOREST_GROVE_CAPACITY = 60;
    const FOREST_TIERS = [
      { min: 0, key: "pom.forest.tier0" },
      { min: 1, key: "pom.forest.tier1" },
      { min: 10, key: "pom.forest.tier2" },
      { min: 30, key: "pom.forest.tier3" },
      { min: 60, key: "pom.forest.tier4" },
      { min: 120, key: "pom.forest.tier5" },
    ];
    const LIBRARY_TIERS = [
      { min: 0, key: "pom.library.tier0" },
      { min: 1, key: "pom.library.tier1" },
      { min: 16, key: "pom.library.tier2" },
      { min: 46, key: "pom.library.tier3" },
      { min: 100, key: "pom.library.tier4" },
      { min: 250, key: "pom.library.tier5" },
    ];

    function hashUnit(seed) {
      const str = String(seed == null ? "" : seed);
      let h = 2166136261;
      for (let i = 0; i < str.length; i += 1) {
        h ^= str.charCodeAt(i);
        h = Math.imul(h, 16777619);
      }
      return ((h >>> 0) % 100000) / 100000;
    }

    function formatSessionDateTime(stamp, today) {
      if (!stamp) return "";
      const dateKey = localDate(stamp);
      const d = new Date(stamp);
      const hhmm = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
      if (dateKey === today) return `${t("pom.todayShort")} ${hhmm}`;
      return `${d.getMonth() + 1}/${d.getDate()} ${hhmm}`;
    }

    function resolveTierInfo(total, tiers) {
      let tier = tiers[0];
      let nextTier = null;
      for (let i = 0; i < tiers.length; i += 1) {
        if (total >= tiers[i].min) {
          tier = tiers[i];
          nextTier = tiers[i + 1] || null;
        }
      }
      return {
        tierKey: tier.key,
        nextTier: nextTier
          ? { key: nextTier.key, target: nextTier.min, remaining: Math.max(1, nextTier.min - total) }
          : null,
      };
    }

    const PROJECT_COLOR_HEX = {
      tomato: "#e04848",
      amber: "#d97706",
      lime: "#10a37f",
      sky: "#4176e6",
      grape: "#8b5cf6",
      slate: "#64748b",
      inbox: "#5b7396",
      deleted: "#8b95a5",
    };

    function resolveProjectHex(projectColor) {
      const key = String(projectColor || "").trim().toLowerCase();
      if (PROJECT_COLOR_HEX[key]) return PROJECT_COLOR_HEX[key];
      if (/^#[0-9a-f]{6}$/.test(key)) return key;
      return PROJECT_COLOR_HEX.inbox;
    }

    function pickBookSpriteForProject(projectColor, seed) {
      const key = String(projectColor || "").trim().toLowerCase();
      const alt = hashUnit(seed) >= 0.5;
      if (key === "tomato") return alt ? 1 : 2;
      if (key === "amber") return alt ? 5 : 2;
      if (key === "lime") return alt ? 3 : 4;
      if (key === "sky") return alt ? 6 : 7;
      if (key === "grape") return alt ? 1 : 6;
      if (key === "slate") return alt ? 7 : 8;
      if (/^#[0-9a-f]{6}$/.test(key)) {
        const r = parseInt(key.slice(1, 3), 16) / 255;
        const g = parseInt(key.slice(3, 5), 16) / 255;
        const b = parseInt(key.slice(5, 7), 16) / 255;
        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);
        const d = max - min;
        if (d < 0.08) return 8;
        let hue = 0;
        if (max === r) hue = ((g - b) / d) % 6;
        else if (max === g) hue = (b - r) / d + 2;
        else hue = (r - g) / d + 4;
        hue = (hue * 60 + 360) % 360;
        if (hue < 20 || hue >= 330) return alt ? 1 : 2;
        if (hue < 55) return alt ? 5 : 2;
        if (hue < 165) return alt ? 3 : 4;
        if (hue < 255) return alt ? 6 : 7;
        return alt ? 1 : 6;
      }
      return 1 + Math.floor(hashUnit(seed) * 8);
    }

    function buildForestModel(sessions, tasks, projects, today) {
      const taskMap = new Map((Array.isArray(tasks) ? tasks : []).map((task) => [task.id, task]));
      const projMap = new Map((Array.isArray(projects) ? projects : []).map((p) => [p.id, p]));
      const completed = (Array.isArray(sessions) ? sessions : [])
        .filter((s) => sessionCountedOf(s))
        .slice()
        .sort((a, b) => (Number(a.startedAt || a.endedAt) || 0) - (Number(b.startedAt || b.endedAt) || 0));

      let todayTrees = 0;
      const trees = completed.map((s, idx) => {
        const stamp = Number(s.endedAt || s.startedAt) || 0;
        const dateKey = localDate(stamp);
        const isToday = dateKey === today;
        if (isToday) todayTrees += 1;
        const task = s.taskId ? taskMap.get(s.taskId) : null;
        const proj = task && task.projectId ? projMap.get(task.projectId) : null;
        const seed = s.id || `${stamp}-${idx}`;
        const depth = hashUnit(`${seed}:d`);
        const xPct = 6 + hashUnit(`${seed}:x`) * 88;
        const yPct = 52 + depth * 44;
        const mins = sessionMinutesOf(s);
        const durFactor = mins >= 46 ? 1.18 : mins >= 30 ? 1.04 : 0.9;
        const speciesSeed = proj ? `${proj.id}:${idx % 2}` : `${seed}:sp`;
        const species = 1 + Math.floor(hashUnit(speciesSeed) * 6);
        return {
          id: s.id || `tree-${idx + 1}`,
          index: idx + 1,
          minutes: mins,
          species,
          speciesKey: `pom.forest.species${species}`,
          xPct,
          yPct,
          depth,
          durFactor,
          taskId: s.taskId || null,
          taskTitle: task ? task.title : s.taskId ? t("pom.deletedTask") : t("pom.noTaskBound"),
          projectId: proj ? proj.id : null,
          projectName: proj ? proj.name : t("view.inbox"),
          projectColor: resolveProjectHex(proj && proj.color),
          dateKey,
          timeLabel: formatSessionDateTime(stamp, today),
          isToday,
        };
      });

      const groves = [];
      for (let i = 0; i < trees.length; i += FOREST_GROVE_CAPACITY) {
        groves.push({
          groveIndex: groves.length,
          trees: trees.slice(i, i + FOREST_GROVE_CAPACITY),
        });
      }
      if (!groves.length) groves.push({ groveIndex: 0, trees: [] });

      const { tierKey, nextTier } = resolveTierInfo(trees.length, FOREST_TIERS);
      return {
        trees,
        groves,
        capacity: FOREST_GROVE_CAPACITY,
        totalTrees: trees.length,
        todayTrees,
        tierKey,
        nextTier,
      };
    }

    function buildLibraryModel(sessions, tasks, projects, today, perShelf) {
      const shelfCap = Math.max(8, Number(perShelf) || 22);
      const taskMap = new Map((Array.isArray(tasks) ? tasks : []).map((task) => [task.id, task]));
      const projMap = new Map((Array.isArray(projects) ? projects : []).map((p) => [p.id, p]));
      const completed = (Array.isArray(sessions) ? sessions : [])
        .filter((s) => sessionCountedOf(s))
        .slice()
        .sort((a, b) => (Number(a.startedAt || a.endedAt) || 0) - (Number(b.startedAt || b.endedAt) || 0));

      let todayBooks = 0;
      const projCountMap = new Map();
      const books = completed.map((s, idx) => {
        const stamp = Number(s.endedAt || s.startedAt) || 0;
        const dateKey = localDate(stamp);
        const isToday = dateKey === today;
        if (isToday) todayBooks += 1;
        const task = s.taskId ? taskMap.get(s.taskId) : null;
        const proj = task && task.projectId ? projMap.get(task.projectId) : null;
        const projKey = proj ? proj.id : "__inbox__";
        const projName = proj ? proj.name : t("view.inbox");
        const projColor = resolveProjectHex(proj && proj.color);
        const prevProj = projCountMap.get(projKey) || { id: projKey, name: projName, color: projColor, count: 0 };
        prevProj.count += 1;
        projCountMap.set(projKey, prevProj);

        const seed = s.id || `${stamp}-${idx}`;
        const mins = sessionMinutesOf(s);
        const sprite = pickBookSpriteForProject(proj && proj.color, s.taskId ? `${s.taskId}:bk` : `${seed}:bk`);
        const hRatio = mins >= 46 ? 1.0 : mins >= 30 ? 0.91 : 0.82 + hashUnit(`${seed}:h`) * 0.08;
        const floor = Math.floor(idx / shelfCap) + 1;
        return {
          id: s.id || `book-${idx + 1}`,
          index: idx + 1,
          code: `No.${String(idx + 1).padStart(3, "0")}`,
          minutes: mins,
          sprite,
          hRatio,
          floor,
          taskId: s.taskId || null,
          taskTitle: task ? task.title : s.taskId ? t("pom.deletedTask") : t("pom.noTaskBound"),
          projectId: projKey,
          projectName: projName,
          projectColor: projColor,
          dateKey,
          timeLabel: formatSessionDateTime(stamp, today),
          isToday,
        };
      });

      const shelves = [];
      for (let i = 0; i < books.length; i += shelfCap) {
        shelves.push({
          floor: shelves.length + 1,
          books: books.slice(i, i + shelfCap),
        });
      }
      // Always show at least 2 warm shelves; when the last shelf is full, auto-add an empty shelf ready for the next book
      while (shelves.length < 2) {
        shelves.push({ floor: shelves.length + 1, books: [] });
      }
      if (books.length > 0 && shelves[shelves.length - 1].books.length >= shelfCap) {
        shelves.push({ floor: shelves.length + 1, books: [] });
      }

      const { tierKey, nextTier } = resolveTierInfo(books.length, LIBRARY_TIERS);
      const projectCounts = [...projCountMap.values()].sort((a, b) => b.count - a.count);
      return {
        books,
        shelves,
        perShelf: shelfCap,
        totalBooks: books.length,
        todayBooks,
        floorCount: shelves.length,
        tierKey,
        nextTier,
        projectCounts,
      };
    }

    function computeVisibleShelfRange(totalShelves, scrollTop, viewportHeight, rowHeight, overscan = 3) {
      const total = Math.max(0, Number(totalShelves) || 0);
      const rh = Math.max(1, Number(rowHeight) || 92);
      const vh = Math.max(rh, Number(viewportHeight) || rh * 4);
      const st = Math.max(0, Number(scrollTop) || 0);
      const pad = Math.max(0, Number(overscan) || 0);
      if (total === 0) return { start: 0, end: 0, topSpacer: 0, bottomSpacer: 0 };
      const rawStart = Math.floor(st / rh);
      const rawEnd = Math.ceil((st + vh) / rh);
      const start = Math.max(0, Math.min(total - 1, rawStart - pad));
      const end = Math.max(start + 1, Math.min(total, rawEnd + pad));
      return {
        start,
        end,
        topSpacer: start * rh,
        bottomSpacer: Math.max(0, (total - end) * rh),
      };
    }

    function buildForestMacroModel(forest) {
      const trees = (forest && Array.isArray(forest.trees)) ? forest.trees : [];
      const total = trees.length;
      const totalMinutes = trees.reduce((acc, tr) => acc + (Number(tr.minutes) || 0), 0);
      const totalHours = Math.round((totalMinutes / 60) * 10) / 10;
      const cap = (forest && forest.capacity) || FOREST_GROVE_CAPACITY;

      const buckets = {
        cedar: { id: "cedar", key: "pom.macro.forest.cedar", speciesKey: "pom.macro.species.cedar", color: "#2b7a5e", x: 72, y: 44, count: 0, latestGrove: 0 },
        maple: { id: "maple", key: "pom.macro.forest.maple", speciesKey: "pom.macro.species.maple", color: "#c9503b", x: 41, y: 65, count: 0, latestGrove: 0 },
        ginkgo: { id: "ginkgo", key: "pom.macro.forest.ginkgo", speciesKey: "pom.macro.species.ginkgo", color: "#d49f35", x: 31, y: 38, count: 0, latestGrove: 0 },
        sakura: { id: "sakura", key: "pom.macro.forest.sakura", speciesKey: "pom.macro.species.sakura", color: "#db879f", x: 20, y: 75, count: 0, latestGrove: 0 },
      };

      trees.forEach((tr, idx) => {
        const gIdx = Math.floor(idx / cap);
        let key = "sakura";
        if (tr.species === 1 || tr.species === 6) key = "cedar";
        else if (tr.species === 4) key = "maple";
        else if (tr.species === 3) key = "ginkgo";
        buckets[key].count += 1;
        buckets[key].latestGrove = gIdx;
      });

      const latestGroveOverall = Math.max(0, ((forest && forest.groves && forest.groves.length) || 1) - 1);
      const regions = [buckets.ginkgo, buckets.maple, buckets.cedar, buckets.sakura].map((r) => ({
        ...r,
        groves: r.count > 0 ? Math.max(1, Math.ceil(r.count / cap)) : 0,
        pct: total > 0 ? Math.round((r.count / total) * 1000) / 10 : 0,
        active: r.id === "sakura" || (total > 0 && r.latestGrove === latestGroveOverall && r.count > 0),
      }));

      const breakdown = [buckets.cedar, buckets.maple, buckets.ginkgo, buckets.sakura].map((r) => ({
        ...r,
        pct: total > 0 ? Math.round((r.count / total) * 1000) / 10 : 0,
      }));

      return { totalTrees: total, totalHours, regions, breakdown };
    }

    function buildLibraryMacroModel(library) {
      const books = (library && Array.isArray(library.books)) ? library.books : [];
      const total = books.length;
      const totalMinutes = books.reduce((acc, b) => acc + (Number(b.minutes) || 0), 0);
      const totalHours = Math.round((totalMinutes / 60) * 10) / 10;
      const projList = (library && Array.isArray(library.projectCounts)) ? library.projectCounts : [];
      const coords = [
        { x: 20, y: 38, slotKey: "pom.macro.lib.wing1" },
        { x: 20, y: 62, slotKey: "pom.macro.lib.wing2" },
        { x: 74, y: 62, slotKey: "pom.macro.lib.wing3" },
      ];
      const wings = projList.slice(0, 3).map((p, idx) => ({
        id: p.id,
        name: p.name,
        color: p.color,
        count: p.count,
        pct: total > 0 ? Math.round((p.count / total) * 1000) / 10 : 0,
        x: coords[idx].x,
        y: coords[idx].y,
        slotKey: coords[idx].slotKey,
        active: idx === 0,
      }));
      return {
        totalBooks: total,
        totalHours,
        floorCount: (library && library.floorCount) || 2,
        wings,
        domeX: 50,
        domeY: 34,
      };
    }

    function filterForestByRegion(forest, regionId) {
      if (!forest || !regionId) return forest;
      const match = (species) => {
        if (regionId === "cedar") return species === 1 || species === 6;
        if (regionId === "maple") return species === 4;
        if (regionId === "ginkgo") return species === 3;
        if (regionId === "sakura") return species === 2 || species === 5;
        return true;
      };
      const cap = forest.capacity || FOREST_GROVE_CAPACITY;
      const filtered = (forest.trees || []).filter((tr) => match(tr.species));
      const groves = [];
      for (let i = 0; i < filtered.length; i += cap) {
        groves.push({ groveIndex: groves.length, trees: filtered.slice(i, i + cap) });
      }
      if (!groves.length) groves.push({ groveIndex: 0, trees: [] });
      const todayTrees = filtered.filter((tr) => tr.isToday).length;
      const { tierKey, nextTier } = resolveTierInfo(filtered.length, FOREST_TIERS);
      return {
        ...forest,
        trees: filtered,
        groves,
        totalTrees: filtered.length,
        todayTrees,
        tierKey,
        nextTier,
        regionId,
      };
    }

    function buildWingLibraryModel(library, projectId) {
      if (!library || !projectId) return { ...library, wingIndex: 0, wingProject: null };
      const cap = library.perShelf || 22;
      const filtered = (library.books || []).filter((b) => b.projectId === projectId);
      const shelves = [];
      for (let i = 0; i < filtered.length; i += cap) {
        shelves.push({ floor: shelves.length + 1, books: filtered.slice(i, i + cap) });
      }
      while (shelves.length < 2) {
        shelves.push({ floor: shelves.length + 1, books: [] });
      }
      if (filtered.length > 0 && shelves[shelves.length - 1].books.length >= cap) {
        shelves.push({ floor: shelves.length + 1, books: [] });
      }
      const todayBooks = filtered.filter((b) => b.isToday).length;
      const { tierKey, nextTier } = resolveTierInfo(filtered.length, LIBRARY_TIERS);
      const rank = (library.projectCounts || []).findIndex((p) => p.id === projectId);
      const wingIndex = rank >= 0 ? (rank % 3) + 1 : 1;
      const wingProject = rank >= 0 ? library.projectCounts[rank] : null;
      return {
        ...library,
        books: filtered,
        shelves,
        totalBooks: filtered.length,
        todayBooks,
        floorCount: shelves.length,
        tierKey,
        nextTier,
        wingIndex,
        wingProject,
      };
    }




    /**
     * 按任务聚合专注分钟。可选 date 过滤单日；返回 [{ taskId, minutes, count }] 按
     * 分钟降序。未绑定任务排在自然位置（taskId 为 null）。
     */
    function sessionsByTask(sessions, date) {
      const list = Array.isArray(sessions) ? sessions : [];
      const map = new Map();
      list.forEach((session) => {
        if (date && localDate(Number(session.endedAt || session.startedAt) || 0) !== date) return;
        const key = session.taskId || "";
        const entry = map.get(key) || { taskId: session.taskId || null, minutes: 0, count: 0 };
        entry.minutes += sessionMinutesOf(session);
        if (sessionCountedOf(session)) entry.count += 1;
        entry.interrupted = entry.interrupted || session.completed === false;
        map.set(key, entry);
      });
      return [...map.values()].sort((a, b) => b.minutes - a.minutes);
    }

    /* ============================ 图标 ============================ */

    const ICON_PATHS = {
      panel: "M4 5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5v-13ZM8.2 7.6l2.1 2.1 4.4-4.4",
      today: "M4.5 6.5h15M8 3.6v3.2M16 3.6v3.2M5.5 5h13a1 1 0 0 1 1 1v12.5a1 1 0 0 1-1 1h-13a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1ZM8 11h2.4M8 14.6h2.4M13.6 11H16M13.6 14.6H16",
      upcoming: "M4.5 6.5h15M8 3.6v3.2M16 3.6v3.2M5.5 5h13a1 1 0 0 1 1 1v12.5a1 1 0 0 1-1 1h-13a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1ZM12 10v4l2.6 1.6",
      inbox: "M4.4 13.2 6.6 6a1.6 1.6 0 0 1 1.5-1.1h7.8A1.6 1.6 0 0 1 17.4 6l2.2 7.2v3.6a1.4 1.4 0 0 1-1.4 1.4H5.8a1.4 1.4 0 0 1-1.4-1.4v-3.6ZM4.4 13.2h4l.9 1.9h5.4l.9-1.9h4",
      completed: "M5 12.6 9.2 17 19 6.6",
      projects: "M4 7.2A1.2 1.2 0 0 1 5.2 6h3.6l1.6 2h8.4A1.2 1.2 0 0 1 20 9.2v7.6a1.2 1.2 0 0 1-1.2 1.2H5.2A1.2 1.2 0 0 1 4 16.8V7.2Z",
      calendar: "M4.5 6.5h15M8 3.6v3.2M16 3.6v3.2M5.5 5h13a1 1 0 0 1 1 1v12.5a1 1 0 0 1-1 1h-13a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1ZM4 10h16",
      pomodoro: "M12 8.4c-3.4 0-6.1 2.6-6.1 5.9S8.6 20 12 20s6.1-2.4 6.1-5.7-2.7-5.9-6.1-5.9ZM12 8.4c0-2 1.3-3.4 3-3.9M12 14.3v2.9M9.4 3.6h5.2M17.6 7.6l1.6-1.6",
      plus: "M12 5.6v12.8M5.6 12h12.8",
      search: "M10.8 4.4a6.4 6.4 0 1 1 0 12.8 6.4 6.4 0 0 1 0-12.8ZM15.6 15.6 20 20",
      close: "M6.4 6.4 17.6 17.6M17.6 6.4 6.4 17.6",
      repeat: "M7 7.2h9.2l-2.4-2.4M17 16.8H7.8l2.4 2.4M16.2 7.2a4.9 4.9 0 0 1 1.4 6M7.8 16.8a4.9 4.9 0 0 1-1.4-6",
      settings: "M12 8.4a3.6 3.6 0 1 0 0 7.2 3.6 3.6 0 0 0 0-7.2ZM19.1 13.5l1.1.9-2 3.4-1.4-.5a7.7 7.7 0 0 1-1.8 1l-.2 1.5h-4l-.3-1.5a7.7 7.7 0 0 1-1.8-1l-1.4.5-2-3.4 1.1-.9a7.6 7.6 0 0 1 0-2.1l-1.1-.9 2-3.4 1.4.5a7.7 7.7 0 0 1 1.8-1l.3-1.5h4l.2 1.5a7.7 7.7 0 0 1 1.8 1l1.4-.5 2 3.4-1.1.9a7.6 7.6 0 0 1 0 2.1Z",
      up: "M12 18.6V5.4M6.4 11 12 5.4 17.6 11",
      down: "M12 5.4v13.2M6.4 13 12 18.6 17.6 13",
      trash: "M5.6 7.4h12.8M9.6 7.4V5.2h4.8v2.2M7.4 7.4l.8 11.4h7.6l.8-11.4M10.4 10.6v5.4M13.6 10.6v5.4",
      play: "M8.4 5.6 18.4 12 8.4 18.4V5.6Z",
      pause: "M9 5.6v12.8M15 5.6v12.8",
      skip: "M7 5.6 15 12 7 18.4V5.6ZM17.6 5.6v12.8",
      stop: "M7.4 7.4h9.2v9.2H7.4V7.4Z",
      expand: "M4.6 9.4V4.6h4.8M19.4 14.6v4.8h-4.8M4.6 4.6l5.6 5.6M19.4 19.4l-5.6-5.6",
      collapse: "M9.4 4.6v4.8H4.6M14.6 19.4v-4.8h4.8M14.6 4.6l-5.6 5.6M9.4 19.4l5.6-5.6",
      chevron: "M9.4 5.6 15.8 12 9.4 18.4",
      check: "M5 12.4 9.4 16.8 19 7.2",
      clock: "M12 4.6a7.4 7.4 0 1 1 0 14.8 7.4 7.4 0 0 1 0-14.8ZM12 8.2V12l2.6 1.8",
      note: "M5.4 5.4h13.2v9.4l-4 4H5.4V5.4ZM14.6 18.8v-4h4",
      pip: "M3.5 5.5a1.5 1.5 0 0 1 1.5-1.5h14a1.5 1.5 0 0 1 1.5 1.5v13a1.5 1.5 0 0 1-1.5 1.5H5a1.5 1.5 0 0 1-1.5-1.5v-13ZM11.5 11.5h7v6h-7v-6Z",
      flame: "M12.3 3.5c.6 3.2 4.7 5.2 4.7 9.6a5 5 0 0 1-10 0c0-2.6 1.5-4.6 2.8-6 .3 1.5 1 2.2 1.8 2.2.7 0 1-1.6.7-5.8Z",
      sprout: "M12 20.5v-9.5M12 14c-3.8 0-6.5-2.7-6.5-6.5 3.8 0 6.5 2.7 6.5 6.5ZM12 11.2c3.8 0 6.5-2.7 6.5-6.5-3.8 0-6.5 2.7-6.5 6.5ZM7.5 20.5h9",
      bichon: "M7.2 9.2a4.8 4.8 0 0 1 9.6 0c1.6.4 2.8 1.9 2.8 3.6 0 1.5-.9 2.9-2.4 3.4A5.8 5.8 0 0 1 12 19.8a5.8 5.8 0 0 1-5.2-3.6c-1.5-.5-2.4-1.9-2.4-3.4 0-1.7 1.2-3.2 2.8-3.6ZM10 12.6h.1M14 12.6h.1M11.2 15h1.6",
      receipt: "M6 3.5h12v17l-3-2-3 2-3-2-3 2v-17ZM9 8.2h6M9 11.8h6M9 15.4h3.8",
      racket: "M15.4 8.6a4.9 4.9 0 1 0-6.9 0 4.9 4.9 0 0 0 6.9 0ZM11.9 12.1 5.2 18.8M4.2 17.8l2 2",
      ban: "M12 4.5a7.5 7.5 0 1 0 0 15 7.5 7.5 0 0 0 0-15ZM6.8 6.8l10.4 10.4",
      sun: "M12 8.2a3.8 3.8 0 1 0 0 7.6 3.8 3.8 0 0 0 0-7.6ZM12 3v2.2M12 18.8V21M5.6 5.6l1.6 1.6M16.8 16.8l1.6 1.6M3 12h2.2M18.8 12H21M5.6 18.4l1.6-1.6M16.8 7.2l1.6-1.6",
      minus: "M6 12h12",
      sparkle: "M12 3.4 14.1 9.9 20.6 12 14.1 14.1 12 20.6 9.9 14.1 3.4 12 9.9 9.9 12 3.4Z",
    };

    function Icon(props) {
      const name = props.name;
      const size = Number.isFinite(props.size) ? props.size : 16;
      return h(
        "svg",
        {
          className: props.className,
          width: size,
          height: size,
          viewBox: "0 0 24 24",
          fill: "none",
          stroke: "currentColor",
          strokeWidth: props.fill ? 0 : 1.7,
          strokeLinecap: "round",
          strokeLinejoin: "round",
          "aria-hidden": "true",
          focusable: "false",
        },
        h("path", { d: ICON_PATHS[name] || ICON_PATHS.panel }),
      );
    }

    /** 插件 Logo：与 icon.svg 同源的 Iris 渐变方块 + 对勾，用于品牌行与侧边栏图标。 */
    function Logo(props) {
      const size = props && Number.isFinite(props.size) ? props.size : 24;
      return h(
        "svg",
        {
          className: props && props.className,
          width: size,
          height: size,
          viewBox: "0 0 256 256",
          role: "img",
          "aria-hidden": "true",
          focusable: "false",
        },
        h(
          "defs",
          null,
          h(
            "linearGradient",
            { id: "todo-logo-grad", x1: "0", y1: "0", x2: "1", y2: "1" },
            h("stop", { offset: "0", stopColor: "var(--dsh-todo-accent)" }),
            h("stop", { offset: "1", stopColor: "var(--dsh-todo-accent-ink)" }),
          ),
        ),
        h("rect", { x: "8", y: "8", width: "240", height: "240", rx: "60", fill: "url(#todo-logo-grad)" }),
        h("path", {
          d: "M64 138 L100 174 L188 86",
          fill: "none",
          stroke: "var(--dsh-todo-on-accent)",
          strokeWidth: "24",
          strokeLinecap: "round",
          strokeLinejoin: "round",
        }),
      );
    }

    /**
     * 侧边栏入口图标。「待办」行不再挂秒级倒计时：倒计时统一由
     * 底部的 sidebar.footer.action 常驻计时承担，避免同屏出现两个倒计时。
     */
    function PanelIcon(props) {
      const size = props && Number.isFinite(props.size) ? props.size : 18;
      return h("span", { className: "todo-panel-icon" }, h(Logo, { size }));
    }

    /* ============================ 小组件 ============================ */

    function useStore(store) {
      const [, force] = useState(0);
      useEffect(() => {
        const unsubscribe = store.subscribe(() => force((value) => value + 1));
        return typeof unsubscribe === "function" ? unsubscribe : undefined;
      }, [store]);
      return store.getState();
    }

    function useLocaleTick() {
      const [, force] = useState(0);
      useEffect(() => {
        if (!localeApi || typeof localeApi.subscribe !== "function") return undefined;
        try {
          const unsubscribe = localeApi.subscribe(() => force((value) => value + 1));
          return typeof unsubscribe === "function" ? unsubscribe : undefined;
        } catch {
          return undefined;
        }
      }, []);
    }

    /** 左栏优先级列：与复选框同一列的固定 22px 槽，P0 用实心胶囊，P1–P4 用彩色文字。 */
    function PriorityFlag(props) {
      const priority = props.priority;
      if (priority === PRIORITY_NONE || priority === null || priority === undefined) {
        return h("span", { className: "todo-priority-col", "aria-hidden": "true" });
      }
      return h(
        "span",
        { className: "todo-priority-col" },
        h("span", {
          className: `todo-priority-label todo-priority-p${priority}`,
          title: t("task.priority", { n: priority }),
        }, `P${priority}`),
      );
    }

    function ProjectDot(props) {
      if (!props.color) return null;
      return h("span", { className: `todo-dot todo-color-${props.color}`, "aria-hidden": "true" });
    }

    function Progress(props) {
      const total = Number(props.total) || 0;
      const done = Number(props.done) || 0;
      const ratio = total > 0 ? Math.min(1, done / total) : 0;
      return h(
        "span",
        { className: "todo-progress", role: "img", "aria-label": t("topbar.progress", { done, total }) },
        h("span", { className: "todo-progress-track" }, h("span", { className: "todo-progress-fill", style: { width: `${ratio * 100}%` } })),
        h("span", { className: "todo-progress-text" }, t("topbar.progress", { done, total })),
      );
    }

    function Empty(props) {
      return h(
        "div",
        { className: "todo-empty" },
        h(Icon, { name: props.icon || "inbox", size: 22 }),
        h("p", null, props.text),
      );
    }

    /* ============================ 快速添加 ============================ */

    function QuickAdd(props) {
      const { projects, defaults, onCreate, autoFocus } = props;
      const [value, setValue] = useState("");
      const [error, setError] = useState("");
      const inputRef = useRef(null);

      const parsed = useMemo(
        () =>
          parseQuickAdd(value, {
            today: defaults.today,
            projects: projects.map((project) => project.name),
          }),
        [value, defaults.today, projects],
      );

      useEffect(() => {
        if (autoFocus && inputRef.current) inputRef.current.focus();
      }, [autoFocus]);

      const due = parsed.due || defaults.due || null;
      const chips = [];
      if (due) chips.push({ key: "due", text: formatDateTime(due, defaults.today), tone: "due" });
      if (parsed.priority !== null && parsed.priority !== undefined) {
        chips.push({ key: "priority", text: `P${parsed.priority}`, tone: `p${parsed.priority}` });
      }
      if (parsed.project || defaults.projectName) {
        chips.push({ key: "project", text: `#${parsed.project || defaults.projectName}`, tone: "project" });
      }
      if (parsed.recurrence) chips.push({ key: "recurrence", text: t(`rec.${parsed.recurrence.freq}`), tone: "muted" });
      if (parsed.labels.length) chips.push({ key: "labels", text: parsed.labels.map((label) => `#${label}`).join(" "), tone: "muted" });

      const submit = () => {
        if (!parsed.title) {
          setError(t("quick.invalid"));
          return;
        }
        setError("");
        onCreate({
          title: parsed.title,
          due,
          priority: parsed.priority,
          project: parsed.project,
          labels: parsed.labels,
          recurrence: parsed.recurrence,
        });
        setValue("");
      };

      return h(
        "div",
        { className: "todo-quick" },
        h(
          "div",
          { className: `todo-quick-row${error ? " is-error" : ""}` },
          h(Icon, { name: "plus", size: 15, className: "todo-quick-plus" }),
          h("input", {
            ref: inputRef,
            className: "todo-quick-input",
            value,
            placeholder: props.placeholder || t("quick.placeholder"),
            "aria-label": t("quick.aria"),
            onChange: (event) => {
              setValue(event.target.value);
              if (error) setError("");
            },
            onKeyDown: (event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                submit();
              } else if (event.key === "Escape") {
                setValue("");
                setError("");
              }
            },
          }),
          h(
            "button",
            { type: "button", className: "todo-quick-submit", onClick: submit, title: t("quick.add") },
            h(Icon, { name: "check", size: 15 }),
            h("span", null, t("quick.add")),
          ),
        ),
        h(
          "div",
          { className: "todo-quick-foot" },
          error
            ? h("span", { className: "todo-quick-error" }, error)
            : chips.length
              ? h(
                  "span",
                  { className: "todo-quick-chips" },
                  chips.map((chip) =>
                    h("span", { key: chip.key, className: `todo-chip todo-chip-${chip.tone}` }, chip.text),
                  ),
                )
              : h("span", { className: "todo-quick-hint" }, t("quick.hint")),
        ),
      );
    }

    /* ============================ 任务行 ============================ */

    function TaskRow(props) {
      const { task, tasks, projects, today, ui } = props;
      const [expanded, setExpanded] = useState(true);
      const [completing, setCompleting] = useState(false);
      const children = useMemo(() => childrenOf(task, tasks), [task, tasks]);
      const progress = children.length ? subtaskProgress(task, tasks) : null;
      const project = projectOf(task, projects);
      const overdue = !task.done && isOverdue(task.due, today);
      const priority = priorityOf(task);
      const pinned = task.id === ui.focusedTaskId;

      const meta = [];
      if (task.due) {
        meta.push(
          h(
            "span",
            { key: "due", className: `todo-chip todo-chip-due${overdue ? " is-overdue" : ""}` },
            h(Icon, { name: "clock", size: 12 }),
            h("span", null, formatDateTime(task.due, today)),
          ),
        );
      }
      if (project) {
        meta.push(
          h(
            "span",
            { key: "project", className: "todo-chip todo-chip-project" },
            h(ProjectDot, { color: project.color }),
            h("span", null, project.name),
          ),
        );
      }
      if (Array.isArray(task.labels)) {
        task.labels.forEach((label) => {
          meta.push(h("span", { key: `label-${label}`, className: "todo-chip todo-chip-label" }, `#${label}`));
        });
      }
      if (task.recurrence) {
        meta.push(
          h(
            "span",
            { key: "recurrence", className: "todo-chip todo-chip-muted", title: recurrenceLabel(task.recurrence) },
            h(Icon, { name: "repeat", size: 12 }),
            h("span", null, recurrenceLabel(task.recurrence)),
          ),
        );
      }
      if (task.pomodoros > 0) {
        meta.push(
          h(
            "span",
            { key: "pomodoros", className: "todo-chip todo-chip-pom" },
            h(Icon, { name: "pomodoro", size: 12 }),
            h("span", null, String(task.pomodoros)),
          ),
        );
      }
      const focusMinutes = taskFocusMinutes(task);
      if (focusMinutes) {
        meta.push(
          h(
            "span",
            { key: "focus-minutes", className: "todo-chip todo-chip-focus", title: t("task.focusFor", { n: focusMinutes }) },
            t("task.focusBadge", { n: focusMinutes }),
          ),
        );
      }
      if (progress) {
        meta.push(
          h(
            "button",
            {
              key: "subtasks",
              type: "button",
              className: "todo-chip todo-chip-button",
              onClick: () => setExpanded((value) => !value),
              title: t("task.subtasksToggle"),
            },
            h(Icon, { name: expanded ? "chevron" : "chevron", size: 12, className: expanded ? "todo-chevron is-open" : "todo-chevron" }),
            h("span", null, t("task.subtasks", { done: progress.done, total: progress.total })),
          ),
        );
      }

      const toggle = () => {
        const isCompleting = !task.done;
        if (isCompleting) {
          primeAudio();
          setCompleting(true);
        }
        Promise.resolve(ui.onToggle(task)).catch(() => setCompleting(false));
      };

      return h(
        "li",
        { className: `todo-item${task.done ? " is-done" : ""}${pinned ? " is-focused" : ""}${completing ? " is-completing" : ""}` },
        h(PriorityFlag, { priority }),
        h("button", {
          type: "button",
          className: `todo-check${task.done ? " is-checked" : ""}`,
          onClick: toggle,
          title: task.done ? t("task.toggleUndone") : t("task.toggleDone"),
          "aria-label": task.done ? t("task.toggleUndone") : t("task.toggleDone"),
          "aria-pressed": Boolean(task.done),
        }, task.done ? h(Icon, { name: "check", size: 13 }) : null),
        h(
          "div",
          { className: "todo-item-main" },
          h(
            "div",
            { className: "todo-item-line" },
            h(
              "button",
              { type: "button", className: "todo-item-title", onClick: () => ui.onOpen(task), title: t("task.open") },
              task.title,
            ),
          ),
          meta.length ? h("div", { className: "todo-item-meta" }, meta) : null,
          progress && expanded
            ? h(
                "ul",
                { className: "todo-sublist" },
                children.map((child) =>
                  h(
                    "li",
                    { key: child.id, className: `todo-subitem${child.done ? " is-done" : ""}` },
                    h("button", {
                      type: "button",
                      className: `todo-check todo-check-sm${child.done ? " is-checked" : ""}`,
                      onClick: () => { if (!child.done) primeAudio(); ui.onToggle(child); },
                      "data-tip": child.done ? t("task.toggleUndone") : t("task.toggleDone"),
                      "aria-label": child.done ? t("task.toggleUndone") : t("task.toggleDone"),
                      "aria-pressed": Boolean(child.done),
                    }, child.done ? h(Icon, { name: "check", size: 11 }) : null),
                    h(
                      "button",
                      { type: "button", className: "todo-subitem-title", "data-tip": t("task.open"), onClick: () => ui.onOpen(child) },
                      child.title,
                    ),
                  ),
                ),
              )
            : null,
        ),
        h(
          "div",
          { className: "todo-item-actions" },
          h(
            "button",
            { type: "button", className: "todo-icon-btn", onClick: () => ui.onMove(task, -1), title: t("task.moveUp"), "aria-label": t("task.moveUp") },
            h(Icon, { name: "up", size: 13 }),
          ),
          h(
            "button",
            { type: "button", className: "todo-icon-btn", onClick: () => ui.onMove(task, 1), title: t("task.moveDown"), "aria-label": t("task.moveDown") },
            h(Icon, { name: "down", size: 13 }),
          ),
          h(
            "button",
            {
              type: "button",
              className: "todo-icon-btn",
              onClick: () => ui.onFocus(task),
              title: focusMinutes ? t("task.focusFor", { n: focusMinutes }) : t("task.focus"),
              "aria-label": focusMinutes ? t("task.focusFor", { n: focusMinutes }) : t("task.focus"),
            },
            h(Icon, { name: "play", size: 13 }),
          ),
          h(
            "button",
            { type: "button", className: "todo-icon-btn todo-icon-danger", onClick: () => ui.onDelete(task), title: t("detail.delete"), "aria-label": t("detail.delete") },
            h(Icon, { name: "trash", size: 13 }),
          ),
        ),
      );
    }

    function recurrenceLabel(recurrence) {
      if (!recurrence || !recurrence.freq) return "";
      const freq = recurrence.freq;
      const interval = Number(recurrence.interval) || 1;

      if (freq === "weekday") return t("rec.weekday");
      if (freq === "daily") return interval > 1 ? t("rec.everyDays", { n: interval }) : t("rec.daily");
      if (freq === "yearly") return interval > 1 ? t("rec.everyYears", { n: interval }) : t("rec.yearly");

      if (freq === "weekly") {
        const days = Array.isArray(recurrence.weekdays) ? recurrence.weekdays : [];
        if (days.length) {
          const names = days.map((day) => t(`weekday.${day}`)).join("、");
          return interval > 1 ? t("rec.everyNthWeekdays", { n: interval, days: names }) : t("rec.weekdaysOn", { days: names });
        }
        return interval > 1 ? t("rec.everyWeeks", { n: interval }) : t("rec.weekly");
      }

      if (freq === "monthly") {
        const mode = recurrence.monthMode || "date";
        if (mode === "lastDay") {
          return interval > 1 ? t("rec.everyNthMonthsLastDay", { n: interval }) : t("rec.modeLastDay");
        }
        if (mode === "nthWeekday") {
          const nth = recurrence.nth === -1 ? t("rec.lastUnit") : t("rec.nthUnit", { n: recurrence.nth });
          const weekday = t(`weekday.short.${recurrence.weekday}`);
          return interval > 1
            ? t("rec.everyNthMonthsNth", { n: interval, nth, weekday })
            : t("rec.nthWeekdayLabel", { nth, weekday });
        }
        return interval > 1 ? t("rec.everyMonths", { n: interval }) : t("rec.monthly");
      }

      return t(`rec.${freq}`);
    }

    function TaskList(props) {
      const { view, groups, total, tasks, projects, today, ui } = props;
      if (total === 0) {
        const key =
          view === "today"
            ? "empty.today"
            : view === "upcoming"
              ? "empty.upcoming"
              : view === "inbox"
                ? "empty.inbox"
                : view === "completed"
                  ? "empty.completed"
                  : view.startsWith("project:")
                    ? "empty.project"
                    : view === "search"
                      ? "empty.search"
                      : view.startsWith("calendar:")
                        ? "empty.day"
                        : ui.hasFilters
                          ? "empty.filtered"
                          : "empty.today";
        return h(Empty, { icon: view === "search" ? "search" : "inbox", text: t(key) });
      }
      return h(
        "div",
        { className: "todo-groups" },
        groups.map((group) =>
          h(
            "section",
            { key: group.key, className: `todo-group todo-group-${group.tone}` },
            h(
              "header",
              { className: "todo-group-head" },
              h("h3", null, group.label),
              h("span", { className: "todo-group-count" }, group.tasks.length),
            ),
            h(
              "ul",
              { className: "todo-list" },
              group.tasks.map((task) =>
                h(TaskRow, { key: task.id, task, tasks, projects, today, ui }),
              ),
            ),
          ),
        ),
      );
    }

    /* ============================ 左栏 ============================ */

    const NAV_ITEMS = [
      { id: "today", icon: "today" },
      { id: "upcoming", icon: "upcoming" },
      { id: "inbox", icon: "inbox" },
      { id: "completed", icon: "completed" },
    ];

    const TOOL_ITEMS = [
      { id: "calendar", icon: "calendar" },
      { id: "pomodoro", icon: "pomodoro" },
    ];

    const PROJECT_COLORS = ["tomato", "amber", "lime", "sky", "grape", "slate"];

    function Sidebar(props) {
      const { view, setView, projects, counts, stats, today, ui } = props;
      const [adding, setAdding] = useState(false);
      const [name, setName] = useState("");
      const [color, setColor] = useState("tomato");
      const [pendingDelete, setPendingDelete] = useState(null);
      const inputRef = useRef(null);

      useEffect(() => {
        if (adding && inputRef.current) inputRef.current.focus();
      }, [adding]);

      const submitProject = () => {
        const trimmed = name.trim();
        if (!trimmed) {
          setAdding(false);
          return;
        }
        ui.onCreateProject(trimmed, color);
        setName("");
        setColor("tomato");
        setAdding(false);
      };

      const navButton = (item, count) =>
        h(
          "button",
          {
            key: item.id,
            type: "button",
            className: `todo-nav-item${view === item.id ? " is-active" : ""}`,
            "data-tip": t("tip.navView", { name: t(`view.${item.id}`) }),
            onClick: () => setView(item.id),
          },
          h(Icon, { name: item.icon, size: 16 }),
          h("span", { className: "todo-nav-label" }, t(`view.${item.id}`)),
          count ? h("span", { className: "todo-nav-count" }, count > 99 ? "99+" : count) : null,
        );

      return h(
        "aside",
        { className: "todo-nav" },
        h(
          "div",
          { className: "todo-brand" },
          h("span", { className: "todo-brand-mark", "aria-hidden": "true" }, h(Logo, { size: 30 })),
          h(
            "span",
            { className: "todo-brand-text" },
            h("strong", null, t("panel.title")),
            h("span", null, t("panel.subtitle")),
          ),
        ),
        h("div", { className: "todo-nav-section" }, h("h4", null, t("nav.title")), NAV_ITEMS.map((item) => navButton(item, counts[item.id]))),
        h("div", { className: "todo-nav-section" }, TOOL_ITEMS.map((item) => navButton(item, 0))),
        h(
          "div",
          { className: "todo-nav-section todo-nav-projects" },
          h(
            "div",
            { className: "todo-nav-head" },
            h("h4", null, t("nav.projects")),
            h(
              "button",
              {
                type: "button",
                className: "todo-icon-btn",
                onClick: () => setAdding((value) => !value),
                title: t("nav.addProject"),
                "aria-label": t("nav.addProject"),
              },
              h(Icon, { name: adding ? "close" : "plus", size: 14 }),
            ),
          ),
          adding
            ? h(
                "div",
                { className: "todo-project-form" },
                h("input", {
                  ref: inputRef,
                  className: "todo-input",
                  value: name,
                  placeholder: t("nav.projectPlaceholder"),
                  onChange: (event) => setName(event.target.value),
                  onKeyDown: (event) => {
                    if (event.key === "Enter") submitProject();
                    if (event.key === "Escape") {
                      setAdding(false);
                      setName("");
                    }
                  },
                }),
                h(
                  "div",
                  { className: "todo-color-row" },
                  PROJECT_COLORS.map((value) =>
                    h("button", {
                      key: value,
                      type: "button",
                      className: `todo-color-swatch todo-color-${value}${color === value ? " is-active" : ""}`,
                      onClick: () => setColor(value),
                      title: t(`project.color.${value}`),
                      "aria-label": t(`project.color.${value}`),
                    }),
                  ),
                ),
                h(
                  "div",
                  { className: "todo-project-form-actions" },
                  h("button", { type: "button", className: "todo-btn todo-btn-sm", "data-tip": t("project.create"), onClick: submitProject }, t("project.create")),
                  h(
                    "button",
                    {
                      type: "button",
                      className: "todo-btn todo-btn-sm todo-btn-ghost",
                      "data-tip": t("project.cancel"),
                      onClick: () => {
                        setAdding(false);
                        setName("");
                      },
                    },
                    t("project.cancel"),
                  ),
                ),
              )
            : null,
          projects.length === 0
            ? h("p", { className: "todo-nav-empty" }, t("nav.noProjects"))
            : h(
                "ul",
                { className: "todo-project-list" },
                projects.map((project) => {
                  const active = view === `project:${project.id}`;
                  return h(
                    "li",
                    { key: project.id, className: `todo-project${active ? " is-active" : ""}` },
                    h(
                      "button",
                      {
                        type: "button",
                        className: "todo-project-main",
                        onClick: () => setView(`project:${project.id}`),
                        onDoubleClick: () => {
                          const next = typeof window !== "undefined" && window.prompt ? window.prompt(t("nav.projectPlaceholder"), project.name) : null;
                          if (next && next.trim()) ui.onUpdateProject(project.id, { name: next.trim() });
                        },
                        title: t("nav.rename"),
                      },
                      h(ProjectDot, { color: project.color }),
                      h("span", { className: "todo-project-name" }, project.name),
                      counts[`project:${project.id}`] ? h("span", { className: "todo-nav-count" }, counts[`project:${project.id}`]) : null,
                    ),
                    h(
                      "span",
                      { className: "todo-project-actions" },
                      h(
                        "button",
                        {
                          type: "button",
                          className: "todo-icon-btn",
                          onClick: () => ui.onCycleProjectColor(project),
                          title: t("nav.projectColor"),
                          "aria-label": t("nav.projectColor"),
                        },
                        h(ProjectDot, { color: project.color }),
                      ),
                      pendingDelete === project.id
                        ? h(
                            "button",
                            {
                              type: "button",
                              className: "todo-icon-btn todo-icon-danger",
                              onClick: () => {
                                setPendingDelete(null);
                                ui.onDeleteProject(project);
                              },
                              title: t("nav.projectDeleteConfirm", { name: project.name }),
                              "aria-label": t("nav.projectDelete"),
                            },
                            h(Icon, { name: "check", size: 13 }),
                          )
                        : h(
                            "button",
                            {
                              type: "button",
                              className: "todo-icon-btn",
                              onClick: () => setPendingDelete(project.id),
                              title: t("nav.projectDelete"),
                              "aria-label": t("nav.projectDelete"),
                            },
                            h(Icon, { name: "trash", size: 13 }),
                          ),
                      ),
                  );
                }),
              ),
        ),
        h(
          "div",
          {
            className: "todo-nav-stats",
            role: "button",
            tabIndex: 0,
            onClick: () => setView("pomodoro"),
            onKeyDown: (event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                setView("pomodoro");
              }
            },
          },
          h(
            "div",
            { className: "todo-nav-stats-top" },
            h(
              "div",
              {
                className: "todo-nav-mini-ring",
                role: "img",
                "aria-label": t("topbar.progress", { done: stats.todayCount, total: stats.goal }),
              },
              h(
                "svg",
                { width: 38, height: 38, viewBox: "0 0 38 38", "aria-hidden": "true" },
                h("circle", { cx: 19, cy: 19, r: 15, fill: "none", stroke: "var(--dsw-alias-bg-layer-3)", strokeWidth: 3.6 }),
                h("circle", {
                  cx: 19,
                  cy: 19,
                  r: 15,
                  fill: "none",
                  stroke: "var(--todo-accent)",
                  strokeWidth: 3.6,
                  strokeLinecap: "round",
                  strokeDasharray: `${stats.goalRatio * 2 * Math.PI * 15} ${2 * Math.PI * 15}`,
                  transform: "rotate(-90 19 19)",
                }),
              ),
              h("span", { className: "todo-nav-mini-num" }, `${stats.todayCount}/${stats.goal}`),
            ),
            h(
              "div",
              { className: "todo-nav-mini-info" },
              h(
                "strong",
                null,
                stats.todayMinutes >= 60
                  ? t("pom.hoursShort", { h: Math.floor(stats.todayMinutes / 60), m: stats.todayMinutes % 60 })
                  : t("pom.minutesShort", { n: stats.todayMinutes }),
              ),
              stats.streak > 0
                ? h(
                    "span",
                    { className: "todo-nav-streak-pill" },
                    h(Icon, { name: "flame", size: 11 }),
                    h("span", null, t("pom.streak", { n: stats.streak })),
                  )
                : h("span", { className: "todo-nav-goal" }, t("pom.goal", { n: stats.goal })),
            ),
          ),
          h(
            "div",
            { className: "todo-week" },
            stats.days.map((day) =>
              h(
                "span",
                { key: day.date, className: "todo-week-col", title: `${formatDue(day.date, today)} · ${day.count}` },
                h("span", {
                  className: `todo-week-bar${day.count >= stats.goal ? " is-goal" : day.count > 0 ? " is-active" : ""}`,
                  style: { height: `${Math.max(day.count ? 22 : 10, Math.min(100, (day.count / Math.max(1, stats.goal)) * 100))}%` },
                }),
                h("span", { className: "todo-week-day" }, t(`weekday.${weekdayOf(day.date)}`)),
              ),
            ),
          ),
        ),
      );
    }

    /* ============================ 顶栏 ============================ */

    function PomodoroCapsule(props) {
      const { state, onToggle, onOpen, remaining } = props;
      const modeLabel = t(MODE_KEYS[state.mode]);
      return h(
        "div",
        { className: `todo-capsule${state.running ? " is-running" : ""} todo-mode-${state.mode}` },
        h(
          "button",
          { type: "button", className: "todo-capsule-main", onClick: onOpen, "data-tip": t("pom.open"), "data-tip-kbd": "⌘⌥J" },
          h(Icon, { name: "pomodoro", size: 14 }),
          h("span", { className: "todo-capsule-mode" }, modeLabel),
          h("span", { className: "todo-capsule-time" }, formatClock(remaining)),
        ),
        h(
          "button",
          {
            type: "button",
            className: "todo-icon-btn todo-capsule-btn",
            onClick: onToggle,
            "data-tip": state.running ? t("tip.pomTogglePause") : t("tip.pomToggleStart"),
            "data-tip-kbd": "⌘⌥P",
            "aria-label": state.running ? t("pom.pause") : t("pom.start"),
          },
          h(Icon, { name: state.running ? "pause" : "play", size: 13 }),
        ),
      );
    }

    /**
     * 全局快捷键：开始/暂停番茄钟、打开待办面板。
     * 宿主 shortcuts 服务缺失或被别的插件占用同一个组合时静默跳过，不影响插件其余部分。
     */
    const SHORTCUT_TRIES = ["KeyP", "KeyJ", "KeyK"];

    function registerShortcut(shortcuts, command) {
      for (const code of SHORTCUT_TRIES) {
        const modifiers = ["primary", "alt"];
        try {
          return shortcuts.register({
            ...command,
            defaults: {
              "desktop:macos": { code, modifiers },
              "desktop:windows": { code, modifiers },
              "desktop:linux": { code, modifiers },
              "web:macos": { code, modifiers },
              "web:windows": { code, modifiers },
            },
          });
        } catch {
          /* 这个组合被占用，换下一个 */
        }
      }
      return null;
    }

    function installShortcuts(ctx) {
      if (!ctx || typeof ctx.get !== "function") return () => {};
      const disposers = [];
      let timer = null;
      let attempts = 0;

      const tryInstall = () => {
        timer = null;
        const shortcuts = ctx.get("shortcuts");
        if (!shortcuts || typeof shortcuts.register !== "function") {
          attempts += 1;
          if (attempts <= 8 && typeof setTimeout === "function") timer = setTimeout(tryInstall, 300);
          return;
        }
        const toggle = registerShortcut(shortcuts, {
          id: "dsh-todo.pomodoro.toggle",
          label: () => t("shortcut.togglePomodoro"),
          aliases: ["pomodoro", "timer", "focus"],
          regions: ["page", "editable"],
          modals: [],
          resolve: () => ({
            status: "handled",
            run: () => {
              requestNotifyPermission();
              pomodoroEngine.dispatch({ type: "toggle" });
            },
          }),
        });
        if (toggle) disposers.push(toggle);

        const open = registerShortcut(shortcuts, {
          id: "dsh-todo.panel.open",
          label: () => t("shortcut.openPanel"),
          aliases: ["todo", "tasks", "inbox"],
          regions: ["page", "editable"],
          modals: [],
          resolve: () => ({ status: "handled", run: () => openPanel() }),
        });
        if (open) disposers.push(open);
      };

      tryInstall();

      return () => {
        if (timer !== null && typeof clearTimeout === "function") clearTimeout(timer);
        timer = null;
        disposers.forEach((dispose) => {
          try {
            dispose();
          } catch {
            /* 服务已经卸载时忽略 */
          }
        });
        disposers.length = 0;
      };
    }

    /** 把主面板切到待办；layout 服务缺失时安静失败。 */
    function openPanel() {
      try {
        const layout = clientCtx && typeof clientCtx.get === "function" ? clientCtx.get("layout") : null;
        if (layout && typeof layout.selectPanel === "function") {
          layout.selectPanel(PANEL_ID);
        }
      } catch {
        /* 没有 layout 服务（例如预览页）时只保留当前页面 */
      }
    }

    /**
     * 侧边栏左下角的常驻番茄钟（sidebar.footer.action）：每个界面都可见。
     *  - 宽栏：一行状态条（进度环 + 模式 + 任务名 + 读数 + 开始/暂停 + 跳过）；
     *  - 收起栏（56px 图标轨）：进度环 + 番茄图标 + 秒数，单击开始/暂停。
     * 状态与主面板共用同一个 pomodoroEngine；任务名是打开待办面板的入口。
     */
    function PomodoroFooterTimer(props) {
      const wide = !(props && props.wide === false);
      useLocaleTick();
      const data = useStore(dataStore);
      const [, force] = useState(0);
      useEffect(() => {
        dataStore.load().catch(() => {});
        const release = pomodoroEngine.retain();
        const unsubscribe = pomodoroEngine.subscribe(() => force((value) => value + 1));
        return () => {
          unsubscribe();
          release();
        };
      }, []);

      const settings = normalizedSettings(data.settings || DEFAULT_SETTINGS);
      // 不要把引擎配置写回放在渲染期：空闲态下 configure 会产生新状态并广播，
      // 广播触发本组件重渲染又再次写回，形成渲染期死循环（第一个番茄结束后组件消失）。
      // 放进 effect，只在设置或任务真正变化时同步一次。
      useEffect(() => {
        pomodoroEngine.setSettings(data.settings || DEFAULT_SETTINGS);
        pomodoroEngine.setTasks(data.tasks);
      }, [data.settings, data.tasks]);

      const pom = pomodoroEngine.get();
      const task = pom.taskId ? data.tasks.find((item) => item.id === pom.taskId) : null;
      // 任务级覆盖时满值即被覆盖的分钟数，进度环才不会一开始就掉一截。
      const total = Math.max(1, (pom.mode === "focus" && pom.focusMinutes ? pom.focusMinutes : modeMinutes(pom.mode, settings)) * 60000);
      const remaining = pomodoroRemaining(pom, Date.now());
      const ratio = Math.min(1, Math.max(0, 1 - remaining / total));
      const timerText = formatClock(remaining);
      const modeLabel = t(MODE_KEYS[pom.mode]);
      const isBreak = pom.mode !== "focus";
      const idle = !pom.running && !isBreak && remaining >= total - 500;
      const timerLabel = `${modeLabel} ${timerText}`;
      const theme = resolveThemeId(settings.theme);
      const toggleLabel = pom.running ? t("pom.pause") : idle ? t("pom.start") : t("pom.resume");
      const toggleTip = pom.running ? t("tip.pomTogglePause") : idle ? t("tip.pomToggleStart") : t("tip.pomToggleResume");

      function toggleTimer() {
        requestNotifyPermission();
        pomodoroEngine.dispatch({ type: "toggle" });
      }

      const renderRing = (size, strokeWidth, radius) => {
        const c = 2 * Math.PI * radius;
        const center = size / 2;
        return h(
          "svg",
          { width: size, height: size, viewBox: `0 0 ${size} ${size}`, focusable: "false" },
          h("circle", {
            cx: center,
            cy: center,
            r: radius,
            fill: "none",
            stroke: "currentColor",
            strokeOpacity: idle ? 0.16 : 0.24,
            strokeWidth,
          }),
          h("circle", {
            cx: center,
            cy: center,
            r: radius,
            fill: "none",
            stroke: "var(--todo-footer-accent)",
            strokeWidth,
            strokeLinecap: "round",
            strokeDasharray: `${c} ${c}`,
            strokeDashoffset: String(c * (1 - ratio)),
            transform: `rotate(-90 ${center} ${center})`,
          }),
        );
      };

      if (!wide) {
        return h(
          "div",
          {
            className: `todo-footer-rail todo-footer-rail-${pom.mode}${pom.running ? " is-running" : ""}${idle ? " is-idle" : ""}`,
            role: "group",
            "aria-label": timerLabel,
            "data-todo-theme": theme,
          },
          h(
            "button",
            {
              type: "button",
              className: "todo-footer-rail-btn",
              onClick: toggleTimer,
              "data-tip": `${timerLabel} · ${toggleLabel}`,
              "data-tip-kbd": "⌘⌥P",
              "aria-label": toggleLabel,
            },
            h("span", { className: "todo-footer-rail-ring", "aria-hidden": "true" }, renderRing(32, 2, 14)),
            h("span", { className: "todo-footer-rail-glyph", "aria-hidden": "true" }, h(Icon, { name: "pomodoro", size: 15 })),
            idle ? null : h("span", { className: "todo-footer-rail-time", "aria-hidden": "true" }, timerText),
          ),
        );
      }

      return h(
        "div",
        {
          className: `todo-footer-timer todo-footer-timer-${pom.mode}${pom.running ? " is-running" : ""}${idle ? " is-idle" : ""}`,
          role: "group",
          "aria-label": timerLabel,
          "data-todo-theme": theme,
        },
        h(
          "button",
          {
            type: "button",
            className: "todo-footer-timer-main",
            onClick: openPanel,
            "data-tip": t("pom.open"),
            "data-tip-kbd": "⌘⌥J",
            "aria-label": t("pom.open"),
          },
          h("span", { className: "todo-footer-timer-ring", "aria-hidden": "true" }, renderRing(16, 2, 6.5)),
          h("span", { className: "todo-footer-timer-mode" }, modeLabel),
          !isBreak && task ? h("span", { className: "todo-footer-timer-task", title: task.title }, task.title) : null,
          h("span", { className: "todo-footer-timer-readout" }, timerText),
        ),
        h(
          "button",
          {
            type: "button",
            className: "todo-footer-timer-act todo-footer-timer-play",
            onClick: toggleTimer,
            "data-tip": toggleTip,
            "data-tip-kbd": "⌘⌥P",
            "aria-label": toggleLabel,
          },
          h(Icon, { name: pom.running ? "pause" : "play", size: 13 }),
        ),
        pom.running
          ? h(
              "button",
              {
                type: "button",
                className: "todo-footer-timer-act todo-footer-timer-skip",
                onClick: () => pomodoroEngine.dispatch({ type: "skip" }),
                "data-tip": t("tip.pomSkip"),
                "aria-label": t("pom.skip"),
              },
              h(Icon, { name: "skip", size: 13 }),
            )
          : null,
      );
    }

    function TopBar(props) {
      const { view, projects, today, stats, pomodoro, ui, calendarMonth } = props;
      const [, force] = useState(0);
      useEffect(() => pomodoroEngine.subscribe(() => force((value) => value + 1)), []);
      const pomodoroState = pomodoroEngine.get();
      const [now, setNow] = useState(Date.now());
      useEffect(() => {
        if (!pomodoroState.running) return undefined;
        const timer = setInterval(() => setNow(Date.now()), 1000);
        return () => clearInterval(timer);
      }, [pomodoroState.running]);

      const [year, month, day] = today.split("-").map(Number);
      const todayLabel = t("date.monthDayWeekday", {
        month: t(`date.monthShort.${month}`),
        day,
        weekday: t(`weekday.short.${weekdayOf(today)}`),
      });

      return h(
        "header",
        { className: "todo-topbar" },
        h(
          "div",
          { className: "todo-topbar-title" },
          h(
            "div",
            { className: "todo-topbar-heading" },
            h("h1", null, viewTitle(view, projects)),
            h("span", { className: "todo-topbar-date" }, `${year} · ${todayLabel}`),
          ),
          h("div", { className: "todo-topbar-progress" }, h(Progress, { done: stats.done, total: stats.total })),
        ),
        h(
          "div",
          { className: "todo-topbar-tools" },
          h(
            "label",
            { className: "todo-search" },
            h(Icon, { name: "search", size: 14 }),
            h("input", {
              className: "todo-search-input",
              value: ui.query,
              placeholder: t("topbar.searchPlaceholder"),
              "aria-label": t("topbar.searchAria"),
              onChange: (event) => ui.setQuery(event.target.value),
              onKeyDown: (event) => {
                if (event.key === "Escape") ui.setQuery("");
              },
            }),
          ),
          h(
            "div",
            { className: "todo-filters", role: "group", "aria-label": t("topbar.priorityFilter") },
            PRIORITY_VALUES.map((priority) =>
              h(
                "button",
                {
                  key: priority,
                  type: "button",
                  className: `todo-filter todo-priority-p${priority}${ui.priorities.includes(priority) ? " is-active" : ""}`,
                  onClick: () => ui.togglePriority(priority),
                  "data-tip": t("tip.filterPrio", { n: priority }),
                  "aria-pressed": ui.priorities.includes(priority),
                },
                `P${priority}`,
              ),
            ),
            h(
              "button",
              {
                type: "button",
                className: `todo-filter todo-filter-none${ui.priorities.includes(PRIORITY_NONE) ? " is-active" : ""}`,
                onClick: () => ui.togglePriority(PRIORITY_NONE),
                "data-tip": t("detail.priorityNone"),
                "aria-pressed": ui.priorities.includes(PRIORITY_NONE),
              },
              "—",
            ),
            ui.priorities.length
              ? h(
                  "button",
                  { type: "button", className: "todo-link-btn", "data-tip": t("topbar.clearFilter"), onClick: () => ui.setPriorities([]) },
                  t("topbar.clearFilter"),
                )
              : null,
          ),
          h(
            "button",
            {
              type: "button",
              className: "todo-icon-btn todo-open-settings",
              onClick: ui.onOpenSettings,
              "data-tip": t("tip.funSettings"),
              "aria-label": t("topbar.settings"),
            },
            h(Icon, { name: "settings", size: 15 }),
          ),
          h(
            "button",
            {
              type: "button",
              className: "todo-icon-btn todo-refresh",
              onClick: ui.onRefresh,
              "data-tip": t("topbar.refresh"),
              "aria-label": t("topbar.refresh"),
            },
            h(Icon, { name: "repeat", size: 14 }),
          ),
          h(PomodoroCapsule, {
            state: pomodoroState,
            remaining: pomodoroRemaining(pomodoroState, now),
            onToggle: ui.onTogglePomodoro,
            onOpen: () => ui.setView("pomodoro"),
          }),
          h(
            "select",
            {
              className: "todo-view-select",
              value: view.startsWith("project:") || view === "calendar" ? view : view,
              "aria-label": t("nav.collapsed"),
              onChange: (event) => ui.setView(event.target.value),
            },
            NAV_ITEMS.map((item) => h("option", { key: item.id, value: item.id }, t(`view.${item.id}`))),
            TOOL_ITEMS.map((item) => h("option", { key: item.id, value: item.id }, t(`view.${item.id}`))),
            projects.map((project) => h("option", { key: project.id, value: `project:${project.id}` }, project.name)),
          ),
        ),
      );
    }

    /* ============================ 详情抽屉 ============================ */

    function TaskDetail(props) {
      const { task, tasks, projects, today, ui } = props;
      const [title, setTitle] = useState(task.title);
      const [labels, setLabels] = useState((task.labels || []).join(", "));
      const [note, setNote] = useState(task.note || "");
      const [subtask, setSubtask] = useState("");
      const [editingSubtaskId, setEditingSubtaskId] = useState(null);
      const [subtaskDraft, setSubtaskDraft] = useState("");
      const [focusInput, setFocusInput] = useState(String(taskFocusMinutes(task) ?? ""));
      const [saving, setSaving] = useState(false);
      const [saveError, setSaveError] = useState(false);
      const saveQueueRef = useRef(Promise.resolve());
      const savesInFlightRef = useRef(0);
      const subtaskInputRef = useRef(null);
      const editingSubtaskRef = useRef(null);
      const children = childrenOf(task, tasks);

      useEffect(() => {
        setTitle(task.title);
        setLabels((task.labels || []).join(", "));
        setNote(task.note || "");
        setFocusInput(String(taskFocusMinutes(task) ?? ""));
        setSaveError(false);
        editingSubtaskRef.current = null;
        setEditingSubtaskId(null);
        setSubtaskDraft("");
      }, [task.id]);

      // 进入编辑后把光标放到末尾：多数改动是追加或改次数（X 2 → X 3）。
      useEffect(() => {
        if (editingSubtaskId === null) return;
        const input = subtaskInputRef.current;
        if (!input) return;
        input.focus();
        try {
          input.setSelectionRange(input.value.length, input.value.length);
        } catch {
          /* 某些环境不支持选区操作，聚焦本身已经够用 */
        }
      }, [editingSubtaskId]);

      const normalizedLabels = () => [...new Set(
        labels
          .split(/[,，]/)
          .map((label) => label.trim())
          .filter(Boolean),
      )].slice(0, 10);
      const pendingChanges = () => {
        const changes = {};
        const trimmed = title.trim();
        const nextLabels = normalizedLabels();
        if (trimmed && trimmed !== task.title) changes.title = trimmed;
        if (nextLabels.join("|") !== (task.labels || []).join("|")) changes.labels = nextLabels;
        if (note !== (task.note || "")) changes.note = note;
        return changes;
      };
      const dirty = Object.keys(pendingChanges()).length > 0;

      const commit = (changes) => {
        savesInFlightRef.current += 1;
        setSaving(true);
        const request = async () => {
          setSaveError(false);
          try {
            await ui.onUpdate(task.id, changes);
            return true;
          } catch {
            setSaveError(true);
            return false;
          }
        };
        const queued = saveQueueRef.current.then(request, request);
        saveQueueRef.current = queued.catch(() => {});
        return queued.finally(() => {
          savesInFlightRef.current -= 1;
          if (savesInFlightRef.current === 0) setSaving(false);
        });
      };
      const saveNow = async () => {
        const changes = pendingChanges();
        if (!Object.keys(changes).length) return true;
        const ok = await commit(changes);
        if (ok && changes.labels) setLabels(changes.labels.join(", "));
        return ok;
      };

      useEffect(() => {
        const onKeyDown = (event) => {
          if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
            event.preventDefault();
            saveNow();
          }
        };
        window.addEventListener("keydown", onKeyDown);
        return () => window.removeEventListener("keydown", onKeyDown);
      });

      const commitTitle = () => {
        const trimmed = title.trim();
        if (!trimmed) {
          setTitle(task.title);
          return;
        }
        if (trimmed !== task.title) commit({ title: trimmed });
      };

      /** 自定义专注时长：留空 = 跟随全局；非法值回退到当前值。 */
      const commitFocusInput = () => {
        const raw = String(focusInput).trim();
        const current = taskFocusMinutes(task);
        if (!raw) {
          if (current !== null) commit({ focusMinutes: null });
          return;
        }
        const minutes = Number(raw);
        if (!Number.isInteger(minutes) || minutes < 1 || minutes > 180) {
          setFocusInput(String(current ?? ""));
          return;
        }
        if (minutes !== current) commit({ focusMinutes: minutes });
      };

      const commitLabels = () => {
        const next = [...new Set(
          labels
            .split(/[,，]/)
            .map((label) => label.trim())
            .filter(Boolean),
        )].slice(0, 10);
        setLabels(next.join(", "));
        const current = (task.labels || []).join("|");
        if (next.join("|") !== current) commit({ labels: next });
      };

      const commitNote = () => {
        if (note !== (task.note || "")) commit({ note });
      };

      const commitDue = (date, time) => {
        if (!date) commit({ due: null });
        else commit({ due: { date, time: time || null } });
      };

      const commitRecurrence = (freq) => {
        if (!freq || freq === "none") {
          commit({ recurrence: null });
          return;
        }
        const prev = task.recurrence || {};
        const next = { freq, interval: Number(prev.interval) || 1 };
        if (freq === "weekday") next.interval = 1;
        if (freq === "weekly" && Array.isArray(prev.weekdays) && prev.weekdays.length) next.weekdays = prev.weekdays;
        if (freq === "monthly") {
          const mode = prev.monthMode || "date";
          next.monthMode = mode;
          if (mode === "nthWeekday") {
            next.nth = prev.nth ?? 2;
            next.weekday = prev.weekday ?? 1;
          }
        }
        commit({ recurrence: next });
      };

      const commitInterval = (value) => {
        const interval = Math.min(30, Math.max(1, Math.round(Number(value) || 1)));
        if (!task.recurrence) return;
        commit({ recurrence: { ...task.recurrence, interval } });
      };

      const commitWeekdays = (day) => {
        if (!task.recurrence || task.recurrence.freq !== "weekly") return;
        const current = Array.isArray(task.recurrence.weekdays) ? task.recurrence.weekdays.slice() : [];
        const idx = current.indexOf(day);
        if (idx >= 0) current.splice(idx, 1);
        else current.push(day);
        current.sort((a, b) => a - b);
        const next = { ...task.recurrence };
        if (current.length) next.weekdays = current;
        else delete next.weekdays;
        commit({ recurrence: next });
      };

      const commitMonthMode = (mode) => {
        if (!task.recurrence || task.recurrence.freq !== "monthly") return;
        const next = { ...task.recurrence, monthMode: mode };
        if (mode === "nthWeekday") {
          next.nth = task.recurrence.nth ?? 2;
          next.weekday = task.recurrence.weekday ?? 1;
        } else {
          delete next.nth;
          delete next.weekday;
        }
        commit({ recurrence: next });
      };

      const commitNth = (value) => {
        if (!task.recurrence) return;
        commit({ recurrence: { ...task.recurrence, nth: Number(value) } });
      };

      const commitRecurWeekday = (value) => {
        if (!task.recurrence) return;
        commit({ recurrence: { ...task.recurrence, weekday: Number(value) } });
      };

      const addSubtask = () => {
        const trimmed = subtask.trim();
        if (!trimmed) return;
        ui.onAddSubtask(task, trimmed);
        setSubtask("");
      };

      const startSubtaskEdit = (child) => {
        editingSubtaskRef.current = child.id;
        setSubtaskDraft(child.title);
        setEditingSubtaskId(child.id);
      };

      const stopSubtaskEdit = (id) => {
        if (editingSubtaskRef.current !== id) return;
        editingSubtaskRef.current = null;
        setEditingSubtaskId(null);
        setSubtaskDraft("");
      };

      /** 子任务改名：立即落盘，和勾选 / 删除 / 新增同一条路径，不进顶部保存队列。 */
      const commitSubtaskTitle = (child) => {
        const next = subtaskDraft.trim();
        if (!next || next === child.title) {
          stopSubtaskEdit(child.id);
          return;
        }
        Promise.resolve(ui.onUpdate(child.id, { title: next }))
          .then(() => stopSubtaskEdit(child.id))
          .catch(() => {
            // 失败保留输入与编辑态，重新聚焦后可直接 Enter 重试。
            if (editingSubtaskRef.current !== child.id) return;
            const input = subtaskInputRef.current;
            if (!input) return;
            input.focus();
            try {
              input.setSelectionRange(input.value.length, input.value.length);
            } catch {
              /* 忽略选区失败 */
            }
          });
      };

      return h(
        "div",
        { className: "todo-drawer-overlay", onMouseDown: (event) => {
            if (event.target === event.currentTarget) ui.onClose();
          } },
        h(
          "aside",
          { className: "todo-drawer", role: "dialog", "aria-modal": "true", "aria-label": t("detail.title") },
          h(
            "header",
            { className: "todo-drawer-head" },
            h(
              "div",
              { className: "todo-drawer-headline" },
              h("h2", null, t("detail.title")),
              h("span", { className: `todo-save-state${saving ? " is-saving" : ""}${saveError ? " is-error" : ""}${dirty ? " is-dirty" : ""}` }, saving ? t("detail.saving") : saveError ? t("detail.saveFailed") : dirty ? t("detail.unsaved") : t("detail.saved")),
            ),
            h(
              "div",
              { className: "todo-drawer-actions" },
              h(
                "button",
                {
                  type: "button",
                  className: "todo-btn todo-btn-sm todo-drawer-save",
                  disabled: saving || (!dirty && !saveError),
                  onMouseDown: (event) => event.preventDefault(),
                  onClick: saveNow,
                  title: `${t("detail.save")} (⌘/Ctrl + Enter)`,
                },
                saving ? t("detail.saving") : saveError ? t("detail.retry") : t("detail.save"),
              ),
              h(
                "button",
                { type: "button", className: "todo-icon-btn", onClick: ui.onClose, title: t("detail.close"), "aria-label": t("detail.close") },
                h(Icon, { name: "close", size: 15 }),
              ),
            ),
          ),
          h(
            "div",
            { className: "todo-drawer-body" },
            h(
              "label",
              { className: "todo-field" },
              h("span", { className: "todo-field-label" }, t("detail.taskTitle")),
              h("input", {
                className: "todo-input todo-input-title",
                value: title,
                onChange: (event) => setTitle(event.target.value),
                onBlur: commitTitle,
                onKeyDown: (event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    commitTitle();
                    event.currentTarget.blur();
                  }
                },
              }),
            ),
            h(
              "label",
              { className: "todo-field" },
              h("span", { className: "todo-field-label" }, t("detail.note")),
              h("textarea", {
                className: "todo-textarea",
                rows: 4,
                value: note,
                placeholder: t("detail.notePlaceholder"),
                onChange: (event) => setNote(event.target.value),
                onBlur: commitNote,
              }),
            ),
            h(
              "div",
              { className: "todo-field" },
              h("span", { className: "todo-field-label" }, t("detail.due")),
              h(
                "div",
                { className: "todo-due-row" },
                h("input", {
                  type: "date",
                  className: "todo-input",
                  value: task.due && task.due.date ? task.due.date : "",
                  "aria-label": t("detail.dueDate"),
                  onChange: (event) => commitDue(event.target.value, task.due && task.due.time),
                }),
                h("input", {
                  type: "time",
                  className: "todo-input todo-input-time",
                  value: task.due && task.due.time ? task.due.time : "",
                  "aria-label": t("detail.dueTime"),
                  onChange: (event) => {
                    const date = task.due && task.due.date ? task.due.date : today;
                    commitDue(date, event.target.value);
                  },
                }),
                task.due
                  ? h(
                      "button",
                      { type: "button", className: "todo-link-btn", "data-tip": t("detail.clearDue"), onClick: () => commit({ due: null }) },
                      t("detail.clearDue"),
                    )
                  : null,
              ),
            ),
            h(
              "div",
              { className: "todo-field" },
              h("span", { className: "todo-field-label" }, t("detail.priority")),
              h(
                "div",
                { className: "todo-segment" },
                h(
                  "button",
                  {
                    type: "button",
                    className: `todo-segment-btn${task.priority == null ? " is-active" : ""}`,
                    "data-tip": t("detail.priorityNone"),
                    onClick: () => commit({ priority: null }),
                  },
                  t("detail.priorityNone"),
                ),
                PRIORITY_VALUES.map((priority) =>
                  h(
                    "button",
                    {
                      key: priority,
                      type: "button",
                      className: `todo-segment-btn todo-priority-p${priority}${task.priority === priority ? " is-active" : ""}`,
                      "data-tip": t("task.priority", { n: priority }),
                      onClick: () => commit({ priority }),
                    },
                    `P${priority}`,
                  ),
                ),
              ),
            ),
            h(
              "div",
              { className: "todo-field" },
              h(
                "div",
                { className: "todo-field-head" },
                h("span", { className: "todo-field-label" }, t("detail.focusMinutes")),
                h("span", { className: "todo-field-aside" }, t("detail.focusFollow")),
              ),
              h(
                "div",
                { className: "todo-focus-row" },
                FOCUS_MINUTE_PRESETS.map((minutes) =>
                  h(
                    "button",
                    {
                      key: minutes,
                      type: "button",
                      className: `todo-segment-btn${taskFocusMinutes(task) === minutes ? " is-active" : ""}`,
                      "data-tip": t("tip.detailFocusPreset", { n: minutes }),
                      onClick: () => {
                        setFocusInput(String(minutes));
                        commit({ focusMinutes: minutes });
                      },
                    },
                    `${minutes}′`,
                  ),
                ),
                h(
                  "button",
                  {
                    type: "button",
                    className: `todo-segment-btn${taskFocusMinutes(task) ? "" : " is-active"}`,
                    "data-tip": t("tip.detailFocusDefault"),
                    onClick: () => {
                      setFocusInput("");
                      commit({ focusMinutes: null });
                    },
                  },
                  t("detail.focusDefault"),
                ),
                h("input", {
                  type: "number",
                  min: 1,
                  max: 180,
                  className: "todo-input todo-input-num todo-focus-input",
                  value: focusInput,
                  placeholder: String(ui.globalFocusMinutes ?? 25),
                  "aria-label": t("detail.focusCustom"),
                  onChange: (event) => setFocusInput(event.target.value),
                  onBlur: commitFocusInput,
                  onKeyDown: (event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      commitFocusInput();
                      event.currentTarget.blur();
                    }
                  },
                }),
                h("span", { className: "todo-field-aside todo-focus-unit" }, t("detail.focusUnit")),
              ),
            ),
            h(
              "label",
              { className: "todo-field" },
              h("span", { className: "todo-field-label" }, t("detail.project")),
              h(
                "select",
                {
                  className: "todo-input",
                  value: task.projectId || "",
                  onChange: (event) => commit({ projectId: event.target.value || null }),
                },
                h("option", { value: "" }, t("detail.projectNone")),
                projects.map((item) => h("option", { key: item.id, value: item.id }, item.name)),
              ),
            ),
            h(
              "label",
              { className: "todo-field" },
              h("span", { className: "todo-field-label" }, t("detail.labels")),
              h("input", {
                className: "todo-input",
                value: labels,
                placeholder: t("detail.labelsPlaceholder"),
                onChange: (event) => setLabels(event.target.value),
                onBlur: commitLabels,
                onKeyDown: (event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    commitLabels();
                  }
                },
              }),
            ),
            h(
              "div",
              { className: "todo-field" },
              h("span", { className: "todo-field-label" }, t("detail.recurrence")),
              h(
                "div",
                { className: "todo-due-row" },
                h(
                  "select",
                  {
                    className: "todo-input",
                    value: task.recurrence ? task.recurrence.freq : "none",
                    onChange: (event) => commitRecurrence(event.target.value),
                  },
                  ["none", "daily", "weekday", "weekly", "monthly", "yearly"].map((freq) =>
                    h("option", { key: freq, value: freq }, t(`rec.${freq}`)),
                  ),
                ),
                task.recurrence && task.recurrence.freq !== "weekday"
                  ? h("input", {
                      type: "number",
                      min: 1,
                      max: 30,
                      className: "todo-input todo-input-time",
                      value: task.recurrence.interval || 1,
                      "aria-label": t("detail.recurrenceInterval"),
                      onChange: (event) => commitInterval(event.target.value),
                    })
                  : null,
              ),
              task.recurrence && task.recurrence.freq === "weekly"
                ? h(
                    "div",
                    { className: "todo-due-row" },
                    h(
                      "div",
                      { className: "todo-segment" },
                      [1, 2, 3, 4, 5, 6, 0].map((day) => {
                        const active = Array.isArray(task.recurrence.weekdays) && task.recurrence.weekdays.includes(day);
                        return h(
                          "button",
                          {
                            key: day,
                            type: "button",
                            className: `todo-segment-btn${active ? " is-active" : ""}`,
                            "data-tip": t(`weekday.short.${day}`),
                            onClick: () => commitWeekdays(day),
                          },
                          t(`weekday.${day}`),
                        );
                      }),
                    ),
                    h(
                      "span",
                      { className: "todo-field-aside" },
                      Array.isArray(task.recurrence.weekdays) && task.recurrence.weekdays.length
                        ? recurrenceLabel(task.recurrence)
                        : t("rec.weekdaysHint"),
                    ),
                  )
                : null,
              task.recurrence && task.recurrence.freq === "monthly"
                ? h(
                    "div",
                    { className: "todo-due-row" },
                    h(
                      "select",
                      {
                        className: "todo-input",
                        value: task.recurrence.monthMode || "date",
                        onChange: (event) => commitMonthMode(event.target.value),
                      },
                      [
                        ["date", "rec.modeDate"],
                        ["lastDay", "rec.modeLastDay"],
                        ["nthWeekday", "rec.modeNthWeekday"],
                      ].map(([mode, key]) => h("option", { key: mode, value: mode }, t(key))),
                    ),
                    task.recurrence.monthMode === "nthWeekday"
                      ? h(
                          "select",
                          {
                            className: "todo-input todo-input-time",
                            value: String(task.recurrence.nth ?? 2),
                            "aria-label": t("rec.nthLabel"),
                            onChange: (event) => commitNth(event.target.value),
                          },
                          [
                            ["1", t("rec.nthUnit", { n: 1 })],
                            ["2", t("rec.nthUnit", { n: 2 })],
                            ["3", t("rec.nthUnit", { n: 3 })],
                            ["4", t("rec.nthUnit", { n: 4 })],
                            ["-1", t("rec.lastUnit")],
                          ].map(([value, label]) => h("option", { key: value, value }, label)),
                        )
                      : null,
                    task.recurrence.monthMode === "nthWeekday"
                      ? h(
                          "select",
                          {
                            className: "todo-input todo-input-time",
                            value: String(task.recurrence.weekday ?? 1),
                            "aria-label": t("rec.weekdayPick"),
                            onChange: (event) => commitRecurWeekday(event.target.value),
                          },
                          [1, 2, 3, 4, 5, 6, 0].map((day) =>
                            h("option", { key: day, value: String(day) }, t(`weekday.short.${day}`)),
                          ),
                        )
                      : null,
                  )
                : null,
              task.recurrence && task.recurrence.freq !== "weekly"
                ? h("span", { className: "todo-field-aside" }, recurrenceLabel(task.recurrence))
                : null,
            ),
            h(
              "div",
              { className: "todo-field" },
              h(
                "div",
                { className: "todo-field-head" },
                h("span", { className: "todo-field-label" }, t("detail.subtasks")),
                h("span", { className: "todo-field-aside" }, `${children.filter((child) => child.done).length}/${children.length}`),
              ),
              h(
                "ul",
                { className: "todo-drawer-subtasks" },
                children.map((child) => {
                  const editing = editingSubtaskId === child.id;
                  return h(
                    "li",
                    { key: child.id, className: `todo-drawer-subtask${child.done ? " is-done" : ""}${editing ? " is-editing" : ""}` },
                    h("button", {
                      type: "button",
                      className: `todo-check todo-check-sm${child.done ? " is-checked" : ""}`,
                      onClick: () => { if (!child.done) primeAudio(); ui.onToggle(child); },
                      "data-tip": child.done ? t("task.toggleUndone") : t("task.toggleDone"),
                      "aria-pressed": Boolean(child.done),
                      "aria-label": child.done ? t("task.toggleUndone") : t("task.toggleDone"),
                    }, child.done ? h(Icon, { name: "check", size: 11 }) : null),
                    editing
                      ? h("input", {
                          key: "editor",
                          ref: subtaskInputRef,
                          className: "todo-input todo-drawer-subtask-input",
                          value: subtaskDraft,
                          "aria-label": t("detail.subtaskTitle"),
                          onChange: (event) => setSubtaskDraft(event.target.value),
                          onBlur: () => {
                            if (editingSubtaskRef.current === child.id) commitSubtaskTitle(child);
                          },
                          onKeyDown: (event) => {
                            // 中文输入法组词时按 Enter 只确认候选，不提交改名。
                            if (event.nativeEvent && event.nativeEvent.isComposing) return;
                            if (event.key === "Enter") {
                              event.preventDefault();
                              commitSubtaskTitle(child);
                            } else if (event.key === "Escape") {
                              event.preventDefault();
                              stopSubtaskEdit(child.id);
                            }
                          },
                        })
                      : h(
                          "button",
                          {
                            type: "button",
                            className: "todo-drawer-subtask-title",
                            onClick: () => startSubtaskEdit(child),
                            title: t("detail.subtaskEditHint"),
                            "aria-label": t("detail.subtaskEdit", { title: child.title }),
                          },
                          child.title,
                        ),
                    h(
                      "button",
                      {
                        type: "button",
                        className: "todo-icon-btn todo-icon-danger",
                        onClick: () => ui.onDelete(child),
                        title: t("detail.delete"),
                        "aria-label": t("detail.delete"),
                      },
                      h(Icon, { name: "close", size: 12 }),
                    ),
                  );
                }),
              ),
              h(
                "div",
                { className: "todo-subtask-add" },
                h("input", {
                  className: "todo-input",
                  value: subtask,
                  placeholder: t("detail.subtaskPlaceholder"),
                  onChange: (event) => setSubtask(event.target.value),
                  onKeyDown: (event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      addSubtask();
                    }
                  },
                }),
                h(
                  "button",
                  { type: "button", className: "todo-btn todo-btn-sm", "data-tip": t("detail.subtaskAdd"), onClick: addSubtask },
                  h(Icon, { name: "plus", size: 13 }),
                  h("span", null, t("detail.subtaskAdd")),
                ),
              ),
            ),
            h(
              "div",
              { className: "todo-drawer-pom" },
              h(
                "div",
                null,
                h("strong", null, t("detail.pomodoros", { n: task.pomodoros || 0 })),
                h("span", { className: "todo-field-aside" }, t("detail.saveHint")),
              ),
              h(
                "button",
                {
                  type: "button",
                  className: "todo-btn todo-btn-sm",
                  "data-tip": taskFocusMinutes(task) ? t("task.focusFor", { n: taskFocusMinutes(task) }) : t("detail.startFocus"),
                  onClick: () => ui.onStartFocus(task),
                },
                h(Icon, { name: "play", size: 13 }),
                h(
                  "span",
                  null,
                  taskFocusMinutes(task)
                    ? t("task.focusFor", { n: taskFocusMinutes(task) })
                    : t("detail.startFocus"),
                ),
              ),
            ),
            h(
              "p",
              { className: "todo-drawer-meta" },
              t("detail.created", {
                date: `${formatDue(localDate(task.createdAt), today)} ${clockOf(task.createdAt)}`,
              }),
            ),
          ),
          h(
            "footer",
            { className: "todo-drawer-foot" },
            h(
              "button",
              {
                type: "button",
                className: "todo-btn todo-btn-danger",
                "data-tip": t("detail.delete"),
                onClick: () => ui.onDelete(task),
              },
              h(Icon, { name: "trash", size: 14 }),
              h("span", null, t("detail.delete")),
            ),
          ),
        ),
      );
    }

    /* ============================ 番茄钟视图 ============================ */

    function PomodoroRing(props) {
      const ratio = Math.max(0, Math.min(1, props.ratio));
      const radius = 74;
      const circumference = 2 * Math.PI * radius;
      return h(
        "svg",
        { className: "todo-pom-ring", viewBox: "0 0 180 180", "aria-hidden": "true" },
        h("circle", { cx: 90, cy: 90, r: radius, className: "todo-pom-ring-track" }),
        h("circle", {
          cx: 90,
          cy: 90,
          r: radius,
          className: "todo-pom-ring-fill",
          strokeDasharray: circumference,
          strokeDashoffset: circumference * (1 - ratio),
        }),
      );
    }

    function ThemePicker(props) {
      const { settings, ui } = props;
      const currentTheme = themeById(settings.theme);
      const currentIndex = THEMES.findIndex((theme) => theme.id === currentTheme.id);
      const [open, setOpen] = useState(false);
      const [activeIndex, setActiveIndex] = useState(currentIndex);
      const triggerRef = useRef(null);
      const listRef = useRef(null);

      useEffect(() => {
        if (!open) return undefined;
        const selected = listRef.current && listRef.current.querySelector(`[data-theme-id="${THEMES[activeIndex].id}"]`);
        if (selected && typeof selected.focus === "function") selected.focus();
        const closeOnOutsidePointer = (event) => {
          const target = event.target;
          const trigger = triggerRef.current;
          const list = listRef.current;
          if (trigger && list && !trigger.contains(target) && !list.contains(target)) setOpen(false);
        };
        window.addEventListener("pointerdown", closeOnOutsidePointer);
        return () => window.removeEventListener("pointerdown", closeOnOutsidePointer);
      }, [open, activeIndex]);

      const closeAndRestoreFocus = () => {
        setOpen(false);
        if (triggerRef.current && typeof triggerRef.current.focus === "function") triggerRef.current.focus();
      };
      const moveActive = (delta) => {
        setActiveIndex((index) => (index + delta + THEMES.length) % THEMES.length);
      };
      const chooseTheme = (id) => {
        closeAndRestoreFocus();
        if (id !== currentTheme.id) ui.onTheme(id).catch(() => {});
      };
      const onTriggerKeyDown = (event) => {
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault();
          setActiveIndex((currentIndex + (event.key === "ArrowDown" ? 1 : -1) + THEMES.length) % THEMES.length);
          setOpen(true);
        } else if (event.key === "Escape") {
          event.preventDefault();
          closeAndRestoreFocus();
        }
      };
      const onOptionKeyDown = (event, index, id) => {
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault();
          moveActive(event.key === "ArrowDown" ? 1 : -1);
        } else if (event.key === "Home" || event.key === "End") {
          event.preventDefault();
          setActiveIndex(event.key === "Home" ? 0 : THEMES.length - 1);
        } else if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          chooseTheme(id);
        } else if (event.key === "Escape") {
          event.preventDefault();
          closeAndRestoreFocus();
        } else {
          setActiveIndex(index);
        }
      };

      return h(
        "div",
        { className: "todo-theme-picker" },
        h("span", { className: "todo-theme-label" }, t("settings.theme")),
        h(
          "button",
          {
            ref: triggerRef,
            type: "button",
            className: "todo-theme-trigger",
            "data-tip": t("tip.themePick"),
            "aria-haspopup": "listbox",
            "aria-expanded": open,
            "aria-label": t("settings.themeSelect"),
            onClick: () => {
              setActiveIndex(currentIndex);
              setOpen((value) => !value);
            },
            onKeyDown: onTriggerKeyDown,
          },
          h("span", { className: `todo-theme-swatch todo-theme-swatch-${currentTheme.id}`, "aria-hidden": "true" }),
          h("span", { className: "todo-theme-trigger-name" }, t(currentTheme.nameKey)),
          h(Icon, { name: "chevron", size: 14, className: `todo-theme-chevron${open ? " is-open" : ""}` }),
        ),
        open
          ? h(
              "div",
              { ref: listRef, className: "todo-theme-list", role: "listbox", "aria-label": t("settings.themeSelect") },
              THEMES.map((theme, index) =>
                h(
                  "button",
                  {
                    key: theme.id,
                    type: "button",
                    role: "option",
                    "data-theme-id": theme.id,
                    "data-tip": t("tip.themeOpt", { name: t(theme.nameKey) }),
                    "aria-selected": theme.id === currentTheme.id,
                    tabIndex: index === activeIndex ? 0 : -1,
                    className: `todo-theme-option${theme.id === currentTheme.id ? " is-selected" : ""}`,
                    onFocus: () => setActiveIndex(index),
                    onClick: () => chooseTheme(theme.id),
                    onKeyDown: (event) => onOptionKeyDown(event, index, theme.id),
                  },
                  h("span", { className: `todo-theme-swatch todo-theme-swatch-${theme.id}`, "aria-hidden": "true" }),
                  h("span", null, t(theme.nameKey)),
                  theme.id === currentTheme.id ? h(Icon, { name: "check", size: 15, className: "todo-theme-check" }) : null,
                ),
              ),
            )
          : null,
      );
    }

    const FUN_WIDGET_ITEMS = [
      { id: "terrarium", icon: "sprout", tone: "accent", titleKey: "pom.fun.terrarium", descKey: "pom.fun.terrariumDesc" },
      { id: "buddy", icon: "bichon", tone: "terra", titleKey: "pom.fun.buddy", descKey: "pom.fun.buddyDesc" },
      { id: "none", icon: "ban", tone: "muted", titleKey: "pom.fun.none", descKey: "pom.fun.noneDesc" },
    ];

    function FunWidgetPicker(props) {
      const { settings, ui } = props;
      const current = resolveFunWidget(settings && settings.funWidget);
      return h(
        "div",
        { className: "todo-fun-picker-block" },
        h("span", { className: "todo-theme-label" }, t("settings.funWidget")),
        h(
          "div",
          { className: "todo-fun-picker-list", role: "radiogroup", "aria-label": t("settings.funWidget") },
          FUN_WIDGET_ITEMS.map((item) => {
            const selected = item.id === current;
            return h(
              "button",
              {
                key: item.id,
                type: "button",
                role: "radio",
                "aria-checked": selected,
                "data-fun-id": item.id,
                "data-tip": t("tip.funOpt", { name: t(item.titleKey) }),
                className: `todo-fun-picker-opt${selected ? " is-selected" : ""}`,
                onClick: () => {
                  if (!selected) ui.onSettings({ funWidget: item.id });
                },
              },
              h(
                "span",
                { className: `todo-fun-picker-icon is-${item.tone}`, "aria-hidden": "true" },
                h(Icon, { name: item.icon, size: 15 }),
              ),
              h(
                "span",
                { className: "todo-fun-picker-copy" },
                h("strong", null, t(item.titleKey)),
                h("span", null, t(item.descKey)),
              ),
              selected ? h(Icon, { name: "check", size: 15, className: "todo-fun-picker-check" }) : h("span", null),
            );
          }),
        ),
      );
    }

    function CompanionFloatPicker(props) {
      const { settings, ui } = props;
      const current = resolveCompanionFloat(settings && settings.companionFloat);
      return h(
        "div",
        { className: "todo-float-picker-block" },
        h("span", { className: "todo-theme-label" }, t("settings.companionFloat")),
        h(
          "div",
          { className: "todo-float-seg", role: "radiogroup", "aria-label": t("settings.companionFloat") },
          COMPANION_FLOATS.map((mode) => {
            const active = mode === current;
            return h(
              "button",
              {
                key: mode,
                type: "button",
                role: "radio",
                "aria-checked": active,
                "data-float-mode": mode,
                "data-tip": t(`tip.floatOpt.${mode}`),
                className: `todo-float-seg-btn${active ? " is-active" : ""}`,
                onClick: () => {
                  if (!active) ui.onSettings({ companionFloat: mode });
                },
              },
              t(`settings.float.${mode}`),
            );
          }),
        ),
        h("p", { className: "todo-float-picker-hint" }, t("settings.companionHint")),
      );
    }

    function SyncSettingsSection() {
      const [status, setStatus] = useState(null);
      const [pair, setPair] = useState(null);
      const [phase, setPhase] = useState("idle");
      const [error, setError] = useState(false);

      useEffect(() => {
        request("sync/status").then(setStatus).catch(() => setError(true));
      }, []);

      useEffect(() => {
        if (!pair) return undefined;
        const interval = window.setInterval(async () => {
          try {
            const next = await request("sync/pair/poll", {});
            if (next.status === "paired") {
              setStatus(await request("sync/status"));
              setPair(null);
              setPhase("idle");
            } else if (next.status === "expired") {
              setPair(null);
              setPhase("expired");
            }
          } catch {
            setError(true);
          }
        }, 5000);
        return () => window.clearInterval(interval);
      }, [pair]);

      async function start() {
        setError(false);
        setPhase("loading");
        try {
          setPair(await request("sync/pair/start", {}));
          setPhase("waiting");
        } catch {
          setError(true);
          setPhase("idle");
        }
      }

      async function unpair() {
        try {
          await request("sync/unpair", {});
          setStatus(await request("sync/status"));
          setPair(null);
          setError(false);
        } catch {
          setError(true);
        }
      }

      return h("section", { className: "todo-settings-section" },
        h("h3", null, t("sync.title")),
        status?.paired
          ? h(React.Fragment, null,
              h("p", { className: "todo-settings-drawer-hint" }, t("sync.paired")),
              h("button", { type: "button", className: "todo-btn todo-btn-sm todo-btn-ghost", "data-tip": t("sync.unpair"), onClick: unpair }, t("sync.unpair")),
              h("p", { className: "todo-settings-drawer-hint" }, t("sync.unpairHint")),
            )
          : h(React.Fragment, null,
              h("p", { className: "todo-settings-drawer-hint" }, t("sync.local")),
              pair
                ? h(React.Fragment, null,
                    h("p", { className: "todo-settings-drawer-hint" }, t("sync.instruction")),
                    h("strong", { style: { display: "block", fontSize: 28, letterSpacing: ".18em", margin: "14px 0" } }, `${pair.userCode.slice(0, 3)} ${pair.userCode.slice(3)}`),
                    h("p", { className: "todo-settings-drawer-hint" }, t("sync.waiting")),
                  )
                : h("button", { type: "button", className: "todo-btn todo-btn-sm", "data-tip": t("sync.connect"), disabled: phase === "loading", onClick: start }, t("sync.connect")),
              phase === "expired" ? h("p", { className: "todo-settings-drawer-hint" }, t("sync.expired")) : null,
            ),
        error ? h("p", { role: "alert", className: "todo-settings-drawer-hint" }, t("sync.error")) : null,
      );
    }

    function PluginSettingsDrawer(props) {
      const { settings, ui, onClose } = props;
      useEffect(() => {
        const closeOnEscape = (event) => {
          if (event.key === "Escape") onClose();
        };
        window.addEventListener("keydown", closeOnEscape);
        return () => window.removeEventListener("keydown", closeOnEscape);
      }, [onClose]);

      return h(
        "div",
        { className: "todo-settings-overlay", role: "presentation", onMouseDown: (event) => event.target === event.currentTarget && onClose() },
        h(
          "section",
          { className: "todo-settings-drawer", role: "dialog", "aria-modal": "true", "aria-labelledby": "todo-plugin-settings-title" },
          h(
            "header",
            { className: "todo-settings-drawer-head" },
            h("h2", { id: "todo-plugin-settings-title" }, t("settings.title")),
            h(
              "button",
              { type: "button", className: "todo-icon-btn", onClick: onClose, "data-tip": t("settings.close"), "aria-label": t("settings.close") },
              h(Icon, { name: "close", size: 16 }),
            ),
          ),
          h(
            "div",
            { className: "todo-settings-drawer-body" },
            h("p", { className: "todo-settings-drawer-hint" }, t("pom.settingsHint")),
            h(
              "section",
              { className: "todo-settings-section" },
              h("h3", null, t("pom.settings")),
              h(
                "div",
                { className: "todo-settings-grid" },
                h(SettingNumber, { label: t("settings.focusMinutes"), value: settings.focusMinutes, min: 1, max: 180, onChange: (value) => ui.onSettings({ focusMinutes: value }) }),
                h(SettingNumber, { label: t("settings.shortBreakMinutes"), value: settings.shortBreakMinutes, min: 1, max: 60, onChange: (value) => ui.onSettings({ shortBreakMinutes: value }) }),
                h(SettingNumber, { label: t("settings.longBreakMinutes"), value: settings.longBreakMinutes, min: 1, max: 120, onChange: (value) => ui.onSettings({ longBreakMinutes: value }) }),
                h(SettingNumber, { label: t("settings.longBreakEvery"), value: settings.longBreakEvery, min: 2, max: 12, onChange: (value) => ui.onSettings({ longBreakEvery: value }) }),
                h(SettingNumber, { label: t("settings.dailyGoal"), value: settings.dailyGoal, min: 1, max: 40, onChange: (value) => ui.onSettings({ dailyGoal: value }) }),
                h(
                  "label",
                  { className: "todo-setting todo-setting-toggle" },
                  h("span", null, t("settings.autoStartNext")),
                  h("input", { type: "checkbox", checked: Boolean(settings.autoStartNext), onChange: (event) => ui.onSettings({ autoStartNext: event.target.checked }) }),
                ),
                h(
                  "label",
                  { className: "todo-setting todo-setting-toggle todo-setting-complete" },
                  h("span", { className: "todo-setting-text" }, t("settings.completeSound"), h("em", { className: "todo-setting-hint" }, t("settings.completeSoundHint"))),
                  h(
                    "span",
                    { className: "todo-setting-actions" },
                    h("input", { type: "checkbox", checked: settings.completeSound === true, onChange: (event) => ui.onSettings({ completeSound: event.target.checked }) }),
                    h("button", { type: "button", className: "todo-btn todo-btn-sm todo-btn-ghost", "data-tip": t("tip.soundTest"), onClick: playCompletionChime }, t("settings.soundTest")),
                  ),
                ),
                h(
                  "label",
                  { className: "todo-setting todo-setting-toggle todo-setting-sound" },
                  h("span", { className: "todo-setting-text" }, t("settings.sound"), h("em", { className: "todo-setting-hint" }, t("settings.soundHint"))),
                  h(
                    "span",
                    { className: "todo-setting-actions" },
                    h("input", { type: "checkbox", checked: settings.sound === true, onChange: (event) => ui.onSettings({ sound: event.target.checked }) }),
                    h("button", { type: "button", className: "todo-btn todo-btn-sm todo-btn-ghost", "data-tip": t("tip.soundTest"), onClick: playChime }, t("settings.soundTest")),
                  ),
                ),
                h(
                  "label",
                  { className: "todo-setting todo-setting-toggle todo-setting-tick" },
                  h("span", { className: "todo-setting-text" }, t("settings.tickSound"), h("em", { className: "todo-setting-hint" }, t("settings.tickSoundHint"))),
                  h(
                    "span",
                    { className: "todo-setting-actions" },
                    h("input", { type: "checkbox", checked: settings.tickSound === true, onChange: (event) => ui.onSettings({ tickSound: event.target.checked }) }),
                    h("button", { type: "button", className: "todo-btn todo-btn-sm todo-btn-ghost", "data-tip": t("tip.soundTest"), onClick: playTickPreview }, t("settings.soundTest")),
                  ),
                ),
              ),
            ),
            h(
              "section",
              { className: "todo-settings-section todo-settings-appearance" },
              h("h3", null, t("settings.appearance")),
              h(ThemePicker, { settings, ui }),
              h(FunWidgetPicker, { settings, ui }),
              h(CompanionFloatPicker, { settings, ui }),
            ),
            h(SyncSettingsSection),
          ),
        ),
      );
    }

    const RECEIPT_ZIG_TOP = (() => {
      let d = "M0,8 ";
      for (let x = 0; x < 320; x += 10) d += `L${x + 5},0 L${x + 10},8 `;
      return `${d}L320,0 L0,0 Z`;
    })();
    const RECEIPT_ZIG_BOT = (() => {
      let d = "M0,0 ";
      for (let x = 0; x < 320; x += 10) d += `L${x + 5},8 L${x + 10},0 `;
      return `${d}L320,8 L0,8 Z`;
    })();
    const RECEIPT_BAR_PATTERN = [2, 1, 1, 2, 3, 1, 2, 1, 1, 3, 2, 1, 2, 2, 1, 3, 1, 1, 2, 1, 3, 1, 2, 1, 1, 2];

    const CIRCLED_NUMS = ["①", "②", "③", "④", "⑤"];
    const companionPopoutListeners = new Set();
    let companionPopoutState = { pipOpen: false, pinnedInPage: false };

    function setCompanionPopoutState(patch) {
      companionPopoutState = { ...companionPopoutState, ...patch };
      companionPopoutListeners.forEach((fn) => {
        try {
          fn();
        } catch {
          /* Ignore listener errors */
        }
      });
    }

    function isCompanionPopoutOpen() {
      return Boolean(companionPopoutState.pipOpen || companionPopoutState.pinnedInPage);
    }

    function canOpenPiP() {
      return typeof window !== "undefined" && Boolean(window.documentPictureInPicture && typeof window.documentPictureInPicture.requestWindow === "function");
    }

    function ForestCanvas(props) {
      const { trees, selectedId, onSelect, fullscreen, running, nextIndex, groveIndex, groveCount, onOpenFullscreen } = props;
      const sorted = useMemo(() => (trees || []).slice().sort((a, b) => a.yPct - b.yPct), [trees]);
      const baseW = fullscreen ? 108 : 50;
      const yMin = fullscreen ? 46 : 54;
      const yMax = fullscreen ? 96 : 97;
      const stageStyle = undefined;
      const fireflies = [
        [18, 60], [36, 56], [58, 64], [78, 52], [28, 74], [66, 72],
      ];

      return h(
        "div",
        {
          className: fullscreen ? "todo-fs-forest-canvas" : "todo-forest-scene",
          onClick: !fullscreen && onOpenFullscreen ? onOpenFullscreen : undefined,
          role: !fullscreen ? "button" : undefined,
          tabIndex: !fullscreen ? 0 : undefined,
          "aria-label": !fullscreen ? t("pom.forest.openFull") : undefined,
          onKeyDown: !fullscreen && onOpenFullscreen
            ? (ev) => {
                if (ev.key === "Enter" || ev.key === " ") {
                  ev.preventDefault();
                  onOpenFullscreen();
                }
              }
            : undefined,
        },
        !fullscreen
          ? h(
              React.Fragment,
              null,
              h("img", { className: "todo-forest-bg-img is-light", src: apiUrl("assets/forest-bg-light.webp"), alt: "", "aria-hidden": "true", draggable: false }),
              h("img", { className: "todo-forest-bg-img is-dark", src: apiUrl("assets/forest-bg-dark.webp"), alt: "", "aria-hidden": "true", draggable: false }),
              h(
                "div",
                { className: "todo-forest-overlay-top" },
              h(
                "span",
                { className: "todo-forest-chip" },
                t("pom.forest.groveBadge", { grove: groveIndex + 1, count: sorted.length, cap: FOREST_GROVE_CAPACITY }),
              ),
              running
                ? h(
                    "span",
                    { className: "todo-forest-chip" },
                    h("span", { className: "todo-forest-live-dot", "aria-hidden": "true" }),
                    t("pom.forest.growingNext", { n: nextIndex }),
                  )
                : null,
              ),
            )
          : null,
        sorted.length === 0
          ? h("div", { className: "todo-forest-empty" }, t("pom.forest.empty"))
          : sorted.map((tr, idx) => {
              const yNorm = (tr.yPct - 52) / 44;
              const yPos = yMin + Math.max(0, Math.min(1, yNorm)) * (yMax - yMin);
              const w = Math.round(baseW * (0.58 + tr.depth * 0.72) * tr.durFactor);
              const isSelected = selectedId === tr.id;
              return h(
                "div",
                {
                  key: tr.id,
                  className: `todo-forest-tree${tr.depth < 0.28 ? " is-far" : ""}${tr.isToday ? " is-today" : ""}${isSelected ? " is-selected" : ""}`,
                  style: {
                    left: `${tr.xPct.toFixed(1)}%`,
                    top: `${yPos.toFixed(1)}%`,
                    width: `${w}px`,
                    zIndex: 10 + idx,
                  },
                  onMouseEnter: () => onSelect && onSelect(tr.id),
                  onClick: (ev) => {
                    if (fullscreen) {
                      ev.stopPropagation();
                      if (onSelect) onSelect(tr.id);
                    } else if (onSelect) {
                      onSelect(tr.id);
                    }
                  },
                },
                h("span", { className: "todo-forest-shadow", "aria-hidden": "true" }),
                h("img", {
                  className: "todo-forest-tree-img",
                  src: apiUrl(`assets/tree-${tr.species}.webp`),
                  alt: `#${tr.index} ${tr.taskTitle}`,
                  draggable: false,
                  loading: fullscreen ? "eager" : "lazy",
                }),
              );
            }),
        fireflies.map(([fx, fy], idx) =>
          h("span", {
            key: idx,
            className: "todo-forest-firefly",
            style: { left: `${fx}%`, top: `${fy}%` },
            "aria-hidden": "true",
          }),
        ),
        !fullscreen
          ? h(
              "span",
              { className: "todo-companion-expand-hint", "aria-hidden": "true" },
              h(Icon, { name: "expand", size: 12 }),
              t("pom.forest.expandHint"),
            )
          : null,
      );
    }

    function LibraryShelves(props) {
      const { shelves, selectedId, onSelect, filterProj, fullscreen, running, bookHeight, overlapPx, jumpRef, initialFloor } = props;
      const wrapRef = useRef(null);
      const rowHeight = fullscreen ? 132 : 92;
      const defaultViewport = fullscreen ? 640 : 276;
      const [windowRange, setWindowRange] = useState(() => {
        const initScroll = Math.max(0, shelves.length * rowHeight - defaultViewport);
        return computeVisibleShelfRange(shelves.length, initScroll, defaultViewport, rowHeight, 3);
      });

      const syncRange = useCallback(() => {
        const el = wrapRef.current;
        const st = el ? el.scrollTop : 0;
        const vh = el && el.clientHeight > 0 ? el.clientHeight : defaultViewport;
        const next = computeVisibleShelfRange(shelves.length, st, vh, rowHeight, 3);
        setWindowRange((prev) =>
          prev.start === next.start && prev.end === next.end && prev.topSpacer === next.topSpacer && prev.bottomSpacer === next.bottomSpacer
            ? prev
            : next,
        );
      }, [shelves.length, rowHeight, defaultViewport]);

      useEffect(() => {
        const el = wrapRef.current;
        if (el) {
          if (initialFloor && initialFloor >= 1 && initialFloor <= shelves.length) {
            el.scrollTop = (initialFloor - 1) * rowHeight;
          } else {
            el.scrollTop = el.scrollHeight;
          }
          syncRange();
        }
      }, [shelves.length, fullscreen, initialFloor, rowHeight, syncRange]);

      useEffect(() => {
        if (!jumpRef) return undefined;
        jumpRef.current = {
          scrollToTop: () => {
            if (wrapRef.current) {
              wrapRef.current.scrollTop = 0;
              syncRange();
            }
          },
          scrollToBottom: () => {
            if (wrapRef.current) {
              wrapRef.current.scrollTop = wrapRef.current.scrollHeight;
              syncRange();
            }
          },
          scrollToFloor: (floorNum) => {
            if (wrapRef.current) {
              const clamped = Math.max(1, Math.min(shelves.length, Number(floorNum) || 1));
              wrapRef.current.scrollTop = (clamped - 1) * rowHeight;
              syncRange();
            }
          },
        };
        return () => {
          jumpRef.current = null;
        };
      }, [jumpRef, syncRange]);

      const lastWithBooks = useMemo(() => {
        for (let i = shelves.length - 1; i >= 0; i -= 1) {
          if (shelves[i].books.length > 0) return i;
        }
        return 0;
      }, [shelves]);

      const visibleShelves = shelves.slice(windowRange.start, windowRange.end);

      return h(
        "div",
        {
          ref: wrapRef,
          className: fullscreen ? "todo-fs-shelves-list" : "todo-lib-shelves",
          onScroll: syncRange,
        },
        windowRange.topSpacer > 0
          ? h("div", { className: "todo-lib-spacer", style: { height: `${windowRange.topSpacer}px` }, "aria-hidden": "true" })
          : null,
        visibleShelves.map((shelf, relIdx) => {
          const absIdx = windowRange.start + relIdx;
          return h(
            React.Fragment,
            { key: shelf.floor },
            h(
              "div",
              { className: fullscreen ? "todo-fs-shelf-row" : "todo-lib-shelf-row" },
              h("span", { className: "todo-lib-floor-tag" }, `${shelf.floor}F`),
              shelf.books.map((b, bIdx) => {
                const isSelected = selectedId === b.id;
                const isMatch = !filterProj || b.projectId === filterProj;
                return h(
                  "div",
                  {
                    key: b.id,
                    className: `todo-lib-book${isSelected ? " is-selected" : ""}${filterProj ? (isMatch ? " is-hl" : " is-dimmed") : ""}`,
                    style: {
                      height: `${Math.round(bookHeight * b.hRatio)}px`,
                      marginRight: `-${overlapPx}px`,
                      zIndex: 2 + bIdx,
                    },
                    onMouseEnter: () => onSelect && onSelect(b.id),
                    onClick: (ev) => {
                      if (fullscreen) {
                        ev.stopPropagation();
                        if (onSelect) onSelect(b.id);
                      } else if (onSelect) {
                        onSelect(b.id);
                      }
                    },
                  },
                  h("img", {
                    src: apiUrl(`assets/book-${b.sprite}.webp`),
                    alt: `${b.code} ${b.taskTitle}`,
                    draggable: false,
                    loading: fullscreen ? "eager" : "lazy",
                  }),
                  b.isToday ? h("span", { className: "todo-lib-ribbon", "aria-hidden": "true" }) : null,
                );
              }),
              running && absIdx === lastWithBooks
                ? h("span", { className: "todo-lib-book-ghost", "aria-hidden": "true" })
                : null,
            ),
            h("div", { className: "todo-lib-plank", "aria-hidden": "true" }),
          );
        }),
        windowRange.bottomSpacer > 0
          ? h("div", { className: "todo-lib-spacer", style: { height: `${windowRange.bottomSpacer}px` }, "aria-hidden": "true" })
          : null,
      );
    }

    function CompanionFullscreenModal(props) {
      const { kind, forest, library, state, boundTask, groveIdx, setGroveIdx, selectedId, onSelect, onClose, initialScale } = props;
      const [filterProj, setFilterProj] = useState(null);
      const [activeRegion, setActiveRegion] = useState(null);
      const [scale, setScale] = useState(initialScale === "macro" ? "macro" : "detail");
      const [jumpFloorInput, setJumpFloorInput] = useState(String(library.floorCount));
      const [targetFloor, setTargetFloor] = useState(null);
      const shelfJumpRef = useRef(null);

      useEffect(() => {
        setJumpFloorInput(String(library.floorCount));
      }, [library.floorCount]);

      useEffect(() => {
        const onKey = (ev) => {
          if (ev.key === "Escape") onClose();
        };
        if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
          window.addEventListener("keydown", onKey);
          return () => window.removeEventListener("keydown", onKey);
        }
        return undefined;
      }, [onClose]);

      if (kind === "terrarium") {
        const shownForest = useMemo(
          () => (activeRegion ? filterForestByRegion(forest, activeRegion) : forest),
          [forest, activeRegion],
        );
        const safeIdx = Math.max(0, Math.min(shownForest.groves.length - 1, groveIdx));
        const activeGrove = shownForest.groves[safeIdx] || { groveIndex: 0, trees: [] };
        const activeTree =
          activeGrove.trees.find((item) => item.id === selectedId) ||
          activeGrove.trees[activeGrove.trees.length - 1] ||
          null;
        const macro = useMemo(() => buildForestMacroModel(forest), [forest]);
        const regionClass = scale === "detail" && activeRegion ? ` is-region-${activeRegion}` : "";
        const headerTitle =
          scale === "macro"
            ? t("pom.macro.forest.title")
            : activeRegion
              ? `${t("pom.fun.terrarium")} · ${t(`pom.macro.forest.${activeRegion}`)}`
              : t("pom.forest.fullTitle");

        const scaleSwitcher = h(
          "div",
          { className: "todo-fs-scale-seg", role: "tablist" },
          h(
            "button",
            {
              type: "button",
              role: "tab",
              "aria-selected": scale === "macro",
              className: `todo-fs-scale-btn${scale === "macro" ? " is-active" : ""}`,
              "data-tip": t("pom.macro.forest.tabMacro"),
              onClick: () => setScale("macro"),
            },
            t("pom.macro.forest.tabMacro"),
          ),
          h(
            "button",
            {
              type: "button",
              role: "tab",
              "aria-selected": scale === "detail",
              className: `todo-fs-scale-btn${scale === "detail" ? " is-active" : ""}`,
              "data-tip": t("pom.macro.forest.tabDetail"),
              onClick: () => setScale("detail"),
            },
            t("pom.macro.forest.tabDetail"),
          ),
        );

        return h(
          "div",
          {
            className: `todo-fs-overlay todo-fs-forest${scale === "macro" ? " is-macro" : ""}${regionClass}`,
            role: "dialog",
            "aria-modal": "true",
            "aria-label": headerTitle,
          },
          scale === "macro"
            ? h("img", { className: "todo-forest-bg-img is-light", src: apiUrl("assets/macro-forest-map.webp"), alt: "", "aria-hidden": "true", draggable: false })
            : h(
                React.Fragment,
                null,
                h("img", { className: "todo-forest-bg-img is-light", src: apiUrl("assets/forest-bg-light.webp"), alt: "", "aria-hidden": "true", draggable: false }),
                h("img", { className: "todo-forest-bg-img is-dark", src: apiUrl("assets/forest-bg-dark.webp"), alt: "", "aria-hidden": "true", draggable: false }),
                activeRegion ? h("div", { className: "todo-forest-region-wash", "aria-hidden": "true" }) : null,
              ),
          h(
            "header",
            { className: "todo-fs-topbar" },
            h(
              "div",
              { className: "todo-fs-title-pill" },
              h(Icon, { name: "sprout", size: 15 }),
              h("span", null, headerTitle),
              h(
                "span",
                { className: "todo-fun-tag" },
                t("pom.forest.countPill", {
                  tier: activeRegion ? t(`pom.macro.species.${activeRegion}`) : t(shownForest.tierKey),
                  n: shownForest.totalTrees,
                }),
              ),
            ),
            scaleSwitcher,
            h(
              "div",
              { className: "todo-fs-controls" },
              scale === "detail" && activeRegion
                ? h(
                    "button",
                    {
                      type: "button",
                      className: "todo-fs-btn",
                      "data-tip": t("pom.macro.forest.allRegions"),
                      onClick: () => {
                        setActiveRegion(null);
                        setGroveIdx(Math.max(0, forest.groves.length - 1));
                      },
                    },
                    t("pom.macro.forest.allRegions"),
                  )
                : null,
              shownForest.groves.length > 1
                ? h(
                    "div",
                    { className: "todo-fs-pager" },
                    h(
                      "button",
                      {
                        type: "button",
                        className: "todo-fs-btn todo-fs-pager-btn",
                        disabled: safeIdx <= 0,
                        "data-tip": t("pom.forest.prevGrove"),
                        "aria-label": t("pom.forest.prevGrove"),
                        onClick: () => {
                          setGroveIdx(Math.max(0, safeIdx - 1));
                          setScale("detail");
                        },
                      },
                      "‹",
                    ),
                    h(
                      "span",
                      { className: "todo-fs-btn is-static" },
                      t("pom.forest.grovePager", { grove: safeIdx + 1, total: shownForest.groves.length, count: activeGrove.trees.length, cap: shownForest.capacity }),
                    ),
                    h(
                      "button",
                      {
                        type: "button",
                        className: "todo-fs-btn todo-fs-pager-btn",
                        disabled: safeIdx >= shownForest.groves.length - 1,
                        "data-tip": t("pom.forest.nextGrove"),
                        "aria-label": t("pom.forest.nextGrove"),
                        onClick: () => {
                          setGroveIdx(Math.min(shownForest.groves.length - 1, safeIdx + 1));
                          setScale("detail");
                        },
                      },
                      "›",
                    ),
                    safeIdx < shownForest.groves.length - 1
                      ? h(
                          "button",
                          {
                            type: "button",
                            className: "todo-fs-btn is-active",
                            "data-tip": t("pom.forest.latestGrove"),
                            onClick: () => {
                              setGroveIdx(shownForest.groves.length - 1);
                              setScale("detail");
                            },
                          },
                          t("pom.forest.latestGrove"),
                        )
                      : null,
                  )
                : h(
                    "span",
                    { className: "todo-fs-btn is-static" },
                    t("pom.forest.groveBadge", { grove: 1, count: activeGrove.trees.length, cap: shownForest.capacity }),
                  ),
              h(
                "button",
                {
                  type: "button",
                  className: "todo-fs-btn",
                  onClick: onClose,
                  "data-tip": t("pom.companion.exitFull"),
                  "aria-label": t("pom.companion.exitFull"),
                },
                h(Icon, { name: "close", size: 13 }),
                t("pom.companion.exitFull"),
              ),
            ),
          ),
          scale === "macro"
            ? h(
                "div",
                { className: "todo-macro-stage" },
                macro.regions.map((r) =>
                  h(
                    "button",
                    {
                      key: r.id,
                      type: "button",
                      className: `todo-macro-pin${r.active ? " is-active" : ""}`,
                      style: { left: `${r.x}%`, top: `${r.y}%` },
                      "data-tip": t("pom.macro.forest.enterRegion"),
                      onClick: () => {
                        setActiveRegion(r.id);
                        setGroveIdx(Math.max(0, r.groves - 1));
                        setScale("detail");
                      },
                    },
                    h("span", { className: "todo-macro-pin-dot", style: { background: r.color } }),
                    h(
                      "span",
                      { className: "todo-macro-pin-copy" },
                      h("strong", null, t(r.key)),
                      h("span", null, t("pom.macro.forest.regionMeta", { count: r.count, groves: r.groves })),
                    ),
                  ),
                ),
                h(
                  "aside",
                  { className: "todo-macro-card" },
                  h("h3", null, t("pom.macro.forest.cardTitle", { n: macro.totalTrees })),
                  macro.breakdown.map((b) =>
                    h(
                      "div",
                      { key: b.id, className: "todo-macro-stat" },
                      h("div", { className: "todo-macro-stat-row" }, h("span", null, t(b.speciesKey)), h("b", null, t("pom.macro.forest.treeUnit", { n: b.count }))),
                      h("div", { className: "todo-macro-bar-track" }, h("div", { className: "todo-macro-bar-fill", style: { width: `${Math.max(b.count > 0 ? 4 : 0, b.pct)}%`, background: b.color } })),
                    ),
                  ),
                  h("p", { className: "todo-macro-hint" }, t("pom.macro.forest.cardHint")),
                ),
              )
            : h(ForestCanvas, {
                trees: activeGrove.trees,
                selectedId: activeTree ? activeTree.id : null,
                onSelect,
                fullscreen: true,
                running: state.running && state.mode === "focus",
                nextIndex: forest.totalTrees + 1,
                groveIndex: safeIdx,
                groveCount: shownForest.groves.length,
              }),
          h(
            "div",
            { className: "todo-fs-bottom-dock" },
            scale === "macro"
              ? h(
                  React.Fragment,
                  null,
                  h("span", { className: "todo-companion-proj-dot", style: { background: "var(--todo-accent)" } }),
                  h("strong", null, t("pom.macro.forest.dockSummary", { n: macro.totalTrees, groves: forest.groves.length, hours: macro.totalHours })),
                  h("span", { className: "todo-fs-dock-accent" }, t("pom.forest.todayPlanted", { n: forest.todayTrees })),
                )
              : activeTree
                ? h(
                    React.Fragment,
                    null,
                    h("span", { className: "todo-companion-proj-dot", style: { background: activeTree.projectColor } }),
                    h("strong", null, `#${activeTree.index} · ${activeTree.taskTitle}`),
                    h(
                      "span",
                      { className: "todo-fs-dock-meta" },
                      `${activeTree.projectName} · ${t(activeTree.speciesKey)} · ${activeTree.minutes} ${t("pom.minUnit")} · ${activeTree.timeLabel}`,
                    ),
                    h("span", { className: "todo-fs-dock-accent" }, t("pom.forest.todayPlanted", { n: shownForest.todayTrees })),
                  )
                : h(
                    "span",
                    { className: "todo-fs-dock-meta" },
                    activeRegion ? t("pom.macro.forest.regionEmpty", { name: t(`pom.macro.forest.${activeRegion}`) }) : t("pom.forest.empty"),
                  ),
          ),
        );
      }

      // Fullscreen Grand Library
      const shownLibrary = useMemo(
        () => (filterProj ? buildWingLibraryModel(library, filterProj) : { ...library, wingIndex: 0, wingProject: null }),
        [library, filterProj],
      );
      const activeBook =
        shownLibrary.books.find((item) => item.id === selectedId) ||
        shownLibrary.books[shownLibrary.books.length - 1] ||
        null;
      const nextText = shownLibrary.nextTier
        ? t("pom.library.nextGoal", { name: t(shownLibrary.nextTier.key), target: shownLibrary.nextTier.target, left: shownLibrary.nextTier.remaining })
        : t("pom.library.grandReached", { n: shownLibrary.totalBooks });
      const libMacro = useMemo(() => buildLibraryMacroModel(library), [library]);
      const wingSlotKey = shownLibrary.wingIndex ? `pom.macro.lib.wing${shownLibrary.wingIndex}` : null;
      const libHeaderTitle =
        scale === "macro"
          ? t("pom.macro.lib.title")
          : shownLibrary.wingProject && wingSlotKey
            ? `${shownLibrary.wingProject.name} · ${t(wingSlotKey)}`
            : t("pom.library.fullTitle");
      const wingClass = scale === "detail" && shownLibrary.wingIndex ? ` is-wing-${shownLibrary.wingIndex}` : "";

      const jumpToFloorNumber = (num) => {
        const clamped = Math.max(1, Math.min(library.floorCount, Number(num) || 1));
        setTargetFloor(clamped);
        setScale("detail");
        if (shelfJumpRef.current) shelfJumpRef.current.scrollToFloor(clamped);
      };

      const libScaleSwitcher = h(
        "div",
        { className: "todo-fs-scale-seg is-lib", role: "tablist" },
        h(
          "button",
          {
            type: "button",
            role: "tab",
            "aria-selected": scale === "macro",
            className: `todo-fs-scale-btn${scale === "macro" ? " is-active" : ""}`,
            "data-tip": t("pom.macro.lib.tabMacro"),
            onClick: () => setScale("macro"),
          },
          t("pom.macro.lib.tabMacro"),
        ),
        h(
          "button",
          {
            type: "button",
            role: "tab",
            "aria-selected": scale === "detail",
            className: `todo-fs-scale-btn${scale === "detail" ? " is-active" : ""}`,
            "data-tip": t("pom.macro.lib.tabDetail"),
            onClick: () => setScale("detail"),
          },
          t("pom.macro.lib.tabDetail"),
        ),
      );

      return h(
        "div",
        {
          className: `todo-fs-overlay todo-fs-library${scale === "macro" ? " is-macro" : ""}${wingClass}`,
          role: "dialog",
          "aria-modal": "true",
          "aria-label": libHeaderTitle,
        },
        scale === "macro"
          ? h("img", { className: "todo-forest-bg-img is-light", src: apiUrl("assets/macro-library-cutaway.webp"), alt: "", "aria-hidden": "true", draggable: false })
          : null,
        h(
          "header",
          { className: `todo-fs-lib-head${scale === "macro" ? " is-macro" : ""}` },
          h(
            "div",
            { className: "todo-fs-lib-title" },
            h("h2", null, libHeaderTitle),
            h(
              "span",
              { className: "todo-fun-tag is-terra" },
              t("pom.library.countPill", { tier: t(shownLibrary.tierKey), n: shownLibrary.totalBooks, floors: shownLibrary.floorCount }),
            ),
          ),
          libScaleSwitcher,
          h(
            "div",
            { className: "todo-fs-filter-row" },
            scale === "detail"
              ? h(
                  React.Fragment,
                  null,
                  h(
                    "button",
                    {
                      type: "button",
                      className: `todo-fs-chip${!filterProj ? " is-active" : ""}`,
                      "data-tip": t("pom.library.filterAll", { n: library.totalBooks }),
                      onClick: () => setFilterProj(null),
                    },
                    t("pom.library.filterAll", { n: library.totalBooks }),
                  ),
                  library.projectCounts.slice(0, 5).map((p) =>
                    h(
                      "button",
                      {
                        key: p.id,
                        type: "button",
                        className: `todo-fs-chip${filterProj === p.id ? " is-active" : ""}`,
                        "data-tip": `${p.name} (${p.count})`,
                        onClick: () => setFilterProj(filterProj === p.id ? null : p.id),
                      },
                      h("span", { className: "todo-companion-proj-dot", style: { background: p.color } }),
                      `${p.name} ${p.count}`,
                    ),
                  ),
                  library.floorCount > 6
                    ? h(
                        React.Fragment,
                        null,
                        h(
                          "button",
                          {
                            type: "button",
                            className: "todo-fs-chip",
                            "data-tip": t("pom.library.jumpTop"),
                            onClick: () => shelfJumpRef.current && shelfJumpRef.current.scrollToTop(),
                          },
                          t("pom.library.jumpTop"),
                        ),
                        h(
                          "button",
                          {
                            type: "button",
                            className: "todo-fs-chip",
                            "data-tip": t("pom.library.jumpLatest", { floor: library.floorCount }),
                            onClick: () => shelfJumpRef.current && shelfJumpRef.current.scrollToBottom(),
                          },
                          t("pom.library.jumpLatest", { floor: library.floorCount }),
                        ),
                      )
                    : null,
                )
              : null,
            h(
              "button",
              {
                type: "button",
                className: "todo-fs-chip is-close",
                onClick: onClose,
                "data-tip": t("pom.companion.exitFull"),
                "aria-label": t("pom.companion.exitFull"),
              },
              h(Icon, { name: "close", size: 13 }),
              t("pom.companion.exitFull"),
            ),
          ),
        ),
        scale === "macro"
          ? h(
              React.Fragment,
              null,
              h(
                "div",
                { className: "todo-macro-stage" },
                libMacro.wings.map((w) =>
                  h(
                    "button",
                    {
                      key: w.id,
                      type: "button",
                      className: `todo-macro-pin is-lib${w.active ? " is-active" : ""}`,
                      style: { left: `${w.x}%`, top: `${w.y}%` },
                      "data-tip": t("pom.macro.lib.enterWing"),
                      onClick: () => {
                        setFilterProj(w.id);
                        setScale("detail");
                      },
                    },
                    h("span", { className: "todo-macro-pin-dot", style: { background: w.color } }),
                    h(
                      "span",
                      { className: "todo-macro-pin-copy" },
                      h("strong", null, `${w.name} · ${t(w.slotKey)}`),
                      h("span", null, t("pom.macro.lib.wingMeta", { count: w.count, pct: w.pct })),
                    ),
                  ),
                ),
                h(
                  "button",
                  {
                    type: "button",
                    className: "todo-macro-pin is-lib",
                    style: { left: `${libMacro.domeX}%`, top: `${libMacro.domeY}%` },
                    "data-tip": t("pom.macro.lib.domeTip"),
                    onClick: () => {
                      setFilterProj(null);
                      jumpToFloorNumber(library.floorCount);
                    },
                  },
                  h("span", { className: "todo-macro-pin-dot", style: { background: "var(--todo-lib-ribbon)" } }),
                  h(
                    "span",
                    { className: "todo-macro-pin-copy" },
                    h("strong", null, t("pom.macro.lib.domeTitle")),
                    h("span", null, t("pom.macro.lib.domeMeta", { n: libMacro.totalBooks, floors: libMacro.floorCount })),
                  ),
                ),
                h(
                  "aside",
                  { className: "todo-macro-card is-lib" },
                  h("h3", null, t("pom.macro.lib.elevatorTitle", { floors: libMacro.floorCount })),
                  h(
                    "form",
                    {
                      className: "todo-macro-floor-form",
                      onSubmit: (ev) => {
                        ev.preventDefault();
                        jumpToFloorNumber(jumpFloorInput);
                      },
                    },
                    h("span", null, t("pom.macro.lib.jumpLabel")),
                    h("input", {
                      type: "number",
                      min: 1,
                      max: libMacro.floorCount,
                      value: jumpFloorInput,
                      onChange: (ev) => setJumpFloorInput(ev.target.value),
                      "aria-label": t("pom.macro.lib.jumpLabel"),
                    }),
                    h(
                      "button",
                      {
                        type: "submit",
                        className: "todo-macro-go-btn",
                        "data-tip": t("pom.macro.lib.jumpGo"),
                      },
                      "F ↵",
                    ),
                  ),
                  h(
                    "div",
                    { className: "todo-macro-jump-grid" },
                    h(
                      "button",
                      {
                        type: "button",
                        className: "todo-macro-jump-btn",
                        "data-tip": t("pom.library.jumpTop"),
                        onClick: () => jumpToFloorNumber(1),
                      },
                      t("pom.library.jumpTop"),
                    ),
                    h(
                      "button",
                      {
                        type: "button",
                        className: "todo-macro-jump-btn is-hi",
                        "data-tip": t("pom.library.jumpLatest", { floor: libMacro.floorCount }),
                        onClick: () => jumpToFloorNumber(libMacro.floorCount),
                      },
                      t("pom.library.jumpLatest", { floor: libMacro.floorCount }),
                    ),
                  ),
                  libMacro.wings.map((w) =>
                    h(
                      "div",
                      { key: w.id, className: "todo-macro-stat" },
                      h("div", { className: "todo-macro-stat-row" }, h("span", null, w.name), h("b", null, `${w.pct}%`)),
                      h("div", { className: "todo-macro-bar-track" }, h("div", { className: "todo-macro-bar-fill", style: { width: `${Math.max(w.count > 0 ? 4 : 0, w.pct)}%`, background: w.color } })),
                    ),
                  ),
                  h("p", { className: "todo-macro-hint" }, t("pom.macro.lib.cardHint")),
                ),
              ),
              h(
                "div",
                { className: "todo-fs-bottom-dock is-lib" },
                h("img", { className: "todo-lib-avatar", src: apiUrl("assets/buddy-bichon-3.webp"), alt: t("pom.fun.buddy") }),
                h("strong", null, t("pom.macro.lib.dockSummary", { n: libMacro.totalBooks, floors: libMacro.floorCount, hours: libMacro.totalHours })),
                h("span", { className: "todo-fs-dock-accent" }, t("pom.library.todayAdded", { n: shownLibrary.todayBooks })),
              ),
            )
          : h(
              "div",
              { className: "todo-fs-lib-body" },
              h(LibraryShelves, {
                shelves: shownLibrary.shelves,
                selectedId: activeBook ? activeBook.id : null,
                onSelect,
                filterProj: null,
                fullscreen: true,
                running: state.running && state.mode === "focus",
                bookHeight: 112,
                overlapPx: 7,
                jumpRef: shelfJumpRef,
                initialFloor: targetFloor,
              }),
              h(
                "div",
                { className: "todo-fs-lib-desk" },
                h(
                  "div",
                  { className: "todo-lib-bichon" },
                  h("img", { className: "todo-lib-avatar is-lg", src: apiUrl("assets/buddy-bichon-3.webp"), alt: t("pom.fun.buddy") }),
                  h(
                    "div",
                    { className: "todo-lib-bichon-copy" },
                    h(
                      "strong",
                      null,
                      activeBook
                        ? `${activeBook.code} · ${activeBook.taskTitle} (${activeBook.projectName} · ${activeBook.minutes} ${t("pom.minUnit")} · ${activeBook.timeLabel})`
                        : t("pom.library.empty"),
                    ),
                    h(
                      "span",
                      null,
                      boundTask && state.running
                        ? t("pom.buddy.taskNow", { title: boundTask.title })
                        : t("pom.library.autoExpandHint"),
                    ),
                  ),
                ),
                h("span", { className: "todo-fs-lib-stat" }, `${t("pom.library.todayAdded", { n: library.todayBooks })} · ${nextText}`),
              ),
            ),
      );
    }

    function PomodoroFunCard(props) {
      const { kind, state, boundTask, stats, sessions, tasks, projects, today, ui } = props;
      const demo = typeof window !== "undefined" ? window.__dshTodoPreview : undefined;
      const [fullscreenOpen, setFullscreenOpen] = useState(() => Boolean(demo && (demo.fullscreen || demo.galleryOpen)));
      const [selectedId, setSelectedId] = useState(null);
      const [groveIdx, setGroveIdx] = useState(-1);
      const [, forcePopout] = useState(0);

      useEffect(() => {
        const onPop = () => forcePopout((v) => v + 1);
        companionPopoutListeners.add(onPop);
        return () => companionPopoutListeners.delete(onPop);
      }, []);

      useEffect(() => {
        setSelectedId(null);
      }, [kind]);

      const forest = useMemo(
        () => buildForestModel(sessions, tasks, projects, today),
        [sessions, tasks, projects, today],
      );
      const cardLibrary = useMemo(
        () => buildLibraryModel(sessions, tasks, projects, today, 22),
        [sessions, tasks, projects, today],
      );
      const fullLibrary = cardLibrary;

      if (kind === "none") return null;

      const resolvedGroveIdx = groveIdx < 0 || groveIdx >= forest.groves.length ? forest.groves.length - 1 : groveIdx;
      const popOpen = isCompanionPopoutOpen();
      const popTip = popOpen ? t("pom.popout.closeTip") : t("pom.popout.openTip");

      const headTools = h(
        "div",
        { className: "todo-fun-tools" },
        h(
          "button",
          {
            type: "button",
            className: "todo-icon-btn todo-fun-tool-btn",
            onClick: () => setFullscreenOpen(true),
            "data-tip": t("pom.companion.openFullTip"),
            "aria-label": t("pom.companion.openFullTip"),
          },
          h(Icon, { name: "expand", size: 14 }),
        ),
        h(
          "button",
          {
            type: "button",
            className: `todo-icon-btn todo-fun-tool-btn${popOpen ? " is-active" : ""}`,
            "aria-pressed": popOpen,
            onClick: () => toggleCompanionPopout(),
            "data-tip": popTip,
            "aria-label": popTip,
          },
          h(Icon, { name: "pip", size: 14 }),
        ),
        h(
          "button",
          {
            type: "button",
            className: "todo-icon-btn todo-fun-tool-btn",
            onClick: ui.onOpenSettings,
            "data-tip": t("tip.funSettings"),
            "aria-label": t("tip.funSettings"),
          },
          h(Icon, { name: "settings", size: 14 }),
        ),
      );

      const fullscreenModal = fullscreenOpen
        ? h(CompanionFullscreenModal, {
            kind,
            forest,
            library: fullLibrary,
            state,
            boundTask,
            groveIdx: resolvedGroveIdx,
            setGroveIdx,
            selectedId,
            onSelect: setSelectedId,
            initialScale: demo && demo.macroView ? "macro" : "detail",
            onClose: () => setFullscreenOpen(false),
          })
        : null;

      if (kind === "terrarium") {
        const activeGrove = forest.groves[resolvedGroveIdx] || { groveIndex: 0, trees: [] };
        const activeTree =
          activeGrove.trees.find((item) => item.id === selectedId) ||
          activeGrove.trees[activeGrove.trees.length - 1] ||
          null;
        return h(
          "section",
          { className: "todo-fun-card", "data-fun-widget": "terrarium" },
          h(
            "div",
            { className: "todo-fun-head" },
            h(
              "div",
              { className: "todo-fun-title-wrap" },
              h("h3", null, t("pom.fun.terrarium")),
              h("span", { className: "todo-fun-tag" }, t("pom.forest.countPill", { tier: t(forest.tierKey), n: forest.totalTrees })),
            ),
            headTools,
          ),
          h(ForestCanvas, {
            trees: activeGrove.trees,
            selectedId: activeTree ? activeTree.id : null,
            onSelect: setSelectedId,
            fullscreen: false,
            running: state.running && state.mode === "focus",
            nextIndex: forest.totalTrees + 1,
            groveIndex: resolvedGroveIdx,
            groveCount: forest.groves.length,
            onOpenFullscreen: () => setFullscreenOpen(true),
          }),
          h(
            "div",
            { className: "todo-companion-inspector" },
            activeTree
              ? h(
                  React.Fragment,
                  null,
                  h(
                    "div",
                    { className: "todo-companion-inspector-top" },
                    h("span", { className: "todo-companion-proj-dot", style: { background: activeTree.projectColor } }),
                    h("span", { className: "todo-companion-inspector-id" }, `#${activeTree.index}`),
                    h("span", { className: "todo-companion-inspector-task" }, activeTree.taskTitle),
                    h("span", { className: "todo-companion-inspector-dur" }, `+${activeTree.minutes} ${t("pom.minUnit")}`),
                  ),
                  h(
                    "div",
                    { className: "todo-companion-inspector-meta" },
                    h("span", null, `${activeTree.projectName} · ${t(activeTree.speciesKey)} · ${activeTree.timeLabel}`),
                    h("span", null, t("pom.forest.clickFullNote")),
                  ),
                )
              : h("span", { className: "todo-companion-inspector-empty" }, t("pom.forest.empty")),
          ),
          h(
            "div",
            { className: "todo-companion-milestone" },
            h("span", null, t("pom.forest.todayPlanted", { n: forest.todayTrees })),
            h(
              "span",
              null,
              forest.nextTier
                ? t("pom.forest.nextGoal", { name: t(forest.nextTier.key), target: forest.nextTier.target, left: forest.nextTier.remaining })
                : t("pom.forest.grandReached", { n: forest.totalTrees }),
            ),
          ),
          fullscreenModal,
        );
      }

      // Bichon Library ("buddy")
      const activeBook =
        cardLibrary.books.find((item) => item.id === selectedId) ||
        cardLibrary.books[cardLibrary.books.length - 1] ||
        null;
      const liveText =
        state.running && state.mode === "focus" && boundTask
          ? t("pom.buddy.taskNow", { title: boundTask.title })
          : state.running && state.mode !== "focus"
            ? t("pom.buddy.liveBreak")
            : stats.todayCount >= stats.goal
              ? t("pom.buddy.liveGoal")
              : t("pom.buddy.liveIdle");

      return h(
        "section",
        { className: "todo-fun-card", "data-fun-widget": "buddy" },
        h(
          "div",
          { className: "todo-fun-head" },
          h(
            "div",
            { className: "todo-fun-title-wrap" },
            h("h3", null, t("pom.fun.buddy")),
            h(
              "span",
              { className: "todo-fun-tag is-terra" },
              t("pom.library.countPill", { tier: t(cardLibrary.tierKey), n: cardLibrary.totalBooks, floors: cardLibrary.floorCount }),
            ),
          ),
          headTools,
        ),
        h(
          "div",
          {
            className: "todo-lib-cabinet",
            onClick: () => setFullscreenOpen(true),
            role: "button",
            tabIndex: 0,
            "aria-label": t("pom.library.openFull"),
            onKeyDown: (ev) => {
              if (ev.key === "Enter" || ev.key === " ") {
                ev.preventDefault();
                setFullscreenOpen(true);
              }
            },
          },
          h(LibraryShelves, {
            shelves: cardLibrary.shelves,
            selectedId: activeBook ? activeBook.id : null,
            onSelect: setSelectedId,
            fullscreen: false,
            running: state.running && state.mode === "focus",
            bookHeight: 72,
            overlapPx: 6,
          }),
          h(
            "div",
            { className: "todo-lib-desk" },
            h(
              "div",
              { className: "todo-lib-bichon" },
              h("img", { className: "todo-lib-avatar", src: apiUrl("assets/buddy-bichon-3.webp"), alt: t("pom.fun.buddy") }),
              h(
                "div",
                { className: "todo-lib-bichon-copy" },
                h("strong", null, state.running && state.mode === "focus" ? t("pom.buddy.tagFocus") : t("pom.buddy.tagIdle")),
                h("span", null, liveText),
              ),
            ),
            h(
              "span",
              { className: "todo-lib-expand-pill", "aria-hidden": "true" },
              h(Icon, { name: "expand", size: 11 }),
              t("pom.companion.openFullShort"),
            ),
          ),
        ),
        h(
          "div",
          { className: "todo-companion-inspector" },
          activeBook
            ? h(
                React.Fragment,
                null,
                h(
                  "div",
                  { className: "todo-companion-inspector-top" },
                  h("span", { className: "todo-companion-proj-dot", style: { background: activeBook.projectColor } }),
                  h("span", { className: "todo-companion-inspector-id" }, activeBook.code),
                  h("span", { className: "todo-companion-inspector-task" }, activeBook.taskTitle),
                  h("span", { className: "todo-companion-inspector-dur is-warm" }, `${activeBook.minutes} ${t("pom.minUnit")}`),
                ),
                h(
                  "div",
                  { className: "todo-companion-inspector-meta" },
                  h("span", null, `${activeBook.projectName} · ${activeBook.floor}F · ${activeBook.timeLabel}`),
                  h("span", null, t("pom.library.autoExpandShort")),
                ),
              )
            : h("span", { className: "todo-companion-inspector-empty" }, t("pom.library.empty")),
        ),
        h(
          "div",
          { className: "todo-companion-milestone is-warm" },
          h("span", null, t("pom.library.todayAdded", { n: cardLibrary.todayBooks })),
          h(
            "span",
            null,
            cardLibrary.nextTier
              ? t("pom.library.nextGoal", { name: t(cardLibrary.nextTier.key), target: cardLibrary.nextTier.target, left: cardLibrary.nextTier.remaining })
              : t("pom.library.grandReached", { n: cardLibrary.totalBooks }),
          ),
        ),
        fullscreenModal,
      );
    }

    function PomodoroView(props) {
      const { tasks, projects, today, settings, sessions, ui } = props;
      const [, force] = useState(0);
      const [, setNow] = useState(Date.now());
      useEffect(() => pomodoroEngine.subscribe(() => force((value) => value + 1)), []);
      const state = pomodoroEngine.get();
      useEffect(() => {
        const timer = setInterval(() => setNow(Date.now()), 500);
        return () => clearInterval(timer);
      }, []);
      const remaining = pomodoroRemaining(state, Date.now());
      const full = (state.mode === "focus" && state.focusMinutes ? state.focusMinutes : modeMinutes(state.mode, settings)) * 60000;
      const boundTask = tasks.find((task) => task.id === state.taskId) || null;
      const stats = computeStats(sessions, today, settings.dailyGoal);
      const cycleEvery = normalizedSettings(settings).longBreakEvery;
      const cycleInRound = state.cycle % cycleEvery;
      const funKind = resolveFunWidget(settings && settings.funWidget);

      return h(
        "div",
        { className: "todo-pom" },
        h(
          "div",
          { className: "todo-pom-left" },
          h(
            "div",
            { className: "todo-pom-main" },
            h(
              "div",
              { className: "todo-pom-modes" },
              ["focus", "short", "long"].map((mode) => {
                const mins = mode === "focus" && state.mode === "focus" && state.focusMinutes ? state.focusMinutes : modeMinutes(mode, settings);
                return h(
                  "button",
                  {
                    key: mode,
                    type: "button",
                    className: `todo-pom-mode${state.mode === mode ? " is-active" : ""}`,
                    "data-tip": t(`tip.mode.${mode}`, { n: mins }),
                    onClick: () => ui.onPomodoroMode(mode),
                  },
                  t(MODE_KEYS[mode]),
                  h("span", null, `${mins}′`),
                );
              }),
            ),
            h(
              "div",
              { className: "todo-pom-presets" },
              h("span", { className: "todo-pom-presets-label" }, t("pom.focusLength")),
              [25, 45, 60].map((min) =>
                h(
                  "button",
                  {
                    key: min,
                    type: "button",
                    className: `todo-pom-preset${Number(settings.focusMinutes) === min ? " is-active" : ""}`,
                    "data-tip": t("tip.preset", { n: min }),
                    onClick: () => ui.onSettings({ focusMinutes: min }),
                  },
                  `${min}′`,
                ),
              ),
              h("input", {
                type: "number",
                min: 1,
                max: 180,
                className: "todo-input todo-input-num todo-pom-preset-input",
                value: settings.focusMinutes,
                "aria-label": t("pom.focusCustom"),
                onChange: (event) => {
                  const value = Number(event.target.value);
                  if (Number.isFinite(value)) ui.onSettings({ focusMinutes: Math.min(180, Math.max(1, Math.round(value))) });
                },
              }),
            ),
            h(
              "div",
              { className: `todo-pom-clock todo-mode-${state.mode}` },
              h(PomodoroRing, { ratio: full > 0 ? remaining / full : 0 }),
              h(
                "div",
                { className: "todo-pom-clock-inner" },
                h("span", { className: "todo-pom-time" }, formatClock(remaining)),
                h("span", { className: "todo-pom-state" }, t(MODE_KEYS[state.mode])),
                h("span", { className: "todo-pom-cycle" }, t("pom.cycle", { n: cycleInRound + 1, total: cycleEvery })),
              ),
            ),
            h(
              "div",
              { className: "todo-pom-controls" },
              h(
                "button",
                {
                  type: "button",
                  className: "todo-btn todo-btn-primary todo-btn-lg",
                  "data-tip": state.running
                    ? t("tip.pomTogglePause")
                    : state.remainingMs === full && state.mode === "focus"
                      ? t("tip.pomToggleStart")
                      : t("tip.pomToggleResume"),
                  "data-tip-kbd": "⌘⌥P",
                  onClick: ui.onPomodoroToggle,
                },
                h(Icon, { name: state.running ? "pause" : "play", size: 15 }),
                h("span", null, state.running ? t("pom.pause") : state.remainingMs === full && state.mode === "focus" ? t("pom.start") : t("pom.resume")),
              ),
              h(
                "button",
                { type: "button", className: "todo-btn todo-btn-ghost", onClick: ui.onPomodoroSkip, "data-tip": t("tip.pomSkip") },
                h(Icon, { name: "skip", size: 14 }),
                h("span", null, t("pom.skip")),
              ),
              h(
                "button",
                { type: "button", className: "todo-btn todo-btn-ghost", onClick: ui.onPomodoroAbandon, "data-tip": t("tip.pomAbandon") },
                h(Icon, { name: "stop", size: 14 }),
                h("span", null, t("pom.abandon")),
              ),
            ),
            h(
              "label",
              { className: "todo-pom-bind" },
              h(Icon, { name: "note", size: 14 }),
              h(
                "select",
                {
                  className: "todo-input",
                  value: state.taskId || "",
                  onChange: (event) => ui.onPomodoroBind(event.target.value || null),
                },
                h("option", { value: "" }, t("pom.noTask")),
                tasks
                  .filter((task) => !task.done && !task.parentId)
                  .slice(0, 200)
                  .map((task) =>
                    h(
                      "option",
                      { key: task.id, value: task.id },
                      task.due ? `${task.title} · ${formatDue(task.due.date, today)}` : task.title,
                    ),
                  ),
              ),
              boundTask ? h("span", { className: "todo-pom-bound" }, boundTask.title) : null,
            ),
            h(
              "p",
              { className: "todo-pom-hint" },
              state.remainingMs === full && !state.running ? t("pom.idleHint", { n: modeMinutes("focus", settings) }) : stats.todayCount >= stats.goal ? t("pom.goalDone") : t("pom.cycleDone", { n: stats.todayCount }),
            ),
          ),
          h(PomodoroFunCard, { kind: funKind, state, boundTask, stats, sessions, tasks, projects, today, ui }),
        ),
        h(PomodoroStatsPanel, { stats, sessions, tasks, projects, today, settings, ui }),
      );
    }

    function PomodoroStatsPanel(props) {
      const { stats, sessions, tasks, projects, today, settings } = props;
      const [range, setRange] = useState("7d");
      const [drill, setDrill] = useState(null);
      const [selectedDate, setSelectedDate] = useState(null);
      const [logMode, setLogMode] = useState("today");
      const [expandedDays, setExpandedDays] = useState(() => new Set());
      const [allocView, setAllocView] = useState("list");
      const [mergeSameTitle, setMergeSameTitle] = useState(true);
      const [projectFilter, setProjectFilter] = useState(null);

      useEffect(() => {
        setDrill(null);
        setSelectedDate(null);
      }, [range]);

      const switchRange = (next) => {
        setRange(next);
        setDrill(null);
        setSelectedDate(null);
      };

      const bars = useMemo(() => {
        const byDay = stats.byDayMap;
        const buildDaily = (start, end, labelOf) => {
          const out = [];
          for (let cursor = start; cursor <= end; cursor = addDays(cursor, 1)) {
            const entry = byDay.get(cursor) || { count: 0, minutes: 0, interruptedMinutes: 0 };
            out.push({ key: cursor, label: labelOf(cursor), count: entry.count, minutes: entry.minutes, interruptedMinutes: entry.interruptedMinutes, date: cursor });
          }
          return out;
        };
        if (range === "7d") {
          const start = addDays(today, -6);
          return buildDaily(start, today, (date) => (date === today ? t("date.today") : t(`weekday.short.${weekdayOf(date)}`)));
        }
        if (range === "30d") {
          if (drill && drill.weekStart) {
            const start = drill.weekStart;
            const end = addDays(start, 6) > today ? today : addDays(start, 6);
            return buildDaily(start, end, (date) => t(`weekday.short.${weekdayOf(date)}`));
          }
          const out = [];
          const windowStart = addDays(today, -29);
          let cursor = startOfWeek(windowStart);
          while (cursor <= today) {
            let count = 0;
            let minutes = 0;
            let interruptedMinutes = 0;
            for (let offset = 0; offset < 7; offset += 1) {
              const date = addDays(cursor, offset);
              if (date < windowStart || date > today) continue;
              const entry = byDay.get(date);
              if (entry) {
                count += entry.count;
                minutes += entry.minutes;
                interruptedMinutes += entry.interruptedMinutes;
              }
            }
            const label = `${cursor.slice(5).replace("-", ".")}`;
            out.push({ key: cursor, label, count, minutes, interruptedMinutes, weekStart: cursor });
            cursor = addDays(cursor, 7);
          }
          return out;
        }
        const monthKey = drill && drill.month;
        if (monthKey) {
          if (drill.weekStart) {
            const start = drill.weekStart;
            const end = addDays(start, 6) > today ? today : addDays(start, 6);
            return buildDaily(start, end, (date) => `${Number(date.slice(8, 10))}`);
          }
          const [year, month] = monthKey.split("-").map(Number);
          const first = `${monthKey}-01`;
          const lastDay = daysInMonth(year, month);
          const last = `${monthKey}-${pad2(lastDay)}` > today ? today : `${monthKey}-${pad2(lastDay)}`;
          const out = [];
          let cursor = startOfWeek(first);
          while (cursor <= last) {
            let count = 0;
            let minutes = 0;
            let interruptedMinutes = 0;
            for (let offset = 0; offset < 7; offset += 1) {
              const date = addDays(cursor, offset);
              const entry = byDay.get(date);
              if (entry) {
                count += entry.count;
                minutes += entry.minutes;
                interruptedMinutes += entry.interruptedMinutes;
              }
            }
            out.push({ key: cursor, label: `${cursor.slice(5).replace("-", ".")}`, count, minutes, interruptedMinutes, weekStart: cursor });
            cursor = addDays(cursor, 7);
          }
          return out;
        }
        const out = [];
        for (let index = 11; index >= 0; index -= 1) {
          const key = addMonths(`${today.slice(0, 8)}01`, -index).slice(0, 7);
          let count = 0;
          let minutes = 0;
          let interruptedMinutes = 0;
          for (const [date, entry] of byDay) {
            if (date.slice(0, 7) === key) {
              count += entry.count;
              minutes += entry.minutes;
              interruptedMinutes += entry.interruptedMinutes;
            }
          }
          out.push({ key, label: key.slice(5), count, minutes, interruptedMinutes, month: key });
        }
        return out;
      }, [stats, range, drill, today]);

      const isDailyBars = bars.length > 0 && Boolean(bars[0].date);
      const focusMin = Math.max(1, modeMinutes("focus", settings));
      const interruptUnitsOf = (bar) => (bar.interruptedMinutes || 0) / focusMin;
      const barMax = Math.max(isDailyBars ? stats.goal : 1, 1, ...bars.map((bar) => bar.count + interruptUnitsOf(bar)));
      const rangeTotals = bars.reduce(
        (acc, bar) => ({ count: acc.count + bar.count, minutes: acc.minutes + bar.minutes }),
        { count: 0, minutes: 0 },
      );
      const selectedEntry = selectedDate ? stats.byDayMap.get(selectedDate) || { count: 0, minutes: 0, interruptedMinutes: 0 } : null;

      const distRange = useMemo(() => {
        if (selectedDate) return { from: selectedDate, to: selectedDate };
        if (range === "7d") return { from: addDays(today, -6), to: today };
        if (range === "30d") {
          if (drill && drill.weekStart) {
            const to = addDays(drill.weekStart, 6) > today ? today : addDays(drill.weekStart, 6);
            return { from: drill.weekStart, to };
          }
          return { from: addDays(today, -29), to: today };
        }
        if (drill && drill.weekStart) {
          const to = addDays(drill.weekStart, 6) > today ? today : addDays(drill.weekStart, 6);
          return { from: drill.weekStart, to };
        }
        if (drill && drill.month) {
          const [year, month] = drill.month.split("-").map(Number);
          const last = `${drill.month}-${pad2(daysInMonth(year, month))}`;
          return { from: `${drill.month}-01`, to: last > today ? today : last };
        }
        return null;
      }, [selectedDate, range, drill, today]);

      const projectShare = useMemo(
        () => computeProjectShare(sessions, tasks, projects, distRange),
        [sessions, tasks, projects, distRange],
      );
      const activeProject = useMemo(
        () => (projectFilter ? projectShare.items.find((item) => item.key === projectFilter) || null : null),
        [projectFilter, projectShare],
      );
      useEffect(() => {
        if (projectFilter && !activeProject) setProjectFilter(null);
      }, [projectFilter, activeProject]);

      const distResult = useMemo(
        () =>
          computeTaskDistribution(sessions, tasks, projects, distRange, {
            mergeSameTitle,
            projectKey: activeProject ? activeProject.key : null,
            limit: 5,
          }),
        [sessions, tasks, projects, distRange, mergeSameTitle, activeProject],
      );
      const galaxyResult = useMemo(
        () =>
          computeTaskDistribution(sessions, tasks, projects, distRange, {
            mergeSameTitle,
            projectKey: activeProject ? activeProject.key : null,
            limit: 8,
          }),
        [sessions, tasks, projects, distRange, mergeSameTitle, activeProject],
      );
      const bubbleNodes = useMemo(() => computeBubbleLayout(galaxyResult.items, 540, 212), [galaxyResult.items]);
      const mastery = useMemo(() => computeMastery(stats.totalMinutes), [stats.totalMinutes]);
      const heatmap = useMemo(() => buildHeatmap(stats.byDayMap, today, stats.goal), [stats.byDayMap, today, stats.goal]);
      const rhythm = useMemo(() => computeFocusRhythm(sessions), [sessions]);

      const logSessions = useMemo(() => {
        const list = Array.isArray(sessions) ? sessions : [];
        const filtered =
          logMode === "today" || selectedDate
            ? list.filter((session) => localDate(Number(session.endedAt || session.startedAt) || 0) === (selectedDate || today))
            : list;
        return filtered.sort((a, b) => (Number(b.endedAt) || 0) - (Number(a.endedAt) || 0));
      }, [sessions, logMode, selectedDate, today]);

      const logGroups = useMemo(() => {
        const groups = new Map();
        logSessions.forEach((session) => {
          const date = localDate(Number(session.endedAt || session.startedAt) || 0);
          const group = groups.get(date) || { date, sessions: [], minutes: 0, count: 0, interruptedMinutes: 0 };
          group.sessions.push(session);
          group.minutes += sessionMinutesOf(session);
          if (sessionCountedOf(session)) group.count += 1;
          if (session.completed === false) group.interruptedMinutes += sessionMinutesOf(session);
          groups.set(date, group);
        });
        return [...groups.values()].sort((a, b) => (a.date < b.date ? 1 : -1));
      }, [logSessions]);

      const toggleBar = (bar) => {
        if (bar.date) {
          setSelectedDate((prev) => (prev === bar.date ? null : bar.date));
          return;
        }
        if (bar.month) {
          setDrill({ month: bar.month });
          return;
        }
        if (bar.weekStart) {
          if (range === "30d") setDrill({ weekStart: bar.weekStart });
          else setDrill({ month: drill && drill.month, weekStart: bar.weekStart });
        }
      };

      const backLabel = () => {
        if (range === "30d") return drill && drill.weekStart ? t("pom.backTo", { range: t("pom.range30") }) : null;
        if (drill && drill.weekStart) return t("pom.backTo", { range: drill.month });
        if (drill && drill.month) return t("pom.backTo", { range: t("pom.rangeAll") });
        return null;
      };

      const backAction = () => {
        if (range === "30d") setDrill(null);
        else if (drill && drill.weekStart) setDrill({ month: drill.month });
        else if (drill && drill.month) setDrill(null);
        setSelectedDate(null);
      };

      const taskName = (taskId) => {
        if (!taskId) return t("pom.noTaskBound");
        const task = tasks.find((item) => item.id === taskId);
        return task ? task.title : t("pom.deletedTask");
      };

      const taskProjectColor = (taskId) => {
        if (!taskId) return "inbox";
        const task = tasks.find((item) => item.id === taskId);
        if (!task) return "deleted";
        if (!task.projectId) return "inbox";
        const project = projects.find((item) => item.id === task.projectId);
        return project ? project.color : "inbox";
      };

      const fmtHours = (minutes) => {
        if (minutes < 60) return t("pom.minutesShort", { n: minutes });
        return t("pom.hoursShort", { h: Math.floor(minutes / 60), m: minutes % 60 });
      };

      const heroCircum = 2 * Math.PI * 33;
      const goalMet = stats.todayCount >= stats.goal;
      const bonusCount = Math.max(0, stats.todayCount - stats.goal);
      const stampTotal = Math.min(20, Math.max(stats.goal, stats.todayCount));
      const stamps = [];
      for (let i = 0; i < stampTotal; i += 1) {
        if (i < stats.todayCount && i >= stats.goal) {
          stamps.push(h("span", { key: i, className: "todo-stamp is-bonus", "aria-hidden": "true" }, h(Icon, { name: "plus", size: 11 })));
        } else if (i < stats.todayCount) {
          stamps.push(h("span", { key: i, className: "todo-stamp is-filled", "aria-hidden": "true" }, h(Icon, { name: "check", size: 12 })));
        } else {
          stamps.push(h("span", { key: i, className: "todo-stamp is-empty", "aria-hidden": "true" }));
        }
      }

      const stampCaption =
        bonusCount > 0
          ? t("pom.stampBonus", { n: bonusCount })
          : goalMet
            ? t("pom.stampGoalMet", { goal: stats.goal })
            : t("pom.stampProgress", { done: stats.todayCount, left: Math.max(0, stats.goal - stats.todayCount) });

      const goalGuideBottomPct = isDailyBars ? Math.min(100, (stats.goal / barMax) * 100) : null;

      return h(
        "div",
        { className: "todo-pom-side" },
        /* Module 1: Today Harvest Hero */
        h(
          "section",
          { className: "todo-pom-surface todo-harvest-hero" },
          h(
            "div",
            { className: "todo-harvest-top" },
            h(
              "div",
              {
                className: `todo-goal-ring${goalMet ? " is-complete" : ""}`,
                role: "img",
                "aria-label": `${stats.todayCount}/${stats.goal}`,
              },
              h(
                "svg",
                { width: 82, height: 82, viewBox: "0 0 82 82", "aria-hidden": "true" },
                h("circle", { cx: 41, cy: 41, r: 33, fill: "none", stroke: "var(--dsw-alias-bg-layer-2)", strokeWidth: 6.5 }),
                h("circle", {
                  cx: 41,
                  cy: 41,
                  r: 33,
                  fill: "none",
                  stroke: "var(--todo-accent)",
                  strokeWidth: 6.5,
                  strokeLinecap: "round",
                  strokeDasharray: `${stats.goalRatio * heroCircum} ${heroCircum}`,
                  transform: "rotate(-90 41 41)",
                }),
              ),
              h(
                "div",
                { className: "todo-goal-ring-center" },
                h("span", { className: "todo-goal-ring-num" }, `${stats.todayCount}/${stats.goal}`),
                h("span", { className: "todo-goal-ring-cap" }, t("pom.heroGoalCap")),
              ),
            ),
            h(
              "div",
              { className: "todo-harvest-main" },
              h(
                "div",
                { className: "todo-harvest-headline" },
                h(
                  "div",
                  { className: "todo-harvest-title-group" },
                  h("strong", { className: "todo-harvest-time" }, fmtHours(stats.todayMinutes)),
                  h(
                    "span",
                    { className: "todo-harvest-sub" },
                    stats.todayInterruptedMinutes > 0
                      ? `${stats.todayMinutes} ${t("pom.minutesWithInterrupted", { n: stats.todayInterruptedMinutes })}`
                      : t("pom.minutesShort", { n: stats.todayMinutes }),
                  ),
                ),
                h(
                  "span",
                  { className: "todo-harvest-pill" },
                  h(Icon, { name: "check", size: 12 }),
                  h(
                    "span",
                    null,
                    bonusCount > 0
                      ? t("pom.heroGoalBonus", { n: bonusCount })
                      : goalMet
                        ? t("pom.goalDone")
                        : t("pom.heroProgress", { pct: Math.round(stats.goalRatio * 100) }),
                  ),
                ),
              ),
              h(
                "div",
                { className: "todo-stamp-row" },
                h("div", { className: "todo-stamp-tray" }, stamps),
                h("span", { className: "todo-stamp-caption" }, stampCaption),
              ),
            ),
          ),
          h(
            "div",
            { className: "todo-harvest-foot" },
            h(
              "div",
              { className: "todo-streak-block" },
              h("span", { className: "todo-streak-icon", "aria-hidden": "true" }, h(Icon, { name: "flame", size: 15 })),
              h(
                "div",
                { className: "todo-streak-copy" },
                h(
                  "strong",
                  null,
                  h("span", null, t("pom.streak", { n: stats.streak })),
                  stats.isNewRecord ? h("span", { className: "todo-record-badge" }, t("pom.newRecord")) : null,
                ),
                h("span", null, t("pom.bestStreak", { n: stats.bestStreak })),
              ),
            ),
            h(
              "div",
              { className: "todo-mastery-block" },
              h(
                "div",
                { className: "todo-mastery-top" },
                h(
                  "strong",
                  null,
                  t("pom.masteryTotal", { tier: t(mastery.key), hours: mastery.totalHours }),
                ),
                h(
                  "span",
                  null,
                  mastery.nextKey
                    ? t("pom.masteryNext", { next: t(mastery.nextKey), target: mastery.nextHours, left: mastery.remainHours })
                    : t("pom.masteryMax"),
                ),
              ),
              h(
                "div",
                { className: "todo-mastery-track" },
                h("span", { className: "todo-mastery-fill", style: { width: `${Math.round(mastery.ratio * 100)}%` } }),
              ),
            ),
          ),
        ),

        /* Module 2: Focus Trend Chart */
        h(
          "section",
          { className: "todo-pom-surface todo-pom-chart" },
          h(
            "div",
            { className: "todo-pom-chart-head" },
            h(
              "div",
              { className: "todo-pom-chart-left" },
              backLabel()
                ? h(
                    "button",
                    { type: "button", className: "todo-pom-chart-back", "data-tip": backLabel(), onClick: backAction },
                    h(Icon, { name: "chevron", size: 12, className: "todo-chevron-left" }),
                    h("span", null, backLabel()),
                  )
                : h("h3", null, t("pom.trendTitle")),
              h(
                "div",
                { className: "todo-stats-range", role: "tablist", "aria-label": t("pom.rangeLabel") },
                ["7d", "30d", "all"].map((key) =>
                  h(
                    "button",
                    {
                      key,
                      type: "button",
                      role: "tab",
                      "aria-selected": range === key,
                      "data-tip": t(`tip.range.${key}`),
                      className: `todo-stats-range-btn${range === key ? " is-active" : ""}`,
                      onClick: () => switchRange(key),
                    },
                    t(key === "7d" ? "pom.range7" : key === "30d" ? "pom.range30" : "pom.rangeAll"),
                  ),
                ),
              ),
              selectedDate && selectedEntry
                ? h(
                    "button",
                    {
                      type: "button",
                      className: "todo-selected-chip",
                      onClick: () => setSelectedDate(null),
                      title: t("pom.clearDate"),
                    },
                    h("span", null, t("pom.selectedChip", { date: formatDue(selectedDate, today), n: selectedEntry.count })),
                    h(Icon, { name: "close", size: 11 }),
                  )
                : null,
            ),
            h(
              "div",
              { className: "todo-pom-chart-right" },
              isDailyBars ? h("span", { className: "todo-goal-legend" }, t("pom.goal", { n: stats.goal })) : null,
              h("span", { className: "todo-pom-chart-total" }, t("pom.rangeTotal", { n: rangeTotals.count, time: fmtHours(rangeTotals.minutes) })),
            ),
          ),
          h(
            "div",
            { className: "todo-trend-stage" },
            goalGuideBottomPct !== null
              ? h("div", {
                  className: "todo-goal-guide",
                  style: { bottom: `calc(21px + (100% - 43px) * ${(goalGuideBottomPct / 100).toFixed(3)})` },
                  "aria-hidden": "true",
                })
              : null,
            h(
              "div",
              { className: "todo-pom-bars" },
              bars.map((bar) =>
                h(
                  "button",
                  {
                    key: bar.key,
                    type: "button",
                    className: `todo-pom-bar${selectedDate && bar.date === selectedDate ? " is-selected" : ""}`,
                    title: t("pom.barTitle", {
                      label: bar.date ? formatDue(bar.date, today) : bar.label,
                      n: bar.count,
                      time: fmtHours(bar.minutes),
                    }),
                    onClick: () => toggleBar(bar),
                  },
                  h("span", { className: "todo-pom-bar-value" }, bar.count || ""),
                  h(
                    "span",
                    { className: "todo-pom-bar-track" },
                    interruptUnitsOf(bar) > 0
                      ? h("span", {
                          className: "todo-pom-bar-fill todo-pom-bar-interrupt",
                          style: { height: `${(interruptUnitsOf(bar) / barMax) * 100}%` },
                        })
                      : null,
                    h("span", {
                      className: `todo-pom-bar-fill${isDailyBars && bar.count >= stats.goal ? " is-goal" : ""}`,
                      style: { height: `${(bar.count / barMax) * 100}%` },
                    }),
                  ),
                  h("span", { className: "todo-pom-bar-day" }, bar.label),
                ),
              ),
            ),
          ),
        ),

        /* Module 3: 12-Week Heatmap x 24h Focus Rhythm Bento */
        h(
          "div",
          { className: "todo-pom-bento" },
          h(
            "section",
            { className: "todo-pom-surface todo-bento-card" },
            h(
              "div",
              { className: "todo-section-head" },
              h("h3", null, t("pom.heatmapTitle")),
              h("span", { className: "todo-section-meta" }, t("pom.heatmapActive", { active: heatmap.activeDays, total: heatmap.totalDays })),
            ),
            h(
              "div",
              { className: "todo-heatmap-wrap" },
              h(
                "div",
                { className: "todo-heatmap-days", "aria-hidden": "true" },
                [1, -1, 3, -1, 5, -1, 0].map((wd, idx) =>
                  h("span", { key: idx }, wd >= 0 ? t(`weekday.${wd}`) : ""),
                ),
              ),
              h(
                "div",
                { className: "todo-heatmap-grid" },
                heatmap.cells.map((cell) =>
                  h("button", {
                    key: cell.date,
                    type: "button",
                    disabled: cell.future,
                    className: `todo-hm-cell lv-${cell.level}${selectedDate === cell.date ? " is-selected" : ""}${cell.future ? " is-future" : ""}`,
                    title: cell.future ? "" : `${formatDue(cell.date, today)} · ${cell.count}`,
                    "aria-label": `${cell.date} ${cell.count}`,
                    onClick: () => {
                      if (!cell.future) setSelectedDate((prev) => (prev === cell.date ? null : cell.date));
                    },
                  }),
                ),
              ),
            ),
            h(
              "div",
              { className: "todo-heatmap-foot" },
              h("span", null, t("pom.heatmapPeak", { n: heatmap.peakCount })),
              h(
                "span",
                { className: "todo-heatmap-legend", "aria-hidden": "true" },
                h("span", null, t("pom.heatmapLess")),
                [0, 1, 2, 3, 4].map((lv) => h("i", { key: lv, className: `todo-hm-cell lv-${lv}` })),
                h("span", null, t("pom.heatmapMore")),
              ),
            ),
          ),
          h(
            "section",
            { className: "todo-pom-surface todo-bento-card" },
            h(
              "div",
              { className: "todo-section-head" },
              h("h3", null, t("pom.rhythmTitle")),
              rhythm.totalMinutes > 0
                ? h(
                    "span",
                    { className: "todo-rhythm-badge" },
                    h(Icon, { name: "sun", size: 12 }),
                    h("span", null, t(rhythm.personaKey)),
                  )
                : null,
            ),
            h(
              "div",
              null,
              h(
                "div",
                { className: "todo-rhythm-bars" },
                rhythm.buckets.map((bucket) =>
                  h(
                    "div",
                    {
                      key: bucket.index,
                      className: "todo-rhythm-col",
                      title: `${pad2(bucket.startHour)}:00 · ${fmtHours(bucket.minutes)}`,
                    },
                    h("span", {
                      className: `todo-rhythm-fill${rhythm.totalMinutes > 0 && bucket.index === rhythm.peakIndex ? " is-peak" : ""}`,
                      style: {
                        height: `${rhythm.totalMinutes > 0 && bucket.minutes > 0 ? Math.max(12, Math.round((bucket.minutes / rhythm.maxMinutes) * 100)) : 6}%`,
                      },
                    }),
                  ),
                ),
              ),
              h(
                "div",
                { className: "todo-rhythm-axis", "aria-hidden": "true" },
                ["00", "06", "12", "18", "22"].map((hr) => h("span", { key: hr }, hr)),
              ),
            ),
            h(
              "p",
              { className: "todo-rhythm-summary" },
              rhythm.totalMinutes > 0
                ? t("pom.rhythmSummary", { window: rhythm.peakWindow, pct: rhythm.peakShare })
                : t("pom.rhythmEmpty"),
            ),
          ),
        ),

        /* Module 4: Time Allocation (Donut + Top Tasks / Constellation) */
        projectShare.items.length > 0
          ? h(TimeAllocationCard, {
              projectShare,
              distResult,
              bubbleNodes,
              allocView,
              setAllocView,
              mergeSameTitle,
              setMergeSameTitle,
              activeProject,
              setProjectFilter,
              selectedDate,
              today,
              fmtHours,
            })
          : null,

        /* Module 5: Focus Timeline */
        h(
          "section",
          { className: "todo-pom-surface todo-pom-log" },
          h(
            "div",
            { className: "todo-pom-log-head" },
            h("h3", null, t("pom.timelineTitle")),
            selectedDate
              ? h(
                  "button",
                  { type: "button", className: "todo-selected-chip", "data-tip": t("pom.clearDate"), onClick: () => setSelectedDate(null) },
                  h("span", null, formatDue(selectedDate, today)),
                  h(Icon, { name: "close", size: 11 }),
                )
              : h(
                  "div",
                  { className: "todo-pom-log-tabs" },
                  ["today", "all"].map((mode) =>
                    h(
                      "button",
                      {
                        key: mode,
                        type: "button",
                        "data-tip": t(mode === "today" ? "pom.logToday" : "pom.logAll"),
                        className: `todo-pom-log-tab${logMode === mode ? " is-active" : ""}`,
                        onClick: () => {
                          setLogMode(mode);
                          setSelectedDate(null);
                        },
                      },
                      t(mode === "today" ? "pom.logToday" : "pom.logAll"),
                    ),
                  ),
                ),
          ),
          logGroups.length === 0
            ? h("p", { className: "todo-pom-empty" }, t("pom.emptySessions"))
            : logGroups.map((group) => {
                const expanded = expandedDays.has(group.date);
                const visible = expanded ? group.sessions : group.sessions.slice(0, 8);
                return h(
                  "div",
                  { key: group.date, className: "todo-pom-log-day" },
                  h(
                    "div",
                    { className: "todo-day-summary-bar" },
                    h(
                      "span",
                      null,
                      t(group.interruptedMinutes > 0 ? "pom.daySummaryInterrupted" : "pom.daySummary", {
                        date: formatDue(group.date, today),
                        count: group.count,
                        minutes: group.minutes,
                        n: group.interruptedMinutes,
                      }),
                    ),
                  ),
                  h(
                    "ul",
                    { className: "todo-timeline-list" },
                    visible.map((session) => {
                      const interrupted = session.completed === false;
                      const mins = sessionMinutesOf(session);
                      const endMs = Number(session.endedAt) || 0;
                      const startMs = Number(session.startedAt) || (endMs ? endMs - mins * 60000 : 0);
                      const timeSpan = startMs && endMs ? `${clockOf(startMs)} – ${clockOf(endMs)}` : clockOf(endMs || startMs);
                      const pColor = taskProjectColor(session.taskId);
                      return h(
                        "li",
                        { key: session.id, className: "todo-timeline-item" },
                        h("span", { className: `todo-tl-node${interrupted ? " is-interrupted" : ""}`, "aria-hidden": "true" }),
                        h("span", { className: "todo-tl-time" }, timeSpan),
                        h(
                          "span",
                          { className: "todo-tl-task" },
                          h(ProjectDot, { color: pColor }),
                          h("span", null, taskName(session.taskId)),
                        ),
                        h(
                          "span",
                          { className: `todo-tl-dur${interrupted ? " is-interrupted" : ""}` },
                          interrupted ? t("pom.interruptedMinutes", { n: mins }) : t("pom.plusMinutes", { n: mins }),
                        ),
                      );
                    }),
                  ),
                  group.sessions.length > 8
                    ? h(
                        "button",
                        {
                          type: "button",
                          className: "todo-pom-log-more",
                          "data-tip": expanded ? t("pom.showLess") : t("pom.showMore", { n: group.sessions.length - 8 }),
                          onClick: () => {
                            setExpandedDays((prev) => {
                              const next = new Set(prev);
                              if (next.has(group.date)) next.delete(group.date);
                              else next.add(group.date);
                              return next;
                            });
                          },
                        },
                        expanded
                          ? t("pom.showLess")
                          : t("pom.showMore", { n: group.sessions.length - visible.length }),
                      )
                    : null,
                );
              }),
        ),
      );
    }

    function TimeAllocationCard(props) {
      const {
        projectShare,
        distResult,
        bubbleNodes,
        allocView,
        setAllocView,
        mergeSameTitle,
        setMergeSameTitle,
        activeProject,
        setProjectFilter,
        selectedDate,
        today,
        fmtHours,
      } = props;
      const [hoveredProjectKey, setHoveredProjectKey] = useState(null);
      const [hoveredBubbleKey, setHoveredBubbleKey] = useState(null);

      const items = projectShare.items;
      const bucketLabel = (item) => {
        if (!item) return "";
        if (item.isDeleted) return t("pom.allocDeletedLabel");
        if (item.isInbox) return t("view.inbox");
        return item.name || t("view.inbox");
      };
      const rowTitle = (row) => {
        if (row.isDeleted) return t("pom.deletedTask");
        if (!row.title) return t("pom.noTaskBound");
        return row.title;
      };
      const rowProjectLabel = (row) => {
        if (row.isDeleted) return t("pom.allocDeletedBadge");
        if (row.isInbox) return t("view.inbox");
        return row.projectName || t("view.inbox");
      };

      const focusItem =
        (hoveredProjectKey && items.find((item) => item.key === hoveredProjectKey)) || activeProject || null;
      const toggleFilter = (key) => {
        setProjectFilter((prev) => (prev === key ? null : key));
      };

      const radius = 54;
      const circ = 2 * Math.PI * radius;
      const segments = [];
      if (items.length === 1) {
        segments.push({ item: items[0], arc: circ, offset: 0 });
      } else if (items.length > 1) {
        const gap = 3.2;
        const usable = Math.max(20, circ - gap * items.length);
        const raw = items.map((item) => Math.max(8, (item.ratio || 0) * usable));
        const rawSum = raw.reduce((sum, val) => sum + val, 0) || 1;
        let cursor = 0;
        items.forEach((item, idx) => {
          const arc = (raw[idx] / rawSum) * usable;
          segments.push({ item, arc, offset: cursor });
          cursor += arc + gap;
        });
      }

      const hoveredBubble = hoveredBubbleKey ? bubbleNodes.find((n) => n.key === hoveredBubbleKey) || null : null;
      const subText = selectedDate
        ? `${formatDue(selectedDate, today)} · ${fmtHours(projectShare.totalMinutes)}`
        : `${t("pom.investSub")} · ${fmtHours(projectShare.totalMinutes)}`;

      return h(
        "section",
        { className: "todo-pom-surface todo-pom-dist" },
        h(
          "div",
          { className: "todo-alloc-head" },
          h(
            "div",
            { className: "todo-alloc-title-wrap" },
            h("h3", null, t("pom.investTitle")),
            activeProject
              ? h(
                  "button",
                  {
                    type: "button",
                    className: `todo-alloc-filter-pill todo-color-chip-${activeProject.color}`,
                    onClick: () => setProjectFilter(null),
                    title: t("pom.allocAllProjects"),
                  },
                  h(ProjectDot, { color: activeProject.color }),
                  h("span", null, t("pom.allocFilterClear", { name: bucketLabel(activeProject) })),
                  h(Icon, { name: "close", size: 11 }),
                )
              : h("span", { className: "todo-section-meta" }, subText),
          ),
          h(
            "div",
            { className: "todo-alloc-controls" },
            h(
              "button",
              {
                type: "button",
                className: `todo-alloc-merge-btn${mergeSameTitle ? " is-on" : ""}`,
                "aria-pressed": mergeSameTitle,
                "data-tip": t("pom.allocMergeSameTip"),
                onClick: () => setMergeSameTitle((prev) => !prev),
              },
              t("pom.allocMergeSame"),
            ),
            h(
              "div",
              { className: "todo-alloc-seg", role: "tablist", "aria-label": t("pom.investTitle") },
              ["list", "galaxy"].map((mode) =>
                h(
                  "button",
                  {
                    key: mode,
                    type: "button",
                    role: "tab",
                    "aria-selected": allocView === mode,
                    "data-tip": t(mode === "list" ? "pom.allocViewList" : "pom.allocViewGalaxy"),
                    className: `todo-alloc-seg-btn${allocView === mode ? " is-active" : ""}`,
                    onClick: () => setAllocView(mode),
                  },
                  t(mode === "list" ? "pom.allocViewList" : "pom.allocViewGalaxy"),
                ),
              ),
            ),
          ),
        ),

        allocView === "galaxy"
          ? h(
              "div",
              { className: "todo-galaxy-stage" },
              bubbleNodes.length === 0
                ? h("p", { className: "todo-pom-empty" }, t("pom.allocEmptyFilter"))
                : h(
                    "svg",
                    {
                      className: "todo-galaxy-svg",
                      viewBox: "0 0 540 212",
                      role: "img",
                      "aria-label": t("pom.allocViewGalaxy"),
                    },
                    h(
                      "defs",
                      null,
                      h(
                        "radialGradient",
                        { id: "todo-gal-gloss", cx: "30%", cy: "24%", r: "82%" },
                        h("stop", { offset: "0%", stopColor: "#ffffff", stopOpacity: "0.28" }),
                        h("stop", { offset: "46%", stopColor: "#ffffff", stopOpacity: "0.06" }),
                        h("stop", { offset: "100%", stopColor: "#ffffff", stopOpacity: "0" }),
                      ),
                      h(
                        "pattern",
                        { id: "todo-gal-hatch", width: 8, height: 8, patternUnits: "userSpaceOnUse", patternTransform: "rotate(-45)" },
                        h("rect", { width: 8, height: 8, className: "todo-galaxy-hatch-bg" }),
                        h("line", { x1: 0, y1: 0, x2: 0, y2: 8, className: "todo-galaxy-hatch-line", strokeWidth: 1.6 }),
                      ),
                    ),
                    h("circle", { cx: 270, cy: 106, r: 46, className: "todo-galaxy-orbit" }),
                    h("circle", { cx: 270, cy: 106, r: 88, className: "todo-galaxy-orbit" }),
                    h("circle", { cx: 270, cy: 106, r: 132, className: "todo-galaxy-orbit" }),
                    bubbleNodes.map((node) => {
                      const label = rowTitle(node);
                      const isSelected = Boolean(activeProject && activeProject.key === node.projectKey);
                      const isHovered = hoveredBubbleKey === node.key;
                      const durStr = fmtHours(node.minutes);
                      const durLine = node.mergedCount > 1 && node.r >= 32 ? `${durStr} · ×${node.mergedCount}` : durStr;
                      const tip = `${label} · ${rowProjectLabel(node)} · ${durStr}`;
                      const textLines = layoutBubbleLabel(label, node.r, durLine);
                      return h(
                        "g",
                        {
                          key: node.key,
                          className: `todo-galaxy-node${node.isDeleted ? " is-deleted" : ""}${isSelected || isHovered ? " is-active" : ""}`,
                          "data-tip": tip,
                          onMouseEnter: () => setHoveredBubbleKey(node.key),
                          onMouseLeave: () => setHoveredBubbleKey(null),
                          onClick: () => toggleFilter(node.projectKey),
                        },
                        h("circle", {
                          cx: node.x,
                          cy: node.y,
                          r: node.r + 2.5,
                          className: "todo-galaxy-gap",
                        }),
                        h("circle", {
                          cx: node.x,
                          cy: node.y,
                          r: node.r,
                          fill: node.isDeleted ? "url(#todo-gal-hatch)" : `var(--todo-gal-fill-${node.color})`,
                          className: node.isDeleted ? "todo-galaxy-circle-deleted" : "todo-galaxy-circle",
                        }),
                        node.isDeleted
                          ? null
                          : h("circle", {
                              cx: node.x,
                              cy: node.y,
                              r: node.r,
                              fill: "url(#todo-gal-gloss)",
                              "aria-hidden": "true",
                            }),
                        isSelected || isHovered
                          ? h("circle", {
                              cx: node.x,
                              cy: node.y,
                              r: node.r + 3,
                              className: `todo-galaxy-halo todo-color-stroke-${node.color}`,
                            })
                          : null,
                        textLines.map((line) =>
                          h(
                            "text",
                            {
                              key: `${line.kind}-${line.y.toFixed(1)}`,
                              x: node.x,
                              y: node.y + line.y,
                              textAnchor: "middle",
                              style: { fontSize: `${line.size.toFixed(1)}px` },
                              className: `todo-galaxy-${line.kind}${node.isDeleted ? " is-deleted" : ""}`,
                            },
                            line.text,
                          ),
                        ),
                      );
                    }),
                  ),
              h(
                "div",
                { className: "todo-galaxy-foot" },
                h(
                  "span",
                  null,
                  hoveredBubble
                    ? `${rowTitle(hoveredBubble)} · ${rowProjectLabel(hoveredBubble)} · ${fmtHours(hoveredBubble.minutes)}`
                    : t("pom.allocGalaxyHint"),
                ),
                h("span", null, t("pom.allocGalaxyFocusCount", { n: bubbleNodes.length })),
              ),
            )
          : h(
              "div",
              { className: "todo-alloc-body" },
              h(
                "div",
                { className: "todo-donut-col" },
                h(
                  "div",
                  { className: "todo-donut-box" },
                  h(
                    "svg",
                    {
                      width: 144,
                      height: 144,
                      viewBox: "0 0 144 144",
                      role: "img",
                      "aria-label": t("pom.investTitle"),
                    },
                    h("circle", { cx: 72, cy: 72, r: radius, className: "todo-donut-track" }),
                    segments.map(({ item, arc, offset }) => {
                      const isDim = Boolean(
                        (hoveredProjectKey && hoveredProjectKey !== item.key) ||
                          (!hoveredProjectKey && activeProject && activeProject.key !== item.key),
                      );
                      const isActive = Boolean(
                        hoveredProjectKey === item.key || (activeProject && activeProject.key === item.key),
                      );
                      return h("circle", {
                        key: item.key,
                        cx: 72,
                        cy: 72,
                        r: radius,
                        className: `todo-donut-seg todo-color-stroke-${item.color}${isDim ? " is-dim" : ""}${isActive ? " is-active" : ""}`,
                        strokeDasharray: `${arc.toFixed(2)} ${circ.toFixed(2)}`,
                        strokeDashoffset: `${(-offset).toFixed(2)}`,
                        transform: "rotate(-90 72 72)",
                        onMouseEnter: () => setHoveredProjectKey(item.key),
                        onMouseLeave: () => setHoveredProjectKey(null),
                        onClick: () => toggleFilter(item.key),
                      });
                    }),
                  ),
                  h(
                    "div",
                    { className: "todo-donut-center" },
                    h(
                      "span",
                      {
                        className: `todo-donut-val${focusItem ? ` todo-color-ink-${focusItem.color}` : ""}`,
                      },
                      focusItem ? `${focusItem.pct}%` : fmtHours(projectShare.totalMinutes),
                    ),
                    h(
                      "span",
                      { className: "todo-donut-cap" },
                      focusItem
                        ? `${bucketLabel(focusItem)} · ${fmtHours(focusItem.minutes)}`
                        : t("pom.allocDestinations", { n: items.length }),
                    ),
                  ),
                ),
                h(
                  "div",
                  { className: "todo-donut-legend" },
                  items.map((item) => {
                    const isSelected = Boolean(activeProject && activeProject.key === item.key);
                    const isDim = Boolean(activeProject && activeProject.key !== item.key);
                    return h(
                      "button",
                      {
                        key: item.key,
                        type: "button",
                        className: `todo-legend-row${isSelected ? " is-selected" : ""}${isDim ? " is-dim" : ""}`,
                        "data-tip": `${bucketLabel(item)} · ${item.pct}% · ${fmtHours(item.minutes)}`,
                        onMouseEnter: () => setHoveredProjectKey(item.key),
                        onMouseLeave: () => setHoveredProjectKey(null),
                        onClick: () => toggleFilter(item.key),
                      },
                      h(ProjectDot, { color: item.color }),
                      h("span", { className: "todo-legend-name" }, bucketLabel(item)),
                      h("span", { className: "todo-legend-meta" }, `${item.pct}% · ${fmtHours(item.minutes)}`),
                    );
                  }),
                ),
              ),
              h(
                "div",
                { className: "todo-dist-list" },
                distResult.items.length === 0
                  ? h("p", { className: "todo-pom-empty" }, t("pom.allocEmptyFilter"))
                  : distResult.items.map((row) => {
                      const pipCount = Math.min(4, Math.max(0, row.count));
                      const extraPips = Math.max(0, row.count - 4);
                      const barPct = Math.max(4, Math.round((row.minutes / distResult.maxMinutes) * 100));
                      return h(
                        "div",
                        { key: row.key, className: "todo-pom-dist-row" },
                        h(
                          "div",
                          { className: "todo-pom-dist-line" },
                          h(ProjectDot, { color: row.color }),
                          h("span", { className: `todo-pom-dist-name${row.isDeleted ? " is-deleted" : ""}` }, rowTitle(row)),
                          row.mergedCount > 1
                            ? h("span", { className: "todo-dist-merge-badge" }, `×${row.mergedCount}`)
                            : null,
                          h(
                            "span",
                            { className: `todo-dist-proj-chip todo-color-chip-${row.color}` },
                            rowProjectLabel(row),
                          ),
                          pipCount > 0
                            ? h(
                                "span",
                                { className: `todo-dist-pips todo-pips-${row.color}`, "aria-hidden": "true" },
                                Array.from({ length: pipCount }, (_, idx) => h("i", { key: idx })),
                                extraPips > 0 ? h("span", { className: "todo-dist-pips-plus" }, `+${extraPips}`) : null,
                              )
                            : null,
                          h(
                            "span",
                            { className: "todo-pom-dist-mins" },
                            `${fmtHours(row.minutes)} · ${
                              row.count === 0 && row.interrupted
                                ? t("pom.distOnlyInterrupted", { n: row.minutes })
                                : row.interrupted
                                  ? t("pom.distCountInterrupted", { n: row.count })
                                  : t("pom.allocPomsShort", { n: row.count })
                            }`,
                          ),
                        ),
                        h(
                          "span",
                          { className: "todo-pom-dist-track" },
                          h("span", {
                            className: `todo-pom-dist-fill todo-color-${row.color}`,
                            style: { width: `${barPct}%` },
                          }),
                        ),
                      );
                    }),
              ),
            ),
      );
    }

    function SettingNumber(props) {
      return h(
        "label",
        { className: "todo-setting" },
        h("span", null, props.label),
        h("input", {
          type: "number",
          className: "todo-input todo-input-num",
          min: props.min,
          max: props.max,
          value: props.value,
          onChange: (event) => {
            const value = Number(event.target.value);
            if (Number.isFinite(value)) props.onChange(Math.min(props.max, Math.max(props.min, Math.round(value))));
          },
        }),
      );
    }

    function clockOf(stamp) {
      if (!stamp) return "--:--";
      const date = new Date(Number(stamp));
      return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
    }

    /* ============================ 日历视图 ============================ */

    function CalendarView(props) {
      const { monthKey, setMonthKey, selectedDate, setSelectedDate, tasks, today, ui } = props;
      const [year, month] = monthKey.split("-").map(Number);
      const totalDays = daysInMonth(year, month);
      const firstWeekday = weekdayOf(`${monthKey}-01`);
      // 周一排第一列
      const offset = (firstWeekday + 6) % 7;
      const cells = [];

      for (let index = 0; index < offset; index += 1) {
        cells.push({ empty: true, key: `prev-${index}` });
      }
      for (let day = 1; day <= totalDays; day += 1) {
        const date = `${monthKey}-${pad2(day)}`;
        const dayTasks = tasks.filter((task) => task.due && task.due.date === date);
        const active = dayTasks.filter((task) => !task.done);
        const done = dayTasks.filter((task) => task.done);
        cells.push({
          empty: false,
          key: date,
          date,
          day,
          tasks: dayTasks,
          activeCount: active.length,
          doneCount: done.length,
          isToday: date === today,
          isSelected: date === selectedDate,
        });
      }

      const selectedTasks = selectedDate
        ? tasks.filter((task) => task.due && task.due.date === selectedDate)
        : [];

      return h(
        "div",
        { className: "todo-calendar" },
        h(
          "div",
          { className: "todo-calendar-head" },
          h(
            "div",
            { className: "todo-calendar-nav" },
            h(
              "button",
              {
                type: "button",
                className: "todo-icon-btn",
                onClick: () => setMonthKey(shiftMonth(monthKey, -1)),
                title: t("cal.prev"),
                "aria-label": t("cal.prev"),
              },
              h(Icon, { name: "chevron", size: 14, className: "todo-chevron-left" }),
            ),
            h("h2", { className: "todo-calendar-title" }, formatMonthYear(monthKey)),
            h(
              "button",
              {
                type: "button",
                className: "todo-icon-btn",
                onClick: () => setMonthKey(shiftMonth(monthKey, 1)),
                title: t("cal.next"),
                "aria-label": t("cal.next"),
              },
              h(Icon, { name: "chevron", size: 14 }),
            ),
          ),
          h(
            "div",
            { className: "todo-calendar-actions" },
            h(
              "button",
              {
                type: "button",
                className: "todo-btn todo-btn-sm",
                "data-tip": t("tip.calToday"),
                onClick: () => {
                  setMonthKey(monthKeyOf(today));
                  setSelectedDate(today);
                },
              },
              t("cal.today"),
            ),
          ),
        ),
        h(
          "div",
          { className: "todo-calendar-grid" },
          [1, 2, 3, 4, 5, 6, 0].map((weekday) =>
            h("div", { key: `wd-${weekday}`, className: "todo-calendar-weekday" }, t(`weekday.${weekday}`)),
          ),
          cells.map((cell) => {
            if (cell.empty) {
              return h("div", { key: cell.key, className: "todo-calendar-cell is-empty", "aria-hidden": "true" });
            }
            return h(
              "button",
              {
                key: cell.key,
                type: "button",
                className: `todo-calendar-cell${cell.isToday ? " is-today" : ""}${cell.isSelected ? " is-selected" : ""}`,
                onClick: () => setSelectedDate(cell.date),
                title: `${cell.date} (${cell.activeCount} active)`,
              },
              h(
                "div",
                { className: "todo-calendar-cell-top" },
                h("span", { className: "todo-calendar-num" }, cell.day),
                cell.activeCount > 0
                  ? h("span", { className: "todo-calendar-dot", "aria-hidden": "true" })
                  : null,
              ),
              h(
                "div",
                { className: "todo-calendar-pills" },
                cell.tasks.slice(0, 3).map((task) =>
                  h(
                    "span",
                    {
                      key: task.id,
                      className: `todo-calendar-pill${task.done ? " is-done" : ""} todo-priority-p${priorityOf(task)}`,
                    },
                    task.title,
                  ),
                ),
                cell.tasks.length > 3
                  ? h("span", { className: "todo-calendar-more" }, t("cal.more", { n: cell.tasks.length - 3 }))
                  : null,
              ),
            );
          }),
        ),
        selectedDate
          ? h(
              "div",
              { className: "todo-calendar-selected" },
              h(
                "header",
                { className: "todo-group-head" },
                h("h3", null, t("cal.dayTasks", { date: formatDue(selectedDate, today) })),
                h("span", { className: "todo-group-count" }, selectedTasks.length),
              ),
              selectedTasks.length === 0
                ? h(Empty, { icon: "calendar", text: t("empty.day") })
                : h(
                    "ul",
                    { className: "todo-list" },
                    selectedTasks.map((task) =>
                      h(TaskRow, {
                        key: task.id,
                        task,
                        tasks,
                        projects: props.projects,
                        today,
                        ui,
                      }),
                    ),
                  ),
            )
          : null,
      );
    }

    /* ============================ 页面骨架 ============================ */

    function ToastView(props) {
      const toast = props.toast;
      if (!toast) return null;
      return h(
        "div",
        {
          className: `todo-toast todo-toast-${toast.tone || "info"}${toast.kind === "completed" ? " todo-toast-completed" : ""}`,
          role: "status",
          onMouseEnter: props.onPause,
          onMouseLeave: props.onResume,
          onFocusCapture: props.onPause,
          onBlurCapture: props.onResume,
        },
        toast.kind === "completed" ? h("span", { className: "todo-toast-check", "aria-hidden": "true" }, h(Icon, { name: "check", size: 14 })) : null,
        h("span", { className: "todo-toast-text" }, toast.message),
        toast.detail ? h("span", { className: "todo-toast-detail" }, toast.detail) : null,
        toast.actionLabel && toast.onAction
          ? h(
              "button",
              {
                type: "button",
                className: "todo-toast-action",
                "data-tip": toast.actionLabel,
                onClick: () => {
                  props.onDismiss();
                  toast.onAction();
                },
              },
              toast.actionLabel,
            )
          : null,
        h(
          "button",
          {
            type: "button",
            className: "todo-toast-close",
            onClick: props.onDismiss,
            title: t("toast.dismiss"),
            "aria-label": t("toast.dismiss"),
          },
          h(Icon, { name: "close", size: 12 }),
        ),
      );
    }

    function TodoRail(props) {
      const { stats, done, total, tasks, today, ui } = props;
      const pct = total ? Math.round((done / total) * 100) : 0;
      const R = 24;
      const C = 2 * Math.PI * R;
      const dash = `${(pct / 100) * C} ${C}`;
      const goal = stats.goal || 8;
      const weekMax = Math.max(1, ...stats.days.map((day) => day.count));
      const weekdayShort = (date) => t(`weekday.short.${weekdayOf(date)}`);
      const upcoming = tasks
        .filter((task) => !task.parentId && !task.done && task.due && task.due.date > today)
        .sort((a, b) => dueSortValue(a.due) - dueSortValue(b.due))
        .slice(0, 4);

      return h(
        "aside",
        { className: "todo-rail" },
        h(
          "div",
          { className: "todo-rail-card" },
          h("div", { className: "todo-rail-head" }, h("h4", null, t("rail.overview"))),
          h(
            "div",
            { className: "todo-rail-overview" },
            h(
              "div",
              { className: "todo-rail-ring", role: "img", "aria-label": t("rail.progress", { done, total }) },
              h(
                "svg",
                { width: 56, height: 56, viewBox: "0 0 56 56", "aria-hidden": "true" },
                h("circle", { cx: 28, cy: 28, r: R, fill: "none", stroke: "var(--dsw-alias-bg-layer-2)", strokeWidth: 5 }),
                h("circle", {
                  cx: 28, cy: 28, r: R, fill: "none", stroke: "var(--todo-accent)", strokeWidth: 5,
                  strokeLinecap: "round", strokeDasharray: dash, transform: "rotate(-90 28 28)",
                }),
              ),
              h("span", { className: "todo-rail-ring-pct" }, `${pct}%`),
            ),
            h(
              "div",
              { className: "info" },
              h("b", null, t("rail.progress", { done, total })),
              h("span", null, t("rail.remaining", { n: Math.max(0, total - done) })),
            ),
          ),
        ),
        h(
          "div",
          { className: "todo-rail-card" },
          h(
            "div",
            { className: "todo-rail-head" },
            h("h4", null, t("rail.focusWeek")),
            h("span", { className: "more", onClick: () => ui.setView("pomodoro") }, h(Icon, { name: "chevron", size: 15 })),
          ),
          h(
            "div",
            { className: "todo-rail-week" },
            stats.days.map((day) => {
              const hgt = day.count > 0 ? Math.max(10, Math.round((day.count / weekMax) * 100)) : 4;
              return h(
                "div",
                { key: day.date, className: `c${day.count > 0 ? " on" : ""}` },
                h("i", { style: { height: `${hgt}%` } }),
                h("span", null, weekdayShort(day.date)),
              );
            }),
          ),
          h(
            "div",
            null,
            h("div", { className: "todo-rail-kv" }, h("span", { className: "k" }, h(Icon, { name: "pomodoro", size: 13 }), t("rail.todayPomo")), h("b", null, `${stats.todayCount} / ${goal}`)),
            h("div", { className: "todo-rail-kv" }, h("span", { className: "k" }, h(Icon, { name: "clock", size: 13 }), t("rail.focusMin")), h("b", null, t("rail.minutes", { n: stats.todayMinutes }))),
            h("div", { className: "todo-rail-kv" }, h("span", { className: "k" }, h(Icon, { name: "up", size: 13 }), t("rail.streak")), h("b", null, t("rail.days", { n: stats.streak }))),
          ),
        ),
        h(
          "div",
          { className: "todo-rail-card" },
          h(
            "div",
            { className: "todo-rail-head" },
            h("h4", null, t("rail.upcoming")),
            h("span", { className: "more", onClick: () => ui.setView("upcoming") }, h("span", { style: { fontSize: "11px" } }, t("rail.all"))),
          ),
          upcoming.length
            ? upcoming.map((task) => {
                const parts = task.due.date.split("-").map(Number);
                const month = parts[1];
                const dayNum = parts[2];
                return h(
                  "div",
                  { key: task.id, className: "todo-rail-up" },
                  h("div", { className: "todo-rail-date" }, h("b", null, dayNum), h("span", null, weekdayShort(task.due.date))),
                  h("div", { className: "txt" }, h("b", null, task.title), h("span", null, task.due.time || t(`date.monthShort.${month}`))),
                );
              })
            : h("p", { className: "todo-rail-empty" }, t("rail.nothingUpcoming")),
        ),
      );
    }

    const COMPANION_POS_KEY = `${NS}/companion-pos`;
    const COMPANION_COLLAPSE_KEY = `${NS}/companion-collapsed`;
    const panelViewListeners = new Set();
    let activePanelState = { mounted: false, view: "today" };
    let activePipWindow = null;
    let pipBlockedByHost = false;
    let dismissedFloatSession = false;

    function notifyPanelState(next) {
      activePanelState = next;
      panelViewListeners.forEach((fn) => {
        try {
          fn();
        } catch {
          /* Ignore listener errors */
        }
      });
    }

    function shouldShowCompanionFloat(pom, settings, panelState, now, pinned) {
      const funKind = resolveFunWidget(settings && settings.funWidget);
      if (funKind === "none") return false;
      if (pinned) return true;
      const floatMode = resolveCompanionFloat(settings && settings.companionFloat);
      if (floatMode === "off" || dismissedFloatSession) return false;
      if (panelState && panelState.mounted && panelState.view === "pomodoro") return false;
      if (floatMode === "always") return true;
      const s = pom || freshPomodoro(settings);
      const total = (s.mode === "focus" && s.focusMinutes ? s.focusMinutes : modeMinutes(s.mode, settings)) * 60000;
      const rem = pomodoroRemaining(s, typeof now === "number" ? now : Date.now());
      return Boolean(s.running) || s.mode === "short" || s.mode === "long" || rem < total;
    }

    function svgMarkup(pathD, size) {
      const s = size || 14;
      return `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${pathD}"/></svg>`;
    }

    function escapeHtml(text) {
      return String(text == null ? "" : text)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
    }

    function buildCompanionPodHtml(doc, options) {
      const { funKind, pom, settings, data, today, collapsed, allowPip, isPinned } = options;
      const stats = computeStats(data.sessions, today, settings.dailyGoal);
      const rem = pomodoroRemaining(pom, Date.now());
      const clock = formatClock(rem);
      const bound = pom.taskId ? (data.tasks || []).find((item) => item.id === pom.taskId) : null;
      const isLibrary = funKind === "buddy";
      const forest = !isLibrary ? buildForestModel(data.sessions, data.tasks, data.projects, today) : null;
      const library = isLibrary ? buildLibraryModel(data.sessions, data.tasks, data.projects, today, 18) : null;
      const subText = bound
        ? bound.title
        : isLibrary
          ? t("pom.library.todayAdded", { n: library.todayBooks })
          : t("pom.forest.todayPlanted", { n: forest.todayTrees });
      const iconName = isLibrary ? "bichon" : "sprout";
      const titleLabel = isLibrary
        ? `${t("pom.fun.buddy")} · ${library.totalBooks}`
        : `${t("pom.fun.terrarium")} · ${forest.totalTrees}`;

      if (collapsed) {
        return `
          <button type="button" class="todo-float-pill${isLibrary ? " is-warm" : ""}" data-float-action="expand" data-tip="${escapeHtml(t("pom.float.expand"))}">
            <span class="todo-float-pill-icon${isLibrary ? " is-warm" : ""}">${svgMarkup(ICON_PATHS[iconName], 14)}</span>
            <span class="todo-float-pill-clock">${escapeHtml(clock)}</span>
            <span class="todo-float-pill-name">${escapeHtml(titleLabel)}</span>
          </button>`;
      }

      let stageHtml = "";
      if (!isLibrary) {
        const latestGrove = forest.groves[forest.groves.length - 1] || { trees: [] };
        const miniTrees = latestGrove.trees
          .slice(-18)
          .sort((a, b) => a.yPct - b.yPct)
          .map((tr, idx) => {
            const w = Math.round(28 * (0.62 + tr.depth * 0.65) * tr.durFactor);
            return `<img class="todo-float-tree" src="${apiUrl(`assets/tree-${tr.species}.webp`)}" alt="" style="left:${tr.xPct.toFixed(1)}%;top:${tr.yPct.toFixed(1)}%;width:${w}px;z-index:${5 + idx}" />`;
          })
          .join("");
        stageHtml = `
          <div class="todo-float-forest">
            <img class="todo-forest-bg-img is-light" src="${apiUrl("assets/forest-bg-light.webp")}" alt="" />
            <img class="todo-forest-bg-img is-dark" src="${apiUrl("assets/forest-bg-dark.webp")}" alt="" />
            ${miniTrees}
            <span class="todo-float-forest-badge">${escapeHtml(t("pom.forest.countPill", { tier: t(forest.tierKey), n: forest.totalTrees }))}</span>
          </div>`;
      } else {
        const miniBooks = library.books
          .slice(-14)
          .map((b, idx) => `<img class="todo-float-book" src="${apiUrl(`assets/book-${b.sprite}.webp`)}" alt="" style="height:${Math.round(44 * b.hRatio)}px;z-index:${2 + idx}" />`)
          .join("");
        stageHtml = `
          <div class="todo-float-library">
            <div class="todo-float-shelf">${miniBooks}</div>
            <div class="todo-float-lib-bar">
              <img class="todo-float-bichon" src="${apiUrl("assets/buddy-bichon-3.webp")}" alt="" />
              <span>${escapeHtml(t("pom.library.countPill", { tier: t(library.tierKey), n: library.totalBooks, floors: library.floorCount }))}</span>
            </div>
          </div>`;
      }

      const pipBtn = allowPip
        ? `<button type="button" class="todo-float-mini-btn" data-float-action="pip" data-tip="${escapeHtml(t("pom.pipOpen"))}" aria-label="${escapeHtml(t("pom.pipOpen"))}">${svgMarkup(ICON_PATHS.pip, 13)}</button>`
        : "";
      const collapseBtn = doc === document
        ? `<button type="button" class="todo-float-mini-btn" data-float-action="collapse" data-tip="${escapeHtml(t("pom.float.collapse"))}" aria-label="${escapeHtml(t("pom.float.collapse"))}">${svgMarkup(ICON_PATHS.minus, 13)}</button>`
        : "";
      const closeBtn = doc === document
        ? `<button type="button" class="todo-float-mini-btn" data-float-action="close" data-tip="${escapeHtml(t("pom.popout.closeMini"))}" aria-label="${escapeHtml(t("pom.popout.closeMini"))}">${svgMarkup(ICON_PATHS.close, 13)}</button>`
        : "";

      return `
        <div class="todo-float-pod${isPinned ? " is-pinned" : ""}">
          <div class="todo-float-bar" data-float-drag="1" data-tip="${escapeHtml(t("pom.float.drag"))}">
            <span class="todo-float-title">${escapeHtml(titleLabel)}</span>
            <span class="todo-float-btns">${pipBtn}${collapseBtn}${closeBtn}</span>
          </div>
          ${stageHtml}
          <div class="todo-float-foot">
            <button type="button" class="todo-float-info-btn" data-float-action="open" data-tip="${escapeHtml(t("pom.open"))}">
              <span class="todo-float-clock${isLibrary ? " is-warm" : ""}">${escapeHtml(clock)}</span>
              <span class="todo-float-sub">${escapeHtml(subText)}</span>
            </button>
            <button type="button" class="todo-float-play${isLibrary ? " is-warm" : ""}" data-float-action="toggle" data-tip="${escapeHtml(pom.running ? t("tip.pomTogglePause") : t("tip.pomToggleStart"))}" aria-label="${escapeHtml(pom.running ? t("pom.pause") : t("pom.start"))}">
              ${svgMarkup(pom.running ? ICON_PATHS.pause : ICON_PATHS.play, 13)}
            </button>
          </div>
        </div>`;
    }

    async function openCompanionPiP() {
      if (!canOpenPiP() || pipBlockedByHost) return null;
      try {
        if (activePipWindow && !activePipWindow.closed) {
          activePipWindow.focus();
          setCompanionPopoutState({ pipOpen: true, pinnedInPage: false });
          return activePipWindow;
        }
        const pipWin = await window.documentPictureInPicture.requestWindow({ width: 268, height: 312 });
        activePipWindow = pipWin;
        setCompanionPopoutState({ pipOpen: true, pinnedInPage: false });
        const pipDoc = pipWin.document;
        pipDoc.title = t("pom.capsule");

        if (typeof document !== "undefined") {
          const hostStyles = document.querySelectorAll("style, link[rel='stylesheet']");
          hostStyles.forEach((node) => {
            pipDoc.head.appendChild(node.cloneNode(true));
          });
          if (typeof window.getComputedStyle === "function" && document.documentElement) {
            const rootCs = window.getComputedStyle(document.documentElement);
            const bodyCs = document.body ? window.getComputedStyle(document.body) : null;
            for (let i = 0; i < rootCs.length; i += 1) {
              const prop = rootCs[i];
              if (prop && prop.startsWith("--dsw-")) {
                pipDoc.documentElement.style.setProperty(prop, rootCs.getPropertyValue(prop));
              }
            }
            if (bodyCs) {
              for (let i = 0; i < bodyCs.length; i += 1) {
                const prop = bodyCs[i];
                if (prop && prop.startsWith("--dsw-")) {
                  pipDoc.body.style.setProperty(prop, bodyCs.getPropertyValue(prop));
                }
              }
            }
          }
          if (document.body && document.body.hasAttribute("data-ds-dark-theme")) {
            pipDoc.body.setAttribute("data-ds-dark-theme", document.body.getAttribute("data-ds-dark-theme") || "");
          }
        }

        pipDoc.body.style.margin = "0";
        pipDoc.body.style.padding = "8px";
        pipDoc.body.style.display = "grid";
        pipDoc.body.style.placeItems = "center";

        const container = pipDoc.createElement("div");
        container.className = "todo-companion-float is-pip";
        pipDoc.body.appendChild(container);

        let lastSig = "";
        const renderPip = () => {
          if (pipWin.closed) return;
          const data = dataStore.getState();
          const settings = normalizedSettings(data.settings);
          const funKind = resolveFunWidget(settings.funWidget);
          const pom = pomodoroEngine.get();
          const renderKind = funKind === "none" ? "terrarium" : funKind;
          container.setAttribute("data-todo-theme", resolveThemeId(settings.theme));
          const html = buildCompanionPodHtml(pipDoc, {
            funKind: renderKind,
            pom,
            settings,
            data,
            today: dataStore.getToday(),
            collapsed: false,
            allowPip: false,
            isPinned: false,
          });
          if (html !== lastSig) {
            lastSig = html;
            container.innerHTML = html;
          }
        };

        container.addEventListener("click", (ev) => {
          const btn = ev.target && typeof ev.target.closest === "function" ? ev.target.closest("[data-float-action]") : null;
          if (!btn) return;
          const act = btn.getAttribute("data-float-action");
          if (act === "toggle") {
            requestNotifyPermission();
            pomodoroEngine.dispatch({ type: "toggle" });
          } else if (act === "open") {
            if (typeof window.focus === "function") window.focus();
            openPanel();
          }
        });

        renderPip();
        const unsubPom = pomodoroEngine.subscribe(renderPip);
        const unsubStore = dataStore.subscribe(renderPip);
        const tick = pipWin.setInterval(renderPip, 500);
        pipWin.addEventListener("pagehide", () => {
          pipWin.clearInterval(tick);
          unsubPom();
          unsubStore();
          if (activePipWindow === pipWin) activePipWindow = null;
          setCompanionPopoutState({ pipOpen: false });
        });
        return pipWin;
      } catch {
        pipBlockedByHost = true;
        return null;
      }
    }

    async function toggleCompanionPopout() {
      if (isCompanionPopoutOpen()) {
        if (activePipWindow && !activePipWindow.closed) {
          try {
            activePipWindow.close();
          } catch {
            /* Ignore */
          }
          activePipWindow = null;
        }
        setCompanionPopoutState({ pipOpen: false, pinnedInPage: false });
        dataStore.toast(t("pom.popout.toastClosed"));
        return { open: false, mode: "closed" };
      }

      dismissedFloatSession = false;
      const pipWin = await openCompanionPiP();
      if (pipWin) {
        dataStore.toast(t("pom.popout.toastPip"));
        return { open: true, mode: "pip" };
      }

      try {
        if (typeof window !== "undefined" && window.localStorage) {
          window.localStorage.removeItem(COMPANION_COLLAPSE_KEY);
        }
      } catch {
        /* Ignore storage error */
      }
      setCompanionPopoutState({ pipOpen: false, pinnedInPage: true });
      dataStore.toast(t("pom.popout.toastInPage"));
      return { open: true, mode: "in-page" };
    }

    function createGlobalCompanionMount() {
      if (typeof document === "undefined" || !document.body || typeof document.createElement !== "function" || typeof document.body.appendChild !== "function") {
        return () => {};
      }
      const existing = document.getElementById(`${NS}-companion-float`);
      if (existing) existing.remove();

      const host = document.createElement("aside");
      host.id = `${NS}-companion-float`;
      host.className = "todo-companion-float";
      host.hidden = true;
      document.body.appendChild(host);

      const demo = typeof window !== "undefined" ? window.__dshTodoPreview : undefined;
      if (demo && demo.popoutOpen) {
        companionPopoutState = { pipOpen: false, pinnedInPage: true };
      }

      let pos = { right: 20, bottom: 20 };
      let collapsed = false;
      try {
        const rawPos = window.localStorage && window.localStorage.getItem(COMPANION_POS_KEY);
        if (rawPos) {
          const parsed = JSON.parse(rawPos);
          if (Number.isFinite(parsed.right) && Number.isFinite(parsed.bottom)) {
            pos = {
              right: Math.max(8, Math.min(800, parsed.right)),
              bottom: Math.max(8, Math.min(600, parsed.bottom)),
            };
          }
        }
        collapsed = Boolean(window.localStorage && window.localStorage.getItem(COMPANION_COLLAPSE_KEY) === "1");
      } catch {
        /* Ignore storage errors */
      }

      const applyPos = () => {
        host.style.right = `${pos.right}px`;
        host.style.bottom = `${pos.bottom}px`;
      };
      applyPos();

      let lastHtml = "";
      let lastPinned = false;
      const paint = () => {
        const data = dataStore.getState();
        const settings = normalizedSettings(data.settings);
        const pom = pomodoroEngine.get();
        if (pom.running) dismissedFloatSession = false;
        const isPinned = Boolean(companionPopoutState.pinnedInPage);
        if (isPinned && !lastPinned) {
          collapsed = false;
        }
        lastPinned = isPinned;
        const visible = shouldShowCompanionFloat(pom, settings, activePanelState, Date.now(), isPinned);
        host.hidden = !visible;
        host.setAttribute("data-todo-theme", resolveThemeId(settings.theme));
        if (!visible) return;
        const html = buildCompanionPodHtml(document, {
          funKind: resolveFunWidget(settings.funWidget),
          pom,
          settings,
          data,
          today: dataStore.getToday(),
          collapsed,
          allowPip: canOpenPiP() && !pipBlockedByHost,
          isPinned,
        });
        if (html !== lastHtml) {
          lastHtml = html;
          host.innerHTML = html;
        }
      };

      const onClick = (ev) => {
        const btn = ev.target && typeof ev.target.closest === "function" ? ev.target.closest("[data-float-action]") : null;
        if (!btn) return;
        const action = btn.getAttribute("data-float-action");
        if (action === "toggle") {
          requestNotifyPermission();
          pomodoroEngine.dispatch({ type: "toggle" });
        } else if (action === "collapse") {
          collapsed = true;
          try {
            if (window.localStorage) window.localStorage.setItem(COMPANION_COLLAPSE_KEY, "1");
          } catch {
            /* Ignore */
          }
          paint();
        } else if (action === "expand") {
          collapsed = false;
          try {
            if (window.localStorage) window.localStorage.removeItem(COMPANION_COLLAPSE_KEY);
          } catch {
            /* Ignore */
          }
          paint();
        } else if (action === "close") {
          if (companionPopoutState.pinnedInPage) {
            setCompanionPopoutState({ pinnedInPage: false });
            dataStore.toast(t("pom.popout.toastClosed"));
          } else {
            dismissedFloatSession = true;
            paint();
          }
        } else if (action === "pip") {
          openCompanionPiP().then((win) => {
            if (win) dataStore.toast(t("pom.popout.toastPip"));
          });
        } else if (action === "open") {
          openPanel();
        }
      };

      let dragStart = null;
      const onPointerDown = (ev) => {
        const bar = ev.target && typeof ev.target.closest === "function" ? ev.target.closest("[data-float-drag]") : null;
        const inBtn = ev.target && typeof ev.target.closest === "function" ? ev.target.closest("button") : null;
        if (!bar || inBtn) return;
        dragStart = { x: ev.clientX, y: ev.clientY, right: pos.right, bottom: pos.bottom };
        if (typeof bar.setPointerCapture === "function" && ev.pointerId !== undefined) {
          try {
            bar.setPointerCapture(ev.pointerId);
          } catch {
            /* Ignore */
          }
        }
      };
      const onPointerMove = (ev) => {
        if (!dragStart) return;
        const maxR = typeof window !== "undefined" && window.innerWidth ? Math.max(20, window.innerWidth - 260) : 800;
        const maxB = typeof window !== "undefined" && window.innerHeight ? Math.max(20, window.innerHeight - 260) : 600;
        pos = {
          right: Math.max(8, Math.min(maxR, Math.round(dragStart.right - (ev.clientX - dragStart.x)))),
          bottom: Math.max(8, Math.min(maxB, Math.round(dragStart.bottom - (ev.clientY - dragStart.y)))),
        };
        applyPos();
      };
      const onPointerUp = () => {
        if (!dragStart) return;
        dragStart = null;
        try {
          if (window.localStorage) window.localStorage.setItem(COMPANION_POS_KEY, JSON.stringify(pos));
        } catch {
          /* Ignore */
        }
      };

      host.addEventListener("click", onClick);
      host.addEventListener("pointerdown", onPointerDown);
      if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
        window.addEventListener("pointermove", onPointerMove);
        window.addEventListener("pointerup", onPointerUp);
      }

      dataStore.load().catch(() => {});
      paint();
      const unsubPom = pomodoroEngine.subscribe(paint);
      const unsubStore = dataStore.subscribe(paint);
      panelViewListeners.add(paint);
      companionPopoutListeners.add(paint);
      const timer = typeof setInterval === "function" ? setInterval(paint, 1000) : null;

      return () => {
        if (timer !== null) clearInterval(timer);
        unsubPom();
        unsubStore();
        panelViewListeners.delete(paint);
        companionPopoutListeners.delete(paint);
        host.removeEventListener("click", onClick);
        host.removeEventListener("pointerdown", onPointerDown);
        if (typeof window !== "undefined" && typeof window.removeEventListener === "function") {
          window.removeEventListener("pointermove", onPointerMove);
          window.removeEventListener("pointerup", onPointerUp);
        }
        host.remove();
        setCompanionPopoutState({ pipOpen: false, pinnedInPage: false });
        if (activePipWindow && !activePipWindow.closed) {
          try {
            activePipWindow.close();
          } catch {
            /* Ignore */
          }
          activePipWindow = null;
        }
      };
    }

    function createGlobalTooltipMount() {
      if (typeof document === "undefined" || !document.body || typeof document.createElement !== "function" || typeof document.body.appendChild !== "function") {
        return () => {};
      }
      const existing = document.getElementById(`${NS}-tooltip`);
      if (existing) existing.remove();

      const tipEl = document.createElement("div");
      if (typeof tipEl.setAttribute !== "function") return () => {};
      tipEl.id = `${NS}-tooltip`;
      tipEl.className = "todo-tooltip";
      tipEl.setAttribute("role", "tooltip");
      tipEl.hidden = true;
      document.body.appendChild(tipEl);

      const SCOPE_SEL = `.todo-root, .todo-footer-timer, .todo-footer-rail, #${NS}-companion-float`;
      let activeAnchor = null;
      let isOpen = false;
      let lastClosedAt = 0;
      let showTimer = null;

      const clearTimer = () => {
        if (showTimer !== null && typeof clearTimeout === "function") {
          clearTimeout(showTimer);
          showTimer = null;
        }
      };

      const hideTip = () => {
        clearTimer();
        if (isOpen) {
          isOpen = false;
          lastClosedAt = Date.now();
        }
        activeAnchor = null;
        tipEl.hidden = true;
        tipEl.removeAttribute("data-open");
      };

      const resolveTipAnchor = (target) => {
        if (!target || typeof target.closest !== "function") return null;
        const inScope = target.closest(SCOPE_SEL);
        if (!inScope) return null;
        const anchor = target.closest("[data-tip], [title], button[aria-label]");
        if (!anchor || !anchor.closest(SCOPE_SEL)) return null;
        const nativeTitle = anchor.getAttribute("title");
        if (nativeTitle) {
          if (!anchor.getAttribute("data-tip")) anchor.setAttribute("data-tip", nativeTitle);
          anchor.removeAttribute("title");
        }
        const text = anchor.getAttribute("data-tip") || (anchor.tagName === "BUTTON" ? anchor.getAttribute("aria-label") : "");
        if (!text || !text.trim()) return null;
        return { anchor, text: text.trim(), kbd: (anchor.getAttribute("data-tip-kbd") || "").trim() };
      };

      const positionAndShow = (anchor, text, kbd, instant) => {
        if (!anchor || (typeof anchor.isConnected === "boolean" && !anchor.isConnected)) {
          hideTip();
          return;
        }
        activeAnchor = anchor;
        tipEl.innerHTML = `<span class="todo-tooltip-text">${escapeHtml(text)}</span>${kbd ? `<kbd class="todo-tooltip-kbd">${escapeHtml(kbd)}</kbd>` : ""}`;
        if (instant) tipEl.setAttribute("data-instant", "1");
        else tipEl.removeAttribute("data-instant");
        tipEl.hidden = false;

        if (typeof anchor.getBoundingClientRect === "function" && typeof tipEl.getBoundingClientRect === "function") {
          const rect = anchor.getBoundingClientRect();
          const tRect = tipEl.getBoundingClientRect();
          const vw = typeof window !== "undefined" && window.innerWidth ? window.innerWidth : 1280;
          const vh = typeof window !== "undefined" && window.innerHeight ? window.innerHeight : 800;
          const tipW = tRect.width || 160;
          const tipH = tRect.height || 28;
          let top = rect.top - tipH - 8;
          let place = "top";
          if (top < 8 && rect.bottom + tipH + 8 <= vh) {
            top = rect.bottom + 8;
            place = "bottom";
          } else if (top < 8) {
            top = 8;
          }
          const centerX = rect.left + rect.width / 2;
          const left = Math.max(8, Math.min(Math.max(8, vw - tipW - 8), Math.round(centerX - tipW / 2)));
          const caretX = Math.max(12, Math.min(Math.max(12, tipW - 12), Math.round(centerX - left)));
          tipEl.setAttribute("data-place", place);
          tipEl.style.left = `${left}px`;
          tipEl.style.top = `${Math.round(top)}px`;
          tipEl.style.setProperty("--todo-caret-x", `${caretX}px`);
        }
        tipEl.setAttribute("data-open", "1");
        isOpen = true;
      };

      const onPointerOver = (ev) => {
        if (ev && ev.pointerType === "touch") return;
        const found = resolveTipAnchor(ev && ev.target);
        if (!found) {
          if (activeAnchor) hideTip();
          return;
        }
        if (found.anchor === activeAnchor && isOpen) {
          const freshText = found.anchor.getAttribute("data-tip") || found.text;
          positionAndShow(found.anchor, freshText, found.kbd, true);
          return;
        }
        clearTimer();
        const warm = isOpen || Date.now() - lastClosedAt < 320;
        if (warm) {
          positionAndShow(found.anchor, found.text, found.kbd, true);
        } else if (typeof setTimeout === "function") {
          activeAnchor = found.anchor;
          showTimer = setTimeout(() => {
            showTimer = null;
            const latestText = found.anchor.getAttribute("data-tip") || found.text;
            positionAndShow(found.anchor, latestText, found.kbd, false);
          }, 150);
        }
      };

      const onPointerOut = (ev) => {
        if (!activeAnchor) return;
        const related = ev && ev.relatedTarget;
        if (related && typeof activeAnchor.contains === "function" && activeAnchor.contains(related)) return;
        const nextFound = resolveTipAnchor(related);
        if (nextFound) return;
        hideTip();
      };

      const onFocusIn = (ev) => {
        const found = resolveTipAnchor(ev && ev.target);
        if (!found) return;
        try {
          if (typeof found.anchor.matches === "function" && !found.anchor.matches(":focus-visible")) return;
        } catch {
          /* Ignore selector error */
        }
        positionAndShow(found.anchor, found.text, found.kbd, true);
      };

      const onPointerDown = (ev) => {
        if (ev && ev.pointerType === "touch") {
          hideTip();
          return;
        }
        if (activeAnchor) {
          setTimeout(() => {
            if (!activeAnchor) return;
            const updated = resolveTipAnchor(activeAnchor);
            if (updated && isOpen) positionAndShow(updated.anchor, updated.text, updated.kbd, true);
            else hideTip();
          }, 20);
        }
      };

      const onKeyDown = (ev) => {
        if (ev && ev.key === "Escape") hideTip();
      };

      if (typeof document.addEventListener === "function") {
        document.addEventListener("pointerover", onPointerOver);
        document.addEventListener("pointerout", onPointerOut);
        document.addEventListener("focusin", onFocusIn);
        document.addEventListener("focusout", hideTip);
        document.addEventListener("pointerdown", onPointerDown);
        document.addEventListener("scroll", hideTip, true);
      }
      if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
        window.addEventListener("resize", hideTip);
        window.addEventListener("keydown", onKeyDown);
      }

      const demo = typeof window !== "undefined" ? window.__dshTodoPreview : undefined;
      let demoTimer = null;
      if (demo && typeof demo.hoverSelector === "string" && demo.hoverSelector.trim() && typeof setTimeout === "function") {
        demoTimer = setTimeout(() => {
          try {
            const el = document.querySelector && document.querySelector(demo.hoverSelector.trim());
            const found = resolveTipAnchor(el);
            if (found) positionAndShow(found.anchor, found.text, found.kbd, true);
          } catch {
            /* Ignore invalid selector */
          }
        }, 350);
      }

      return () => {
        clearTimer();
        if (demoTimer !== null && typeof clearTimeout === "function") clearTimeout(demoTimer);
        if (typeof document.removeEventListener === "function") {
          document.removeEventListener("pointerover", onPointerOver);
          document.removeEventListener("pointerout", onPointerOut);
          document.removeEventListener("focusin", onFocusIn);
          document.removeEventListener("focusout", hideTip);
          document.removeEventListener("pointerdown", onPointerDown);
          document.removeEventListener("scroll", hideTip, true);
        }
        if (typeof window !== "undefined" && typeof window.removeEventListener === "function") {
          window.removeEventListener("resize", hideTip);
          window.removeEventListener("keydown", onKeyDown);
        }
        tipEl.remove();
      };
    }

    function TodoPage(props) {
      useLocaleTick();
      const state = useStore(dataStore);
      const today = dataStore.getToday();
      const status = dataStore.getStatus();
      const toast = dataStore.getToast();

      // 预览页约定（lead 要求）：读取 window.__dshTodoPreview，只在初始化时读一次
      const demo = typeof window !== "undefined" ? window.__dshTodoPreview : undefined;
      const initialView = demo && typeof demo.view === "string" ? demo.view : "today";
      if (demo && (demo.locale === "zh" || demo.locale === "en")) {
        previewLocale = demo.locale;
      }

      const [view, setView] = useState(initialView);
      const [query, setQuery] = useState("");
      const [priorities, setPriorities] = useState([]);
      const [detailTask, setDetailTask] = useState(null);
      const [settingsOpen, setSettingsOpen] = useState(false);
      const [calendarMonth, setCalendarMonth] = useState(monthKeyOf(today));
      const [selectedDate, setSelectedDate] = useState(today);

      useEffect(() => {
        dataStore.load().catch(() => {});
        const releasePomodoro = pomodoroEngine.retain();
        return () => {
          releasePomodoro();
        };
      }, []);

      const activeView = query ? "search" : view;

      useEffect(() => {
        notifyPanelState({ mounted: true, view: activeView });
        return () => {
          notifyPanelState({ mounted: false, view: "today" });
        };
      }, [activeView]);

      const derived = useMemo(
        () =>
          deriveView({
            tasks: state.tasks,
            projects: state.projects,
            view: activeView,
            today,
            query,
            priorities,
            selectedDate,
          }),
        [state.tasks, state.projects, activeView, today, query, priorities, selectedDate],
      );

      const counts = useMemo(() => {
        const result = {
          today: countToday(state.tasks, today),
          upcoming: state.tasks.filter((task) => !task.parentId && !task.done && task.due && task.due.date > today).length,
          inbox: state.tasks.filter((task) => !task.parentId && !task.done && !task.due).length,
          completed: state.tasks.filter((task) => task.done).length,
        };
        state.projects.forEach((project) => {
          result[`project:${project.id}`] = state.tasks.filter(
            (task) => !task.parentId && !task.done && task.projectId === project.id,
          ).length;
        });
        return result;
      }, [state.tasks, state.projects, today]);

      const stats = useMemo(
        () => computeStats(state.sessions, today, state.settings.dailyGoal),
        [state.sessions, today, state.settings.dailyGoal],
      );

      const topbarStats = useMemo(() => {
        const todayTasks = state.tasks.filter(
          (task) => !task.parentId && task.due && task.due.date === today,
        );
        return { done: todayTasks.filter((task) => task.done).length, total: todayTasks.length };
      }, [state.tasks, today]);

      const defaultsForQuick = useMemo(() => {
        if (view === "today") return { today, due: { date: today, time: null } };
        if (view.startsWith("project:")) {
          const project = state.projects.find((item) => item.id === view.slice("project:".length));
          return { today, projectName: project ? project.name : null, projectId: project ? project.id : null };
        }
        if (view === "upcoming") return { today, due: { date: addDays(today, 1), time: null } };
        if (view === "calendar" || view.startsWith("calendar:")) return { today, due: { date: selectedDate || today, time: null } };
        return { today, due: null };
      }, [view, today, state.projects, selectedDate]);

      const handleCreate = async (input) => {
        requestNotifyPermission();
        try {
          let projectId = defaultsForQuick.projectId || null;
          if (input.project) {
            const project = await dataStore.ensureProject(input.project);
            projectId = project.id;
          }
          const created = await dataStore.createTask({
            title: input.title,
            due: input.due,
            priority: input.priority,
            projectId,
            labels: input.labels,
            recurrence: input.recurrence,
          });
          dataStore.toast(t("toast.added", { title: created.title }));
        } catch {
          /* store 已经把错误弹成提示条 */
        }
      };

      const handleMove = (task, delta) => {
        const siblings = state.tasks
          .filter((item) => item.parentId === task.parentId && Boolean(item.done) === Boolean(task.done))
          .sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0));
        const index = siblings.findIndex((item) => item.id === task.id);
        const targetIndex = index + delta;
        if (targetIndex < 0 || targetIndex >= siblings.length) return;
        const target = siblings[targetIndex];
        const beforeId = delta > 0 ? (siblings[targetIndex + 1] ? siblings[targetIndex + 1].id : null) : target.id;
        dataStore.moveTask(task, beforeId);
      };

      // 详情抽屉与任务行共用：直接开始计时，不跳转页面；任务级时长优先。
      const handleStartFocus = (task) => {
        requestNotifyPermission();
        const pom = pomodoroEngine.get();
        const minutes = taskFocusMinutes(task);
        if (!pom.running) {
          pomodoroEngine.dispatch({ type: "bind", taskId: task.id });
          pomodoroEngine.dispatch({ type: "setMode", mode: "focus" });
          pomodoroEngine.dispatch(minutes ? { type: "start", minutes } : { type: "start" });
        } else {
          pomodoroEngine.dispatch({ type: "bind", taskId: task.id });
        }
        dataStore.toast(
          minutes ? t("toast.focusStartedFor", { title: task.title, n: minutes }) : t("toast.focusStarted", { title: task.title }),
        );
      };

      const handleAddSubtask = (parent, title) => {
        dataStore
          .createTask({ title, parentId: parent.id })
          .then(() => {
            setDetailTask((current) => (current && current.id === parent.id ? { ...current } : current));
          })
          .catch(() => {
            /* store 已经把错误弹成提示条 */
          });
      };

      const ui = {
        onToggle: (task) => dataStore.toggleTask(task),
        onDelete: (task) => {
          if (detailTask && detailTask.id === task.id) setDetailTask(null);
          dataStore.deleteTask(task);
        },
        onMove: handleMove,
        onOpen: (task) => setDetailTask(task),
        onFocus: handleStartFocus,
        onStartFocus: handleStartFocus,
        onUpdate: (id, changes) => dataStore.updateTask(id, changes),
        onClose: () => setDetailTask(null),
        onAddSubtask: handleAddSubtask,
        onCreateProject: (name, color) => dataStore.createProject(name, color),
        onUpdateProject: (id, changes) => dataStore.updateProject(id, changes),
        onDeleteProject: (project) => dataStore.deleteProject(project),
        onCycleProjectColor: (project) => {
          const index = PROJECT_COLORS.indexOf(project.color);
          const next = PROJECT_COLORS[(index + 1) % PROJECT_COLORS.length];
          dataStore.updateProject(project.id, { color: next });
        },
        onSettings: (changes) => dataStore.updateSettings(changes),
        onTheme: (theme) => dataStore.updateTheme(theme),
        onOpenSettings: () => setSettingsOpen(true),
        onRefresh: () => dataStore.load(),
        onTogglePomodoro: () => {
          requestNotifyPermission();
          pomodoroEngine.dispatch({ type: "toggle" });
        },
        onPomodoroMode: (mode) => pomodoroEngine.dispatch({ type: "setMode", mode }),
        onPomodoroToggle: () => {
          requestNotifyPermission();
          pomodoroEngine.dispatch({ type: "toggle" });
        },
        onPomodoroSkip: () => pomodoroEngine.dispatch({ type: "skip" }),
        onPomodoroAbandon: () => pomodoroEngine.dispatch({ type: "abandon" }),
        onPomodoroBind: (taskId) => pomodoroEngine.dispatch({ type: "bind", taskId }),
        setView,
        setQuery,
        togglePriority: (priority) => {
          setPriorities((list) =>
            list.includes(priority) ? list.filter((item) => item !== priority) : [...list, priority],
          );
        },
        setPriorities,
        focusedTaskId: pomodoroEngine.get().taskId,
        globalFocusMinutes: state.settings.focusMinutes,
        hasFilters: query !== "" || priorities.length > 0,
      };

      const resolvedDetail = detailTask
        ? state.tasks.find((task) => task.id === detailTask.id) || detailTask
        : null;

      return h(
        "div",
        { className: "todo-root", "data-todo-theme": resolveThemeId(state.settings.theme) },
        h(Sidebar, {
          view,
          setView,
          projects: state.projects,
          counts,
          stats,
          today,
          ui,
        }),
        h(
          "main",
          { className: "todo-content" },
          h(TopBar, {
            view: activeView,
            projects: state.projects,
            today,
            stats: topbarStats,
            pomodoro: pomodoroEngine.get(),
            ui: { ...ui, query, priorities },
            calendarMonth,
          }),
          status === "loading" && state.tasks.length === 0
            ? h(
                "div",
                { className: "todo-body todo-body-loading" },
                h("span", { className: "todo-spinner", "aria-hidden": "true" }),
                h("p", null, t("empty.loading")),
              )
            : status === "error" && state.tasks.length === 0
              ? h(
                  "div",
                  { className: "todo-body todo-body-error" },
                  h("p", null, t("topbar.error", { message: dataStore.getError() || "" })),
                  h("button", { type: "button", className: "todo-btn", "data-tip": t("topbar.retry"), onClick: () => dataStore.load() }, t("topbar.retry")),
                )
              : h(
                  "div",
                  { className: "todo-body" },
                  view === "pomodoro"
                    ? h(PomodoroView, {
                        tasks: state.tasks,
                        projects: state.projects,
                        today,
                        settings: state.settings,
                        sessions: state.sessions,
                        ui,
                      })
                    : view === "calendar"
                      ? h(CalendarView, {
                          monthKey: calendarMonth,
                          setMonthKey: setCalendarMonth,
                          selectedDate,
                          setSelectedDate,
                          tasks: state.tasks,
                          projects: state.projects,
                          today,
                          ui,
                        })
                      : h(
                          "div",
                          { className: "todo-workspace" },
                          h(
                            "div",
                            { className: "todo-pane" },
                            view !== "completed" && !query
                              ? h(QuickAdd, {
                                  projects: state.projects,
                                  defaults: defaultsForQuick,
                                  onCreate: handleCreate,
                                  autoFocus: view === "today" || view === "inbox",
                                })
                              : null,
                            h(TaskList, {
                              view: activeView,
                              groups: derived.groups,
                              total: derived.total,
                              tasks: state.tasks,
                              projects: state.projects,
                              today,
                              ui,
                            }),
                          ),
                          query
                            ? null
                            : h(TodoRail, {
                                stats,
                                done: topbarStats.done,
                                total: topbarStats.total,
                                tasks: state.tasks,
                                today,
                                ui,
                              }),
                        ),
                ),
        ),
        resolvedDetail
          ? h(TaskDetail, {
              task: resolvedDetail,
              tasks: state.tasks,
              projects: state.projects,
              today,
              ui,
            })
          : null,
        settingsOpen ? h(PluginSettingsDrawer, { settings: state.settings, ui, onClose: () => setSettingsOpen(false) }) : null,
        h(ToastView, { toast, onDismiss: dataStore.dismissToast, onPause: dataStore.pauseToast, onResume: dataStore.resumeToast }),
      );
    }

    /* ============================ 样式（只用宿主 token） ============================ */

    const CSS = `
.todo-root {
  /* 结构色、圆角、阴影全部派生自宿主 token；品牌强调色在文末 brand-palette 声明 */
  --todo-danger: var(--dsw-alias-state-error-primary);
  --todo-warn: var(--dsw-alias-state-warn-primary);
  --todo-ok: var(--dsw-alias-state-success-primary);
  --todo-info: var(--dsw-alias-state-business-primary);
  --todo-r-sm: var(--dsw-radius-sm);
  --todo-r-md: var(--dsw-radius-md);
  --todo-r-lg: var(--dsw-radius-lg);
  --todo-shadow-sm: var(--dsw-shadow-lv1);
  --todo-shadow-md: var(--dsw-shadow-lv2);
  display: grid;
  grid-template-columns: 236px minmax(0, 1fr);
  width: 100%;
  height: 100%;
  min-height: 0;
  overflow: hidden;
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font-family: inherit;
  font-size: 13.5px;
  line-height: 1.5;
  position: relative;
}
.todo-root *,
.todo-root *::before,
.todo-root *::after { box-sizing: border-box; }
.todo-root button { font-family: inherit; font-size: inherit; color: inherit; }
.todo-root input,
.todo-root textarea,
.todo-root select { font-family: inherit; font-size: inherit; }
.todo-root ::selection { background: color-mix(in oklab, var(--todo-accent) 26%, transparent); }
.todo-root :focus-visible { outline: 2px solid var(--dsw-focus-ring-color, var(--todo-accent)); outline-offset: 1px; }
.todo-root svg { display: block; flex: none; }

/* ---------- 侧边栏 ---------- */
.todo-panel-icon { position: relative; display: inline-flex; align-items: center; line-height: 0; }
.todo-setting-text { display: inline-flex; align-items: baseline; gap: 6px; }
.todo-setting-hint {
  font-style: normal; font-size: 11px;
  color: var(--dsw-alias-label-caption);
}
.todo-setting-actions { display: inline-flex; align-items: center; gap: 8px; }
.todo-nav {
  display: flex; flex-direction: column; gap: 18px;
  min-height: 0; height: 100%;
  padding: 16px 12px 14px;
  border-right: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1);
  overflow-y: auto; overscroll-behavior: contain;
  scrollbar-width: thin;
}
.todo-brand { display: flex; gap: 9px; align-items: flex-start; padding: 2px 4px 4px; }
.todo-brand-mark { display: block; width: 30px; height: 30px; flex: none; line-height: 0; }
.todo-brand-mark svg { display: block; width: 100%; height: 100%; }
.todo-brand-text { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
.todo-brand-text strong { font-size: 14px; letter-spacing: 0.01em; }
.todo-brand-text span { font-size: 11px; color: var(--dsw-alias-label-tertiary); line-height: 1.35; }
.todo-nav-section { display: flex; flex-direction: column; gap: 2px; }
.todo-nav-section h4 {
  margin: 0 0 4px; padding: 0 8px;
  font-size: 10.5px; font-weight: 600; letter-spacing: 0.12em; text-transform: uppercase;
  color: var(--dsw-alias-label-caption);
}
.todo-nav-head { display: flex; align-items: center; justify-content: space-between; }
.todo-nav-head h4 { margin-bottom: 0; }
.todo-nav-item {
  display: flex; align-items: center; gap: 9px;
  padding: 7px 8px; border: 0; border-radius: var(--dsw-radius-sm);
  background: transparent; color: var(--dsw-alias-label-secondary);
  cursor: pointer; text-align: left; transition: background 120ms ease, color 120ms ease;
}
.todo-nav-item:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.todo-nav-item.is-active {
  background: var(--dsw-alias-interactive-bg-active);
  color: var(--dsw-alias-label-primary);
  box-shadow: inset 0 0 0 1px var(--dsw-alias-border-l2);
}
.todo-nav-label { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.todo-nav-count {
  min-width: 18px; padding: 0 5px; border-radius: 999px;
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-tertiary);
  font-size: 10.5px; line-height: 16px; text-align: center;
}
.todo-nav-projects { min-height: 0; }
.todo-project-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 1px; }
.todo-project { display: flex; align-items: center; border-radius: var(--dsw-radius-sm); }
.todo-project:hover { background: var(--dsw-alias-interactive-bg-hover); }
.todo-project.is-active { background: var(--dsw-alias-interactive-bg-active); }
.todo-project-main {
  display: flex; align-items: center; gap: 8px; flex: 1; min-width: 0;
  padding: 6px 4px 6px 8px; border: 0; border-radius: var(--dsw-radius-sm);
  background: transparent; cursor: pointer; text-align: left;
}
.todo-project-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.todo-project-actions { display: flex; gap: 1px; padding-right: 4px; opacity: 0; transition: opacity 120ms ease; }
.todo-project:hover .todo-project-actions,
.todo-project.is-active .todo-project-actions,
.todo-project:focus-within .todo-project-actions { opacity: 1; }
.todo-nav-empty { margin: 2px 8px; color: var(--dsw-alias-label-tertiary); font-size: 12px; }
.todo-project-form { display: flex; flex-direction: column; gap: 6px; padding: 6px 4px 8px; }
.todo-project-form-actions { display: flex; gap: 6px; }
.todo-color-row { display: flex; gap: 6px; }
.todo-color-swatch {
  width: 16px; height: 16px; padding: 0; border-radius: 50%; cursor: pointer;
  border: 1px solid transparent; background: currentColor; color: inherit;
}
.todo-color-swatch.is-active { box-shadow: 0 0 0 2px var(--dsw-alias-bg-layer-1), 0 0 0 3px currentColor; }
.todo-nav-stats {
  margin-top: auto; display: flex; flex-direction: column; gap: 7px;
  padding: 10px; border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-layer-2);
  border: 1px solid var(--dsw-alias-border-l1);
}
.todo-nav-stats-head { display: flex; align-items: baseline; gap: 5px; font-size: 11px; color: var(--dsw-alias-label-secondary); }
.todo-nav-stats-head strong { font-size: 16px; color: var(--dsw-alias-label-primary); }
.todo-nav-goal { margin-left: auto; color: var(--dsw-alias-label-tertiary); }
.todo-goal-track { height: 4px; border-radius: 999px; background: var(--dsw-alias-bg-layer-3); overflow: hidden; }
.todo-goal-fill { display: block; height: 100%; border-radius: 999px; background: var(--todo-accent); }
.todo-nav-stats-minutes, .todo-nav-goal-done { margin: 0; font-size: 11px; color: var(--dsw-alias-label-tertiary); }
.todo-nav-goal-done { color: var(--todo-ok); }
.todo-week { display: flex; align-items: flex-end; gap: 3px; height: 34px; margin-top: 2px; }
.todo-week-col { display: flex; flex-direction: column; justify-content: flex-end; align-items: center; gap: 2px; flex: 1; height: 100%; }
.todo-week-bar { width: 100%; max-width: 14px; min-height: 3px; border-radius: 2px; background: color-mix(in oklab, var(--todo-accent) 72%, transparent); }
.todo-week-day { font-size: 9px; color: var(--dsw-alias-label-caption); }
.todo-nav-streak { margin: 0; font-size: 11px; color: var(--dsw-alias-label-secondary); }

/* ---------- 主区骨架 ---------- */
.todo-content { display: flex; flex-direction: column; min-width: 0; min-height: 0; height: 100%; }
.todo-topbar {
  display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px 16px;
  padding: 12px 18px; flex: none;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
}
.todo-topbar-title { display: flex; flex-direction: column; gap: 5px; min-width: 0; }
.todo-topbar-heading { display: flex; align-items: baseline; gap: 10px; flex-wrap: wrap; }
.todo-topbar-heading h1 { margin: 0; font-size: 19px; font-weight: 650; letter-spacing: -0.01em; }
.todo-topbar-date { font-size: 11.5px; color: var(--dsw-alias-label-tertiary); }
.todo-progress { display: inline-flex; align-items: center; gap: 8px; }
.todo-progress-track { width: 96px; height: 4px; border-radius: 999px; background: var(--dsw-alias-bg-layer-3); overflow: hidden; }
.todo-progress-fill { display: block; height: 100%; border-radius: 999px; background: var(--todo-ok); }
.todo-progress-text { font-size: 11px; color: var(--dsw-alias-label-secondary); }
.todo-topbar-tools { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.todo-search {
  display: inline-flex; align-items: center; gap: 6px;
  height: 30px; padding: 0 9px; min-width: 170px;
  border-radius: var(--dsw-radius-sm);
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-tertiary);
}
.todo-search:focus-within { border-color: var(--todo-accent); }
.todo-search-input {
  flex: 1; min-width: 0; border: 0; background: transparent; color: var(--dsw-alias-label-primary); outline: none;
}
.todo-search-input::placeholder { color: var(--dsw-alias-label-caption); }
.todo-filters { display: inline-flex; align-items: center; gap: 3px; }
.todo-filter {
  height: 24px; min-width: 26px; padding: 0 6px; border-radius: 999px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-tertiary);
  cursor: pointer; font-size: 11px; font-weight: 600;
}
.todo-filter:hover { color: var(--dsw-alias-label-primary); }
.todo-filter.is-active { border-color: currentColor; background: color-mix(in oklab, currentColor 14%, transparent); }
.todo-filter.todo-priority-p0 { color: var(--todo-danger); font-weight: 700; }
.todo-filter.todo-priority-p1 { color: var(--todo-danger); }
.todo-filter.todo-priority-p2 { color: var(--todo-warn); }
.todo-filter.todo-priority-p3 { color: var(--todo-accent); }
.todo-filter.todo-priority-p4 { color: var(--dsw-alias-label-tertiary); }
.todo-filter-none { color: var(--dsw-alias-label-caption); }
.todo-link-btn {
  border: 0; background: transparent; color: var(--todo-accent);
  cursor: pointer; font-size: 11.5px; padding: 2px 4px; border-radius: var(--dsw-radius-xs);
}
.todo-link-btn:hover { text-decoration: underline; }
.todo-icon-btn {
  display: inline-grid; place-items: center;
  width: 24px; height: 24px; padding: 0; border: 0; border-radius: var(--dsw-radius-xs);
  background: transparent; color: var(--dsw-alias-label-tertiary); cursor: pointer;
}
.todo-icon-btn:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.todo-icon-btn.todo-icon-danger:hover { color: var(--todo-danger); }
.todo-capsule {
  display: inline-flex; align-items: center; gap: 2px;
  height: 30px; padding: 0 3px 0 2px;
  border-radius: 999px; border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1);
}
.todo-capsule.is-running { border-color: color-mix(in oklab, var(--todo-accent) 45%, transparent); }
.todo-capsule-main {
  display: inline-flex; align-items: center; gap: 6px;
  border: 0; background: transparent; cursor: pointer; padding: 0 7px;
  color: var(--dsw-alias-label-secondary); font-size: 11.5px;
}
.todo-capsule-mode { max-width: 62px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.todo-capsule-time { font-variant-numeric: tabular-nums; font-weight: 600; color: var(--dsw-alias-label-primary); }
.todo-capsule.is-running .todo-capsule-time { color: var(--todo-accent); }
/* ---------- 侧边栏底部常驻番茄钟（sidebar.footer.action） ---------- */
.todo-footer-timer,
.todo-footer-rail {
  --todo-footer-accent: var(--dsh-todo-accent, var(--dsw-alias-state-success-primary));
  --todo-footer-on-accent: var(--dsh-todo-on-accent, var(--dsw-alias-label-primary-inverted));
  box-sizing: border-box;
}
.todo-footer-timer-short,
.todo-footer-timer-long,
.todo-footer-rail-short,
.todo-footer-rail-long {
  --todo-footer-accent: var(--dsw-alias-state-business-primary);
  --todo-footer-on-accent: var(--dsw-alias-label-primary-inverted);
}
.todo-footer-timer {
  display: flex; align-items: center; gap: 4px;
  width: 100%; flex: 1 1 auto; min-width: 0;
  height: 40px; margin: 2px 0 4px; padding: 0 6px 0 4px;
  border-radius: var(--dsw-radius-md, 12px);
  color: var(--dsw-alias-label-secondary);
}
.todo-footer-timer.is-running { background: color-mix(in oklab, var(--todo-footer-accent) 10%, transparent); }
.todo-footer-timer-main {
  display: flex; align-items: center; gap: 8px; flex: 1 1 auto; min-width: 0;
  height: 32px; padding: 0 6px;
  border: none; border-radius: var(--dsw-radius-sm, 8px);
  background: transparent; color: inherit; font: inherit; cursor: pointer;
}
@media (hover: hover) {
  .todo-footer-timer-main:hover { background: var(--dsw-alias-interactive-bg-hover); }
}
.todo-footer-timer-main:focus-visible,
.todo-footer-timer-act:focus-visible,
.todo-footer-rail-btn:focus-visible { outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color); outline-offset: -2px; }
.todo-footer-timer-ring { position: relative; display: inline-grid; place-items: center; flex: none; width: 16px; height: 16px; }
.todo-footer-timer-ring svg { display: block; }
.todo-footer-timer-mode { flex: none; font-size: 13px; font-weight: 500; color: var(--dsw-alias-label-primary); white-space: nowrap; }
.todo-footer-timer.is-idle .todo-footer-timer-mode { color: var(--dsw-alias-label-secondary); }
.todo-footer-timer-task {
  flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  padding-left: 8px; margin-left: 2px;
  border-left: 1px solid var(--dsw-alias-border-l1);
  font-size: 12px; color: var(--dsw-alias-label-secondary);
}
.todo-footer-timer-readout {
  flex: none; margin-left: auto; padding: 0 2px;
  font-size: 13px; font-weight: 650; font-variant-numeric: tabular-nums;
  color: var(--dsw-alias-label-primary);
}
.todo-footer-timer.is-running .todo-footer-timer-readout { color: var(--todo-footer-accent); }
.todo-footer-timer.is-idle .todo-footer-timer-readout { color: var(--dsw-alias-label-secondary); font-weight: 600; }
.todo-footer-timer-act {
  display: grid; place-items: center; flex: none;
  width: 28px; height: 28px; padding: 0;
  border: none; border-radius: var(--dsw-radius-sm, 8px);
  background: transparent; color: var(--dsw-alias-label-tertiary); cursor: pointer;
}
@media (hover: hover) {
  .todo-footer-timer-play:hover { filter: brightness(0.92); }
  .todo-footer-timer-skip:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
}
.todo-footer-timer-play { background: var(--todo-footer-accent); color: var(--todo-footer-on-accent); }
@media (hover: hover) {
  .todo-footer-timer.is-idle .todo-footer-timer-play:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
}
.todo-footer-timer.is-idle .todo-footer-timer-play { background: transparent; color: var(--dsw-alias-label-secondary); }
/* 收起栏：设置图标上方的 36px 图标环 */
.todo-footer-rail { display: flex; align-items: center; justify-content: center; width: 100%; flex: none; padding: 2px 0; }
.todo-footer-rail-btn {
  position: relative; display: grid; place-items: center;
  width: 36px; height: 36px; padding: 0;
  border: none; border-radius: var(--dsw-radius-md, 12px);
  background: transparent; color: var(--dsw-alias-label-tertiary); cursor: pointer;
}
@media (hover: hover) {
  .todo-footer-rail-btn:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
}
.todo-footer-rail.is-running .todo-footer-rail-btn,
.todo-footer-rail-short .todo-footer-rail-btn,
.todo-footer-rail-long .todo-footer-rail-btn { color: var(--todo-footer-accent); }
.todo-footer-rail-ring { position: absolute; inset: 2px; display: grid; place-items: center; pointer-events: none; }
.todo-footer-rail-ring svg { display: block; }
.todo-footer-rail-glyph { position: relative; z-index: 1; display: grid; place-items: center; }
.todo-footer-rail-time {
  position: absolute; left: 50%; bottom: -3px; transform: translateX(-50%); z-index: 2;
  padding: 1px 2px; border-radius: 4px;
  font-size: 8px; font-weight: 700; line-height: 1; font-variant-numeric: tabular-nums; white-space: nowrap;
  color: var(--dsh-todo-accent-ink, var(--dsw-alias-label-primary));
  background: color-mix(in oklab, var(--todo-footer-accent) 16%, transparent);
}
.todo-footer-rail.is-running .todo-footer-rail-time { color: var(--todo-footer-on-accent); background: var(--todo-footer-accent); }
.todo-capsule-btn { width: 26px; height: 26px; border-radius: 999px; }
.todo-view-select { display: none; height: 30px; padding: 0 8px; border-radius: var(--dsw-radius-sm);
  border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); }

/* ---------- 主体 ---------- */
.todo-body { flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding: 16px 18px 28px; scrollbar-width: thin; }
.todo-body-loading, .todo-body-error { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; color: var(--dsw-alias-label-secondary); }
.todo-spinner {
  width: 18px; height: 18px; border-radius: 50%;
  border: 2px solid var(--dsw-alias-border-l2); border-top-color: var(--todo-accent);
  animation: todo-spin 800ms linear infinite;
}
@keyframes todo-spin { to { transform: rotate(360deg); } }
.todo-pane { display: flex; flex-direction: column; gap: 14px; max-width: 880px; margin: 0 auto; }

/* ---------- 快速添加 ---------- */
.todo-quick { display: flex; flex-direction: column; gap: 5px; }
.todo-quick-row {
  display: flex; align-items: center; gap: 8px;
  padding: 0 8px 0 10px; height: 38px;
  border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-layer-1);
  box-shadow: var(--dsw-shadow-lv1);
}
.todo-quick-row:focus-within {
  border-color: var(--todo-accent);
  box-shadow: 0 0 0 3px color-mix(in oklab, var(--todo-accent) 18%, transparent);
}
.todo-quick-row .todo-quick-input:focus { outline: none !important; box-shadow: none !important; }
.todo-quick-row.is-error { border-color: var(--todo-danger); }
.todo-quick-plus { color: var(--dsw-alias-label-tertiary); }
.todo-quick-input { flex: 1; min-width: 0; height: 100%; border: 0; background: transparent; outline: none; color: var(--dsw-alias-label-primary); }
.todo-quick-input::placeholder { color: var(--dsw-alias-label-caption); }
.todo-quick-submit {
  display: inline-flex; align-items: center; gap: 5px;
  height: 26px; padding: 0 10px; border: 0; border-radius: var(--dsw-radius-sm);
  background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary);
  cursor: pointer; font-size: 12px;
}
.todo-quick-submit:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.todo-quick-foot { min-height: 15px; padding-left: 2px; }
.todo-quick-hint { font-size: 11px; color: var(--dsw-alias-label-caption); }
.todo-quick-error { font-size: 11px; color: var(--todo-danger); }
.todo-quick-chips { display: inline-flex; flex-wrap: wrap; gap: 5px; }

/* ---------- 任务列表 ---------- */
.todo-groups { display: flex; flex-direction: column; gap: 16px; }
.todo-group { display: flex; flex-direction: column; gap: 5px; }
.todo-group-head { display: flex; align-items: center; gap: 8px; padding: 0 2px; }
.todo-group-head h3 { margin: 0; font-size: 11.5px; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; color: var(--dsw-alias-label-tertiary); }
.todo-group-count { font-size: 10.5px; color: var(--dsw-alias-label-caption); }
.todo-group-danger .todo-group-head h3 { color: var(--todo-danger); }
.todo-group-accent .todo-group-head h3 { color: var(--todo-accent); }
.todo-group-muted { opacity: 0.82; }
.todo-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 2px; }
.todo-item {
  display: flex; align-items: flex-start; gap: 8px;
  padding: 7px 6px 7px 9px; border-radius: var(--dsw-radius-sm);
  border: 1px solid transparent; position: relative;
  transition: background 120ms ease, border-color 120ms ease;
}
.todo-item:hover { background: var(--dsw-alias-interactive-bg-hover); }
.todo-item.is-completing {
  opacity: 0.58; transform: scale(0.985); transform-origin: left center;
  transition: opacity 220ms var(--ease-out, ease-out), transform 220ms var(--ease-out, ease-out), background 120ms ease, border-color 120ms ease;
  background: color-mix(in oklab, var(--todo-ok) 9%, transparent);
}
.todo-item.is-focused { border-color: color-mix(in oklab, var(--todo-accent) 40%, transparent); background: color-mix(in oklab, var(--todo-accent) 7%, transparent); }
.todo-priority-col {
  flex: none; width: 22px; padding-top: 2px;
  display: flex; align-items: flex-start; justify-content: flex-start;
}
.todo-check {
  display: grid; place-items: center; flex: none;
  width: 17px; height: 17px; margin-top: 2px; padding: 0;
  border-radius: 50%; border: 1.6px solid var(--dsw-alias-border-l3);
  background: transparent; color: var(--dsw-alias-label-primary-inverted); cursor: pointer;
}
.todo-check:hover { border-color: var(--todo-accent); }
.todo-check.is-checked { background: var(--todo-accent); border-color: var(--todo-accent); }
.todo-check-sm { width: 14px; height: 14px; margin-top: 1px; }
.todo-item-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
.todo-item-line { display: flex; align-items: center; gap: 7px; min-width: 0; }
.todo-item-title {
  flex: 1; min-width: 0; border: 0; background: transparent; padding: 0; text-align: left;
  color: var(--dsw-alias-label-primary); cursor: pointer; font-size: 13.5px;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.todo-item-title:hover { text-decoration: underline; text-underline-offset: 2px; }
.todo-item.is-done .todo-item-title { color: var(--dsw-alias-label-tertiary); text-decoration: line-through; }
.todo-item.is-done { opacity: 0.72; }
.todo-priority-label {
  font-size: 11px; font-weight: 700; letter-spacing: 0.01em;
  line-height: 16px; font-variant-numeric: tabular-nums;
}
.todo-priority-label.todo-priority-p0 {
  padding: 0 4px; border-radius: 5px; line-height: 16px; font-size: 10.5px;
  background: var(--todo-danger); color: var(--dsw-alias-label-primary-inverted);
}
.todo-priority-label.todo-priority-p1 { color: var(--todo-danger); }
.todo-priority-label.todo-priority-p2 { color: var(--todo-warn); }
.todo-priority-label.todo-priority-p3 { color: var(--todo-accent); }
.todo-priority-label.todo-priority-p4 { color: var(--dsw-alias-label-tertiary); }
.todo-item-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; }
.todo-chip {
  display: inline-flex; align-items: center; gap: 3px;
  max-width: 220px; padding: 0 6px; height: 18px;
  border-radius: var(--dsw-radius-xs);
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-tertiary);
  font-size: 10.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.todo-chip-due.is-overdue { color: var(--todo-danger); background: color-mix(in oklab, var(--todo-danger) 12%, transparent); }
.todo-chip-project { color: var(--dsw-alias-label-secondary); }
.todo-chip-label { color: var(--dsw-alias-label-secondary); }
.todo-chip-pom { color: var(--todo-accent); }
.todo-chip-focus { color: var(--todo-accent); font-variant-numeric: tabular-nums; }
.todo-chip-button { border: 0; cursor: pointer; font-family: inherit; }
.todo-chip-button:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.todo-chip-p0 { color: var(--todo-danger); font-weight: 700; }
.todo-chip-p1 { color: var(--todo-danger); }
.todo-chip-p2 { color: var(--todo-warn); }
.todo-chip-p3 { color: var(--todo-accent); }
.todo-chevron { transition: transform 120ms ease; }
.todo-chevron.is-open { transform: rotate(90deg); }
.todo-chevron-left { transform: rotate(180deg); }
.todo-item-actions { display: flex; gap: 1px; opacity: 0; transition: opacity 120ms ease; }
.todo-item:hover .todo-item-actions,
.todo-item:focus-within .todo-item-actions { opacity: 1; }
.todo-sublist { list-style: none; margin: 4px 0 0; padding: 0 0 0 2px; display: flex; flex-direction: column; gap: 1px; border-left: 1px solid var(--dsw-alias-border-l1); }
.todo-subitem { display: flex; align-items: flex-start; gap: 7px; padding: 3px 4px 3px 9px; border-radius: var(--dsw-radius-xs); }
.todo-subitem:hover { background: var(--dsw-alias-interactive-bg-hover); }
.todo-subitem-title { flex: 1; min-width: 0; border: 0; background: transparent; padding: 0; text-align: left; cursor: pointer;
  color: var(--dsw-alias-label-secondary); font-size: 12.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.todo-subitem.is-done .todo-subitem-title { color: var(--dsw-alias-label-caption); text-decoration: line-through; }
.todo-empty {
  display: flex; flex-direction: column; align-items: center; gap: 8px;
  padding: 34px 16px; color: var(--dsw-alias-label-tertiary);
  border: 1px dashed var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-lg);
}
.todo-empty p { margin: 0; font-size: 12.5px; }
.todo-dot { width: 7px; height: 7px; border-radius: 50%; flex: none; }
.todo-color-tomato { color: var(--todo-proj-tomato); background: var(--todo-proj-tomato); }
.todo-color-amber { color: var(--todo-proj-amber); background: var(--todo-proj-amber); }
.todo-color-lime { color: var(--todo-proj-lime); background: var(--todo-proj-lime); }
.todo-color-sky { color: var(--todo-proj-sky); background: var(--todo-proj-sky); }
.todo-color-grape { color: var(--todo-proj-grape); background: var(--todo-proj-grape); }
.todo-color-slate { color: var(--todo-proj-slate); background: var(--todo-proj-slate); }
.todo-color-inbox { color: var(--todo-proj-inbox); background: var(--todo-proj-inbox); }
.todo-color-deleted { color: var(--todo-proj-deleted); background: transparent; border: 1.5px dashed var(--todo-proj-deleted); }
.todo-project .todo-color-swatch, .todo-color-swatch.todo-color-tomato { background: var(--todo-proj-tomato); color: var(--todo-proj-tomato); }

/* ---------- 按钮 ---------- */
.todo-btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 6px;
  height: 30px; padding: 0 12px; border-radius: var(--dsw-radius-sm);
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary);
  cursor: pointer; font-size: 12.5px;
}
.todo-btn:hover { background: var(--dsw-alias-interactive-bg-hover); }
.todo-btn-sm { height: 26px; padding: 0 9px; font-size: 11.5px; }
.todo-btn-lg { height: 36px; padding: 0 18px; font-size: 13px; }
.todo-btn-primary { background: var(--todo-accent); border-color: var(--todo-accent); color: var(--dsw-alias-label-primary-inverted); }
.todo-btn-primary:hover { background: color-mix(in oklab, var(--todo-accent) 86%, var(--dsw-alias-label-primary)); }
.todo-btn-ghost { background: transparent; color: var(--dsw-alias-label-secondary); }
.todo-btn-danger { color: var(--todo-danger); border-color: color-mix(in oklab, var(--todo-danger) 30%, transparent); background: transparent; }
.todo-btn-danger:hover { background: color-mix(in oklab, var(--todo-danger) 12%, transparent); }
.todo-input {
  width: 100%; height: 30px; padding: 0 8px;
  border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-sm);
  background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); outline: none;
}
.todo-input:focus { border-color: var(--todo-accent); }
.todo-input-title { height: 34px; font-size: 15px; font-weight: 600; }
.todo-input-time { width: auto; min-width: 84px; }
.todo-input-num { width: 62px; text-align: right; }
.todo-textarea {
  width: 100%; padding: 7px 8px; resize: vertical; min-height: 72px;
  border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-sm);
  background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); outline: none; line-height: 1.55;
}
.todo-textarea:focus { border-color: var(--todo-accent); }

/* ---------- 详情抽屉 ---------- */
.todo-drawer-overlay {
  position: fixed; inset: 0; z-index: 30;
  display: flex; justify-content: flex-end;
  background: color-mix(in oklab, var(--dsw-alias-label-primary) 10%, transparent);
  backdrop-filter: blur(0.5px);
}
.todo-drawer {
  display: flex; flex-direction: column; width: min(400px, 100%); height: 100%;
  background: var(--dsw-alias-bg-layer-1);
  border-left: 1px solid var(--dsw-alias-border-l1);
  box-shadow: var(--dsw-shadow-lv3);
  animation: todo-slide-in 160ms ease;
}
@keyframes todo-slide-in { from { transform: translateX(12px); } to { transform: none; } }
.todo-drawer-head {
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  padding: 13px 14px; flex: none; border-bottom: 1px solid var(--dsw-alias-border-l1);
}
.todo-drawer-headline { display: flex; align-items: baseline; gap: 8px; min-width: 0; }
.todo-drawer-headline h2 { margin: 0; font-size: 14px; font-weight: 650; }
.todo-save-state { font-size: 10.5px; color: var(--dsw-alias-label-caption); }
.todo-save-state.is-saving { color: var(--todo-accent); }
.todo-save-state.is-dirty { color: var(--dsw-alias-label-secondary); }
.todo-save-state.is-error { color: var(--todo-danger); }
.todo-drawer-actions { display: inline-flex; align-items: center; gap: 6px; }
.todo-drawer-save { background: var(--todo-accent-tint); border-color: color-mix(in oklab, var(--todo-accent) 42%, var(--dsw-alias-border-l1)); color: var(--todo-accent-ink); font-weight: 650; }
.todo-drawer-save:hover:not(:disabled) { background: color-mix(in oklab, var(--todo-accent) 18%, var(--dsw-alias-bg-layer-1)); border-color: var(--todo-accent); }
.todo-drawer-save:disabled { cursor: default; opacity: 0.58; color: var(--dsw-alias-label-tertiary); background: var(--dsw-alias-bg-layer-2); border-color: var(--dsw-alias-border-l1); }
.todo-drawer-save:not(:disabled):active { transform: scale(0.97); transition: transform 160ms var(--ease-out, ease-out); }
.todo-drawer-body { flex: 1; min-height: 0; overflow-y: auto; padding: 14px; display: flex; flex-direction: column; gap: 13px; scrollbar-width: thin; }
.todo-field { display: flex; flex-direction: column; gap: 5px; }
.todo-field-head { display: flex; align-items: baseline; justify-content: space-between; }
.todo-field-label { font-size: 10.5px; font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; color: var(--dsw-alias-label-tertiary); }
.todo-field-aside { font-size: 10.5px; color: var(--dsw-alias-label-caption); }
.todo-due-row { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.todo-focus-row { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.todo-focus-input { width: 68px; }
.todo-focus-unit { margin-left: -2px; }
.todo-segment { display: inline-flex; gap: 3px; flex-wrap: wrap; }
.todo-segment-btn {
  height: 26px; min-width: 40px; padding: 0 8px; border-radius: var(--dsw-radius-sm);
  border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-secondary); cursor: pointer; font-size: 11.5px;
}
.todo-segment-btn:hover { color: var(--dsw-alias-label-primary); }
.todo-segment-btn.is-active { border-color: currentColor; background: color-mix(in oklab, currentColor 13%, transparent); color: var(--dsw-alias-label-primary); }
.todo-segment-btn.todo-priority-p0.is-active { color: var(--todo-danger); font-weight: 700; }
.todo-segment-btn.todo-priority-p1.is-active { color: var(--todo-danger); }
.todo-segment-btn.todo-priority-p2.is-active { color: var(--todo-warn); }
.todo-segment-btn.todo-priority-p3.is-active { color: var(--todo-accent); }
.todo-drawer-subtasks { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 2px; }
.todo-drawer-subtask { display: flex; align-items: center; gap: 7px; padding: 3px 2px; border-radius: 6px; }
@media (hover: hover) {
  .todo-drawer-subtask:hover { background: var(--dsw-alias-interactive-bg-hover); }
}
.todo-drawer .todo-drawer-subtask-title {
  flex: 1; min-width: 0; padding: 0; border: 0; background: transparent; text-align: left;
  font-size: 12.5px; color: var(--dsw-alias-label-secondary);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap; cursor: text;
}
.todo-drawer-subtask.is-done .todo-drawer-subtask-title { color: var(--dsw-alias-label-caption); text-decoration: line-through; }
.todo-drawer .todo-drawer-subtask-input { flex: 1; min-width: 0; width: auto; height: 24px; padding: 0 6px; font-size: 12.5px; }
.todo-drawer .todo-drawer-subtask-input:focus { box-shadow: 0 0 0 3px color-mix(in oklab, var(--todo-accent) 16%, transparent); }
.todo-subtask-add { display: flex; gap: 6px; align-items: center; }
.todo-subtask-add .todo-btn { white-space: nowrap; flex: none; }
.todo-drawer-pom {
  display: flex; align-items: center; justify-content: space-between; gap: 10px;
  padding: 9px 10px; border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-layer-2); border: 1px solid var(--dsw-alias-border-l1);
  font-size: 12px;
}
.todo-drawer-pom > div { display: flex; flex-direction: column; gap: 2px; }
.todo-drawer-meta { margin: 0; font-size: 10.5px; color: var(--dsw-alias-label-caption); }
.todo-drawer-foot { flex: none; padding: 10px 14px; border-top: 1px solid var(--dsw-alias-border-l1); }
.todo-settings-overlay { position: absolute; inset: 0; z-index: 32; display: flex; justify-content: flex-end; background: color-mix(in oklab, var(--dsw-alias-label-primary) 10%, transparent); }
.todo-settings-drawer { display: flex; flex-direction: column; width: min(420px, 100%); height: 100%; background: var(--dsw-alias-bg-layer-1); border-left: 1px solid var(--dsw-alias-border-l1); box-shadow: var(--dsw-shadow-lv3); animation: todo-slide-in 160ms ease; }
.todo-settings-drawer-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 13px 14px; border-bottom: 1px solid var(--dsw-alias-border-l1); }
.todo-settings-drawer-head h2 { margin: 0; font-size: 14px; font-weight: 650; }
.todo-settings-drawer-body { display: flex; flex: 1; min-height: 0; overflow-y: auto; flex-direction: column; gap: 16px; padding: 14px; }
.todo-settings-section { display: flex; flex-direction: column; gap: 10px; }

/* ---------- 番茄钟视图 ---------- */
.todo-pom { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 22px; max-width: 980px; margin: 0 auto; align-items: start; }
.todo-pom-main { display: flex; flex-direction: column; align-items: center; gap: 14px; }
.todo-pom-modes { display: inline-flex; gap: 3px; padding: 3px; border-radius: 999px; background: var(--dsw-alias-bg-layer-2); border: 1px solid var(--dsw-alias-border-l1); }
.todo-pom-mode {
  display: inline-flex; align-items: center; justify-content: center; gap: 4px;
  height: 32px; padding: 0 14px; border: 0; border-radius: 999px;
  background: transparent; color: var(--dsw-alias-label-tertiary); cursor: pointer; font-size: 12px;
}
.todo-pom-mode span { display: inline-block; font-size: 10px; line-height: 1; opacity: 0.75; }
.todo-pom-mode:hover { color: var(--dsw-alias-label-primary); }
.todo-pom-mode.is-active { background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); box-shadow: var(--dsw-shadow-lv1); }
.todo-pom-presets { display: inline-flex; align-items: center; gap: 4px; flex-wrap: wrap; justify-content: center; }
.todo-pom-presets-label { font-size: 11px; color: var(--dsw-alias-label-tertiary); margin-right: 2px; }
.todo-pom-preset {
  height: 26px; min-width: 40px; padding: 0 10px; border-radius: 999px;
  border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-secondary); cursor: pointer; font-size: 12px;
}
.todo-pom-preset:hover { color: var(--dsw-alias-label-primary); }
.todo-pom-preset.is-active { border-color: var(--todo-accent); background: color-mix(in oklab, var(--todo-accent) 13%, transparent); color: var(--dsw-alias-label-primary); }
.todo-pom-preset-input { width: 66px; height: 26px; }
.todo-pom-clock { position: relative; display: grid; place-items: center; width: 240px; height: 240px; }
.todo-pom-ring { position: absolute; inset: 0; width: 100%; height: 100%; transform: rotate(-90deg); }
.todo-pom-ring-track { fill: none; stroke: var(--dsw-alias-bg-layer-3); stroke-width: 7; }
.todo-pom-ring-fill {
  fill: none; stroke: var(--todo-danger); stroke-width: 7; stroke-linecap: round;
  transition: stroke-dashoffset 400ms linear, stroke 200ms ease;
}
.todo-pom-clock.todo-mode-short .todo-pom-ring-fill,
.todo-pom-clock.todo-mode-long .todo-pom-ring-fill { stroke: var(--todo-ok); }
.todo-pom-clock-inner { display: flex; flex-direction: column; align-items: center; gap: 3px; }
.todo-pom-time { font-size: 44px; font-weight: 300; letter-spacing: -0.02em; font-variant-numeric: tabular-nums; }
.todo-pom-state { font-size: 11px; letter-spacing: 0.14em; text-transform: uppercase; color: var(--dsw-alias-label-tertiary); }
.todo-pom-cycle { font-size: 11px; color: var(--dsw-alias-label-caption); }
.todo-pom-controls { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; justify-content: center; }
.todo-pom-bind { display: flex; align-items: center; gap: 8px; width: 100%; max-width: 420px; color: var(--dsw-alias-label-tertiary); }
.todo-pom-bind .todo-input { flex: 1; min-width: 0; }
.todo-pom-bound { max-width: 140px; font-size: 11px; color: var(--dsw-alias-label-secondary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.todo-pom-hint { margin: 0; text-align: center; font-size: 12px; color: var(--dsw-alias-label-tertiary); }
.todo-pom-side { display: flex; flex-direction: column; gap: 14px; min-width: 0; }
.todo-stat-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.todo-stat {
  display: flex; flex-direction: column; gap: 1px; padding: 9px 10px;
  border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-layer-1);
  border: 1px solid var(--dsw-alias-border-l1); min-width: 0;
}
.todo-stat-label { font-size: 10px; letter-spacing: 0.05em; text-transform: uppercase; color: var(--dsw-alias-label-caption); }
.todo-stat-value { font-size: 20px; font-weight: 600; font-variant-numeric: tabular-nums; }
.todo-stat-sub { font-size: 10.5px; color: var(--dsw-alias-label-tertiary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.todo-pom-chart {
  display: flex; flex-direction: column; gap: 8px; padding: 10px;
  border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-layer-1);
  border: 1px solid var(--dsw-alias-border-l1);
}
.todo-pom-chart-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; min-width: 0; }
.todo-pom-chart-title { display: flex; align-items: baseline; gap: 7px; min-width: 0; flex-wrap: wrap; }
.todo-pom-chart-title h3 { margin: 0; font-size: 11.5px; letter-spacing: 0.07em; text-transform: uppercase; color: var(--dsw-alias-label-tertiary); white-space: nowrap; }
.todo-pom-chart-back { display: inline-flex; align-items: center; gap: 3px; border: 0; padding: 2px 0; background: transparent; color: var(--todo-accent); font-size: 11px; cursor: pointer; white-space: nowrap; }
.todo-pom-chart-back svg { transform: rotate(180deg); }
.todo-pom-chart-detail { font-size: 11px; color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; white-space: nowrap; }
.todo-pom-chart-total { font-size: 11px; color: var(--dsw-alias-label-tertiary); font-variant-numeric: tabular-nums; white-space: nowrap; }
.todo-pom-bars { display: flex; flex-direction: row; align-items: flex-end; gap: 6px; height: 116px; }
.todo-pom-bar { display: flex; flex-direction: column; align-items: center; gap: 3px; flex: 1; height: 100%; min-width: 0; padding: 0; border: 0; background: transparent; cursor: pointer; font: inherit; }
.todo-pom-bar:hover .todo-pom-bar-day { color: var(--dsw-alias-label-secondary); }
.todo-pom-bar.is-selected .todo-pom-bar-track { outline: 2px solid var(--todo-accent); outline-offset: 2px; }
.todo-pom-bar-value { font-size: 9.5px; color: var(--dsw-alias-label-tertiary); font-variant-numeric: tabular-nums; }
.todo-pom-bar-track { flex: 1; display: flex; flex-direction: column; justify-content: flex-end; align-items: center; width: 100%; max-width: 18px; border-radius: 3px; background: var(--dsw-alias-bg-layer-2); overflow: hidden; }
.todo-pom-bar-fill { width: 100%; border-radius: 0; background: color-mix(in oklab, var(--todo-danger) 78%, transparent); }
.todo-pom-bar-fill.todo-pom-bar-interrupt { background: color-mix(in oklab, var(--todo-warn) 55%, transparent); }
.todo-pom-bar-day { font-size: 9.5px; color: var(--dsw-alias-label-caption); }
.todo-stat-card { display: flex; flex-direction: column; gap: 9px; padding: 11px; border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-layer-1); border: 1px solid var(--dsw-alias-border-l1); }
.todo-stats-range { display: inline-flex; gap: 2px; padding: 3px; border-radius: 999px; background: var(--dsw-alias-bg-layer-2); border: 1px solid var(--dsw-alias-border-l1); align-self: flex-start; }
.todo-stats-range-btn { height: 24px; padding: 0 12px; border: 0; border-radius: 999px; background: transparent; color: var(--dsw-alias-label-tertiary); font-size: 11.5px; cursor: pointer; }
.todo-stats-range-btn:hover { color: var(--dsw-alias-label-primary); }
.todo-stats-range-btn.is-active { background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); box-shadow: var(--dsw-shadow-l1); font-weight: 600; }
.todo-pom-dist { display: flex; flex-direction: column; gap: 9px; padding: 11px; border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-layer-1); border: 1px solid var(--dsw-alias-border-l1); }
.todo-pom-dist h3 { margin: 0; font-size: 11.5px; letter-spacing: 0.07em; text-transform: uppercase; color: var(--dsw-alias-label-tertiary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.todo-pom-dist-row { display: flex; flex-direction: column; gap: 3px; }
.todo-pom-dist-line { display: flex; align-items: baseline; gap: 8px; font-size: 11.5px; min-width: 0; }
.todo-pom-dist-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--dsw-alias-label-primary); }
.todo-pom-dist-mins { margin-left: auto; font-variant-numeric: tabular-nums; color: var(--dsw-alias-label-secondary); font-size: 11px; white-space: nowrap; }
.todo-pom-dist-track { display: block; height: 5px; border-radius: 3px; background: var(--dsw-alias-bg-layer-2); overflow: hidden; }
.todo-pom-dist-fill { display: block; height: 100%; border-radius: 3px; background: color-mix(in oklab, var(--todo-accent) 72%, transparent); }
.todo-pom-dist-sub { font-size: 10px; color: var(--dsw-alias-label-tertiary); }
.todo-pom-log {
  display: flex; flex-direction: column; gap: 8px; padding: 11px;
  border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-layer-1);
  border: 1px solid var(--dsw-alias-border-l1);
}
.todo-pom-log h3, .todo-settings-section h3 { margin: 0; font-size: 11.5px; letter-spacing: 0.07em; text-transform: uppercase; color: var(--dsw-alias-label-tertiary); }
.todo-settings-drawer-hint { margin: 0; font-size: 11.5px; color: var(--dsw-alias-label-secondary); }
.todo-settings-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 7px 10px; }
.todo-setting { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 11.5px; color: var(--dsw-alias-label-secondary); }
.todo-setting .todo-input { width: auto; }
.todo-setting-toggle input { width: 15px; height: 15px; accent-color: var(--todo-accent); }
.todo-setting-complete, .todo-setting-sound, .todo-setting-tick { grid-column: 1 / -1; align-items: center; }
.todo-setting-text { min-width: 0; }
.todo-setting-hint { display: block; margin-top: 2px; font-size: 10px; font-style: normal; color: var(--dsw-alias-label-tertiary); }
.todo-setting-actions { display: inline-flex; align-items: center; gap: 8px; flex: none; }
.todo-setting-actions .todo-btn { white-space: nowrap; }
.todo-settings-appearance { display: flex; flex-direction: column; gap: 7px; padding-top: 3px; border-top: 1px solid var(--dsw-alias-border-l1); }
.todo-settings-appearance h3 { color: var(--dsw-alias-label-secondary); }
.todo-theme-picker { position: relative; display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.35fr); align-items: center; gap: 8px; }
.todo-theme-label { min-width: 0; font-size: 11.5px; color: var(--dsw-alias-label-secondary); }
.todo-theme-trigger, .todo-theme-option { border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); cursor: pointer; }
.todo-theme-trigger { display: inline-flex; align-items: center; min-width: 0; min-height: 36px; padding: 6px 8px; border-radius: var(--dsw-radius-sm); gap: 8px; text-align: left; }
.todo-theme-trigger:hover { border-color: var(--todo-accent); background: var(--todo-accent-tint); }
.todo-theme-trigger-name { min-width: 0; flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.todo-theme-chevron { margin-left: auto; transition: transform 150ms ease; }
.todo-theme-chevron.is-open { transform: rotate(90deg); }
.todo-theme-swatch { display: inline-flex; width: 20px; height: 20px; flex: none; border-radius: 7px; border: 1px solid color-mix(in oklab, var(--todo-theme-preview) 38%, var(--dsw-alias-border-l1)); background: linear-gradient(135deg, var(--todo-theme-preview) 0 56%, var(--todo-theme-preview-tint) 56%); }
.todo-theme-list { position: absolute; z-index: 8; top: calc(100% + 6px); right: 0; width: 320px; padding: 5px; border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-base); box-shadow: var(--dsw-shadow-lv2); }
.todo-theme-option { display: grid; grid-template-columns: 20px minmax(0, 1fr) 16px; align-items: center; width: 100%; min-height: 40px; padding: 7px 8px; border-color: transparent; border-radius: var(--dsw-radius-sm); gap: 9px; text-align: left; }
.todo-theme-option:hover, .todo-theme-option:focus { background: var(--todo-accent-tint); }
.todo-theme-option.is-selected { color: var(--todo-accent-ink); font-weight: 600; }
.todo-theme-check { color: var(--todo-accent); }
.todo-pom-log ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 3px; }
.todo-pom-log li { display: flex; align-items: center; gap: 6px; font-size: 11.5px; color: var(--dsw-alias-label-secondary); }
.todo-pom-log-task { margin-left: auto; max-width: 150px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--dsw-alias-label-tertiary); }
.todo-pom-log-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-width: 0; }
.todo-pom-log-head h3 { margin: 0; }
.todo-pom-log-filter { font-size: 11px; color: var(--dsw-alias-label-secondary); white-space: nowrap; }
.todo-pom-log-tabs { display: inline-flex; gap: 2px; padding: 2px; border-radius: 999px; background: var(--dsw-alias-bg-layer-2); }
.todo-pom-log-tab { height: 20px; padding: 0 10px; border: 0; border-radius: 999px; background: transparent; color: var(--dsw-alias-label-tertiary); font-size: 10.5px; cursor: pointer; }
.todo-pom-log-tab.is-active { background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font-weight: 600; }
.todo-pom-log-day { display: flex; flex-direction: column; gap: 4px; }
.todo-pom-log-dayhead { margin: 0; font-size: 10.5px; color: var(--dsw-alias-label-tertiary); font-variant-numeric: tabular-nums; }
.todo-pom-log-tag { flex: none; font-size: 9.5px; line-height: 1; padding: 3px 6px; border-radius: 4px; background: color-mix(in oklab, var(--todo-warn) 16%, transparent); color: var(--todo-warn); font-weight: 600; }
.todo-pom-log-more { align-self: flex-start; border: 0; background: transparent; color: var(--todo-accent); font-size: 11px; padding: 2px 0; cursor: pointer; }
.todo-pom-log-more:hover { text-decoration: underline; }
.todo-pom-empty { margin: 0; font-size: 11.5px; color: var(--dsw-alias-label-caption); }

/* ---------- 日历 ---------- */
.todo-calendar { display: flex; flex-direction: column; gap: 12px; width: 100%; max-width: none; margin: 0; }
.todo-calendar-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
.todo-calendar-nav { display: flex; align-items: center; gap: 6px; }
.todo-calendar-title { margin: 0; font-size: 15px; font-weight: 650; min-width: 120px; }
.todo-calendar-grid {
  display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 4px;
  padding: 8px; border-radius: var(--dsw-radius-lg); background: var(--dsw-alias-bg-layer-1);
  border: 1px solid var(--dsw-alias-border-l1);
}
.todo-calendar-weekday { padding: 4px 6px; font-size: 11px; font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; color: var(--dsw-alias-label-secondary); text-align: center; }
.todo-calendar-cell {
  display: flex; flex-direction: column; gap: 3px;
  min-height: 82px; padding: 6px 7px; border-radius: var(--dsw-radius-sm);
  border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-2); cursor: pointer; text-align: left;
  color: var(--dsw-alias-label-primary); overflow: hidden;
  transition: background 120ms ease, border-color 120ms ease;
}
.todo-calendar-cell.is-empty { border-color: transparent; background: transparent; }
.todo-calendar-cell:hover { background: var(--dsw-alias-interactive-bg-hover); }
.todo-calendar-cell.is-empty { cursor: default; background: transparent; }
.todo-calendar-cell.is-today { border-color: color-mix(in oklab, var(--todo-accent) 45%, transparent); }
.todo-calendar-cell.is-selected { background: color-mix(in oklab, var(--todo-accent) 12%, transparent); border-color: var(--todo-accent); }
.todo-calendar-cell-top { display: flex; align-items: center; justify-content: space-between; }
.todo-calendar-num { font-size: 11.5px; font-variant-numeric: tabular-nums; color: var(--dsw-alias-label-secondary); }
.todo-calendar-cell.is-today .todo-calendar-num { color: var(--todo-accent); font-weight: 700; }
.todo-calendar-dot { width: 5px; height: 5px; border-radius: 50%; background: var(--todo-accent); }
.todo-calendar-pills { display: flex; flex-direction: column; gap: 2px; min-height: 0; overflow: hidden; }
.todo-calendar-pill {
  display: block; padding: 1px 4px; border-radius: 3px;
  font-size: 9.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary);
  border-left: 2px solid var(--dsw-alias-border-l3);
}
.todo-calendar-pill.todo-priority-p0 { border-left-color: var(--todo-danger); }
.todo-calendar-pill.todo-priority-p1 { border-left-color: var(--todo-danger); }
.todo-calendar-pill.todo-priority-p2 { border-left-color: var(--todo-warn); }
.todo-calendar-pill.todo-priority-p3 { border-left-color: var(--todo-accent); }
.todo-calendar-pill.is-done { opacity: 0.55; text-decoration: line-through; }
.todo-calendar-more { font-size: 9.5px; color: var(--dsw-alias-label-caption); }
.todo-calendar-selected { display: flex; flex-direction: column; gap: 4px; margin-top: 4px; }

/* ---------- 提示条 ---------- */
.todo-toast {
  position: absolute; left: 50%; bottom: 18px; z-index: 40;
  display: flex; align-items: center; gap: 9px; max-width: min(560px, calc(100% - 32px));
  padding: 8px 9px 8px 13px; border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-layer-3);
  border: 1px solid var(--dsw-alias-border-l1);
  box-shadow: var(--dsw-shadow-lv2);
  transform: translateX(-50%);
  animation: todo-toast-in 160ms ease;
}
@keyframes todo-toast-in { from { transform: translate(-50%, 6px); opacity: 0; } to { transform: translate(-50%, 0); opacity: 1; } }
.todo-toast-text { font-size: 12.5px; }
.todo-toast-detail { font-size: 11px; color: var(--dsw-alias-label-tertiary); }
.todo-toast-error .todo-toast-text { color: var(--todo-danger); }
.todo-toast-ok .todo-toast-text { color: var(--todo-ok); }
.todo-toast-completed {
  min-width: min(380px, calc(100vw - 32px));
  padding: 11px 10px 11px 12px;
  background: var(--todo-accent-strong); border-color: var(--todo-accent-strong);
  box-shadow: var(--dsw-shadow-lv3); animation: todo-toast-in 400ms ease;
}
.todo-toast-completed .todo-toast-text { color: var(--todo-on-accent); font-weight: 600; }
.todo-toast-completed .todo-toast-detail { color: color-mix(in oklab, var(--todo-on-accent) 78%, transparent); }
.todo-toast-check { display: grid; place-items: center; flex: none; width: 24px; height: 24px; border-radius: 50%; background: var(--todo-ok); color: var(--dsw-alias-label-primary-inverted); }
.todo-toast-completed .todo-toast-action { color: var(--todo-on-accent); background: color-mix(in oklab, var(--todo-on-accent) 14%, transparent); }
.todo-toast-completed .todo-toast-action:hover, .todo-toast-completed .todo-toast-action:focus-visible { background: color-mix(in oklab, var(--todo-on-accent) 24%, transparent); }
.todo-toast-completed .todo-toast-close { color: color-mix(in oklab, var(--todo-on-accent) 82%, transparent); }
.todo-toast-completed .todo-toast-close:hover { background: color-mix(in oklab, var(--todo-on-accent) 14%, transparent); color: var(--todo-on-accent); }
.todo-toast-action {
  border: 0; background: transparent; color: var(--todo-accent); cursor: pointer;
  font-size: 11.5px; font-weight: 600; padding: 2px 5px; border-radius: var(--dsw-radius-xs);
}
.todo-toast-action:hover { background: var(--dsw-alias-interactive-bg-hover); }
.todo-toast-close { display: grid; place-items: center; width: 20px; height: 20px; border: 0; border-radius: var(--dsw-radius-xs); background: transparent; color: var(--dsw-alias-label-tertiary); cursor: pointer; }
.todo-toast-close:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }

/* ---------- 窄屏 ---------- */
@media (max-width: 860px) {
  .todo-root { grid-template-columns: minmax(0, 1fr); }
  .todo-nav { display: none; }
  .todo-view-select { display: inline-block; }
  .todo-topbar { padding: 10px 12px; }
  .todo-body { padding: 12px 12px 22px; }
  .todo-pom { grid-template-columns: minmax(0, 1fr); }
  .todo-pom-clock { width: 200px; height: 200px; }
  .todo-pom-time { font-size: 36px; }
  .todo-search { min-width: 120px; flex: 1; }
  .todo-calendar-cell { min-height: 60px; padding: 4px; }
  .todo-calendar-pill { display: none; }
  .todo-item-actions { opacity: 1; }
  .todo-project-actions { opacity: 1; }
}
@media (max-width: 520px) {
  .todo-topbar { padding: 10px; }
  .todo-topbar-tools { display: flex; flex-wrap: wrap; width: 100%; gap: 6px; }
  .todo-search { order: 1; flex: 1 1 100%; min-width: 0; width: auto; }
  .todo-view-select { order: 2; flex: 1 1 auto; min-width: 0; width: auto; }
  .todo-capsule { order: 3; flex: none; margin-left: auto; }
  .todo-open-settings, .todo-refresh { order: 4; flex: none; }
  .todo-filters { order: 5; flex: 1 1 100%; overflow-x: auto; padding-bottom: 2px; }
  .todo-settings-drawer { width: 100%; }
  .todo-settings-drawer-body { padding: 14px; }
  .todo-progress-track { width: 60px; }
  .todo-pom-time { font-size: 32px; }
  .todo-stat-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .todo-theme-picker { grid-template-columns: 1fr; gap: 5px; }
  .todo-theme-trigger { min-height: 44px; }
  .todo-theme-list { right: auto; left: 0; width: 100%; }
  .todo-theme-option { min-height: 44px; }
}
@media (prefers-reduced-motion: reduce) {
  .todo-root *, .todo-root *::before, .todo-root *::after { animation-duration: 0.001ms !important; transition-duration: 0.001ms !important; }
}
/* ============================================================================
 * v2 · Iris Precision —— 统一设计语言增量层
 * 覆盖基础样式到硅谷商业产品质感：Iris 强调色、克制层级、细分割线、
 * 右栏上下文、统一的圆角/间距/字号/阴影。亮暗两套。
 * ========================================================================== */

/* ============================ 品牌强调色（全站唯一允许的字面色值，集中于此） ============================ */
/* brand-palette:start */
/* 主题的字面色值只在本区维护；宿主深浅色模式与用户主题选择相互独立。 */
.todo-root,
.todo-root[data-todo-theme="studio-vivid"] {
  --todo-accent: #10a37f;
  --todo-accent-strong: #087f62;
  --todo-accent-ink: #08745a;
  --todo-accent-tint: color-mix(in oklab, #10a37f 13%, transparent);
  --todo-accent-contrast: #ffffff;
  --todo-on-accent: #ffffff;
}
.todo-root[data-todo-theme="deep-teal"] {
  --todo-accent: #087f82;
  --todo-accent-strong: #05676a;
  --todo-accent-ink: #056164;
  --todo-accent-tint: color-mix(in oklab, #087f82 13%, transparent);
  --todo-accent-contrast: #ffffff;
  --todo-on-accent: #ffffff;
}
.todo-root[data-todo-theme="warm-orange"] {
  --todo-accent: #cb642e;
  --todo-accent-strong: #a84c20;
  --todo-accent-ink: #99431b;
  --todo-accent-tint: color-mix(in oklab, #cb642e 13%, transparent);
  --todo-accent-contrast: #ffffff;
  --todo-on-accent: #ffffff;
}
.todo-root[data-todo-theme="navy-blue"] {
  --todo-accent: #2867a9;
  --todo-accent-strong: #1e4f85;
  --todo-accent-ink: #1b4778;
  --todo-accent-tint: color-mix(in oklab, #2867a9 13%, transparent);
  --todo-accent-contrast: #ffffff;
  --todo-on-accent: #ffffff;
}
.todo-root[data-todo-theme="rose-warm-gray"] {
  --todo-accent: #b84d68;
  --todo-accent-strong: #963a52;
  --todo-accent-ink: #893048;
  --todo-accent-tint: color-mix(in oklab, #b84d68 13%, transparent);
  --todo-accent-contrast: #ffffff;
  --todo-on-accent: #ffffff;
}
body[data-ds-dark-theme] .todo-root,
body[data-ds-dark-theme] .todo-root[data-todo-theme="studio-vivid"] {
  --todo-accent: #45c9a5;
  --todo-accent-strong: #67d8b8;
  --todo-accent-ink: #7ce0c3;
  --todo-accent-tint: color-mix(in oklab, #45c9a5 17%, transparent);
  --todo-accent-contrast: #062f26;
  --todo-on-accent: #062f26;
}
body[data-ds-dark-theme] .todo-root[data-todo-theme="deep-teal"] {
  --todo-accent: #45c9c7;
  --todo-accent-strong: #68dbd7;
  --todo-accent-ink: #7ee5e0;
  --todo-accent-tint: color-mix(in oklab, #45c9c7 17%, transparent);
  --todo-accent-contrast: #042f30;
  --todo-on-accent: #042f30;
}
body[data-ds-dark-theme] .todo-root[data-todo-theme="warm-orange"] {
  --todo-accent: #f09a67;
  --todo-accent-strong: #f4b082;
  --todo-accent-ink: #f6bd97;
  --todo-accent-tint: color-mix(in oklab, #f09a67 17%, transparent);
  --todo-accent-contrast: #351504;
  --todo-on-accent: #351504;
}
body[data-ds-dark-theme] .todo-root[data-todo-theme="navy-blue"] {
  --todo-accent: #79ace2;
  --todo-accent-strong: #9bc4ed;
  --todo-accent-ink: #b1d2f3;
  --todo-accent-tint: color-mix(in oklab, #79ace2 17%, transparent);
  --todo-accent-contrast: #082846;
  --todo-on-accent: #082846;
}
body[data-ds-dark-theme] .todo-root[data-todo-theme="rose-warm-gray"] {
  --todo-accent: #e58aa0;
  --todo-accent-strong: #eda8b8;
  --todo-accent-ink: #f3bdca;
  --todo-accent-tint: color-mix(in oklab, #e58aa0 17%, transparent);
  --todo-accent-contrast: #3a1020;
  --todo-on-accent: #3a1020;
}
/* 宿主侧边栏 / 输入框 dock 的品牌色；:has 让面板主题同步到面板外的宿主入口。 */
:root,
:root:has([data-todo-theme="studio-vivid"]) {
  --dsh-todo-accent: #10a37f;
  --dsh-todo-accent-ink: #08745a;
  --dsh-todo-on-accent: #ffffff;
}
:root:has([data-todo-theme="deep-teal"]) { --dsh-todo-accent: #087f82; --dsh-todo-accent-ink: #056164; --dsh-todo-on-accent: #ffffff; }
:root:has([data-todo-theme="warm-orange"]) { --dsh-todo-accent: #cb642e; --dsh-todo-accent-ink: #99431b; --dsh-todo-on-accent: #ffffff; }
:root:has([data-todo-theme="navy-blue"]) { --dsh-todo-accent: #2867a9; --dsh-todo-accent-ink: #1b4778; --dsh-todo-on-accent: #ffffff; }
:root:has([data-todo-theme="rose-warm-gray"]) { --dsh-todo-accent: #b84d68; --dsh-todo-accent-ink: #893048; --dsh-todo-on-accent: #ffffff; }
:root {
  --todo-forest-dark-opacity: 0;
  --todo-forest-chip-bg: rgba(255, 255, 255, 0.84);
  --todo-forest-chip-ink: #193729;
  --todo-forest-chip-border: rgba(25, 55, 41, 0.12);
  --todo-forest-scrim-top: rgba(0, 0, 0, 0.03);
  --todo-forest-scrim-bot: rgba(16, 36, 22, 0.16);
  --todo-forest-shadow: rgba(16, 36, 20, 0.42);
  --todo-forest-tree-drop: rgba(20, 40, 24, 0.16);
  --todo-forest-sel-glow: rgba(255, 224, 102, 0.95);
  --todo-forest-today-glow: rgba(255, 244, 178, 0.34);
  --todo-forest-firefly: #e6ffb8;
  --todo-forest-firefly-glow: rgba(190, 255, 165, 0.8);
  --todo-expand-bg: rgba(18, 24, 30, 0.66);
  --todo-expand-ink: #f4f7fa;
  --todo-lib-frame: #5d3b22;
  --todo-lib-back-top: #e8dac6;
  --todo-lib-back-bot: #d5c1a6;
  --todo-lib-lamp: rgba(255, 222, 166, 0.22);
  --todo-lib-inset: rgba(34, 18, 6, 0.22);
  --todo-lib-floor: rgba(88, 62, 40, 0.72);
  --todo-lib-plank-top: #a47449;
  --todo-lib-plank-mid: #7d5331;
  --todo-lib-plank-bot: #51331c;
  --todo-lib-plank-shadow: rgba(24, 12, 4, 0.32);
  --todo-lib-plank-hi: rgba(255, 232, 198, 0.28);
  --todo-lib-book-drop: rgba(28, 15, 6, 0.26);
  --todo-lib-ribbon: #e8b53e;
  --todo-lib-desk-top: #dfcab0;
  --todo-lib-desk-bot: #be9f7b;
  --todo-lib-desk-line: rgba(255, 248, 232, 0.3);
  --todo-lib-desk-ink: #2b1d10;
  --todo-lib-desk-sub: #5b432d;
  --todo-lib-avatar-ring: rgba(255, 248, 236, 0.86);
  --todo-lib-pill-bg: rgba(255, 255, 255, 0.74);
  --todo-lib-pill-ink: #4b311b;
  --todo-fs-top-scrim: rgba(16, 28, 22, 0.34);
  --todo-fs-pill-bg: rgba(255, 255, 255, 0.9);
  --todo-fs-pill-ink: #162920;
  --todo-fs-pill-border: rgba(255, 255, 255, 0.65);
  --todo-fs-dock-meta: #5b6575;
  --todo-fs-lib-bg-top: #4b321d;
  --todo-fs-lib-bg-bot: #26170c;
  --todo-fs-lib-title: #fff6ea;
  --todo-fs-chip-bg: rgba(255, 245, 230, 0.12);
  --todo-fs-chip-border: rgba(255, 236, 208, 0.22);
  --todo-fs-chip-ink: #ebd9c3;
  --todo-fs-chip-active-bg: rgba(235, 165, 92, 0.28);
  --todo-fs-chip-active-border: #f0b878;
  --todo-fs-chip-active-ink: #fff0da;
  --todo-fs-chip-close-bg: rgba(255, 255, 255, 0.18);
  --todo-fs-chip-close-ink: #ffffff;
  --todo-fs-stat-ink: #6e431f;
  --todo-macro-pin-bg: rgba(255, 255, 255, 0.92);
  --todo-macro-pin-ink: #182720;
  --todo-macro-pin-ring: rgba(255, 255, 255, 0.82);
  --todo-macro-lib-bg: rgba(30, 18, 10, 0.88);
  --todo-macro-lib-ink: #fff4e4;
  --todo-macro-lib-ring: rgba(245, 204, 146, 0.36);
  --todo-macro-lib-active: rgba(188, 104, 42, 0.94);
  --todo-macro-track: rgba(16, 36, 26, 0.12);
  --todo-macro-lib-track: rgba(255, 232, 198, 0.16);
  --todo-macro-input-bg: rgba(0, 0, 0, 0.28);
  --todo-biome-ginkgo: radial-gradient(ellipse at 32% 18%, rgba(255, 214, 92, 0.34) 0%, rgba(214, 152, 42, 0.12) 52%, transparent 78%);
  --todo-biome-maple: radial-gradient(ellipse at 52% 20%, rgba(236, 114, 72, 0.32) 0%, rgba(168, 58, 42, 0.14) 55%, transparent 80%);
  --todo-biome-cedar: radial-gradient(ellipse at 68% 18%, rgba(126, 206, 208, 0.28) 0%, rgba(28, 86, 82, 0.16) 56%, transparent 82%);
  --todo-biome-sakura: radial-gradient(ellipse at 38% 18%, rgba(255, 194, 214, 0.34) 0%, rgba(232, 146, 178, 0.12) 55%, transparent 80%);
  --todo-wing1-room-top: #52281c;
  --todo-wing1-room-bot: #27120c;
  --todo-wing1-wall-top: #ead4c4;
  --todo-wing1-wall-bot: #d4b5a0;
  --todo-wing1-lamp: rgba(255, 182, 128, 0.30);
  --todo-wing2-room-top: #1c3830;
  --todo-wing2-room-bot: #0e1e1a;
  --todo-wing2-wall-top: #d4e2d8;
  --todo-wing2-wall-bot: #b9ccb9;
  --todo-wing2-lamp: rgba(154, 232, 192, 0.24);
  --todo-wing3-room-top: #233346;
  --todo-wing3-room-bot: #111a26;
  --todo-wing3-wall-top: #dce3ec;
  --todo-wing3-wall-bot: #c3cfde;
  --todo-wing3-lamp: rgba(186, 214, 255, 0.28);
  --todo-fs-stat-ink: #6e431f;
  --todo-soft-shadow: rgba(0, 0, 0, 0.12);
  --todo-deep-shadow: rgba(0, 0, 0, 0.42);
  --todo-forest-tree-filter: drop-shadow(0 2px 2px var(--todo-forest-tree-drop));
  --todo-forest-far-filter: saturate(0.8) brightness(1.05) opacity(0.92);
  --todo-forest-firefly-display: none;
  --todo-lib-book-filter: drop-shadow(-2px 2px 3px var(--todo-lib-book-drop));
}
body[data-ds-dark-theme] { --dsh-todo-accent: #45c9a5; --dsh-todo-accent-ink: #7ce0c3; --dsh-todo-on-accent: #062f26; }
body[data-ds-dark-theme]:has([data-todo-theme="deep-teal"]) { --dsh-todo-accent: #45c9c7; --dsh-todo-accent-ink: #7ee5e0; --dsh-todo-on-accent: #042f30; }
body[data-ds-dark-theme]:has([data-todo-theme="warm-orange"]) { --dsh-todo-accent: #f09a67; --dsh-todo-accent-ink: #f6bd97; --dsh-todo-on-accent: #351504; }
body[data-ds-dark-theme]:has([data-todo-theme="navy-blue"]) { --dsh-todo-accent: #79ace2; --dsh-todo-accent-ink: #b1d2f3; --dsh-todo-on-accent: #082846; }
body[data-ds-dark-theme]:has([data-todo-theme="rose-warm-gray"]) { --dsh-todo-accent: #e58aa0; --dsh-todo-accent-ink: #f3bdca; --dsh-todo-on-accent: #3a1020; }
.todo-theme-swatch-studio-vivid { --todo-theme-preview: #10a37f; --todo-theme-preview-tint: #d9f3e9; }
.todo-theme-swatch-deep-teal { --todo-theme-preview: #087f82; --todo-theme-preview-tint: #d8f0ef; }
.todo-theme-swatch-warm-orange { --todo-theme-preview: #cb642e; --todo-theme-preview-tint: #fbe8dc; }
.todo-theme-swatch-navy-blue { --todo-theme-preview: #2867a9; --todo-theme-preview-tint: #dceaf8; }
.todo-theme-swatch-rose-warm-gray { --todo-theme-preview: #b84d68; --todo-theme-preview-tint: #f8e0e6; }
:root {
  --todo-terra: #c45742;
  --todo-terra-ink: #a63d2a;
  --todo-terra-tint: color-mix(in oklab, #c45742 13%, transparent);
  --todo-on-terra: #ffffff;
  --todo-paper-mat: #eef0f4;
  --todo-paper-bg: #f7f3e6;
  --todo-paper-ink: #2b231d;
  --todo-paper-sub: #5c5046;
  --todo-paper-rule: rgba(43, 35, 29, 0.28);
  --todo-paper-tint: rgba(196, 87, 66, 0.09);
  --todo-live-bg: rgba(255, 255, 255, 0.90);
  --todo-live-ink: #171c24;
  --todo-medal-tray: #f6f7fb;
  --todo-medal-card: #ffffff;
  --todo-medal-plaque: #fdf6f4;
  --todo-scholar: #4a7ec7;
  --todo-scholar-ink: #2c5b9e;
  --todo-scholar-tint: color-mix(in oklab, #4a7ec7 13%, transparent);
  --todo-on-scholar: #ffffff;
  --todo-scholar-stage-bg: #1b2230;
  --todo-tip-bg: #181d25;
  --todo-tip-ink: #f8fafc;
  --todo-tip-border: rgba(255, 255, 255, 0.14);
  --todo-tip-kbd: rgba(255, 255, 255, 0.16);
  --todo-preview-bg: rgba(20, 25, 34, 0.82);
  --todo-preview-ink: #f8fafc;
  --todo-preview-pill: rgba(255, 255, 255, 0.20);
  --todo-proj-tomato: #e04848;
  --todo-proj-amber: #d97706;
  --todo-proj-lime: #10a37f;
  --todo-proj-sky: #4176e6;
  --todo-proj-grape: #8b5cf6;
  --todo-proj-slate: #64748b;
  --todo-proj-inbox: #5468c4;
  --todo-proj-deleted: #8b95a5;
  --todo-galaxy-ink: #ffffff;
  --todo-galaxy-sub: rgba(255, 255, 255, 0.88);
  --todo-galaxy-gap: #f3f5f8;
  --todo-galaxy-ink-halo: rgba(12, 20, 40, 0.22);
  --todo-gal-fill-tomato: #d13c3c;
  --todo-gal-fill-amber: #a96206;
  --todo-gal-fill-lime: #0a8063;
  --todo-gal-fill-sky: #3b6ae0;
  --todo-gal-fill-grape: #7b52e0;
  --todo-gal-fill-slate: #5c6c85;
  --todo-gal-fill-inbox: #5468c4;
  --todo-deleted-stripe-a: rgba(139, 149, 165, 0.52);
  --todo-deleted-stripe-b: rgba(139, 149, 165, 0.16);
}
body[data-ds-dark-theme] {
  --todo-terra: #ef836b;
  --todo-terra-ink: #f8b4a4;
  --todo-terra-tint: color-mix(in oklab, #ef836b 18%, transparent);
  --todo-on-terra: #2c0d07;
  --todo-paper-mat: #1a1e26;
  --todo-paper-bg: #f4efe0;
  --todo-paper-ink: #2b231d;
  --todo-paper-sub: #5c5046;
  --todo-paper-rule: rgba(43, 35, 29, 0.28);
  --todo-paper-tint: rgba(196, 87, 66, 0.11);
  --todo-live-bg: rgba(20, 24, 31, 0.88);
  --todo-live-ink: #f3f5f8;
  --todo-medal-tray: #1a1e25;
  --todo-medal-card: #222730;
  --todo-medal-plaque: #251f21;
  --todo-scholar: #79ace2;
  --todo-scholar-ink: #b1d2f3;
  --todo-scholar-tint: color-mix(in oklab, #79ace2 18%, transparent);
  --todo-on-scholar: #082846;
  --todo-scholar-stage-bg: #151b26;
  --todo-tip-bg: #252b37;
  --todo-tip-ink: #f8fafc;
  --todo-tip-border: rgba(255, 255, 255, 0.17);
  --todo-tip-kbd: rgba(255, 255, 255, 0.16);
  --todo-preview-bg: rgba(15, 19, 26, 0.86);
  --todo-preview-ink: #f8fafc;
  --todo-preview-pill: rgba(255, 255, 255, 0.20);
  --todo-forest-chip-bg: rgba(14, 24, 30, 0.82);
  --todo-forest-chip-ink: #cdeee0;
  --todo-forest-chip-border: rgba(122, 226, 196, 0.22);
  --todo-forest-tree-drop: rgba(0, 0, 0, 0.4);
  --todo-lib-frame: #3b2616;
  --todo-lib-back-top: #271e17;
  --todo-lib-back-bot: #1a130e;
  --todo-lib-lamp: rgba(245, 178, 86, 0.16);
  --todo-lib-floor: rgba(215, 188, 158, 0.62);
  --todo-lib-plank-top: #6c4a2e;
  --todo-lib-plank-mid: #4e341f;
  --todo-lib-plank-bot: #311f12;
  --todo-lib-book-drop: rgba(0, 0, 0, 0.55);
  --todo-lib-desk-top: #2f2319;
  --todo-lib-desk-bot: #211811;
  --todo-lib-desk-line: rgba(255, 224, 180, 0.14);
  --todo-lib-desk-ink: #f2e4d2;
  --todo-lib-desk-sub: #bda890;
  --todo-lib-pill-bg: rgba(0, 0, 0, 0.38);
  --todo-lib-pill-ink: #f0bc8a;
  --todo-fs-pill-bg: rgba(16, 28, 32, 0.88);
  --todo-fs-pill-ink: #e6f5ee;
  --todo-fs-pill-border: rgba(122, 226, 196, 0.24);
  --todo-fs-dock-meta: #a8bdb4;
  --todo-fs-stat-ink: #f0bc8a;
  --todo-forest-dark-opacity: 1;
  --todo-forest-tree-filter: brightness(0.75) saturate(0.85) contrast(1.06) drop-shadow(0 3px 4px var(--todo-forest-tree-drop));
  --todo-forest-far-filter: brightness(0.58) saturate(0.72) opacity(0.88);
  --todo-forest-firefly-display: block;
  --todo-lib-book-filter: brightness(0.9) contrast(1.05) drop-shadow(-2px 3px 4px var(--todo-lib-book-drop));
  --todo-proj-tomato: #f25a5a;
  --todo-proj-amber: #f59e0b;
  --todo-proj-lime: #34d399;
  --todo-proj-sky: #7aaaff;
  --todo-proj-grape: #a78bfa;
  --todo-proj-slate: #94a3b8;
  --todo-proj-inbox: #8b9df0;
  --todo-proj-deleted: #8792a2;
  --todo-galaxy-ink: #ffffff;
  --todo-galaxy-sub: rgba(255, 255, 255, 0.90);
  --todo-galaxy-gap: #2c2c2e;
  --todo-galaxy-ink-halo: rgba(6, 10, 22, 0.45);
  --todo-gal-fill-tomato: #b53f4b;
  --todo-gal-fill-amber: #a65f0b;
  --todo-gal-fill-lime: #0a7a5e;
  --todo-gal-fill-sky: #3556c8;
  --todo-gal-fill-grape: #6242c0;
  --todo-gal-fill-slate: #4d5c72;
  --todo-gal-fill-inbox: #4b5cb8;
  --todo-deleted-stripe-a: rgba(135, 146, 162, 0.48);
  --todo-deleted-stripe-b: rgba(135, 146, 162, 0.14);
}
/* brand-palette:end */

/* ============================ 侧边栏 ============================ */
.todo-nav { padding: 14px 12px 12px; gap: 12px; }
.todo-brand { padding: 2px 8px 14px; gap: 10px; align-items: center; }
.todo-brand-mark { width: 32px; height: 32px; }
.todo-brand-text strong { font-size: 14.5px; font-weight: 650; letter-spacing: -0.01em; }
.todo-brand-text span { font-size: 11px; color: var(--dsw-alias-label-tertiary); }

.todo-nav-section { gap: 3px; }
.todo-nav-section h4 {
  padding: 8px 10px 4px; margin: 0 0 2px;
  font-size: 10px; font-weight: 600; letter-spacing: 0.1em;
}
.todo-nav-item {
  height: 34px; padding: 0 10px; border-radius: 9px; gap: 10px;
  font-size: 13px; font-weight: 500; position: relative;
}
.todo-nav-item svg { width: 16px; height: 16px; }
.todo-nav-item:hover { background: var(--dsw-alias-interactive-bg-hover); }
.todo-nav-item.is-active {
  background: var(--todo-accent-tint); color: var(--todo-accent-ink);
  box-shadow: none; font-weight: 600;
}
.todo-nav-item.is-active svg { color: var(--todo-accent); }
.todo-nav-item.is-active::before {
  content: ""; position: absolute; left: -12px; top: 8px; bottom: 8px; width: 3px;
  border-radius: 0 3px 3px 0; background: var(--todo-accent);
}
.todo-nav-count {
  min-width: auto; padding: 0; background: transparent;
  font-size: 11px; line-height: 1; color: var(--dsw-alias-label-caption);
  font-variant-numeric: tabular-nums;
}
.todo-nav-item.is-active .todo-nav-count { color: var(--todo-accent-ink); }

.todo-project { border-radius: 9px; }
.todo-project:hover { background: var(--dsw-alias-interactive-bg-hover); }
.todo-project.is-active { background: var(--todo-accent-tint); }
.todo-project.is-active .todo-project-name { color: var(--todo-accent-ink); font-weight: 600; }
.todo-project-main { padding: 0 6px 0 10px; height: 33px; gap: 9px; }
.todo-nav-empty { padding: 2px 10px; }

.todo-nav-stats {
  padding: 12px 13px; border-radius: var(--todo-r-md);
  box-shadow: var(--todo-shadow-sm);
}
.todo-nav-stats-head strong { font-size: 17px; font-weight: 750; }
.todo-goal-track { height: 5px; }
.todo-goal-fill { background: linear-gradient(90deg, var(--todo-accent), var(--todo-accent-strong)); }
.todo-week { height: 30px; gap: 5px; }
.todo-week-bar { background: var(--todo-accent-tint); border-radius: 3px 3px 1px 1px; }
.todo-nav-streak { display: flex; align-items: center; gap: 4px; }

/* ============================ 顶栏 ============================ */
.todo-topbar {
  padding: 13px 30px; gap: 12px 16px;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
  background: transparent;
}
.todo-topbar-heading h1 { font-size: 20px; font-weight: 650; letter-spacing: -0.022em; }
.todo-topbar-date { font-size: 12px; color: var(--dsw-alias-label-tertiary); }
.todo-topbar-title { gap: 7px; }
.todo-progress-track { width: 118px; height: 5px; }
.todo-progress-fill { background: linear-gradient(90deg, var(--todo-accent), var(--todo-accent-strong)); }
.todo-progress-text { font-size: 11.5px; }

.todo-topbar-tools { gap: 10px; }
.todo-search {
  height: 34px; min-width: 210px; padding: 0 11px; border-radius: 10px;
  background: var(--dsw-alias-bg-layer-1); box-shadow: var(--todo-shadow-sm);
}
.todo-search-input { font-size: 12.5px; }
.todo-filters {
  gap: 1px; padding: 2px; border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 999px; background: var(--dsw-alias-bg-layer-1);
}
.todo-filter {
  height: 24px; min-width: 28px; border: 0; background: transparent; border-radius: 999px;
  font-weight: 600;
}
.todo-filter:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.todo-filter.is-active { border: 0; background: color-mix(in oklab, currentColor 16%, transparent); }
.todo-link-btn { font-size: 11px; }
.todo-icon-btn { width: 30px; height: 30px; border-radius: 8px; }
.todo-capsule {
  height: 34px; padding: 0 4px 0 3px; border-radius: 999px;
  background: var(--dsw-alias-bg-layer-1); box-shadow: var(--todo-shadow-sm);
}
.todo-capsule-main { padding: 0 8px; font-size: 12px; }
.todo-capsule-time { font-weight: 650; }
.todo-capsule.is-running .todo-capsule-time { color: var(--todo-accent-ink); }
.todo-capsule.is-running { border-color: color-mix(in oklab, var(--todo-accent) 45%, transparent); }
.todo-capsule-btn { width: 27px; height: 27px; }

/* ============================ 主体 / 工作区 ============================ */
.todo-body { padding: 24px 30px 40px; }
.todo-workspace {
  display: grid; grid-template-columns: minmax(0, 1fr) clamp(272px, 22%, 340px); gap: 24px;
  width: 100%; max-width: none; margin: 0; align-items: start;
}
.todo-pane { width: 100%; max-width: none; margin: 0; gap: 20px; }

/* ---- 右栏 ---- */
.todo-rail { display: flex; flex-direction: column; gap: 14px; position: sticky; top: 2px; }
.todo-rail-card {
  background: var(--dsw-alias-bg-layer-1); border: 1px solid var(--dsw-alias-border-l1);
  border-radius: var(--todo-r-md); box-shadow: var(--todo-shadow-sm); padding: 15px 16px;
}
.todo-rail-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; }
.todo-rail-head h4 { margin: 0; font-size: 12px; font-weight: 650; color: var(--dsw-alias-label-primary); }
.todo-rail-head .more { color: var(--dsw-alias-label-tertiary); display: grid; place-items: center; cursor: pointer; }
.todo-rail-overview { display: flex; align-items: center; gap: 13px; }
.todo-rail-ring { width: 56px; height: 56px; position: relative; flex: none; }
.todo-rail-ring-pct {
  position: absolute; inset: 0; display: grid; place-items: center;
  font-size: 13px; line-height: 1; font-weight: 700; letter-spacing: -0.02em; white-space: nowrap;
  font-variant-numeric: tabular-nums; color: var(--dsw-alias-label-primary);
}
.todo-rail-overview .info b { display: block; font-size: 12.5px; line-height: 1.25; font-weight: 650; }
.todo-rail-overview .info span { display: block; font-size: 11.5px; color: var(--dsw-alias-label-tertiary); margin-top: 3px; }
.todo-rail-kv { display: flex; align-items: center; justify-content: space-between; padding: 6px 0; font-size: 12px; }
.todo-rail-kv:not(:last-child) { border-bottom: 1px solid var(--dsw-alias-border-l1); }
.todo-rail-kv .k { display: flex; align-items: center; gap: 6px; color: var(--dsw-alias-label-tertiary); }
.todo-rail-kv .k svg { width: 13px; height: 13px; }
.todo-rail-kv b { font-weight: 650; font-variant-numeric: tabular-nums; }
.todo-rail-week { display: flex; align-items: flex-end; gap: 8px; height: 46px; margin-top: 2px; }
.todo-rail-week .c { flex: 1; display: flex; flex-direction: column; align-items: center; gap: 5px; height: 100%; justify-content: flex-end; }
.todo-rail-week .c i { width: 100%; border-radius: 3px 3px 1px 1px; background: var(--todo-accent-tint); }
.todo-rail-week .c.on i { background: linear-gradient(180deg, var(--todo-accent), var(--todo-accent-strong)); }
.todo-rail-week .c span { font-size: 9px; color: var(--dsw-alias-label-caption); }
.todo-rail-up { display: flex; align-items: center; gap: 10px; padding: 8px 0; }
.todo-rail-up + .todo-rail-up { border-top: 1px solid var(--dsw-alias-border-l1); }
.todo-rail-date {
  width: 32px; height: 32px; border-radius: 8px; background: var(--dsw-alias-bg-layer-2);
  display: flex; flex-direction: column; justify-content: center; text-align: center; flex: none;
}
.todo-rail-date b { font-size: 12px; font-weight: 700; line-height: 1; }
.todo-rail-date span { font-size: 8.5px; color: var(--dsw-alias-label-caption); margin-top: 1px; }
.todo-rail-up .txt { flex: 1; min-width: 0; }
.todo-rail-up .txt b { display: block; font-size: 12.5px; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.todo-rail-up .txt span { display: block; font-size: 10.5px; color: var(--dsw-alias-label-tertiary); margin-top: 1px; }
.todo-rail-empty { font-size: 11.5px; color: var(--dsw-alias-label-tertiary); padding: 4px 0; }

/* ============================ 快速添加 ============================ */
.todo-quick-row {
  height: 46px; padding: 0 8px 0 14px; border-radius: var(--todo-r-md);
  gap: 10px; box-shadow: var(--todo-shadow-sm);
}
.todo-quick-row:focus-within { box-shadow: 0 0 0 3px var(--todo-accent-tint), var(--todo-shadow-sm); }
.todo-quick-plus { color: var(--todo-accent); width: 18px; height: 18px; }
.todo-quick-plus svg { width: 18px; height: 18px; }
.todo-quick-input { font-size: 13px; }
.todo-quick-submit {
  height: 32px; padding: 0 14px; border-radius: 8px; gap: 6px;
  background: var(--todo-accent); color: var(--todo-accent-contrast);
  font-weight: 600; font-size: 12.5px;
  box-shadow: 0 1px 2px color-mix(in oklab, var(--todo-accent) 38%, transparent);
}
.todo-quick-submit:hover { background: var(--todo-accent-strong); color: var(--todo-accent-contrast); }
.todo-quick-hint { font-size: 11px; }

/* ============================ 分组 / 任务行 ============================ */
.todo-groups { gap: 20px; }
.todo-group { gap: 4px; }
.todo-group-head { padding: 4px 2px 6px; gap: 8px; }
.todo-group-head h3 { font-size: 11px; font-weight: 600; letter-spacing: 0.07em; }
.todo-group-head::after {
  content: ""; flex: 1; height: 1px; background: var(--dsw-alias-border-l1); margin-left: 4px;
}
.todo-group-count { font-size: 10.5px; color: var(--dsw-alias-label-caption); }
.todo-group-danger .todo-group-head h3 { color: var(--todo-danger); }
.todo-group-accent .todo-group-head h3 { color: var(--todo-accent-ink); }
.todo-list { gap: 1px; }

.todo-item { padding: 9px 10px 9px 8px; border-radius: 9px; gap: 10px; }
.todo-item.is-focused {
  background: var(--todo-accent-tint);
  border-color: color-mix(in oklab, var(--todo-accent) 34%, transparent);
}

.todo-check { width: 18px; height: 18px; margin-top: 1px; border-width: 1.5px; }
.todo-check.is-checked { background: var(--todo-accent); border-color: var(--todo-accent); color: var(--dsw-alias-label-primary-inverted); }
.todo-check-sm { width: 15px; height: 15px; margin-top: 0; }
.todo-item-main { gap: 5px; }
.todo-item-title { font-size: 13.5px; font-weight: 500; }
.todo-item.is-done { opacity: 0.7; }
.todo-priority-label { font-size: 11px; font-weight: 700; letter-spacing: 0.01em; line-height: 16px; font-variant-numeric: tabular-nums; }
.todo-priority-label.todo-priority-p0 { padding: 0 4px; border-radius: 5px; line-height: 16px; font-size: 10.5px; }
.todo-item-meta { gap: 9px; margin-top: 1px; }
.todo-chip {
  background: transparent; padding: 0; height: auto; border-radius: 0;
  max-width: none; font-size: 11.5px; gap: 4px; color: var(--dsw-alias-label-tertiary);
}
.todo-chip-label { background: var(--dsw-alias-bg-layer-2); padding: 1px 6px; border-radius: 5px; color: var(--dsw-alias-label-secondary); }
.todo-chip-project { color: var(--dsw-alias-label-secondary); }
.todo-chip-due.is-overdue { color: var(--todo-danger); background: transparent; }
.todo-chip-pom { color: var(--todo-accent-ink); }
.todo-item-actions { gap: 2px; }
.todo-sublist { margin: 6px 0 2px; padding-left: 12px; border-left: 1.5px solid var(--dsw-alias-border-l1); gap: 1px; }
.todo-subitem { padding: 4px 6px; border-radius: 6px; gap: 9px; }
.todo-subitem-title { font-size: 12.5px; }
.todo-empty { border-radius: 14px; padding: 42px 20px; }
.todo-empty p { font-size: 12.5px; }

/* ============================ 按钮 / 输入 ============================ */
.todo-btn { height: 32px; border-radius: 8px; }
.todo-btn-primary { box-shadow: 0 1px 2px color-mix(in oklab, var(--todo-accent) 30%, transparent); }
.todo-input { height: 32px; border-radius: 8px; }
.todo-textarea { border-radius: 8px; }

/* ============================ 番茄钟 ============================ */
.todo-pom-ring-track { stroke-width: 6; stroke: var(--dsw-alias-bg-layer-3); }
.todo-pom-ring-fill { stroke-width: 6; stroke: var(--todo-accent); }
.todo-pom-clock.todo-mode-short .todo-pom-ring-fill,
.todo-pom-clock.todo-mode-long .todo-pom-ring-fill { stroke: var(--todo-info); }
.todo-pom-time { font-weight: 300; letter-spacing: -0.03em; }
.todo-pom-modes { background: var(--dsw-alias-bg-layer-2); border-radius: 999px; padding: 3px; }
.todo-root .todo-pom-mode.is-active { background: var(--todo-accent-strong); color: var(--todo-on-accent); box-shadow: none; }
.todo-root .todo-pom-mode.is-active span { color: var(--todo-on-accent); opacity: 0.85; }
.todo-stat, .todo-pom-chart, .todo-pom-settings, .todo-pom-log { border-radius: var(--todo-r-md); box-shadow: var(--todo-shadow-sm); }
.todo-pom-bar-fill { background: color-mix(in oklab, var(--todo-accent) 78%, transparent); }
.todo-pom-controls .todo-btn-primary { box-shadow: 0 1px 2px color-mix(in oklab, var(--todo-accent) 32%, transparent); }

/* ============================ 日历 ============================ */
.todo-calendar-cell { border-radius: 9px; }
.todo-calendar-cell.is-today { border-color: color-mix(in oklab, var(--todo-accent) 45%, transparent); }
.todo-calendar-cell.is-selected { background: var(--todo-accent-tint); border-color: var(--todo-accent); }
.todo-calendar-num { font-size: 12px; }
.todo-calendar-cell.is-today .todo-calendar-num { color: var(--todo-accent-ink); }
.todo-calendar-dot { background: var(--todo-accent); }
.todo-calendar-pill.todo-priority-p3 { border-left-color: var(--todo-info); }

/* ============================ 抽屉 / 提示条 ============================ */
.todo-drawer { border-radius: 0; }
.todo-drawer-pom { border-radius: var(--todo-r-md); }
.todo-toast { border-radius: var(--todo-r-md); box-shadow: var(--todo-shadow-md); }
.todo-toast-action { color: var(--todo-accent-ink); }

/* ============================ 响应式 ============================ */
@media (max-width: 1180px) {
  .todo-workspace { grid-template-columns: minmax(0, 1fr); }
  .todo-rail { display: none; }
}
@media (max-width: 860px) {
  .todo-topbar { padding: 12px 14px; }
  .todo-body { padding: 16px 14px 26px; }
  .todo-nav-stats { display: none; }
}

/* ============================ 对比度修正 ============================
 * 浅色主题下 caption≈2.1:1、tertiary≈3.7:1，均低于 4.5:1 的企业级底线；
 * 信息性文字统一提到 secondary（≈5.8:1），仅装饰元素保留 caption。
 * ================================================================== */
.todo-root .todo-btn-primary { background: var(--todo-accent-strong); border-color: var(--todo-accent-strong); color: var(--todo-on-accent); box-shadow: 0 1px 2px color-mix(in oklab, var(--todo-accent-strong) 32%, transparent); }
.todo-root .todo-btn-primary:hover { background: color-mix(in oklab, var(--todo-accent-strong) 84%, var(--dsw-alias-label-primary)); color: var(--todo-on-accent); }
.todo-root .todo-quick-submit { background: var(--todo-accent-strong); color: var(--todo-on-accent); box-shadow: 0 1px 2px color-mix(in oklab, var(--todo-accent-strong) 30%, transparent); }
.todo-root .todo-quick-submit:hover { background: color-mix(in oklab, var(--todo-accent-strong) 84%, var(--dsw-alias-label-primary)); color: var(--todo-on-accent); }
.todo-root .todo-check.is-checked { color: var(--todo-on-accent); }
.todo-pom-mode { color: var(--dsw-alias-label-secondary); }
.todo-pom-mode span { color: var(--dsw-alias-label-secondary); opacity: 1; }
.todo-pom-state { color: var(--dsw-alias-label-secondary); }
.todo-pom-cycle { color: var(--dsw-alias-label-secondary); }
.todo-pom-hint { color: var(--dsw-alias-label-secondary); }
.todo-pom-presets-label { color: var(--dsw-alias-label-secondary); }
.todo-pom-bound { color: var(--dsw-alias-label-secondary); }
.todo-pom-log li, .todo-pom-log-task { color: var(--dsw-alias-label-secondary); }
.todo-pom-settings-hint { color: var(--dsw-alias-label-secondary); }
.todo-pom-empty { color: var(--dsw-alias-label-secondary); }
.todo-stat-label { color: var(--dsw-alias-label-secondary); }
.todo-stat-sub { color: var(--dsw-alias-label-secondary); }
.todo-setting { color: var(--dsw-alias-label-secondary); }
.todo-pom-preset { color: var(--dsw-alias-label-secondary); }
.todo-root .todo-pom-preset.is-active { color: var(--todo-on-accent); border-color: var(--todo-accent-strong); background: var(--todo-accent-strong); font-weight: 600; }
.todo-topbar-date { color: var(--dsw-alias-label-secondary); }
.todo-group-count { color: var(--dsw-alias-label-secondary); }
.todo-nav-count { color: var(--dsw-alias-label-secondary); }
.todo-chip { color: var(--dsw-alias-label-secondary); }
.todo-empty p { color: var(--dsw-alias-label-secondary); }

/* ============================ v3 · 番茄钟工作台、四款趣味组件与全局悬浮伴侣 ============================ */
[hidden] { display: none !important; }

.todo-nav-stats { cursor: pointer; display: flex; flex-direction: column; gap: 10px; transition: border-color 140ms ease; }
.todo-nav-stats:hover { border-color: color-mix(in oklab, var(--todo-accent) 42%, var(--dsw-alias-border-l1)); }
.todo-nav-stats-top { display: flex; align-items: center; gap: 10px; }
.todo-nav-mini-ring { position: relative; width: 38px; height: 38px; flex: none; display: grid; place-items: center; }
.todo-nav-mini-num { position: absolute; font-size: 11px; font-weight: 700; font-variant-numeric: tabular-nums; color: var(--dsw-alias-label-primary); }
.todo-nav-mini-info { min-width: 0; display: flex; flex-direction: column; gap: 3px; }
.todo-nav-mini-info strong { font-size: 12.5px; font-weight: 650; font-variant-numeric: tabular-nums; color: var(--dsw-alias-label-primary); line-height: 1.2; }
.todo-nav-streak-pill {
  display: inline-flex; align-items: center; gap: 3px; align-self: flex-start;
  padding: 2px 7px; border-radius: 999px;
  background: var(--todo-accent-tint); color: var(--todo-accent-ink);
  font-size: 11px; font-weight: 600; line-height: 1.2;
}
.todo-week-bar.is-active { background: color-mix(in oklab, var(--todo-accent) 62%, transparent); }
.todo-week-bar.is-goal { background: var(--todo-accent-strong); }

.todo-pom {
  display: grid;
  grid-template-columns: clamp(364px, 29%, 432px) minmax(0, 1fr);
  gap: 20px;
  width: 100%;
  max-width: none;
  margin: 0;
  align-items: start;
}
.todo-pom-left { display: flex; flex-direction: column; gap: 14px; min-width: 0; }
.todo-pom-main {
  background: var(--dsw-alias-bg-layer-1);
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-lg);
  box-shadow: var(--todo-shadow-sm);
  padding: 20px 18px 18px;
}
.todo-pom-clock { width: 214px; height: 214px; }
.todo-pom-mode { white-space: nowrap; padding: 0 12px; }
.todo-pom-time { font-size: 40px; }

.todo-pom-surface {
  background: var(--dsw-alias-bg-layer-1);
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: var(--todo-r-md);
  box-shadow: var(--todo-shadow-sm);
  padding: 16px 18px;
}
.todo-section-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-width: 0; }
.todo-section-head h3 { margin: 0; font-size: 13px; font-weight: 650; letter-spacing: -0.01em; text-transform: none; color: var(--dsw-alias-label-primary); }
.todo-section-meta { font-size: 11.5px; color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; white-space: nowrap; }

/* ---- Module 1: Today Harvest Hero ---- */
.todo-harvest-hero { display: flex; flex-direction: column; gap: 14px; }
.todo-harvest-top { display: flex; align-items: center; gap: 18px; }
.todo-goal-ring { position: relative; width: 82px; height: 82px; flex: none; }
.todo-goal-ring svg { width: 82px; height: 82px; display: block; }
.todo-goal-ring-center { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 1px; }
.todo-goal-ring-num { font-size: 16px; font-weight: 700; font-variant-numeric: tabular-nums; line-height: 1.1; color: var(--dsw-alias-label-primary); }
.todo-goal-ring.is-complete .todo-goal-ring-num { color: var(--todo-accent-ink); }
.todo-goal-ring-cap { font-size: 11px; color: var(--dsw-alias-label-secondary); line-height: 1.15; }
.todo-harvest-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 8px; }
.todo-harvest-headline { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
.todo-harvest-title-group { display: flex; align-items: baseline; gap: 9px; flex-wrap: wrap; }
.todo-harvest-time { font-size: 24px; font-weight: 700; letter-spacing: -0.025em; font-variant-numeric: tabular-nums; line-height: 1.15; color: var(--dsw-alias-label-primary); }
.todo-harvest-sub { font-size: 12px; color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; }
.todo-harvest-pill {
  display: inline-flex; align-items: center; gap: 4px;
  padding: 4px 10px; border-radius: 999px;
  background: var(--todo-accent-tint); color: var(--todo-accent-ink);
  font-size: 11.5px; font-weight: 600; line-height: 1.25;
}
.todo-stamp-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.todo-stamp-tray { display: inline-flex; align-items: center; gap: 5.5px; flex-wrap: wrap; }
.todo-stamp { width: 23px; height: 23px; border-radius: 50%; display: grid; place-items: center; flex: none; }
.todo-stamp.is-filled { background: var(--todo-accent); color: var(--todo-on-accent); }
.todo-stamp.is-bonus {
  background: var(--todo-accent-strong); color: var(--todo-on-accent);
  outline: 2px solid color-mix(in oklab, var(--todo-warn) 68%, transparent); outline-offset: 1px;
}
.todo-stamp.is-empty { border: 1.5px dashed var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-2); }
.todo-stamp-caption { font-size: 11.5px; color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; }

.todo-harvest-foot {
  display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 16px;
  align-items: center; padding-top: 12px; border-top: 1px solid var(--dsw-alias-border-l1);
}
.todo-streak-block { display: flex; align-items: center; gap: 10px; padding-right: 16px; border-right: 1px solid var(--dsw-alias-border-l1); }
.todo-streak-icon {
  width: 32px; height: 32px; border-radius: 9px; display: grid; place-items: center; flex: none;
  background: color-mix(in oklab, var(--todo-warn) 16%, transparent); color: var(--todo-warn);
}
.todo-streak-copy { display: flex; flex-direction: column; gap: 2px; }
.todo-streak-copy strong { font-size: 13px; font-weight: 700; display: inline-flex; align-items: center; gap: 6px; font-variant-numeric: tabular-nums; color: var(--dsw-alias-label-primary); }
.todo-streak-copy > span { font-size: 11px; color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; }
.todo-record-badge {
  padding: 2px 6px; border-radius: 5px;
  background: color-mix(in oklab, var(--todo-warn) 18%, transparent); color: var(--todo-warn);
  font-size: 11px; font-weight: 700; line-height: 1.2;
}
.todo-mastery-block { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.todo-mastery-top { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; flex-wrap: wrap; font-size: 11.5px; }
.todo-mastery-top strong { font-size: 12px; font-weight: 650; color: var(--dsw-alias-label-primary); font-variant-numeric: tabular-nums; }
.todo-mastery-top span { color: var(--dsw-alias-label-secondary); font-size: 11px; font-variant-numeric: tabular-nums; }
.todo-mastery-track { height: 6px; border-radius: 999px; background: var(--dsw-alias-bg-layer-2); overflow: hidden; }
.todo-mastery-fill { display: block; height: 100%; border-radius: 999px; background: linear-gradient(90deg, var(--todo-accent), var(--todo-accent-strong)); }

/* ---- Module 2: Focus Trend Chart ---- */
.todo-pom-chart { padding: 16px 18px; gap: 12px; }
.todo-pom-chart-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
.todo-pom-chart-left { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; min-width: 0; }
.todo-pom-chart-left h3 { margin: 0; font-size: 13px; font-weight: 650; letter-spacing: -0.01em; text-transform: none; color: var(--dsw-alias-label-primary); }
.todo-pom-chart-right { display: flex; align-items: center; gap: 10px; margin-left: auto; }
.todo-goal-legend { display: inline-flex; align-items: center; gap: 5px; font-size: 11px; color: var(--todo-accent-ink); font-weight: 600; font-variant-numeric: tabular-nums; }
.todo-goal-legend::before { content: ""; width: 12px; border-top: 1.5px dashed var(--todo-accent); }
.todo-selected-chip {
  display: inline-flex; align-items: center; gap: 5px;
  padding: 4px 10px; border-radius: 999px;
  border: 1px solid color-mix(in oklab, var(--todo-accent) 40%, transparent);
  background: var(--todo-accent-tint); color: var(--todo-accent-ink);
  font-size: 11px; font-weight: 600; font-variant-numeric: tabular-nums; cursor: pointer;
}
.todo-trend-stage { position: relative; padding-top: 4px; }
.todo-goal-guide {
  position: absolute; left: 0; right: 0;
  border-top: 1.5px dashed color-mix(in oklab, var(--todo-accent) 46%, transparent);
  pointer-events: none; z-index: 1;
}
.todo-pom-bars { height: 128px; gap: 8px; position: relative; z-index: 2; }
.todo-pom-bar-value { font-size: 11px; font-weight: 600; color: var(--dsw-alias-label-secondary); min-height: 16px; }
.todo-pom-bar-track { max-width: 26px; border-radius: 6px; }
.todo-pom-bar-fill.is-goal { background: linear-gradient(180deg, var(--todo-accent), var(--todo-accent-strong)); }
.todo-pom-bar-day { font-size: 11px; color: var(--dsw-alias-label-secondary); }
.todo-pom-bar.is-selected .todo-pom-bar-day { color: var(--todo-accent-ink); font-weight: 700; }

/* ---- Module 3: 12-Week Heatmap x 24h Rhythm Bento ---- */
.todo-pom-bento { display: grid; grid-template-columns: minmax(0, 1.16fr) minmax(0, 0.84fr); gap: 14px; }
.todo-bento-card { display: flex; flex-direction: column; gap: 11px; justify-content: space-between; }
.todo-heatmap-wrap { display: grid; grid-template-columns: 18px minmax(0, 1fr); gap: 6px; align-items: center; }
.todo-heatmap-days { display: grid; grid-template-rows: repeat(7, 13px); gap: 3.5px; font-size: 11px; color: var(--dsw-alias-label-secondary); line-height: 13px; }
.todo-heatmap-grid {
  display: grid; grid-template-columns: repeat(12, minmax(0, 26px)); justify-content: space-between;
  grid-template-rows: repeat(7, 13px); grid-auto-flow: column; gap: 3.5px;
}
.todo-hm-cell { border: 0; padding: 0; border-radius: 3.5px; background: var(--dsw-alias-bg-layer-2); cursor: pointer; }
.todo-hm-cell.lv-1 { background: color-mix(in oklab, var(--todo-accent) 24%, var(--dsw-alias-bg-layer-2)); }
.todo-hm-cell.lv-2 { background: color-mix(in oklab, var(--todo-accent) 48%, var(--dsw-alias-bg-layer-2)); }
.todo-hm-cell.lv-3 { background: color-mix(in oklab, var(--todo-accent) 74%, var(--dsw-alias-bg-layer-2)); }
.todo-hm-cell.lv-4 { background: var(--todo-accent-strong); }
.todo-hm-cell.is-selected { outline: 2px solid var(--dsw-alias-label-primary); outline-offset: 1px; }
.todo-hm-cell.is-future { opacity: 0.35; cursor: default; }
.todo-heatmap-foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 11px; color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; }
.todo-heatmap-legend { display: inline-flex; align-items: center; gap: 3.5px; font-size: 11px; }
.todo-heatmap-legend i { width: 10px; height: 10px; border-radius: 2.5px; display: inline-block; cursor: default; }

.todo-rhythm-badge {
  display: inline-flex; align-items: center; gap: 5px;
  padding: 4px 9px; border-radius: 999px;
  background: var(--todo-accent-tint); color: var(--todo-accent-ink);
  font-size: 11px; font-weight: 650; line-height: 1.25;
}
.todo-rhythm-bars { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); align-items: end; gap: 4px; height: 78px; padding-top: 6px; }
.todo-rhythm-col { height: 100%; display: flex; flex-direction: column; justify-content: flex-end; align-items: center; }
.todo-rhythm-fill { width: 100%; border-radius: 3px 3px 1px 1px; background: color-mix(in oklab, var(--todo-accent) 34%, var(--dsw-alias-bg-layer-2)); }
.todo-rhythm-fill.is-peak { background: var(--todo-accent-strong); }
.todo-rhythm-axis { display: flex; justify-content: space-between; margin-top: 4px; font-size: 11px; color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; }
.todo-rhythm-summary { margin: 0; font-size: 11.5px; color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; }

/* ---- Module 4: Time Allocation (Donut + Top Tasks / Constellation) ---- */
.todo-pom-dist { padding: 16px 18px; gap: 14px; }
.todo-alloc-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
.todo-alloc-title-wrap { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; min-width: 0; }
.todo-alloc-title-wrap h3 { margin: 0; font-size: 13px; font-weight: 650; letter-spacing: -0.01em; text-transform: none; color: var(--dsw-alias-label-primary); }
.todo-alloc-controls { display: inline-flex; align-items: center; gap: 8px; flex: none; }
.todo-alloc-merge-btn {
  height: 24px; padding: 0 8px; border-radius: 7px; border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary);
  font-size: 11px; font-weight: 550; cursor: pointer; transition: background 120ms ease, color 120ms ease, border-color 120ms ease;
}
.todo-alloc-merge-btn:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.todo-alloc-merge-btn.is-on {
  background: var(--todo-accent-tint); border-color: color-mix(in oklab, var(--todo-accent) 34%, transparent); color: var(--todo-accent-ink);
}
.todo-alloc-seg {
  display: inline-flex; padding: 2px; border-radius: 8px;
  background: var(--dsw-alias-bg-layer-2); border: 1px solid var(--dsw-alias-border-l1);
}
.todo-alloc-seg-btn {
  height: 20px; padding: 0 9px; border: 0; border-radius: 6px; background: transparent;
  color: var(--dsw-alias-label-secondary); font-size: 11px; font-weight: 600; cursor: pointer;
}
.todo-alloc-seg-btn.is-active {
  background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); box-shadow: var(--todo-shadow-sm);
}
.todo-alloc-filter-pill {
  display: inline-flex; align-items: center; gap: 5px; height: 22px; padding: 0 8px; border-radius: 999px;
  font-size: 11px; font-weight: 600; cursor: pointer; border: 1px solid var(--dsw-alias-border-l2);
}

.todo-alloc-body { display: grid; grid-template-columns: 196px minmax(0, 1fr); gap: 20px; align-items: start; }
.todo-donut-col {
  display: flex; flex-direction: column; align-items: center; gap: 12px;
  padding-right: 14px; border-right: 1px solid var(--dsw-alias-border-l1);
}
.todo-donut-box { position: relative; width: 144px; height: 144px; display: grid; place-items: center; }
.todo-donut-track { fill: none; stroke: var(--dsw-alias-bg-layer-2); stroke-width: 18; }
.todo-donut-seg {
  fill: none; stroke-width: 18; cursor: pointer;
  transition: stroke-width 140ms ease, opacity 140ms ease;
}
.todo-donut-seg.is-dim { opacity: 0.3; }
.todo-donut-seg.is-active { stroke-width: 21; }
.todo-donut-center {
  position: absolute; inset: 24px; display: flex; flex-direction: column;
  align-items: center; justify-content: center; text-align: center; pointer-events: none;
}
.todo-donut-val {
  font-size: 15.5px; font-weight: 720; letter-spacing: -0.02em; font-variant-numeric: tabular-nums;
  color: var(--dsw-alias-label-primary); line-height: 1.2;
}
.todo-donut-cap {
  font-size: 10.5px; color: var(--dsw-alias-label-secondary); margin-top: 2px;
  max-width: 90px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.todo-donut-legend { width: 100%; display: flex; flex-direction: column; gap: 4px; }
.todo-legend-row {
  display: flex; align-items: center; gap: 6px; width: 100%; padding: 4px 6px; border: 0; border-radius: 6px;
  background: transparent; cursor: pointer; text-align: left; font-size: 11.5px; font-variant-numeric: tabular-nums;
  transition: background 120ms ease, opacity 120ms ease;
}
.todo-legend-row:hover { background: var(--dsw-alias-interactive-bg-hover); }
.todo-legend-row.is-dim { opacity: 0.38; }
.todo-legend-row.is-selected { background: var(--dsw-alias-interactive-bg-active); font-weight: 600; }
.todo-legend-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--dsw-alias-label-primary); }
.todo-legend-meta { font-size: 11px; color: var(--dsw-alias-label-secondary); white-space: nowrap; }

.todo-dist-list { display: flex; flex-direction: column; gap: 11px; min-width: 0; }
.todo-pom-dist-row { display: flex; flex-direction: column; gap: 4px; }
.todo-pom-dist-line { display: flex; align-items: center; gap: 6px; min-width: 0; font-size: 12.5px; }
.todo-pom-dist-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--dsw-alias-label-primary); font-weight: 520; }
.todo-pom-dist-name.is-deleted { color: var(--dsw-alias-label-secondary); }
.todo-dist-merge-badge {
  flex: none; padding: 0 5px; height: 16px; line-height: 16px; border-radius: 5px;
  font-size: 10.5px; font-weight: 650; font-variant-numeric: tabular-nums;
  background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary);
  border: 1px solid var(--dsw-alias-border-l1);
}
.todo-dist-proj-chip { flex: none; padding: 1px 6px; border-radius: 5px; font-size: 10.5px; font-weight: 600; line-height: 1.4; }
.todo-dist-pips { display: inline-flex; align-items: center; gap: 2.5px; flex: none; }
.todo-dist-pips i { width: 5.5px; height: 5.5px; border-radius: 50%; display: block; }
.todo-dist-pips-plus { font-size: 10px; font-weight: 650; color: var(--dsw-alias-label-secondary); margin-left: 1px; }
.todo-pom-dist-mins { margin-left: auto; flex: none; font-size: 11.5px; font-weight: 600; font-variant-numeric: tabular-nums; color: var(--dsw-alias-label-secondary); white-space: nowrap; }
.todo-pom-dist-track { display: block; height: 6px; border-radius: 999px; background: var(--dsw-alias-bg-layer-2); overflow: hidden; }
.todo-pom-dist-fill { display: block; height: 100%; border-radius: 999px; }

/* Unified Project Semantic Colors for Allocation */
.todo-color-stroke-tomato { stroke: var(--todo-proj-tomato); }
.todo-color-stroke-amber { stroke: var(--todo-proj-amber); }
.todo-color-stroke-lime { stroke: var(--todo-proj-lime); }
.todo-color-stroke-sky { stroke: var(--todo-proj-sky); }
.todo-color-stroke-grape { stroke: var(--todo-proj-grape); }
.todo-color-stroke-slate { stroke: var(--todo-proj-slate); }
.todo-color-stroke-inbox { stroke: var(--todo-proj-inbox); }
.todo-color-stroke-deleted { stroke: var(--todo-proj-deleted); stroke-opacity: 0.58; }

.todo-color-ink-tomato { color: var(--todo-proj-tomato); }
.todo-color-ink-amber { color: var(--todo-proj-amber); }
.todo-color-ink-lime { color: var(--todo-proj-lime); }
.todo-color-ink-sky { color: var(--todo-proj-sky); }
.todo-color-ink-grape { color: var(--todo-proj-grape); }
.todo-color-ink-slate { color: var(--todo-proj-slate); }
.todo-color-ink-inbox { color: var(--todo-proj-inbox); }
.todo-color-ink-deleted { color: var(--todo-proj-deleted); }

.todo-color-chip-tomato { background: color-mix(in oklab, var(--todo-proj-tomato) 13%, transparent); color: var(--todo-proj-tomato); border-color: color-mix(in oklab, var(--todo-proj-tomato) 28%, transparent); }
.todo-color-chip-amber { background: color-mix(in oklab, var(--todo-proj-amber) 13%, transparent); color: var(--todo-proj-amber); border-color: color-mix(in oklab, var(--todo-proj-amber) 28%, transparent); }
.todo-color-chip-lime { background: color-mix(in oklab, var(--todo-proj-lime) 13%, transparent); color: var(--todo-proj-lime); border-color: color-mix(in oklab, var(--todo-proj-lime) 28%, transparent); }
.todo-color-chip-sky { background: color-mix(in oklab, var(--todo-proj-sky) 13%, transparent); color: var(--todo-proj-sky); border-color: color-mix(in oklab, var(--todo-proj-sky) 28%, transparent); }
.todo-color-chip-grape { background: color-mix(in oklab, var(--todo-proj-grape) 13%, transparent); color: var(--todo-proj-grape); border-color: color-mix(in oklab, var(--todo-proj-grape) 28%, transparent); }
.todo-color-chip-slate { background: color-mix(in oklab, var(--todo-proj-slate) 13%, transparent); color: var(--todo-proj-slate); border-color: color-mix(in oklab, var(--todo-proj-slate) 28%, transparent); }
.todo-color-chip-inbox { background: color-mix(in oklab, var(--todo-proj-inbox) 13%, transparent); color: var(--todo-proj-inbox); border-color: color-mix(in oklab, var(--todo-proj-inbox) 28%, transparent); }
.todo-color-chip-deleted { background: transparent; color: var(--dsw-alias-label-secondary); border: 1px dashed var(--dsw-alias-border-l2); }

.todo-pips-tomato i { background: var(--todo-proj-tomato); }
.todo-pips-amber i { background: var(--todo-proj-amber); }
.todo-pips-lime i { background: var(--todo-proj-lime); }
.todo-pips-sky i { background: var(--todo-proj-sky); }
.todo-pips-grape i { background: var(--todo-proj-grape); }
.todo-pips-slate i { background: var(--todo-proj-slate); }
.todo-pips-inbox i { background: var(--todo-proj-inbox); }
.todo-pips-deleted i { background: var(--todo-proj-deleted); opacity: 0.65; }

.todo-pom-dist-fill.todo-color-tomato { background: linear-gradient(90deg, color-mix(in oklab, var(--todo-proj-tomato) 80%, transparent), var(--todo-proj-tomato)); }
.todo-pom-dist-fill.todo-color-amber { background: linear-gradient(90deg, color-mix(in oklab, var(--todo-proj-amber) 80%, transparent), var(--todo-proj-amber)); }
.todo-pom-dist-fill.todo-color-lime { background: linear-gradient(90deg, color-mix(in oklab, var(--todo-proj-lime) 80%, transparent), var(--todo-proj-lime)); }
.todo-pom-dist-fill.todo-color-sky { background: linear-gradient(90deg, color-mix(in oklab, var(--todo-proj-sky) 80%, transparent), var(--todo-proj-sky)); }
.todo-pom-dist-fill.todo-color-grape { background: linear-gradient(90deg, color-mix(in oklab, var(--todo-proj-grape) 80%, transparent), var(--todo-proj-grape)); }
.todo-pom-dist-fill.todo-color-slate { background: linear-gradient(90deg, color-mix(in oklab, var(--todo-proj-slate) 80%, transparent), var(--todo-proj-slate)); }
.todo-pom-dist-fill.todo-color-inbox { background: linear-gradient(90deg, color-mix(in oklab, var(--todo-proj-inbox) 80%, transparent), var(--todo-proj-inbox)); }
.todo-pom-dist-fill.todo-color-deleted {
  background: repeating-linear-gradient(
    -45deg,
    var(--todo-deleted-stripe-a) 0px,
    var(--todo-deleted-stripe-a) 4px,
    var(--todo-deleted-stripe-b) 4px,
    var(--todo-deleted-stripe-b) 8px
  );
}

/* Constellation Galaxy View */
.todo-galaxy-stage {
  border-radius: 10px; padding: 8px; display: flex; flex-direction: column; gap: 6px;
  border: 1px solid var(--dsw-alias-border-l1);
  background:
    radial-gradient(circle at 24% 30%, color-mix(in oklab, var(--todo-proj-inbox) 10%, transparent), transparent 52%),
    radial-gradient(circle at 76% 68%, color-mix(in oklab, var(--todo-proj-sky) 10%, transparent), transparent 48%),
    var(--dsw-alias-bg-layer-2);
}
.todo-galaxy-svg { width: 100%; height: auto; display: block; }
.todo-galaxy-orbit { fill: none; stroke: var(--dsw-alias-border-l1); stroke-dasharray: 3 4; }
.todo-galaxy-node { cursor: pointer; }
.todo-galaxy-gap { fill: var(--todo-galaxy-gap); }
.todo-galaxy-circle { transition: transform 140ms ease; }
.todo-galaxy-circle-deleted { stroke: var(--todo-proj-deleted); stroke-width: 1.5; stroke-dasharray: 4 3; }
.todo-galaxy-hatch-bg { fill: var(--todo-deleted-stripe-b); }
.todo-galaxy-hatch-line { stroke: var(--todo-deleted-stripe-a); }
.todo-galaxy-halo { fill: none; stroke-width: 2; opacity: 0.45; }
.todo-galaxy-title { font-weight: 650; fill: var(--todo-galaxy-ink); pointer-events: none; paint-order: stroke; stroke: var(--todo-galaxy-ink-halo); stroke-width: 0.9px; stroke-linejoin: round; }
.todo-galaxy-title.is-deleted { fill: var(--dsw-alias-label-secondary); stroke: none; }
.todo-galaxy-dur { font-weight: 550; fill: var(--todo-galaxy-sub); pointer-events: none; font-variant-numeric: tabular-nums; paint-order: stroke; stroke: var(--todo-galaxy-ink-halo); stroke-width: 0.8px; stroke-linejoin: round; }
.todo-galaxy-dur.is-deleted { fill: var(--dsw-alias-label-tertiary); stroke: none; }
.todo-galaxy-foot {
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  padding: 2px 6px; font-size: 11px; color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums;
}

/* ---- Module 5: Focus Timeline ---- */
.todo-pom-log { padding: 16px 18px; gap: 12px; }
.todo-pom-log-head h3 { font-size: 13px; font-weight: 650; letter-spacing: -0.01em; text-transform: none; color: var(--dsw-alias-label-primary); }
.todo-pom-log-tab { height: 24px; font-size: 11px; }
.todo-day-summary-bar {
  display: flex; align-items: center; justify-content: space-between;
  padding: 8px 12px; border-radius: 8px; background: var(--dsw-alias-bg-layer-2);
  font-size: 11.5px; color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums;
}
.todo-pom-log ul.todo-timeline-list { list-style: none; margin: 0; padding: 2px 0 2px 6px; display: flex; flex-direction: column; gap: 0; }
.todo-pom-log li.todo-timeline-item {
  position: relative; display: grid; grid-template-columns: 92px minmax(0, 1fr) auto;
  align-items: center; gap: 10px; padding: 7px 0 7px 18px; font-size: 12px;
}
.todo-pom-log li.todo-timeline-item:not(:last-child)::before {
  content: ""; position: absolute; left: 4px; top: 18px; bottom: -8px; width: 1.5px; background: var(--dsw-alias-border-l2);
}
.todo-tl-node { position: absolute; left: 0; top: 50%; transform: translateY(-50%); width: 9.5px; height: 9.5px; border-radius: 50%; background: var(--todo-accent); }
.todo-tl-node.is-interrupted { background: var(--dsw-alias-bg-layer-1); border: 2px solid var(--todo-warn); }
.todo-tl-time { color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; font-size: 11.5px; white-space: nowrap; }
.todo-tl-task { display: inline-flex; align-items: center; gap: 6px; min-width: 0; }
.todo-tl-task > span:last-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--dsw-alias-label-primary); }
.todo-tl-dur { padding: 3px 8px; border-radius: 999px; background: var(--todo-accent-tint); color: var(--todo-accent-ink); font-size: 11px; font-weight: 650; font-variant-numeric: tabular-nums; white-space: nowrap; }
.todo-tl-dur.is-interrupted { background: color-mix(in oklab, var(--todo-warn) 16%, transparent); color: var(--todo-warn); }

/* ---- Focus Forest & Bichon Library Companion Cards ---- */
.todo-fun-card {
  background: var(--dsw-alias-bg-layer-1);
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-lg);
  box-shadow: var(--todo-shadow-sm);
  padding: 15px 16px 16px;
  display: flex;
  flex-direction: column;
  gap: 11px;
}
.todo-fun-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.todo-fun-title-wrap { display: flex; align-items: center; gap: 7px; min-width: 0; overflow: hidden; }
.todo-fun-title-wrap h3 { margin: 0; font-size: 13.5px; font-weight: 650; letter-spacing: -0.01em; color: var(--dsw-alias-label-primary); white-space: nowrap; }
.todo-fun-tag {
  display: inline-flex; align-items: center; gap: 4px;
  padding: 3px 9px; border-radius: 999px;
  background: var(--todo-accent-tint); color: var(--todo-accent-ink);
  font-size: 11px; font-weight: 650; font-variant-numeric: tabular-nums;
  max-width: 196px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.todo-fun-tag.is-terra { background: var(--todo-terra-tint); color: var(--todo-terra-ink); }
.todo-fun-tools { display: inline-flex; align-items: center; gap: 2px; flex: none; }
.todo-fun-tool-btn { position: relative; width: 28px; height: 28px; color: var(--dsw-alias-label-secondary); }
.todo-fun-tool-btn.is-active {
  background: color-mix(in oklab, var(--dsh-todo-accent) 14%, transparent);
  border-color: var(--dsh-todo-accent);
  color: var(--dsh-todo-accent-ink);
  box-shadow: 0 0 0 3px color-mix(in oklab, var(--dsh-todo-accent) 11%, transparent);
}
.todo-fun-tool-btn.is-active::after {
  content: ""; position: absolute; top: 3px; right: 3px; width: 5px; height: 5px;
  border-radius: 50%; background: var(--dsh-todo-accent);
}

/* ---- Focus Forest Scene ---- */
.todo-forest-scene {
  position: relative; width: 100%; height: 248px; border-radius: var(--dsw-radius-md);
  overflow: hidden; border: 1px solid var(--dsw-alias-border-l1); cursor: zoom-in;
}
.todo-forest-bg-img {
  position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; object-position: center bottom;
  pointer-events: none; user-select: none; z-index: 0;
}
.todo-forest-bg-img.is-dark { opacity: var(--todo-forest-dark-opacity); }
.todo-forest-scene::after {
  content: ""; position: absolute; inset: 0; pointer-events: none;
  background: linear-gradient(180deg, var(--todo-forest-scrim-top) 0%, transparent 22%, transparent 82%, var(--todo-forest-scrim-bot) 100%);
}
.todo-forest-overlay-top {
  position: absolute; top: 9px; left: 9px; right: 9px; z-index: 98;
  display: flex; align-items: center; justify-content: space-between; gap: 6px; pointer-events: none;
}
.todo-forest-chip {
  display: inline-flex; align-items: center; gap: 5px; padding: 3px 9px; border-radius: 999px;
  font-size: 11px; font-weight: 600; background: var(--todo-forest-chip-bg); color: var(--todo-forest-chip-ink);
  border: 1px solid var(--todo-forest-chip-border);
  backdrop-filter: blur(8px); box-shadow: 0 2px 8px var(--todo-soft-shadow);
}
.todo-forest-live-dot {
  width: 6px; height: 6px; border-radius: 50%; background: var(--todo-accent);
  box-shadow: 0 0 0 3px color-mix(in oklab, var(--todo-accent) 26%, transparent);
}
.todo-forest-empty {
  position: absolute; left: 50%; top: 56%; transform: translate(-50%, -50%); z-index: 40;
  padding: 6px 13px; border-radius: 999px; font-size: 12px; font-weight: 600;
  background: var(--todo-forest-chip-bg); color: var(--todo-forest-chip-ink); backdrop-filter: blur(8px); white-space: nowrap;
}
.todo-forest-tree {
  position: absolute; transform: translate(-50%, -100%); cursor: pointer;
  transition: transform 150ms cubic-bezier(0.23, 1, 0.32, 1);
}
.todo-forest-shadow {
  position: absolute; left: 50%; bottom: 1px; transform: translateX(-50%);
  width: 64%; height: 7px; border-radius: 50%; pointer-events: none;
  background: radial-gradient(ellipse at center, var(--todo-forest-shadow) 0%, transparent 74%);
}
.todo-forest-tree-img {
  display: block; width: 100%; height: auto; user-select: none;
  filter: var(--todo-forest-tree-filter);
}
.todo-forest-tree.is-far .todo-forest-tree-img { filter: var(--todo-forest-far-filter); }
.todo-forest-tree.is-selected .todo-forest-tree-img {
  filter: drop-shadow(0 0 8px var(--todo-forest-sel-glow)) drop-shadow(0 2px 4px var(--todo-forest-tree-drop));
  transform: scale(1.06);
}
.todo-forest-tree.is-today::before {
  content: ""; position: absolute; left: 50%; top: 42%; transform: translate(-50%, -50%);
  width: 120%; height: 90%; border-radius: 50%; pointer-events: none;
  background: radial-gradient(circle, var(--todo-forest-today-glow) 0%, transparent 70%);
}
.todo-forest-firefly {
  display: var(--todo-forest-firefly-display); position: absolute; width: 4px; height: 4px; border-radius: 50%;
  background: var(--todo-forest-firefly); box-shadow: 0 0 8px 2px var(--todo-forest-firefly-glow); z-index: 38; pointer-events: none;
}
.todo-companion-expand-hint {
  position: absolute; right: 9px; bottom: 9px; z-index: 99;
  display: inline-flex; align-items: center; gap: 4px; padding: 4px 9px; border-radius: 8px;
  font-size: 11px; font-weight: 600; background: var(--todo-expand-bg); color: var(--todo-expand-ink); backdrop-filter: blur(6px);
}

/* ---- Bichon Library Bookcase ---- */
.todo-lib-cabinet {
  position: relative; border-radius: var(--dsw-radius-md); overflow: hidden; cursor: zoom-in;
  border: 3px solid var(--todo-lib-frame);
  background: linear-gradient(180deg, var(--todo-lib-back-top) 0%, var(--todo-lib-back-bot) 100%);
  box-shadow: inset 0 6px 18px var(--todo-lib-inset);
}
.todo-lib-shelves {
  display: flex; flex-direction: column; padding: 5px 8px 0;
  max-height: 276px; overflow-y: auto;
  background: radial-gradient(ellipse at 50% 0%, var(--todo-lib-lamp), transparent 60%);
}
.todo-lib-shelf-row {
  position: relative; display: flex; align-items: flex-end;
  height: 82px; padding: 8px 16px 0 26px; flex: none;
}
.todo-lib-floor-tag {
  position: absolute; left: 4px; bottom: 7px; font-size: 10px; font-weight: 750;
  color: var(--todo-lib-floor); font-variant-numeric: tabular-nums;
}
.todo-lib-plank {
  height: 10px; margin: 0 -8px; flex: none; position: relative; z-index: 30;
  background: linear-gradient(180deg, var(--todo-lib-plank-top) 0%, var(--todo-lib-plank-mid) 48%, var(--todo-lib-plank-bot) 100%);
  box-shadow: 0 4px 8px var(--todo-lib-plank-shadow), inset 0 1px 0 var(--todo-lib-plank-hi);
}
.todo-lib-book {
  position: relative; flex-shrink: 0; cursor: pointer;
}
.todo-lib-book img {
  display: block; height: 100%; width: auto; user-select: none; pointer-events: none;
  filter: var(--todo-lib-book-filter);
  transition: transform 150ms cubic-bezier(0.23, 1, 0.32, 1), filter 150ms ease;
}
.todo-lib-book.is-selected img {
  transform: translateY(-6px);
  filter: drop-shadow(0 0 7px var(--todo-forest-sel-glow)) drop-shadow(-2px 6px 8px var(--todo-lib-book-drop));
}
.todo-lib-book.is-selected .todo-lib-ribbon { transform: translateY(-6px); }
.todo-lib-book.is-hl img { transform: translateY(-5px); }
.todo-lib-book.is-hl .todo-lib-ribbon { transform: translateY(-5px); }
.todo-lib-book.is-dimmed img { opacity: 0.24; filter: saturate(0.3); }
.todo-lib-ribbon {
  position: absolute; top: 2px; left: 34%; width: 5px; height: 10px; pointer-events: none;
  background: var(--todo-lib-ribbon); clip-path: polygon(0 0, 100% 0, 100% 100%, 50% 72%, 0 100%);
  box-shadow: 0 1px 2px var(--todo-lib-book-drop);
  transition: transform 150ms cubic-bezier(0.23, 1, 0.32, 1);
}
.todo-lib-book-ghost {
  width: 17px; height: 58px; margin-left: 14px; border-radius: 3px; flex-shrink: 0;
  border: 1.5px dashed var(--todo-accent);
  background: linear-gradient(0deg, color-mix(in oklab, var(--todo-accent) 34%, transparent) 0%, color-mix(in oklab, var(--todo-accent) 34%, transparent) 60%, transparent 60%);
}
.todo-lib-desk {
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  padding: 8px 11px; background: linear-gradient(180deg, var(--todo-lib-desk-top) 0%, var(--todo-lib-desk-bot) 100%);
  border-top: 1px solid var(--todo-lib-desk-line);
}
.todo-lib-bichon { display: flex; align-items: center; gap: 8px; min-width: 0; }
.todo-lib-avatar {
  width: 36px; height: 36px; border-radius: 50%; object-fit: cover; flex-shrink: 0;
  border: 2px solid var(--todo-lib-avatar-ring); box-shadow: 0 2px 8px var(--todo-lib-book-drop);
}
.todo-lib-avatar.is-lg { width: 42px; height: 42px; }
.todo-lib-bichon-copy { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
.todo-lib-bichon-copy strong { font-size: 12px; font-weight: 680; color: var(--todo-lib-desk-ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.todo-lib-bichon-copy span { font-size: 11px; color: var(--todo-lib-desk-sub); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.todo-lib-expand-pill {
  display: inline-flex; align-items: center; gap: 4px; padding: 3px 8px; border-radius: 999px;
  font-size: 10.5px; font-weight: 650; flex: none;
  background: var(--todo-lib-pill-bg); color: var(--todo-lib-pill-ink);
}

/* ---- Inspector & Milestone Rows ---- */
.todo-companion-inspector {
  display: flex; flex-direction: column; gap: 4px; padding: 8px 10px;
  border-radius: var(--dsw-radius-sm); background: var(--dsw-alias-bg-layer-2);
  border: 1px solid var(--dsw-alias-border-l1);
}
.todo-companion-inspector-top { display: flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 620; color: var(--dsw-alias-label-primary); }
.todo-companion-proj-dot { width: 8px; height: 8px; border-radius: 50%; flex: none; }
.todo-companion-inspector-id { font-variant-numeric: tabular-nums; color: var(--dsw-alias-label-tertiary); font-weight: 700; font-size: 11px; flex: none; }
.todo-companion-inspector-task { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.todo-companion-inspector-dur { font-size: 11px; font-weight: 650; color: var(--todo-accent-ink); flex: none; font-variant-numeric: tabular-nums; }
.todo-companion-inspector-dur.is-warm { color: var(--todo-terra-ink); }
.todo-companion-inspector-meta { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 11px; color: var(--dsw-alias-label-tertiary); }
.todo-companion-inspector-empty { font-size: 11.5px; color: var(--dsw-alias-label-secondary); }
.todo-companion-milestone {
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  font-size: 11px; color: var(--dsw-alias-label-secondary); padding: 0 2px; font-variant-numeric: tabular-nums;
}

/* ---- Fullscreen Companion Showcase ---- */
.todo-fs-overlay {
  position: fixed; inset: 0; z-index: 10002; display: flex; flex-direction: column; overflow: hidden;
  font-family: var(--dsw-font-family);
}
.todo-fs-forest {
  background-image: var(--todo-forest-bg-cur); background-size: cover; background-position: center bottom;
}
.todo-fs-topbar {
  position: relative; z-index: 60; display: flex; align-items: center; justify-content: space-between; gap: 12px;
  padding: 40px 24px 16px; flex-wrap: wrap;
  background: linear-gradient(180deg, var(--todo-fs-top-scrim) 0%, transparent 100%);
}
.todo-fs-title-pill {
  display: inline-flex; align-items: center; gap: 8px; padding: 7px 14px; border-radius: 999px;
  background: var(--todo-fs-pill-bg); color: var(--todo-fs-pill-ink); backdrop-filter: blur(12px);
  box-shadow: 0 6px 20px var(--todo-soft-shadow); font-size: 13.5px; font-weight: 700;
}
.todo-fs-controls { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.todo-fs-btn {
  display: inline-flex; align-items: center; gap: 5px; padding: 6px 13px; border-radius: 999px;
  border: 1px solid var(--todo-fs-pill-border); background: var(--todo-fs-pill-bg); color: var(--todo-fs-pill-ink);
  font-size: 12px; font-weight: 650; backdrop-filter: blur(12px); cursor: pointer;
  box-shadow: 0 4px 14px var(--todo-soft-shadow);
}
.todo-fs-btn.is-static { cursor: default; }
.todo-fs-btn.is-active { background: var(--todo-accent); color: var(--todo-on-accent); border-color: var(--todo-accent); }
.todo-fs-pager { display: inline-flex; align-items: center; gap: 5px; }
.todo-fs-pager-btn { min-width: 30px; justify-content: center; padding: 6px 9px; font-size: 14px; line-height: 1; }
.todo-fs-pager-btn:disabled { opacity: 0.42; cursor: not-allowed; }
.todo-lib-spacer { flex: none; width: 100%; pointer-events: none; }
/* ---- Macro Scale Switcher, Park Map & Grand Library Cutaway ---- */
.todo-fs-scale-seg {
  display: inline-flex; padding: 3px; border-radius: 999px; gap: 3px;
  background: var(--todo-fs-pill-bg); backdrop-filter: blur(12px);
  box-shadow: 0 4px 14px var(--todo-soft-shadow);
}
.todo-fs-scale-seg.is-lib {
  background: var(--todo-macro-lib-bg); border: 1px solid var(--todo-macro-lib-ring);
}
.todo-fs-scale-btn {
  padding: 5px 12px; border: 0; border-radius: 999px; background: transparent;
  color: var(--todo-fs-dock-meta); font-size: 12px; font-weight: 650; cursor: pointer;
}
.todo-fs-scale-btn.is-active { background: var(--todo-accent); color: var(--todo-on-accent); }
.todo-fs-scale-seg.is-lib .todo-fs-scale-btn { color: var(--todo-fs-chip-ink); }
.todo-fs-scale-seg.is-lib .todo-fs-scale-btn.is-active { background: var(--todo-macro-lib-active); color: var(--todo-fs-chip-close-ink); }
.todo-fs-lib-head.is-macro { position: relative; z-index: 60; width: 100%; max-width: none; background: linear-gradient(180deg, var(--todo-deep-shadow) 0%, transparent 100%); }
.todo-macro-stage { position: relative; flex: 1; width: 100%; z-index: 30; }
.todo-macro-pin {
  position: absolute; transform: translate(-50%, -50%); z-index: 32;
  display: inline-flex; align-items: center; gap: 8px; padding: 7px 12px; border-radius: 12px; border: 0; cursor: pointer; text-align: left;
  background: var(--todo-macro-pin-bg); color: var(--todo-macro-pin-ink);
  backdrop-filter: blur(12px); box-shadow: 0 10px 26px var(--todo-deep-shadow), 0 0 0 1.5px var(--todo-macro-pin-ring);
  transition: transform 150ms cubic-bezier(0.23, 1, 0.32, 1);
}
.todo-macro-pin:hover { transform: translate(-50%, -54%); }
.todo-macro-pin.is-active { background: var(--todo-accent); color: var(--todo-on-accent); }
.todo-macro-pin.is-lib {
  background: var(--todo-macro-lib-bg); color: var(--todo-macro-lib-ink);
  box-shadow: 0 10px 26px var(--todo-deep-shadow), 0 0 0 1.5px var(--todo-macro-lib-ring);
}
.todo-macro-pin.is-lib.is-active { background: var(--todo-macro-lib-active); color: var(--todo-fs-chip-close-ink); }
.todo-macro-pin-dot { width: 9px; height: 9px; border-radius: 50%; flex: none; }
.todo-macro-pin-copy { display: flex; flex-direction: column; gap: 1px; }
.todo-macro-pin-copy strong { font-size: 12px; font-weight: 700; white-space: nowrap; }
.todo-macro-pin-copy span { font-size: 10.5px; opacity: 0.86; white-space: nowrap; font-variant-numeric: tabular-nums; }
.todo-macro-card {
  position: absolute; right: 24px; top: 14px; width: 256px; z-index: 36;
  padding: 13px 14px; border-radius: 15px; display: flex; flex-direction: column; gap: 9px;
  background: var(--todo-macro-pin-bg); color: var(--todo-macro-pin-ink);
  backdrop-filter: blur(16px); border: 1px solid var(--todo-macro-pin-ring); box-shadow: 0 16px 38px var(--todo-deep-shadow);
}
.todo-macro-card.is-lib {
  background: var(--todo-macro-lib-bg); color: var(--todo-macro-lib-ink); border-color: var(--todo-macro-lib-ring);
}
.todo-macro-card h3 { margin: 0; font-size: 12.5px; font-weight: 720; }
.todo-macro-stat { display: flex; flex-direction: column; gap: 3px; }
.todo-macro-stat-row { display: flex; align-items: center; justify-content: space-between; font-size: 11px; font-variant-numeric: tabular-nums; }
.todo-macro-bar-track { height: 5px; border-radius: 999px; background: var(--todo-macro-track); overflow: hidden; }
.todo-macro-card.is-lib .todo-macro-bar-track { background: var(--todo-macro-lib-track); }
.todo-macro-bar-fill { height: 100%; border-radius: 999px; }
.todo-macro-hint { margin: 2px 0 0; font-size: 10.5px; opacity: 0.78; line-height: 1.45; }
.todo-macro-floor-form {
  display: flex; align-items: center; gap: 6px; padding: 5px 8px; border-radius: 9px;
  background: var(--todo-macro-input-bg); border: 1px solid var(--todo-macro-lib-ring); font-size: 11.5px;
}
.todo-macro-floor-form input {
  width: 68px; margin-left: auto; border: 0; background: transparent; color: inherit;
  font: inherit; font-weight: 700; text-align: right; outline: none; font-variant-numeric: tabular-nums;
}
.todo-macro-go-btn {
  border: 0; border-radius: 6px; padding: 3px 7px; cursor: pointer; font-size: 11px; font-weight: 700;
  background: var(--todo-macro-lib-active); color: var(--todo-fs-chip-close-ink);
}
.todo-macro-jump-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 6px; }
.todo-macro-jump-btn {
  padding: 5px 8px; border-radius: 8px; cursor: pointer; font-size: 11px; font-weight: 650;
  background: var(--todo-fs-chip-bg); border: 1px solid var(--todo-fs-chip-border); color: var(--todo-fs-chip-ink);
}
.todo-macro-jump-btn.is-hi { background: var(--todo-fs-chip-active-bg); border-color: var(--todo-fs-chip-active-border); color: var(--todo-fs-chip-active-ink); }
.todo-fs-bottom-dock.is-lib {
  background: var(--todo-macro-lib-bg); color: var(--todo-macro-lib-ink); border-color: var(--todo-macro-lib-ring);
}
/* ---- Forest Region Biome Atmospheres ---- */
.todo-forest-region-wash { position: absolute; inset: 0; pointer-events: none; z-index: 2; }
.todo-fs-forest.is-region-ginkgo .todo-forest-bg-img { filter: sepia(0.24) saturate(1.26) hue-rotate(-14deg) brightness(1.04); }
.todo-fs-forest.is-region-ginkgo .todo-forest-region-wash { background: var(--todo-biome-ginkgo); }
.todo-fs-forest.is-region-maple .todo-forest-bg-img { filter: sepia(0.32) saturate(1.34) hue-rotate(-30deg) brightness(0.96); }
.todo-fs-forest.is-region-maple .todo-forest-region-wash { background: var(--todo-biome-maple); }
.todo-fs-forest.is-region-cedar .todo-forest-bg-img { filter: saturate(0.88) hue-rotate(18deg) brightness(0.94) contrast(1.06); }
.todo-fs-forest.is-region-cedar .todo-forest-region-wash { background: var(--todo-biome-cedar); }
.todo-fs-forest.is-region-sakura .todo-forest-bg-img { filter: saturate(1.08) hue-rotate(-8deg) brightness(1.06); }
.todo-fs-forest.is-region-sakura .todo-forest-region-wash { background: var(--todo-biome-sakura); }

/* ---- Library Wing Reading Room Atmospheres ---- */
.todo-fs-library.is-wing-1 { background: radial-gradient(ellipse at 50% 10%, var(--todo-wing1-room-top) 0%, var(--todo-wing1-room-bot) 100%); }
.todo-fs-library.is-wing-1 .todo-fs-lib-body { background: radial-gradient(ellipse at 50% 0%, var(--todo-wing1-lamp), transparent 55%), linear-gradient(180deg, var(--todo-wing1-wall-top) 0%, var(--todo-wing1-wall-bot) 100%); }
.todo-fs-library.is-wing-2 { background: radial-gradient(ellipse at 50% 10%, var(--todo-wing2-room-top) 0%, var(--todo-wing2-room-bot) 100%); }
.todo-fs-library.is-wing-2 .todo-fs-lib-body { background: radial-gradient(ellipse at 50% 0%, var(--todo-wing2-lamp), transparent 55%), linear-gradient(180deg, var(--todo-wing2-wall-top) 0%, var(--todo-wing2-wall-bot) 100%); }
.todo-fs-library.is-wing-3 { background: radial-gradient(ellipse at 50% 10%, var(--todo-wing3-room-top) 0%, var(--todo-wing3-room-bot) 100%); }
.todo-fs-library.is-wing-3 .todo-fs-lib-body { background: radial-gradient(ellipse at 50% 0%, var(--todo-wing3-lamp), transparent 55%), linear-gradient(180deg, var(--todo-wing3-wall-top) 0%, var(--todo-wing3-wall-bot) 100%); }


.todo-fs-forest-canvas { position: relative; flex: 1; width: 100%; }
.todo-fs-bottom-dock {
  position: absolute; left: 50%; bottom: 20px; transform: translateX(-50%); z-index: 80;
  display: flex; align-items: center; gap: 12px; padding: 9px 16px; border-radius: 14px; max-width: 92vw;
  background: var(--todo-fs-pill-bg); color: var(--todo-fs-pill-ink); backdrop-filter: blur(14px);
  box-shadow: 0 14px 36px var(--todo-deep-shadow); border: 1px solid var(--todo-fs-pill-border);
  font-size: 12.5px; flex-wrap: wrap;
}
.todo-fs-dock-meta { color: var(--todo-fs-dock-meta); }
.todo-fs-dock-accent { color: var(--todo-accent-ink); font-weight: 650; }

/* Fullscreen Grand Library */
.todo-fs-library {
  background: radial-gradient(ellipse at 50% 10%, var(--todo-fs-lib-bg-top) 0%, var(--todo-fs-lib-bg-bot) 100%);
  color: var(--todo-fs-lib-title);
}
.todo-fs-lib-head {
  width: min(1040px, 100%); margin: 0 auto;
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  padding: 40px 24px 12px; flex-wrap: wrap;
}
.todo-fs-lib-title { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.todo-fs-lib-title h2 { margin: 0; font-size: 17px; font-weight: 720; color: var(--todo-fs-lib-title); }
.todo-fs-filter-row { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.todo-fs-chip {
  display: inline-flex; align-items: center; gap: 5px; padding: 5px 11px; border-radius: 999px;
  font-size: 11.5px; font-weight: 600; cursor: pointer;
  background: var(--todo-fs-chip-bg); border: 1px solid var(--todo-fs-chip-border); color: var(--todo-fs-chip-ink);
}
.todo-fs-chip.is-active {
  background: var(--todo-fs-chip-active-bg); border-color: var(--todo-fs-chip-active-border); color: var(--todo-fs-chip-active-ink);
}
.todo-fs-chip.is-close { background: var(--todo-fs-chip-close-bg); color: var(--todo-fs-chip-close-ink); margin-left: 6px; }
.todo-fs-lib-body {
  flex: 1; min-height: 0; width: min(992px, calc(100% - 48px)); margin: 0 auto 22px; border-radius: 16px; overflow: hidden;
  border: 4px solid var(--todo-lib-frame);
  background: radial-gradient(ellipse at 50% 0%, var(--todo-lib-lamp), transparent 55%), linear-gradient(180deg, var(--todo-lib-back-top) 0%, var(--todo-lib-back-bot) 100%);
  box-shadow: 0 24px 60px var(--todo-deep-shadow), inset 0 8px 26px var(--todo-lib-inset);
  display: flex; flex-direction: column;
}
.todo-fs-shelves-list { flex: 1; min-height: 0; overflow-y: auto; padding: 10px 14px 0; display: flex; flex-direction: column; }
.todo-fs-shelf-row { position: relative; display: flex; align-items: flex-end; height: 122px; padding: 10px 24px 0 38px; flex: none; }
.todo-fs-lib-desk {
  flex: none; display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;
  padding: 11px 18px; background: linear-gradient(180deg, var(--todo-lib-desk-top) 0%, var(--todo-lib-desk-bot) 100%);
  border-top: 1px solid var(--todo-lib-desk-line);
}
.todo-fs-lib-stat { font-size: 12px; font-weight: 650; color: var(--todo-fs-stat-ink); font-variant-numeric: tabular-nums; }

/* ---- Floating Companion Mini Forest / Mini Library ---- */
.todo-float-forest {
  position: relative; width: 100%; height: 112px; overflow: hidden;
  background-size: cover; background-position: center bottom;
  background-image: var(--todo-forest-bg-cur);
}
.todo-float-tree { position: absolute; transform: translate(-50%, -100%); height: auto; pointer-events: none; }
.todo-float-forest-badge {
  position: absolute; left: 7px; top: 7px; z-index: 40; padding: 2px 7px; border-radius: 999px;
  font-size: 10px; font-weight: 650; background: var(--todo-forest-chip-bg); color: var(--todo-forest-chip-ink);
}
.todo-float-library { display: flex; flex-direction: column; }
.todo-float-shelf {
  display: flex; align-items: flex-end; height: 56px; padding: 6px 12px 0 8px; overflow: hidden;
  background: linear-gradient(180deg, var(--todo-lib-back-top) 0%, var(--todo-lib-back-bot) 100%);
  border-bottom: 6px solid var(--todo-lib-plank-mid);
}
.todo-float-book { display: block; width: auto; flex-shrink: 0; margin-right: -4px; }
.todo-float-lib-bar {
  display: flex; align-items: center; gap: 7px; padding: 6px 10px;
  background: linear-gradient(180deg, var(--todo-lib-desk-top) 0%, var(--todo-lib-desk-bot) 100%);
  font-size: 11px; font-weight: 650; color: var(--todo-lib-desk-ink);
}
.todo-float-bichon { width: 22px; height: 22px; border-radius: 50%; object-fit: cover; border: 1.5px solid var(--todo-lib-avatar-ring); }

/* ---- Settings Drawer Pickers ---- */
.todo-fun-picker-block, .todo-float-picker-block { display: flex; flex-direction: column; gap: 6px; padding-top: 6px; }
.todo-fun-picker-list {
  display: flex; flex-direction: column; gap: 4px; padding: 5px;
  border-radius: var(--dsw-radius-md); border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-2);
}
.todo-fun-picker-opt {
  display: grid; grid-template-columns: 28px minmax(0, 1fr) 16px; align-items: center; gap: 9px;
  padding: 7px 9px; border-radius: var(--dsw-radius-sm); border: 1px solid transparent;
  background: transparent; color: var(--dsw-alias-label-primary); cursor: pointer; text-align: left;
}
.todo-fun-picker-opt:hover { background: var(--dsw-alias-interactive-bg-hover); }
.todo-fun-picker-opt.is-selected {
  background: var(--dsw-alias-bg-layer-1); border-color: var(--dsw-alias-border-l2); box-shadow: var(--dsw-shadow-lv1);
}
.todo-fun-picker-icon {
  width: 28px; height: 28px; border-radius: 8px; display: grid; place-items: center;
  background: var(--todo-accent-tint); color: var(--todo-accent-ink);
}
.todo-fun-picker-icon.is-terra { background: var(--todo-terra-tint); color: var(--todo-terra-ink); }
.todo-fun-picker-icon.is-paper { background: var(--todo-paper-mat); color: var(--dsw-alias-label-primary); }
.todo-fun-picker-icon.is-muted { background: var(--dsw-alias-bg-layer-3); color: var(--dsw-alias-label-secondary); }
.todo-fun-picker-copy { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
.todo-fun-picker-copy strong { font-size: 12px; font-weight: 650; color: var(--dsw-alias-label-primary); }
.todo-fun-picker-copy span { font-size: 11px; color: var(--dsw-alias-label-secondary); line-height: 1.35; }
.todo-fun-picker-check { color: var(--todo-accent); }

.todo-float-seg {
  display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 4px;
  padding: 3px; border-radius: var(--dsw-radius-sm); background: var(--dsw-alias-bg-layer-2); border: 1px solid var(--dsw-alias-border-l1);
}
.todo-float-seg-btn {
  height: 30px; padding: 0 8px; border: 0; border-radius: 6px;
  background: transparent; color: var(--dsw-alias-label-secondary); font-size: 11.5px; cursor: pointer;
}
.todo-float-seg-btn.is-active {
  background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font-weight: 650; box-shadow: var(--dsw-shadow-lv1);
}
.todo-float-picker-hint { margin: 0; font-size: 11px; color: var(--dsw-alias-label-secondary); line-height: 1.45; }

/* ---- Global Floating Companion Pod (In-App PDF / Chat + PiP) ---- */
.todo-companion-float {
  position: fixed; right: 20px; bottom: 20px; z-index: 60;
  font-family: var(--dsw-font-family); color: var(--dsw-alias-label-primary);
}
.todo-companion-float.is-pip { position: static; width: 100%; max-width: 248px; }
.todo-float-pod {
  width: 240px; border-radius: var(--dsw-radius-lg);
  background: var(--dsw-alias-bg-layer-1); border: 1px solid var(--dsw-alias-border-l2);
  box-shadow: var(--dsw-shadow-lv3); overflow: hidden; display: flex; flex-direction: column;
}
.todo-companion-float.is-pip .todo-float-pod { width: 100%; }
.todo-float-bar {
  display: flex; align-items: center; justify-content: space-between; gap: 6px;
  padding: 6px 8px 6px 11px; background: var(--dsw-alias-bg-layer-2);
  border-bottom: 1px solid var(--dsw-alias-border-l1); cursor: grab; user-select: none;
}
.todo-float-title { font-size: 11.5px; font-weight: 650; color: var(--dsw-alias-label-secondary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.todo-float-btns { display: inline-flex; gap: 2px; flex: none; }
.todo-float-mini-btn {
  width: 22px; height: 22px; padding: 0; border: 0; border-radius: 6px;
  background: transparent; color: var(--dsw-alias-label-secondary); display: grid; place-items: center; cursor: pointer;
}
.todo-float-mini-btn:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.todo-float-art { width: 100%; aspect-ratio: 16 / 9.2; overflow: hidden; background: var(--dsw-alias-bg-layer-2); }
.todo-float-art img { width: 100%; height: 100%; object-fit: cover; display: block; }
.todo-float-rcp {
  display: flex; align-items: center; gap: 10px; padding: 10px 12px;
  background: var(--todo-paper-bg); color: var(--todo-paper-ink);
}
.todo-float-rcp-img { width: 68px; height: auto; display: block; mix-blend-mode: multiply; flex: none; }
.todo-float-rcp-info { display: flex; flex-direction: column; gap: 2px; min-width: 0; font-variant-numeric: tabular-nums; }
.todo-float-rcp-info strong { font-size: 11px; font-weight: 800; letter-spacing: 0.04em; color: var(--todo-paper-ink); }
.todo-float-rcp-info span { font-size: 11px; color: var(--todo-paper-sub); }
.todo-float-rcp-info b { font-size: 12.5px; font-weight: 800; color: var(--todo-terra-ink); }
.todo-float-badge {
  display: flex; align-items: center; gap: 10px; padding: 10px 12px;
  background: var(--todo-medal-tray);
}
.todo-float-badge-sprite {
  width: 56px; height: 56px; flex: none; display: block;
  background-size: 300% 300%; background-repeat: no-repeat;
}
.todo-float-badge-sprite.is-locked { filter: saturate(0.16) opacity(0.55); }
.todo-float-badge-copy { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.todo-float-badge-copy strong { font-size: 12px; font-weight: 700; color: var(--dsw-alias-label-primary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.todo-float-badge-copy span { font-size: 11px; color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; }

.todo-float-foot {
  padding: 8px 11px; display: flex; align-items: center; justify-content: space-between; gap: 8px;
  border-top: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1);
}
.todo-float-info-btn {
  flex: 1; min-width: 0; padding: 0; border: 0; background: transparent; text-align: left;
  display: flex; flex-direction: column; gap: 1px; cursor: pointer; font: inherit;
}
.todo-float-clock { font-size: 15px; font-weight: 750; font-variant-numeric: tabular-nums; color: var(--dsh-todo-accent-ink); line-height: 1.15; }
.todo-float-clock.is-warm { color: var(--todo-terra-ink); }
.todo-float-sub { font-size: 11px; color: var(--dsw-alias-label-secondary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.todo-float-play {
  width: 30px; height: 30px; border-radius: 9px; border: 0; flex: none; cursor: pointer;
  background: var(--dsh-todo-accent); color: var(--dsh-todo-on-accent); display: grid; place-items: center;
}
.todo-float-play.is-warm { background: var(--todo-terra); color: var(--todo-on-terra); }

.todo-float-pill {
  display: inline-flex; align-items: center; gap: 7px;
  padding: 5px 12px 5px 6px; border-radius: 999px;
  background: var(--dsw-alias-bg-layer-1); border: 1px solid var(--dsw-alias-border-l2);
  box-shadow: var(--dsw-shadow-lv3); cursor: pointer; font: inherit; color: var(--dsw-alias-label-primary);
}
.todo-float-pill-icon {
  width: 26px; height: 26px; border-radius: 50%; display: grid; place-items: center;
  background: color-mix(in oklab, var(--dsh-todo-accent) 16%, transparent); color: var(--dsh-todo-accent-ink);
}
.todo-float-pill-icon.is-warm { background: var(--todo-terra-tint); color: var(--todo-terra-ink); }
.todo-float-pill-clock { font-size: 12px; font-weight: 700; font-variant-numeric: tabular-nums; }
.todo-float-pill-name { font-size: 11px; color: var(--dsw-alias-label-secondary); }

.todo-float-pod.is-pinned {
  border-color: var(--dsh-todo-accent);
  box-shadow: var(--dsw-shadow-lv3), 0 0 0 3px color-mix(in oklab, var(--dsh-todo-accent) 16%, transparent);
}
.todo-float-clock.is-scholar { color: var(--todo-scholar-ink); }
.todo-float-play.is-scholar { background: var(--todo-scholar); color: var(--todo-on-scholar); }
.todo-float-pill-icon.is-scholar { background: var(--todo-scholar-tint); color: var(--todo-scholar-ink); }

/* ---- Global Instant Hover Tooltip (#dsh-todo-tooltip) ---- */
.todo-tooltip {
  position: fixed; z-index: 10005; pointer-events: none;
  max-width: 280px; padding: 6px 10px; border-radius: 8px;
  background: var(--todo-tip-bg); color: var(--todo-tip-ink);
  border: 1px solid var(--todo-tip-border); box-shadow: var(--dsw-shadow-lv3);
  font-family: var(--dsw-font-family); font-size: 11.5px; font-weight: 520; line-height: 1.35;
  display: inline-flex; align-items: center; gap: 6px;
  opacity: 0; transform: scale(0.97) translateY(2px);
  transform-origin: bottom center;
  transition: opacity 130ms cubic-bezier(0.23, 1, 0.32, 1), transform 130ms cubic-bezier(0.23, 1, 0.32, 1);
}
.todo-tooltip[hidden] { display: none; }
.todo-tooltip[data-place="bottom"] { transform-origin: top center; transform: scale(0.97) translateY(-2px); }
.todo-tooltip[data-open="1"] { opacity: 1; transform: scale(1) translateY(0); }
.todo-tooltip[data-instant="1"] { transition-duration: 0ms; }
.todo-tooltip-text { word-break: break-word; }
.todo-tooltip-kbd {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 10px; font-weight: 650; padding: 1px 5px; border-radius: 4px;
  background: var(--todo-tip-kbd); color: var(--todo-tip-ink); flex: none;
}
.todo-tooltip::after {
  content: ""; position: absolute; width: 7px; height: 7px;
  background: var(--todo-tip-bg);
  border-right: 1px solid var(--todo-tip-border); border-bottom: 1px solid var(--todo-tip-border);
  transform: rotate(45deg); bottom: -4.5px; left: var(--todo-caret-x, 50%); margin-left: -3.5px;
}
.todo-tooltip[data-place="bottom"]::after {
  bottom: auto; top: -4.5px; transform: rotate(225deg);
}

@media (max-width: 860px) {
  .todo-evo-modal-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .todo-pom { grid-template-columns: minmax(0, 1fr); gap: 14px; }
  .todo-pom-main { padding: 16px 14px; }
  .todo-pom-clock { width: 192px; height: 192px; }
  .todo-pom-time { font-size: 36px; }
  .todo-harvest-top { gap: 12px; align-items: flex-start; }
  .todo-goal-ring, .todo-goal-ring svg { width: 72px; height: 72px; }
  .todo-harvest-time { font-size: 21px; }
  .todo-stamp { width: 21px; height: 21px; }
  .todo-harvest-foot { grid-template-columns: minmax(0, 1fr); gap: 10px; }
  .todo-streak-block { border-right: 0; padding: 0 0 10px; border-bottom: 1px solid var(--dsw-alias-border-l1); }
  .todo-pom-bento { grid-template-columns: minmax(0, 1fr); }
  .todo-heatmap-grid { grid-template-columns: repeat(12, minmax(0, 1fr)); justify-content: stretch; }
  .todo-alloc-body { grid-template-columns: minmax(0, 1fr); gap: 14px; }
  .todo-donut-col { padding-right: 0; padding-bottom: 12px; border-right: 0; border-bottom: 1px solid var(--dsw-alias-border-l1); }
  .todo-donut-legend { flex-direction: row; flex-wrap: wrap; justify-content: center; gap: 6px 10px; }
  .todo-legend-row { width: auto; background: var(--dsw-alias-bg-layer-2); padding: 3px 8px; }
  .todo-dist-pips { display: none; }
  .todo-pom-log li.todo-timeline-item { grid-template-columns: 84px minmax(0, 1fr) auto; gap: 8px; }
}
`;

    function ensureStyles() {
      const existing = document.getElementById(`${NS}-style`);
      if (existing) {
        existing.textContent = CSS;
        return () => {
          const tag = document.getElementById(`${NS}-style`);
          if (tag) tag.remove();
        };
      }
      const tag = document.createElement("style");
      tag.id = `${NS}-style`;
      tag.textContent = CSS;
      document.head.append(tag);
      return () => {
        const current = document.getElementById(`${NS}-style`);
        if (current) current.remove();
      };
    }

    /* ============================ 注册 ============================ */

    const __preview = {
      TodoPage,
      parseQuickAdd,
      pomodoroReducer,
      DICT,
      PANEL_ID,
      API,
      localDate,
      formatDue,
      // 以下为测试与预览额外暴露的纯函数，不影响宿主契约。
      createPomodoroEngine,
      STORAGE_KEY,
      normalizePomodoro,
      freshPomodoro,
      modeMinutes,
      roundMinutesOf,
      taskFocusMinutes,
      pomodoroRemaining,
      deriveView,
      computeStats,
      computeMastery,
      buildHeatmap,
      computeFocusRhythm,
      computeProjectShare,
      computeTaskDistribution,
      computeBubbleLayout,
      layoutBubbleLabel,
      bubbleTextWidth,
      bubbleChordWidth,
      FOREST_GROVE_CAPACITY,
      buildForestModel,
      buildLibraryModel,
      computeVisibleShelfRange,
      buildForestMacroModel,
      buildLibraryMacroModel,
      filterForestByRegion,
      buildWingLibraryModel,
      shouldShowCompanionFloat,
      toggleCompanionPopout,
      isCompanionPopoutOpen,
      createGlobalCompanionMount,
      createGlobalTooltipMount,
      FUN_WIDGETS,
      COMPANION_FLOATS,
      formatClock,
      sortTasks,
      activeLocale,
      setPreviewLocale: (locale) => {
        previewLocale = locale === "zh" || locale === "en" ? locale : null;
      },
      /* 预览页与渲染冒烟测试用的内部件；不属于宿主契约，不保证稳定。 */
      __internal: {
        dataStore,
        pomodoroEngine,
        TaskRow,
        TaskList,
        QuickAdd,
        TaskDetail,
        CalendarView,
        PomodoroView,
        ThemePicker,
        THEMES,
        resolveThemeId,
        Sidebar,
        TopBar,
        ToastView,
        PomodoroFooterTimer,
        deriveView: (options) => deriveView(options),
        computeStats,
        childrenOf,
        sortTasks,
        DEFAULT_SETTINGS,
      },
    };

    function apply(ctx) {
      clientCtx = ctx;
      const demo = typeof window !== "undefined" ? window.__dshTodoPreview : undefined;
      if (demo && (demo.locale === "zh" || demo.locale === "en")) previewLocale = demo.locale;

      ctx.effect(() => ensureStyles(), `${NS}: styles`);
      ctx.effect(() => installShortcuts(ctx), `${NS}: shortcuts`);

      localeApi = ctx.locale || null;
      if (localeApi) {
        if (typeof localeApi.register === "function") {
          ctx.effect(() => localeApi.register(NS, DICT), `${NS}: dictionaries`);
        }
        if (typeof localeApi.bind === "function") {
          try {
            boundTranslate = localeApi.bind(NS);
          } catch {
            boundTranslate = null;
          }
        }
      }

      ctx.effect(() => {
        const releasePomodoro = pomodoroEngine.retain();
        return () => {
          releasePomodoro();
          dataStore.dispose();
        };
      }, `${NS}: pomodoro engine`);

      ctx.effect(() => createGlobalCompanionMount(), `${NS}: companion float`);
      ctx.effect(() => createGlobalTooltipMount(), `${NS}: tooltips`);

      ctx.slots.inject("sidebar.panellist", () =>
        ctx.slots.register(
          {
            name: "sidebar.panellist",
            id: PANEL_ID,
            order: 22,
            label: () => t("panel.title"),
          },
          // 宿主会传 size（展开侧栏 16 / 收起图标轨 18）与 active，原样转发
          (props) => h(PanelIcon, props || {}),
        ),
      );

      ctx.slots.inject("main", () =>
        ctx.slots.register(
          {
            name: "main",
            key: PANEL_ID,
          },
          () => h(TodoPage, {}),
        ),
      );

      ctx.slots.inject("sidebar.footer.action", () =>
        ctx.slots.register(
          {
            name: "sidebar.footer.action",
            id: "dsh-todo-pomodoro",
            order: 0,
          },
          // 宿主只透传 { wide }：展开栏渲染状态条，收起栏渲染图标环
          (props) => h(PomodoroFooterTimer, props || {}),
        ),
      );
    }

    if (typeof window !== "undefined") window.__preview = __preview;

    return { inject: ["slots", "locale"], apply, __preview };
  },
});
