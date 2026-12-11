# DEPLOYMENT — 构建、运行与打包

| 字段 | 值 |
| --- | --- |
| 文档编号 | PALLY-DEPLOYMENT |
| 状态 | 生效 |
| 负责 | 开发运行、打包、升级与机器前置 |
| 不负责 | 需求（`PRD.md`）；选型（`TECH_STACK.md`） |
| 上游 | `TECH_STACK.md`；ADR-0048 |
| 下游 | `ROADMAP.md` |

## 1. 前置

- Go 工具链（版本以 `apps/ui/go.mod` 声明为准）。
- 本机 Agent（至少其一）：`opencode`（自带 `acp`），或 `pi` + `pi-acp` 在 PATH。

## 2. 命令

```bash
cd apps/ui
go tool mygo dev        # 开发运行
go tool mygo vet .      # 静态检查
CGO_ENABLED=0 go test ./...
go tool mygo build      # 打包（产物目录见 mygo.json 的 out）
```

## 3. 升级

MyGo 升级先读锁定版本源码并跑 `go tool mygo migrate-ui .` 预览；ACP SDK 升级看其 MIGRATION 文档。无云端部署面。
