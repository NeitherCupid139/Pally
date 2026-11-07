# ADR-0007：首方模块走 `nsh build` 内嵌，第三方模块走 `nsh publish` 签名包

| 字段 | 值 |
| --- | --- |
| 编号 | ADR-0007 |
| 状态 | 已采纳 |
| 关联 | `ARCHITECTURE.md` §2、§8（ARCH-Q1）；`ROADMAP.md` P0.10、P1.9；`DEPLOYMENT.md` §9；ADR-0003（NSH 跨端 UI）、ADR-0011（NSH 版本锁定）、ADR-0018（宿主侧产物预览，不改变本 ADR 的打包结论） |

## 背景

首方模块（`shared/ui` 主包、`apps/gallery` 画廊）与第三方模块都在 NSH 里运行，
但它们的来源不同：首方代码与宿主同仓、同构建、同发布节奏；第三方代码来自外部作者。
若两者共用一条下发链路，先要回答两件事：自签自证的信任从哪里来；
为一份与宿主同源的代码额外维护网络依赖、吊销同步与版本协商，收益在哪里。

约束：首方模块与宿主共享 native 能力（审批面板、密钥面板），这些能力本来就不允许 TSX 模块发起；
内嵌不等于越权，能力边界必须由同一份 grant 约束。

## 决策

### 首方模块：`nsh build` + 内嵌，不走签名包

1. **首方模块随宿主二进制发布**（`nsh build --release --out <dir>` → `bundle.nshc` → `include_bytes!`）。理由：
   - 首方代码与宿主**同源同仓同发布节奏**，签名不带来额外信任——信任来自代码评审与构建可复现性，不是来自自签自证；
   - 内嵌免去「首方模块也要走签名下发链路」的运行时依赖（无网络、无吊销列表同步、无版本兼容协商）；
   - 首方模块与宿主共享 native 能力（审批面板、密钥面板），这些能力**本来就不允许 TSX 模块发起**（`PRD.md` §3.3 高风险界面宿主化），走签名包也拿不到。
2. **第三方模块：签名包 `.nshpkg`**，走 ADR-0003 的签名下发机制（Ed25519 签名 + 设备端验签 + 吊销检查 + 回滚保护）。**不**与首方混用同一条链路。
3. **两者的信任模型分开表述**：
   - 首方：**代码评审 + 构建产物内嵌**（`nsh build` 的确定性构建）。
   - 第三方：**Ed25519 签名 + 信任根 + 吊销清单**（`nsh keygen` → `certify` → `publish`；根密钥离线，release key 由根签证并限定 app id 与期限）。
4. **首方模块也不获得高危能力**：内嵌 ≠ 越权。主窗口模块的 grant 是同一份 `shared/host-capabilities.json`
   （`apps/desktop/src/main.rs` 的 `grant_tests` 断言它无 loopback 网络，且不含 `webview` / `statusBar` / `openUrl` / `keychain` / `fs` / `process`）；
   画廊窗口用更紧的授予（见下「加载路径」）。

### 两条路径的产物差异

| 场景 | 做法 | 产物 | 信任来源 |
| --- | --- | --- | --- |
| 首方模块（`shared/ui` 主包、`apps/gallery` 画廊） | `nsh build <dir> --release --out <dest>`，由 `apps/desktop/build.rs`（以及 iOS 的 `apps/mobile/scripts/sync.sh`）在构建期执行 | 内嵌字节码 `bundle.nshc`，经 `include_bytes!` 编进宿主二进制 | 代码评审 + 构建可复现性 |
| 第三方 / 外部模块 | `nsh keygen` → `nsh certify` → `nsh publish` → 设备端 `TrustStore` 验签（`apps/desktop/src/packages.rs`、`apps/mobile/Pally/TrustedPackages.swift`） | 带签名的 `.nshpkg` | Ed25519 签名 + 信任根 + 吊销清单 |

### 加载路径（当前实现）

