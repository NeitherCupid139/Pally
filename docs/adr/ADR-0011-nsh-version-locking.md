# ADR-0011：NSH 上游版本锁定策略

| 字段 | 值 |
| --- | --- |
| 文档编号 | ADR-0011 |
| 版本 | v0.1.0-draft |
| 状态 | 草案（已采纳） |
| 日期 | 2026-11-02 |
| 关联 | `ARCHITECTURE.md` ARCH-Q 系列；`ROADMAP.md` P0.10、P1.9；ADR-0003（NSH 跨端 UI） |

## 背景

ADR-0003 把 UI 运行时押在 NSH（[nsh.dev](https://nsh.dev/)）上。这带来一个 ADR-0003 自己列出的风险：**上游版本升级策略**。

当前仓库的锁定机制（2026-11-02 实际代码）：

| 位置 | 机制 | 缺口 |
| --- | --- | --- |
| `.nsh-version` | 记录 CLI 版本（`0.3.1`），`build.rs` 读它 | 只是记录，**不是**校验依据的唯一真源 |
| `apps/desktop/Cargo.toml` | `nsh-engine = "0.3.1"`、`nsh-platform-macos = "0.3.1"` | crates.io 语义是 `^0.3.1`（允许 0.3.x 任意补丁） |
| `apps/desktop/build.rs` `check_version()` | 跑 `nsh --version`，版本不符则 **panic** | **前缀宽松匹配**：`0.3.` 前缀下 0.3.0 的 CLI 能配 0.3.1 的运行时 |
| `apps/desktop/build.rs` `resolve_nsh()` | 找不到符合版本的 `nsh` 时降级为**空占位 bundle** | 静默降级：构建「成功」但产物是空的（只有 cargo:warning） |

两个真问题：

1. **字节码版本必须与运行时一致**（bundle.nshc 由 `nsh build` 产出，由 `nsh-engine` 解释）。版本错配 = 加载失败或未定义行为。
2. **静默降级**会让「构建通过」失去意义——CI 里 `cargo build` 可能根本没编 TSX。

## 决策

### 1. 三处版本必须严格相等（不放宽前缀）

`nsh` CLI 版本、`nsh-engine` crate 版本、`nsh-platform-*` crate 版本三者**必须严格相等**于 `.nsh-version`。

- `check_version()` 改为**精确匹配** `.nsh-version` 的字符串，删掉 `0.3.` 前缀宽松分支；
- `Cargo.toml` 的 nsh 依赖用 `=0.3.1`（精确）而非 `^0.3.1`——`^` 会让补丁升级悄悄改变字节码格式；
- `.nsh-version` 是**唯一真源**：改版本 = 改这一个文件 + `cargo update` + 重新签发/验签全部 `.nshpkg`（第三方包的签名与 bundle 版本相关）。

### 2. 构建不得静默降级

`resolve_nsh()` 找不到符合版本的 `nsh` 时：

- **默认失败**（panic），不再写空占位 bundle；
- 提供显式逃生口 `NSH_ALLOW_STUB=1`，仅供「无 nsh 环境只想跑 Rust 单测」的场景（CI 的 Rust job 不需要编 TSX）；此时产出**明确标记**为 stub（bundle 内容非空 + 打印醒目警告），任何依赖真实 bundle 的运行都会立刻失败，而不是「界面空白」。

理由：一个「能编译但界面是空的」构建，比一个「编译失败」危险得多——前者会让人以为功能正常。

### 3. 升级流程（整体升，不做零散补丁）

NSH 的九个 crate（ADR-0006 的 `rpi-*` 同理）是**单一版本**的：升级必须整体升，不能只升其中一个。

流程：

1. 改 `.nsh-version`；
2. `cargo update -p nsh-engine -p nsh-platform-macos`（精确版本）；
3. `nsh build` 全量重编 `shared/ui` + `apps/gallery` + 弹窗包；
4. **重新跑签名链**（P1.9：keygen/certify/publish/verify/revoke）——bundle 变了，旧签名包与新运行时不匹配；
5. 跑 `cargo test --workspace` + `nsh check` + 真机视觉验收（P0.9–P0.16 的人工项）；
6. 更新本文的变更记录与 `docs/TECH_STACK.md` §7 的版本表。

**不做**：混用版本（部分 crate 新、部分旧）、只升 CLI 不升 runtime、只升 runtime 不重编 bundle。

### 4. 兼容窗口

NSH 走 **0.x 语义**：minor 版本（0.3 → 0.4）视为**破坏性变更**，必须走上述完整流程并重新签名；patch 版本（0.3.1 → 0.3.2）也走完整流程，但可免真机视觉验收（若 `nsh` 未声明行为变更）。

## 后果

- **正面**：字节码与运行时版本错配在**构建期**失败，不会带到运行时；构建不再静默产出空界面；升级流程成文，第三方签名包与 bundle 的版本关系有明确维护动作。
- **负面**：升级成本变高（每次都要重新签名全部 `.nshpkg`）——这是正确的代价：签名包与运行时版本绑定是 NSH 机制本身的要求，不是我们加的负担；精确版本依赖让 `cargo update` 不能自动升补丁，需要显式改动 `.nsh-version`——这是刻意的（升级是决策，不是自动行为）。
- **约束**：本文是 ADR-0011（对应 `docs/adr/README.md` 待补表中的 ADR-0011 一行），变更须走新 ADR 并标注取代关系。

## 变更记录

| 版本 | 日期 | 变更 |
| --- | --- | --- |
| v0.1.0-draft | 2026-11-02 | 初稿：定 NSH 版本锁定——CLI / `nsh-engine` / `nsh-platform-*` 三者严格相等于 `.nsh-version`（删前缀宽松匹配、Cargo 用精确版本）；构建不得静默降级（默认 panic，逃生口 `NSH_ALLOW_STUB=1` 且产物明确标记）；升级走整体流程（改版本 → cargo update → 全量重编 → 重新签名 → 验收）；0.x minor 视为破坏性 |
