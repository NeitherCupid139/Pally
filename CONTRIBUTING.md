# CONTRIBUTING — 开发贡献规范

面向**人类贡献者**；给 AI 编码 agent 的仓库规则见 [`AGENTS.md`](AGENTS.md)。

> **先读三样东西**：[`README.md`](README.md)（项目入口）、[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)（结构与铁律）、
> [`docs/README.md`](docs/README.md)（文档体系与写作约定）。

---

## 1. 环境准备

| 用途 | 依赖 | 版本 / 说明 |
| --- | --- | --- |
| CLI、桌面壳 | Rust | `stable`；`rust-toolchain.toml` 已锁 `rustfmt` + `clippy`，MSRV ≥ 1.78 |
| UI、桌面壳与画廊构建 | `nsh` CLI | 版本以仓库根 `.nsh-version` 为准（`curl -fsSL https://nsh.dev/install.sh \| NSH_VERSION=v$(cat .nsh-version) sh`） |
| iOS 壳 | Xcode + iOS Simulator + `xcodegen` | 最低 iOS 15.0 |
| 中转层 | Node + `pnpm` + Cloudflare `wrangler` | `wrangler dev` 可本地跑通 |
| Android 壳 | Android SDK + JDK | **未实现**，见 [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) §4.4 |

> `nsh` 版本在 `.nsh-version`（`apps/desktop/build.rs` 与 `apps/mobile/scripts/sync.sh` 同读）与 `apps/desktop/Cargo.toml`（`nsh-engine` / `nsh-platform-macos`）中锁定为同一版本，升级需一起动（ADR-0011）。

---

## 2. 仓库布局

```
apps/cli      ★ Rust Agent Runtime（`pally` CLI，lib + bin）—— 唯一业务逻辑层
apps/desktop  [NSH](https://nsh.dev/) 宿主壳（macOS / AppKit，`pally-desktop`）—— 零业务逻辑
apps/mobile   NSH 宿主壳（iOS / UIKit，Swift + xcodegen 工程）—— 零业务逻辑
apps/web      NSH 宿主壳（HTML）—— 未实现
apps/gallery  组件画廊（NSH TSX，开发用，不进生产路径）
apps/server   控制面 + Relay（TypeScript / Cloudflare Workers）—— 仅中转，不做业务决策
shared/ui     NSH TSX 模块 —— 页面与交互，零业务逻辑
shared/components  Layer 3 组件库 —— 外壳组件 / Kit 套件 / 图标
docs/         文档中心（入口 docs/README.md）
```

**判断落点**：任何「该不该执行 / 风险多高 / 任务处于什么状态」的判断都属于 `apps/cli`；
UI 只展示事实与收集决定，server 只转发。

---

## 3. 开发流程

### 3.1 分支

- 从 `main` 切出，分支名建议 `<type>/<short-topic>`：`feat/model-import`、`fix/approval-expiry`、`docs/api-spec`。
- 一次 PR 只做一件事；不要把重构与功能混在一起。

### 3.2 提交信息

用 **Conventional Commits**（可选 scope）：

```
feat(cli): 任务状态机补排队超时转移
fix(desktop): 顶栏玻璃按钮在深色外观下改为锁浅色
docs: 同步 API_SPEC 的端点契约
chore: nsh 版本升级
```

- 主题 ≤ 72 字符，简洁但描述清楚。
- 正文解释**为什么**；有行为变化时写清影响面。
- 未获指示不要自行创建分支或提交。

### 3.3 提交前自检（PR checklist）

- [ ] `cargo fmt --all --check && cargo clippy --workspace --all-targets && cargo test --workspace`（仓库根）
- [ ] `cd apps/desktop && cargo check`（需 PATH 上有版本匹配的 `nsh`）
- [ ] `cd shared/ui && nsh check && nsh test tests/ui.test.tsx`（改了 TSX 时）
- [ ] `cd apps/gallery && nsh check && nsh test`（改了画廊时）
- [ ] `cd apps/server && pnpm check && ./scripts/smoke-local.sh`（改了 server 时）
- [ ] 相关文档已同步（见 §6）
- [ ] 未提交密钥、`.env`、证书、签名产物

> CI（`.github/workflows/ci.yml`）跑同一套静态检查与自动化测试：Rust `fmt` / `clippy` / `test`、
> TSX `nsh check` / `nsh test`、server `pnpm check` / 本地冒烟、iOS 模拟器 UI 测试、桌面壳桥的运行时断言。
> 视觉验收与真机 / 真云项不在 CI 能力内，见 [`docs/TESTING.md`](docs/TESTING.md)。

---

## 4. 代码规范

### 4.1 Rust（`apps/cli` / `apps/desktop`）

- 遵循 `rustfmt` 默认风格；`cargo clippy` 不新增告警。
- 错误：库内用 `thiserror`，二进制边界用 `anyhow`；不要吞错。
- **模块边界**：`rpi-*` 只能出现在 `apps/cli/src/loop/`（模块名 `engine`）；其他模块不得 `use rpi_*`。
- **业务状态**只走 `runtime/` 状态机；不要绕过状态机直接改任务状态。
- **风险判定**只在 `policy/`，必须确定性、可测试；**不得**让模型参与。
- **有副作用的工具**：经 `ToolExecutor`，带幂等键与审计；不要新增直连执行入口。
- **日志**：经 `logging.rs` 的脱敏 writer；不得打印 Key 或正文。
- 注释用中文，解释**意图与约束**，不要复述代码。

