# DEPLOYMENT — 部署、构建与运维

| 字段 | 值 |
| --- | --- |
| 文档编号 | PALLY-DEPLOYMENT |
| 状态 | 生效 |
| 负责 | 运行模式的部署形态与成本归属；构建与打包命令、版本锁定点；数据目录与权限；升级、迁移与回滚；导出与恢复；`apps/server` 部署；`.nshpkg` 签名下发链；安全上线清单与可观测运维 |
| 不负责 | 需求边界、权限语义与风险分级（`PRD.md` §5、§8）；逐端选型理由（`TECH_STACK.md`）；系统结构与组件职责（`ARCHITECTURE.md`）；阶段排期与交付状态（`ROADMAP.md`）；Relay 帧格式与票据协议（`PRD.md` §6、`PROTOCOL.md`） |
| 上游 | `PRD.md` §2、§6、§8；`TECH_STACK.md` §2–§7；`ARCHITECTURE.md` §5；ADR-0003、ADR-0006、ADR-0013 |
| 下游 | `API_SPEC.md`、`ACCEPTANCE-RUNBOOK.md`、`COST-MODEL.md`、`MATRIX.md`、`TESTING.md` 对 §5、§9、§10 的引用 |

> 本文回答一个问题：**怎么把 Pally 装起来、跑起来、升起来。**
> 命令与配置以仓库里现有的脚本、`Cargo.toml`、`wrangler.toml` 为准；未实现的端在正文明确标注「未实现」，
> 并指向负责它的 `ROADMAP.md` 编号。

---

## 1. 本文职责 / 不负责

**负责**：

- 各运行模式（Local / BYOM、Self-hosted、Managed）的部署形态与成本归属。
- 构建与打包的实际命令（CLI、桌面、iOS、server），以及版本锁定点。
- 数据目录与文件权限、升级/迁移/回滚、导出与恢复。
- server 上线步骤、`.nshpkg` 签名下发链。
- 上线前的安全与运维检查清单、可观测手段。

**不负责**：

- 需求边界、权限语义、风险分级 → 见 `PRD.md` §5、§8。
- 逐端技术选型（为什么用这个语言/框架） → 见 `TECH_STACK.md`。
- 系统结构与组件职责 → 见 `ARCHITECTURE.md`。
- 阶段排期与交付物状态 → 见 `ROADMAP.md`（本文只引用其编号）。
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
- **成本**：单用户月成本（NFR-COST-1）与定价均属未验证指标，未验收前不得对外承诺（`PRD.md` §2.2、§8）。成本口径与分项见 `COST-MODEL.md`。

---

## 3. 版本锁定

构建产物与运行时版本**强绑定**：`shared/ui` 的 bundle 字节码只认构建它的 NSH 运行时版本（`BYTECODE_VERSION`），版本漂移会产出壳加载不了的包。锁定点如下。

