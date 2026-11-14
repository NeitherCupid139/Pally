# ARCHITECTURE — 个人 Agent 系统结构

| 字段 | 值 |
| --- | --- |
| 文档编号 | PALLY-ARCH |
| 状态 | 生效 |
| 负责 | 系统结构：有哪些部件、边界在哪、谁调谁 |
| 不负责 | 行为约束与验收标准（`PRD.md`）；逐端选型（`TECH_STACK.md`）；逐端点契约（`API_SPEC.md`） |
| 上游 | `PRD.md` §3、§4、§6、§7、§11；ADR-0002、ADR-0003、ADR-0004、ADR-0005、ADR-0006、ADR-0014 |
| 下游 | `AGENT_RUNTIME.md`、`API_SPEC.md`、`DATA_MODEL.md`、`ROADMAP.md`、`docs/adr/` |

> 本文只写**结构**（部件、边界、调用关系）；行为约束与验收标准见 `PRD.md`，
> 为什么这样取舍见 `docs/adr/`。三者冲突时，以 `PRD.md` 的需求为准，架构需改。
>
> 状态机定义在 `PRD.md` §4.4，跨 Bot 时序在 `PRD.md` §5.3，本文只引用不复制。

---

## 0. 系统全景

> 一句话：**`apps/cli` 是唯一的后端与业务层；其他都是展示（UI 壳）与中转（server）。**

```mermaid
flowchart TB
    subgraph SHOW["展示层（无业务逻辑）"]
        direction TB
        HOSTS["Desktop（macOS · AppKit） · Mobile（iOS · UIKit）"]
        TSX["TSX 模块（Native Shell / NSH）"]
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
            C4["Audit Log · Secret Store · Plugin Host"]
        end
        STORE["存储：SQLite（本地）/ D1（Cloudflare 托管，SQLite 方言，ADR-0039）· 密钥：OS Keychain<br/>无 UI 也能独立运行（终端直接可用）"]
        DESC --> COMP --> STORE
    end

    subgraph RELAY["中转层（apps/server，无业务决策）"]
        direction TB
        CP["控制面：Auth/Account · Device · Permission/Billing · 连接票据"]
        DP["数据面：Durable Objects（WebSocket Relay，仅转发加密帧）"]
        DS["数据服务：D1（已绑）· R2 / KV（未绑）"]
        CP --> DP --> DS
    end

    NORELAY["明确不做：不理解任务语义 · 不做审批 · 不存会话正文 · 不存模型 Key"]
    RELAY -.-> NORELAY
    RT -->|"IPC（loopback）· HTTPS · WSS"| ADAPTER
    ADAPTER --> CORE
    CORE <-->|"出站加密长连接（直连优先，失败回退）"| RELAY
```


