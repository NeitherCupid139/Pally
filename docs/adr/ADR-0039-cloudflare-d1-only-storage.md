# ADR-0039：本地与云端统一使用 SQLite 方言，不引入 PostgreSQL

| 字段 | 值 |
| --- | --- |
| 文档编号 | ADR-0039 |
| 状态 | 已采纳 |
| 负责 | 本地运行时、Cloudflare 托管控制面与 Self-hosted 的持久化引擎范围 |
| 不负责 | 表结构和迁移脚本细节（`DATA_MODEL.md`）、控制面端点（`API_SPEC.md`）及托管计费（`ROADMAP.md` P1.7/P1.8） |
| 上游 | `PRD.md` §4.2、§4.4；`ARCHITECTURE.md` §3.5；ADR-0004 |
| 下游 | `PRD.md` §4.2；`ARCHITECTURE.md` §3.5；`DATA_MODEL.md` §7.4；`TECH_STACK.md` §6；`DEPLOYMENT.md` §5 |

## 背景

此前的方向性文档把本地存储定为 SQLite，并提出托管侧可能使用 PostgreSQL。但实际托管部署使用 Workers 与 D1；控制面的设备、票据和权益元数据已存 D1，仓库没有 PostgreSQL 驱动。继续保留未实现的 PG 映射会让人误以为第二套 SQL 方言已选定。

## 决策

| 场景 | 存储选择 |
| --- | --- |
| 本地 Agent Runtime | `pally.db` SQLite，使用 `PRAGMA user_version` 做向前迁移 |
| Cloudflare 控制面与托管元数据 | D1（SQLite 方言），使用 `apps/server/migrations/` |
| Self-hosted | SQLite 文件，复用本地相同 schema 与迁移，不要求用户自备 PostgreSQL |
| 托管任务、事件与审计（若实现） | 目标同为 D1；租户隔离、容量与分片等按实测另行设计，目前未实现 |
| 会话正文 | 本地 JSONL；上云与否仍受用户开关控制，云端存储尚未实现 |

不引入 PostgreSQL、ORM、跨库查询抽象或 PG 专用 SQL。迁移继续手写并只向前追加；D1 与本地 SQLite 的能力差异须以实际验证为准。本地可用的 FTS5/trigram 等功能不能假定在 D1 同样可用。

Durable Object 的 SQLite 存储只适用于按设备隔离的 Relay 状态，不用作跨设备任务或审计的共享数据库。DO 数据面边界见 ADR-0004、ADR-0013。

## 备选方案

| 方案 | 不采用的原因 |
| --- | --- |
| 托管另设 PostgreSQL | 增加第二套数据库主机、备份与迁移运维；当前单用户工作负载尚无已验证收益 |
| 把业务表存入每设备一个 DO | 跨设备查询需扇出到多个独立 DO，不适合作为共享控制面数据源 |
| 保留未实现的 PG 映射作为未来方向 | 容易被当成已选方案并诱发依赖 PG 的 SQL 设计 |
| 引入 ORM 统一两种方言 | 当前仅有 SQLite 方言，增加抽象层没有实际收益 |

## 后果

- `DATA_MODEL.md`、`ARCHITECTURE.md` 与 `PRD.md` 的托管存储说明应统一为 D1，而非 PostgreSQL 映射。
- CLI 迁移以 `PRAGMA user_version` 管理；server 使用 D1 migrations。两边都只向前迁移，不隐式降级。
- D1 容量、写入速率与租户分库策略仍是未验指标；在托管灰度和成本测试前，不写数字或承诺。
- Cloudflare 自动生成类型中的 PostgreSQL 字样不代表项目使用 PostgreSQL，不应据此更改选型。
