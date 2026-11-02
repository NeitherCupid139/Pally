# COST-MODEL — 单用户成本口径与实测（P1.7 / NFR-COST-1）

| 字段 | 值 |
| --- | --- |
| 文档编号 | PALLY-COST-MODEL |
| 版本 | v0.1.1-draft |
| 状态 | 草案（**部分实测**；真云 Relay 已部署并累计账单，模型侧与 Managed 侧未实测） |
| 日期 | 2026-11-02 |
| 上游依据 | `PRD.md` §2.2、§8（NFR-COST-1）；`ROADMAP.md` P1.7；`DEPLOYMENT.md` §2、§5 |

> **口径纪律**（`PRD.md` §2.2 / 铁律 9）：未实测的成本**不得**写成承诺值。
> 本文区分三类数字：**实测**（本机可复现）、**估算**（用量 × 用户配置的单价）、
> **未知**（需真实账单）。定价与「无限中继」类表述在实测完成前不得对外。

## 1. 成本构成

| 组成 | 归属 | 计量方式 | 本仓库状态 |
| --- | --- | --- | --- |
| 模型推理 | 用户（BYOK，自带 Key） | tokens × provider 单价 | **用量已记账**，单价由用户配置 → 估算可算 |
| 本机运行时（CLI / 桌面 / iOS） | 用户 | 设备成本 | 自托管，无按量计费 |
| 中转层（Workers + D1 + DO） | 托管方（Managed）或用户（Self-hosted） | 请求数 × 帧大小 × 时长 | **本地吞吐/延迟已实测**；真云已部署（2026-11-02，`DEPLOYMENT.md` §5.2），账单从部署日累计，**计费周期未跑满** |
| 推送（APNs 等） | 托管方 | 推送量 | 未实现（P1.4 的 Notify 尚未接 APNs） |

## 2. 模型成本：用量 × 单价（可复算）

**用量来源**：本机 `usage_records`（P1.7 实现）——每次模型调用一行：
`provider`、`model`、`input/output/cache_read/cache_write/total_tokens`、`cost_usd`
（provider 自报值，可能为空）。

**单价来源**：**用户自己配置**（我们不内置任何「官方价」——内置即等于替 provider 承诺价格）：

```toml
# ~/.pally/config.toml
[pricing]
"anthropic/claude-3-5-sonnet-latest" = { input = 3.0, output = 15.0 }   # USD / 百万 tokens
```

或环境变量 `PALLY_PRICING_JSON`（同名键的 JSON 对象）。

**算式**：

```
cost(model) = input_tokens / 1e6 × price.input + output_tokens / 1e6 × price.output
```

**工具**：`pally cost model --days 30`（估算）、`pally cost prices`（当前价目表）。

**实测样例**（本地 faux provider，3 次调用 4773 输入 / 75 输出 tok，配置
`faux/faux-1 = {3.0, 15.0}`）→ 估算 `$0.0154`，与手算
`4773/1e6×3 + 75/1e6×15 = 0.01544` 一致 —— **算式可复算**，但单价是**示例值**，
不是 faux 的真实价格（faux 无真实计费），因此该数字**不是**单用户月成本实测。

## 3. 中转层：中继吞吐与延迟（实测）

**方法**：本地 `wrangler dev`（Miniflare 模拟 Cloudflare runtime）+ 真实 agent
出站长连接；经 Relay 隧道连续 100 次 `GET /v1/health`，统计吞吐与延迟分位。

| 指标 | 实测值（本地模拟环境） |
| --- | --- |
| 吞吐 | 372 req/s（100 请求 / 0.27s，0 失败） |
| 延迟 P50 | 2.4 ms |
| 延迟 P95 | 3.4 ms |
| 延迟 max | 18.7 ms |
| 单 DO 在途上限 | 256（`MAX_INFLIGHT`，超限 503） |
| 单帧体上限 | 24 MiB（DO WebSocket 消息 32 MiB 上限内） |

**隧道附加延迟实测**（`pally relay probe`，20 次采样，同一本地模拟环境）：
loopback 基线 P50 0.21ms / P95 3.03ms，经 Relay 隧道 P50 2.77ms / P95 9.83ms
——**隧道附加延迟 P50 2.56ms**（P2P 直连若成立可省这一层）。

**真实网络（2026-11-02，真云 Relay 部署后）**：同一探测对
`pally-server.2694674113.workers.dev`（D1/DO 落在 WNAM）跑 30 次、只计 2xx——
经 Relay 隧道 **P50 769 ms / P95 935 ms**，隧道附加延迟 P50 769 ms。
这说明本地模拟数字与生产相差两个量级；它只是「本机当前网络 → 该 Relay」的单点采样，
不能代表其他用户，也不进成本算式（延迟不是计费维度）。

**边界**：这是**本地模拟环境**的数字，不等于 Cloudflare 生产网络的真实延迟；
也不能换算成账单金额（Cloudflare 的计费维度是请求数 × CPU 时间 × 出站带宽，
与本表无直接换算关系）。**真实账单仍需真云部署后从 Cloudflare 侧导出**。

**空闲成本**：Relay 用 **SQLite-backed Durable Object + WebSocket Hibernation**
（ADR-0013），空闲配对不唤醒 DO——这是「单用户月成本可接近零」的**设计依据**，
但**具体金额取决于账户套餐与实际流量，未实测**。

## 4. 单用户月成本：结论与未完成项

**当前能给出的**：
- 模型侧：算式可复算，用量真实记账（`pally cost model`）。
- 中转侧：吞吐/延迟有本地实测数，空闲成本有设计依据（hibernation）。

**当前不能给出的**（**不得**外推为承诺值）：
- 「单用户每月 X 美元」——需要：① 真实 provider 账单（一个月真实用量）；② 真云 Relay
  的实际计费；③ 托管形态的存储/出站/推送开销。
- `$20 / $40` 定价（`PRD.md` §2.2）——**仍是商业假设**，本文不改变其状态。

**要完成 NFR-COST-1 需要**：
1. 用真实 provider Key 跑满一个计费周期（≥30 天）并导出 provider 账单；
2. 同期从 Cloudflare 侧导出 Worker/D1/DO 的用量与费用；
3. 把两者按「每活跃用户 / 每任务」归一，写回本文 §4，并**同时**更新 `PRD.md` §2.2
   的定价口径（届时才可从「假设」改为「有依据」）。

## 5. 变更记录

| 版本 | 日期 | 变更 |
| --- | --- | --- |
| v0.1.0-draft | 2026-11-02 | 初稿：成本构成表、模型成本算式（`pally cost`）、中转层本地实测（372 req/s，P50 2.4ms / P95 3.4ms）、单用户月成本结论与缺口清单 |
| v0.1.1-draft | 2026-11-02 | §3 增加真云 Relay 的真实网络延迟（P50 769 ms / P95 935 ms，单点采样口径）；§1 中转层状态改为「真云已部署、计费周期未跑满」 |