# AGENTS.md — AI 编码指引

本文件给**在此仓库工作的 AI 编码 agent**。人读的入口是 [`README.md`](README.md)，贡献流程见 [`CONTRIBUTING.md`](CONTRIBUTING.md)。

> **动手前先读**：[`docs/README.md`](docs/README.md) → [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) →
> 与你改动相关的专题文档（`API_SPEC.md` / `PERMISSIONS.md` / `DATA_MODEL.md` / `TECH_STACK.md` / `TESTING.md` / `DEPLOYMENT.md`）。

---

## 1. 一句话记住仓库结构

**`apps/backend` 是唯一的后端与业务层（Go + PiG）；`apps/host` 是生产 UI 宿主；`apps/server` 只是中转。**
Rust 后端与 NSH 宿主已删除（ADR-0050），ADR 保留决策历史。

| 目录 | 本质 | 允许写什么 |
| --- | --- | --- |
| `apps/backend` | Go Agent Runtime（内嵌 PiG） | 任务状态机、策略、审批、工具、存储、IPC、设备、Relay、MCP、定时、A2UI |
| `apps/host` | 生产 UI 宿主（Go + TSX） | 嵌入 view、平台能力、PallyBridge；零业务逻辑 |
| `apps/gallery` | 开发画廊 | 组件预览；不进生产包 |
| `shared/ui` / `shared/components` | TSX 真源 | 页面与交互、组件；零业务逻辑 |
| `apps/server` | 中转 | 身份、设备、票据、加密帧转发、限额；不做业务决策 |

---

## 2. 铁律

1. **业务逻辑只允许写在 `apps/backend`**。UI 出现「判断该不该执行 / 算风险等级 / 改任务状态」即为越界。
2. **PiG 的 API 只允许出现在运行时适配层**；其他模块不得直接依赖 PiG 的包。
3. **`shared/ui` 禁止** `react` / `react-dom` / DOM API / `localStorage` / 浏览器专有对象；只用宿主元素与模块 API。
4. **风险判定与任务状态由 `apps/backend` 决定**，不由模型、不由 UI。放行执行点在 PiG 的 `BeforeToolCall` 钩子（`internal/gate`）。
5. **高危接口不直接下发**：`grant.*` / `device.*` / `secret.*` / `model.import.apply` 只由宿主原生界面发起；审批决定由应用内 Kit 弹窗采集，风险与放行仍由后端独断。
6. **本地 API 默认只监听 loopback**。
7. **模型 Key 与正文默认不出本机**；日志与持久化不落密钥与正文。
8. **未实测的性能 / 成本 / 并发 / 开通时间不得写成承诺值**。
9. **生态复用优先**：成熟开源已有的能力（MCP、cron、IMAP、CLI 框架等）优先接入，自身只保留薄粘合层。
10. **后端永不碰动钱端点**：计费 / 订阅 / 权益落在 `apps/server`，后端只消费权益做配额判定。
11. **产品级插件挂点已下线**（ADR-0014）；能力扩展只走 MCP。

---

## 3. 改代码时的落点

- 新增/改动行为：先在 `apps/backend` 的纯终端路径验证（`go run ./cmd/pally ...`），再考虑接 UI。
- 新增契约端点：真源在 `apps/backend/internal/` 与 API 层；`shared/ui` 的类型由它导出，不得手写。
- 新增工具：走统一执行管线（策略闸门 + 幂等记账 + 审计）。
- 有副作用的调用必须带稳定幂等键。
- 新增存储字段/表：带 `schema_version`，迁移只向前兼容。
- 平台控件/原生界面只写在 `apps/host`。

---

## 4. 文档约定

- 中文为主，技术名词保留英文。
- 需求 `PRD-x.y`；非功能 `NFR-<类别>-<序号>`；交付物 `P<阶段>.<序号>`；决策 `ADR-000N`。
- **决策不写进正文，写进 `docs/adr/`**；正文只放结论与链接。
- 一张图 / 一张表只在一处出现。
- 每篇专题文档必备头部元数据表与「负责什么 / 不负责什么」。
- 改了行为就同步文档：结构看 `ARCHITECTURE.md`，接口看 `API_SPEC.md`，权限看 `PERMISSIONS.md`，表看 `DATA_MODEL.md`，交付看 `ROADMAP.md`。
- ADR 保留全部决策历史；结论变更新开 ADR，旧 ADR 只标状态。

---

## 5. 校验

本地提交前只跑一条：

```bash
cd apps/backend && go test ./...
```

CI 门禁（`.circleci/config.yml`）跑 Go fmt/vet/test、宿主 build + `nsgo check`、server 类型与冒烟；红绿以 CI 为准。

---

## 6. 提交信息

用 Conventional Commits（可选 scope）：

```
feat(backend): 补任务 DAG 准入
fix(host): 桥快照在审批后刷新
docs: 同步新契约端点
```

正文解释为什么。不要在未获指示时创建新分支或提交。

---

## 7. 不该做的事

- 不要把业务逻辑下沉到 `apps/server` 或 UI。
- 不要为「通过测试」而删除或弱化状态机、策略、审批相关代码。
- 不要引入未论证过的新框架或第二套运行时。
- 不要提交密钥、`.env`、证书、签名产物。
- 不要在 ADR 里改写已生效结论而不开新 ADR。
