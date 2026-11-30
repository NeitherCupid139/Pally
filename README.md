# Pally — Go Agent Runtime 驱动的个人 Agent

个人 Agent —— 以**本机 Agent Runtime** 为核心，跨端访问、主动服务，并在授权下与其他 Agent 协作。

需求以 [`docs/PRD.md`](docs/PRD.md) 为唯一权威，进度与交付阶段见 [`docs/ROADMAP.md`](docs/ROADMAP.md)；
未实测的性能 / 成本 / 并发一律不作承诺。

---

## 一句话

**`apps/backend` 是唯一的后端与业务层；`apps/host` 是生产 UI 宿主；`apps/server` 只做中转。**

四条硬边界（详见 [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) §0）：

1. **业务逻辑边界**：只存在于 `apps/backend`；UI 与 server 里出现业务判定即为越界。
2. **UI 与 Runtime 边界**：UI 关闭不影响任务与策略；TSX 只通过宿主桥取数据。
3. **本地与云边界**：模型 Key 与正文默认不出本机；上云只有必要元数据与加密帧。
4. **可信与不可信边界**：对方 Bot 内容、下发模块一律按不可信输入处理。

其他口径：BYOM / BYOK 可组合，不设 BYOS（ADR-0001）；不引入 Tauri / Electron / React Native；产物预览走宿主原生 WebView，不给模块 `webview` 能力。

---

## 目录

```
Pally/
├── apps/
│   ├── backend/   ★ Go Agent Runtime（PiG）+ /api/* 契约 + 纯终端 CLI
│   ├── host/      生产 UI 宿主（Go + TSX），PallyBridge 真桥
│   ├── gallery/   组件画廊（开发用，不进生产包）
│   └── server/    中转层：控制面 + Relay（TypeScript / Cloudflare Workers）
├── shared/
│   ├── ui/        主应用 TSX 真源（页面与交互）
│   ├── components/ 组件库与 Kit
│   └── host-capabilities.json（仅历史参考，桥由宿主代码授予）
└── docs/          文档中心（入口 docs/README.md）
```

Rust 后端与 NSH 宿主已按 ADR-0050 删除；ADR 保留全部决策历史，专题文档只描述当前状态。

---

## 快速开始

### 终端

```bash
cd apps/backend
PALLY_OFFLINE=1 go run ./cmd/pally run "帮我把这周的日程整理一下"
```

无 UI、无网络、无 Relay 也能跑完整闭环。其他子命令：

```bash
go run ./cmd/pally task list
go run ./cmd/pally approval list
go run ./cmd/pally audit
go run ./cmd/pally policy test fs.read /tmp/a.txt
go run ./cmd/pally port export ../old/pally.db snapshot.json
```

完整用法见 [`apps/backend/README.md`](apps/backend/README.md)。

### 后端 + UI

```bash
# 终端 A：Go 后端（只监听 loopback）
cd apps/backend && PALLY_OFFLINE=1 go run .

# 终端 B：生产 UI 宿主
cd apps/host && go run .
```

### 中转（可选）

```bash
cd apps/server && bun install && bun run dev
```

---

## 校验

```bash
cd apps/backend && gofmt -l . && go vet ./... && go test ./...
cd ../host && go build ./... && go tool nsgo check .
cd ../server && bun install --frozen-lockfile && bun run check
```

CI 门禁以 `.circleci/config.yml` 为准。
