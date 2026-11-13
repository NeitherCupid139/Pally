# ADR-0035：审批确认改为应用内 Kit 弹窗

| 项目 | 内容 |
| --- | --- |
| 状态 | 已采纳（2026-11-11；取代 ADR-0003「安全约束」第 1 条中「审批界面必须宿主原生」的结论） |
| 负责 | 审批的**交互层**：会话审批卡 / 任务页 / 任务详情的「去审批」改由 `shared/ui` 的 Kit `AlertDialog`（`ApprovalDialog`）采集批准 / 拒绝与 R3 二次认证；宿主桥把决定转发给 `/v1/approval/decide` |
| 不负责 | 风险分级、放行、参数哈希复核、状态转移与「是否需要二次认证」仍在 CLI（Policy Engine / Approval Service）；`secret.*` / `grant.*` / `device.*` / `model.import.apply` 仍只由宿主原生界面发起 |
| 上游 | `shared/ui/COMPAT.md` C-95、`docs/ARCHITECTURE.md` §2.4.1、`docs/API_SPEC.md` §9.1 / §9.2、`docs/PERMISSIONS.md` §5.4 / §5.5 |
| 下游 | `shared/ui/src/components/ApprovalDialog.tsx`、`shared/ui/src/bridge.tsx`、`apps/desktop/src/bridge.rs`、`apps/mobile/Pally/PallyBridgeComponent.swift` |

## 背景

审批卡在会话里是应用内卡片，点「去审批」却弹出宿主原生 `NSAlert`；R3 还要在系统警告框里再填一次密码。两套视觉与交互割裂，且原生弹窗无法复用应用内的风险说明排版。2026-11-11 人工指示改用应用内弹窗组件。

## 决策

- **交互层进模块**：`ApprovalDialog`（Kit `AlertDialog`）展示 action / resource / 风险 / 过期 / 参数哈希，提供取消 / 拒绝 / 批准三动作；R3 的二次认证在窗内用 masked 输入采集。
- **裁决仍在 CLI**：模块只发 `decideApproval { id, approved, secondFactor? }` 意图，宿主转发 `POST /v1/approval/decide`；风险等级、放行、哈希复核与状态机没有搬进模块。
- **结果回执**：宿主回 `approvalDecision { ok, id, approved, error? }`；失败留在窗内显示真实原因，不静默关窗。
- **其余入口保持原生**：桌面菜单「审批…」与通知点击仍走 `panels.rs` 的 NSAlert 流；iOS 首页「审批」入口仍是 `ApprovalsViewController`；密钥等其它高危接口不变。

## 备选方案

- **维持 NSAlert**：零改动，但与会话卡视觉割裂，且 R3 采集路径与应用内其它确认不一致。否决。
- **宿主自绘 Kit 风格窗口**：能保持「模块不可发起」的边界，但要在 AppKit 里复刻一整套 Kit 弹窗并长期跟随设计漂移。否决。

## 后果

- **正面**：审批交互与应用内一致；R3 不需要系统警告框；失败原因能在弹窗里如实显示。
- **负面**：审批决定从此由 TSX 模块发起（可下发模块能触发批准），边界从「模块不可达」变为「CLI 仍按风险与哈希复核」。`x-pally-native` 头与 `NativeOnly` 校验对 `approval.*` 仍是 CLI 的防线（宿主代发），但不再是「模块无法请求」的保证。
- 文档同步：`ARCHITECTURE.md` §2.4.1 / §2.6、`API_SPEC.md` §9.1 / §9.2、`PERMISSIONS.md` §5.4 / §5.5 / §8.1、`ROADMAP.md` P0.11、`MATRIX.md` 审批交互、`COMPAT.md` C-25 / C-95、`AGENTS.md` 铁律 5。
