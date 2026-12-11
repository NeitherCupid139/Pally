# API_SPEC — 已下线

> 本文对应旧结构（Rust `apps/cli` / 中转 `apps/server` / NSH 壳），随 ADR-0048 下线。当前结构见 [`ARCHITECTURE.md`](ARCHITECTURE.md) 与 [`AGENT_RUNTIME.md`](AGENT_RUNTIME.md)。

# API_SPEC — Typed Client API 与宿主桥契约

| 字段 | 值 |
| --- | --- |
| 文档编号 | PALLY-API-SPEC |
| 状态 | 生效 |
| 负责 | Typed Client API 的**线级契约**：传输与发现、鉴权、`/v1/*` 逐端点、请求/响应字段、错误码、`CONTRACT_VERSION` 规则、原生专用边界、宿主桥 `PallyBridge` 的事件与命令 |
| 不负责 | ① 类型定义本身——唯一真源在 `apps/cli/src/api/`（本文只摘录关键字段，**不复制完整类型表**）；② 业务语义（任务状态机、风险分级、策略求值、审批绑定规则）分别见 `PRD.md` §4.4、`PRD.md` §5、`ARCHITECTURE.md` §3；③ 云侧 Relay 数据面线协议（见 [`PROTOCOL.md`](PROTOCOL.md)；控制面语义见 `ARCHITECTURE.md` §5）；④ 各端宿主壳的原生界面实现 |
| 上游 | `PRD.md` §3.4、§6.3；`ARCHITECTURE.md` §2.4、§2.4.1、§4 |
| 下游 | `shared/ui/`（类型由本契约生成，不手写）、`apps/desktop` / `apps/mobile`（宿主壳按本规格接入）、`apps/server`（云端控制面与数据面） |

> **本文写什么**：Typed Client API v2 的**逐端点契约**（传输、鉴权、请求/响应、错误码、版本规则）与**宿主桥 PallyBridge v2** 的事件/命令。
>
> **事实口径**：字段、路径、错误码、常量一律以源码为准（`apps/cli/src/api/`、`apps/cli/src/runtime/`、`apps/cli/src/device/`、`apps/cli/src/secret/`、`apps/cli/src/model/import.rs`、`shared/ui/src/bridge.tsx`、`apps/server/src/`）。源码与本文冲突时以源码为准并回改本文。
>
> **NSH** 首次出现即指 [Native Shell](https://nsh.dev/)（TSX 模块 + Rust runtime，用各平台原生控件绘制）。

