# TESTING — 测试与门禁

| 字段 | 值 |
| --- | --- |
| 文档编号 | PALLY-TESTING |
| 状态 | 生效 |
| 负责 | 测试分层、本地快速反馈、CI 门禁、人工验收口径 |
| 不负责 | 需求与退出标准（`PRD.md` / `ROADMAP.md`）、逐端点契约（`API_SPEC.md`） |
| 上游 | `PRD.md` §8、§10；`ARCHITECTURE.md` |
| 下游 | `.circleci/config.yml`、`docs/ACCEPTANCE-RUNBOOK.md` |

---

## 1. 分层

| 层 | 内容 | 落点 |
| --- | --- | --- |
| 存储 / 状态机 | SQLite 迁移、任务状态转移、事件 seq、幂等记账 | `apps/backend/internal/store` |
| 策略 / 审批 / 闸门 | R0–R3、参数哈希、过期、in-flight 等待、`BeforeToolCall` | `apps/backend/internal/{policy,approval,gate}` |
| 工具 / 运行时 | 文件工具、bash、Kit、健康 / 定位 / 消费、MCP 适配 | `apps/backend/internal/tools`、`mcpruntime` |
| 契约 / 端到端 | `/api/*` 端点、任务闭环、A2UI 流、设备 / 联邦 / Relay | `apps/backend` 测试与终端冒烟 |
| UI | 宿主构建、TSX 类型检查、桥快照与命令 | `apps/host` |

本项目不引入单元测试与端到端测试框架作为交付门禁；验证主线是**本地快速反馈 + CI 全量门禁 + 纯终端实测**。

---

## 2. 本地快速反馈

提交前只跑一条：

```bash
cd apps/backend && go test ./...
```

改动 UI 时另跑：

```bash
cd apps/host && go build ./... && go tool nsgo check .
```

---

## 3. CI 全量门禁

`.circleci/config.yml` 在 macOS 执行环境顺序执行：

1. Go 后端：`gofmt` / `go vet` / `go test ./...`
2. 终端 CLI 冒烟：离线跑一次 `run` 与 `task list`
3. 生产 UI 宿主：`go build` + `nsgo check`
4. 中转层：Bun 类型检查 + 本机冒烟

红绿以 CI 为准；本地不重复跑整串。

---

## 4. 纯终端实测

```bash
cd apps/backend
PALLY_OFFLINE=1 go run ./cmd/pally run "帮我把这周的日程整理一下"
go run ./cmd/pally task list
go run ./cmd/pally audit
go run ./cmd/pally policy test fs.read /tmp/a.txt
```

离线档用 `faux` provider，不联网、不需要 Key，就能验证状态机、策略、审批、工具与审计闭环。

---

## 5. 人工验收

窗口观感、真机安全能力、签名下发、设备配对与支付联调等仍按 `docs/ACCEPTANCE-RUNBOOK.md` 人工执行；未实测的性能 / 成本 / 并发不写成承诺值。
