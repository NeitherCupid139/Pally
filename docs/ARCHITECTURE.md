# ARCHITECTURE — 个人 Agent 系统结构

| 字段 | 值 |
| --- | --- |
| 文档编号 | PALLY-ARCH |
| 文档版本 | v0.11.0-draft |
| 状态 | 草案（评审中） |
| 首次成文 | 2026-10-22 |
| 最近更新 | 2026-10-22 |
| 上游依据 | `RPD.md` v0.7.0-draft §3、§4、§6、§7、§11 |
| 下游文档 | `docs/adr/`（架构决策）、`ROADMAP.md`（交付顺序） |

> 本文描述**结构**（有哪些部件、边界在哪、谁调谁）；行为约束与验收标准见 `RPD.md`；
> 为什么这样取舍见 `docs/adr/`。三者冲突时，以 `RPD.md` 的需求为准，架构需改。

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
| `apps/server` | **中转** | ☆ | 控制面 + Relay，转发加密帧，不做业务决策、不存正文 |
| `apps/design` | React 原型沙箱 | — | 只验证布局，非交付物 |

```
Pally/
├── apps/
│   ├── cli/        # ★ 后端本体：Rust Agent Runtime（`pally` CLI）
│   ├── desktop/    # NSH 宿主壳（AppKit / Win32+Direct2D / GTK4）  [已建：macOS 最小壳，P0.10]
│   ├── mobile/     # NSH 宿主壳（iOS / Android）                    [已建：iOS 最小壳，P0.10]
│   ├── web/        # NSH 宿主壳（HTML）                             [待建]
│   ├── server/     # 仅中转：控制面 + Relay                          [待建]
│   └── design/     # React 原型沙箱（非 NSH，非交付）
├── shared/
│   └── ui/         # NSH TSX 模块（nsh + nsh/*；禁 react/react-dom）[进行中：P0.9，视觉待人工]
└── docs/
    ├── RPD.md          # 需求（唯一权威）
    ├── ROADMAP.md      # 路线图与退出标准
    ├── ARCHITECTURE.md # 本文：结构
    ├── CHANGELOG.md    # 暂停维护（正式版起记录）
    └── adr/            # 架构决策记录
```

### 1.1 `apps/cli` 内部结构

```
apps/cli/
├── src/
│   ├── main.rs         # 入口：子命令解析 + `serve` 启动
│   ├── runtime/        # 任务状态机、Task Scheduler（Agent Loop 由 rpi-agent 提供）
│   ├── loop/           # rpi-agent / rpi-ai / rpi-tools 的 Adapter 层（隔离上游）
│   ├── policy/         # Policy Engine（R0–R3）、Grant 求值
│   ├── approval/       # Approval Service、参数哈希、幂等键
│   ├── model/          # Model Gateway（rpi-ai StreamFn 适配）
│   ├── tools/          # Tool Registry、ExecutionEnv 受控包装、内建工具
│   ├── session/        # rpi-harness 接入：session 树、JSONL、崩溃恢复
│   ├── connectors/     # Connector Host（最小权限、路径/Schema 校验）
│   ├── store/          # SQLite：Task / Event / Audit 表 + schema 迁移
│   ├── secret/         # OS Keychain 封装、轮换
│   ├── api/            # Runtime API（IPC/HTTP）+ Typed 契约导出
│   └── federation/     # 跨 Bot 信封与验签（P2）
├── Cargo.toml          # rpi-agent / rpi-ai / rpi-tools / rpi-harness / rpi-tui
└── Cargo.lock          # 提交入库（rpi-* 与全部依赖锁定）
```

- **`loop/` 是隔离层**：`rpi-*` 的 API 只允许在这里出现，其他模块不得直接 `use rpi_*`。
  这是 ADR-0006 判定标准 1（可整体移除）的实现手段。
- **`session/` 与 `store/` 不同**：session 是对话与执行的连续记录（崩溃恢复单位），
  Task/Event/Audit 是业务状态与审计（授权判定依据）。两者不可合并。