### 4.2 TSX（`shared/ui` / `shared/components` / `apps/gallery`）

- 只用 NSH 元素与 `nsh` / `nsh/*` API；**禁止** `react`、`react-dom`、DOM API、`localStorage`。
- 平台差异用 `ios={{}} / android={{}} / desktop={{}} / web={{}}` 或 `Platform.select`，不要分支重写。
- 契约类型来自 `apps/cli/src/api/`（`pally contract`），**不得手写副本**。
- 不做业务判定；无数据时显示空状态，**不要放 mock 演示数据**。
- 响应式写法见 [`shared/ui/COMPAT.md`](shared/ui/COMPAT.md) §1（组件体只跑一次、props 不解构、动态值传访问器）。

### 4.3 TypeScript（`apps/server`）

- `pnpm check`（`tsc --noEmit`）必须通过。
- 只做身份、设备、票据、加密帧转发与限额；**不写业务语义**。

---

## 5. 测试

- 单元测试写在源码旁的 `#[cfg(test)]` 模块；跨模块 / 契约级用例在 `apps/cli/tests/`（`contract_api.rs`、`contract_snapshot.rs`、`e2e_task.rs`）。
- 改状态机、策略、审批、幂等、迁移时，**优先补 `#[cfg(test)]` 用例**。
- 端到端验证用纯终端：`pally run` / `task` / `approval` / `audit`。
- 确定性验证用 `--offline`（`faux` provider），避免联网与真实模型 Key。
- TSX 侧：`nsh test`（无头引擎，不依赖宿主壳与显示器）；画廊另有 `App.test.tsx`。
- 测试中**不得使用真实密钥**；日志脱敏要有校验。

当前计数与逐项覆盖见 [`docs/TESTING.md`](docs/TESTING.md) §2，完整门禁见其 §4。

---

## 6. 文档

- 文档中心：[`docs/README.md`](docs/README.md)；其 §3 / §4 是强制约定。
- **改了行为就同步文档**：
  - 结构 / 边界 → `docs/ARCHITECTURE.md`
  - 接口 / 契约 → `docs/API_SPEC.md`
  - 权限 / 审批 / 撤销 → `docs/PERMISSIONS.md`
  - 表 / 字段 / 迁移 → `docs/DATA_MODEL.md`
  - 交付物 / 状态 → `docs/ROADMAP.md`
  - 构建 / 部署 → `docs/DEPLOYMENT.md`
- 每篇文档必须有：头部元数据表（文档编号 / 状态 / 负责 / 不负责 / 上游 / 下游）+ 明确的「负责什么 / 不负责什么」小节；正文只写当前状态。
- **决策写进 ADR**（`docs/adr/`），正文只放结论与链接；决策不变而事实变化直接更新 ADR 正文，结论变更走新 ADR 并在旧 ADR 标注「被 ADR-000N 取代」。
- 中文为主，技术名词/代码标识保留英文；NSH 首次出现必须链接 [nsh.dev](https://nsh.dev/)。
- **一张图 / 一张表只在一处出现**，其余位置给链接。
- 未实测的性能 / 成本 / 并发 / 开通时间**不得**写成承诺值。

---

## 7. 安全红线

1. 本地 API 只监听 **loopback / UDS**，不得暴露公网。
2. `approval.*` / `grant.*` / `device.*` / `secret.*` / `model.import.apply` **不可授予**可下发 TSX 模块；只能由宿主原生界面发起。
3. 模型 Key 与正文**默认不出本机**；不落日志、不落库、不进配置文件明文。
4. 对方 Bot 的内容、下发模块一律按**不可信输入**处理（白名单、大小限制、防重放）。
5. 高风险界面（审批、支付、密钥、R3 二次认证）只由宿主**原生组件**渲染。
6. 不提交密钥、`.env`、证书、签名产物（见 `.gitignore`）。

---

## 8. 版本与发布

- 产品版本与交付阶段的映射见 [`docs/ROADMAP.md`](docs/ROADMAP.md) §5；升 `1.0.0` 的条件是七个边界全部有结论且 NFR 关键项（SEC / REL / COST）完成验收。
- NSH 版本锁在 `.nsh-version`，`apps/desktop/Cargo.toml` 的 `nsh-*` 依赖用精确版本（`=…`）锁定，升级必须四处同改（ADR-0011）。
- 入库：`Cargo.lock`、`apps/server/wrangler.toml`、`apps/mobile/project.yml`。server 未提交 pnpm lockfile，按 `package.json` 范围解析。
- 不入库的生成物：`.xcodeproj`、`build/`、`target/`、`node_modules/`、`Frameworks/`。
- 发布前必须满足对应阶段的退出标准（Exit Criteria），不按日期顺延。
