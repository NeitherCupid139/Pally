# COST-MODEL — 单用户成本口径与实测

| 字段 | 值 |
| --- | --- |
| 文档编号 | PALLY-COST-MODEL |
| 状态 | 生效 |
| 负责 | 成本构成归类、模型成本算式（用量 × 用户配置单价）、中转层实测口径、单用户月成本的缺口 |
| 不负责 | 定价决策与商业假设（[`PRD.md`](PRD.md) §2.2）、Relay 实现与部署步骤（[`DEPLOYMENT.md`](DEPLOYMENT.md) §5）、对外文案禁语（[`PUBLIC-COPY.md`](PUBLIC-COPY.md) §3） |
| 上游 | [`PRD.md`](PRD.md) §2.2、§8（NFR-COST-1）；[`ROADMAP.md`](ROADMAP.md) P1.7；[`DEPLOYMENT.md`](DEPLOYMENT.md) §2、§5 |
| 下游 | [`PUBLIC-COPY.md`](PUBLIC-COPY.md) §3（不得出现未实测的成本数字）、[`ROADMAP.md`](ROADMAP.md) §5.1（NFR-COST-1 验收） |

> **口径纪律**（`PRD.md` §2.2、`ROADMAP.md` 贯穿原则 4）：未实测的成本**不得**写成承诺值。
> 本文只出现三类数字：**实测**（标注环境，可复跑）、**估算**（用量 × 用户配置单价）、
> **未验**（需真实账单）。没有标注的数字按估算或未验读。

## 1. 成本构成

| 组成 | 归属 | 计量方式 | 本仓库状态 |
| --- | --- | --- | --- |
| 模型推理 | 用户（BYOK，自带 Key） | tokens × provider 单价 | 用量已记账（`usage_records`），单价由用户配置 → 可估算 |
| 本机运行时（CLI / 桌面 / iOS） | 用户 | 设备成本 | 自托管，无按量计费 |
| 中转层（Workers + D1 + DO） | 托管方（Managed）或用户（Self-hosted） | 请求数 × 帧大小 × 时长 | 吞吐/延迟有本地实测（§3）；真云 Relay 在跑（`DEPLOYMENT.md` §5.1），Cloudflare 侧账单未导出，计费周期未跑满 → **账单未验** |
| 推送（APNs 等） | 托管方 | 推送量 | APNs 远端推送未实现；本机通知中心投递已接（通知 feed → 原生投递 → ack） |

## 2. 模型成本：用量 × 单价（可复算）

**用量来源**：本机 `usage_records`——每次模型调用一行：
`provider`、`model`、`input_tokens` / `output_tokens` / `cache_read` / `cache_write` /
`total_tokens`、`cost_usd`。落库点在 `apps/cli/internal/tasks/service.go` 的 `LoopEvent::Usage` 分支；
只存数字与模型标识，不落提示词与回复正文。

`cost_usd` 取 octet `TurnFinished.turn_cost.total`（微美元 → USD）（`apps/cli/internal/store/store.go` 的 `LoopEvent::Usage`）：
anthropic 与 openai-compatible provider 在流末按模型自带价目表重算，faux 恒为 `0`。
它只用于 `pally usage` 展示，**不参与** `pally cost model` 的估算——后者只认下面这份
用户配置的单价，避免替 provider 承诺价格。

**单价来源**：**用户自己配置**（不内置任何「官方价」——内置即等于替 provider 承诺价格）：

```toml
# ~/.pally/config.toml
[pricing]
"anthropic/claude-3-5-sonnet-latest" = { input = 3.0, output = 15.0 }   # USD / 百万 tokens
```

键形如 `provider/model`，值单位是 USD / 百万 tokens。价目表解析顺序（`apps/cli/internal/store/store.go` 的 `load_prices`）：

1. 环境变量 `PALLY_PRICING_JSON`（同名键的 JSON 对象，优先级最高）；
2. 配置文件 `[pricing]` 段：路径取 `PALLY_CONFIG`，未设时用 `~/.pally/config.toml`——**不读 `--data-dir` 下的 `config.toml`**（`pally cost` 与 `pally serve` 的配置来源因此可能不同）。

**算式**：

```
cost(model) = input_tokens / 1e6 × price.input + output_tokens / 1e6 × price.output
```

算式**只覆盖 input / output**：`cache_read` / `cache_write` 已记账，但当前不进估算（见 §4）。
价目表缺失的模型不计入合计，命令会在末尾报「N 个模型没有价目表 → 未计入」。

**工具**：`pally cost model --days 30`（按模型估算）、`pally cost prices`（打印当前生效价目表）。

