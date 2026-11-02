# DEPLOYMENT — 部署、构建与运维

| 字段 | 值 |
| --- | --- |
| 文档编号 | PALLY-DEPLOYMENT |
| 版本 | v0.3.1-draft |
| 状态 | 草案 |
| 首次成文 | 2026-10-24 |
| 最近更新 | 2026-11-02 |
| 上游依据 | `PRD.md` v0.10.0-draft §2、§6、§8；`TECH_STACK.md` v0.3.0-draft §2–§7；`ROADMAP.md` v0.23.0-draft P0.12、P1.1–P1.10；`ARCHITECTURE.md` v0.12.0-draft §5 |
| 下游文档 | `ROADMAP.md`（P1.8 托管部署与迁移的落地）；`PROTOCOL.md`（数据面线路协议）、`COST-MODEL.md`（成本口径）均已交付 |

> 本文回答一个问题：**怎么把 Pally 装起来、跑起来、升起来。**
> 每一步都以仓库里**真实存在**的脚本与配置为准；尚未实现的部分明确标注并指向 ROADMAP 编号，
> 不写成「已完成」。

---

## 1. 本文职责 / 不负责

**负责**：

- 各运行模式（Local / BYOM、Self-hosted、Managed）的部署形态与成本归属。
- 构建与打包的实际命令（CLI、桌面、iOS、server），以及版本锁定点。
- 数据目录与文件权限、升级/迁移/回滚、导出与恢复。
- 上线前的安全与运维检查清单。

**不负责**：

- 需求边界、权限语义、风险分级 → 见 `PRD.md` §5、§8。
- 逐端技术选型（为什么用这个语言/框架）→ 见 `TECH_STACK.md`。
- 系统结构与组件职责 → 见 `ARCHITECTURE.md`。
- 阶段排期与交付物状态 → 见 `ROADMAP.md`（本文只引用其编号与状态）。
- Relay 帧格式、票据协议细节 → 见 `PRD.md` §6 与 `PROTOCOL.md`（ADR-0013）。

---

## 2. 运行模式

「跑在哪台机器、数据归谁、成本谁担」是部署的第一问题。业务与权限口径以 `PRD.md` §2 为唯一权威，本节只从**部署**视角给结论。

| 模式 | 谁部署 | 主机 | 数据落点 | 成本归属 | 术语归属 |
| --- | --- | --- | --- | --- | --- |
| Local / BYOM | 用户自己 | 用户设备（笔记本/台式机） | 用户本机 `~/.pally/` | 用户自担（含模型 API 用量，BYOK） | BYOM |
| Self-hosted / BYOM | 用户自己 | 用户自有云主机 / 家用服务器 | 该主机的 `~/.pally/` | 用户自担 | **仍属 BYOM** |
| Managed Pro | 我方 | 托管环境 | 托管环境（受订阅条款约束） | 订阅费 | Managed |
| Managed Max | 我方 | 托管环境（更高并发/配额） | 同上 | 订阅费 | Managed |

**关键口径**：

- **BYOM = Bring Your Own Machine**（用户自己的机器：本地设备或自托管服务器）；**BYOK**（自带模型 API Key）是独立概念，二者可组合（ADR-0001）。
- **不设 BYOS**：Self-hosted 只是 BYOM 换一台主机，不引入独立术语（`PRD.md` §0 决策 1）。
- **移动端不作 7×24 Agent 主机**：手机/平板只做交互、通知与审批；7×24 主机只能是 Local 的常开设备或 Self-hosted 服务器（`PRD.md` §2.3）。
- **休眠即暂停**：本地模式下主机休眠/关机时任务**暂停**（不是失败），恢复后按序号续传（`PRD.md` §2.3）。
- **成本**：单用户月成本（NFR-COST-1）与定价均为**待实测指标**，未验收前不得对外承诺（`PRD.md` §2.2、§8）。基准成本口径待 `COST-MODEL.md`（P1.7）。

---

## 3. 版本锁定