- **CLI 可以完全独立运行**：无 UI、无网络、无 Relay 也能跑任务（终端直用）。
- UI 主机只是**同一个 CLI 的另一个前端**，不另写一套业务逻辑。
- Typed Client API 的**唯一真源在 `src/api/`**，`shared/ui` 里的类型由它导出，不得手写。

### 1.2 分层铁律

1. **业务逻辑只允许写在 `apps/cli`**。UI 层出现「判断该不该执行」「算风险等级」「改任务状态」即为越界。
2. **`apps/server` 不做业务决策**。它只做身份、设备、票据、加密帧转发与限额。
3. **`shared/ui` 不含平台 API**。通知/推送/后台/生物识别一律走宿主 Adapter。
4. **`apps/design` 不进生产**。React 技术栈与 NSH 不兼容，交付前重写为 NSH 元素（`View`/`Text`/`List`/`NavStack`）。

---

## 2. 客户端层（Native Shell）

> NSH = [nsh.dev](https://nsh.dev/) 的 **Native Shell**：TSX 模块 + Rust runtime，用各平台原生控件绘制。
> 本文不重复它的文档，只记「我们怎么用它」。

### 2.1 运行时分层

| 层 | 内容 | 归属 |
| --- | --- | --- |
| TSX 模块 | 页面、组件、signals、Tailwind 类（NSH 原生解） | 我方（首方模块） |
| NSH Rust Runtime | Taffy 布局、渲染、reactive graph、每 view 一个 QuickJS VM | 上游 |
| 原生 View | `UIView` / `android.view.View` / `NSView` / `Direct2D` / `GtkWidget` / GPUI / HTML | 系统 |
| 宿主壳 | 启动、AppView/NshAppView/NshView 嵌入、能力授权、进程管理 | 我方 |

### 2.2 宿主嵌入方式

| 平台 | 嵌入入口 | 说明 |
| --- | --- | --- |
| iOS | `NshAppView`（`NativeShell.xcframework`） | iOS 15+ |
| Android | `NshView`（`nsh.aar`） | API 28+ |
| 桌面 | `AppView`（AppKit / Win32 / GTK4） | macOS 14+、Win10 1809+、GTK 4.14+ |
| GPUI 应用 | `AppView`（作为 GPUI view） | 可选路径 |
| Web | `createPlayer` | 静态站或嵌入页 |

- 首方模块随包内置（不签名下载），扩展模块走签名下发。
- 宿主启动时调用 `grantCapabilities` 授予最小能力集，按屏回收。

### 2.3 能力与边界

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

### 2.4 动态模块（签名下发）

- 格式：`.nshpkg`，Ed25519 签名，release key 由 offline root 签证。
- 校验：设备端验签 + 吊销检查 + 回滚保护（版本单调）。
- 沙箱：`NshLimits`（内存 / 调用时长 / 节点数）按屏类型分级配置。
- 上线前：CI 跑 `nsh check`（类型）与 `nsh test`（无头交互），未过不签名；`--trace` 采集原生操作序列做回归。

**硬约束**：`approval.*` / `grant.*` / `device.*` 这三个高危接口**不可授予**任何可下发模块。

### 2.5 Typed Client API

- 单一契约来源，类型由 Rust 侧生成（对应 `shared/ui/` 的 TS 声明）。
- 契约变更**必须**升版本，并在 git 提交与相关文档「变更记录」中留痕。
- 契约 v1 在 P0.9 冻结。

### 2.5.1 宿主桥（PallyBridge，v1）

模块与 CLI 之间**唯一通道**（模块无 loopback 网络，数据由宿主代取）：

| 方向 | 通道 | 内容 |
| --- | --- | --- |
| 宿主 → 模块 | `emit(event, JSON字符串)` | `snapshot`（任务+待审批，2s 轮询）、`modelImports`（模型候选，不含密钥）、`modelImportDone` |
| 模块 → 宿主 | `ref.command(name, args)` | `createTask`、`decideApproval`（转原生确认）、`modelImportScan`、`modelImportApply` |

硬约束：`approval.*`/`secret.*`/`model.import.apply` 的**决定与密钥**
只在宿主原生路径与 CLI 之间流动；桥只转发数据与意图（P0.11/P0.13）。

### 2.6 Platform Host Adapter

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
| Tool Registry | 工具注册、Schema、内建工具 | **`rpi-tools`** + 自研注册表 | 不直接对外暴露网络入口 |
| Task Scheduler | 排队、定时、并发上限 | 自研 | 不做审批 |
| 任务状态机 | `queued → … → succeeded` 与审批闸门 | **自研**（`runtime/`） | 不能由 session 替代 |
| Session | 对话与执行记录、崩溃恢复 | **`rpi-harness`** | 不是业务状态 |
| Policy Engine | 风险分级 R0–R3、授权判定 | **自研** | **不由模型驱动** |
| Approval Service | 审批绑定、参数哈希、过期 | **自研** | 不做动作执行 |
| Event Store | 事件持久化、`seq` 单调、schema 版本 | 自研 | 默认不存正文 |
| Connector Host | 外部连接器最小权限访问 | 自研 | 不越出资源范围 |
| Audit Log | 动作与授权的可回溯记录 | 自研 | 不落密钥与正文 |
| Secret Store | OS Keychain 封装、轮换 | 自研（`keyring`） | 不缓存明文到磁盘 |

### 3.2 调用关系（关键路径）

```mermaid
sequenceDiagram
    autonumber
    participant S as 发送方 pally CLI
    participant U as 用户
    participant C as 控制面（票据 / 撤销广播）
    participant R as 接收方 pally CLI

    S->>S: 本地检测 / 解析（原文不出本机）
    S->>S: Policy Check（R2/R3）

    alt 无持续授权
        S-->>U: 预览卡（接收方 + 字段白名单）
        U->>S: 用户确认
        S->>C: 申请一次性短时许可
        C-->>S: 许可（scope + expires_at）
    else 已有持续规则
        S->>S: 在 scope / expires_at 内放行
    end

    S->>R: E2E 加密信封（message_id · sender · recipient · created_at · expires_at · schema_version · nonce）
    R->>R: 验身份 / 签名 / 范围 / 防重放
    R->>R: 字段白名单校验 + 大小校验
    R->>R: 写本地（再查接收方权限）
    R-->>S: 双边回执 + 审计

    opt 撤销
        U->>S: 撤销规则
        S->>C: 废除许可
        C-->>R: 广播撤销（本地规则失效双保险）
    end
```


**不允许的路径**：

- Model Gateway 直接调 Tool Registry（必须经过 Policy）。
- 外部事件（主动流水线）直接调 Tool Registry（必须先 Policy Check）。
- UI 直接改 Task 状态（必须走 Runtime API 与状态机）。

### 3.3 任务状态机

```mermaid
stateDiagram-v2
    [*] --> queued
    queued --> running
    queued --> timed_out: 排队超时
    queued --> cancelled

    running --> waiting_approval: 命中 R2/R3 闸门
    running --> succeeded
    running --> failed
    running --> cancelled

    waiting_approval --> running: 批准
    waiting_approval --> rejected: 拒绝 / 过期 / 哈希不匹配
    waiting_approval --> cancelled
    waiting_approval --> interrupted: 崩溃 / 断电

    running --> interrupted: 崩溃 / 断电
    interrupted --> running: 人工或策略决定继续
    interrupted --> cancelled: 放弃

    succeeded --> [*]
    failed --> [*]
    rejected --> [*]
    cancelled --> [*]
    timed_out --> [*]

    note right of waiting_approval
        不可跳过、不可超时自动通过
    end note
    note right of interrupted
        重启恢复态，不是终态
        不自动重放副作用
    end note
```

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
| `audit.*` | 审计查询 | 低（只读） |

### 4.2 契约约束

- 所有写操作必须带 `schema_version` 与幂等键。
- 审批类接口返回的内容必须包含 `normalized_parameters_hash`，客户端不得自行计算或改写。
- **原生专用接口**（P0.11）：`approval.decide` / `secret.set` / `secret.clear`
  只接受带 `x-pally-native: 1` 头的请求。TSX 模块的可达性由宿主
  `grantCapabilities` 保证（无 loopback 网络），这道头是纵深防御。
- 任何契约变更：升版本 → 同步两端类型 → 在相关文档「变更记录」留痕。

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
> `apps/cli` **本地承载**（`device/` 模块 + `pally device …` + `/v1/auth/ticket`），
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
| ARCH-Q1 | 首方模块是否也用 `nsh package` 打包（TSX）还是 Rust 直编 | 启动与体积 | ADR 待补 |
| ARCH-Q2 | `rpi-*` 版本升级策略（九 crate 单一版本，只能整体升） | Agent Loop / 会话层 | ADR-0006 复核 |
| ARCH-Q3 | Relay 何时从 Workers 迁 Rust | 成本/延迟 | P3.4 评估 |
| ARCH-Q4 | 会话正文是否允许上云（默认不允许） | 隐私/体验 | 待产品决策 |
| ARCH-Q5 | 多 Agent DAG 的调度归属（Scheduler vs Loop） | 复杂度 | P3.2 前定 |

---

## 9. 变更记录

| 版本 | 日期 | 变更 | 作者 |
| --- | --- | --- | --- |
| v0.1.0-draft | 2026-10-22 | 从 `RPD.md` §3/§4/§6/§11 抽出系统结构 | — |
| v0.2.0-draft | 2026-10-22 | 补仓库结构、组件职责表、禁止路径、幂等、契约层、安全边界清单、待决结构问题 | — |
| v0.3.0-draft | 2026-10-22 | **校正 NSH = Native Shell (nsh.dev)**；§2 重写为运行时分层/宿主嵌入/能力分工/签名下发四块；删除全部 Tauri 引用；ARCH-Q1 改为首方模块打包方式 | — |
| v0.4.0-draft | 2026-10-22 | **校正仓库重心**：`apps/cli` = Rust Agent 运行时本体（唯一业务逻辑），desktop/mobile/web 仅 NSH 展示壳，server 仅中转；术语 `agentd` → `pally` CLI；§0 全景图重画并补「业务逻辑边界」；§1 新增内部目录与四条铁律 | — |
| v0.5.0-draft | 2026-10-22 | 补逐端技术选型（见 `SPEC-TECH-STACK.md`）；§1.1 内部目录新增 `loop/`（rpi 隔离层）与 `session/`（rpi-harness），删除 tests；§3.1 组件表新增「实现来源」列（rpi vs 自研）；ARCH-Q2 改为 rpi 升级策略 | — |
| v0.6.0-draft | 2026-10-22 | 图示统一为 Mermaid：§0 系统全景（`flowchart` 三层 + Host Adapter）、§3.2 调用关系（含禁止路径标注）、§3.3 任务状态机（`stateDiagram-v2`）、§6 Federation 共享（`sequenceDiagram`）；内容语义不变，仅换作图语言 | — |
| v0.7.0-draft | 2026-10-22 | CHANGELOG 暂停维护（正式版起记录）：§2.5 / §4.2 契约变更留痕改为 git 提交 + 文档「变更记录」；§1 目录注释更新 | — |
| v0.8.0-draft | 2026-10-22 | 删除 `docs/archive/`（PRD 1.0 原始存档，溯源走 git 历史）；§1 目录树移除对应行 | — |
| v0.9.0-draft | 2026-10-22 | P0.11 落地：§4.1 契约表新增 `secret.*`（原生专用、永不回明文）；§4.2 新增「原生专用接口」约束（`x-pally-native: 1` 纵深防御，真正边界是宿主能力授予） | — |
| v0.10.0-draft | 2026-10-22 | P0.12 落地：§5.1 补「P0 形态」注——最小控制面（设备注册 + 短期连接票据）由 `apps/cli` 本地承载，`apps/server` 只放契约同形骨架（P1.1 迁 D1）；§4.1 的 `device.*` 由此有实现 | — |
| v0.11.0-draft | 2026-10-22 | P0.13 落地：§2.5.1 固化宿主桥协议 v1（snapshot / 命令面，含模型配置导入）；模型配置导入是 ADR-0001 **BYOK** 的第一个实现（BYOM 指自带机器，与本功能无关） | — |