**本地实测样例**（本机 faux provider，3 次调用 4773 输入 / 75 输出 tok，配置
`faux/faux-1 = {3.0, 15.0}`）→ 估算 `$0.0154`，与手算
`4773/1e6×3 + 75/1e6×15 = 0.01544` 一致——**算式可复算**。但单价是**示例值**，
不是 faux 的真实价格（faux 无真实计费），因此该数字**不是**单用户月成本实测。

## 3. 中转层：中继吞吐与延迟（实测）

**方法**：本地 `wrangler dev`（Miniflare 模拟 Cloudflare runtime）+ 真实 agent
出站长连接；经 Relay 隧道连续 100 次 `GET /api/health`，统计吞吐与延迟分位。

| 指标 | 本地实测值（`wrangler dev` 模拟环境） |
| --- | --- |
| 吞吐 | 372 req/s（100 次请求 / 0.27s，0 失败） |
| 延迟 P50 | 2.4 ms |
| 延迟 P95 | 3.4 ms |
| 延迟 max | 18.7 ms |
| 单 DO 在途上限 | 256（`MAX_INFLIGHT`，超限 503） |
| 单帧体上限 | 24 MiB（DO WebSocket 消息 32 MiB 上限内） |

上表吞吐与分位的采点脚本不在仓库内（循环 100 次 `GET /api/health` 即可复跑）；
`pally relay probe` 只复跑下面的延迟对比，不复跑吞吐。

**隧道附加延迟（本地实测）**：`pally relay probe`（默认 20 次采样，`--samples` 可调；
需先有 Relay 基址——`config.toml` 的顶层 `relay = "wss://…"` 或 `PALLY_RELAY_URL`），同一 `wrangler dev` 环境——
loopback 基线 P50 0.21 ms / P95 3.03 ms，经 Relay 隧道 P50 2.77 ms / P95 9.83 ms，
即**隧道附加延迟 P50 2.56 ms**（P2P 直连若成立可省这一层）。

**真实网络单点采样**：对已部署的 `pally-server.2694674113.workers.dev`（D1/DO 落在 WNAM）
同一探测跑 30 次、只计 2xx——经 Relay 隧道 **P50 769 ms / P95 935 ms**，
隧道附加延迟 P50 769 ms。这是「本机当前网络 → 该 Relay」的单点采样，
不代表其他用户，也不进成本算式（延迟不是计费维度）。

**边界**：上表是**本地模拟环境**的数字，不等于 Cloudflare 生产网络的真实延迟；
也不能换算成账单金额（Cloudflare 的计费维度是请求数 × CPU 时间 × 出站带宽，
与本表无直接换算关系）。**真实账单仍需从 Cloudflare 侧导出**。

**空闲成本**：Relay 用 **SQLite-backed Durable Object + WebSocket Hibernation**
（`apps/server/wrangler.toml` 的 `new_sqlite_classes`、`apps/server/src/tunnel.ts` 的
`ctx.acceptWebSocket`，依据 `ADR-0013`），DO 状态全在内存、不落存储，空闲配对不唤醒 DO——
这是「单用户月成本可接近零」的**设计依据**，但具体金额取决于账户套餐与实际流量，**未验**。

## 4. 单用户月成本：结论与缺口

**能给出的结论**：
- 模型侧：算式可复算，用量真实记账（`pally cost model`）。
- 中转侧：吞吐/延迟有本地实测数，空闲成本有设计依据（hibernation）。

**不能给出的结论**（**不得**外推为承诺值）：
- 「单用户每月 X 美元」——需要以下三项实测，缺一不可：
  1. **真实 provider 账单**：用真实 provider Key 跑满一个计费周期（≥30 天）并导出账单；
  2. **真云 Relay 账单**：同期从 Cloudflare 侧导出 Worker/D1/DO 的用量与费用；
  3. **托管形态开销**：托管方的存储、出站带宽与推送成本。
- 定价（`PRD.md` §2.2）**未验证**：引导页当前展示四档 **Free(US$0) / Go(US$5) / Plus(US$15) / Max(US$40)**（`shared/ui/src/components/onboarding/tiers.ts`，年付按十个月计价），这是**引导页展示值、未经验证、不是承诺**；本文不改变其状态。

三项之外，算式本身还有一处覆盖缺口：`cache_read` / `cache_write` 已记账但不进
`pally cost model` 的估算，缓存计费模型补齐前，估算值对高缓存命中的用量偏低。

三项账单到齐后，按「每活跃用户 / 每任务」归一写回本节，并**同时**更新
`PRD.md` §2.2 的定价口径（届时才可从「假设」改为「有依据」），NFR-COST-1 才算验收通过。