| 端 | 首方模块 | 第三方签名包 |
| --- | --- | --- |
| macOS（`apps/desktop`） | `build.rs` 调 `nsh build shared/ui --release --out $OUT_DIR/nsh`（另有 `apps/gallery` → `$OUT_DIR/nsh-gallery`），`main.rs` / `gallery.rs` 用 `Bundle::bytecode(include_bytes!(…/bundle.nshc))` 加载；`grant` 由 `include_str!("shared/host-capabilities.json")` 注入 `Policy::granted` | `PackageTrust::open` → `load_downloaded`：`~/Library/Application Support/Pally/packages/*.nshpkg` 里最新一个，验签通过则优先运行；否则回退内嵌模块（签名是增强项，不是启动前提） |
| iOS（`apps/mobile`） | `scripts/sync.sh` 调同一条 `nsh build` 命令，产物进 `Pally/nsh/` 与 `Pally/nsh-gallery/`（folder reference，随 `.app` 打包）；`HomeViewController` / `GalleryViewController` 读资源里的 `bundle.js`，grant 读 `sync.sh` 拷入的 `host-capabilities.json` | `TrustedPackages.openDownloaded()`：`Application Support/Pally/packages/*.nshpkg`，`NshTrust` 验签后 `app.run(pkg)`；失败回退内置模块 |

- 模块清单：`shared/ui/nsh.json`（`id: dev.pally.app`、`version 1.0.0`、`capabilities` 含 `clipboard` 与 `openUrl.schemes`：`https` / `message` / `music` / `ical` / `x-apple-reminderkit` / `notes` / `photos-redirect`）、
  `apps/gallery/nsh.json`（`id: dev.pally.gallery`、`version 0.2.0`）。
- 声明与授予是**两者都放行**（`nsh-core` 的 `Access::each`）。`nsh build` 同时写出 `capabilities.json`（来自 `nsh.json` 的 `capabilities`）与 `app.json`（`id`）：
  iOS 的 `loadBundle` 把同目录的 `capabilities.json` 读成模块声明；macOS 侧走 `Bundle::bytecode` + `Policy { granted }`，
  声明为空（不额外收紧），由 `shared/host-capabilities.json` 的授予做上界。签名包则从包内读声明。
- 主窗口模块的 grant 是同一份 `shared/host-capabilities.json`（`clipboard` + 网络仅 `images.unsplash.com`
  与地图底图 `tile.openstreetmap.org`，后者见 ADR-0022），
  iOS 侧由 `sync.sh` 拷贝、macOS 侧 `include_str!` 编译进二进制。
- 画廊窗口是另一条加载路径：iOS `GalleryViewController` 授予 `{ "network": { "hosts": [] } }`；
  macOS `gallery.rs` 不改 `Policy`（用默认值）。画廊不进生产路径。
- **已知缺口**：宿主 grant 未列 `openUrl`，而 `shared/ui` 调用 `openUrl`（`nsh.json` 也声明了 schemes）；
  按 NSH「声明 ∩ 授予」语义（`nsh-core` 的 `Access::each`）该调用当前被拒（`openUrl: … are not granted`）。
  修复在宿主侧：把用到的 scheme 加进 `shared/host-capabilities.json`（模块自解不了），
  或把外链收敛到宿主原生入口；注意 `apps/desktop/src/main.rs` 的 `grant_tests` 目前把 `openUrl` 钉成「必须缺席」，
  改动须同时更新该断言。

## 备选与否决理由

| 备选 | 不采纳理由 |
| --- | --- |
| 首方也走 `nsh publish` 签名包 | 自签自证无额外信任收益；引入网络依赖与吊销同步；首方模块本就随宿主发布 |
| 首方 Rust 直编（不产 bundle） | 放弃 NSH 的跨端一致性——同一份 TSX 才能在 macOS/iOS/未来端复用；且 NSH 本身就是 TSX 运行时 |
| 首方与第三方共用一套下发链路 | 信任模型不同，混用会让「谁签的、信任谁」变模糊（ADR-0003 的下发链是给外部作者的） |

## 后果

- **正面**：ARCH-Q1 有明确答案；首方发布路径最短（构建即发布），第三方仍保留完整的签名/吊销能力；两套信任模型各自清晰、可分别审计。
- **负面**：首方模块的更新必须**随宿主二进制**发布（不能热更）——这是刻意的：首方代码与宿主能力耦合，热更会引入版本错配。
  `nsh dev --server-only` 的热更新只用于**开发期**（`apps/desktop` 的 `dev-ui` feature + `PALLY_DEV_UI`，不进生产路径）。
- **约束**：本决定被取代须走新 ADR 并标注取代关系；首方模块不得改走签名下发链，第三方模块不得改走内嵌路径。