| 组件 | 锁定值 | 锁定位置（仓库真源） |
| --- | --- | --- |
| NSH（[Native Shell](https://nsh.dev/)）CLI | `0.6.0` | 仓库根 `.nsh-version`（唯一真源）；`apps/desktop/build.rs` 与 `apps/mobile/scripts/sync.sh` 都读这份；`apps/desktop/Cargo.toml` 的 nsh 依赖与 `apps/cli/Cargo.toml` 的 Craft 依赖都用 `=0.6.0` 精确锁定 |
| iOS SDK（`NativeShell.xcframework`） | `0.5.0` 起由 release asset `nsh-embed-ios.zip` 单独发行 | 解压后把 `embed/ios/` 放到 `~/.nsh/embed/ios/`（或 `PALLY_NSH_EMBED` 显式指定）；`nsh component add ios` 只装 `runtime/ios` 运行器，不含 XCFramework；`sync.sh` 拷进 `apps/mobile/Frameworks/`（生成物，不入库） |
| Rust toolchain | `stable`（含 `rustfmt`、`clippy`） | 根 `rust-toolchain.toml` |
| `octet` 运行时 | `octet-agent` / `octet-ai` 同 tag `v0.10.4`（未发 crates.io，git tag 锁定）；扩展件已下线 | `apps/cli/Cargo.toml` |
| Cargo 依赖（CLI + 桌面） | 单一 workspace 锁 | 根 `Cargo.lock`（**入库**；`apps/cli` 与 `apps/desktop` 共享同一份 `target/` 与依赖锁） |
| iOS 工程 | `project.yml`（`.xcodeproj` 为生成物，不入库） | `apps/mobile/project.yml`；`xcodegen` 生成 |
| Bun 包管理（server） | `bun install`（`apps/server/bun.lock` 入库） | `apps/server/package.json` |
| Cloudflare Worker | `wrangler.toml`（**入库**：Worker 名、`compatibility_date`、D1 绑定、DO 迁移标签） | `apps/server/wrangler.toml` |
| Xcode | 记录大版本，各机保持一致 | 约定，见 `TECH_STACK.md` §7 |
| Android SDK / JDK | 目标 `compileSdk 35` + 固定 JDK 大版本 | **未落地**（Android 未实现，见 §4.4） |

三条硬规则：

1. **NSH 严格同版本**：`.nsh-version` 是唯一真源；`build.rs` 跑 `nsh --version` 取语义版本号与它精确比对（只比版本号，不比 commit 后缀），不等即 panic（`check_version`）；`Cargo.toml` 的 nsh 依赖用 `=` 锁定，不收补丁级漂移（`TECH_STACK.md` §7）。没有 `nsh` 时构建**不静默降级**——仅在只跑 Rust 单测时显式设 `NSH_ALLOW_STUB=1`，产物是 stub、不能运行界面。
2. **根 `Cargo.lock` 入库**（workspace 单锁）。`target/`、`build/`、`.nsh/`、`apps/desktop/assets/`、`Frameworks/`、`Pally/nsh/`、`Pally/nsh-gallery/`、`Pally.xcodeproj` 等生成物不入库（见根 `.gitignore` 与 `apps/mobile/.gitignore`）。
3. **`octet` 两件同 tag 一起升**；一律只经 `apps/cli/src/loop/` 适配层使用，不散落到业务代码（ADR-0046）。

---

## 4. 本地构建与打包

### 4.1 CLI（`apps/cli`）—— 唯一业务层

```bash
# 仓库根执行（workspace 共享 target/）
cargo build --release -p pally     # 产物：target/release/pally
```

- 包名与二进制名都是 `pally`（`apps/cli/Cargo.toml` 的 `[[bin]] name = "pally"`）。
- 运行需先有可用数据目录（默认 `~/.pally`，首次运行自动创建并置 `0700`）。
- 平台要素：`keyring`（OS Keychain / Credential Manager / libsecret）、`rusqlite`（bundled，无需系统 SQLite）。

### 4.2 桌面 macOS（`apps/desktop`）

前置：`nsh` 在 PATH 上且版本等于 `.nsh-version`（否则 `build.rs` panic；可用 `NSH=/path/to/nsh` 指定）；macOS 14+（`Info.plist` 的 `LSMinimumSystemVersion = 14.0`）。

```bash
# 终端 1：先起本地 IPC（壳靠 ~/.pally/ipc.json 发现地址与 token）
pally serve

# 终端 2
cd apps/desktop
cargo build             # 开发构建；build.rs 先跑 nsh build shared/ui 与 nsh build apps/gallery
```

- **构建期内嵌**：`build.rs` 调 `nsh build --release` 把两个模块编成**两份 bundle**——
  `shared/ui` 主包（`nsh/bundle.nshc`）与 `apps/gallery` 画廊包（`nsh-gallery/bundle.nshc`），
  经 `include_bytes!` 进入二进制。两个包产出的 `assets/` 合并复制到 `apps/desktop/assets/`
  （主包先清空目录，画廊包随后并入，互不覆盖），作为 `Image` 的 `asset:/…` 基准目录
  （`asset_dir()` 查找顺序：`PALLY_ASSETS_DIR` → 可执行文件旁的 `assets/` → 源码树）；
  主窗口与画廊窗口都用这个 `asset_base`。**首方模块随包内置，不走签名下载**。
- 改 `shared/ui` 的 TSX 后**必须重跑 `cargo build`**：主包是 `include_bytes!` 进二进制的，只跑 `nsh build` 不会更新壳。
- **打包**：`./make-app.sh release` 从 `apps/desktop/target/<profile>/pally-desktop` 取二进制、写 `Info.plist`，产出 `apps/desktop/build/Pally.app`。workspace 构建默认落在仓库根 `target/`，两条命令对齐如下：

```bash
cd apps/desktop
CARGO_TARGET_DIR=target cargo build --release   # 产物：apps/desktop/target/release/pally-desktop
./make-app.sh release                           # 产物：apps/desktop/build/Pally.app
```

- `Info.plist` 字段：`CFBundleIdentifier = dev.pally.desktop`、`CFBundleExecutable = pally-desktop`、
  `LSMinimumSystemVersion = 14.0`、`NSPrincipalClass = NSApplication`；
  `CFBundleShortVersionString` 从 `Cargo.toml` 读取（不再写死），`CFBundleVersion` 可用
  `PALLY_BUILD_NUMBER` 覆盖。打包同时把 `assets/` 与 `trust/` 拷到可执行文件旁——
  `Image` 的 `asset:/…` 与签名包信任材料是真实目录，缺了会在 `.app` 里掉图。
- **应用更新**：走**平台官方渠道**——签名与公证后由官网 / 商店分发，不引入第三方更新框架
  （ADR-0028 已下线，编号不复用）。代码里仍留着上一轮的 Sparkle 接线
  （`scripts/fetch-sparkle.sh`、`src/updater.rs`、`make-app.sh` 的 framework 拷贝、
  `release.sh` 的 appcast / `sign_update` 步骤），**待清理移除**。

  环境变量清单：

  | 变量 | 必需 | 用途 |
  | --- | --- | --- |
  | `PALLY_CODESIGN_IDENTITY` | 发布链 | Developer ID Application 证书名；不设则 `.app` 不签名 |
  | `PALLY_NOTARY_PROFILE` | 否 | `notarytool` keychain profile；不设则跳过公证（仅内部分发） |
  | `PALLY_BUILD_NUMBER` | 否 | `CFBundleVersion`；默认 `1` |

- **界面热更新（开发路径）**：另起 `cd shared/ui && nsh dev --server-only`（打印 `ws://127.0.0.1:8790/ws`），
  壳用 `PALLY_DEV_UI=1 cargo run --features dev-ui` 启动——界面改由 nsh 的开发宿主推送热更新，改 TSX 无需重编壳。
  这条路径走 `nsh-platform-macos` 的 `AppSource::DevServer`（cargo feature `dev-ui`，默认关，release 包不带开发宿主客户端）；
  窗口与菜单是 nsh 默认那套（没有本壳的「高风险」/「开发」菜单）。
- 后端**只锁 macOS**（`nsh-platform-macos`）；Windows / Linux 各自在本机构建，无交叉编译路径（`TECH_STACK.md` §2）。

### 4.3 iOS（`apps/mobile`）

前置：`nsh` 版本等于 `.nsh-version`（装到 `~/.nsh`）；iOS 嵌入 SDK 另取同版本 release 的 `nsh-embed-ios.zip`，解压到 `~/.nsh/embed/ios/`（`nsh component add ios` 只装运行器）；另需 `xcodegen`、Xcode + iOS Simulator runtime。

```bash
cd apps/mobile
./scripts/sync.sh              # 1. 拷 NativeShell.xcframework；nsh build shared/ui -> Pally/nsh/；
                               #    画廊 -> Pally/nsh-gallery/；拷 host-capabilities.json
xcodegen generate              # 2. 由 project.yml 生成 Pally.xcodeproj（生成物不入库）
xcodebuild -project Pally.xcodeproj -scheme Pally \
  -destination 'platform=iOS Simulator,name=iPhone 17' build
```

- **最低 iOS 15.0**（`project.yml` 的 `deploymentTarget.iOS = "15.0"`；`NativeShell.xcframework` 三个 arm64 slice：设备 / 模拟器 / Mac Catalyst）。
- `sync.sh` 定位 `~/.nsh/embed/ios`，回退到 Homebrew cellar；可用 `PALLY_NSH_EMBED` 指向解压后的 `embed/ios`。0.5 不要把 `nsh component add ios` 当成 SDK 安装。
- 首方模块从 mainBundle 的 `nsh/` 目录加载，**随包内置，不走签名下载**。
- 产物：`.app`（模拟器）/ 签名 `.ipa`（设备 / TestFlight / App Store）。
- 取舍：iOS 壳加载 `bundle.js`（源码）而非 `bundle.nshc`（字节码）——字节码只认构建它的运行时版本，
  等壳与 `nsh` 锁同一发行包后再切换（注入点见 `HomeViewController.swift`，另见 `apps/mobile/README.md`）。

### 4.4 Android（未实现）

**当前未实现。** `apps/mobile` **只有 iOS 壳**（`Pally/`、`Trust/`、`Frameworks/` 与 `project.yml`；`.xcodeproj` 由 `xcodegen` 生成），无 Gradle 工程、无 `nsh.aar` 接入。

- 目标选型见 `TECH_STACK.md` §3.2（Kotlin + `nsh.aar` + `NshView`，Android 9 / API 28+，`compileSdk 35`）。
- 落地与验收归 **P1.6 跨端验收矩阵**（`ROADMAP.md`：iOS / Android / macOS / Windows / Linux / Web 六端）。在 P1.6 通过前，本文不提供 Android 构建命令。

### 4.5 Web（未实现）

**当前未实现。** `apps/web` 尚未建立（仓库 `apps/` 下只有 `cli`、`desktop`、`gallery`、`mobile`、`server`）。

- 目标选型见 `TECH_STACK.md` §4（NSH web runtime，`createPlayer` / `<iframe>`，静态站托管任意 CDN）。
- 约束：Web 端**没有**系统通知、后台、安全存储、生物识别，只能降级（Web Notifications / IndexedDB / WebAuthn 尽力而为），
  且必须显式标注「Web 端权限较弱」；R3 审批在 Web 端**不允许**作为唯一确认路径。
- 落地归 **P1.6**。

---

## 5. server 部署（`apps/server`）

技术选型：Cloudflare Workers + [HonoJS](https://hono.dev/) + D1 + Durable Objects（`TECH_STACK.md` §6）。
存储唯一方言为 SQLite（云端 D1），不引入 PostgreSQL（ADR-0039）。

控制面（D1 设备/票据/心跳/公钥）与数据面（每设备一个 `TunnelDO`，帧协议见 `PROTOCOL.md`）在同一个 Worker 里：
`wrangler.toml` 已入库 Worker 名 `pally-server`、`compatibility_date`、D1 绑定 `DB → pally-control`
（`database_id` 已回填，换账号部署必须替换）与 DO 绑定 `TUNNEL → TunnelDO`（`[[migrations]] tag = "v1"`）。
`TICKET_SECRET` 走 wrangler secret，不进仓库。

### 5.1 Self-hosted 上线步骤

```bash
cd apps/server
bun install

# 1) 建 D1 库，把返回的 database_id 回填到 apps/server/wrangler.toml
#    注意：Workers Free 每账号最多 10 个 D1（API 错误码 7406「databases per account」），
#    满了会直接拒绝，要先腾出一个或升级计划。
bunx wrangler d1 create pally-control

# 2) 建表（远程）
bunx wrangler d1 execute pally-control --remote --file=schema.sql

# 2a) 应用版本化迁移（devices.owner_id 与一次性配对邀请表）
bunx wrangler d1 migrations apply pally-control --remote

# 3) 账户登录（ADR-0015）：Better Auth 签名密钥 + 至少一家 OAuth provider。
#    完整清单与取值见 apps/server/.env.example。回调地址统一为
#    <BETTER_AUTH_URL>/api/auth/callback/<provider>（github / google / microsoft），
#    必须在对应 OAuth 应用里登记，否则登录跳转会报 redirect_uri_mismatch。
bunx wrangler secret put BETTER_AUTH_SECRET        # openssl rand -base64 32
#    BETTER_AUTH_URL 不是密钥：写进 wrangler.toml [vars]（本地放 .env）
bunx wrangler secret put GITHUB_CLIENT_ID
bunx wrangler secret put GITHUB_CLIENT_SECRET
#    Google / Microsoft 同理：GOOGLE_CLIENT_ID/SECRET、MICROSOFT_CLIENT_ID/SECRET。
#    未配置的 provider 不会出现在登录页；`GET /v1/auth/providers` 可查当前生效项。
#    登录只有第三方 OAuth；邮箱口令入口不提供。

# 4) 数据面验票密钥 = 签发 agent 票据的 CLI 实例密钥（hex，见 ~/.pally/ipc.key；
#    该文件由 CLI 首次启动生成，先在本机跑一次 `pally` 或 `pally serve`）
#    缺失时数据面一律报「Relay has no ticket secret」，agent 注册永远失败。
bunx wrangler secret put TICKET_SECRET < ~/.pally/ipc.key
#    多实例共用一个 Relay：改用逗号分隔的 TICKET_SECRETS，把各实例的 ipc.key 都列进去。

# 5) 发布
bunx wrangler deploy        # 打印 https://pally-server.<account>.workers.dev
```

**两套票据密钥的边界**（`src/index.ts` 与 `src/tunnel.ts`）：

- **控制面签票**用 D1 `kv` 单行的 `instance_key`（首次换票时自动生成、落库一次）；`POST /v1/auth/ticket` 是它唯一的对外出口。
- **数据面验票**只认 wrangler secret `TICKET_SECRET` / `TICKET_SECRETS`（逗号分隔 = 多个信任根），不查 D1（故障隔离）。
- 常规形态是 CLI agent 用本机 `ipc.key` 自签票据，所以 `TICKET_SECRET` 必须等于该 `ipc.key`（见上一步）。
- 若 agent 用的是**控制面换来的**票据（例如 `apps/server/scripts/agent-emul.mjs` 那种），两边必须对齐：
  建表后把 `instance_key` 预置成 `~/.pally/ipc.key` 的内容，或把 D1 的 `instance_key` 一并列进 `TICKET_SECRETS`
  （取法：`bunx wrangler d1 execute pally-control --remote --command "SELECT v FROM kv WHERE k='instance_key'"`）。

本机 CLI 接回云端：

```bash
pally serve --relay wss://pally-server.<account>.workers.dev
# 或常驻：PALLY_RELAY_URL=wss://… pally serve
```

- `--relay` / `PALLY_RELAY_URL` **只作用于本次进程**，不写 `config.toml`；要常驻就把 `relay = "wss://…"` 写进 `config.toml` 的对应字段。
- 启动 Relay 出站端前会先把 agent 身份落到 `~/.pally/relay_agent.json`（字段 `device_id`），出站端与发现文件用的是同一个 id。
- 新 iPhone 通过 Mac Pally 的「配对 iPhone」创建五分钟一次性邀请；手机端连接页粘贴并领取。邀请密钥留在链接 fragment，Relay 不会收到；新配对不使用下面旧版 `ipc.json` 的 owner token。

第三方邮箱（Gmail / Outlook）走浏览器授权（官方页面点一次「允许」）时，需要在 `~/.pally/config.toml` 配自己的 OAuth 客户端 id（public client，不保密）：

```toml
[connectors.oauth.gmail]
client_id = "<Google Cloud 里注册的 Desktop 类型 client id>"

[connectors.oauth.outlook]
client_id = "<Microsoft Entra 里注册、平台勾「移动和桌面应用程序」的 client id>"
```

- 两种 client 都不需要填密码：`pally` 用授权码 + PKCE，重定向到 `http://127.0.0.1:<随机端口>/callback`（Google Desktop client 免登记重定向；Microsoft 的「移动和桌面应用程序」平台天然放行回环地址），浏览器由 CLI 自己打开。
- 端点由 CLI 内置补齐；令牌 / 应用专用密码只进 OS Keychain。`auth = "password"` 的 IMAP 路径不需要 client id。

桌面壳的旧版云端回退（本机 CLI 不在时）：`pally serve --relay …` 会把云端入口写入 `~/.pally/ipc.json`：

```json
{ "relay": { "base": "https://pally-server.<account>.workers.dev",
             "agent_device_id": "<同出站端 relay_agent.json 的 device_id>",
             "token": "<本机 owner token，同 ipc.json 顶层 token>" } }
```

`base` 由 `--relay` 的 ws(s) 换成 http(s)。桌面壳读到该字段后本机连不上即走
`https://<base>/c/<agent_device_id>/…`。旧版桌面路径仍用 owner token；新 iOS 配对则使用
按设备签发的短期票据，并经 E2E 加密后才交给本机 agent。若 D1 已有旧的无主设备行，
迁移不会自动归属到某个账户；需重新注册并配对。

**本地跑通（不需要 Cloudflare 账号）**：

```bash
cd apps/server
bun install && bun run check                     # wrangler types + tsc --noEmit
cp .env.example .env                             # 填 BETTER_AUTH_SECRET 等；wrangler dev 自动读取
./node_modules/.bin/wrangler d1 execute pally-control --local --file=schema.sql
bun run dev                                     # wrangler dev
curl -s localhost:8787/v1/health                # { status, data.contract_version, data.control_plane:"d1" }
./scripts/smoke-local.sh                        # 端到端冒烟（控制面全链 + 数据面路由与帧转发）
```

**登录的另一半在 CLI 侧**：`apps/server/.env` 只喂 wrangler dev 里的 Worker；桌面壳 / `pally serve`
进程要自己知道账户服务地址，否则登录会报 `未配置账户服务`：

```bash
# 推荐：CLI 的 .env（GUI 从 Finder 启动也生效，无需 shell 环境）
cp apps/cli/.env.example ~/.pally/.env     # 改 PALLY_ACCOUNT_URL

# 临时覆盖（只对这条命令生效）
PALLY_ACCOUNT_URL=http://localhost:8787 pally serve

# 或写 config.toml（键名与 .env 不同）
mkdir -p ~/.pally && cat >~/.pally/config.toml <<'EOF'
[account]
base_url = "http://localhost:8787"
EOF
```

优先级：`--base` / 进程环境变量 > `<data_dir>/.env` > `~/.pally/config.toml` 的 `[account] base_url`。

仓库路由器统一注入地址：`nsh run <target>` 默认指向已部署的 `https://pally-server.2694674113.workers.dev`（Relay 用 `wss://`）；`nsh run dev [target]` 指向本地 `http://localhost:8787`（Relay 用 `ws://`），`dev` 未给 target 时默认运行桌面壳。路由器写入的进程环境变量优先于 `.env` 与 `config.toml`。

#### 线上模式配置清单

直接运行 `pally` / 桌面壳而不走路由器时，先确认 `~/.pally/.env` 里没有残留的本地地址：

```bash
PALLY_ACCOUNT_URL=https://pally-server.2694674113.workers.dev
PALLY_RELAY_URL=wss://pally-server.2694674113.workers.dev
```

从本地开发切回线上还要重新登录：会话 token 绑定原服务，旧会话里的 `base` 会让 `/v1/billing/checkout` 继续请求 localhost。

```bash
pally account logout
pally account login --base https://pally-server.2694674113.workers.dev --provider github
```

Worker 侧（全部在 `apps/server` 下执行，密钥只走 wrangler secret）：

| 配置 | 位置 | 用途 |
| --- | --- | --- |
| `BETTER_AUTH_URL` | `wrangler.toml [vars]` | 线上对外基址；缺省取请求 origin，建议显式固定 |
| `BETTER_AUTH_SECRET` | `wrangler secret put` | 非 loopback 环境必需，缺省时账户服务拒绝启动 |
| `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET`（或 Google / Microsoft） | `wrangler secret put` | 至少配一家 OAuth，否则登录页无可用方式 |
| `TICKET_SECRET` | `wrangler secret put` | 数据面验票密钥，须等于本机 `~/.pally/ipc.key` |
| `DODO_CHECKOUT_URL_PLUS` / `_PRO` / `_ULTRA` | `wrangler.toml [vars]` | 三档各自的 Dodo 静态收款链接；未指定档位时回落 `DODO_CHECKOUT_URL` |
| `DODO_CHECKOUT_URL` | `wrangler.toml [vars]` | 兜底收款链接；全部为空时结账端点 503 |
| `DODO_WEBHOOK_SECRET` | `wrangler secret put` | Dodo webhook 验签 |

远端建表与迁移仍按本节上线步骤执行，且必须应用 `0003_billing_user_identity.sql`（权益改按用户 ID 匹配，旧邮箱行自动回填）。验证顺序：`/v1/health` 200 → `/v1/auth/providers` 非空 → 带 Bearer 与 `?plan=pro` 请求 `/api/billing/checkout` 返回指向 `https://checkout.dodopayments.com/...` 且含 `metadata_pally_user_id` 的 302。
模板与全部变量见 [`apps/cli/.env.example`](../apps/cli/.env.example)、[`apps/cli/README.md`](../apps/cli/README.md) §环境变量。

### 5.2 网络与运营事实

下列数据是**本地实测**的单点采样（本机 → 该 Relay），随网络位置与 DO 所在区域变化，不代表别的用户体验。

- 真实网络延迟（`pally relay probe --samples 30`，全部 2xx 才计入）：loopback 基线 P50 0.22 ms；
  经 Relay 隧道往返 **P50 769 ms / P95 935 ms**，即隧道附加延迟 P50 769 ms。
- **Cloudflare 边缘默认拦 `Python-urllib/*` 的 User-Agent**（即使 `/v1/health` 也 **403**）；
  `curl` / `ureq`（桌面壳）/ `CFNetwork`（iOS）都正常——冒烟不要用 Python urllib 默认 UA。
- Worker 用 `*.workers.dev` 免费域名，账单从部署起累计；月成本需跑满一个计费周期后从 Cloudflare 侧导出（`COST-MODEL.md` §4）。

**边界**（不得违反，`apps/server/README.md`、`ARCHITECTURE.md` §5）：

1. **不做业务决策**：审批判定、任务语义、策略求值、任务状态全在 `apps/cli`。
2. **不存**模型 Key、**不默认存**会话正文；Relay 只见密文（E2E，`e2e.rs`）。
3. 业务逻辑不得下沉到 server；Relay 不可用时 CLI 本地闭环不降级。

| 路由 | 说明 |
| --- | --- |
| `POST /v1/device/register` · `GET /v1/device/list` · `POST /v1/device/revoke` | 设备生命周期（D1） |
| `POST /v1/device/heartbeat` | 心跳刷新 `last_seen`（票据即鉴权，或 owner 指定 `device_id`） |
| `POST /v1/device/pubkey` | 设备 Ed25519 公钥（64 hex，落 D1） |
| `POST /v1/auth/ticket` | 设备凭据 → 短期票据（TTL 15 分钟）+ E2E 根；唯一无鉴权端点，失败统一 401 |
| `ANY /api/auth/*`（Better Auth） | 账户登录 / 会话 / 一次性令牌（`one-time-token`）；见 ADR-0017 |
| `GET /desktop/login` · `GET /desktop/complete` | 直连 OAuth 中转页：跳 provider 授权页，完成后把一次性令牌送回本机回环。只接受 `configuredProviders` 里的 provider |
| `GET /v1/account/*`（CLI 本地） | 不是 server 路由：登录态、回环监听与令牌兑换由 `apps/cli` 的 IPC 提供（ADR-0017） |
| `GET /agent?device=dev_…`（WSS） | CLI agent 出站注册隧道；非 WS **426**，设备 id 非法 **400** |
| `ANY /c/<device_id>/…` | 数据面隧道（HTTP 与 WSS 升级都转发；agent 离线 **502**） |
| `GET /v1/health` | 控制面存活 + 契约版本（`control_plane: "d1"`） |
| `GET /healthz` | 数据面存活（`data_plane: true`，不经 DO） |

---

## 6. 数据目录与权限

数据全部在 `--data-dir`（默认 `~/.pally`）下，权限按「只给本用户」收紧（NFR-PRIV-1）：

| 路径 | 内容 | 权限（unix） |
| --- | --- | --- |
| `~/.pally/` | 数据根 | `0700` |
| `pally.db`（含 `-wal`/`-shm`） | 任务、事件、审批、幂等与 `pending_exec`、设备凭据哈希、用量、联邦七表 | `0600`（`-wal`/`-shm` 由目录权限兜底） |
| `sessions/` | 会话 JSONL（对话正文） | `0700` |
| `ipc.json` | 发现文件（地址 + 本机 token + 可选 `relay`） | `0600` |
| `ipc.key` | 实例密钥（票据 HMAC、E2E 根派生） | `0600` |
| `ipc.lock` | 单实例锁（`flock`，进程退出即释放；文件本身不含敏感信息） | `0600` |
| `relay_agent.json` | 出站 agent 身份（device_id） | 默认（非敏感） |

**不落盘的内容**：模型 API Key（OS Keychain）、E2E 帧密钥（内存 + 换票响应）、日志里的凭据（`logging` 脱敏层）。
**导出/恢复**见 §8；**升级与迁移**见 §7。

---

## 7. 升级与迁移

### 7.1 数据库 schema 迁移

- 迁移是**只向前**的 `MIGRATIONS` 数组：版本号 = 数组位置 + 1，记录在 SQLite 的 `PRAGMA user_version`
  （`apps/cli/src/store/mod.rs`；当前 `user_version = 15`）。已应用的位置跳过，新脚本只能追加到末尾。
- **不支持隐式降级**：没有 down-migration；不要用新版本二进制打开旧库后再回退，也不做自动回退。
- **快照版本护栏**：导入的导出文件 `schema_version` 高于本机时直接报错「先升级 pally 再导入」，不做部分导入。
- **回滚策略**：升级前**备份整个 `--data-dir`**（至少 `pally.db` + `sessions/`）。若新版启动失败，
  整体还原备份；不要用新版去打开备份做降级。
- 事件表另有逐事件的 `schema_version`（`TaskEvent::SCHEMA_VERSION = 1`）；契约层 `CONTRACT_VERSION = 4` 只增不改
  （不兼容变更才升主版本）。

### 7.2 依赖与运行时升级

- **`nsh` 整体升级**：只改仓库根 `.nsh-version`，再同步 `apps/desktop/Cargo.toml` 的 `nsh-engine` / `nsh-platform-macos`（`=x.y.z`）并 `cargo update`；
  `build.rs` 与 `sync.sh` 都读 `.nsh-version`，无需改字面量。版本漂移会产出壳加载不了的 bundle（`BYTECODE_VERSION` 绑定），`build.rs` 会直接失败。
  iOS 侧还要重跑 `sync.sh` 换掉 `NativeShell.xcframework`；第三方 `.nshpkg` 需按新字节码版本重新签发/验签。
- **`octet`**：两件同 tag 一起升；升级只动 `loop/` 适配层，不让 `octet-*` API 漏到业务代码（ADR-0046）。会话格式变更不提供旧文件兼容。
- **Rust toolchain**：锁 `stable` 通道（`rust-toolchain.toml`）；升级时同步跑 `cargo clippy` 与 `cargo check`。
- 升级 checklist：改版本号 → `cargo build --workspace`（桌面会重编 `shared/ui` 与画廊）→ iOS 重跑 `sync.sh` / `xcodegen generate` / `xcodebuild` →
  `cd shared/ui && nsh check App.tsx` → 桌面 `./make-app.sh` 重新打包 → 备份确认。

---

## 8. 导出 / 恢复与迁移

目标：**数据与配置可完整导出并恢复至另一实例**（NFR-PORT-1）。实现为 `pally port`：

```bash
pally port export --out backup.json     # 默认 <data_dir>/export-<时间戳>.json，权限 0600
pally port import --in backup.json --replace   # 替换快照覆盖的表；省略 --replace 为合并（同主键保留本地）
```

- **导出内容 = 17 张表**：清单与逐表口径见 [`DATA_MODEL.md`](DATA_MODEL.md) §7.3
  （9 张业务表 + `usage_records` + 7 张联邦表；`task_deps` 不在导出列表）。
  快照另带 `schema_version` 与 `pally_version`。
- **不随导出**（按设计）：模型 API Key（OS Keychain，新实例重新写入）、实例密钥 `ipc.key`、
  联邦私钥 `federation.json`、`sessions/` 会话 JSONL。
  设备表里的 `secret_hash` **会导出**（恢复后设备免重新配对）——因此导出文件按敏感文件对待（写盘 0600）。
- **同机迁移**：拷 `--data-dir` 整体亦可；`--work-dir` 需指向对应工具根。
- **实测**：导出 → 新 data dir `--replace` 导入 → 任务列表/审计事件/设备表全部恢复；合并模式重复导入为 0 行（幂等）。

---

## 9. 界面签名下发（`.nshpkg` 发布链）

用 NSH 现成机制（ADR-0003 / 铁律 10：不自研）。链：**keygen → certify → publish → verify → revoke**。
实测：`shared/ui` 可签出 `.nshpkg`，验签通过，吊销后验签拒绝（脚本见 §9.1）。

```bash
# 一次性：根密钥离线保存；发布密钥日常使用
nsh keygen keys/root          # root.secret（离线）/ root.pub（宿主信任根）
nsh keygen keys/release       # release.secret / release.pub

# 用根给发布密钥授权（限定 app id 与期限）
nsh certify --root keys/root.secret --key keys/release.pub \
            --apps "dev.pally.*" --days 365 --out release.cert

# 发布（从 shared/ui/nsh.json 取元数据，release 模式构建并签名）
nsh publish shared/ui --key keys/release.secret --cert release.cert --out pally.nshpkg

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
- **设备端已接线**：macOS `apps/desktop/src/packages.rs`（`TrustStore` 验签 + `trust/trusted-roots.json` 信任根 + 内置吊销清单）、
  iOS `apps/mobile/Pally/TrustedPackages.swift`（`NshTrust` 同款）。下载包放
  `~/Library/Application Support/Pally/packages/*.nshpkg`，验签通过才运行，否则回退随包内置模块
  （签名是增强项，不是启动前提）。
- **离线吊销策略**：吊销清单随包内置；状态（序列号 + 各 app 最高 build）持久化在
  `Application Support/Pally/trust/nsh-trust.json`。序列回退或签名根不符的清单一律拒绝——
  离线环境不会「回滚吊销」（desktop 单测覆盖：新序列接受 / 同序列与回滚拒绝 / 不阻断启动）。
- 验收（ROADMAP P1.9）：可发布、可验证、可吊销 + 两端设备端验签接线；设备端演练脚本化在 iOS 模拟器上跑通
  （见 §9.1）；真机演练仍为人工步骤（同一套代码路径）。

### 9.1 设备端演练（模拟器，可重复）

```bash
apps/mobile/scripts/drill-signing.sh
```

脚本做完整闭环并**断言**结果（失败即非零退出）：

1. `nsh keygen` root/release → `certify`（`dev.pally.*`，365 天）→ `publish shared/ui` → `verify`；
2. 把 root 公钥临时写进 `apps/mobile/Trust/trusted-roots.json`；
3. `xcodegen generate` 后构建并装进模拟器，把 `.nshpkg` 放到 `Application Support/Pally/packages/`；
4. 启动 → 断言日志出现 `pally: 运行已验签下载包 dev.pally.app <version>`；
5. `nsh revoke --key <release-id> --sequence 1` → 生成吊销清单放进 `Trust/`，并断言离线验签报 `revoked`；
6. 重新构建启动 → 断言日志出现 `下载包验签/打开失败：…revoked…`，且应用**仍能启动**（回退随包内置模块，不崩）；
7. 结束时还原被临时改动的跟踪文件、卸载测试 App（`trap` 保证）。

本地实测：第 4 步 `运行已验签下载包 dev.pally.app 1.0.0`、第 6 步日志含 `revoked`，脚本通过。
本地门禁在 iOS 模拟器上跑同一脚本。

---

## 10. 安全上线检查清单

上线（或对外提供 Self-hosted 指引）前逐项确认；未打勾项不得对外宣传为「已具备」。

- [ ] **本地 API 仅 loopback**：`Config::validate_bind` 白名单只允许 `127.0.0.0/8`、`::1`、`localhost`（UDS 路径以 `/` 开头时额外起 0600 socket 转发到 loopback TCP），`--bind` 覆盖后再校验；安全扫描确认无公网监听（NFR-SEC-1，见 `API_SPEC.md` §2）。
- [ ] **不存模型 Key**：server / Relay 不存模型 Key；Key 只在本地 OS Keychain（`PRD.md` §6.1）。
- [ ] **不默认存会话正文**：事件/审计**不含正文与密钥**；`log_body` 默认关（NFR-PRIV-1）。
- [ ] **原生专用接口**：`approval.*` / `secret.*` / `device.*` / `model.import.apply` 只接受带 `x-pally-native: 1` 头的请求；
      缺头返回 `native_only`。真正的边界是**宿主能力授予**，此头为纵深防御。
- [x] **能力授予最小集**：TSX 模块**永不**授予 loopback 网络；desktop 与 iOS 共用同一份 `shared/host-capabilities.json`
      （网络仅 `images.unsplash.com` / `tile.openstreetmap.org`，`clipboard` 授给模块，`webview` / `statusBar` 缺省拒绝）；`grant_tests` 自动断言（ADR-0003）。
- [ ] **高危界面不进沙箱**：密钥 / `grant.*` / `device.*` 由**宿主原生组件**渲染；审批确认按 ADR-0035 走应用内 Kit 弹窗（决定经宿主转发，CLI 仍做风险与哈希复核）。
- [ ] **审批完整性**：绑定 `action + resource + normalized_parameters_hash + expiry`，参数变化或过期即失效（NFR-SEC-2）。
- [ ] **未实测成本不对外承诺**：单用户月成本（NFR-COST-1）实测前，定价与「无限中继/无限任务」类表述一律不得对外（`PRD.md` §2.2、`ROADMAP.md` §2.3）。
- [ ] **`ipc.json` / `ipc.key` 权限 0600**：确认仅本用户可读。
- [ ] **`.gitignore` 生效**：`.env*`、`*.pem`、`*.key`、`*.secret`、`keys/`、`*.p12`、`*.mobileprovision`、`*.jks`、`*.keystore`、`*.ipa`、`*.apk`、`*.app/`、`*.dmg` 等不入库。
- [ ] **server 侧密钥只进 wrangler secret**：`TICKET_SECRET` / `TICKET_SECRETS` 不写进 `wrangler.toml`、不进仓库。

---

## 11. 可观测与运维

- **结构化日志**：`tracing` + `tracing-subscriber`（JSON 可开），脱敏层在写出之前（`apps/cli/src/logging.rs`）。
- **审计回溯**：`pally audit [task_id] [--after <seq>]`；Event Store + Audit Log 带 `event_id` / `seq` / `created_at` / `schema_version`，
  每个动作可定位到授权记录（NFR-SEC-2）。
- **健康检查**：`GET /v1/health` 两侧同名、信封同形（`{ status, data, schema_version }`）——
  CLI 侧（loopback，需鉴权）`data = { contract_version, tasks }`（真实任务数）；server 侧 `data = { contract_version, control_plane: "d1" }`。
  数据面另有 `GET /healthz`（`data_plane: true`，不经 DO）。
- **任务可查**：`pally task list|show|resume|abandon`；`pally approval list|grant|deny`。
- **崩溃恢复**：session 是树 + JSONL per-frame 进度，崩溃后自最后提交帧恢复，**不重放整轮**；
  冷启动后未完成任务可恢复且不盲目重放未知副作用。
- **连接状态**：上下文含 `device_id` / `instance_id` / 协议版本 / `connection_id` / `last_acked_seq`；
  断线退避重连、按序号续传；**任务状态不以 Relay 为唯一存储**（`PRD.md` §6.4、NFR-REL-1）。
- **Relay 诊断**：`pally relay probe [--samples N]` 对比 loopback 基线与隧道往返；`pally relay nat` 探测 NAT 映射行为（P3.3）。