构建产物与运行时版本**强绑定**：`shared/ui` 的 bundle 字节码只认构建它的 NSH 运行时版本（`BYTECODE_VERSION`），版本漂移会产出壳加载不了的包。锁定点如下。

| 组件 | 锁定值 | 锁定位置（仓库真源） |
| --- | --- | --- |
| NSH（[Native Shell](https://nsh.dev/)）CLI | `0.3.0` | `apps/mobile/scripts/sync.sh` 的 `NSH_VERSION`；`apps/desktop/build.rs` 的 `NSH_VERSION`；`apps/desktop/Cargo.toml` 的 `nsh-engine` / `nsh-platform-macos` |
| iOS SDK（`NativeShell.xcframework`） | 随 NSH `0.3.0` 发行包 | `~/.nsh/embed/ios/`（0.2.0 起）；`sync.sh` 拷进 `apps/mobile/Frameworks/`（生成物，不入库） |
| Rust toolchain | `stable`（未固定 patch；含 `rustfmt`、`clippy`） | 根 `rust-toolchain.toml` |
| `rpi-*` 底座 | `0.7.1`（九 crate 单一版本，只能整体升） | `apps/cli/Cargo.toml`、`apps/cli/Cargo.lock` |
| Cargo 依赖（CLI） | — | `apps/cli/Cargo.lock`（**入库**） |
| Cargo 依赖（桌面） | — | `apps/desktop/Cargo.lock`（**入库**） |
| iOS 工程 | `project.yml`（`.xcodeproj` 为生成物，不入库） | `apps/mobile/project.yml`；`xcodegen` 生成 |
| Node 包管理（server） | pnpm + lockfile | `apps/server/package.json`；lockfile 由 pnpm 维护（当前仓库中**尚无** `pnpm-lock.yaml`，属待补项） |
| Cloudflare Worker | `wrangler.toml`（**入库**） | `apps/server/wrangler.toml` |
| Xcode | 记录大版本，CI 一致 | 约定，见 `TECH_STACK.md` §7 |
| Android SDK / JDK | 计划 `compileSdk 35` + 固定 JDK 大版本 | **未落地**（Android 未实现，见 §4.4） |

三条硬规则：

1. **NSH 三处同版本**：`sync.sh` 的 `NSH_VERSION`、`build.rs` 的 `NSH_VERSION`、`Cargo.toml` 的 `nsh-engine`/`nsh-platform-macos` 必须都是 `0.3.0`；`build.rs` 在版本对不上时**直接失败**（`check_version`）。
2. **`Cargo.lock` 入库**，`target/`、`build/`、`.xcodeproj`、`Frameworks/` 等生成物不入库（见 `.gitignore` 与 `apps/mobile/.gitignore`）。
3. **`rpi-*` 整体升级**：九 crate 单一版本发布，不能只升其中一个（ADR-0006 / `ARCHITECTURE.md` ARCH-Q2）。

---

## 4. 本地构建与打包

### 4.1 CLI（`apps/cli`）—— 唯一业务层

```bash
cd apps/cli
cargo build --release          # 产物：apps/cli/target/release/pally
```

- 包名与二进制名都是 `pally`（`apps/cli/Cargo.toml` 的 `[[bin]] name = "pally"`）。
- 运行需先有可用数据目录（默认 `~/.pally`，首次运行自动创建）。
- 平台要素：`keyring`（OS Keychain / Credential Manager / libsecret）、`rusqlite`（bundled，无需系统 SQLite）。

### 4.2 桌面 macOS（`apps/desktop`）

前置：`nsh` CLI 在 PATH 上，且是 `0.3.0`；macOS 14+（液态玻璃顶栏按钮需 macOS 26+，更低版本自动退回 TSX 按钮）。

```bash
cd apps/desktop
pally serve &                  # 另开终端：先起本地 IPC（壳靠 ~/.pally/ipc.json 发现）
cargo build                    # 开发构建；build.rs 会先跑 `nsh build shared/ui`
./make-app.sh release          # 打包：apps/desktop/build/Pally.app
```

- **构建期内嵌**：`build.rs` 调 `nsh build --release` 把两个模块编成**两份 bundle**——
  `shared/ui` 主包（`nsh/bundle.js`）与 `apps/gallery` 画廊包（`nsh-gallery/bundle.js`），
  经 `include_str!` 进入二进制。**首方模块随包内置，不走签名下载**（P0 只跑首方随包模块，`ROADMAP.md` §1.3）。
  （2026-10-27 前的「主包 + `DialogsSettings.tsx` / `DialogsNewBot.tsx` 两份弹窗入口」已随画廊
  `Modal` 取代原生弹窗窗口而删除，见 `shared/ui/COMPAT.md` C-12。）
- 改 `shared/ui` 的 TSX 后**必须重跑 `cargo build`**：模块是 `include_str!` 进二进制的，只跑
  `nsh build` 不会更新壳。
- **界面热更新（开发路径）**：另起 `cd shared/ui && nsh dev --server-only`（打印
  `ws://127.0.0.1:8790/ws`），壳用 `PALLY_DEV_UI=1 cargo run --features dev-ui` 启动——界面改由
  nsh 的开发宿主推送热更新，改 TSX 无需重编壳。这条路径走 `nsh-platform-macos` 的
  `AppSource::DevServer`（cargo feature `dev-ui`，默认关，release 包不带开发宿主客户端）；
  窗口与菜单是 nsh 默认那套（没有本壳的「高风险」/「开发」菜单）。
- `make-app.sh` 产物 `build/Pally.app` 的 `Info.plist`：`CFBundleIdentifier = dev.pally.desktop`、
  `LSMinimumSystemVersion = 14.0`、`CFBundleShortVersionString = 0.3.0`、`NSPrincipalClass = NSApplication`；
  `Resources` 为空（模块已嵌在二进制里）。
- 后端**只锁 macOS**（`nsh-platform-macos`）；Windows / Linux / GPUI 各自在本机构建，无交叉编译路径（`TECH_STACK.md` §2）。

### 4.3 iOS（`apps/mobile`）

前置：`nsh` `0.3.0`（装到 `~/.nsh`，其 `NativeShell.xcframework` 在 `~/.nsh/embed/ios/`）、`xcodegen`、Xcode + iOS Simulator runtime。

```bash
cd apps/mobile
./scripts/sync.sh              # 1. 拷 NativeShell.xcframework + nsh build shared/ui -> Pally/nsh/
xcodegen generate              # 2. 由 project.yml 生成 Pally.xcodeproj（生成物不入库）
xcodebuild -project Pally.xcodeproj -scheme Pally \
  -destination 'platform=iOS Simulator,name=iPhone 17' build
```

- **最低 iOS 15.0**（`project.yml` 的 `deploymentTarget.iOS = "15.0"`；`NativeShell.xcframework` 三个 arm64 slice：设备 / 模拟器 / Mac Catalyst）。
- `sync.sh` 定位 `~/.nsh/embed/ios`，回退到 Homebrew cellar；可用 `PALLY_NSH_EMBED` 显式指定。
- 首方模块从 mainBundle 的 `nsh/` 目录加载，**随包内置，不走签名下载**。
- 产物：`.app`（模拟器）/ 签名 `.ipa`（设备 / TestFlight / App Store）。
- 已知取舍：当前加载 `bundle.js`（源码）而非 `bundle.nshc`（字节码），换更快的启动留待壳与 `nsh` 锁同一发行包后（`apps/mobile/README.md`）。

### 4.4 Android（未实现）

**当前未实现。** `apps/mobile` **只有 iOS 壳**（`Pally/`、`Frameworks/`、`Pally.xcodeproj`），无 Gradle 工程、无 `nsh.aar` 接入。

- 目标选型见 `TECH_STACK.md` §3.2（Kotlin + `nsh.aar` + `NshView`，Android 9 / API 28+，`compileSdk 35`）。
- 落地与验收归 **P1.6 跨端验收矩阵**（`ROADMAP.md`: iOS / Android / macOS / Windows / Linux / GPUI / Web 七端）。在 P1.6 通过前，本文不提供 Android 构建命令。

### 4.5 Web（未实现）

**当前未实现。** `apps/web` 目前是**空目录**。

- 目标选型见 `TECH_STACK.md` §4（NSH web runtime，`createPlayer` / `<iframe>`，静态站托管任意 CDN）。
- 约束：Web 端**没有**系统通知、后台、安全存储、生物识别，只能降级（Web Notifications / IndexedDB / WebAuthn 尽力而为），
  且必须显式标注「Web 端权限较弱」；R3 审批在 Web 端**不允许**作为唯一确认路径。
- 落地归 **P1.6**。

---

## 5. server 部署（`apps/server`）

技术选型：Cloudflare Workers + [HonoJS](https://hono.dev/) + D1 + Durable Objects（`TECH_STACK.md` §6）。

**现状（2026-11-02 已真云部署）**：控制面（D1 设备/票据/心跳/公钥）与数据面
（每设备一个 TunnelDO，帧协议见 `PROTOCOL.md`）已发布到 Cloudflare——
D1 `pally-control`（`database_id = 91f0fcd3-741a-4b40-b61d-247caa224671`，区域 WNAM）、
Worker `https://pally-server.2694674113.workers.dev`。`wrangler.toml` 的 `database_id` 已回填；
`TICKET_SECRET` 为这台 CLI 的 `~/.pally/ipc.key`（只在 wrangler secret 里，不进仓库）。
远程实测记录见 §5.2。

### 5.1 Self-hosted 上线步骤（2026-11-02 按此逐条在真云执行过）

```bash
# 1) 建 D1 库，把返回的 database_id 回填到 apps/server/wrangler.toml
#    注意：Workers Free 每账号最多 10 个 D1（API 错误码 7406「databases per account」），
#    满了会直接拒绝，要先腾出一个或升级计划。
cd apps/server
npx wrangler d1 create pally-control

# 2) 建表（远程）
npx wrangler d1 execute pally-control --remote --file=schema.sql

# 3) 票据 HMAC 密钥 = 这台 CLI 实例的 ipc.key（-d 用同一个 --data-dir 生成的）
#    单用户自托管形态下它同时是控制面签票与数据面验票的信任根。
npx wrangler secret put TICKET_SECRET < ~/.pally/ipc.key

# 4) 发布
npx wrangler deploy        # 打印 https://pally-server.<you>.workers.dev
```

本机 CLI 接回云端：

```bash
pally serve --relay wss://pally-server.<you>.workers.dev
# 或常驻：PALLY_RELAY_URL=wss://… pally serve
```

壳走云端回退（本机 CLI 不在时）：**不用手填**——`pally serve --relay …` 启动时会把
云端入口一并写进 `~/.pally/ipc.json`（2026-11-02 起）：

```json
{ "relay": { "base": "https://pally-server.<you>.workers.dev",
             "agent_device_id": "<同出站端 relay_agent.json 的 device_id>",
             "token": "<本机 owner token，同 ipc.json 顶层 token>" } }
```

`base` 由 `--relay` 的 ws(s) 换成 http(s)；桌面壳读到该字段后本机连不上即走
`https://<base>/c/<agent_device_id>/…`，iOS「连接」页仍可手填同三项。
注意 `--relay` / `PALLY_RELAY_URL` 只作用于本次进程，不写 `config.toml`；要常驻就把
`relay = "wss://…"` 写进 `config.toml`。

### 5.2 真云实测记录（2026-11-02）

控制面（对 `https://pally-server.2694674113.workers.dev` 直接发请求）：
注册 → 列表 → 换票（`tk1.`）→ 心跳刷新 `last_seen` → 公钥写入并回显 → 坏公钥 400 →
撤销 → 换票 **401**；`/agent` 非 WS **426**、`/c/<未知设备>` **502**——同本地冒烟脚本
（`scripts/smoke-local.sh`）全过。

数据面：本机 `pally serve --offline --relay wss://pally-server.2694674113.workers.dev`
日志「Relay 隧道已注册」后，从公网访问 `/c/<agent_device_id>/v1/task/list`——带 owner token
**200**（返回本机真实任务），不带 **401**（CLI 自己的鉴权信封，证明请求穿过了隧道，且隧道
不绕 IPC 鉴权）；经隧道 `POST /v1/task/create` 建的任务在本机 `pally task list` 可见。
按壳的算法只用 `ipc.json` 的 `relay` 三项拼 URL 同样 200。

真实网络延迟（`pally relay probe --samples 30`，全部 2xx 才计入）：loopback 基线
P50 0.22 ms；经 Relay 隧道往返 **P50 769 ms / P95 935 ms**，隧道附加延迟 P50 769 ms。
这是「本机 → 该 Relay」的单点采样，随网络位置和 DO 所在区域变化（本次 D1 建在 WNAM），
不代表别的用户体验；和本地模拟的 2.56 ms 不是一个量级。

两个运营事实：① Cloudflare 边缘默认拦 `Python-urllib/*` User-Agent（即使 `/v1/health`
也 **403**）；`curl` / `ureq`（桌面壳）/ `CFNetwork`（iOS）都正常——**不要用 Python
urllib 默认 UA 做冒烟**。② Worker 用的是 `*.workers.dev` 免费域名，账单从部署日起累计，
月成本仍需跑满计费周期后从 Cloudflare 侧导出（`COST-MODEL.md` §4）。

**边界**（不得违反，`apps/server/README.md`、`ARCHITECTURE.md` §5）：

1. **不做业务决策**：审批判定、任务语义、策略求值、任务状态全在 `apps/cli`。
2. **不存**模型 Key、**不默认存**会话正文；Relay 只见密文（E2E，`e2e.rs`）。
3. 业务逻辑不得下沉到 server；Relay 不可用时 CLI 本地闭环不降级。

| 路由 | 说明 |
| --- | --- |
| `POST /v1/device/register` · `list` · `revoke` | 设备生命周期（D1） |
| `POST /v1/device/heartbeat` · `pubkey` | 心跳 / Ed25519 公钥（P1.1） |
| `POST /v1/auth/ticket` | 设备凭据 → 短期票据（+ E2E 根） |
| `GET /agent`（WSS）· `ANY /c/<device_id>/…` | 数据面隧道（P1.2，`PROTOCOL.md`） |
| `GET /healthz` | 存活 |

---

## 6. 数据目录与权限

数据全部在 `--data-dir`（默认 `~/.pally`）下，权限按「只给本用户」收紧（NFR-PRIV-1）：

| 路径 | 内容 | 权限（unix） |
| --- | --- | --- |
| `~/.pally/` | 数据根 | `0700` |
| `pally.db`（含 `-wal`/`-shm`） | 任务、事件、审批、设备凭据哈希、用量 | `0600`（`-wal`/`-shm` 由目录权限兜底） |
| `sessions/` | 会话 JSONL（对话正文） | `0700` |
| `ipc.json` | 发现文件（地址 + 本机 token） | `0600` |
| `ipc.key` | 实例密钥（票据 HMAC、E2E 根派生） | `0600` |
| `relay_agent.json` | 出站 agent 身份（device_id） | 默认（非敏感） |

**不落盘的内容**：模型 API Key（OS Keychain）、E2E 帧密钥（内存 + 换票响应）、日志里的凭据（`logging` 脱敏层）。
**导出/恢复**见 §8；**升级与迁移**见 §7。

## 7. 升级与迁移

### 7.1 数据库 schema 迁移

- 表结构带 `schema_version`，迁移是**只向前**的 `MIGRATIONS` 数组，版本记录在 SQLite 的 `PRAGMA user_version`（`apps/cli/src/store/mod.rs`）。
- **不支持隐式降级**：迁移只加不删；已有版本 ≥ 目标版本时跳过，不做事后回退。
- **回滚策略**：升级前**备份整个 `--data-dir`**（至少 `pally.db` + `sessions/`）。若新版启动失败，
  用旧版二进制 + 旧数据目录整体还原——不要用新版去降级旧库。
- 事件表另有逐事件的 `schema_version`（`TaskEvent::SCHEMA_VERSION`），契约层 `CONTRACT_VERSION = 1` 只增不改（不兼容变更才升主版本，P0.8）。

### 7.2 依赖与运行时升级

- **`nsh` / iOS SDK 整体升级**：`nsh` CLI、`~/.nsh/embed/ios/`、`Cargo.toml` 的 `nsh-engine`/`nsh-platform-macos`、
  `build.rs` 与 `sync.sh` 的 `NSH_VERSION` **四/五处必须一起改**。版本漂移会产出壳加载不了的 bundle
  （`BYTECODE_VERSION` 绑定），`build.rs` 会在版本不符时直接失败。
- **`rpi-*` 整体升级**：九 crate 单一版本，整体替换，不能只动一个（ADR-0006 / ARCH-Q2）。
- **Rust toolchain**：锁 `stable` 通道（`rust-toolchain.toml`）；升级时同步跑 `cargo clippy` 与 `cargo check`。
- 升级 checklist：改版本号 → `cargo build`（桌面会重编 `shared/ui`）→ iOS 重跑 `sync.sh generate xcodebuild` →
  `nsh check` → 桌面 `./make-app.sh` 重新打包 → 备份确认。

---

## 8. 导出 / 恢复与迁移

目标：**数据与配置可完整导出并恢复至另一实例**（NFR-PORT-1）。已实现（`pally port`）：

```bash
pally port export --out backup.json     # 默认 <data_dir>/export-<时间戳>.json，权限 0600
pally port import --in backup.json --replace   # 整体恢复；省略 --replace 为合并（同主键保留本地）
```

- **导出内容 = 9 张业务表**：`tasks` / `task_events` / `approvals` / `idempotency` /
  `pending_exec` / `devices` / `sync_cursors` / `seen_sources` / `suggestions`。
- **不随导出**（按设计）：模型 API Key（OS Keychain，新实例重新写入）、
  实例密钥 `ipc.key`、`session/` 会话 JSONL。设备表里的 `secret_hash` **会导出**
  （恢复后设备免重新配对）——因此导出文件按敏感文件对待（写盘 0600）。
- **同机迁移**：拷 `--data-dir` 整体亦可；`--work-dir` 需指向对应工具根。
- **实测**：导出 → 新 data dir `--replace` 导入 → 任务列表/审计事件/设备表全部恢复；
  合并模式重复导入为 0 行（幂等）。

---

## 9. 界面签名下发（P1.9，`.nshpkg` 发布链）

用 NSH 现成机制（ADR-0003 / 铁律 10：不自研）。链：**keygen → certify → publish → verify → revoke**。
以下命令在本地全链实测通过（`shared/ui` 产出 17 assets 包，验签通过，吊销后验签拒绝）。

```bash
# 一次性：根密钥离线保存；发布密钥日常使用
nsh keygen keys/root          # root.secret（离线）/ root.pub（宿主信任根）
nsh keygen keys/release       # release.secret / release.pub

# 用根给发布密钥授权（限定 app id 与期限）
nsh certify --root keys/root.secret --key keys/release.pub \
            --apps "dev.pally.*" --days 365 --out release.cert

# 发布（从 shared/ui/nsh.json 取元数据，release 模式构建并签名）
nsh publish shared/ui --key keys/release.secret --cert release.cert -o pally.nshpkg

# 设备端验签（宿主信任根；输出 valid + sha256）
nsh verify pally.nshpkg --root keys/root.pub

# 吊销（根签名的吊销清单；--sequence 必须递增）
nsh revoke --root keys/root.secret --key <release-key-id> --sequence 1 --out revocations.nshrevoke
nsh verify pally.nshpkg --root keys/root.pub --revocations revocations.nshrevoke
# → error revoked: release key <id>
```

硬约束：

- **私钥不入库**：`keys/` 与 `*.secret` 必须在 `.gitignore`；根密钥离线保存。
- 可下发模块**永不**获得 `approval.*` / `grant.*` / `device.*`（`PERMISSIONS.md`）。
- **设备端已接线**（P1.9）：macOS `apps/desktop/src/packages.rs`（`TrustStore` 验签 +
  `trust/trusted-roots.json` 信任根 + 内置吊销清单）、iOS `apps/mobile/Pally/TrustedPackages.swift`
  （`NshTrust` 同款）。下载包放 `Application Support/Pally/packages/*.nshpkg`，
  验签通过才运行，否则回退随包内置模块（签名是增强项，不是启动前提）。
- **离线吊销策略**：清单随包内置；状态（序列号 + 各 app 最高 build）持久化在
  `Application Support/Pally/trust/nsh-trust.json`。序列回退或签名根不符的清单一律拒绝——
  离线环境不会「回滚吊销」（desktop 单测覆盖：新序列接受 / 同序列与回滚拒绝 / 不阻断启动）。
- 验收（ROADMAP P1.9）：可发布、可验证、可吊销 + 两端设备端验签接线——本地已达成；
  **设备端演练已脚本化并在模拟器上实跑通过**（见下）；真机演练留人工（同一套代码路径）。

### 9.1 设备端演练（模拟器，可重复）

```bash
apps/mobile/scripts/drill-signing.sh
```

脚本做完整闭环并**断言**结果（失败即非零退出）：

1. `nsh keygen` root/release → `certify`（`dev.pally.*`，365 天）→ `publish shared/ui` → `verify`；
2. 把 root 公钥临时写进 `apps/mobile/Trust/trusted-roots.json`；
3. 构建并装进模拟器，把 `.nshpkg` 放到 `Application Support/Pally/packages/`；
4. 启动 → 断言日志出现 `pally: 运行已验签下载包 dev.pally.app <version>`；
5. `nsh revoke --key <release-id> --sequence 1` → 生成吊销清单放进 `Trust/`，**並断言离线验签报 `revoked`**；
6. 重新构建启动 → 断言日志出现 `refused package: revoked: release key <id>`，且应用**仍能启动**（回退随包内置模块，不崩）；
7. 结束时还原被临时改动的跟踪文件、卸载测试 App（`trap` 保证）。

实测（2026-11-02，Xcode 27 / iOS 27 模拟器）：第 4 步 `运行已验签下载包 dev.pally.app 1.0.0`、
第 6 步 `refused package: revoked: release key 2b52bf8cb39a3a72`，脚本通过。
CI 的 `ios-ui` job 会跑同一脚本。

---

## 10. 安全上线检查清单

上线（或对外提供 Self-hosted 指引）前逐项确认；未打勾项不得对外宣传为「已具备」。

- [ ] **本地 API 仅 loopback**：`config.validate()` 拒绝 `0.0.0.0` / `[::]`；安全扫描确认无公网监听（NFR-SEC-1）。UDS 未实现（`API_SPEC.md` §2）。
- [ ] **不存模型 Key**：server / Relay 不存模型 Key；Key 只在本地 OS Keychain（`PRD.md` §6.1）。
- [ ] **不默认存会话正文**：事件/审计**不含正文与密钥**；`log_body` 默认关（NFR-PRIV-1）。
- [ ] **原生专用接口**：`approval.*` / `secret.*` / `device.*` / `model.import.apply` 只接受带 `x-pally-native: 1` 头的请求；
      缺头返回 `native_only`（P0.11 / P0.13）。真正的边界是**宿主能力授予**，此头为纵深防御。
- [x] **能力授予最小集**：TSX 模块**永不**授予 loopback 网络；desktop 与 iOS 共用同一份 `shared/host-capabilities.json`（网络仅 `images.unsplash.com`，`clipboard` 授给模块，`webview`/`statusBar` 缺省拒绝）；`grant_tests` 自动断言（ADR-0003）。
- [ ] **高危界面不进沙箱**：审批 / 密钥 / R3 二次认证由**宿主原生组件**渲染（P0.11）。
- [ ] **审批完整性**：绑定 `action + resource + normalized_parameters_hash + expiry`，参数变化或过期即失效（NFR-SEC-2）。
- [ ] **未实测成本不对外承诺**：单用户月成本（NFR-COST-1）实测前，定价与「无限中继/无限任务」类表述一律不得对外（`PRD.md` §2.2、`ROADMAP.md` §2.3）。
- [ ] **`ipc.json` / `ipc.key` 权限 0600**：确认仅本用户可读。
- [ ] **`.gitignore` 生效**：`.env*`、`*.pem`、`*.key`、`*.p12`、`*.mobileprovision`、`*.jks`、`*.keystore`、`*.ipa`、`*.apk`、`*.app/`、`*.dmg` 等不入库。

---

## 11. 可观测与运维

- **结构化日志**：`tracing` + `tracing-subscriber`（JSON 可开），脱敏层在写出之前（`apps/cli/src/logging.rs`）。
- **审计回溯**：`pally audit [task_id] [--after <seq>]`；Event Store + Audit Log 带 `event_id` / `seq` / `created_at` / `schema_version`，
  每个动作可定位到授权记录（P0.7、NFR-SEC-2）。
- **健康检查**：`GET /v1/health` —— CLI 侧（loopback）返回 `status/contract_version/tasks`；server 骨架返回
  `contract_version` + `control_plane: "skeleton"`。二者同名同形，便于统一探活。
- **任务可查**：`pally task list|show|resume|abandon`；`pally approval list|grant|deny`。
- **崩溃恢复**：session 是树 + JSONL per-frame 进度，崩溃后自最后提交帧恢复，**不重放整轮**（P0.1b）；
  冷启动后未完成任务可恢复且不盲目重放未知副作用（P0.2）。
- **连接状态**（P1.2 起）：上下文含 `device_id` / `instance_id` / 协议版本 / `connection_id` / `last_acked_seq`；
  断线退避重连、按序号续传；**任务状态不以 Relay 为唯一存储**（`PRD.md` §6.4、NFR-REL-1）。

---

## 12. 变更记录

| 版本 | 日期 | 变更 | 作者 |
| --- | --- | --- | --- |
| v0.1.0-draft | 2026-10-24 | 初稿 | — |
| v0.1.1-draft | 2026-10-26 | NSH 全链路 0.2.0 → 0.3.0：CLI、`nsh-engine` / `nsh-platform-macos`、iOS `NativeShell.xcframework` 同版本（§2 版本清单与两节前置说明同步） | — |
| v0.2.0-draft | 2026-11-02 | §5 换成 P1.1/P1.2 真实现与 **Self-hosted 上线步骤**（wrangler d1 create/secret/deploy + 壳云端回退配置）；§8 换成已实现的 `pally port export/import`（替代「尚未落地」）；新增 §9 界面签名下发全链（keygen→certify→publish→verify→revoke，本地实测）；章节顺延 | — |
| v0.3.0-draft | 2026-11-02 | §5 由「未真云部署」改为**已部署**（D1 `pally-control` 91f0fcd3… / WNAM、Worker pally-server.2694674113.workers.dev）；新增 §5.2 真云实测记录（控制面链路、数据面隧道 401/200、经隧道建任务、真实网络延迟 P50 769 ms / P95 935 ms、Cloudflare 边缘拦 Python-urllib UA 403、D1 每账号 10 个上限）；壳云端回退改为 `serve --relay` 自动写 `ipc.json` 的 `relay` 字段 | — |
| v0.3.1-draft | 2026-11-02 | 过期引用更正：待补 `RELAY-PROTOCOL.md` → 已交付 `PROTOCOL.md`（两处）；`COST-MODEL.md` 标已交付 | — |
