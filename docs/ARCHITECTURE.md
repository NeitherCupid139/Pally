# ARCHITECTURE — Pally 系统结构

| 字段 | 值 |
| --- | --- |
| 文档编号 | PALLY-ARCH |
| 状态 | 生效 |
| 负责 | 系统结构：有哪些部件、边界在哪、谁调谁 |
| 不负责 | 行为约束与验收标准（`PRD.md`）；逐端选型（`TECH_STACK.md`）；逐端点契约（`API_SPEC.md`） |
| 上游 | `PRD.md`；ADR-0048 |
| 下游 | `AGENT_RUNTIME.md`、`TECH_STACK.md`、`ROADMAP.md`、`docs/adr/` |

> 本文只写**结构**（部件、边界、调用关系）；行为约束与验收标准见 `PRD.md`，为什么这样取舍见 `docs/adr/`。

---

## 0. 系统全景

> 一句话：**`apps/ui` 是唯一的运行时载体——MyGo 原生 Go 桌面应用；Agent 在本机（pi / opencode），经 ACP 直连；没有自有后端、没有中转。**

```mermaid
flowchart TB
    subgraph HOST["apps/ui —— MyGo 原生 Go UI 桌面应用（唯一进程）"]
        direction TB
        VIEW["chat 视图：消息流 · 输入 · Agent 分段 · 状态"]
        BRIDGE["internal/acp：进程发现 · initialize · session · prompt · 取消"]
        VIEW --> BRIDGE
    end
    PI["本机 pi（经 pi-acp 适配器）<br/>策略 · 审批 · 工具 · 会话自有"]
    OC["本机 opencode（自带 acp 子命令）<br/>策略 · 审批 · 工具 · 会话自有"]
    BRIDGE -->|"ACP · JSON-RPC 2.0 over stdio"| PI
    BRIDGE -->|"ACP · JSON-RPC 2.0 over stdio"| OC
```

**三条硬边界**：

1. **Agent 边界**：策略、审批、任务状态、工具执行全部归本机 Agent；Pally 的 Go 层只做发现、连接与呈现，不做二次裁决（ADR-0048）。
2. **进程边界**：Pally 与 Agent 是两个进程，stdio 即全部通道；无 loopback API、无中转、无云端计费。
3. **存储边界**：会话与工具痕迹归 Agent 自有存储；Pally 不持久化会话正文。

---

## 1. 仓库结构

| 目录 | 本质 | 说明 |
| --- | --- | --- |
| `apps/ui` | **MyGo 原生 Go UI 桌面应用** | 唯一可执行体：对话界面 + ACP 桥接；`go tool mygo dev` 开发、`mygo build` 打包 |
| `apps/ui/internal/acp` | ACP 客户端 | 拉起本机 pi-acp / opencode 子进程，完成握手与轮次 |
| `docs` | 文档中心 | 入口见 `docs/README.md` |

```
Pally/
├── apps/ui/            # MyGo 原生应用（Go 模块 pally）
│   ├── main.go         # 对话窗口与消息流
│   ├── internal/acp/   # ACP 桥接层
│   ├── mygo.json       # 应用配置（名称、标识、版本）
│   └── resources/      # 图标等静态资源
└── docs/               # 文档中心（结构、运行时、选型、路线、ADR）
```

**已下线**：Rust `apps/cli`（运行时、策略、状态机、存储）、中转 `apps/server`、NSH 宿主壳与 TSX 组件库。依据见 ADR-0048。

### 1.1 `apps/ui` 内部结构

| 文件 | 职责 |
| --- | --- |
| `main.go` | 窗口、消息列表、输入框、Agent 分段切换、连接状态；信号只在 handler 与 `Post` 回调里写 |
| `internal/acp/acp.go` | `AgentSpec` 发现、`Client` 生命周期（Start / NewSession / Prompt / Cancel / Close）、`sdk.Client` 实现（权限放行首个允许项、文件/终端请求如实拒绝） |

### 1.2 分层铁律

1. **策略不二裁**：风险判定、准入与审批只在外部 Agent 内完成；Pally 的权限回调只在 Agent 给出允许项时选中首个，否则取消本轮。
2. **不代执行**：ACP 的文件与终端请求一律拒绝并报错；编辑与命令由 Agent 在本机进程内执行。
3. **流式写信号只经 Post**：网络回调在子进程 goroutine，UI 信号只能经 `Context.Post` 回主线程写。

---

## 2. 桌面应用（MyGo 原生 UI）

- 窗口内容：顶部 Agent 分段（pi / opencode）与连接状态；中部消息流（用户气泡右排、Agent 回复 Markdown 流式渲染）；底部输入框与 Send/Stop。
- 语言与框架：Go + `github.com/egoist/mygo`（`ui` / `style`），零 cgo；CLI 版本由 `go.mod` 的 `tool` 指令锁定。
- 选型事实见 `TECH_STACK.md`；为什么弃 NSH 与自有运行时见 ADR-0048。

---

## 3. Agent 桥接（ACP）

| 环节 | 事实 |
| --- | --- |
| 发现 | `pi-acp` 在 PATH → pi；`opencode` 在 PATH → opencode `acp` 子命令 |
| 握手 | `initialize`（协议版本、fs/terminal 能力声明、clientInfo） |
| 会话 | `session/new`（cwd 为应用工作目录） |
| 轮次 | `session/prompt` 发送一轮，`session/update` 流式回传文本与工具调用，响应归 Agent 决定结束 |
| 取消 | `session/cancel` |
| 权限 | 权限回调选首个允许项；无允许项则取消本轮 |

细节见 `AGENT_RUNTIME.md`。

---

## 4. 数据与隐私边界

| 数据 | 归属 |
| --- | --- |
| 会话正文、工具痕迹 | 各 Agent 自有存储；Pally 不落盘 |
| 模型 Key | 各 Agent 自有配置；Pally 不读、不存、不转发 |
| Pally 进程 | 只持有窗口内信号状态，退出即散 |

---

## 5. 待决结构问题

| 编号 | 问题 | 影响 | 归属 |
| --- | --- | --- | --- |
| ARCH-Q6 | pi-acp 未装时的引导方式（下载提示 vs 仅 opencode 兜底） | 首次连接体验 | ADR-0048 复核 |
| ARCH-Q7 | ACP 之外是否接其他本机 Agent | 发现列表扩展 | ADR-0048 复核 |
