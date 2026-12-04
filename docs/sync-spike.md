# 云端同步技术验证

| 项目 | 当前结果 | 证据与后续 |
| --- | --- | --- |
| A1 Apple 登录 | 真机确认后仍停在登录页，待定位 | `com.polunzh.dshtodo` 已由团队 `7P67HW438Q` 签名，描述文件包含 Sign in with Apple。Apple 系统确认框正常弹出；原构建会在重新申请 nonce 时清掉错误提示。已安装保留错误码的诊断构建，等待真机重试结果。 |
| A2 设备配对 | 服务端与本机路径通过 | 6 位码有效 10 分钟，手机预览并批准或拒绝，电脑用高熵设备码换凭证；续期复用撤销设备。Wrangler D1 测试覆盖配对与撤销。macOS `security` CLI 已用临时凭证验证 stdin 写入和读取；插件只把凭证放 Keychain。 |
| A3 D1 并发 | 通过 | 每账号 `(account_id, revision)` 唯一约束争用，`db.batch()` 原子写入实体、字段修订、幂等结果与变更日志；两个并发创建测试均保留。 |
| A4 实时活动 | 待真机验证 | 当前 iPhone 应用尚未加入 ActivityKit。 |
| A5 试用发布 | 待准备 | 需要隐私政策、应用内删除账号、App Store Connect 记录及 TestFlight 构建。 |

Worker 已部署到 `https://dsh-todo-cloud.polunzh.workers.dev`，当前版本 `af729c31-74c6-43d2-a7c6-5980662b08f1`，远端 D1 已应用 `0001`–`0005` 迁移。迁移前已获取 D1 Time Travel 书签；Wrangler 迁移命令会自动创建备份。线上健康检查返回 200，未授权导入预览返回 401。完整双端同步与 TestFlight 尚未验收。
