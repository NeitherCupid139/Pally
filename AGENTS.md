# AGENTS.md — AI 编码指引

本文件给**在此仓库工作的 AI 编码 agent**。人读的入口是 [`README.md`](README.md)，贡献流程见 [`CONTRIBUTING.md`](CONTRIBUTING.md)。

> **动手前先读**：[`docs/README.md`](docs/README.md)（文档中心与写作约定）→ [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)（结构铁律）→
> 与你改动相关的专题文档（`docs/AGENT_RUNTIME.md` / `TECH_STACK.md` / `ROADMAP.md`）。

---

## 1. 一句话记住仓库结构

**`apps/ui` 是唯一运行时——MyGo 原生 Go UI 桌面应用；Agent 在本机（pi / opencode），经 ACP 直连。无自有后端、无中转。**

| 目录 | 本质 | 允许写什么 |
| --- | --- | --- |
| `apps/ui` | **MyGo 原生 Go UI 桌面应用** | 对话界面、ACP 桥接（发现/握手/会话/轮次）；不做策略二裁、不代执行工具 |
| `apps/ui/internal/acp` | ACP 客户端 | 拉起本机子进程，`sdk.Client` 回调实现；文件/终端请求如实拒绝 |
| `docs` | 文档中心 | 入口 `docs/README.md` |

旧结构（Rust `apps/cli`、中转 `apps/server`、NSH 宿主壳与 TSX 组件库）已下线，依据 ADR-0048。

---

## 2. 铁律（违反即为 bug）

1. **策略、审批、工具执行只归本机 Agent**。Pally 的 Go 层出现风险判定、任务状态机、二次放行即为越界（ADR-0048）。
2. **ACP 权限回调只选首个允许项**：Agent 给 `allow_once` / `allow_always` 时选首个，否则取消本轮；不自创风险等级。
3. **不代执行**：`fs/*` 与 `terminal/*` 请求一律报错返回，不假装执行。
4. **流式信号只经 `Context.Post` 写**：goroutine 里禁直写信号；handler 与 `Watch` 的 apply 之外不写信号（`mygo vet` 会抓）。
5. **本机直连不设中转**：不新增 loopback API、不新增云端服务、不持久化会话正文与模型 Key。
6. **生态复用优先**：ACP 客户端用现成 `github.com/coder/acp-go-sdk`，不手搓 JSON-RPC；MyGo、pi-acp 均为现成实现，只保留薄粘合层。
7. **版本锁定在 `go.mod`**：MyGo 库与 CLI、ACP SDK 的版本只认 `apps/ui/go.mod`，升级先读锁定源码再过 vet 与测试。

---

## 3. 改代码时的落点

- **新增/改动行为**：先在 `apps/ui` 的无窗口测试（`ui.NewTester`）里验证，再谈界面。
- **新增 Agent**：只在 `internal/acp` 的 `Agents()` 加发现条目，不新开第二套连接层。
- **新增 ACP 能力**：实现 `sdk.Client` 对应回调时如实拒绝或转发，不静默假成功。
- **平台控件/原生界面**：只用 MyGo `ui` 与 `style`；不用 WebView、不用第二套前端构建链。

---

## 4. 文档约定（改代码要同步文档）

文档中心是 [`docs/README.md`](docs/README.md)，其 §3 / §4 是**强制约定**：

- 中文为主，技术名词/代码标识保留英文。
- **MyGo 固定指 [mygo.run](https://mygo.run/zh/docs/cli) 的 Go 桌面框架**，首次出现必须给链接。
- 编号：需求 `PRD-x.y`、非功能 `NFR-<类别>-<序号>`、交付物 `P<阶段>.<序号>`、决策 `ADR-000N`。
- **决策不写进正文，写进 `docs/adr/`**；正文只放结论与链接。
- **一张图 / 一张表只在一处出现**，其余位置给链接（避免两处漂移）。
- 每篇文档必备：头部元数据表（文档编号 / 状态 / 负责 / 不负责 / 上游 / 下游）+ 明确的「负责什么 / 不负责什么」；正文只写当前状态，不写版本号、日期、修订流水或历史方案。
- **改了行为就同步文档**：结构改动看 `ARCHITECTURE.md`，运行时改动看 `AGENT_RUNTIME.md`，选型改动看 `TECH_STACK.md`，交付状态看 `ROADMAP.md`。
- ADR 保留全部决策历史：ADR 只写决策与理由，不写实现落点、路径、常量与版本号。**结论变更必须新开 ADR**，旧 ADR 的原决策正文保持原样，只在状态行标注「被 ADR-000N 取代」（部分取代写清仍有效的部分），编号保留不复用。事实变化改专题文档，不改 ADR 的决策正文。

---

## 5. 校验

本地提交前跑：

```bash
cd apps/ui && go tool mygo vet . && CGO_ENABLED=0 go test ./...
```

自动化只覆盖逻辑层；视觉、窗口观感、真机能力仍靠人工（`docs/ACCEPTANCE-RUNBOOK.md`）。

> 离线可测：无 opencode / pi-acp 时，视图测试仍可无窗口运行；连接失败呈现见状态行。

---

## 6. 提交信息

用 **Conventional Commits**（可选 scope），例如：

```
feat(ui): ACP 增加会话取消与工具行
fix(ui): 状态行连接失败明示缺失的 Agent
docs: 同步 AGENT_RUNTIME 的权限回调口径
```

- 保持主题简洁但描述清楚。
- 正文解释**为什么**（必要时）。
- 不要在未获指示时创建新分支或提交。

---

## 7. 不该做的事

- 不要把风险判定、策略规则或任务状态机搬回 `apps/ui`。
- 不要为「通过测试」而放宽权限回调或静默吞掉 ACP 错误。
- 不要引入未在 `docs/TECH_STACK.md` / ADR 中论证过的新框架或第二套运行时。
- 不要提交密钥、`.env`、证书、签名产物（见 `.gitignore`）。
- 不要在 ADR 里改写已生效结论而不开新 ADR；事实变化直接更正正文，结论变更才新开 ADR 并标注「被 ADR-000N 取代」。
