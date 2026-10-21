# 个人 Agent 产品需求文档 PRD 1.0 — 架构与权限优化稿（存档）

> 文档状态：建议评审稿（不是已验证的交付承诺）
> 产品定位：以用户自有或专属托管的 Agent Runtime 为核心，跨端访问、主动服务，并在用户授权下与其他 Agent 协作的个人 AI 助手。
> 核心原则：用户掌控数据与机器；Agent 可以主动发现和建议，但不得默认披露私人信息或执行高风险操作。
> 存档说明：本文为 2026-10-21 用户在对话中给出的 PRD 的要点存档，技术栈以用户随后定稿的版本为准（见文末）。

## 0. 关键决策

1. BYOM = Bring Your Own Machine；BYOK（自带模型 API Key）、BYOS（自托管部署）分别定义，不混用，且三者可组合。
2. Rust 是运行时与安全边界的核心；LLM 框架只作为模型/工具抽象，不把任务状态机、权限系统和持久化完全交给框架。
3. NSH 作为主要跨端 UI 层，共享页面与交互逻辑；平台通知、后台运行、系统集成、推送、文件权限由各平台宿主实现。
4. 中继分层可替换：控制面管理身份、设备、授权和连接协商；数据面负责加密连接转发。
5. 跨 Bot 默认不分享；每次共享只传必要字段；持续自动共享必须由用户显式建立范围有限、可撤销、有期限的规则。
6. 先做可信的个人 Agent，再做社交网络；好友 Bot、关系 Persona、多人协同放后续阶段。
7. 性能、价格、并发、开通时间和成本均为待测试指标，不在缺少实测时写成保证值。

## 1–2. 定位、原则与商业模式

设计原则：用户拥有控制权；普通人可用；主动但不越权；本地优先、云端可选；可解释、可审计；渐进式复杂度。
运行模式：Local/BYOM、Self-hosted/BYOS、Managed Pro、Managed Max。Free/Pro/Max 与 $20/$40 定价保留为商业假设，
成本验证前不得视为最终承诺；不宣传“无限中继/无限任务”，以公平使用策略、并发上限、流量额度和透明超额价格控制成本。
本地模式在电脑休眠/关机时任务暂停；移动端不作 7×24 Agent 主机，只负责交互、通知与审批。

## 3. 多端 UI 与 NSH

分层：Shared UI / Typed Client API / Platform Host Adapter / Rust Agent Runtime（不依赖 UI 生命周期）。
高风险界面（权限审批、支付、密钥管理）优先宿主可信组件；动态下发 UI 按不可信代码处理（签名、能力白名单、版本/撤销、沙箱）。
发布前建立跨端验收矩阵（iOS/Android/macOS/Windows/Linux/Web）。

## 4. Rust Agent Runtime

agentd 组成：Runtime API、Agent Loop、Model Gateway、Tool Registry、Policy Engine、Approval Service、Task Scheduler、
Event Store、Connector Host、Audit Log、Secret Store。技术栈：Rust + Tokio、Axum、SQLite（本地）/PostgreSQL（托管按需）、
Serde + 版本化 JSON Schema、tracing、OS Keychain、自研显式 Policy Engine、持久化任务状态机、进程内受控工具接口。
框架策略（混合）：rig-core 仅作可替换的模型/工具适配层候选；保留自有 ModelProvider、ToolExecutor、TaskStore、
PolicyEngine、ApprovalService 接口。任务状态：queued → running → waiting_approval → running → succeeded，
终态/分支：rejected、cancelled、timed_out、failed、interrupted。审批绑定 action + resource +
normalized_parameters_hash + expiry，参数变化即失效；有副作用工具用幂等键；重启不盲目重放未知副作用。

## 5. 权限、审批与跨 Bot 协作

授权字段：subject、action、resource、scope、recipient、expires_at、mode、revocable、policy_version。
风险等级：R0 只读低风险（已有权限内自动）；R1 可逆本地操作（按配置自动、留审计）；R2 对外披露/通信（默认逐次确认，
仅窄范围规则可自动）；R3 高影响副作用（逐次强确认，部分要求二次认证）。风险按敏感性/对象/可逆性动态上调，不由模型决定。
电影票共享流程：本地检测 → 解析保留原始数据在本机 → Policy 判断 → 无持续授权则生成预览卡（接收方+字段）→ 用户确认 →
签发一次性短时许可 → 接收方验身份/签名/范围/防重放 → 写日历再查接收方权限 → 双边回执与审计 → 可撤销后续规则；
已合法接收的数据无法保证远程“物理删除”，须如实说明。Persona 只影响表达风格，不是安全主体也不是授权凭证。
Federation：可验证身份与设备密钥（可轮换/撤销）、端到端加密、message_id/sender/recipient/created_at/expires_at/
schema_version/防重放字段、字段白名单与大小校验、对方内容一律不可信输入、不传远程执行权限。

## 6. Relay 与连接

控制面：账户/设备注册、设备公钥、心跳、临时连接票据、发现/协商、配额与风控；不存模型 Key、不默认存会话内容。
数据面：Agent 出站长连接、优先直连/打洞失败回退 Relay、Relay 只转发加密帧并做限额、短期凭证与撤销。
本地 API 默认只监听 loopback/UDS，不暴露公网。连接含 device_id/instance_id/协议版本/connection_id/last_acked_seq，
断线退避重连、按序号续传；任务状态不以 Relay 为唯一存储。

## 7–10. 数据、主动服务、安全与 NFR

核心实体：User、Device、AgentInstance、Conversation/Message、Task/TaskEvent、Tool/Connector、ApprovalRequest、
Policy/Grant、SharedEvent、AuditRecord、UsageRecord。事件带 event_id/seq/type/created_at/schema_version，默认不含正文/密钥。
主动流水线：Source → Normalize → Deduplicate → Classify → Policy Check → Analysis → Suggestion/Approval → Execute → Audit → Notify；
外部事件不得直接触发高风险工具；支持免打扰、分级、摘要合并与频率上限。
连接器最小权限：按资源范围授权、默认只读、写单独授权、Schema 与路径校验、防穿越/注入、日志不落密钥与正文。
NFR：RSS 与延迟须定义环境测 P50/P95；断线恢复、任务一致性、权限隔离、审批完整性、数据最小化、单用户月成本、
跨端一致性、可迁移性均须专项验收（编号 NFR-PERF/REL/SEC/PRIV/COST/UX/PORT-1）。

## 11. 里程碑

P0 核心个人 Agent；P1 托管与主动服务；P2 跨 Bot 事件共享；P3 高级协作与优化（持续规则、多 Bot DAG、直连实验、Rust Relay 迁移评估等）。

## 12. 上线前必须回答的问题

数据边界、授权边界、身份边界、失败边界（未知结果防重复）、Relay 成本、托管成本、NSH 真机适配、安全责任（企业/跨境/日志保留/删除/第三方条款）。

## 13. 定稿技术栈

```
Desktop / Mobile / Web
        │
        ├── NSH UI：尽可能共享 TSX 模块
        ├── 本地 IPC └── agentd（Rust）：rpi-agent、rpi-harness、Task Store（SQLite）、Policy / Approval、Tools / Multi-Agent
        └── HTTPS / WSS ▼ Cloudflare Workers（HonoJS）：Auth/Account、Device、Permission/Billing API、Durable Objects（WebSocket Relay）
Cloudflare 数据服务（按需）：D1（账户、设备及业务元数据）、R2（文件对象）、KV（缓存与非强一致配置）
```
