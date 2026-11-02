# ARCHITECTURE — 个人 Agent 系统结构

| 字段 | 值 |
| --- | --- |
| 文档编号 | PALLY-ARCH |
| 文档版本 | v0.13.8-draft |
| 状态 | 草案（评审中） |
| 首次成文 | 2026-10-22 |
| 最近更新 | 2026-11-02 |
| 上游依据 | `PRD.md` v0.10.1-draft §3、§4、§6、§7、§11 |
| 下游文档 | `docs/adr/`（架构决策）、`ROADMAP.md`（交付顺序）、`AGENT_RUNTIME.md` / `API_SPEC.md` / `DATA_MODEL.md`（结构的具体展开） |

> 本文描述**结构**（有哪些部件、边界在哪、谁调谁）；行为约束与验收标准见 `PRD.md`；
> 为什么这样取舍见 `docs/adr/`。三者冲突时，以 `PRD.md` 的需求为准，架构需改。
>
> **本文职责**：只写结构。状态机定义在 `PRD.md` §4.4，跨 Bot 时序在 `PRD.md` §5.3，
> 本文只引用不复制。

---

## 0. 系统全景

> 一句话：**`apps/cli` 是唯一的后端与业务层；其他都是展示（UI 壳）与中转（server）。**

```mermaid
flowchart TB
    subgraph SHOW["展示层（无业务逻辑）"]
        direction TB
        HOSTS["Desktop（AppKit / Win32+Direct2D / GTK4） · Mobile（UIKit / AndroidView） · Web（HTML） · GPUI 宿主"]
        TSX["TSX 模块（Native Shell / NSH，nsh.dev）"]
        RT["NSH Rust Runtime<br/>Taffy 布局 · reactive graph · QuickJS per view"]
        HOSTS --> TSX --> RT
    end

    ADAPTER["Platform Host Adapter<br/>通知 / 后台 / 推送 / 文件 / 生物识别 / Keychain"]

    subgraph CORE["★ apps/cli —— Rust Agent Runtime（pally CLI）★"]
        direction TB
        DESC["唯一拥有业务逻辑、状态、策略、审批、持久化的地方"]
        subgraph COMP["组件"]
            direction LR
            C1["Runtime API · Task Scheduler · Event Store"]
            C2["Agent Loop（rpi）· Model Gateway（rpi-ai）· Tool Registry"]
            C3["Policy Engine · Approval Svc · Connector Host"]
            C4["Audit Log · Secret Store"]
        end
        STORE["存储：SQLite（本地）/ PostgreSQL（托管按需）· 密钥：OS Keychain<br/>无 UI 也能独立运行（终端直接可用）"]
        DESC --> COMP --> STORE
    end

    subgraph RELAY["中转层（apps/server，无业务决策）"]
        direction TB
        CP["控制面：Auth/Account · Device · Permission/Billing · 连接票据"]
        DP["数据面：Durable Objects（WebSocket Relay，仅转发加密帧）"]
        DS["数据服务（按需）：D1 · R2 · KV"]
        CP --> DP --> DS
    end

    NORELAY["明确不做：不理解任务语义 · 不做审批 · 不存会话正文 · 不存模型 Key"]
    RELAY -.-> NORELAY

    RT -->|"IPC（loopback / UDS）· HTTPS · WSS"| ADAPTER
    ADAPTER --> CORE
    CORE <-->|"出站加密长连接（直连优先，失败回退）"| RELAY
```

**四条硬边界**：

1. **业务逻辑边界**：只存在 `apps/cli`。UI 与 server 里出现业务判定即为越界。
2. **UI 与 Runtime 边界**：UI 关闭不影响任务与策略；TSX 模块只在 NSH runtime 里跑（ADR-0003）。
3. **本地与云边界**：模型 Key 与正文默认不出本机；上云的只有必要元数据与加密帧（ADR-0004）。
4. **可信与不可信边界**：对方 Bot 内容、下发模块一律按不可信输入处理（ADR-0005）。

**核心实现原则：复用优先（Reuse-First）**：凡是 `rpi-*` 生态或成熟开源已有标准实现的能力（如目标跟踪、计划模式、会话待办、结构化提问、外部检索、MCP 适配等），一律优先直接引入现成 crate 复用，禁止自研重复轮子。系统自身只做极薄的胶水层：经 `loop/` 模块适配并穿过 `wrap_builtin` / `ToolExecutor` 挂载统一策略与审计。

