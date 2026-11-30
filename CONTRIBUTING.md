# CONTRIBUTING — 开发贡献规范

面向**人类贡献者**；给 AI 编码 agent 的仓库规则见 [`AGENTS.md`](AGENTS.md)。

> **先读三样东西**：[`README.md`](README.md)、[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)、
> [`docs/README.md`](docs/README.md)。

---

## 1. 环境准备

| 用途 | 依赖 | 版本 / 说明 |
| --- | --- | --- |
| 后端与终端 CLI | Go | 以 `apps/backend/go.mod` 的 `toolchain` 为准 |
| UI 宿主 | Go + `github.com/nsgo-dev/nsgo` | `apps/host/go.mod` 锁 v0.4.0 |
| 中转层 | Bun + Cloudflare `wrangler` | `apps/server/package.json` 锁版本 |

---

## 2. 仓库布局

```
apps/backend   Go Agent Runtime（PiG）+ /api/* + 终端 CLI —— 唯一业务逻辑层
apps/host      生产 UI 宿主（Go + TSX）—— 零业务逻辑
apps/gallery   组件画廊（开发用，不进生产包）
apps/server    控制面 + Relay（TypeScript / Cloudflare Workers）—— 仅中转
shared/ui      主应用 TSX 真源 —— 页面与交互，零业务逻辑
shared/components  组件库与 Kit
docs/          文档中心
```

判断落点：任何「该不该执行 / 风险多高 / 任务处于什么状态」的判断都属于 `apps/backend`；
UI 只展示事实与收集决定，server 只转发。

---

## 3. 开发流程

### 3.1 分支

从 `main` 切出，分支名建议 `<type>/<short-topic>`。一次 PR 只做一件事，不要把重构与功能混在一起。

### 3.2 提交信息

用 Conventional Commits，可选 scope：

```
feat(backend): 任务 DAG 补失败传播
fix(host): 审批后刷新快照
docs: 同步 API_SPEC 的端点契约
```

正文解释为什么。

### 3.3 校验顺序

```bash
# 本地快速反馈
cd apps/backend && go test ./...

# 宿主（改动 UI 时）
cd apps/host && go build ./... && go tool nsgo check .

# 中转（改动 server 时）
cd apps/server && bun run check && ./scripts/smoke-local.sh
```

CI 门禁以 `.circleci/config.yml` 为准；红绿以 CI 为最终判据。

---

## 4. 行为变更要同步文档

- 结构：`docs/ARCHITECTURE.md`
- 接口：`docs/API_SPEC.md`
- 权限：`docs/PERMISSIONS.md`
- 表结构：`docs/DATA_MODEL.md`
- 交付状态：`docs/ROADMAP.md`
- 决策：新开 `docs/adr/ADR-000N-*.md`，不改旧 ADR 的结论正文
