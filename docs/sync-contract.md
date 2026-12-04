# 云端同步契约 v1

本文是 [现有本机数据契约](./contract.md) 的跨端扩展。账号的任务、项目、专注会话与共享设置以 Worker/D1 为权威状态；iPhone 用 Apple 登录建立账号，dsh 插件由手机批准后成为已授权设备，两端维护本机副本。所有接口走 HTTPS，响应 `Cache-Control: no-store`。

## 数据归属与限制

沿用本机 `State.version = 2` 的 Task、Project、PomodoroSession、Settings 字段、校验规则和上限：任务 5000、项目 100、会话 10000。账号数据包括 `tasks`、`projects`、`sessions`，以及共享设置 `focusMinutes`、`shortBreakMinutes`、`longBreakMinutes`、`longBreakEvery`、`autoStartNext`、`dailyGoal`、`funWidget`。设备设置包括 `sound`、`completeSound`、`tickSound`、`theme`、`companionFloat` 和窗口位置；这些保留在本机。读取旧 `state.json` 时保留所有已有设置选择，只把共享字段导入账号。

服务器在每个账号内维护从 0 开始递增的整数 `revision`。每次成功改变账号状态的操作分配一个新修订号；字段级修订号用于判断并发编辑。服务端时间使用 UTC 毫秒时间戳。任务的 `due.date` 是无时区日历日期 `YYYY-MM-DD`，`due.time` 是当地墙上时间；账号有 IANA `timeZone`，用于“今天”和重复任务的下一次日期。修改账号时区只影响未来的日期计算，不重写历史会话。

Task、Project、Session 的 `id` 仍是 6–64 位 `[A-Za-z0-9_-]`。手机和插件创建实体时生成 UUID；完成重复任务时由服务器生成下一实例及子任务 ID。`PomodoroSession.id` 由发起设备生成并随离线操作保存；服务端以 `(accountId, sessionId)` 唯一约束去重。服务端接受旧本机文件中的 ID，导入冲突由预览显示。

## 账号与会话

原生 iPhone 用系统“通过 Apple 登录”。Worker 验证 Apple identity token 的签名、issuer、audience、expiry 与请求 nonce，然后按 `sub` 找到或建立服务端账号。插件申请 6 位配对码，手机登录后输入并批准，插件再换取自己的设备凭证。客户端从不自行指定授权账号。

登录成功返回 30 分钟访问凭证和可轮换的设备续期凭证。数据库只保存凭证哈希、设备 ID、有效期及撤销时间；iPhone 与 macOS 插件分别把凭证放 Keychain。所有业务请求从已验证凭证取得 `accountId`。撤销设备后访问和续期立即失效；旧续期凭证复用会撤销该设备。账号删除清除账号数据、操作记录及凭证。

## 同步接口

所有请求和响应使用 JSON。服务器对单次写入大小、操作数量和字段长度执行与本机契约一致的限制。接口版本前缀 `/v1`。

| 方法 | 路径 | 用途 |
| --- | --- | --- |
| `POST` | `/v1/auth/nonce` | 签发一次性 Apple 登录 nonce。 |
| `POST` | `/v1/auth/apple` | iPhone 提交 Apple identity token、nonce 与设备名称，取得设备凭证。 |
| `POST` | `/v1/auth/device` | 电脑申请配对码，返回 6 位 `userCode` 与高熵 `deviceCode`。 |
| `POST` | `/v1/auth/device/lookup` | 手机用 6 位码预览申请设备名称和过期时间。 |
| `POST` | `/v1/auth/device/approve` | 已登录手机批准 6 位码。 |
| `POST` | `/v1/auth/device/reject` | 已登录手机拒绝申请，配对码立即失效。 |
| `POST` | `/v1/auth/token` | 电脑用 `deviceCode` 换取设备凭证。 |
| `POST` | `/v1/auth/refresh` | 轮换续期凭证。 |
| `GET` | `/v1/snapshot` | 返回 `{ revision, state, timer, serverNow }`；`state` 只含账号字段。 |
| `GET` | `/v1/changes?after=<revision>&limit=<n>` | 返回按修订号升序的变更及 `nextRevision`、`hasMore`；客户端逐页拉至最新。 |
| `POST` | `/v1/operations` | 提交有序操作数组；按数组顺序返回每个操作的结果。 |
| `POST` | `/v1/import/preview` | 校验本机数据包，返回两端数量、重复 ID 与字段冲突；不写账号数据。 |
| `POST` | `/v1/import/commit` | 带预览令牌、预览时修订号和所选模式提交；修订号已变化时重新预览。 |
| `GET` | `/v1/export` | 导出账号任务、项目、会话与共享设置。 |
| `DELETE` | `/v1/devices/{deviceId}` | 撤销该设备。 |
| `DELETE` | `/v1/account` | 二次确认后删除账号数据和会话。 |

客户端先持久化操作日志，再修改本机副本；发送后才把操作标为已确认。每条操作包含 `opId`（UUID）、`deviceId`、`baseRevision`、`kind`、`entityId`、`payload`。`opId` 在同一账号内唯一，重试相同操作返回首次结果，不再次分配修订号；同一 `opId` 携带不同请求体返回 `op-id-reused`。同一设备按日志顺序发送；失败操作后面的操作留在队列，避免乱序。服务端在一笔事务中完成校验、业务写入、修订号更新、字段修订号、变更日志和幂等结果写入。

