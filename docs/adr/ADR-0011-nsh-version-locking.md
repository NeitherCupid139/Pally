# ADR-0011：NSH 上游版本锁定策略——严格相等、不静默降级、整体升级

| 字段 | 值 |
| --- | --- |
| 编号 | ADR-0011 |
| 状态 | 已采纳 |
| 关联 | ADR-0003（NSH 跨端 UI）；ADR-0007（模块打包与签名）；`TECH_STACK.md` §7；`DEPLOYMENT.md` §3、§9 |

## 背景

ADR-0003 把 UI 运行时押在 NSH（[nsh.dev](https://nsh.dev/)）上，随之而来的是**上游版本升级策略**这一风险项。锁定点分散在四处，本 ADR 规定每处必须守住的量：

| 位置 | 机制 | 本 ADR 要求的量 |
| --- | --- | --- |
| `.nsh-version`（仓库根） | 记录 CLI 版本（`0.3.1`），`apps/desktop/build.rs` 与 `apps/mobile/scripts/sync.sh` 都读它 | 它是**唯一真源**：其余锁定点必须与它相等，不得另设版本来源 |
| `apps/desktop/Cargo.toml` | `nsh-engine = "=0.3.1"`、`nsh-platform-macos = "=0.3.1"` | 用 `=` 精确锁定；`^` 语义会允许 0.3.x 任意补丁，补丁升级可能改变字节码格式 |
| `apps/desktop/build.rs` `check_version()` | 跑 `nsh --version`，取语义版本号与 `.nsh-version` 比对，不等即 panic | 必须**精确相等**，不放宽到前缀（0.3.0 的 CLI 配 0.3.1 的运行时 = 加载失败或未定义行为） |
| `apps/desktop/build.rs` `resolve_nsh()` | 依次试 `NSH` 环境变量、PATH 上的 `nsh`、`~/.local/bin/nsh`、`~/.nsh/bin/nsh`，取第一个版本对得上的 | 找不到时**默认失败**，不得降级为空占位 bundle |

两个真问题：

1. **字节码版本必须与运行时一致**（`bundle.nshc` 由 `nsh build` 产出，由 `nsh-engine` 解释）。版本错配 = 加载失败或未定义行为。
2. **静默降级**会让「构建通过」失去意义——一个「能编译但界面是空的」构建，比「编译失败」危险得多；CI 里 `cargo build` 可能根本没编 TSX。

## 决策

### 1. 三处版本必须严格相等（不放宽前缀）

`nsh` CLI 版本、`nsh-engine` crate 版本、`nsh-platform-*` crate 版本三者**必须严格相等**于 `.nsh-version`：

- `check_version()` 精确匹配 `.nsh-version` 的字符串；`nsh --version` 的实际输出形如 `nsh 0.3.1 (28e817a)`，比对对象是其中的**语义版本号**，commit 后缀不参与比较（`parse_version()` 负责提取）；
- `Cargo.toml` 的 nsh 依赖用 `=0.3.1`（精确）而非 `^0.3.1`；
- `.nsh-version` 是**唯一真源**：改版本 = 改这一个文件 + 同步 `Cargo.toml` + `cargo update` + 重新签发/验签全部 `.nshpkg`（第三方包的签名与 bundle 版本相关）。

### 2. 构建不得静默降级

`resolve_nsh()` 找不到符合版本的 `nsh` 时：

- **默认失败**（panic），并给出可操作的安装提示（或 `NSH=/path/to/nsh` 指定路径）；
- 唯一逃生口 `NSH_ALLOW_STUB=1`，仅供「无 nsh 环境只想跑 Rust 单测」的场景（CI 的 Rust job 不需要编 TSX）；此时产物是**明确标记**的 stub（`PALLY_NSH_STUB` 标记 + 醒目 cargo:warning），任何依赖真实 bundle 的运行都会立刻失败，而不是「界面空白」。

### 3. 升级流程（整体升，不做零散补丁）

NSH 的 crate 是**单一版本**的（ADR-0006 的 `rpi-*` 同理）：升级必须整体升，不能只升其中一个。

1. 改 `.nsh-version`；
2. 同步 `apps/desktop/Cargo.toml` 的 nsh 依赖为同一精确版本，`cargo update -p nsh-engine -p nsh-platform-macos`；
3. `nsh build` 全量重编两个首方模块：`shared/ui`（主包）与 `apps/gallery`（组件画廊），桌面侧由 `apps/desktop/build.rs` 触发、移动侧由 `apps/mobile/scripts/sync.sh` 触发；
4. **重新跑签名链**（keygen/certify/publish/verify/revoke，见 `DEPLOYMENT.md` §9）——bundle 变了，旧签名包与新运行时不匹配；
5. 跑 `cargo test --workspace` + `nsh check` + 真机视觉验收（`ACCEPTANCE-RUNBOOK.md` §1 的人工项）；
6. 同步 `TECH_STACK.md` §7 的版本表。

**不做**：混用版本（部分 crate 新、部分旧）、只升 CLI 不升 runtime、只升 runtime 不重编 bundle。

### 4. 兼容窗口

NSH 走 **0.x 语义**：minor 版本（0.3 → 0.4）视为**破坏性变更**，必须走上述完整流程并重新签名；patch 版本（0.3.1 → 0.3.2）也走完整流程，但可免真机视觉验收（若 `nsh` 未声明行为变更）。

## 备选与否决理由

| 备选 | 不采纳理由 |
| --- | --- |
| 依赖 `^0.3.1`，让 Cargo 自动收补丁 | 补丁可能改变字节码格式；升级是决策，不是自动行为 |
| 版本比对放宽到前缀（`0.3.`） | 0.3.0 的 CLI 配 0.3.1 的运行时 = 加载失败或未定义行为 |
| 找不到 `nsh` 时降级为空占位 bundle | 构建「成功」但界面空白，比构建失败更难发现 |
| 只升 CLI 或只升 runtime | 三处版本必须严格相等，部分升级必然错配 |
| 每次升级不重签 `.nshpkg` | 签名包与 bundle 版本绑定是 NSH 机制本身的要求，旧签名包在新运行时下不可用 |

## 后果

- **正面**：字节码与运行时版本错配在**构建期**失败，不会带到运行时；构建不再静默产出空界面；升级流程成文，第三方签名包与 bundle 的版本关系有明确维护动作。
- **负面**：升级成本变高（每次都要重新签名全部 `.nshpkg`）——这是正确的代价：签名包与运行时版本绑定是 NSH 机制本身的要求，不是额外负担；精确版本依赖让 `cargo update` 不能自动升补丁，需要显式改动 `.nsh-version`——这是刻意的。
- **约束**：改主意走新 ADR 并标注取代关系。
