# ADR-0016：仓库转闭源 + 支付通道定 Dodo Payments

| 字段 | 值 |
| --- | --- |
| 编号 | ADR-0016 |
| 状态 | 生效（2026-11-05） |
| 取代 | `ADR-0014` 的「开源核心 + 零收费代码」约束（插件机制保留为通用扩展点） |
| 关联 | `ROADMAP.md` P1.7 / P1.8 / P1.11；`apps/server/src/billing.ts`；`PERMISSIONS.md` §13（插件机制不变量仍适用） |

## 背景

ADR-0014（2026-11-02）以「产品要开源」为前提，把计费/配额/订阅/Managed 隔离进私有插件仓库
`pally-pro`。2026-11-05 人工拍板两件事：**① 仓库不再开源**——开源核心的前提消失，隔离的
理由随之消失；**② 支付通道选 Dodo Payments**——收费清单 D5 的通道项闭合。

## 决策

| 决策项 | 选择 | 理由 |
| --- | --- | --- |
| 仓库可见性 | 闭源（人工在 GitHub 侧改 private；仓库内文档撤「开源」承诺表述） | 人工决策 |
| 商业代码位置 | 可入主仓：`apps/server`（Hono）承载收银跳转 / webhook / 权益存储，D1 承载订单与权益 | 不再需要为隔离而绕插件 |
| 支付通道 | **Dodo Payments**（MoR）：托管收银台（dashboard 静态 Payment Link）+ Standard Webhooks 回传 | 送到付款页的既定形态；Dodo 兼容 Better Auth 生态；个人/小团队开通门槛低 |
| 身份对齐 | 权益按 Dodo 客户邮箱对齐 Better Auth 的 `user.email`（同邮箱 = 同一人） | 最小实现；不用额外绑定流程 |
| CLI 边界 | **不变**：`apps/cli` 永不碰任何动钱端点，只消费权益做配额判定 | Agent 安全不变量与 ADR-0014 这一半无关 |
| 插件机制 | 保留为**通用扩展点**（用量汇 / 准入 / 端点 / 开关），不再是商业能力的强制边界 | 机制本身成立，`API_VERSION` 不变量不变 |

## 落点

- `apps/server/src/billing.ts`：`GET /api/billing/checkout`（302 → Dodo 托管收银台，
  未配置 fail closed）、`POST /api/billing/webhook`（Standard Webhooks 验签：三头 +
  `{id}.{timestamp}.{rawBody}` HMAC-SHA256 + `whsec_` 解码 + 5 分钟防重放 + `webhook-id`
  幂等）、`GET /api/billing/entitlements`（Better Auth Bearer 会话鉴权，email 只从会话取，
  CLI 配额判定的数据源）。
- `apps/cli/src/plugin/mod.rs` 的 `entitlement` 闸门：只拒不放，Free 档按 24 小时任务数收紧；
  `GET /v1/billing/checkout` 只回托管页的 https 跳转地址（不跟随重定向、不代收），打开外链由宿主做。
- D1：`billing_orders`（`webhook_id` 主键幂等）+ `billing_entitlements`（email 主键）。
- 配置：`DODO_CHECKOUT_URL` / `DODO_PLAN` 走 wrangler vars；`DODO_WEBHOOK_SECRET` 走
  `wrangler secret put`。事件白名单：`payment.succeeded` / `subscription.active` → active，
  `subscription.canceled` / `subscription.expired` → canceled，其余只记订单。

## 后果

**成立**：支付闭环不依赖任何私有仓库；D1 即权益真源；通道凭证只在 Cloudflare 侧。

**代价**：邮箱对齐意味着用户必须用同一邮箱注册与付款（付错邮箱要人工对账）；
权益查询必须有有效会话，无会话或查询失败时 CLI 按 Free 收紧（离线本地路径不设限）；
权益缓存 5 分钟，打开收银台会清缓存以便付款后重新读取。
**未完成**：Dodo 商户账户 / 产品与 Payment Link 创建、`wrangler secret put`、真实支付
联调——需要账号凭据，人工步骤。

## 备选与否决理由

| 备选 | 不采纳理由 |
| --- | --- |
| 保持开源 + 插件隔离（ADR-0014 原样） | 前提（开源）被人工推翻 |
| Stripe / Paddle | 通道决策权在人工，已定 Dodo；不重开 |
| agent 直接调用 Dodo API 动钱 | 违反「CLI 不碰动钱端点」不变量 |
