# Pally — Slack 客户端与 Agent 协作台

一个窗口里以你的身份读写 Slack 会话，并把消息与指令交给**本机 Agent** 执行。

需求以 [`docs/PRD.md`](docs/PRD.md) 为唯一权威，进度与交付阶段见 [`docs/ROADMAP.md`](docs/ROADMAP.md)；
未实测的性能 / 成本 / 并发一律不作承诺。

---

## 一句话

**`apps/ui` 是 MyGo 单二进制桌面壳；`apps/cli` 是同进程业务层；`apps/server` 只做中转。**

四条硬边界（详见 [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) §0）：

1. **业务逻辑边界**：只存在于 `apps/cli`；UI 与 server 里出现业务判定即为越界。
2. **UI 与业务边界**：UI 只经公开门面调用业务；不判定风险，不导入业务内部包。
3. **本地与云边界**：模型 Key 与正文默认不出本机；上云只有必要元数据与加密帧。
4. **可信与不可信边界**：对方 Bot 内容、下发模块一律按不可信输入处理。

其他口径：BYOM / BYOK 可组合，不设 BYOS（ADR-0001）；桌面壳用 MyGo 原生控件，无 webview 与前端构建链；Slack 内容按不可信输入处理（ADR-0051）。

---

## 目录

```
Pally/
├── apps/
│   ├── cli/       ★ 业务层（PiG）+ app 门面 + /api/* + pally 终端入口
│   ├── ui/        MyGo 桌面壳（单二进制：Slack + Agent 面板）
│   ├── gallery/   组件画廊（开发用，不进生产包）
│   └── server/    中转层：控制面 + Relay（TypeScript / Cloudflare Workers）
├── shared/
│   ├── ui/        迁移期保留的 TSX 源码（不进生产包）
│   └── components/ 迁移期保留的组件库
└── docs/          文档中心（入口 docs/README.md）
```

Rust 后端与 NSH 宿主已按 ADR-0050 删除；ADR 保留全部决策历史，专题文档只描述当前状态。

---

## 快速开始

统一入口在仓库根目录，Go 1.27.3 或更高版本：

```bash
go tool run desktop
```

### 桌面端

```bash
# 一条命令：编译并启动单二进制桌面壳
go tool run desktop

# 打包 macOS 应用与 dmg（在 apps/ui 下）
cd apps/ui && go tool mygo build
```

首次打开在侧栏填 `xoxp-` 用户 token；实时事件另填 Bot 的 `xoxb-` 与 `xapp-` token。
业务在同一进程内运行，不再需要另起 CLI 服务。

### 中转（可选）

```bash
cd apps/server && bun install && bun run dev
```

---

## 校验

```bash
cd apps/cli && gofmt -l . && go vet ./... && go test ./...
cd ../ui && go build ./...
cd ../server && bun install --frozen-lockfile && bun run check
```

CI 门禁以 `.circleci/config.yml` 为准。
