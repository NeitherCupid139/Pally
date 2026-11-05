# ADR-0014：开源核心 + 闭源插件——边界放在 Rust crate 层，插件只能收紧不能放行

> **被 [ADR-0016](ADR-0016-closed-source-dodo-payments.md) 取代（2026-11-05）**：仓库转闭源，
> 「开源核心零收费代码」的约束撤销；本文的插件机制（`pally::plugin` 挂点与不变量）保留为
> 通用扩展点，但不再是商业能力的强制边界。通道决策见 ADR-0016（Dodo Payments）。

| 字段 | 值 |
| --- | --- |
| 编号 | ADR-0014 |
| 状态 | 已采纳 |
| 关联 | ADR-0002（`apps/cli` 唯一业务层）；ADR-0006（`rpi` 只在 `loop/`）；ADR-0012（MCP 外部工具）；`PRD.md` §2（Free / Pro / Max、Managed）；`PERMISSIONS.md` §13（插件边界权限不变量）；`ARCHITECTURE.md` §3 |

## 背景

产品要开源，但计费、配额、订阅档位、Managed 托管这类**商业能力不能出现在开源仓库**，且开源核心持续更新时不能逼着商业代码跟着改。这要求一条稳定的接缝：开源侧只知道「有一种叫插件的东西会在这些点上参与」，不知道任何一个具体插件。

仓库结构对此有利：`apps/cli` 是 `pally` **库 crate** + 薄 `main.rs`，策略 / 审批 / 幂等 / 审计全在库内；CLI 入口也在库内（`pally::cli::main(plugins)`），接缝因此可以只由「一组挂点」构成。

### 参考模型

