# USAGE — 常用命令

面向日常使用；开发约束见 [`AGENTS.md`](../AGENTS.md)，逐端点契约见 [`API_SPEC.md`](docs/API_SPEC.md)。

---

## 1. 终端

```bash
cd apps/backend

# 离线跑一轮任务（不联网、不需要 Key）
PALLY_OFFLINE=1 go run ./cmd/pally run "帮我把这周的日程整理一下"

# 任务 / 审批 / 审计
go run ./cmd/pally task list
go run ./cmd/pally task show <id>
go run ./cmd/pally approval list
go run ./cmd/pally audit
go run ./cmd/pally policy test fs.read /tmp/a.txt

# 数据迁移
go run ./cmd/pally port export ../old/pally.db snapshot.json
go run ./cmd/pally port import snapshot.json
```

全局参数：`--data-dir`、`--work-dir`、`--model`、`--offline`。

---

## 2. 后端 + UI

```bash
# 终端 A
cd apps/backend && PALLY_OFFLINE=1 go run .

# 终端 B
cd ../host && go run .
```

后端只监听 loopback；UI 经 `PallyBridge` 读 `ipc.json` 并调用 `/api/*`。

---

## 3. 中转

```bash
cd apps/server
bun install --frozen-lockfile
bun run dev
```

---

## 4. 校验

```bash
cd apps/backend && go test ./...
cd ../host && go build ./... && go tool nsgo check .
```