操作种类：`task.create`、`task.patch`、`task.complete`、`task.restore`、`task.delete`、`task.move`、`project.create`、`project.patch`、`project.delete`、`session.record`、`settings.patch`、`timer.set`。创建使用客户端 ID；`patch` 的 `payload.fields` 只含要修改的字段；完成重复任务由服务端执行现有 `advanceDate` 规则并在同笔事务创建下一实例。`task.complete` 对已完成的同一实例返回已有完成状态，不创建第二个下一实例。`task.delete` 连同子任务写墓碑；旧客户端对墓碑实体的更新返回 `deleted`，不能复活。恢复须提交原任务与子任务数据并验证墓碑修订号。

### 字段冲突

服务端对 `patch` 中每个字段比较其最后修订号与 `baseRevision`。最后修订号不大于基准则应用；不同字段的并发更改自动合并；同一字段已在基准后改动则返回 `conflict`，附 `field`、`localValue`、`remoteValue`、`remoteRevision`，原操作不写入。用户选择本机值时，以当前修订号提交新的 `patch`；选择云端值时丢弃本机该字段操作并拉取云端。冲突未解决前该实体后续本机操作留队列。删除、项目归属变化和父子关系变化与依赖它们的编辑按整实体冲突处理。

成功结果为 `{ opId, status: "applied", revision, result }`；重复为 `{ opId, status: "duplicate", revision, result }`；冲突为 `{ opId, status: "conflict", conflicts: [...] }`。权限失败返回 401/403，账号或实体不存在返回 404，格式错误返回 400，状态冲突返回 409。任何失败均不清除客户端待发送操作，除非用户明确选择云端值或删除本机草稿。

## 活动计时器与会话

每个账号最多有一个云端活动计时器，包含 `timerId`、`mode`（`idle`/`focus`/`shortBreak`/`longBreak`）、`status`（`running`/`paused`/`stopped`）、`taskId`、`round`、`durationMs`、`startedAt`、`endsAt`、`remainingMs`、`revision`。运行中以 `endsAt` 推算剩余时间；暂停时保存 `remainingMs`。`timer.set` 携带已知计时器修订号，只有匹配当前修订号才更新，因而两端不会悄悄覆盖。新开始的计时器由发起设备生成 `timerId`。

离线时本机按绝对时间继续计时并记录会话；回连时先上传会话，按 `sessionId` 去重，再提交计时器变化。若云端已由另一设备开始不同计时器，客户端展示两段时间和设备名称，让用户选择保留哪个活动计时器；已发生的会话均保留。计时完成和跳过各自只提交一次会话。中断会话 `completed=false`，`actualMinutes` 按原契约计入时长而不计入番茄个数。

## 首次导入

插件首次配对前对 `state.json` 创建权限受限备份，并保存源文件校验值。导入数据包含项目、任务、会话和共享设置。云端为空时预览仍显示本机数量，再由用户确认上传；云端非空时提供“合并”和“采用云端”两种模式。合并按实体 ID 去重，字段差异进入逐项冲突列表；预览报告导入后数量和超限情况。采用云端只替换当前本机工作副本，备份保留供回退。导入提交携带预览时云端修订号；期间云端变化时返回 `preview-stale`，重新预览。相同 `previewToken` 与数据包的提交幂等；进程或网络中断后重复提交不会覆盖已完成导入。

当前 Worker 的预览请求为 `{state}`，返回两端与合并后的数量、冲突、`revision` 和 10 分钟有效的 `previewToken`。提交请求为 `{state,previewToken,mode}`；`mode` 为 `merge` 或 `adopt-cloud`。相同提交在 30 天内返回原修订号。`merge` 遇到字段冲突时返回 `import-conflicts`，待客户端提供逐项选择；提交期间修订号变化返回 `preview-stale`。导入成功写入一条 `{reset:true}` 变更，拉取端收到后读取完整快照。当前接口单次请求限 12 MB；更大的合法数据包需要分块传输，客户端不得截断导入数据。

iPhone 首次登录直接读取快照；新账号从空数据开始。手机没有从电脑扫描、连接或导入的界面。

## 必须固定的案例

1. 两设备从修订号 8 离线各建一个不同 ID 的任务，回连后两任务都存在。
2. 两设备在修订号 8 分别修改同一任务的 `title` 和 `note`，两个补丁自动合并；都修改 `title` 时第二个收到两端标题并等待选择。
3. 两设备同时完成一条每周重复任务，只产生一个下一实例及一组子任务；两次不同 `opId` 的完成结果均指向该实例。
4. 同一 `sessionId` 和 `opId` 重传不增加任务番茄数；不同 `opId` 重传同一 `sessionId` 也只保留一次会话。
5. 设备 A 删除任务后，设备 B 的旧编辑返回 `deleted`；任务不会因增量拉取或旧快照恢复。
6. 账号时区从 `Asia/Shanghai` 改为 `America/Los_Angeles` 后，旧会话的 `startedAt` 不变；下一次重复任务按操作时账号时区计算。
7. 一台设备离线开始专注时，另一台也开始计时；回连保留两条已发生会话，并要求选择当前活动计时器。