---

## 1. 仓库结构

**先记住一句话：这个仓库只有一个地方有业务逻辑 —— `apps/cli`。**
其余全部是**展示层**（`desktop` / `mobile` / `web` + `shared/ui`）与**中转**（`server`）。

| 目录 | 本质 | 权重 | 说明 |
| --- | --- | --- | --- |
| `apps/cli` | **Rust Agent 运行时本体** | ★★★ 核心 | `pally` CLI：Agent Loop、任务状态机、Policy/Approval、工具、存储、跨端连接全在这一层 |
| `apps/desktop` | NSH 宿主壳 | ☆ | 只负责启动、嵌入 view、平台能力，零业务逻辑 |
| `apps/mobile` | NSH 宿主壳 | ☆ | 同上（iOS / Android） |
| `apps/web` | NSH 宿主壳 | ☆ | 同上（HTML 后端） |
| `shared/ui` | NSH TSX 模块 | ☆ | 页面与交互，被上面三个宿主共享 |
| `shared/components` | Layer 3 组件库 | ☆ | 液态玻璃外壳（工具栏 / 玻璃条 / 按钮 / 面板 / 侧栏 / 浮层），原生优先；另有**图标**（lucide 1.62.0 全量数据 + `Icons` 组件，苹果平台按白名单走 SF Symbol）；供画廊与 `shared/ui` 共用 |
| `apps/gallery` | 组件画廊（开发用） | ☆ | 独立 app（`nsh run` 可开，desktop / mobile 编进二进制供开发菜单打开），版式 1:1 对照 Fumadocs 文档站（侧栏 / 文档面板）；图标苹果平台走 SF Symbol、其它平台画 lucide；不进生产路径 |
| `apps/server` | **中转** | ☆ | 控制面 + Relay，转发加密帧，不做业务决策、不存正文 |

```
Pally/
├── Cargo.toml      # 顶层 workspace（members: apps/cli + apps/desktop；profile 与 [patch.crates-io] 收在根）
├── .nsh-version    # nsh 版本锁单一真源（apps/desktop/build.rs 与 apps/mobile/scripts/sync.sh 同读）
├── apps/
│   ├── cli/        # ★ 后端本体：Rust Agent Runtime（`pally` CLI）      [P0.1–P0.13 已实现]
│   ├── desktop/    # NSH 宿主壳（AppKit / Win32+Direct2D / GTK4）        [P0.10 macOS 最小壳]
│   ├── mobile/     # NSH 宿主壳（iOS / Android）                          [P0.10 iOS 最小壳]
│   ├── web/        # NSH 宿主壳（HTML）                                   [待建]
│   ├── gallery/    # 组件画廊：Fumadocs 版式（独立 app，不进生产路径）   [nsh run/test 可看]
│   ├── server/     # 仅中转：控制面 + Relay                               [P0.12 契约同形骨架]
├── shared/
│   ├── components/ # Layer 3 组件库：液态玻璃外壳 + **Kit 组件套件（kit/ 子目录，自画廊迁入）** + 图标 + 智能 UI 卡
│   └── ui/         # NSH TSX 模块（nsh + nsh/*；禁 react/react-dom）    [P0.9 已移植，视觉已人工过关]
└── docs/
    ├── README.md        # 文档中心索引（读什么、约定、变更规则）
    ├── PRD.md           # 需求（唯一权威）
    ├── ROADMAP.md       # 路线图与退出标准
    ├── ARCHITECTURE.md  # 本文：结构
    ├── TECH_STACK.md    # 逐端技术选型
    ├── AGENT_RUNTIME.md # 运行时实现地图与 rpi 边界
    ├── DATA_MODEL.md    # 实体、表结构、事件与迁移
    ├── API_SPEC.md      # Typed Client API 与宿主桥契约
    ├── PERMISSIONS.md   # 授权、风险分级与审批
    ├── MULTI_AGENT.md   # 多任务、跨 Bot 与多 Agent 编排
    ├── TESTING.md       # 测试策略与验收门禁
    ├── DEPLOYMENT.md    # 构建、部署与运维
    ├── CHANGELOG.md     # 暂停维护（正式版起记录）
    └── adr/             # 架构决策记录
```

### 1.1 `apps/cli` 内部结构

