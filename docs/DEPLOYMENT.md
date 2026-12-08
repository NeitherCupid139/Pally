# DEPLOYMENT — 构建、部署与升级

| 字段 | 值 |
| --- | --- |
| 文档编号 | PALLY-DEPLOYMENT |
| 状态 | 生效 |
| 负责 | 各端构建入口、运行模式、部署与升级口径 |
| 不负责 | 需求与验收（`PRD.md` / `ROADMAP.md`）、逐端选型（`TECH_STACK.md`）、接口契约（`API_SPEC.md`） |
| 上游 | `ARCHITECTURE.md`、`TECH_STACK.md` |
| 下游 | `.circleci/config.yml`、`docs/ACCEPTANCE-RUNBOOK.md` |

---

## 1. 运行模式

| 模式 | 入口 | 说明 |
| --- | --- | --- |
| 纯终端 | `apps/cli` 的 `cmd/pally` | 无 UI / 无网络 / 无 Relay 也能跑任务 |
| 单二进制桌面壳 | `apps/ui` | MyGo 原生 UI 与 `apps/cli` 业务同进程；无回环 API |
| 托管中转 | `apps/server` | 控制面（D1）+ Relay（Durable Objects）；CLI 不碰动钱端点 |
| 统一启动 | `go tool run desktop` | 编译并启动单二进制桌面壳 |

---

## 2. 构建与运行

### 统一入口（推荐）

```bash
go tool run desktop                    # 单二进制桌面壳，一条命令
```

实现位于仓库根目录 `tools/run`：只做构建与进程编排，不含业务逻辑；默认离线，设置 `PALLY_MODEL` 后可走真实 provider。二进制按源内容缓存到 `<cache>/pally/run`（`PALLY_RUN_CACHE` 可覆盖）。桌面壳直接调用同进程门面；终端路径仍使用 `/api/*`。

### 本地 CLI

```bash
cd apps/cli
go build ./...
PALLY_OFFLINE=1 go run .                       # 本地 CLI HTTP 服务
PALLY_OFFLINE=1 go run ./cmd/pally run "你好"  # 终端 CLI
```

发现文件写 `<data_dir>/ipc.json`（0600），默认数据目录 `~/.pally`。

### 桌面 UI 壳

```bash
cd apps/ui
go build ./...
go run .
```

UI 壳内嵌 TSX 与组件库，注册 `PallyBridge`；不连 mock，不经浏览器访问 loopback。

### 中转层

```bash
cd apps/server
bun install --frozen-lockfile
bun run dev
```

Relay 只转发加密帧，不存会话正文与模型 Key。

---

## 3. 升级

- CLI schema：单一初始 schema，`PRAGMA user_version = 1`；旧布局的数据库直接替换重建，不做历史迁移。
- 数据：没有跨版本迁移通道；旧布局的数据不保留。
- UI：宿主与 `/api/*` 契约同步升级；不提供旧 `/api/*` 兼容层。
- 云侧：D1 / R2 / KV 绑定与密钥通过 Wrangler 管理；动钱端点只在 `apps/server`。

---

## 4. 人工验收

签名包、设备配对、支付联调、通知与窗口观感按 `docs/ACCEPTANCE-RUNBOOK.md` 执行；CI 通过不等于真机验收通过。
