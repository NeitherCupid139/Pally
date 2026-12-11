# Pally — MyGo 原生桌面应用，本机 Agent 直连

个人 Agent 桌面应用——[MyGo](https://mygo.run/zh/docs/cli) 原生 Go UI 界面，经 [ACP（Agent Client Protocol）](https://agentclientprotocol.com/) 拉起电脑里已装的 pi / opencode 对话；无自有后端、无中转，策略与工具执行全归本机 Agent。

需求以 [`docs/PRD.md`](docs/PRD.md) 为唯一权威，进度与交付阶段见 [`docs/ROADMAP.md`](docs/ROADMAP.md)；未实测的性能 / 成本 / 并发一律不作承诺。

---

## 是什么

一句话：**`apps/ui` 是唯一的运行时载体；Agent 在本机（pi / opencode），经 ACP 直连。**

三条硬边界（见 [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) §0）：

1. **Agent 边界**：策略、审批、任务状态、工具执行全部归本机 Agent；Pally 只做发现、连接与呈现。
2. **进程边界**：Pally 与 Agent 是两个进程，stdio 即全部通道；无 loopback API、无中转。
3. **存储边界**：会话正文与模型 Key 归 Agent 自有存储；Pally 不落盘。

其它关键口径：

- 桌面界面用 MyGo 原生 Go UI（零 cgo）；**不引入** WebView 第二套前端构建链。
- 本机 Agent：pi 经 `pi-acp` 适配器接入，opencode 自带 `acp` 子命令；两者均不在本仓构建。
- 依据 ADR-0048：自有运行时（Rust `apps/cli`）、中转（`apps/server`）、NSH 宿主壳已下线。

---

## 目录

```
Pally/
├── apps/ui/            # MyGo 原生应用（Go 模块 pally）
│   ├── main.go         # 对话窗口与消息流
│   ├── internal/acp/   # ACP 桥接层
│   ├── mygo.json       # 应用配置
│   └── resources/      # 图标等静态资源
└── docs/               # 文档中心（结构、运行时、选型、路线、ADR）
```

---

## 本地开发

```bash
cd apps/ui
go tool mygo dev        # 开发运行（锁定 CLI 版本见 go.mod 的 tool 指令）
go tool mygo vet .      # 信号与元素误用检查
CGO_ENABLED=0 go test ./...
go tool mygo build      # 打包应用
```

前置：Go 工具链；本机装有 `opencode`（自带 `acp`）或 `pi` + `pi-acp`。未发现任一 Agent 时应用只呈现失败状态，不假装已连接。

---

## 文档

- 需求：[`docs/PRD.md`](docs/PRD.md)
- 结构：[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)
- 运行时：[`docs/AGENT_RUNTIME.md`](docs/AGENT_RUNTIME.md)
- 选型：[`docs/TECH_STACK.md`](docs/TECH_STACK.md)
- 路线图：[`docs/ROADMAP.md`](docs/ROADMAP.md)
- 决策：[`docs/adr/`](docs/adr/)
- 文档中心与写作约定：[`docs/README.md`](docs/README.md)