NSH 指 [nsh.dev](https://nsh.dev/) 的 Native Shell。上图只画已接入的宿主壳（macOS / iOS）；
Android、Windows、Linux、Web 端尚未建壳（六端范围见 ADR-0038）。

**四条硬边界**：

1. **业务逻辑边界**：只存在 `apps/cli`。UI 与 server 里出现业务判定即为越界。
2. **UI 与 Runtime 边界**：UI 关闭不影响任务与策略；TSX 模块只在 NSH runtime 里跑（ADR-0003）。
3. **本地与云边界**：模型 Key 与正文默认不出本机；上云的只有必要元数据与加密帧（ADR-0004）。
4. **可信与不可信边界**：对方 Bot 内容、下发模块一律按不可信输入处理（ADR-0005）。

**核心实现原则：复用优先（Reuse-First）**：凡是 `rpi-*` 生态或成熟开源已有标准实现的能力（如目标跟踪、计划模式、会话待办、结构化提问、外部检索、MCP 适配等），一律优先直接引入现成 crate 复用，禁止自研重复轮子。系统自身只做极薄的胶水层：经 `loop/` 模块适配并穿过 `wrap_builtin` / `Executor` 挂载统一策略与审计。

---

## 1. 仓库结构

**先记住一句话：这个仓库只有一个地方有业务逻辑 —— `apps/cli`。**
其余全部是**展示层**（`desktop` / `mobile` + `shared/ui`）与**中转**（`server`）。

| 目录 | 本质 | 权重 | 说明 |
| --- | --- | --- | --- |
| `apps/cli` | **Rust Agent 运行时本体** | ★★★ 核心 | `pally` CLI：Agent Loop、任务状态机、Policy/Approval、工具、存储、跨端连接全在这一层 |
| `apps/desktop` | NSH 宿主壳（macOS） | ☆ | 只负责启动、嵌入 view、平台能力，零业务逻辑 |
| `apps/mobile` | NSH 宿主壳（iOS） | ☆ | 同上；Android 壳未建 |
| `apps/web` | NSH 宿主壳（HTML） | ☆ | 同上（HTML 后端）；目录未建，仓库中无此目录 |
| `shared/ui` | NSH TSX 模块 | ☆ | 页面与交互，被上面两个宿主共享 |
| `shared/components` | Layer 3 组件库 | ☆ | 液态玻璃外壳（工具栏 / 玻璃条 / 按钮 / 面板 / 侧栏 / 浮层），原生优先；另有**图标**（lucide 1.62.0 全量数据 + `Icons` 组件，苹果平台按白名单走 SF Symbol）；供画廊与 `shared/ui` 共用 |
| `apps/gallery` | 组件画廊（开发用） | ☆ | 独立 app（`nsh run` 可开，desktop / mobile 编进二进制供开发菜单打开），版式 1:1 对照 Fumadocs 文档站（侧栏 / 文档面板）；图标苹果平台走 SF Symbol、其它平台画 lucide；不进生产路径 |
| `apps/server` | **中转** | ☆ | 控制面（D1：设备 / 票据）+ 数据面（TunnelDO），转发加密帧，不做业务决策、不存正文 |

```
Pally/
├── Cargo.toml      # 顶层 workspace（members: apps/cli + apps/desktop；profile 收在根）
├── Cargo.lock      # workspace 依赖锁（入库）
├── .nsh-version    # nsh 版本锁单一真源（apps/desktop/build.rs 与 apps/mobile/scripts/sync.sh 同读）
├── nsh             # 仓库级 nsh 命令路由脚本（run / check / build / test）
├── apps/
│   ├── cli/        # ★ 后端本体：Rust Agent Runtime（`pally` CLI）
│   ├── desktop/    # NSH 宿主壳（macOS / AppKit；Windows / Linux 后端未建）
│   ├── mobile/     # NSH 宿主壳（iOS；Android 壳未建）
│   ├── gallery/    # 组件画廊：Fumadocs 版式（独立 app，不进生产路径）
│   └── server/     # 仅中转：控制面（D1）+ 数据面（TunnelDO）
├── shared/
│   ├── components/ # Layer 3 组件库：液态玻璃外壳 + Kit 组件套件（kit/）+ 图标
│   ├── host-capabilities.json # 宿主授予模块的能力清单（单一真源，两端同读）
│   └── ui/         # NSH TSX 模块（nsh + nsh/*；禁 react/react-dom）
└── docs/
    ├── README.md        # 文档中心索引（读什么、约定、维护规则）
    ├── PRD.md           # 需求（唯一权威）
    ├── ROADMAP.md       # 路线图与退出标准
    ├── ARCHITECTURE.md  # 本文：结构
    ├── TECH_STACK.md    # 逐端技术选型
    ├── AGENT_RUNTIME.md # 运行时实现地图与 rpi 边界
    ├── DATA_MODEL.md    # 实体、表结构、事件与迁移
    ├── API_SPEC.md      # Typed Client API 与宿主桥契约
    ├── PROTOCOL.md      # 数据面线路协议
    ├── PERMISSIONS.md   # 授权、风险分级与审批
    ├── MULTI_AGENT.md   # 多任务、跨 Bot 与多 Agent 编排
    ├── TESTING.md       # 测试策略与验收门禁
    ├── MATRIX.md        # 跨端验收矩阵
    ├── ACCEPTANCE-RUNBOOK.md # 剩余人工验收执行手册
    ├── DEPLOYMENT.md    # 构建、部署与运维
    ├── COST-MODEL.md    # 单用户成本口径
    ├── PUBLIC-COPY.md   # 对外文案口径与禁语
    └── adr/             # 架构决策记录
```

### 1.1 `apps/cli` 内部结构

```
apps/cli/
├── src/
│   ├── main.rs         # 开源发行版入口：`pally::cli::main(Vec::new())`（零插件）
│   ├── lib.rs          # 库入口（模块公开面、`VERSION` / `CONTRACT_VERSION`）
│   ├── cli/            # clap 定义与薄分发（`cli/mod.rs` + `cli/commands/` 按命令族拆分）
│   ├── config.rs       # 配置读写（含模型选择持久化）
│   ├── error.rs        # 统一错误类型
│   ├── logging.rs      # tracing 脱敏 writer
│   ├── util.rs         # 跨模块共用的小工具（now_ms 等，单一真源）
│   ├── runtime/        # 任务状态机、Task Scheduler（scheduler.rs：DAG 准入与失败传播）
│   ├── loop/           # rpi-* 的唯一隔离层（模块名 `engine`）
│   ├── policy/         # Policy Engine（R0–R3）、Grant 求值
│   ├── approval/       # Approval Service、参数哈希、幂等键
│   ├── model/          # Model Gateway（rpi-ai StreamFn 适配）+ import.rs（模型配置一键导入）
│   ├── tools/          # Tool Registry、Executor 受控包装、内建工具与连接器（mail / reminders / calendar）
│   ├── mcp/            # MCP 客户端（stdio / Streamable HTTP），外挂工具仍走 tools 的策略 / 幂等 / 审计
│   ├── skills.rs       # 全局技能指令包（`<data_dir>/skills.json`），启用后拼进系统提示词
│   ├── session/        # rpi-harness 接入：session 树、JSONL、崩溃恢复
│   ├── account/        # 账户登录（Better Auth 直连 OAuth + 本机回环一次性令牌、会话缓存、登出；ADR-0017）
│   ├── device/         # 设备注册与短期连接票据（最小控制面，本地承载）
│   ├── store/          # SQLite：Task / Event / Approval / Federation 表 + schema 迁移
│   ├── secret/         # OS Keychain 封装、轮换
│   ├── api/            # Runtime API（axum，`server.rs` 路由）+ Typed 契约导出
│   ├── plugin/         # 开源核心与闭源插件的唯一接缝（ADR-0014）
│   ├── federation/     # 跨 Bot：身份、信封、验签、防重放
│   ├── proactive.rs    # 主动服务流水线（Source → Normalize → … → Suggest）
│   ├── project.rs      # 项目（个人工作区）：归属解析 + 共享上下文渲染（ADR-0034）
│   ├── craft/          # Craft：模型现写的 NSH 小应用（TSX → 宿主可原地加载的 ES module，ADR-0037）
│   ├── relay_agent.rs  # Relay 出站端：`pally serve` 经 Relay 暴露本机 IPC
│   ├── reconnect.rs    # 断线退避重连（纯状态机，时钟与随机可注入）
│   ├── ipc_client.rs   # 终端 → 运行中的 `pally serve` 的本机 IPC 客户端
│   ├── e2e.rs          # 帧体端到端加密（Relay 只见密文）
│   └── nat.rs          # NAT 映射行为探测（STUN）
├── Cargo.toml          # 直接依赖 rpi-agent / rpi-ai / rpi-tools / rpi-harness / rpi-extensions；生态扩展以 cdylib 安装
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
4. **React 技术栈不进生产**。交付 UI 只有 NSH 元素（`View`/`Text`/`List`/`NavStack`）。
5. **商业能力只能以插件形式接入，不进开源核心**（ADR-0014）：计费 / 配额 / 订阅 / Managed 一律是私有仓库里的插件 crate，经 `pally::plugin` 的挂点参与；开源仓库 `grep` 不到任何收费逻辑。

### 1.3 开源核心与闭源插件的边界（ADR-0014）

边界放在 **Rust crate 层、编译期静态链接**：开源仓库 = `pally` 库 + `pally::plugin` 挂点 API + `pally::cli::main(plugins)` + 零插件的默认 `main.rs`；私有仓库 = 插件 crate + 十行 `main.rs` 编出商业发行版，靠 `plugin::API_VERSION` 相等对齐（不等即启动失败）。

插件 = **声明**（`requires`：`StoreRead` / `Runtime`；`provides`：单一来源）+ **挂点**（用量汇、准入、工具、Source、`/v1/x/<id>` 端点、`pally x <id>` 子命令、生命周期、功能开关）。不变量：插件**只能拒不能放**（风险等级与审批仍由核心独断）、工具与内建同路过 `Executor`、功能开关只影响展示；`[plugins] disabled` 不重编即可关插件。安全侧详见 `PERMISSIONS.md` §13；与 `rpi` 扩展、动态工具插件、MCP 的分工见 ADR-0014 D6。

---

## 2. 客户端层（Native Shell）

> NSH = [nsh.dev](https://nsh.dev/) 的 **Native Shell**：TSX 模块 + Rust runtime，用各平台原生控件绘制。
> 分层职责见 `PRD.md` §3.1；本文不重复它的文档，只记「我们怎么用它」。

### 2.1 宿主嵌入方式

| 平台 | 嵌入入口 | 本仓库现状 |
| --- | --- | --- |
| iOS | `NshAppView`（`NativeShell.xcframework`） | `apps/mobile` 已接入（iOS 15+） |
| 桌面 macOS | `AppView`（AppKit） | `apps/desktop` 已接入（macOS 14+） |
| Android | `NshView`（`nsh.aar`，API 28+） | 壳未建 |
| 桌面 Windows / Linux | `AppView`（Win32 / GTK4） | 壳未建 |
| Web | `createPlayer` | 未接入 |

- 首方模块随包内置（不签名下载），扩展模块走签名下发。
- 宿主启动时调用 `grantCapabilities` 授予最小能力集，按屏回收。
- **产物预览由宿主原生 WKWebView 承担**（ADR-0018 / ADR-0019）：模块发 `previewArtifact` 命令，
  宿主校验后打开：
  - 文件模式（`{ path }`）：绝对路径、canonicalize 后落在 `work_dir` 内、普通文件、扩展名
    `.html`/`.htm`、≤ 20 MiB；载入只授予该文件所在目录的读权限，并拒绝一切非 `file:` 导航。
  - URL 模式（`{ url }`，本地 dev server）：`http` + 字面回环地址 `127.0.0.1` / `[::1]` + 显式端口、
    无 userinfo；载入只放行与目标 origin 完全一致的导航。
  `webview` **不进入**模块的能力授予面（`shared/host-capabilities.json` 不含它，`grant_tests` 仍断言缺席）。
  预览页与 CLI 进程、NSH 沙箱完全隔离：不携带 `x-pally-token`、不读 `ipc.json`、不持有任何 CLI 凭据。

### 2.1.1 宿主 grant 清单（当前授予项）

模块被授予的能力的**单一真源**是 `shared/host-capabilities.json`（macOS 由
`apps/desktop/src/main.rs` 以 `parse_capabilities(GRANTED)` 作为 `Policy.granted` 装入；
iOS 由 `apps/mobile/scripts/sync.sh` 拷同一份进应用资源）。当前内容：

| 项 | 值 | 说明 |
| --- | --- | --- |
| `clipboard` | `true` | 允许剪贴板读写 |
| `network.hosts` | `["images.unsplash.com", "tile.openstreetmap.org"]` | 显式主机白名单（地图底图瓦片，ADR-0022）；**不含** loopback |

**明确未授予的高危项**（缺省即拒绝，`apps/desktop/src/main.rs` 的 `grant_tests` 逐项断言）：
`webview`、`statusBar`、`openUrl`、`keychain`、`fs`、`process`；网络白名单不得含
`127.0.0.1` / `localhost` / `::1`。

后果（源码级）：`nsh-core` 的 `Access::each` 取「声明 ∩ 授予」，未授予的 scheme 会被
`deny` → `access_denied`。`shared/ui` 已移除 `openUrl` 声明，外链改走宿主
`openExternal` 命令：`apps/desktop/src/external.rs` 做 scheme 白名单后调 `NSWorkspace`，
不把 `openUrl` 能力授予模块（ADR-0007）。

`webview` 缺席是刻意的（ADR-0018）：产物预览由宿主原生 WKWebView 承担，模块**没有**浏览器能力；
预览校验与导航策略也只在宿主侧，模块发一条 `previewArtifact` 命令即可，失败不回 UI。
同一口径的宿主组件还有两个：`PallyMap`（ADR-0026，地图卡）与 `PallyDiagram`（ADR-0036，Mermaid
图表）——页面都是构建期内联的壳内资源，不拉远程脚本、不碰 loopback / 密钥，模块经能力探针分流
（`PallyComponentsCapability`；探针元素由 `shared/ui` 的壳挂载一次，宿主没注册时是空视图，
`hasNative(...)` 恒 false，分流回落 TSX）。

### 2.2 能力与边界

| 类型 | NSH 提供 | 宿主自己实现 |
| --- | --- | --- |
| 网络 | `fetch`、`AbortController`、流式响应（需声明 network 能力） | 与 `pally` CLI 的 IPC/鉴权 |
| 存储 | `Storage`（`nsh` 导出；按 key 存字符串，跨启动，上限 5 MB） | 与 `pally` CLI 的状态同步与冲突处理 |
| 剪贴板 | `nsh/clipboard` | 敏感内容禁止入剪贴板策略 |
| 快捷键 | `keymap`（`nsh` 导出，`bind("mod+k", …)`） | 快捷键与审批流程绑定 |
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
- 上线前：本地门禁用 `nsh check`（类型）与 `nsh test`（无头交互），未过不签名；`--trace` 采集原生操作序列做回归。

**硬约束**：`approval.*` / `grant.*` / `device.*` 这三个高危接口**不可授予**任何可下发模块。

### 2.3.1 Craft（模型现写的应用，原地加载，ADR-0037）

第三条加载路径（前两条见 §2.1：首方随包内嵌、第三方签名下发）：**模型当场写的界面**。

| 环节 | 谁做 | 事实 |
| --- | --- | --- |
| 写 | 模型（`write`，工作区内） | `<work_dir>/craft/<app-id>/App.tsx`；只用 NSH 原生元素，无 npm / 无网络 |
| 编译 | CLI（`craft_build` 工具 / `pally craft build`） | 官方 `nsh-bundler`（`=0.5.0`）→ 单文件 ES module，落 `<app-id>/build/` |
| 给 | CLI 端点 | `GET /v1/craft`（清单）、`GET /v1/craft/bundle?id=`（**原生专用**） |
| 加载 | 宿主壳 | macOS `AppView::load` 在同一 view 里替换正在跑的应用；**不重启、不新进程**；退回时重新 load 主产物 |
| 授予 | 宿主壳 | `Policy.granted = {}`（空集）、app id `dev.pally.craft.<id>`、资源根 = 应用目录 |
| 取数 | 受限桥 `PallyCraft` | 只有 `openExternal` / `previewArtifact` / `craftExit`；craft 期间 `PallyBridge` 不投递任何快照 |

形态上它与两条既有路径都不同：不是首方代码（不进构建期内嵌），也不是待发布的下发包（不签名、不装包）。
它的安全基线是**空授权面 + 无数据通道**——界面是它的全部能力，动作照常过 Policy / 审批（`PERMISSIONS.md`）。

**两种形态**（ADR-0037 D7）：本表是**形态一（NSH TSX）**，已落地；**形态二（宿主 WKWebView 承载模型现写的本地网页）**
是候选、未决——它表达力与媒体能力更强（`<audio>` / Canvas / 库生态），但在 iOS 上还缺一条文件通道，
且要先按 ADR-0037 D8 另开 ADR（改写铁律 7 的例外清单）。iOS 上形态一只差「取文本 → 落沙盒 → `loadBundle`」这一步。

### 2.4 Typed Client API

- 单一契约来源，类型由 Rust 侧生成（对应 `shared/ui/` 的 TS 声明）。
- 契约版本 `v1`（`CONTRACT_VERSION = 1`）**只增不改**：加法变更在同版本内追加端点；
  **不兼容变更必须升主版本**。任何变更都要同步两端类型、更新契约快照，并在 `API_SPEC.md` 留痕。

### 2.4.1 宿主桥（PallyBridge，v1）

模块与 CLI 之间**唯一通道**（模块无 loopback 网络，数据由宿主代取）：

| 方向 | 通道 | 内容 |
| --- | --- | --- |
| 宿主 → 模块 | `emit(event, JSON字符串)` | 快照与导入结果等事件（清单见 `API_SPEC.md` §9.1） |
| 模块 → 宿主 | `ref.command(name, args)` | 建任务、审批决定、模型导入等命令（清单见 `API_SPEC.md` §9.2） |

硬约束：`secret.*` / `model.import.apply` 的**密钥**只在宿主原生路径与 CLI 之间流动；
`approval.*` 的决定由应用内 Kit 审批弹窗采集（ADR-0035），桥只转发「批准 / 拒绝 +
二次认证」意图，风险与放行仍由 CLI 独断。

> **实现口径**：`PallyBridge` 是数据桥（0×0 隐形视图，只转发 CLI 快照与意图），
> 字段与命令形状按 `API_SPEC.md` §9 的契约。桌面壳只注册它（`apps/desktop/src/bridge.rs`）；
> iOS 壳另注册 Layer 3 玻璃组件（`PallyComponents` 与 prominent 玻璃按钮，`PallyGlassComponents.swift`）。
> 其余界面 100% 是 TSX + `shared/components` 的 Kit；未注册的原生元素由 TSX 自绘（`hasNative(...)` 探测为 false）。

### 2.5 Platform Host Adapter

每个平台一个实现，暴露同一组能力接口：

```
notifications  · background     · push        · files
biometrics     · keychain       · deepLink    · updater
```

- 这些能力**不经 NSH 沙箱**，由宿主原生代码直接提供。
- 密钥等高风险界面用宿主原生组件渲染，不走 TSX 模块：
  macOS `apps/desktop/src/panels.rs`（NSAlert 流）、iOS `SecretsViewController`。
  审批的确认交互按 ADR-0035 走应用内 Kit 弹窗（模块提交意图，CLI 做风险与哈希复核）；
  桌面菜单「审批…」与 iOS 首页「审批」入口仍是原生面板（R3 原生二次认证）。
- 平台能力缺失时必须**显式降级**，不允许静默失败。

当前已落地：密钥原生面板、审批的应用内 Kit 弹窗（菜单入口仍原生）、本机 IPC（含 Relay 回退）、macOS 原生通知 + Dock 徽标、菜单栏托盘 / 关窗驻留、单实例、`openExternal` 外链、Sparkle 更新接线（ADR-0028）。后台、APNs 远端推送、文件选择器、deepLink 仍无实现（移动端 backlog）；iOS 本地通知 feed 与全部桥命令已接。

---

## 3. `pally` CLI（Rust Agent Runtime，`apps/cli`）

> 这是**仓库的主体**。其他目录都是它的前端或中转。
> 它必须能在无 UI、无网络、无 Relay 的情况下独立跑完一个任务。

### 3.1 组件职责

| 组件 | 职责 | 实现来源 | 明确不做 |
| --- | --- | --- | --- |
| Runtime API | 对外 IPC/HTTP 入口，鉴权与原生专用头 | 自研（axum，仅 loopback） | 不做业务决策 |
| Agent Loop | 规划、调模型、调度工具 | **`rpi-agent`**（经 `loop/` 隔离） | 不推进业务状态机、不判定风险 |
| Model Gateway | Provider 适配、超时、用量 | **`rpi-ai`**（`StreamFn`） | 不持有明文 Key（走 Secret Store）；无重试循环 |
| Tool Registry | 工具注册、Schema、内建工具 | **`rpi-tools`** + **`rpi-*` 插件** + 自研注册表 | 不直接对外暴露网络入口 |
| MCP 客户端 | 接入用户自装的外部 MCP server（stdio / Streamable HTTP，工具 + `resources` / `prompts`） | 自研（`mcp/`） | 不越过 `tools` 的策略 / 幂等 / 审计 |
| Task Scheduler | 任务编排与 DAG 准入（依赖准入 / 失败传播） | 自研（`runtime/`、`runtime/scheduler.rs`） | 不做审批；无持久队列与并发限流 |
| 任务状态机 | `queued → … → succeeded` 与审批闸门 | **自研**（`runtime/`） | 不能由 session 替代 |
| Session | 对话与执行记录、崩溃恢复 | **`rpi-harness`** | 不是业务状态 |
| Policy Engine | 风险分级 R0–R3、授权判定 | **自研** | **不由模型驱动** |
| Approval Service | 审批绑定、参数哈希、过期 | **自研** | 不做动作执行 |
| Event Store | 事件持久化、`seq` 单调、schema 版本 | 自研 | 默认不存正文 |
| Connector Host | 外部连接器最小权限访问 | 自研（能力由 `tools/` 承担，无独立目录） | 不越出资源范围 |
| Audit Log | 动作与授权的可回溯记录 | 自研 | 不落密钥与正文 |
| Secret Store | OS Keychain 封装、轮换 | 自研（`keyring`） | 不缓存明文到磁盘 |
| Federation | 跨 Bot 身份、信封、验签、防重放 | 自研（`federation/`） | 不把信封变成工具调用 |
| Plugin Host | 开源核心与商业插件的接缝 | 自研（`plugin/`，ADR-0014） | 插件只能拒不能放 |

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

- 非法转移一律拒绝（`TaskState::transition` 报 `IllegalTransition`）；合法转移与 `state_changed` 事件同事务落库。
- `waiting_approval` 不可被跳过或超时自动通过（NFR-REL-2）。
- 重启后处于 `interrupted` 的任务**不自动重放副作用**。

### 3.4 幂等与副作用

| 概念 | 规则 |
| --- | --- |
| 幂等键 | 每个有副作用的工具调用携带稳定幂等键（`task_id` + `step_seq` + `params_hash`，`step_seq` 每次执行前递增） |
| 未知结果 | 不建模为独立状态：调用失败时不记幂等结果，落 `unknown:` 标记；下次同参调用升级为人工确认 |
| 重试 | 无自动重试循环；仅当工具声明可重试时，同参调用照常放行 |
| 外部不可幂等 | 用 `retryable = false` 表达（`mail_*` 与 MCP 外挂工具）；触发人工确认闸门 |

### 3.5 存储

| 数据 | 本地 | 托管（未实现，ADR-0039） |
| --- | --- | --- |
| 任务/事件/审计 | SQLite | D1（Cloudflare，SQLite 方言） |
| 会话正文 | 本地 JSONL（`<data_dir>/sessions/<task_id>.jsonl`，默认不上云） | 可选，按用户开关（未实现） |
| 密钥 | OS Keychain（无 Keychain 时降级为进程内内存） | 托管 Secret 后端（未实现） |
| Schema | 手写 SQL 迁移 + `PRAGMA user_version`（当前 15） | 同（方向，未实现） |

- 库级迁移版本记在 `PRAGMA user_version`，事件表另有 `schema_version` 列；迁移只向前追加，不支持隐式降级。

---

## 4. 契约层（Typed Client API）

> 逐端点契约（传输、鉴权、请求/响应、错误码、版本规则）见 [`API_SPEC.md`](API_SPEC.md)；
> 本节只记结构侧约束。

### 4.1 面向客户端

| 方法族 | 用途 | 风险 |
| --- | --- | --- |
| `conversation.*` | 会话与消息：无端点（会话正文默认只在本地，`API_SPEC.md` §4） | 低 |
| `task.*` | 创建/查询/取消/恢复/放弃任务，DAG 依赖与调度 | 中（写操作） |
| `approval.*` | 列出、批准、拒绝 | **高** |
| `policy.*` | 风险试算（纯预览，不执行、不落审计） | 低（只读判定） |
| `grant.*` | 不新增方法族：授权由 `federation.rule` / `federation.permit` 与审批承担 | —（不新增） |
| `connector.*` | 连接器授权（connect / disconnect）与只读列表；写操作走工具 | 中 |
| `device.*` | 设备注册、列表、撤销、心跳、公钥 | **高** |
| `diagnostics` | 汇总本机服务、Relay、设备配对、连接器与系统权限状态 | 低（只读）；恢复动作由用户主动触发 |
| `auth.ticket` | 换取短期连接票据（凭据即鉴权）；`federation.deliver` 另走对端投递证明 | **高** |
| `secret.*` | 密钥状态/设置/清除（原生专用，永不回明文） | **高** |
| `model.import.*` | 扫描/导入本机模型配置（原生专用，不回传密钥） | **高** |
| `sync.*` | 事件续传：游标查询、ack、最新位置 | 低 |
| `suggest.*` | 主动服务建议的列出与处置（accept 只建任务，不执行） | 中 |
| `federation.*` | 跨 Bot 投递、收件箱、对端与规则 | **高** |
| `usage` / `plugins` / `resources` / `deliverables` | 用量汇总、已装插件与功能开关、本机资源只读事实、任务交付文件 | 低（只读） |
| `audit.*` | 审计查询 | 低（只读） |

### 4.2 契约约束

- 所有请求带公共 `RequestMeta`（`schema_version` + 可选 `idempotency_key` + 调用方标识）；同一次用户意图的重试必须复用同一幂等键。
- 审批类接口返回的内容必须包含 `normalized_parameters_hash`，客户端不得自行计算或改写。
- **原生专用接口**：`approval.decide` / `secret.set` / `secret.clear` /
  `device.register|list|revoke|pubkey` / `model.import.scan|apply` / `suggest.decide` /
  `federation.send|share|mark-read|rules|rule/revoke` / `diagnostics.run`
  只接受带 `x-pally-native: 1` 头的请求（缺头返回 `native_only`）；`secret.status` 与
  `device.heartbeat` 只要求普通鉴权。TSX 模块的可达性由宿主
  `grantCapabilities` 保证（无 loopback 网络），这道头是纵深防御。
- 权限中心是 UI 分节（宿主设置桥的 `permissions.*` 操作别名，不是独立 HTTP API），只从 CLI 的设备列表、最小 Federation 规则视图与现存连接器快照读取状态；撤销仍调用原生专用 API。诊断由 CLI 查询持久化 / 运行态事实并把底层异常映射成固定状态文案，宿主只转发请求、UI 只展示结果与用户主动选择的恢复动作；复制报告不得包含凭据或消息内容。未持久化的策略 `Grant` 不得在 UI 伪装成可撤销授权。
- 任何契约变更：升版本或加法追加 → 同步两端类型 → 更新契约快照（`apps/cli/tests/fixtures/contract-v1.ts`，由 `contract_snapshot` 测试逐字锁定；更新命令 `PALLY_UPDATE_CONTRACT=1 cargo test --test contract_snapshot`，评审只允许新增行）与 `API_SPEC.md`。

---

## 5. 云侧

### 5.1 控制面（Workers / HonoJS）

| 能力 | 说明 | 不存 |
| --- | --- | --- |
| Auth/Account | 账户与登录态 | 模型 Key |
| Device | 设备注册、公钥、心跳、轮换/撤销 | 会话正文 |
| Permission/Billing | 授权元数据、订阅与配额 | 正文 |
| 连接票据 | 短期票据，用于建立数据面连接 | 长期凭证 |

> **两条路径并存**：`apps/server` 的控制面（D1：`devices` / `kv` 表，设备注册 + `POST /v1/auth/ticket`
> 票据签发）已实现并部署到 Cloudflare（Worker `pally-server` + D1 `pally-control`，见 `DEPLOYMENT.md` §5）；`apps/cli` 的 `device/` 模块承载**本地**最小控制面（`pally device …` +
> `POST /v1/auth/ticket`），与 server 契约同形。本地路径不经过 server：
> Relay / server 完全不可用时 CLI 本地闭环不降级。

### 5.2 数据面（Durable Objects）

- 每设备一个 `TunnelDO`（反向隧道）；只转发**加密帧**，做限额与背压。
- 连接上下文：`device_id`、`instance_id`、协议版本、`connection_id`、`last_acked_seq`。
- **不是**任务状态存储；Relay 全挂时本地仍可恢复。

### 5.3 数据服务

| 服务 | 用途 | 一致性要求 | 绑定现状 |
| --- | --- | --- | --- |
| D1 | 账户、设备、业务元数据（`devices` / `kv` 两张表） | 强一致（关系型） | `wrangler.toml` 已绑 `DB` |
| R2 | 文件对象 | 最终一致 | 未绑定 |
| KV | 缓存、非强一致配置 | 最终一致 | 未绑定 |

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
        TE["ToolExecutor（tools::Executor）"]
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
| 本地 API | 客户端请求 | 仅 loopback（UDS 路径起 0600 socket 转发到 loopback TCP，公网地址被配置层拒绝）+ 会话鉴权 + 固定窗口限流 |
| Tool 调用 | 模型产出参数 | Schema 校验 + Policy 判定 + 幂等键 |
| Connector | 外部数据 | 最小权限、路径/Schema 校验、防穿越注入 |
| Federation | 对方 Bot 消息 | 全量不可信输入、白名单、大小限制、防重放 |
| 动态 UI | 下发 TSX 模块 | NSH Ed25519 验签 + 吊销 + 回滚保护 + QuickJS 沙箱 + `grantCapabilities` 最小集 |
| 产物预览 | `work_dir` 内的 HTML 文件 / agent 起的回环 dev server URL | 宿主原生 WKWebView。文件模式：绝对路径 canonicalize 后必须在 `work_dir` 内 + 普通文件 + 只收 `.html`/`.htm` + ≤ 20 MiB；只授予该文件所在目录读权限；拒绝一切非 `file:` 导航。URL 模式（ADR-0019）：只收 `http` + 字面回环地址 + 显式端口，导航限于目标 origin。预览页无 token / 无 CLI 凭据（ADR-0018 / ADR-0019） |
| 日志 | 全链路 | 不落密钥与正文 |

---

## 8. 待决结构问题

| 编号 | 问题 | 影响 | 归属 |
| --- | --- | --- | --- |
| ARCH-Q2 | `rpi-*` 版本升级策略（核心 `rpi-agent` / `rpi-ai` / `rpi-tools` / `rpi-harness` / `rpi-extensions` 同版 `0.7.1`；生态扩展以 cdylib 加载、ABI 4，不进依赖树） | Agent Loop / 会话层 | ADR-0006、ADR-0032 复核 |
| ARCH-Q4 | 会话正文是否允许上云（默认不允许） | 隐私/体验 | 待产品决策 |

结构问题的归属（决定写进对应 ADR，本文只留索引）：ARCH-Q1 → ADR-0007（首方模块 `nsh build` 内嵌，第三方签名包）；ARCH-Q3 → ADR-0010（Relay 迁 Rust 的 C1–C4 判据）；ARCH-Q5 → ADR-0009（DAG 准入归 Scheduler，Loop 只在准入后被调用）。
