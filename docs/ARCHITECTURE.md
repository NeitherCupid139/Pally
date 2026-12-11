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
| `apps/ui` | **MyGo 原生 Go UI 桌面应用** | 产品运行时唯一可执行体：对话界面 + ACP 桥接；`go tool mygo dev` 开发、`mygo build` 打包 |
| `apps/gallery` | MyGo 组件画廊（开发工具） | 设计系统工作台：标题栏标签、分类树、居中舞台、检查器与 ⌘K 搜索；复刻旧 NSH 画廊，**不进产品运行时、不随产品分发**；`kit/` 子包是组件地基，示例页按旧注册表全量收录（136 条导航全覆盖） |
| `apps/ui/internal/acp` | ACP 客户端 | 拉起本机 pi-acp / opencode 子进程，完成握手与轮次 |
| `docs` | 文档中心 | 入口见 `docs/README.md` |

```
Pally/
├── apps/ui/            # MyGo 原生应用（Go 模块 pally）
│   ├── main.go         # 对话窗（灵动岛、消息流、输入框）与窗口装配
│   ├── sidebar.go      # 左侧会话栏（空间行、置顶网格、会话行与菜单、底栏、调宽）
│   ├── panel.go        # 右侧工作面板（五页、任务详情、全屏、调宽）
│   ├── veil.go         # 灵动岛推荐浮层页
│   ├── edit.go         # 编辑/重命名/解雇弹窗与目录选择
│   ├── theme.go        # 设计令牌与通用小控件
│   ├── icons.go        # Lucide 图标与图标按钮
│   ├── avatar.go       # 头像肖像资源
│   ├── internal/acp/   # ACP 桥接层
│   ├── mygo.json       # 应用配置（名称、标识、版本）
│   └── resources/      # 图标等静态资源
├── apps/gallery/       # MyGo 组件画廊（Go 模块 gallery，开发工具）
│   ├── main.go         # 工作台壳：标题栏、分类树、舞台、检查器、搜索
│   ├── navdata.go      # 导航树与组件说明（旧 nav.ts/pages.ts 逐条抄录）
│   ├── demos*.go       # 示例页（按旧注册表分批）
│   └── kit/            # 组件地基：令牌、图标、按钮、表单、展示、反馈、导航、浮层、日期时间、颜色、图表、交互、控件（含 AgentHead3D 本体移植）、软图标、二维码
└── docs/               # 文档中心（结构、运行时、选型、路线、ADR）
```

**已下线**：Rust `apps/cli`（运行时、策略、状态机、存储）、中转 `apps/server`、NSH 宿主壳与 TSX 组件库。依据见 ADR-0048。

### 1.1 `apps/ui` 内部结构

| 文件 | 职责 |
| --- | --- |
| `main.go` | 窗口、灵动岛、消息流（每 Agent 独立会话）、输入框、连接状态；信号只在 handler 与 `Post` 回调里写 |
| `sidebar.go` | 会话栏：空间标题行、置顶三列网格、会话行（点头切换、悬停 ⋯ 菜单：置顶/已读/重命名/导出/编辑/解雇）、底栏账户菜单、右缘拖拽调宽（220–500，落盘用户配置目录） |
| `panel.go` | 右侧工作面板：工作台（当前会话概览）、任务（本会话轮次与详情层）、记忆/应用/通讯空态说明；全屏弹窗与 450–720 拖拽调宽（落盘同目录） |
| `veil.go` | 灵动岛点击打开的推荐浮层：会话英雄区 + 分组双列推荐卡（点卡回填输入框）、查看全部展开 |
| `edit.go` | 编辑助理弹窗（脸/名字/职责/权限说明/项目文件夹，原生目录选择）、重命名、解雇确认、导出对话到剪贴板 |
| `theme.go` | 设计令牌（画布/墨色/状态色/气泡底色）与通用小控件（Pill/Card/Btn/Resolved） |
| `icons.go` | Lucide 图标集与图标按钮（Kit 变体：主色/三级/描边/幽灵 × 小/中/大） |
| `avatar.go` | 头像：内置 12 张肖像位图与圆形裁切 |
| `internal/acp/acp.go` | `AgentSpec` 发现、`Client` 生命周期（Start / NewSession / Prompt / Cancel / Close）、`sdk.Client` 实现（权限放行首个允许项、文件/终端请求如实拒绝） |

### 1.2 分层铁律

1. **策略不二裁**：风险判定、准入与审批只在外部 Agent 内完成；Pally 的权限回调只在 Agent 给出允许项时选中首个，否则取消本轮。
2. **不代执行**：ACP 的文件与终端请求一律拒绝并报错；编辑与命令由 Agent 在本机进程内执行。
3. **流式写信号只经 Post**：网络回调在子进程 goroutine，UI 信号只能经 `Context.Post` 回主线程写。

---

## 2. 桌面应用（MyGo 原生 UI）

- 窗口内容（对照旧 NSH 界面复刻）：左侧会话栏（空间行、置顶网格、会话行与行菜单、底栏账户菜单、拖拽调宽）；对话区白色主列，浮动灵动岛顶行（居中胶囊：头像/名/状态/锁位，点主体开推荐浮层，右钮开右侧工作面板）、消息流（用户 accent 气泡右排、Agent 灰泡 Markdown 流式渲染、系统行与工具行居中、日期分隔、悬停时间）、底部圆角输入框（加号能力菜单：项目文件夹加能力标签，标签拼提示前缀；向上箭头发送、忙时停止），未连接时输入框上方挂警告条；右侧工作面板五页（工作台/任务/记忆/应用/通讯）停靠对话区右侧；⌘K 命令面板切换 Agent/新建会话/重连。
- 启动即连首个可用 Agent；侧栏点头切换会话（未连则懒连），各 Agent 消息流互不干扰。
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
