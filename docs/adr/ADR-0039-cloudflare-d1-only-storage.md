# ADR-0039：存储统一为 SQLite 方言——本地 SQLite、云端 D1，不引入 PostgreSQL

| 字段 | 值 |
| --- | --- |
| 文档编号 | ADR-0039 |
| 状态 | 已采纳 |
| 负责 | 持久化引擎的范围：本地运行时、托管控制面与 Self-hosted 各自用什么库；是否允许第二套 SQL 方言 |
| 不负责 | 表结构与迁移规则（`DATA_MODEL.md`）、控制面端点（`API_SPEC.md`）、托管形态与计费（`ROADMAP.md` P1.7 / P1.8） |
| 上游 | `PRD.md` §4.2、§4.4；`ARCHITECTURE.md` §3.5；产品决策（2026-11-14）；ADR-0004 |
| 下游 | `PRD.md` §4.2；`ARCHITECTURE.md` §3.5；`DATA_MODEL.md` §7.4；`TECH_STACK.md` §6；`DEPLOYMENT.md` §5 |

## 背景

`PRD.md` §4.2 此前的存储选型是「SQLite（本地）/ PostgreSQL（托管按需）」，`ARCHITECTURE.md` §3.5 与
`DATA_MODEL.md` §7.4 各有一张「托管 PostgreSQL 映射（未实现）」的方向表。

但实际部署面是 Cloudflare：`apps/server/wrangler.toml` 已绑定 D1（`pally-control`，`migrations/` 目录），
控制面的设备、票据、权益都在 D1；仓库依赖树里没有 `postgres` / `sqlx` / `diesel`。托管侧从未引入 PG，
那张映射表只是方向性文字。

产品决策（2026-11-14）：**不引入 PostgreSQL，统一用 SQLite 方言（云端 D1）**。

## 决策

- **本地运行时**：SQLite 文件（`pally.db`），沿用 `PRAGMA user_version` 的向前迁移。
- **云端控制面与托管元数据**：Cloudflare D1（SQLite 方言），沿用 `apps/server/migrations/`。
- **Self-hosted**：SQLite 文件，与本地运行时同一套 schema 与迁移；不要求用户自备 PG。
- **不引入第二套 SQL 方言**：无 PG 专用 SQL、无 ORM、无跨库抽象层；迁移继续手写、只向前追加。
- **托管任务 / 事件 / 审计若落云端**：目标库同样是 D1；租户隔离与分库/分表策略属于托管形态的一部分，
  当前未实现，按实测后定，不预写结构。
- **会话正文**：本地 JSONL；上云与否仍按用户开关，未实现，且不因此引入 PG。

## 备选与否决理由

- **托管用 PostgreSQL**：生态成熟、查询能力强。但当前部署面是 Workers + D1，PG 需要另起一台数据库主机，
  等于把单一 Cloudflare 部署拆成两套运维、两套备份、两套迁移；收益（跨租户复杂查询）在单用户场景下不成立。否决。
- **用 Durable Object 的 SQLite 存业务表**：DO 已有 SQLite-backed 存储。但 DO 是「每设备一个隧道状态」的作用域，
  不是可跨设备查询的共享库；把任务/审计放进去会让控制面查询退化为逐 DO 扇出。否决。
- **保留 PG 映射文字、暂不实现**：「方向性文字」会继续被误读成已选型，并诱导后续按 PG 写 SQL。否决——直接删除该映射。
- **引入 ORM / 查询构建器统一两种方言**：在只有 SQLite 的前提下是纯增负担。否决。

## 后果

- `DATA_MODEL.md` §7.4 由「托管 PostgreSQL 映射」改为「托管 D1 映射」；`ARCHITECTURE.md` §3.5 与
  `PRD.md` §4.2 同步为「SQLite（本地）/ D1（Cloudflare 托管）」。ADR-0003 的平台清单不受影响。
- 两套迁移入口保留但同方言：CLI 侧 `PRAGMA user_version`，server 侧 `migrations/`（D1）。
  两者都只向前追加，不支持隐式降级（既有规则）。
- 本地可用的 SQLite 特性（如 FTS5 trigram）不等于 D1 同样可用；托管侧若需要检索，
  必须先实测目标库能力再落表，未验证不写成承诺。
- D1 的单库容量、写入速率与单租户分库策略属**未验指标**：在 NFR-COST-1 与托管灰度实测前，
  不写数字、不做承诺（`PRD.md` §8、`COST-MODEL.md` §4）。
- `apps/server/worker-configuration.d.ts` 里出现 PostgreSQL 字样的是 Cloudflare 自动生成的绑定类型注释，
  不是选型声明，不随本文改动。