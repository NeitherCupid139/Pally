# Pally — Go Agent Runtime 驱动的个人 Agent

个人 Agent —— 以**本机 Agent Runtime** 为核心，跨端访问、主动服务，并在授权下与其他 Agent 协作。

需求以 [`docs/PRD.md`](docs/PRD.md) 为唯一权威，进度与交付阶段见 [`docs/ROADMAP.md`](docs/ROADMAP.md)；
未实测的性能 / 成本 / 并发一律不作承诺。

---

## 一句话

**`apps/cli` 是本地 Agent 与业务层；`apps/ui` 是桌面 UI 壳；`apps/server` 只做中转。**

四条硬边界（详见 [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) §0）：

1. **业务逻辑边界**：只存在于 `apps/cli`；UI 与 server 里出现业务判定即为越界。
2. **UI 与 Runtime 边界**：UI 关闭不影响任务与策略；TSX 只通过宿主桥取数据。
3. **本地与云边界**：模型 Key 与正文默认不出本机；上云只有必要元数据与加密帧。
4. **可信与不可信边界**：对方 Bot 内容、下发模块一律按不可信输入处理。

其他口径：BYOM / BYOK 可组合，不设 BYOS（ADR-0001）；不引入 Tauri / Electron / React Native；产物预览走宿主原生 WebView，不给模块 `webview` 能力。

---

## 目录

```
Pally/
├── apps/
│   ├── cli/       ★ 本地 Agent（PiG）+ /api/* 契约 + pally 终端入口
│   ├── ui/        桌面 UI 壳（Go + TSX），PallyBridge 真桥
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

统一入口由仓库根目录的 `nsgo run` 扩展提供；若本机还没有 `nsgo`：

```bash
go install github.com/nsgo-dev/nsgo/cmd/nsgo@v0.4.0
```

### 桌面端

```bash
# 一条命令：自动拉起本地 CLI + UI，退出时一起关闭
nsgo run desktop
```

构建结果按源内容缓存；空闲时只轮询轻量 cursor，状态变化时才重建整份 UI 快照。

### 中转（可选）

```bash
cd apps/server && bun install && bun run dev
```

---

## 校验

```bash
cd apps/cli && gofmt -l . && go vet ./... && go test ./...
cd ../ui && go build ./... && go tool nsgo check .
cd ../server && bun install --frozen-lockfile && bun run check
```

CI 门禁以 `.circleci/config.yml` 为准。