Shi / Zhang / Cui, *A Programming Paradigm for Spatiotemporal Composability*（[arXiv 2608.25512](https://arxiv.org/abs/2608.25512)，Cordis / Koishi 背后的形式化模型）把动态组合拆成两个正交维度：**时间**（卸载时副作用可逆——每个效应返回自己的逆，运行时按 LIFO 累积）与**空间**（依赖声明式、反应式——组件声明 `inject` / `provide`，运行时按声明分类每次上下文变化来激活 / 停用）。其工程要点：唯一的变更原语（所有注册经它，清理自动）；组件 = (inject, provide, apply)；**单一来源**（一个 key 一个提供者，多实现走 broker）；**interception**（编排者不改代码就能削弱某组件对某依赖的使用）；声明式 loader + 增量 reconcile；**系统边界**（逆只对系统独占的位置有效，对外发射——发包、扣款——要 withholding 或 compensation）；§6.3 明说语言级访问控制挡不住恶意代码，不可信代码要执行边界；§6.4 指出 Rust 的路是 trait + 过程宏，编译期结构检查强于 peer dependency。

## 决策

### D1 边界 = Rust crate，编译期静态链接

- 开源仓库（本仓库）提供：`pally` 库、`pally::plugin`（挂点 API）、`pally::cli::main(plugins)`（完整 CLI，供任何发行版复用）、默认二进制 `main.rs`（传空插件表，**零收费代码**）。
- 私有仓库（`pally-pro`）提供：若干插件 crate（`pally-billing` / `pally-managed` …）+ 一个十行 `main.rs`：`pally::cli::main(vec![Box::new(Billing), …])`，编出商业发行版。依赖开源 `pally` 以 git tag；Managed / 计费后端整体在私有仓库，开源 `apps/server` 只保留 Self-hosted Relay。
- 版本对齐：`pally::plugin::API_VERSION`（当前 `1`），插件 `api_version()` **必须相等**否则启动失败（不静默降级）；编译期 Rust 类型检查提供结构兼容（paper §6.6 的三条路里最强的一条）。

**不选**：动态库（Rust ABI 不稳，需 `rpi-plugin-sdk` 式 C ABI，成本高；现有 `<data_dir>/plugins` 的 rpi 动态**工具**插件仍保留，那是工具级、生态级，与本 ADR 的产品级插件分工见 D6）；WASM（新增运行时，违背单运行时精神，需单独 ADR）；进程外（MCP 已覆盖「外部工具」；配额要参与准入判定，进程外会引入可用性与一致性问题）。

### D2 组件模型：声明 + 挂点（照 paper 的 inject / provide）

```rust
pub trait Plugin {
    fn id(&self) -> &str;                // [a-z0-9_-]+，也是 `pally x <id>` / `/v1/x/<id>` 命名空间
    fn version(&self) -> &str;
    fn api_version(&self) -> u32 { API_VERSION }
    fn manifest(&self) -> Manifest;      // requires: [StoreRead | Runtime]，provides: ["quota", …]
    fn register(&self, hooks: &mut Hooks);
}
```

- `requires` 是 coeffect：装载时审阅（`pally plugins` 列出），回调里只拿得到声明过的——`PluginCtx::store()` 在未声明 `StoreRead` 时返回错误而不是静默给空；登记 `api` / `lifecycle` 挂点而未声明 `Runtime` 的插件在安装时被拒。
- `provides` 是 provision：**单一来源**——两个插件都声明提供 `quota`，`install` 整体失败，不择一。
- 挂点（全部「确定性、可审计、只能收紧」）：

| 挂点 | 作用 | 约束 |
| --- | --- | --- |
| `UsageSink` | 每次模型调用后收到用量数字（落库之后） | 同步、不得阻塞；只有数字没有正文 |
| `Admission` | 任务创建前 / 进 Agent Loop 前的准入（配额、订阅、FUP） | **只能拒**；拒绝落审计（`plugin_denied` 事件 / system 便签）；核心是 broker，先拒者胜 |
| `ToolProvider` | 注册工具 | 进 `Registry` → 经 `Executor` 策略 / 幂等 / 审计；风险下限只能抬 |
| `SourceProvider` | 主动服务事件源 | 同内建 Source 流水线：只产出建议不执行 |
| `ApiExtension` | IPC 端点，挂 `/v1/x/<id>/…` | 与核心共用 `ApiState` 与 `Authed` / `NativeOnly` 提取器；**不进契约 v1 骨架** |
| `CliExtension` | `pally x <id> <args…>` | 插件自带 clap 命令树；`--help` 透传 |
| `Lifecycle` | `serve` 就绪后、监听前 | 失败即不起服务 |
| `Feature` | 功能开关 | **只影响壳 / UI 展示**，不参与任何判定 |

### D3 安全不变量（进 `PERMISSIONS.md` §13）

插件与核心编进同一二进制、同信任域——声明是**纪律与可审阅性，不是沙箱**（paper §6.3）。接缝在类型层面保证：

1. 插件不能授予能力（grant）、不能批准 / 决定审批、不能改写策略或风险等级、不能读密钥明文；没有任何挂点拿得到 `ApprovalService` 的决定入口或 `SecretStore` 的取值入口。
2. `Admission` 的返回类型只有 `Admit | Deny`，没有「放行某个被策略挡住的东西」的表达。
3. 插件工具与内建 / MCP 工具同一条路（`Registry::register_with_floor`，下限取 `max`）。
4. 插件 panic 不拖垮运行时：`UsageSink` panic 忽略并告警；`Admission` panic 按放行处理并告警（插件坏了不能把用户锁在门外），但只在无其他插件拒绝时才等价于放行。
5. 注册显式：进程启动 `install` 一次；不做链接期自动收集、不做热插拔；`[plugins] disabled` 可在不重编的情况下关掉某个插件（对应 paper loader 的 `disabled` 字段）。

### D4 系统边界：对外发射不在「逆」的保证内

计费插件的两类对外动作——向云端上报用量、扣款——属于 paper §6.1 的 emission：

- 上报：**withholding + 幂等**——`usage_records` 已先落本地，插件按游标批量上传、服务端幂等去重（与 `sync_cursors` 同一思路），不在 `UsageSink` 回调里直接发网络请求。
- 扣款：必须有 **compensation**（退款 / 冲正）路径；这些不在本 ADR 的任何不变量覆盖内，由插件自证。

### D5 收费清单

| 能力 | 归属 | 依据 |
| --- | --- | --- |
| 订阅 / 档位 / 配额 / 用量上报 / 送到付款页 | 闭源插件 | `PRD.md` §2.2 Free / Pro / Max；Pally 自身不收款（唯一收款是自家订阅） |
| Managed 托管（云侧 + 客户端接入） | 私有仓库 | `PRD.md` §2.1 Managed Pro / Max |
| 高级主动服务 Source、高级连接器 | **待产品决策** | 产品决策 |
| 策略 / 审批 / 幂等 / 审计 / 本地 IPC / Self-hosted Relay / Federation / 壳 | 开源核心 | 安全与可信边界不能闭源 |

### D6 与既有扩展机制的分工

| 机制 | 层级 | 形态 | 用途 |
| --- | --- | --- | --- |
| `rpi-*` 扩展（`loop/`） | Agent Loop | 编译期依赖 | 规划模式、目标跟踪等 agent 行为（`AGENTS.md` 铁律 10 复用优先） |
| `<data_dir>/plugins` 动态工具插件 | 工具 | `rpi-plugin-sdk` C ABI 动态库（`loop::load_extension_tools` 装载） | 生态现成工具，经 `Registry` 同路 |
| MCP（ADR-0012） | 工具 | 进程外 stdio | 外部工具 |
| **本 ADR 产品级插件** | 产品 / 商业 | 编译期 crate | 计费、配额、Managed、商业端点与子命令 |

### D7 不做运行时装卸

isolation realm（同 key 多实现）、provider 身份驱动的反应式重载、HMR、插件间互相依赖（避免环与版本漂移；只允许插件依赖核心）都不做：静态链接用不到，真要做运行时装卸须另开 ADR。为此保留的只有：`PluginSet` 整体可丢弃、核心不留任何插件写入的全局状态。

## 备选与否决理由

| 备选 | 不采纳理由 |
| --- | --- |
| 插件以动态库（`.dylib` / `.so`）加载 | Rust ABI 不稳，需要 `rpi-plugin-sdk` 式 C ABI，成本高；工具级动态插件已由既有机制覆盖（D6） |
| 插件跑在 WASM 沙箱 | 新增运行时，违背单运行时精神；且挂点要参与准入判定，沙箱边界会引入额外契约 |
| 插件跑在独立进程（类似 MCP） | MCP 已覆盖「外部工具」；配额参与准入判定，进程外会引入可用性与一致性问题 |
| 让插件授予能力 / 决定审批 / 改写风险等级 | 违反 `AGENTS.md` 铁律 4：风险与审批由核心独断；插件只能收紧 |
| 链接期自动收集插件 + 热插拔 | 注册不显式就不可审计；热插拔需要状态迁移证明，静态链接用不到 |
| 插件间互相依赖 | 引入环与版本漂移；只允许插件依赖核心 |

## 后果

- 开源仓库可以直接公开：`grep` 不到任何商业逻辑；`pally plugins` 在开源版显示「未装插件」。
- 商业版的全部差异收敛在私有仓库的 `main.rs` 与插件 crate；开源核心升级 = 调 git tag + 重编，API 版本不一致会在启动时报错而不是静默跑偏。
- 收费 UI 不走 `shared/ui`：作为独立 NSH（[nsh.dev](https://nsh.dev/)）模块经签名下发，壳按 `Feature` 决定显示入口。
- 代价：挂点集合是开源的——竞争者能看到「商业能力在哪些点介入」，但看不到实现；接受。

## 当前实现

- `apps/cli/src/plugin/mod.rs`：`API_VERSION = 1`；`Plugin` / `Manifest` / `Requirement`（`StoreRead` / `Runtime`）、`PluginCtx` / `StoreReader`（只读，无写方法）、七个挂点 trait（`UsageSink` / `Admission` / `ToolProvider` / `SourceProvider` / `ApiExtension` / `CliExtension` / `Lifecycle`）加 `Feature` 开关、`Hooks`、`PluginSet::build`（API 版本、id 合法性、`provides` 单一来源、`Runtime` 声明校验）、`install`（`OnceLock`，重复安装报错）。
- `apps/cli/src/cli/`：CLI 实现在库内，入口 `pally::cli::main(plugins)`；`pally plugins` 一览（id / 版本 / 状态 / requires / provides / 挂点）、`pally x <id> <args…>` 子命令透传。开源 `main.rs` 传 `Vec::new()`。
- `Runtime::open` 注册插件工具（`Registry::register_with_floor`，下限取 `max`）；`create_task` / `run_task` 两处准入调 `PluginSet::admit`（先拒者胜；创建前拒 → system 便签，进 Loop 前拒 → 任务转 `failed` + `plugin_denied` 事件）。
- 用量观测器在 `usage_records` 落库后喂 `UsageSink`（同步回调，`catch_unwind` 隔离）。
- `serve` 合并插件 Source 并调用 `Lifecycle::on_serve_start`；`api/server.rs` 把插件 Router 挂 `/v1/x/<id>`（共用 `ApiState` 与 `Authed` / `NativeOnly`），`GET /v1/plugins` 返回插件信息与 `Feature` 开关，`GET /v1/resources` 的 `plugins` 字段给出同一份 `PluginInfo`（本机资源只读事实，不碰 Keychain）。
- `config.toml` 的 `[plugins] disabled`：禁用的插件只记档、不登记任何挂点，`pally plugins` 标「已禁用」。
- 参考实现 `apps/cli/examples/plugin_quota.rs`（每日配额 + 用量汇 + 子命令 + 端点 + 功能开关）——它就是商业版 `main.rs` 的形状。
- 不变量（任何一条被打破都是 bug）：插件不能授予 / 批准 / 改写风险；`Admission` 只有 `Admit | Deny`；插件工具与内建 / MCP 同路且风险下限只能抬；插件 panic 不拖垮运行时；注册只在启动一次；`API_VERSION` 不等即启动失败；插件端点不进契约 v1 骨架（详见 `PERMISSIONS.md` §13 的 PL-1–PL-8）。
