# TECH_STACK — 各端技术选型

| 字段 | 值 |
| --- | --- |
| 文档编号 | PALLY-TECH-STACK |
| 状态 | 生效 |
| 负责 | 每一端用什么技术写：语言、框架、库、产物、版本锁定点 |
| 不负责 | 结构关系（`ARCHITECTURE.md`）、选型理由（`docs/adr/`）、构建步骤（`DEPLOYMENT.md`） |
| 上游 | `PRD.md` §11；ADR-0002、ADR-0003、ADR-0050 |
| 下游 | `AGENT_RUNTIME.md`（已随 Rust 后端删除）、`DEPLOYMENT.md`、`ROADMAP.md` |

---

## 0. 总表

| 端 | 目录 | 语言 | 关键依赖 | 产物 |
| --- | --- | --- | --- | --- |
| 后端 / 运行时 | `apps/backend` | Go 1.27 | `github.com/MichaelKinsy/PiG` v0.9.0、`net/http` | `pally` 服务 + `cmd/pally` CLI |
| 生产 UI 宿主 | `apps/host` | Go + TSX | `github.com/nsgo-dev/nsgo` v0.4.0 | 原生宿主二进制 |
| 组件画廊 | `apps/gallery` | Go + TSX | 同上 | 开发用二进制 |
| 中转层 | `apps/server` | TypeScript | Hono + Workers + Durable Objects | Worker |
| 共享 UI | `shared/ui` | TSX | 宿主元素与模块 API；禁 react/react-dom | TSX 真源 |
| 组件库 | `shared/components` | TSX | Kit 组件与图标 | 源码直接 import |

---

## 1. 后端（`apps/backend`）

| 项 | 选型 |
| --- | --- |
| Agent 运行时 | `github.com/MichaelKinsy/PiG` v0.9.0（精确锁定）：`coding` 包内嵌 |
| 传输 | `net/http` + JSON；对话与 A2UI 走 SSE |
| 契约 | `/api/*`，与已删除的旧 `/v1/*` 不兼容 |
| 鉴权 | `x-pally-token`；`<data_dir>/ipc.json`（0600） |
| 存储 | `modernc.org/sqlite`（纯 Go 无 cgo），迁移只向前追加 |
| 策略 / 审批 | `internal/policy` / `internal/approval`；放行执行点在 PiG `BeforeToolCall` |
| 工具 | PiG 文件工具 + Pally bash / Kit / 健康 / 定位 / 消费；全部穿闸门与幂等记账 |
| MCP | `github.com/modelcontextprotocol/go-sdk` v1.8.0（官方 SDK），stdio / Streamable HTTP |
| 定时 | `github.com/robfig/cron/v3` v3.0.1 |
| Relay / E2E | `github.com/gorilla/websocket`；HKDF-SHA256 + AES-256-GCM |
| 第三方邮箱 | `github.com/emersion/go-imap` + `github.com/emersion/go-sasl`；OAuth 设备码 + IMAP 真读 |
| CLI | `github.com/spf13/cobra`；子命令与后端共用业务服务 |

---

## 2. 生产 UI 宿主（`apps/host`）

Go 宿主用 `github.com/nsgo-dev/nsgo` 跑 TSX，注册 `PallyBridge` 原生组件。TSX 真源在 `shared/ui`，宿主内嵌自己的一份拷贝用于构建。桥只读 `ipc.json` 并轮询 `/api/*`，模块不直连 loopback。

---

## 3. 中转层（`apps/server`）

TypeScript + Hono + Cloudflare Workers；D1 承载账户 / 设备 / 权益，Durable Objects 转发加密帧。支付走 Dodo 托管收银台，后端不碰动钱端点。

---

## 4. 校验

```bash
cd apps/backend && go vet ./... && go test ./...
cd ../host && go build ./... && go tool nsgo check .
cd ../server && bun run check
```
