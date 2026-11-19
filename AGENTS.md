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
2. **`octet-*` 的 API 只允许出现在 `apps/cli/src/loop/`**（模块名 `engine`）；其他模块禁止 `use octet_*`。
   判定标准：换掉运行时只需重写 `loop/`，Agent Loop 之外的任务状态机与 Policy Engine **无需改动**即可编译运行（ADR-0046）。
3. **`shared/ui` 禁止** `react` / `react-dom` / DOM API / `localStorage` / 任何浏览器专有对象；只用 NSH 元素（`View` / `Text` / `List` / `NavStack` …）与 `nsh` 模块 API。
4. **风险判定的规则内容与任务状态由 `apps/cli` 决定，不由模型、不由 UI 决定**。Policy Engine 必须确定性、可审计；loop 路径的放行**执行点**在 `loop/` 的 octet 准入钩子（`PolicyHook`，ADR-0047），判定内容仍出自 Policy Engine。
5. **高危接口不直接下发**：`grant.*` / `device.*` / `secret.*` / `model.import.apply` **永不授予**可下发 TSX 模块，只能由宿主原生界面发起。`approval.*` 的决定由**应用内 Kit 审批弹窗**采集（ADR-0035，2026-11-11 人工指示），经宿主桥转发给 CLI；风险、放行、哈希复核与状态转移仍由 CLI 独断。
   真正的边界是宿主 `grantCapabilities`；`x-pally-native: 1` 头只是纵深防御。
6. **本地 API 默认只监听 loopback / UDS**，不得暴露公网。
7. **不引入** Tauri / Electron / React Native；NSH 仍是主 UI 与唯一**业务** JS 环境（QuickJS；CLI 侧无 JS）。**仅宿主原生**可为产物预览（ADR-0018）、地图卡这类富交互媒体（ADR-0018，页面限壳内 vendored 资源 + 公共瓦片）与 Craft 页面（ADR-0037）嵌入 WKWebView：CLI 侧仍无 JS，模块仍不授予 `webview`，页面不得访问 loopback / 密钥。
8. **模型 Key 与正文默认不出本机**；日志与持久化**不落密钥与正文**。
9. **未实测的性能 / 成本 / 并发 / 开通时间不得写成承诺值**。
10. **生态复用优先，禁止重复自研（Reuse-First）**：凡是运行时或成熟开源已有标准实现的能力（如规划模式、目标跟踪、会话待办、外部检索、MCP 等），一律优先通过 `loop/` 或 `tools/` 接入现成实现并经 `ToolExecutor` 挂载策略，严禁从零重新发明轮子。自身只保留极薄的粘合层（注册与策略透传）；内建文件 / 进程工具是策略闸门的必需实现，属例外。
11. **CLI 侧永不碰动钱端点（ADR-0016）**：仓库已转闭源，计费 / 订阅 / 权益落在 `apps/server`（Dodo 托管收银台跳转 + webhook 回传，D1 权益表）；`apps/cli` 只消费权益做配额判定，**不得**调用任何动钱端点。配额闸门仍须满足「确定性、可审计、只能收紧」：只能拒、不能放，且所有工具同路过 `Executor`。产品级插件挂点已下线（ADR-0014），不得新增挂点；能力扩展只走运行时扩展与 MCP。

---

## 3. 改代码时的落点

- **新增/改动行为**：先能在 `apps/cli` 的纯终端路径验证，再考虑接 UI。UI 与 server 永不成为某能力的唯一实现处。
- **新增契约端点**：真源是 `apps/cli/src/api/`；`shared/ui` 的类型由它导出，**不得手写**。
  契约（`CONTRACT_VERSION = 4`）**只增不改**——加法追加在同版本内，**不兼容变更才升主版本**。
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
- ADR 保留全部决策历史：ADR 只写决策与理由，不写实现落点、路径、常量与版本号。**结论变更必须新开 ADR**，旧 ADR 的原决策正文保持原样，只在状态行标注「被 ADR-000N 取代」（部分取代写清仍有效的部分），编号保留不复用。事实变化改专题文档，不改 ADR 的决策正文。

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

**测试计数**（2026-11-19 实测）：
`apps/cli` **260** 项 = 228 项 `#[cfg(test)]` 单测（含 `tools::builtin` 工具语义与 `session` 侧车读写、`engine::kit` 五工具与 AskHub）（含卡片围栏白名单与 TS LANGS 的防漂移比对、对话 feed 快照/增量口径、{{report}} 展开与汇报静默、Report 回合汇报原文优先于查库）+ 32 项集成与契约测试（`collaboration_cancel_e2e` 1 / `e2e_task` 7（含 loop 路径 in-flight 审批批准与拒绝）/ `contract_api` 20（含 ask 端点往返）/ `contract_snapshot` 2 / `device_credentials` 2）。
`apps/desktop` **33** 项——沙箱限额分档、签名包离线吊销、桥快照映射、Relay 回退 URL、宿主外链 scheme 白名单、通知差分与 `preview.rs` 路径/URL 闸门。
`shared/ui` **50** 项 headless（`nsh test tests/ui.test.tsx`）——引导与助理创建、首页/工作台、连接器、当前 bot 的任务状态、天气/邮件/快递/购物车/待办/倒数日/翻译/食谱/音乐/汇率/单词/对比/行程/配色/时间线/打卡/代码/纪要/分账/统计图/记账/目标/换算/链接/房贷/健康指标/快捷键/代码对比/决策/时区/密码/Cron/语录/月历/预算/抽签/测验/训练计划/评分/二维码/复利储蓄/正则/文本统计/睡眠周期/日出日落/每日代谢/化学元素/时间戳/空气质量/Base64/比价/运动消耗/配速/日期间隔/油费/百分比/进制/咖啡因/年龄/税后工资/饮水/下载时长/加权成绩/配比缩放/算式/折扣满减/倍速播放/到达时刻/直线距离/中文数字/分期年化/孕周/身份证/周数/小费分摊/价税分离/目标分数/步数换算/购买力/电费/停车/瓷砖/体脂/订阅/颜色对比度/1RM/宏量/子网/回本/Mermaid 围栏解析与原生图元布局、分账结算与复制文本转写、引用头折行封顶与日期分隔线、YYYY-MM-DD 解析收敛、卡片一览页与分类筛选及搜索、会话草稿落盘、卡片索引、侧栏设置与设备连接入口、消息字号档乘数。OpenUI 场景已随 ADR-0018 删除。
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
