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
| 业务层 / 本地 CLI | `apps/cli` | Go 1.27 | `github.com/MichaelKinsy/PiG` v0.9.0、`net/http`、公开门面 `app/` | `pally` 服务 + `cmd/pally` 入口 |
| 桌面 UI 壳 | `apps/ui` | Go | `github.com/egoist/mygo` v1.0.0-beta.6 | 单二进制 + 打包应用 |
| 组件画廊 | `apps/gallery` | Go + TSX | 同上 | 开发用二进制 |
| 中转层 | `apps/server` | TypeScript | Hono + Workers + Durable Objects | Worker |
| 共享 UI | `shared/ui` | TSX | 迁移期源码，不进生产包 | 保留源码 |
| 组件库 | `shared/components` | TSX | 迁移期源码，不进生产包 | 保留源码 |

---

## 1. 本地 CLI（`apps/cli`）

| 项 | 选型 |
| --- | --- |
| Agent 运行时 | `github.com/MichaelKinsy/PiG` v0.9.0（精确锁定）：`coding` 包内嵌 |
| 传输 | `net/http` + JSON；对话与 A2UI 走 SSE |
| 契约 | `/api/*`，与已删除的旧 `/api/*` 不兼容 |
| 鉴权 | `x-pally-token`；`<data_dir>/ipc.json`（0600） |
| 存储 | `modernc.org/sqlite`（纯 Go 无 cgo），迁移只向前追加；ID 用 `github.com/google/uuid` v7 |
| 密钥 | `github.com/zalando/go-keyring`；Keychain / Credential Manager / Secret Service 统一封装 |
| 策略 / 审批 | `internal/policy` / `internal/approval`；放行执行点在 PiG `BeforeToolCall` |
| 工具 | PiG 文件工具 + Pally bash / Kit / 健康 / 定位 / 消费；全部穿闸门与幂等记账 |
| MCP | `github.com/modelcontextprotocol/go-sdk` v1.8.0（官方 SDK），stdio / Streamable HTTP |
| 定时 | `github.com/robfig/cron/v3` v3.0.1 |
| Relay / E2E | `github.com/gorilla/websocket`；HKDF-SHA256 + AES-256-GCM；重连用 `github.com/cenkalti/backoff/v5` |
| 第三方邮箱 | `github.com/emersion/go-imap` + `github.com/emersion/go-sasl`；OAuth 设备码 + IMAP 真读 |
| IM 收发 | Telegram `github.com/go-telegram/bot`，Slack `github.com/slack-go/slack`（用户态 Web API + Bot Socket Mode），飞书/Lark `github.com/larksuite/oapi-sdk-go/v3`，钉钉 `github.com/open-dingtalk/dingtalk-stream-sdk-go`，微信 `github.com/go-sdk/weclawbot` |
| 配置导入 | `github.com/tailscale/hujson` 解析 JSONC（注释与尾逗号） |
| CLI | `github.com/spf13/cobra`；子命令与后端共用业务服务 |

---

## 2. 桌面 UI 壳（`apps/ui`）

[MyGo](https://mygo.run/) v1.0.0-beta.6 的原生 `ui` 包绘制全部控件：单窗口三栏，
会话侧栏、消息与线程、Agent 协作面板。状态由信号承载，后台调用经窗口上下文回投主线程。
业务在同进程经 `pally/cli/app` 门面调用，没有 webview、TSX 构建链、宿主桥与回环 API。

```bash
go tool mygo dev     # 开发
go tool mygo build   # 打包应用与 dmg
```

## 3. 中转层（`apps/server`）

TypeScript + Hono + Cloudflare Workers；D1 承载账户 / 设备 / 权益，Durable Objects 转发加密帧。支付走 Dodo 托管收银台，CLI 不碰动钱端点。

---

## 4. 校验

```bash
cd apps/cli && go vet ./... && go test ./...
cd ../ui && go build ./...
cd ../server && bun run check
```