```
apps/cli/
├── src/
│   ├── main.rs         # 入口：子命令解析 + `serve` 启动
│   ├── lib.rs          # 库入口（模块公开面）
│   ├── config.rs       # 配置读写（含模型选择持久化）
│   ├── error.rs        # 统一错误类型
│   ├── logging.rs      # tracing 脱敏 writer
│   ├── commands/       # 子命令实现（按命令族拆分；main.rs 只留 clap 定义与薄分发）
│   ├── util.rs         # 跨模块共用的小工具（now_ms 等，单一真源）
│   ├── runtime/        # 任务状态机、Task Scheduler（Agent Loop 由 rpi-agent 提供）
│   ├── loop/           # rpi-agent / rpi-ai / rpi-tools 的 Adapter 层（隔离上游；模块名 `engine`）
│   ├── policy/         # Policy Engine（R0–R3）、Grant 求值
│   ├── approval/       # Approval Service、参数哈希、幂等键
│   ├── model/          # Model Gateway（rpi-ai StreamFn 适配）+ import（模型配置一键导入）
│   ├── tools/          # Tool Registry、ExecutionEnv 受控包装、内建工具
│   ├── session/        # rpi-harness 接入：session 树、JSONL、崩溃恢复
│   ├── device/         # 设备注册与短期连接票据（最小控制面，本地承载）
│   ├── store/          # SQLite：Task / Event / Audit 表 + schema 迁移
│   ├── secret/         # OS Keychain 封装、轮换
│   └── api/            # Runtime API（IPC/HTTP）+ Typed 契约导出
├── Cargo.toml          # 直接依赖 rpi-agent / rpi-ai / rpi-tools / rpi-harness
└── Cargo.lock          # 提交入库（rpi-* 与全部依赖锁定）
```

- **`loop/` 是隔离层**：`rpi-*` 的 API 只允许在这里出现，其他模块不得直接 `use rpi_*`。
  这是 ADR-0006 判定标准 1（可整体移除）的实现手段。目录名 `loop` 是 Rust 关键字，
  故模块名取 `engine`。
- **`session/` 与 `store/` 不同**：session 是对话与执行的连续记录（崩溃恢复单位），
  Task/Event/Audit 是业务状态与审计（授权判定依据）。两者不可合并。
- **CLI 可以完全独立运行**：无 UI、无网络、无 Relay 也能跑任务（终端直用）。
- UI 主机只是**同一个 CLI 的另一个前端**，不另写一套业务逻辑。
- Typed Client API 的**唯一真源在 `src/api/`**，`shared/ui` 里的类型由它导出，不得手写。

### 1.2 分层铁律

1. **业务逻辑只允许写在 `apps/cli`**。UI 层出现「判断该不该执行」「算风险等级」「改任务状态」即为越界。
2. **`apps/server` 不做业务决策**。它只做身份、设备、票据、加密帧转发与限额。
3. **`shared/ui` 不含平台 API**。通知/推送/后台/生物识别一律走宿主 Adapter。
4. **React 技术栈不进生产**（原 `apps/design` React 原型已完成使命、2026-10-23 移除，溯源走 git 历史）；交付 UI 只有 NSH 元素（`View`/`Text`/`List`/`NavStack`）。
5. **商业能力只能以插件形式接入，不进开源核心**（ADR-0014）：计费 / 配额 / 订阅 / Managed 一律是私有仓库里的插件 crate，经 `pally::plugin` 的挂点参与；开源仓库 `grep` 不到任何收费逻辑。

### 1.3 开源核心与闭源插件的边界（ADR-0014）

边界放在 **Rust crate 层、编译期静态链接**：开源仓库 = `pally` 库 + `pally::plugin` 挂点 API + `pally::cli::main(plugins)` + 零插件的默认 `main.rs`；私有仓库 = 插件 crate + 十行 `main.rs` 编出商业发行版，靠 `plugin::API_VERSION` 相等对齐（不等即启动失败）。

插件 = **声明**（`requires`：`StoreRead` / `Runtime`；`provides`：单一来源）+ **挂点**（用量汇、准入、工具、Source、`/v1/x/<id>` 端点、`pally x <id>` 子命令、生命周期、功能开关）。不变量：插件**只能拒不能放**（风险等级与审批仍由核心独断）、工具与内建同路过 `Executor`、功能开关只影响展示；`[plugins] disabled` 不重编即可关插件。安全侧详见 `PERMISSIONS.md` §13；与 `rpi` 扩展、动态工具插件、MCP 的分工见 ADR-0014 D6。

