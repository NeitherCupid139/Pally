# PRD — 个人 Agent 产品需求文档（需求、边界与权限的唯一权威）

| 字段 | 值 |
| --- | --- |
| 文档编号 | PALLY-PRD |
| 状态 | 生效 |
| 负责 | 要什么：产品定位与原则、运行模式与商业假设、NSGo 跨端要求、Runtime 行为约束、权限与助理间共享、Relay 边界、数据与主动服务、NFR 编号、上线前问题的结论 |
| 不负责 | 结构与契约（`ARCHITECTURE.md`）、逐端选型（`TECH_STACK.md`）、交付顺序与状态（`ROADMAP.md`）、取舍理由（`docs/adr/`） |
| 上游 | 用户需求与产品决策；本仓无上游文档，取舍理由见 `docs/adr/` |
| 下游 | `ROADMAP.md`、`ARCHITECTURE.md`、`TECH_STACK.md`、`MATRIX.md`、`PERMISSIONS.md`、`DATA_MODEL.md`、`adr/` |

> **阅读顺序**：先读 §0 关键决策，再读 §1–2 定位与商业模式，§3–4 为 UI 与运行时，
> §5–6 为权限与连接（风险最高），§7–8 为数据、主动服务与 NFR，§9–11 为里程碑指向、上线前问题的结论与技术栈。
>
> **编号约定**：`PRD-x.y` 指章节，`NFR-*` 指非功能验收编号，`ADR-000N` 指 `docs/adr/` 下的架构决策记录。
>
> **本文职责**：写「要什么」。结构与契约见 `ARCHITECTURE.md`，逐端选型见 `TECH_STACK.md`，
> 取舍理由见 `docs/adr/`。同一张图或同一张表只在一处出现，其余位置给链接。

---

## 0. 关键决策

