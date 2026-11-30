# PUBLIC-COPY — 对外文案口径与禁语清单

| 字段 | 值 |
| --- | --- |
| 文档编号 | PALLY-PUBLIC-COPY |
| 状态 | 生效 |
| 负责 | 可直接复用的对外表述、禁语清单、发布前核对表 |
| 不负责 | 产品定位（[`PRD.md`](PRD.md) §1）、技术细节（[`ARCHITECTURE.md`](ARCHITECTURE.md)）、成本口径（[`COST-MODEL.md`](COST-MODEL.md) §1–§4） |
| 上游 | [`PRD.md`](PRD.md) §2.2、§8；[`MULTI_AGENT.md`](MULTI_AGENT.md) §4.5；[`MATRIX.md`](MATRIX.md) §1 |
| 下游 | 官网、商店页、README 首段、社交媒体等一切发布材料（发出前按 §4 核对）、[`README.md`](../README.md) |

> **本文职责**：给出**可以直接复用**的对外表述，以及**禁止出现**的表述清单。
> 本文不重复产品定位（见 `PRD.md` §1），不重复技术细节（见 `ARCHITECTURE.md`）。
> 每一次发布材料（官网、商店页、README 首段、社交媒体）在发出前按 §4 逐条核对。

---

## 1. 三条硬约束

对外文案必须与文档一致，否则就是虚假宣传：

1. **不得宣传未验证的数值**（`PRD.md` §8、[`docs/README.md`](README.md) §3、`ROADMAP.md` 贯穿原则 4）。单用户月成本与定价都**未验**：引导页展示的四档价格（Free US$0 / Go US$5 / Plus US$15 / Max US$40）只是**展示值，不是承诺**。
2. **不得暗示「撤回即删除」**（`MULTI_AGENT.md` §4.5、`ADR-0005` 后果段）。已合法接收的数据无法保证远程物理删除。
3. **不得宣称未实现的能力**（`MATRIX.md` 逐端结论、`ROADMAP.md` 状态列）。

---

## 2. 可直接使用的表述

### 2.1 一句话定位

> Pally 是一个**以你自己的机器为宿主的个人 Agent**：任务状态、审批、审计、密钥都在本机，跨端只是访问入口。

**为真的依据**：`apps/backend` 是唯一业务层（`ADR-0002`）；模型 Key 走 OS Keychain（`apps/backend/src/secret/mod.rs`）；审计事件落本地 SQLite；本地 IPC 只监听 loopback（`127.0.0.1`，`apps/backend/src/config.rs` 的 `validate()` 拒绝 `0.0.0.0` / `[::]`）。

### 2.2 数据与控制

> 模型 API Key 存在系统钥匙串里，不进日志、不进导出文件；任务正文可以导出、可以迁移，也可以随时断开。

**为真的依据**：`apps/backend/src/secret/mod.rs`（Keychain）+ 日志脱敏（`apps/backend/src/logging.rs`，写出前统一过 `secret::redact`）；`pally port export` 导出 17 张业务表，明确排除模型 Key、实例密钥 `ipc.key`、联邦私钥 `federation.json` 与 `sessions/` 的会话 JSONL（`apps/backend/src/cli/commands/port.rs`）。

### 2.3 高风险动作

> 高风险操作必须**先获批再执行**：风险等级由策略引擎按确定性规则判定，与模型说了什么无关；批准过的动作、参数与结果都可以在审计里回查。

**为真的依据**：Policy Engine R0–R3（[`PERMISSIONS.md`](PERMISSIONS.md)）；`waiting_approval` 闸门不可跳过（NFR-REL-2）；审批绑定 `action + resource + normalized_parameters_hash + expiry`，参数一变即失效（`apps/backend/src/approval/mod.rs`）。

### 2.4 跨 Bot 共享

> 与另一个 Agent 共享信息时，**默认不分享**：对方必须在白名单字段上被显式授权，授权可以设期限、可以随时撤销，撤销即时生效。每次共享都留审计记录。

