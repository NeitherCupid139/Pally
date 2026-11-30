# ACCEPTANCE-RUNBOOK — 人工验收手册

| 字段 | 值 |
| --- | --- |
| 文档编号 | PALLY-ACCEPTANCE |
| 状态 | 生效 |
| 负责 | 无法自动化的真机 / 签名 / 原生能力验收步骤 |
| 不负责 | 自动化测试与门禁（`docs/TESTING.md`） |
| 上游 | `PRD.md`、`docs/MATRIX.md` |
| 下游 | 验收结论回填 `docs/MATRIX.md` |

---

## 1. 前置

```bash
cd apps/backend && go test ./...
cd ../host && go build ./... && go tool nsgo check .
```

CI 通过是前置，不替代下面的真机验收。

---

## 2. 必做项

| 项 | 步骤 | 通过标准 |
| --- | --- | --- |
| 离线闭环 | `PALLY_OFFLINE=1 go run ./cmd/pally run "整理日程"` | 无 Key / 无网络能跑完并能在 `audit` 看到事件链 |
| 审批闸门 | 让任务触发 R2 / R3 工具 | 停在 `waiting_approval`；参数变更或过期后拒绝执行 |
| 宿主桥 | 启动后端 + `apps/host`，建任务、发消息、审批 | 快照更新、命令生效、无浏览器直连 loopback |
| 设备配对 | 在宿主原生配对界面扫码绑定 | 设备列表出现且撤销即时生效 |
| 通知与权限 | macOS / iOS 真机触发通知与定位授权 | 系统弹框由宿主触发；拒绝后不重复弹框 |
| 第三方邮箱 | Gmail / Outlook 设备码或 IMAP 登录 | 真读收件箱摘要才算连接成功；凭据只在 Keychain |
| 中转回退 | 断开 server / Relay | 本地闭环不降级；恢复后加密帧续传 |

---

## 3. 记录

结论只写「通过 / 已知差异 / 不支持 / 未验」，回填 `docs/MATRIX.md`。未实测的性能、并发、成本不写成承诺值。