---

## 2. 客户端层（Native Shell）

> NSH = [nsh.dev](https://nsh.dev/) 的 **Native Shell**：TSX 模块 + Rust runtime，用各平台原生控件绘制。
> 分层职责见 `PRD.md` §3.1；本文不重复它的文档，只记「我们怎么用它」。

### 2.1 宿主嵌入方式

| 平台 | 嵌入入口 | 说明 |
| --- | --- | --- |
| iOS | `NshAppView`（`NativeShell.xcframework`） | iOS 15+ |
| Android | `NshView`（`nsh.aar`） | API 28+ |
| 桌面 | `AppView`（AppKit / Win32 / GTK4） | macOS 14+、Win10 1809+、GTK 4.14+ |
| GPUI 应用 | `AppView`（作为 GPUI view） | 可选路径 |
| Web | `createPlayer` | 静态站或嵌入页 |

- 首方模块随包内置（不签名下载），扩展模块走签名下发。
- 宿主启动时调用 `grantCapabilities` 授予最小能力集，按屏回收。

### 2.2 能力与边界

| 类型 | NSH 提供 | 宿主自己实现 |
| --- | --- | --- |
| 网络 | `fetch`、`AbortController`、流式响应（需声明 network 能力） | 与 `pally` CLI 的 IPC/鉴权 |
| 存储 | `nsh/storage`（按 key 存字符串，跨启动） | 与 `pally` CLI 的状态同步与冲突处理 |
| 剪贴板 | `nsh/clipboard` | 敏感内容禁止入剪贴板策略 |
| 快捷键 | `nsh/keymap`（mod+k 等） | 快捷键与审批流程绑定 |
| 桌面窗口 | `nsh/desktop`（标题、自定义标题栏、菜单、右键菜单） | — |
| 通知 | **不提供**（只有 AlertDialog/Toast 类） | 系统通知、推送、后台唤醒全靠宿主 |
| 安全存储 | **不提供** | Keychain / Keystore 由宿主 + `pally` CLI 自持 |
| 生物识别 | **不提供** | 宿主原生实现 |

> 这张表是**关键分工线**：NSH 只负责「画」与沙箱内的受限能力，
> 通知/推送/后台/安全存储/生物识别必须由宿主壳做，否则 R3 审批会失去可信路径。

### 2.3 动态模块（签名下发）

- 格式：`.nshpkg`，Ed25519 签名，release key 由 offline root 签证。
- 校验：设备端验签 + 吊销检查 + 回滚保护（版本单调）。
- 沙箱：`NshLimits`（内存 / 调用时长 / 节点数）按屏类型分级配置。
- 上线前：CI 跑 `nsh check`（类型）与 `nsh test`（无头交互），未过不签名；`--trace` 采集原生操作序列做回归。

**硬约束**：`approval.*` / `grant.*` / `device.*` 这三个高危接口**不可授予**任何可下发模块。

### 2.4 Typed Client API

- 单一契约来源，类型由 Rust 侧生成（对应 `shared/ui/` 的 TS 声明）。
- 契约版本 `v1`（`CONTRACT_VERSION`）**只增不改**：加法变更在同版本内追加端点；
  **不兼容变更必须升主版本**。任何变更都要同步两端类型，并在本文与相关文档「变更记录」留痕。
- P0.9 冻结 v1 基线；P0.13 的模型导入为加法端点，仍属 v1。

### 2.4.1 宿主桥（PallyBridge，v1）

模块与 CLI 之间**唯一通道**（模块无 loopback 网络，数据由宿主代取）：

| 方向 | 通道 | 内容 |
| --- | --- | --- |
| 宿主 → 模块 | `emit(event, JSON字符串)` | `snapshot`（任务+待审批，2s 轮询）、`modelImports`（模型候选，不含密钥）、`modelImportDone` |
| 模块 → 宿主 | `ref.command(name, args)` | `createTask`、`decideApproval`（转原生确认）、`modelImportScan`、`modelImportApply` |

硬约束：`approval.*`/`secret.*`/`model.import.apply` 的**决定与密钥**
只在宿主原生路径与 CLI 之间流动；桥只转发数据与意图（P0.11/P0.13）。

> **实现现状（2026-10-28）**：`PallyBridge` 已**恢复注册**——`apps/desktop/src/bridge.rs`
> 里的 `native_components()` 只注册这一个组件。2026-10-27 的「整批撤销」撤的是宿主
> 原生**控件**（玻璃按钮 / 开关 / 搜索框 / SF Symbol），数据桥是 0×0 隐形视图、随批
> 被误删，导致模块与 CLI 之间整条通道空转；现已按 `API_SPEC.md` §9 的契约重新接线，
> 事件与命令的字段没有变化。玻璃 / 开关等原生控件仍不注册——界面 100% 是 TSX +
> 画廊 Kit。

### 2.5 Platform Host Adapter

每个平台一个实现，暴露同一组能力接口：

```
notifications  · background     · push        · files
biometrics     · keychain       · deepLink    · updater
```

- 这些能力**不经 NSH 沙箱**，由宿主原生代码直接提供。
- 高风险界面（审批、支付、密钥）用宿主原生组件渲染，不走 TSX 模块。
- 平台能力缺失时必须**显式降级**，不允许静默失败。

---

## 3. `pally` CLI（Rust Agent Runtime，`apps/cli`）

> 这是**仓库的主体**。其他目录都是它的前端或中转。
> 它必须能在无 UI、无网络、无 Relay 的情况下独立跑完一个任务。

### 3.1 组件职责

| 组件 | 职责 | 实现来源 | 明确不做 |
| --- | --- | --- | --- |
| Runtime API | 对外 IPC/HTTP 入口，鉴权与限流 | 自研（axum） | 不做业务决策 |
| Agent Loop | 规划、调模型、调度工具 | **`rpi-agent`**（经 `loop/` 隔离） | 不推进业务状态机、不判定风险 |
| Model Gateway | Provider 适配、重试、超时、用量 | **`rpi-ai`**（`StreamFn`） | 不持有明文 Key（走 Secret Store） |
| Tool Registry | 工具注册、Schema、内建工具 | **`rpi-tools`** + **`rpi-*` 插件** + 自研注册表 | 不直接对外暴露网络入口 |
| Task Scheduler | 排队、定时、并发上限 | 自研 | 不做审批 |
| 任务状态机 | `queued → … → succeeded` 与审批闸门 | **自研**（`runtime/`） | 不能由 session 替代 |
| Session | 对话与执行记录、崩溃恢复 | **`rpi-harness`** | 不是业务状态 |
| Policy Engine | 风险分级 R0–R3、授权判定 | **自研** | **不由模型驱动** |
| Approval Service | 审批绑定、参数哈希、过期 | **自研** | 不做动作执行 |
| Event Store | 事件持久化、`seq` 单调、schema 版本 | 自研 | 默认不存正文 |
| Connector Host | 外部连接器最小权限访问 | 自研 | 不越出资源范围 |
| Audit Log | 动作与授权的可回溯记录 | 自研 | 不落密钥与正文 |
| Secret Store | OS Keychain 封装、轮换 | 自研（`keyring`） | 不缓存明文到磁盘 |

### 3.2 关键调用路径

跨 Bot 共享的端到端时序（本地检测 → 策略判定 → 许可 → E2E 投递 → 双边回执）见
[`PRD.md` §5.3](PRD.md)。本节只记**调用约束**：

- Model Gateway 不得直接调 Tool Registry（必须经过 Policy）。
- 外部事件（主动流水线）不得直接调 Tool Registry（必须先 Policy Check）。
- UI 不得直接改 Task 状态（必须走 Runtime API 与状态机）。
- Model Gateway 与 Policy Engine 是**平行的两条外发路径**：模型只产出意图与参数，
  风险判定由 Policy Engine 独立完成。

### 3.3 任务状态机

状态与转移的**规范定义在 `PRD.md` §4.4**（含 `waiting_approval` 闸门与 `interrupted` 恢复分支），
本文不复制该图。实现侧的三条不变量：

- 非法转移一律拒绝并记审计（NFR-REL-2）。
- `waiting_approval` 不可被跳过或超时自动通过。
- 重启后处于 `interrupted` 的任务**不自动重放副作用**。

### 3.4 幂等与副作用

| 概念 | 规则 |
| --- | --- |
| 幂等键 | 每个有副作用的工具调用携带稳定幂等键（来源：`task_id` + `step_seq`） |
| 未知结果 | 状态为「未知」而非「失败」，需查询或人工确认 |
| 重试 | 仅在幂等键相同且工具声明可重试时允许 |
| 外部不可幂等 | 标记为不可自动重试，转 `waiting_approval` 或 `interrupted` |

### 3.5 存储

| 数据 | 本地 | 托管 |
| --- | --- | --- |
| 任务/事件/审计 | SQLite | PostgreSQL |
| 会话正文 | 本地 SQLite（默认不上云） | 可选，按用户开关 |
| 密钥 | OS Keychain | 托管 Secret 后端 |
| Schema | 版本化 JSON Schema（Serde） | 同 |

- 所有表带 `schema_version`；迁移向前兼容，不支持隐式降级。

---

## 4. 契约层（Typed Client API）

> 逐端点契约（传输、鉴权、请求/响应、错误码、版本规则）见 [`API_SPEC.md`](API_SPEC.md)；
> 本节只记结构侧约束。

### 4.1 面向客户端

| 方法族 | 用途 | 风险 |
| --- | --- | --- |
| `conversation.*` | 会话与消息 | 低 |
| `task.*` | 创建/查询/取消任务 | 中（写操作） |
| `approval.*` | 列出、批准、拒绝 | **高** |
| `policy.*` / `grant.*` | 授权与撤销 | **高** |
| `connector.*` | 连接器配置 | 中 |
| `device.*` | 设备与密钥 | **高** |
| `secret.*` | 密钥状态/设置/清除（原生专用，永不回明文） | **高** |
| `model.import.*` | 扫描/导入本机模型配置（原生专用，不回传密钥） | **高** |
| `audit.*` | 审计查询 | 低（只读） |

### 4.2 契约约束

- 所有写操作必须带 `schema_version` 与幂等键。
- 审批类接口返回的内容必须包含 `normalized_parameters_hash`，客户端不得自行计算或改写。
- **原生专用接口**（P0.11/P0.13）：`approval.decide` / `secret.set` / `secret.clear` /
  `device.register|list|revoke` / `model.import.apply`
  只接受带 `x-pally-native: 1` 头的请求。TSX 模块的可达性由宿主
  `grantCapabilities` 保证（无 loopback 网络），这道头是纵深防御。
- 任何契约变更：升版本或加法追加 → 同步两端类型 → 在相关文档「变更记录」留痕。

---

## 5. 云侧

### 5.1 控制面（Workers / HonoJS）

| 能力 | 说明 | 不存 |
| --- | --- | --- |
| Auth/Account | 账户与登录态 | 模型 Key |
| Device | 设备注册、公钥、心跳、轮换/撤销 | 会话正文 |
| Permission/Billing | 授权元数据、订阅与配额 | 正文 |
| 连接票据 | 短期票据，用于建立数据面连接 | 长期凭证 |

> **P0 形态（P0.12）**：控制面的最小子集——设备注册 + 短期连接票据——由
> `apps/cli` **本地承载**（`device/` 模块 + `pally device …` + `POST /v1/auth/ticket`），
> `apps/server` 只放契约同形的骨架（P1.1 迁 D1）。本地路径不经过 server：
> Relay / server 完全不可用时 CLI 本地闭环不降级（P0.12 验收）。

### 5.2 数据面（Durable Objects）

- 只转发**加密帧**，做限额与背压。
- 连接上下文：`device_id`、`instance_id`、协议版本、`connection_id`、`last_acked_seq`。
- **不是**任务状态存储；Relay 全挂时本地仍可恢复。

### 5.3 数据服务

| 服务 | 用途 | 一致性要求 |
| --- | --- | --- |
| D1 | 账户、设备、业务元数据 | 强一致（关系型） |
| R2 | 文件对象 | 最终一致 |
| KV | 缓存、非强一致配置 | 最终一致 |

---

## 6. 跨 Bot 共享（Federation 结构）

`PRD.md` §5.3 是跨 Bot 共享的规范时序；本节只画**组件调用关系**（谁向谁发指令）。

```mermaid
flowchart TB
    U(["User"])
    subgraph CLI["apps/cli —— Rust Agent Runtime"]
        API["Runtime API"]
        LOOP["Agent Loop"]
        MG["Model Gateway"]
        PE["Policy Engine"]
        GP["Grant / Policy"]
        AP["Approval Service"]
        TR["Tool Registry"]
        TE["ToolExecutor"]
        CH["Connector Host"]
        EV["Event Store + Audit Log"]
    end
    MP["ModelProvider（可替换）"]
    WA["waiting_approval"]

    U --> API --> LOOP
    LOOP --> MG --> MP
    LOOP --> PE --> GP
    PE -->|"R2 / R3"| AP
    AP --> WA
    WA -->|"批准：参数哈希匹配"| TE
    AP -->|"拒绝 / 过期"| EV
    LOOP -->|"已授权（R0 / R1）"| TR --> TE --> CH
    MG -.->|"禁止：绕过 Policy 直调工具"| TR
    TE --> EV
```

- 信封只携带**白名单字段**，无整包转发。
- **不传远程执行权限**。
- 撤销通过控制面广播 + 本地规则失效双保险。
- 已合法接收的数据**无法保证远程物理删除**，产品文案必须如实说明。

---

## 7. 安全边界清单

| 边界 | 输入 | 处理方式 |
| --- | --- | --- |
| 本地 API | 客户端请求 | 仅 loopback/UDS + 会话鉴权 |
| Tool 调用 | 模型产出参数 | Schema 校验 + Policy 判定 + 幂等键 |
| Connector | 外部数据 | 最小权限、路径/Schema 校验、防穿越注入 |
| Federation | 对方 Bot 消息 | 全量不可信输入、白名单、大小限制、防重放 |
| 动态 UI | 下发 TSX 模块 | NSH Ed25519 验签 + 吊销 + 回滚保护 + QuickJS 沙箱 + `grantCapabilities` 最小集 |
| 日志 | 全链路 | 不落密钥与正文 |

---

## 8. 待决结构问题

| 编号 | 问题 | 影响 | 归属 |
| --- | --- | --- | --- |
| ARCH-Q1 | 首方模块是否也用 `nsh package` 打包（TSX）还是 Rust 直编 | 启动与体积 | **已决** -> ADR-0007（首方 `nsh build` 内嵌，第三方签名包） |
| ARCH-Q2 | `rpi-*` 版本升级策略（九 crate 单一版本，只能整体升） | Agent Loop / 会话层 | ADR-0006 复核 |
| ARCH-Q3 | Relay 何时从 Workers 迁 Rust | 成本/延迟 | **已决** -> ADR-0010（C1–C4 判据；延迟不是判据） |
| ARCH-Q4 | 会话正文是否允许上云（默认不允许） | 隐私/体验 | 待产品决策 |
| ARCH-Q5 | 多 Agent DAG 的调度归属（Scheduler vs Loop） | 复杂度 | **已决** -> ADR-0009（Scheduler 拥有准入，Loop 只在准入后被调用） |

---

## 9. 变更记录

| 版本 | 日期 | 变更 | 作者 |
| --- | --- | --- | --- |
| v0.1.0-draft | 2026-10-22 | 从 `PRD.md` §3/§4/§6/§11 抽出系统结构 | — |
| v0.2.0-draft | 2026-10-22 | 补仓库结构、组件职责表、禁止路径、幂等、契约层、安全边界清单、待决结构问题 | — |
| v0.3.0-draft | 2026-10-22 | **校正 NSH = Native Shell (nsh.dev)**；§2 重写为宿主嵌入/能力分工/签名下发三块；删除全部 Tauri 引用；ARCH-Q1 改为首方模块打包方式 | — |
| v0.4.0-draft | 2026-10-22 | **校正仓库重心**：`apps/cli` = Rust Agent 运行时本体（唯一业务逻辑），desktop/mobile/web 仅 NSH 展示壳，server 仅中转；术语 `agentd` → `pally` CLI；§0 全景图重画并补「业务逻辑边界」；§1 新增内部目录与四条铁律 | — |
| v0.5.0-draft | 2026-10-22 | 补逐端技术选型（见 `TECH_STACK.md`）；§1.1 内部目录新增 `loop/`（rpi 隔离层）与 `session/`（rpi-harness）；§3.1 组件表新增「实现来源」列；ARCH-Q2 改为 rpi 升级策略 | — |
| v0.6.0-draft | 2026-10-22 | 图示统一为 Mermaid：§0 系统全景、§3.2 调用关系、§3.3 任务状态机、§6 Federation 共享；内容语义不变，仅换作图语言 | — |
| v0.7.0-draft | 2026-10-22 | CHANGELOG 暂停维护（正式版起记录）：契约变更留痕改为 git 提交 + 文档「变更记录」；§1 目录注释更新 | — |
| v0.8.0-draft | 2026-10-22 | 删除 `docs/archive/`（PRD 1.0 原始存档，溯源走 git 历史）；§1 目录树移除对应行 | — |
| v0.9.0-draft | 2026-10-22 | P0.11 落地：§4.1 契约表新增 `secret.*`（原生专用、永不回明文）；§4.2 新增「原生专用接口」约束（`x-pally-native: 1` 纵深防御） | — |
| v0.10.0-draft | 2026-10-22 | P0.12 落地：§5.1 补「P0 形态」注——最小控制面由 `apps/cli` 本地承载，`apps/server` 只放契约同形骨架 | — |
| v0.11.0-draft | 2026-10-22 | P0.13 落地：§2.4.1 固化宿主桥协议 v1（snapshot / 命令面，含模型配置导入）；模型配置导入是 ADR-0001 **BYOK** 的第一个实现（BYOM 指自带机器，与本功能无关） | — |
| v0.12.0-draft | 2026-10-22 | **全文精简去重**：§3.2 时序图与 §3.3 状态机图删除（规范定义在 `PRD.md` §5.3/§4.4），改为引用；§2.1 运行时分层表删除（并入 `PRD.md` §3.1）；§3.2 补「Model Gateway 与 Policy Engine 是平行两条外发路径」；§1 目录树与 §1.1 内部结构按当前代码校正（新增 `device/`、`model/import`、`config.rs`、`error.rs`、`logging.rs`，`loop/` 目录 → `engine` 模块名，删除尚不存在的 `federation/`）；§2.4 契约版本规则改为「加法追加在同版本内，不兼容才升主版本」；§4.1 契约表新增 `model.import.*` | — |
| v0.13.0-draft | 2026-10-24 | **文档体系补全**：§1 目录树补 `README/AGENT_RUNTIME/DATA_MODEL/API_SPEC/PERMISSIONS/MULTI_AGENT/TESTING/DEPLOYMENT`；§4 加指向 `API_SPEC.md` 的逐端点契约；`RPD.md`→`PRD.md`、`SPEC-TECH-STACK.md`→`TECH_STACK.md` 引用同步 | — |
| v0.13.1-draft | 2026-10-24 | 移除 `apps/uikit`：删除 §1 目录表 / 目录树 / §1.0 中的 uikit 说明；`shared/ui` 成为唯一交付 UI | — |
| v0.13.2-draft | 2026-10-24 | 新增 `shared/components`（Layer 3 组件库）与 `apps/components`（组件画廊）：§1 目录表与目录树补两行 | — |
| v0.13.3-draft | 2026-10-24 | Layer 3 定位校正为**液态玻璃外壳**（不再包含基础控件）：§1 目录表与树同步 | — |
| v0.13.4-draft | 2026-10-24 | `apps/components` 改版为 Fumadocs 文档站版式（三栏 + 全部交互）；图标平台分流（苹果 SF Symbol / 其它 lucide）：§1 目录表与目录树措辞同步 | — |
| v0.13.5-draft | 2026-10-28 | §2.4.1 实现现状改回「桥已恢复」：`PallyBridge` 重新注册（撤销的是原生控件，数据桥被误删），事件/命令契约不变 |
| v0.13.6-draft | 2026-11-01 | ① §1 目录树补顶层 workspace（Cargo.toml / .nsh-version）与 `apps/cli/src/commands/`、`util.rs`；删除不存在的 `connectors/`（P1 范围时再补）。② Kit 组件套件自画廊迁入 `shared/components/src/kit/`：§1 目录表更新（画廊只剩文档壳，`shared/ui` 与套件同向依赖 shared）。③ ADR-0006 rpi 边界恢复：session/ 与 model/ 的 `use rpi_*` 已收回 loop/（engine 暴露 façade），loop/ 之外 rpi 引用清零 |
| v0.13.7-draft | 2026-11-01 | 确立「生态复用优先（Reuse-First）」铁律：§0 增补复用优先原则，§3.1 Tool Registry 明确实态扩展来自 `rpi-*` 插件，生态已有能力坚决不自研 | — |
| v0.13.8-draft | 2026-11-02 | 新增分层铁律 5「商业能力只能以插件形式接入」与 §1.3 开源核心 / 闭源插件边界（ADR-0014：crate 边界、声明式挂点、只拒不放、`[plugins] disabled`） | — |