**为真的依据**：`federation::authorize_share`（无许可无规则即拒）+ `federation_permits` / `federation_rules`；出站共享写系统审计便签（不含字段值）；撤销后 `federation_peer_key` 返回空、新信封一律拒绝。

### 2.5 删除的边界（必须原样出现）

> 你可以随时停止共享、撤销授权、删除本机数据。但**已经合法发送给对方的数据，我们无法保证在对方机器上被物理删除**——这是点对点共享的固有限制，不是可以修复的缺陷。

**为真的依据**：`MULTI_AGENT.md` §4.5。**这段不得省略、不得改写为「撤回即删除」。**

**表述边界**：撤回授权与停止共享都有对应的 CLI 路径（`pally fed rule revoke` / `pally fed peer revoke` / `pally device revoke`）；
本机数据没有按任务删除或整库擦除的 API（`PRD.md` §10「数据边界」），只能停掉 `pally` 后自行处置数据目录。
因此「删除本机数据」不得改写成「一键删除」或「按任务删除」。

---

## 3. 禁语清单（出现即改）

| 禁止表述 | 为什么 | 正确说法 |
| --- | --- | --- |
| 「撤回即删除」/「一键彻底删除对方数据」 | 无法执行，属虚假承诺 | §2.5 原文 |
| 「无限中继」/「无限任务」 | 有 FUP 与配额（`PRD.md` §2.2） | 「按公平使用策略提供」 |
| 「每月 $20 起」或其他**当作已定价格**的表述 | 定价**未验证**（`PRD.md` §2.2 当前口径） | 「定价未验证／仍在评估中」 |
| 任何**单用户月成本数字** | 未验（`COST-MODEL.md` §4） | 「成本模型可复算，实测数据待真实账单」 |
| 「毫秒级响应」/具体延迟数字 | 本地模拟数据不可外推为生产 | 「本地实测见 `COST-MODEL.md` §3，生产数据待真云」 |
| 「支持 iOS / Android / Windows / Linux / Web」 | 只有 macOS 与 iOS 有壳；其余明确「不支持」 | 「目前支持 macOS 与 iOS；其余端见 `MATRIX.md` §1」 |
| 「端到端加密（所有场景）」 | E2E 覆盖 Federation 信封与 Relay 帧体；**本地 IPC 不是 E2E** | 「跨 Bot 共享与中继链路为端到端加密」 |
| 「AI 自动执行高风险操作」 | 与审批闸门相反 | §2.3 原文 |
| 「离线可用」单独出现 | 离线指 `--offline`（faux provider），不是「无网也能用真模型」 | 「支持离线冒烟验证（`--offline`）」 |
| 「已完成全部路线图」 | 路线图仍有进行中项 | 「见 `ROADMAP.md` 状态列」 |
| 「通知 / 推送已接入」 | 本地通知 feed 已接，APNs 远端推送仍未接 | 「主动建议与本机通知已可用；APNs 远端推送未实现」 |
| 「付费套餐已可购买 / 权益即时生效」 | 收银台、webhook 与 CLI 配额闸门已接线，但商户账户、Payment Link 与真实支付联调待人工完成 | 「订阅通道已接线；支付联调待商户凭据」 |
| 把组件画廊、引导页的展示内容说成你的数据 | 这些是设计展示内容，不是用户数据 | 「界面默认从空状态起步；接入你的数据源后才是你的数据」 |

---

## 4. 发布前核对表

发出的材料（任何形式）逐条打勾：

- [ ] 没有出现 §3 的任何禁语。
- [ ] 提到的平台范围与 `MATRIX.md` §1 一致（macOS / iOS 有壳，其余不支持）。
- [ ] 提到的性能/成本数字，能在 `COST-MODEL.md` 找到同口径实测；否则删掉数字。
- [ ] 涉及删除/撤回的地方，使用 §2.5 原文或同等表述。
- [ ] 定价表述是「未验证／评估中」而非确定价格；若引用引导页档位（Free US$0 / Go US$5 / Plus US$15 / Max US$40），必须同时标「引导页展示值、未验证、非承诺」。
- [ ] 「已完成 / 支持」的说法能在 `ROADMAP.md` 状态列找到对应**已完成**条目。
