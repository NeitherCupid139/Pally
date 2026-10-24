# CONTRIBUTING — 开发贡献规范

感谢参与 Pally。本文件面向**人类贡献者**；给 AI 编码 agent 的仓库规则见 [`AGENTS.md`](AGENTS.md)。

> **先读三样东西**：[`README.md`](README.md)（项目入口）、[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)（结构与铁律）、
> [`docs/README.md`](docs/README.md)（文档体系与写作约定）。

---

## 1. 环境准备

| 用途 | 依赖 | 版本 / 说明 |
| --- | --- | --- |
| CLI、桌面壳 | Rust | `stable`；`rust-toolchain.toml` 已锁 `rustfmt` + `clippy`，MSRV ≥ 1.78 |
| UI、桌面壳构建 | `nsh` CLI | `0.2.0`（`curl -fsSL https://nsh.dev/install.sh \| NSH_VERSION=v0.2.0 sh`） |
| iOS 壳 | Xcode + iOS Simulator + `xcodegen` | 最低 iOS 15.0 |
| 中转骨架 | Node + `pnpm` + Cloudflare `wrangler` | 仅骨架阶段，不部署 |
| Android 壳 | Android SDK + JDK | **尚未实现**，见 `docs/ROADMAP.md` P1 |

> `nsh` 版本在 `apps/mobile/scripts/sync.sh` 与 `apps/desktop/Cargo.toml`（`nsh-engine` / `nsh-platform-macos`）中锁定为同一版本，升级需两边一起动。

---

## 2. 仓库布局

```
apps/cli      ★ Rust Agent Runtime（`pally` CLI）—— 唯一业务逻辑层
apps/desktop  NSH 宿主壳（macOS / AppKit）—— 零业务逻辑
apps/mobile   NSH 宿主壳（iOS / UIKit）—— 零业务逻辑
apps/web      NSH 宿主壳（HTML）—— 空目录，待建
apps/uikit    HeroUI 组件复刻 + 画廊 —— 独立 app，不进生产路径
apps/server   控制面 + Relay —— 仅中转，不做业务决策
shared/ui     NSH TSX 模块 —— 页面与交互，零业务逻辑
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
docs: 文档体系补全（新增 API_SPEC / PERMISSIONS 等）
chore: nsh 0.1.1 → 0.2.0 升级
```

- 主题 ≤ 72 字符，简洁但描述清楚。
- 正文解释**为什么**；有行为变化时写清影响面。
- 未获指示不要自行创建分支或提交。

### 3.3 提交前自检（PR checklist）

- [ ] `cd apps/cli && cargo fmt --check && cargo clippy && cargo check`
- [ ] `cd apps/desktop && cargo check`（需 PATH 上有 `nsh`）
- [ ] `cd shared/ui && nsh check`（改了 TSX 时）
- [ ] `cd apps/server && pnpm check`（改了 server 时）
- [ ] 新增/改动行为有对应的终端实测记录（P0 阶段以纯终端验证为准）
- [ ] 相关文档已同步（见 §5）
- [ ] 未提交密钥、`.env`、证书、签名产物

> 仓库**当前没有 CI**，以上命令需要在本地跑通；拟议门禁见 [`docs/TESTING.md`](docs/TESTING.md)。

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

### 4.2 TSX（`shared/ui`）

- 只用 NSH 元素与 `nsh` / `nsh/*` API；**禁止** `react`、`react-dom`、DOM API、`localStorage`。
- 平台差异用 `ios={{}} / android={{}} / desktop={{}} / web={{}}` 或 `Platform.select`，不要分支重写。
- 契约类型来自 `apps/cli/src/api/`（`pally contract`），**不得手写副本**。
- 不做业务判定；无数据时显示空状态，**不要放 mock 演示数据**。

### 4.3 TypeScript（`apps/server`）

- `pnpm check`（`tsc --noEmit`）必须通过。
- 只做身份、设备、票据、加密帧转发与限额；**不写业务语义**。

---

## 5. 测试

现状：自动化测试仅存在于 `apps/cli/src/policy/mod.rs` 与 `apps/cli/src/secret/mod.rs` 的 `#[cfg(test)]`；
**没有 `tests/` 集成目录**。因此：

- 改状态机、策略、审批、幂等、迁移时，**优先补 `#[cfg(test)]` 用例**。
- 端到端验证用纯终端：`pally run` / `task` / `approval` / `audit`。
- 确定性验证用 `--offline`（`faux` provider），避免联网与真实模型 Key。
- 测试中**不得使用真实密钥**；日志脱敏要有校验。

完整策略、关键用例与拟议门禁见 [`docs/TESTING.md`](docs/TESTING.md)。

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
- 每篇文档必须有：头部元数据表 + 文末「变更记录」表 + 「负责什么 / 不负责什么」。
- **决策写进 ADR**（`docs/adr/`），正文只放结论与链接；已采纳 ADR 不改历史，变更走新 ADR 并标注「取代」。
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

- 产品版本 `v0.x` 与交付阶段的映射见 [`docs/ROADMAP.md`](docs/ROADMAP.md) §5；**文档版本与产品版本不必同步**。
- `Cargo.lock`、`pnpm` lockfile、`wrangler.toml`、`apps/mobile/project.yml` 入库；生成物（`.xcodeproj`、`build/`、`target/`）不入库。
- 发布前必须满足对应阶段的退出标准（Exit Criteria），不按日期顺延。
