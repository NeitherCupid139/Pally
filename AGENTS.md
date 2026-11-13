# AGENTS.md — AI 编码指引

本文件给**在此仓库工作的 AI 编码 agent**。人读的入口是 [`README.md`](README.md)，贡献流程见 [`CONTRIBUTING.md`](CONTRIBUTING.md)。

> **动手前先读**：[`docs/README.md`](docs/README.md)（文档中心与写作约定）→ [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)（结构铁律）→
> 与你改动相关的专题文档（`docs/AGENT_RUNTIME.md` / `API_SPEC.md` / `PERMISSIONS.md` / `DATA_MODEL.md` / `TECH_STACK.md` / `TESTING.md` / `DEPLOYMENT.md`）。

---

## 1. 一句话记住仓库结构

**`apps/cli` 是唯一的后端与业务层；其余目录都是展示壳（`desktop` / `mobile` / `web` + `shared/ui`）或中转（`server`）。**
改动前先想清楚：**这个逻辑应该落在 `apps/cli`，还是只是展示？**

| 目录 | 本质 | 允许写什么 |
| --- | --- | --- |
| `apps/cli` | **Rust Agent 运行时本体**（`pally` CLI） | 任务状态机、策略、审批、工具、存储、IPC —— 全部业务逻辑 |
| `apps/desktop` / `apps/mobile` / `apps/web` | [NSH](https://nsh.dev/) 宿主壳 | 嵌入 view、平台能力（通知 / 后台 / 推送 / 生物识别 / Keychain）、原生高风险界面。**零业务逻辑** |
| `shared/ui` | NSH TSX 模块 | 页面与交互（只用 NSH 元素）。**零业务逻辑** |
| `apps/server` | 中转 | 身份、设备、票据、加密帧转发、限额。**不做业务决策** |

---

## 2. 铁律（违反即为 bug）

1. **业务逻辑只允许写在 `apps/cli`**。UI 层出现「判断该不该执行 / 算风险等级 / 改任务状态」即为越界。
2. **`rpi-*` 的 API 只允许出现在 `apps/cli/src/loop/`**（模块名 `engine`）；其他模块禁止 `use rpi_*`。
   判定标准：把全部 `rpi-*` 从依赖树移除后，Agent Loop 与 Policy Engine **无需改动**即可编译运行（ADR-0006）。
3. **`shared/ui` 禁止** `react` / `react-dom` / DOM API / `localStorage` / 任何浏览器专有对象；只用 NSH 元素（`View` / `Text` / `List` / `NavStack` …）与 `nsh` 模块 API。
4. **风险等级与任务状态由 `apps/cli` 决定，不由模型、不由 UI 决定**。Policy Engine 必须确定性、可审计。
5. **高危接口不直接下发**：`grant.*` / `device.*` / `secret.*` / `model.import.apply` **永不授予**可下发 TSX 模块，只能由宿主原生界面发起。`approval.*` 的决定由**应用内 Kit 审批弹窗**采集（ADR-0035，2026-11-11 人工指示），经宿主桥转发给 CLI；风险、放行、哈希复核与状态转移仍由 CLI 独断。
   真正的边界是宿主 `grantCapabilities`；`x-pally-native: 1` 头只是纵深防御。
6. **本地 API 默认只监听 loopback / UDS**，不得暴露公网。
7. **不引入** Tauri / Electron / React Native；NSH 仍是主 UI 与唯一**业务** JS 环境（QuickJS；CLI 侧无 JS）。**仅宿主原生**可为产物预览（ADR-0018）与地图卡这类富交互媒体（ADR-0026，页面限壳内 vendored 资源 + 公共瓦片）嵌入 WKWebView：CLI 侧仍无 JS，模块仍不授予 `webview`，页面不得访问 loopback / 密钥。
8. **模型 Key 与正文默认不出本机**；日志与持久化**不落密钥与正文**。
9. **未实测的性能 / 成本 / 并发 / 开通时间不得写成承诺值**。
10. **生态复用优先，禁止重复自研（Reuse-First）**：凡是 `rpi-*` 生态或成熟开源已有标准实现的能力（如规划模式、目标跟踪、会话待办、外部检索、MCP 等），一律优先通过 `loop/` 接入现成实现并经 `wrap_builtin` / `ToolExecutor` 挂载策略，严禁从零重新发明轮子。自身只保留极薄的粘合层（注册与策略透传）。
11. **CLI 侧永不碰动钱端点（ADR-0016，取代 ADR-0014）**：仓库已转闭源，计费 / 订阅 / 权益落在 `apps/server`（Dodo 托管收银台跳转 + webhook 回传，D1 权益表）；`apps/cli` 只消费权益做配额判定，**不得**调用任何动钱端点。配额挂点仍须满足「确定性、可审计、只能收紧」——能拒不能放、工具同路过 `Executor`、功能开关只影响展示。改 `pally::plugin` 的公开类型要升 `API_VERSION`。

---

## 3. 改代码时的落点

- **新增/改动行为**：先能在 `apps/cli` 的纯终端路径验证，再考虑接 UI。UI 与 server 永不成为某能力的唯一实现处。
- **新增契约端点**：真源是 `apps/cli/src/api/`；`shared/ui` 的类型由它导出，**不得手写**。
  契约 `v1`（`CONTRACT_VERSION = 1`）**只增不改**——加法追加在同版本内，**不兼容变更才升主版本**。
- **新增工具**：走 Tool Registry + `ToolExecutor`（策略前置 + 幂等键 + 审计），不直接对外暴露执行入口。
- **有副作用的调用**：必须带稳定幂等键（`task_id:step_seq:params_hash`）；未知结果不盲目重放。
- **新增存储字段/表**：带 `schema_version`，迁移**向前兼容**，不支持隐式降级。
- **平台控件/原生界面**：只写在宿主壳（`apps/desktop` / `apps/mobile`），不写进 TSX 模块。

---

## 4. 文档约定（改代码要同步文档）

文档中心是 [`docs/README.md`](docs/README.md)，其 §3 / §4 是**强制约定**：

- 中文为主，技术名词/代码标识保留英文。
- **NSH 固定指 [nsh.dev](https://nsh.dev/) 的 Native Shell**，首次出现必须给链接，不用作泛称。
- 编号：需求 `PRD-x.y`、非功能 `NFR-<类别>-<序号>`、交付物 `P<阶段>.<序号>`、决策 `ADR-000N`。
- **决策不写进正文，写进 `docs/adr/`**；正文只放结论与链接。
- **一张图 / 一张表只在一处出现**，其余位置给链接（避免两处漂移）。
- 每篇文档必备：头部元数据表（文档编号 / 状态 / 负责 / 不负责 / 上游 / 下游）+ 明确的「负责什么 / 不负责什么」；正文只写当前状态，不写版本号、日期、修订流水或历史方案。
- **改了行为就同步文档**：结构改动看 `ARCHITECTURE.md`，接口改动看 `API_SPEC.md`，权限改动看 `PERMISSIONS.md`，表改动看 `DATA_MODEL.md`，交付状态看 `ROADMAP.md`。
- ADR 只写当前生效的决策与理由；决策不变而事实变化（版本号、路径、常量、计数）直接更新正文，结论变更才新开 ADR 并在旧 ADR 标注「被 ADR-000N 取代」。

---

## 5. 校验（提交前请跑）

```bash
# Rust（CLI / 桌面壳）—— 提交前本地门禁
cargo fmt --all --check && cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace
cd apps/desktop && cargo check            # 需 PATH 上有 nsh（build.rs 嵌模块产物）

# NSH TSX 模块（类型与类名校验，不是浏览器检查）—— 提交前本地门禁
cd shared/ui && nsh check App.tsx && nsh test tests/ui.test.tsx

# 中转骨架（TypeScript）—— 提交前本地门禁
cd apps/server && bun install && bun run check && ./scripts/smoke-local.sh

# macOS 专属（本地门禁，需 Xcode / 模拟器）
cd apps/mobile && xcodegen generate && xcodebuild test -project Pally.xcodeproj -scheme Pally \
  -sdk iphonesimulator -destination 'platform=iOS Simulator,name=iPhone 17' && ./scripts/drill-signing.sh
./apps/desktop/scripts/observe-bridge.sh --assert 16
```

**测试计数**（2026-11-10 实测）：
`apps/cli` **155** 项 = 135 项 `#[cfg(test)]` 单测（`policy` / `approval` 的 NFR-SEC-2 审批完整性 / `runtime::task` 与 `store` 的 NFR-REL-2 任务一致性 / `runtime::recovery_sweep_tests` 的启动恢复扫描（孤儿排队 `timed_out`，审批闸门与 DAG 子任务跨进程保留）/ `runtime::task_continuation_tests` 的任务续跑、排队消息消费、分类回落与 session 清除 / `tools` 幂等、长期记忆幂等与中文检索、Soul 追加与清空 / `federation` / `scheduler` / `proactive`（含通知 feed 的免打扰与频率上限）/ `reconnect` / `secret` 脱敏 / `session` 撕裂帧恢复 / `connectors` OAuth 与凭据 / `config` 第三方连接器配置与优先级、模型选择保存幂等、本机 IPC loopback 绑定白名单 / `oauth` PKCE 与回调解析 / `model` 导入扫描 / `deliverables` 交付文件过滤与回环 dev server URL 抽取 / `serve` 实例锁与空 Relay 视为未配置 / `store` 通知表去重与 ack 幂等）+ `apps/cli/tests/` 20 项集成与契约用例（`e2e_task` 5 / `contract_api` 14（含 `resources.storage.work_dir`、`deliverables.dev_servers`、MCP / 技能端点、通知 feed 的原生专用与 ack 幂等）/ `contract_snapshot` 1，骨架逐字比对，`PALLY_UPDATE_CONTRACT=1` 重生成）。
`apps/desktop` **26** 项——沙箱限额分档、签名包离线吊销、桥快照映射（十三段）、Relay 回退 URL、宿主外链 scheme 白名单（2）、通知差分（3：首轮不补发历史 / 审批与任务状态变化只弹一次 / 通知 feed 投递并 ack 一次），以及 `preview.rs` 的 12 项闸门单测（文件 7：相对路径 / 越界 / 非 HTML / 目录 / 超 20 MiB / 缺失文件 / 合法 HTML；URL 5：回环字面地址 / 非 http / 非回环主机 / 端口 / userinfo 与其它）。
`shared/ui` **9** 项 headless（`nsh test tests/ui.test.tsx`）——引导、首页、右侧面板、助理弹层详情、标题解析、登录降级、会话头像任务状态派生 1 项，以及 `weather` 结构化围栏解析 2 项（合法视图 → 带 `data` 的 ready 天气消息；非法结构整段回落正文）。OpenUI 场景已随 ADR-0018 删除。
iOS **13** 项 XCUITest（`apps/mobile/PallyUITests`，其中 `LiveApprovalTests` / `LiveChatTests` / `LiveTaskDetailTests` 需运行中的 `pally serve` 与设备凭据，探测不到 `/v1/health` 即 `XCTSkip`）——本轮**未新增**（产物预览的宿主行为暂留人工验收）。

自动化只覆盖逻辑层；视觉、窗口观感、真机能力仍靠人工（`docs/ACCEPTANCE-RUNBOOK.md`）。改动的验证主线仍是上面的静态检查 + 纯终端实测（`--offline`），策略与门禁见 [`docs/TESTING.md`](docs/TESTING.md)。

> 离线可测：用 `--offline`（`faux` provider）不联网跑任务，便于确定性验证。

---

## 6. 提交信息

用 **Conventional Commits**（可选 scope），例如：

```
feat(cli): 任务状态机补排队超时转移
fix(desktop): 顶栏玻璃按钮在深色外观下改为锁浅色
docs: 同步 API_SPEC 的端点契约
```

- 保持主题简洁但描述清楚。
- 正文解释**为什么**（必要时）。
- 不要在未获指示时创建新分支或提交。

---

## 7. 不该做的事

- 不要把业务逻辑下沉到 `apps/server` 或 UI 壳。
- 不要为「通过测试」而删除或弱化状态机、策略、审批相关代码。
- 不要引入未在 `docs/TECH_STACK.md` / ADR 中论证过的新框架或第二套运行时。
- 不要提交密钥、`.env`、证书、签名产物（见 `.gitignore`）。
- 不要在 ADR 里改写已生效结论而不开新 ADR；事实变化直接更正正文，结论变更才新开 ADR 并标注「被 ADR-000N 取代」。