1. **BYOM = Bring Your Own Machine**（用户自己的机器：本地设备或自托管服务器）；BYOK（自带模型 API Key）分别定义，不混用，二者可组合。**不设 BYOS**——自托管部署只是 BYOM 换一台主机。→ ADR-0001
2. **Go 是运行时与安全边界的核心**；LLM 框架只作为模型/工具抽象，不把任务状态机、权限系统和持久化完全交给框架。→ ADR-0002、ADR-0006
3. **NSGo = [Native Shell](https://nsgo.dev/)** 作为主 UI 与唯一**业务** JS 运行时：TSX 模块 + Go runtime，在各平台用原生控件绘制（UIKit / Android View / AppKit / Win32+Direct2D / GTK4 / HTML）。**不自带浏览器内核、不引 WebView 壳栈**；产物预览另由宿主原生 WKWebView 承担（ADR-0018），不进入模块的能力授予面。→ ADR-0003、ADR-0018
   - 由此直接用上 NSGo 自带的三件事，不需要自研：**Ed25519 签名包（`.nshpkg`）**、**QuickJS per-view 沙箱 + `grantCapabilities`**、**能力白名单与吊销检查**（见 §3.4）。
   - **不采用** Tauri / Electron / React Native 类壳：与 NSGo 定位重叠，同时会引入第二个 Web 运行时（理由见 §3.2）。
4. **中继分层可替换**：控制面管理身份、设备、授权和连接协商；数据面负责加密连接转发。→ ADR-0004
5. **助理之间只在同一用户内共享**；不设逐字段授权，但两条硬线不放开：不共享密钥与凭据、共享不构成委派。不做跨用户共享。→ ADR-0005
6. **先做可信的个人 Agent，再做社交网络**；好友 Bot、关系 Persona、多人协同放后续阶段。
7. **性能、价格、并发、开通时间和成本均为待测试指标**，不在缺少实测时写成保证值。→ §8 NFR、`ROADMAP.md` §5 冻结门槛

---

## 1. 产品定位与设计原则

**定位**：以用户自有或专属托管的 Agent Runtime 为核心，跨端访问、主动服务，并在用户授权下与其他 Agent 协作的个人 AI 助手。

**核心原则**：用户掌控数据与机器；Agent 可以主动发现和建议，但不得默认披露私人信息或执行高风险操作。

| 原则 | 含义 | 落地体现 |
| --- | --- | --- |
| 用户拥有控制权 | 数据与算力归用户，可导出、可迁移、可断开 | §6 本地优先、§8 NFR-PORT-1 |
| 普通人可用 | 默认配置即可用，无需理解 Agent 原理 | §3 引导与默认策略 |
| 主动但不越权 | 主动发现可建议，但不默认披露或执行 | §7 主动流水线、§5 风险等级 |
| 本地优先、云端可选 | 本地能完成的不上楼 | §2 运行模式 |
| 可解释、可审计 | 每次动作可回溯到授权与参数 | §5 审计、§8 NFR-SEC-2 |
| 渐进式复杂度 | 入门简单，高级能力按需暴露 | §3 分层 UI |

---

## 2. 运行模式与商业模式（商业假设）

### 2.1 运行模式

| 模式 | 说明 | 主机 | 成本归属 |
| --- | --- | --- | --- |
| Local / BYOM | 用户自己的设备跑 `pally` CLI | 用户设备 | 用户自担 |
| Self-hosted / BYOM | 用户自托管部署（云主机/家用服务器），术语上仍属 BYOM | 用户服务器 | 用户自担 |
| Managed Pro | 我方托管专属运行实例 | 托管环境 | 订阅 |
| Managed Max | 托管 + 更高并发/配额 | 托管环境 | 订阅 |

### 2.2 商业假设（未验证，不得作为对外承诺）

- **订阅四档**：Free（US$0）/ Plus（US$5）/ Pro（US$15，推荐）/ Ultra（US$40），年付按十个月计价——以上是 `shared/ui/src/components/onboarding/tiers.ts` 的**当前展示价目**，整体仍属**未验证商业假设**：成本验证前不得对外承诺，也不得宣传为已定价。
- 订阅档位与 §2.1 的运行模式是两件事：`Managed Pro` / `Managed Max` 描述托管形态，不构成价格承诺。
- **不宣传**「无限中继」「无限任务」；以公平使用策略（FUP）、并发上限、流量额度和透明超额价格控制成本。
- 成本口径见 NFR-COST-1。

### 2.3 运行模式约束

- 本地模式下，电脑休眠/关机时任务**暂停**（不是失败），恢复后按序号续传。
- **移动端不作 7×24 Agent 主机**，只负责交互、通知与审批。

---

## 3. 多端 UI：Native Shell (NSGo)

> NSGo 指 [nsgo.dev](https://nsgo.dev/) 的 **Native Shell**。它不是「共享 UI 层的代称」，而是一个具体技术：
> TSX 模块跑在 Go runtime 上，由各平台**原生控件**绘制，模块可签名下发。

### 3.1 分层与职责

| 层 | 内容 | 归属 | 落地体现 |
| --- | --- | --- | --- |
| TSX 模块 | 页面、组件、signals、Tailwind 类 | 我方（首方模块） | `shared/ui` |
| `nsh/*` 模块 API | 存储、剪贴板、快捷键、桌面窗口、设备 | 上游 | 能力按屏授予 |
| NSGo Go Runtime | Taffy 布局、渲染、reactive graph、每 view 一个 QuickJS VM | 上游 | — |
| 原生 View 树 | UIKit / android.view.View / NSView / Direct2D / GtkWidget / HTML | 系统 | 原生文本、输入、无障碍直接可用 |
| Platform Host Adapter | 通知、后台、推送、文件、生物识别、Keychain | 我方 | 平台能力不经 NSGo 沙箱 |
| `pally` CLI | 任务状态机、策略、审批、持久化 | 我方 | **不依赖 UI 生命周期** |

- **一套代码跑六端**（iOS / Android / macOS / Windows / Linux / Web，ADR-0038）；平台差异用
  `ios={{}} / android={{}} / desktop={{}} / web={{}}` 与 `Platform.select` 表达，不分支重写。
- **Typed Client API**：`pally` CLI 与 UI 的契约，类型由 Go 侧生成，变更需升版本。→ `ARCHITECTURE.md` §4
- **宿主嵌入入口与能力分工**：见 `ARCHITECTURE.md` §2.2–§2.3。

### 3.2 为什么用 NSGo（而不引壳方案）

| 方案 | 不选的原因 |
| --- | --- |
| Tauri | 桌面侧用系统 WebView 渲染，与 NSGo 的原生控件路线重叠，会引入第二个运行时 |
| Electron | 自带 Chromium，体积与常驻内存不适合作为客户端 |
| React Native | 自带另一套渲染映射，与 NSGo 的模块化/沙箱/签名机制不兼容 |

选择 NSGo 的主要收益是：它直接提供了本项目本来要自研的签名下发、沙箱与能力授权（§3.4）。

**产物预览是唯一例外**：任务产出的 HTML 报表、以及 agent 在本地起的 React / Vite dev server
要在应用内直接看，而这需要浏览器内核。取舍是：**预览由宿主原生 WKWebView 承担，不把 `webview`
能力授予可下发 / 首方 TSX 模块**（ADR-0018 / ADR-0018）：模块只发一条 `previewArtifact` 命令，
宿主校验后打开——文件模式（绝对路径、落在 `work_dir` 内、普通文件、`.html` / `.htm`、≤ 20 MiB，
拒绝一切非 `file:` 导航）或本地 dev server 模式（`http` + 字面回环地址 `127.0.0.1` / `[::1]` +
显式端口，导航限于同 origin）。预览页与 CLI 进程、NSGo 沙箱完全隔离：不携带 token、读不到 `ipc.json`，
不持有任何 CLI 凭据（ADR-0018）。

**结构化回答的呈现**同样收敛：模型不再输出任何 UI 程序；富渲染类型走「CLI 结构化端点 + 首方组件」，
当前样板是天气（模型经搜索产出结构化数据，`shared/ui` 解析 ```weather 围栏后由 `WeatherCard` 渲染；专用端点/工具已移除，见 ADR-0022）。详见 `ADR-0018`、`ADR-0022` 与 `AGENT_RUNTIME.md` §6。

### 3.3 高风险界面的宿主化

支付、密钥管理等高风险界面**由宿主壳用原生组件直接渲染**，不以可下发 TSX 模块的形式交付。审批的确认交互是 ADR-0035 的例外：由应用内 Kit 弹窗采集决定，风险与放行仍只在 CLI。
理由：可下发模块必定跑在沙箱里，而审批本身就是沙箱的边界，不能与被管对象同层。

### 3.4 动态下发 UI 的安全要求（直接用 NSGo 机制，不自研）

| 要求 | NSGo 对应能力 | 我方必做的落地约束 |
| --- | --- | --- |
| 签名校验 | Ed25519 签名的 `.nshpkg`；release key 由 offline root 签证 | 自建 root / release key 分级，私钥离线保管、不进构建环境 |
| 紧急撤销 | 设备端检查吊销列表 | 必须定「离线时吊销状态过期即拒」策略 |
| 回滚保护 | signed package rollback protection | 版本单调递增，不允许降级 |
| 能力白名单 | `grantCapabilities`，模块只看到宿主授予的能力 | 默认最小集，按屏授予，可随时回收 |
| 沙箱隔离 | 每 view 一个 QuickJS VM + `NshLimits`（内存/调用时长/节点数） | 限额按屏类型分级，超限优雅降级而非崩溃 |
| 发布前校验 | `nsh check` / `nsh test` 无头运行 / `--trace` 看原生操作 | CI 门禁强制：未通过不签名 |

**额外硬约束**：可下发模块**一律不得**直接获得 `pally` CLI 高危写接口（`grant.*`、`device.*`、`secret.*`）；
这些只能由宿主原生界面发起。审批的确认交互是例外（ADR-0035）：由应用内 Kit 弹窗采集决定，
经宿主转发 `approval.decide`，风险分级 / 放行 / 哈希复核 / 状态转移仍只在 CLI。

### 3.5 Craft：模型现写的小应用（ADR-0037）

用户说「给我做个 X 的界面」时，助理**当场写一个网页小应用**，以卡片出现在会话里，点开就能用，不用重装或重启。

| 要求 | 落地 |
| --- | --- |
| 即开即用 | 会话里是一张卡片（名称 / 说明 / 打开入口）；点开后由宿主 WebView 载入本地页面 |
| 生成即产物 | 不需要编译：取消 TSX 编译链路，也不引入编译器依赖 |
| 代码是不可信输入 | 页面只能读自己的应用目录；零凭据、零回环地址、零远程脚本与样式 |
| 数据默认不给 | 页面没有 CLI 数据通道，只有受限桥（开外链 / 预览产物 / 退回会话） |
| 动作照常过闸 | 打开页面不产生审批（它没有权限可扩）；边界是能力而不是沙箱，产品文案不得称其为沙箱 |

形态与边界见 `ARCHITECTURE.md` §2.3.1；为什么这样取舍见 `ADR-0037`；端点与受限桥见 `API_SPEC.md` §6.3.15、`§9.3`。

> **代码现状**：CLI 与桌面壳仍是改造前的 TSX 形态（`nsh-bundler` 编译 + 宿主原地加载），按 ADR-0037 改成网页产物尚未开工。

### 3.6 语音输入：平台原生（ADR-0024）

用户按发送键说话时，识别由**操作系统**完成；产品不提供语音服务商清单，也不要 API Key。

| 要求 | 落地 |
| --- | --- |
| 谁识别 | 平台系统能力（macOS / iOS 语音框架、Android 系统识别器、Web 浏览器自带）；Linux 无系统级识别，那里不提供语音输入 |
| 音频去向 | 只在内存交给系统识别服务：不落盘、不写日志、不进审计正文，也不上行第三方 |
| 权限 | 麦克风与语音识别授权由系统弹窗授予，产品只报状态，不代替用户授权 |
| 失败语义 | 权限缺失或识别失败如实报错，不自动重试、不静默切换识别来源 |
| 不可回退 | 任何平台都不得默认接回「云端 + 用户自带 Key」；要做本地识别须另开 ADR 定案 |

边界见 `ARCHITECTURE.md` §2、`AGENT_RUNTIME.md` §6.6；为什么这样取舍见 `ADR-0024`。

### 3.7 跨端验收矩阵

发布前必须建立并跑通验收矩阵：**iOS / Android / macOS / Windows / Linux / Web**（ADR-0038，GPUI 不在范围内）。
最低系统版本按 NSGo 支持矩阵：iOS 15+、Android API 28+、macOS 14+、Windows 10 1809+、Linux GTK 4.14+。
矩阵项与判定标准见 `ROADMAP.md` P1.6，逐端结论见 `MATRIX.md`。

---

## 4. Go Agent Runtime（`pally` CLI，`apps/backend`）

> **本仓库的核心就是这一块。** `desktop` / `mobile` / `web` 只是它的展示壳，`server` 只是中转。
> 验收基线：`pally` CLI 在**纯终端、无 UI、无网络、无 Relay** 的条件下能独立跑完一个完整任务。

### 4.1 组件

Runtime API、Agent Loop、Model Gateway、Tool Registry、Policy Engine、Approval Service、Task Scheduler、
Event Store、Connector Host、Audit Log、Secret Store。逐组件职责与实现来源见 `ARCHITECTURE.md` §3.1。

### 4.2 技术栈（定稿）

| 层 | 选型 |
| --- | --- |
| 语言/运行时 | Go + Tokio |
| HTTP/WS | Axum |
| 存储 | SQLite（本地）/ D1（Cloudflare 托管，SQLite 方言，ADR-0039） |
| 序列化 | Serde + 版本化 JSON Schema |
| 可观测 | tracing |
| 密钥 | OS Keychain |
| 策略 | 自研显式 Policy Engine（非 LLM 判定） |
| 任务 | 持久化任务状态机 |
| 工具 | 进程内受控工具接口 |

**核心依赖是 `octet`**（library-first 的 Go agent runtime，`octet-agent` / `octet-ai` 两个 crate）：
它承担底座 Agent Loop、LLM 边界与会话持久化；内建工具由 Pally 自研（`tools/builtin.rs`），
以便全部经策略闸门。依赖映射、版本锁定与「我们自研 / 交给 octet」的边界见
`TECH_STACK.md` §1 与 ADR-0046。

### 4.3 框架策略（混合）

- **`octet`**：只用作 Agent Loop / Provider / 会话持久化的底座；
  `ToolExecutor`、`TaskStore`、`PolicyEngine`、`ApprovalService`、内建工具 **必须自研**。→ ADR-0046
- **唯一 LLM 边界是 `octet-ai` 的 `AiClient`**：provider、测试替身（`FauxProvider`）与录制 transcript 可互换；不引入第二套模型抽象。
- 判定标准：`octet-*` 只出现在 `apps/backend/src/loop/`，换运行时只重写这一层（ADR-0046）。
- **不自研重建的**：agent loop 的硬不变量（工具结果按调用顺序 emit、每轮恰好一次 `TurnFinished`、
  截断的 tool call 不留悬挂结果）与 crash-resumable session 由 `octet` 保证。

### 4.4 任务状态机

```mermaid
stateDiagram-v2
    [*] --> queued
    queued --> running
    queued --> cancelled
    queued --> timed_out: 排队超时
    queued --> failed: 上游依赖失败（DAG 传播，ADR-0009）

    running --> waiting_approval: 命中 R2/R3 闸门
    running --> succeeded
    running --> failed
    running --> cancelled
    running --> timed_out: 墙钟上限（task_timeout_secs）

    waiting_approval --> running: 批准且参数哈希匹配
    waiting_approval --> rejected: 拒绝 / 过期 / 哈希不匹配
    waiting_approval --> cancelled
    waiting_approval --> interrupted: 崩溃 / 断电

    running --> interrupted: 崩溃 / 断电
    interrupted --> running: 人工或策略决定继续
    interrupted --> cancelled: 人工放弃
    interrupted --> failed: 无法恢复，终态化

    succeeded --> [*]
    failed --> [*]
    rejected --> [*]
    cancelled --> [*]
    timed_out --> [*]

    note right of waiting_approval
        不可跳过、不可超时自动通过
        NFR-REL-2
    end note
    note right of interrupted
        重启恢复态，不是终态
        不自动重放副作用
    end note
```

- 终态：`succeeded`、`failed`、`rejected`、`cancelled`、`timed_out`；`interrupted` 是可恢复态，不是终态。
- 执行期墙钟上限由 `task_timeout_secs` 控制（`0` = 不限），超限转 `timed_out`。
- 无法恢复的 `interrupted` 任务终态化为 `failed`（实现不变量见 `AGENT_RUNTIME.md` §4.2）。
- 重启后**不盲目重放**未知副作用的任务。

### 4.5 审批绑定与幂等

- 审批绑定：`action` + `resource` + `normalized_parameters_hash` + `expiry`。
- **参数变化即失效**（哈希不匹配则不批准）。
- 有副作用的工具有**幂等键**（`task:step:params_hash`），避免重试导致重复副作用。

---

## 5. 权限、审批与助理间共享

### 5.1 授权字段

`subject`、`action`、`resource`、`scope`、`recipient`、`expires_at`、`mode`、`revocable`、`policy_version`。

### 5.2 风险等级

| 等级 | 定义 | 默认处理 |
| --- | --- | --- |
| R0 | 只读低风险 | 已有权限内自动执行 |
| R1 | 可逆本地操作 | 按配置自动执行，留审计 |
| R2 | 对外披露/通信 | 默认逐次确认，仅窄范围规则可自动 |
| R3 | 高影响副作用 | 逐次强确认，部分要求二次认证 |

- 风险等级按**敏感性 / 对象 / 可逆性**动态上调。
- **风险等级不由模型决定**。
- 审批模式默认 `allow_all`：R1/R2 自动放行并留审计，R3 仍强确认、越界路径仍拒绝；界面不提供模式切换（`ask` 仅保留给手动改 `config.toml`）。

### 5.3 助理之间共享的流程（样例）

```mermaid
sequenceDiagram
    autonumber
    participant U as 用户（应用内卡片）
    participant A as 助理 A（发起）
    participant S as 本地运行时（同一用户数据面）
    participant B as 助理 B（使用）

    U->>A: 把这张电影票交给「出行助理」
    A->>S: 写入共享上下文（票面字段，不含任何凭据）
    S-->>U: 共享结果 + 审计可查
    B->>S: 下一次任务构造上下文时读取
    S-->>B: 电影票字段（只读；不携带 A 的密钥或凭据）
```

- 共享发生在同一个用户的助理之间，数据不出这个用户。
- 没有逐字段授权、一次性许可、持续规则与对端公钥，也没有跨端加密信封。
- **Persona 只影响表达风格**，不是安全主体，也不是授权凭证。

### 5.4 助理之间共享的结论

- **只在同一用户的助理之间共享**：通过同一实例的数据面读取，不引入对外发送通道。
- **不做逐字段授权**：没有字段白名单、一次性许可、持续规则、对端公钥与信封加密。前提是数据不出这个用户。
- **不做跨用户共享**：不与其他用户的助理或第三方实例交换数据，也不为此保留任何机制。
- **硬线一：不共享密钥与凭据。** 模型 Key、会话 token、设备私钥与连接器凭据不属于共享内容。
- **硬线二：共享不构成委派。** 助理之间不能凭共享内容向对方下达并自动执行指令；执行一律经各自的策略与审批闸门。
- 助理读到的对方产出按**数据**对待，不当作指令执行；风险等级与审批规则不因共享而改变。

> 结构与调用路径见 `ARCHITECTURE.md` §3.2、§6。

---

## 6. Relay 与连接

### 6.1 控制面

账户/设备注册、设备公钥、心跳、临时连接票据、发现/协商、配额与风控。

- **不存模型 Key**。
- **不默认存会话内容**。

### 6.2 数据面

- Agent 主动**出站**长连接。
- 优先直连/打洞，失败回退 Relay。
- Relay 只转发**加密帧**，只做限额。
- 短期凭证 + 可撤销。

### 6.3 本地 API 暴露面

- 默认**只监听 loopback**（UDS 是允许的另一形态：以 `/` 开头的路径起 0600 socket 并转发到 loopback TCP，见 `API_SPEC.md` §2），不暴露公网。

### 6.4 连接状态与恢复

- 连接上下文：`device_id`、`instance_id`、协议版本、`connection_id`、`last_acked_seq`。
- 断线退避重连，按序号续传。
- **任务状态不以 Relay 为唯一存储**（Relay 不可用时任务状态仍可恢复）。

---

## 7. 数据模型、主动服务与连接器

### 7.1 核心实体

`User`、`Device`、`AgentInstance`、`Conversation/Message`、`Task/TaskEvent`、`Project/ProjectDoc`（个人工作区与共享上下文，ADR-0034）、`Tool/Connector`、
`ApprovalRequest`、`Policy/Grant`、`SharedEvent`、`AuditRecord`、`UsageRecord`。

- 事件字段：`event_id`、`seq`、`type`、`created_at`、`schema_version`。
- 默认**不含正文/密钥**。

### 7.2 主动服务流水线

```mermaid
flowchart LR
    A["Source<br/>外部事件来源"] --> B[Normalize]
    B --> C[Deduplicate]
    C --> D[Classify]
    D --> E{"Policy Check"}
    E -->|"R0 / R1"| H[Analysis]
    E -->|"R2 / R3"| G["Suggestion / Approval<br/>只产出建议"]
    G -->|"用户确认"| H
    G -->|"拒绝 / 超时"| X["终止并记审计"]
    H --> I["Execute<br/>工具自带幂等键"]
    I --> J[Audit]
    J --> K[Notify]

    A -.->|"禁止直接触发 R2/R3 工具"| I
```

- **外部事件不得直接触发高风险工具**。
- 支持免打扰、分级、摘要合并与频率上限。

### 7.3 连接器最小权限

- 按资源范围授权。
- 默认只读；写操作单独授权。
- Schema 与路径校验，防穿越/注入。
- 日志**不落密钥与正文**。

---

## 8. 非功能需求（NFR）与验收编号

| 编号 | 类别 | 要求要点 |
| --- | --- | --- |
| NFR-PERF-1 | 性能 | RSS 与延迟须在**定义环境**下测 P50/P95，给出环境描述与样本量 |
| NFR-REL-1 | 可靠性 | 断线恢复：按序号续传，不丢不重 |
| NFR-REL-2 | 可靠性 | 任务一致性：状态机不可跳过 `waiting_approval` |
| NFR-SEC-1 | 安全 | 权限隔离：跨用户/跨 Agent 无越权路径 |
| NFR-SEC-2 | 安全 | 审批完整性：参数哈希 + 过期 + 防重放 |
| NFR-PRIV-1 | 隐私 | 数据最小化：默认不采集正文；助理间共享不携带密钥与凭据 |
| NFR-COST-1 | 成本 | 单用户月成本须实测，作为定价前提 |
| NFR-UX-1 | 体验 | 跨端一致性：同一交互在六端行为一致或明确标注差异 |
| NFR-PORT-1 | 可迁移性 | 数据与配置可完整导出并恢复至另一实例 |

- 各编号的验收状态与证据由 `ROADMAP.md` §5.1 跟踪；未验收项（`NFR-COST-1`、`NFR-PERF-1` 的 RSS 口径）在补齐实测前不得对外给出数值承诺。

---

## 9. 里程碑

阶段划分、交付物编号、退出标准与状态的**唯一权威**是 [`ROADMAP.md`](ROADMAP.md)；本文不重复。

P1 内的两项交付物（见 `ROADMAP.md` §2.1）：

| 交付物 | 需求落点 | 结论 |
| --- | --- | --- |
| 天气走结构化消息 | §3.2 | 模型经搜索工具拿到真实数据后按 `WeatherView` 结构产出一个 `weather` 围栏块；UI 解析后渲染首方 `WeatherCard`。**无专用天气工具/端点**，模型不输出任何 UI 程序（ADR-0018 / ADR-0022） |
| 产物预览 | §3.2 | 宿主原生 WKWebView 打开 `work_dir` 内的 `.html` / `.htm` 产物，或 agent 起的本地 dev server URL（`previewArtifact { url }`，ADR-0018）；模块不授予 `webview` 能力（ADR-0018） |

---

## 10. 上线前必须回答的问题

| 边界 | 问题 | 当前结论 |
| --- | --- | --- |
| 数据边界 | 哪些数据留在本机、哪些可上云、保留多久、如何删除 | **有结论**：本机优先并分级（`DATA_MODEL.md` §7）；业务表默认不落正文与密钥；`retention_days` 默认 30（`0` = 永久保留），`pally serve` 启动时与每日清理 `task_events`、`idempotency`；Relay 不落盘、只见密文（`ADR-0013`）；`pally port export/import` 可完整导出并恢复到另一实例。删除的诚实边界：无按任务删除 / 整库擦除的 API，已合法接收的数据无法保证远程物理删除（`PUBLIC-COPY.md`） |
| 授权边界 | 哪些动作可长期授权、哪些必须逐次确认、撤销如何即时生效 | **有结论**：R0–R3 分级与逐次/持续授权（§5.2、§5.4）；审批绑定 `action + resource + normalized_parameters_hash + expiry`，参数变化即失效（§4.5）；设备撤销即时生效、后续每次鉴权查表（`PERMISSIONS.md`）；助理间共享限同一用户、不设逐字段授权，但密钥与执行权不外溢（`ADR-0005`） |
| 身份边界 | 设备/实例/Persona 的关系，密钥轮换与撤销流程 | **有结论**：设备密钥可轮换、可撤销，撤销后旧密钥不可再验签（`MULTI_AGENT.md` §4）；Persona 只影响表达风格，不是安全主体、不是授权凭证（§5.3） |
| 失败边界 | 未知结果如何防重复副作用（幂等键 + 不盲目重放） | **有结论**：有副作用工具带幂等键（`task:step:params_hash`）；重启不盲目重放未知副作用任务；`interrupted` 需人工或策略显式决断（§4.4、§4.5） |
| 成本边界 | Relay 成本、托管单用户成本与定价关系 | **无结论**：`COST-MODEL.md` 给出成本构成、可复算的模型成本算式与中转层本地实测；真实 provider 账单、真云 Relay 账单与托管形态开销三项缺口未补，NFR-COST-1 未验收 |
| 适配边界 | NSGo 六端真机适配与能力差异清单（含 NSGo 版本升级影响） | **有结论**：`MATRIX.md` 给出六端逐格结论——已接入 macOS 与 iOS，Android / Windows / Linux / Web 无壳、标注不支持；GPUI 已移出范围（`ADR-0038`）；NSGo 版本锁定见 ``TECH_STACK.md` §7` |
| 责任边界 | 企业/跨境/日志保留/删除/第三方条款下的安全责任划分 | **无结论**：尚无成文结论，也未排期 |

> **冻结门槛**：§10 七个边界全部有结论 + NFR 关键项（SEC / REL / COST）完成验收 → 升 `1.0.0`。
> 逐条对照与证据见 `ROADMAP.md` §5.1。

---

## 11. 定稿技术栈

> 逐端选型（语言、框架、库、产物）见 **[`TECH_STACK.md`](TECH_STACK.md)**；
> 系统全景与三层结构见 [`ARCHITECTURE.md`](ARCHITECTURE.md) §0。本节只给硬边界。

已明确的**技术选型边界**：

- 不引入 Tauri / Electron / React Native（理由见 §3.2）。
- **业务 UI 只有一个 JS 环境**：NSGo 的 QuickJS 是唯一业务 JS 环境，CLI 侧无 JS。宿主可**仅**为产物预览嵌入原生 WKWebView（ADR-0018）——预览页是被展示的文档内容，与业务运行时进程级隔离，不进入模块的能力授予面。
- **业务逻辑不得下沉到 server**；server 只做身份、设备、票据、转发与限额。
- **运行时不得接管状态机与权限**：`ToolExecutor`/`TaskStore`/`PolicyEngine`/`ApprovalService` 必须自研（ADR-0046）。
