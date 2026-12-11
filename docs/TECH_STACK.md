# TECH_STACK — 各端技术选型

| 字段 | 值 |
| --- | --- |
| 文档编号 | PALLY-TECH-STACK |
| 状态 | 生效 |
| 负责 | 每一端到底用什么技术写：语言、框架、库、产物、版本锁定点 |
| 不负责 | 结构关系（`ARCHITECTURE.md`）；选型理由（`docs/adr/`）；构建与部署步骤（`DEPLOYMENT.md`） |
| 上游 | `PRD.md`；ADR-0048 |
| 下游 | `AGENT_RUNTIME.md`（运行时落地）、`DEPLOYMENT.md`（构建与部署）、`ROADMAP.md` |

> 本文只列事实（语言、框架、库、产物）。

---

## 0. 总表

| 端 | 目录 | 语言 | 关键依赖 | 产物 |
| --- | --- | --- | --- | --- |
| 桌面应用 | `apps/ui` | Go | `github.com/egoist/mygo`（原生 UI、零 cgo）+ `github.com/coder/acp-go-sdk` | MyGo 应用包（`go tool mygo build`） |
| 本机 Agent（外部） | pi / opencode | — | pi 经 `pi-acp` 适配器；opencode 自带 `acp` 子命令 | 本机进程，不进产物 |

---

## 1. 桌面应用（`apps/ui`）

**语言**：Go（`go.mod` 声明版本，以工具链实测为准）

**框架**：[MyGo](https://mygo.run/zh/docs/cli) `v1.0.0-beta.10`——`github.com/egoist/mygo` 的 `ui`（信号、视图运行一次、元素树）与 `style`（属性即样式）；CLI 由 `go.mod` 的 `tool` 指令锁定（`github.com/egoist/mygo/cmd/mygo`），`go tool mygo dev` / `mygo build` 使用锁定版本。

**ACP 客户端**：`github.com/coder/acp-go-sdk v0.20.0`——`NewClientSideConnection`、`Initialize`、`NewSession`、`Prompt`、`Cancel`；schema 版本与 SDK 版本相互独立。

**Markdown 流式渲染**：`github.com/egoist/mygo/ui/markdown` 的 `Stream(text, done, opts)`。

**产物**：`go tool mygo build` 打包为平台应用（macOS 应用包 / 磁盘镜像等），目录见 `mygo.json` 的 `out`。

---

## 2. 本机 Agent（外部依赖，不进仓）

| Agent | 接入方式 | 前置 |
| --- | --- | --- |
| pi | `pi-acp` 适配器（stdio ACP ↔ pi `--mode rpc` 桥） | pi 在 PATH 且 `pi-acp` 在 PATH |
| opencode | 自带 `opencode acp` 子命令 | opencode 在 PATH |

两者均不在本仓构建、不进 `go.mod`；版本以本机实测为准。

---

## 3. 工具链与版本锁定

| 工具 | 锁定点 |
| --- | --- |
| MyGo CLI | `apps/ui/go.mod` 的 `tool` 指令 |
| MyGo 库 | `apps/ui/go.mod` 的 `require`（`v1.0.0-beta.10`） |
| ACP SDK | `apps/ui/go.mod` 的 `require`（`v0.20.0`） |
| 应用配置 | `apps/ui/mygo.json`（name / identifier / version / out） |

升级纪律：先读锁定版本的模块源码确认 API，再跑 `go tool mygo vet .` 与 `CGO_ENABLED=0 go test ./...`；大版本迁移用 `go tool mygo migrate-ui .` 预览。
