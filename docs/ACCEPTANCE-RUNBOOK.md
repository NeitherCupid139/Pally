# ACCEPTANCE-RUNBOOK — 人工验收执行清单

| 字段 | 值 |
| --- | --- |
| 文档编号 | PALLY-ACCEPTANCE-RUNBOOK |
| 状态 | 生效 |
| 负责 | 无法自动化的验收项的执行步骤、命令、判据与结果回填规则 |
| 不负责 | 需求定义（[`PRD.md`](PRD.md)）、逐端结论（[`MATRIX.md`](MATRIX.md)）、测试分层与静态检查（[`TESTING.md`](TESTING.md)）、部署步骤（[`DEPLOYMENT.md`](DEPLOYMENT.md) §5、§9） |
| 上游 | [`ROADMAP.md`](ROADMAP.md) P1.7 / P1.8 / P1.9 / P3.3、[`MATRIX.md`](MATRIX.md) §1、[`TESTING.md`](TESTING.md) §7 |
| 下游 | — |

> **本文职责**：把「留人工」的项写成**可执行、可判定**的步骤。每项给出：前置、命令、**看什么**、判过/判不过的标准、证据放哪。
> 不是需求文档，不定义新能力；与 `MATRIX.md` 冲突时以 `MATRIX.md` 为准。

## 未验项一览

| 项 | 章节 | 缺什么才能验 |
| --- | --- | --- |
| 真机装包与吊销（P1.9） | §3 | 一台真机 + 已发布的 `.nshpkg` + 设备侧信任根 |
| 成本账单（P1.7 / NFR-COST-1） | §4.2 | 真实 provider Key 与真云账号，跑满一个计费周期 |
| 第二网络 NAT 分类与打洞（P3.3） | §5 | 第二个真实网络环境 |
| IM 钉钉 / 微信扫码一键创建与真实收发（P1.33） | §6 | 手机钉钉（可创建应用的企业 / 个人）+ 手机微信（能在「设置 → 插件」看到「微信 ClawBot」）+ 桌面壳重建 |
| Managed 灰度（P1.8 余项） | — | 产品决策（托管形态 + 计费）；形态定案后按 `DEPLOYMENT.md` §5 部署并复用 §4.2 的账单口径 |

§1 与 §2 是 macOS 窗口观感与原生高风险面板的**复验清单**（界面改动、[NSH](https://nsh.dev/) 升级、换机器时按表重跑）。
§4.1 是真云部署的照抄序列（换账号 / 重建时用）。

---

## 0. 自动化部分（先跑，避免人工重复劳动）

在**仓库根目录**逐段执行（每段用子 shell 切目录，互不影响 cwd）：

```bash
# 0.1 全量静态与单元/集成/契约测试（提交前本地门禁）
cargo fmt --all --check && cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace            # CLI 单测 + 集成 + 契约 + 快照 + desktop

# 0.2 模块类型与界面逻辑（提交前本地门禁）
(cd shared/ui && nsh check App.tsx && nsh test tests/ui.test.tsx)

# 0.3 server 类型检查与本机端到端冒烟（提交前本地门禁，无需云账号）
(cd apps/server && bun install && bun run check && ./scripts/smoke-local.sh)

# 0.4 iOS 模拟器（渲染 + 原生入口 + 面板内容 + 任务页 + 设置 + 画廊 + 新建 bot）
(cd apps/mobile && ./scripts/sync.sh && xcodegen generate && \
  xcodebuild -project Pally.xcodeproj -scheme Pally \
    -sdk iphonesimulator -destination 'platform=iOS Simulator,name=iPhone 17' \
    -derivedDataPath build/DD test)

# 0.5 桌面壳「是否真的在驱动桥」（无可见窗口也能跑；提交前本地门禁）
cargo build --workspace
apps/desktop/scripts/observe-bridge.sh --assert 16

# 0.6 签名下发 → 验签加载 → 吊销拒绝（模拟器）
apps/mobile/scripts/drill-signing.sh
```

以上全绿才进入人工验收。任何一项红，先修，不要靠肉眼掩盖。

`apps/server` 提交了 `bun.lock`，因此 §0.3 用 `bun install`（需要严格复现时加 `--frozen-lockfile`）。
`apps/mobile` 的 `sync.sh` 前置是已安装的 nsh（版本等于 `.nsh-version`，`NativeShell.xcframework` 在 `~/.nsh/embed/ios`，或用 `PALLY_NSH_EMBED` 指过去）与 `xcodegen`；`xcodegen generate` 产出的 `.xcodeproj` 是生成物，不入库。

无头环境（容器 / SSH）跑任何会碰密钥的命令时设 `PALLY_SECRET_BACKEND=memory`，否则 Keychain 读取会阻塞等待系统授权。

### 0.1 已知无害的启动日志（不是故障，不要据此判不过）

| 日志行 | 来源 | 为什么无害 |
| --- | --- | --- |
| `pally: 信任根 0 个，内置吊销清单序列 0` | `apps/desktop/src/packages.rs` `PackageTrust::open` 的状态行 | 仓库默认 `apps/desktop/trust/trusted-roots.json` 是 `[]`，生产打包前才换成自家根公钥；无信任根 / 无包时按设计回退随包内置的首方模块（`main.rs`），签名是增强项不是启动前提 |
| `error messaging the mach port for IMKCFRunLoopWakeUpReliable` | macOS 输入法框架（Input Method Kit）的系统级 NSLog；仓库内无此字符串 | 新版 macOS 上几乎所有 AppKit 应用启动都会打，Apple 自家应用亦然；应用代码无法也不应处理 |
| `pally: 可画组件 2 个：PallyMap, PallyDiagram` 与 `pally: 能力探针已报名单 2 个：…` | `apps/desktop/src/registry.rs`（注册即登记）与 `probe.rs`（模块来问名单）的状态行 | 正常：宿主注册了 2 个可画组件、模块已挂能力探针并拿到名单（原生地图 / Mermaid 分流生效）。**判据另一面**：若第一行是 `0 个` / 少一项，或第二行不出现，`hasNative(...)` 恒 false，地图卡与图表卡会**静默**回落 TSX——按 §1「地图 / 图表」两条人工判不过处理 |

另一条**开发态**常见的假故障：重建 `pally` 之后 `pally serve` 立刻被 `Killed: 9`、日志空白。这是 macOS 的代码签名缓存
认住了**刚被重写的插件 dylib**（`target/<profile>/plugins/`，签名随重建失效，报
`SIGKILL (Code Signature Invalid)`），不是代码问题——重签一次即可：
`for f in target/debug/plugins/*.dylib; do codesign --force -s - "$f"; done 2>/dev/null || codesign --force -s - target/debug/pally`。

判定：壳窗口正常出现、`observe-bridge.sh --assert` 绿即过；这两行**单独出现**不计入。只有同时出现
`~/Library/Logs/DiagnosticReports/pally-desktop*` 崩溃报告，或 `log show --predicate 'process == "pally-desktop" AND messageType == fault'` 有输出，才算故障。

壳里 panic（宿主胶水 / 组件回调）无法被 AppKit 捕获，仍会 abort；但 `apps/desktop/src/crash.rs`
的 panic hook 会在 abort 前把一行摘要（时间 / 线程 / 位置 / 载荷）追加到
`~/Library/Logs/Pally/crash.log`，stderr 同时打印该路径。排查「启动即退」先看这里。

---

## 1. macOS 窗口观感（复验清单）

**前置**：`cargo build` 完成；`./target/debug/pally serve` 在跑；`~/.pally/ipc.json` 存在。

```bash
./target/debug/pally serve &
./target/debug/pally-desktop
```

**看什么**（逐条判定）：

| 项 | 期望 |
| --- | --- |
| 启动 | 出现窗口、无崩溃；有助理时首屏直接是会话（不再有独立主页），左栏默认停在助理列表；跳过引导 / 删空助理后桌面也停在助理列表（负一屏只经按钮 / ⌘K 进），手机端左栏落在「负一屏」 |
| 负一屏入口（C-123） | 对话页左上角是 `panel-left` 的「负一屏」钮：点它左栏换成原主页内容（看板 / 日历 / 提醒 / 邮件，单列、底色跟着左栏、不铺白底），主内容区仍是会话；**再点一次切回助理列表**（这一屏里没有标题 / 返回 / 面板钮）。`⌘K` 里「负一屏」同一入口；移动端这一屏另有一枚返回与搜索 / 新建 |
| 顶栏按钮（Kit，C-29） | Secondary 档胶囊 / 圆形按钮观感正常 |
| composer 发送键（Kit Primary，C-33） | 强调色底的正圆 / 胶囊，与其它 Secondary 按钮可区分；四态（录音 / 发送 / 停止任务 / 语音）切换正常；任务在跑且输入框为空时显示「停止任务」，输入框上方没有单独的任务条 |
| 位置（ADR-0043 + ADR-0044 / P1.35） | 全新安装、没碰过设置开关：让助理问位置（「我在哪」「今天天气」）→ 它调 `location_current`，系统**直接弹定位授权框**（iOS「使用 App 时允许」，macOS 见下）；点「允许」→ 坐标出现在回复里（纬度 / 经度 / 精度米）。拒绝后再问 → 如实说权限被拒、App 内不再重弹，需去系统设置恢复。设置 → 连接器 → 位置显式**关闭**总开关再问 → 如实说没开启、不弹框、不编坐标。`kill` 掉 `pally serve` 后问位置 → 15s 内回「没等到宿主回话」。**macOS 注意**：TCC 认签名，`make-app.sh` 产出的 ad-hoc 包可能不弹授权框；用 Xcode 跑或签一个开发证书再验 |
| 三点气泡（C-127） | 给助理发一条普通消息：消息流尾部立刻出现助手侧灰底三点气泡，模型吐出第一个字时让位给真实气泡（两者不同时出现）；若这条消息派发了后台任务，则改由状态行（C-114）说「正在执行…」；`kill` 掉 `pally serve` 后气泡消失、不留残留 |
| 桥数据 | 任务页「本机任务」的条数与 `pally task list` 一致；新建任务后 ≤2s 内界面更新（壳 2s 一拍、先探 `sync/latest`，`shared/ui/src/bridge.tsx`） |
| 掉线提示 | 空闲 **不应**出现横幅（宿主每 2s 发 `heartbeat`）；`kill` 掉 `pally serve` → 8s 内出现横幅「未连接本机 pally——消息会排队，但任务无法执行。确认 `pally serve` 在跑。」（`shared/ui/src/components/BridgeBanner.tsx`，`bridgeStatus` 8s 无快照/心跳判 offline）；重启 CLI → 横幅自动消失（也可点「知道了」手动关掉） |
| 空态 | 用新 data dir 起 CLI（`PALLY_DATA_DIR=$(mktemp -d) ./target/debug/pally serve`）→ 各页面不空白、不崩。注意桌面壳只读 `~/.pally/ipc.json`（`apps/desktop/src/ipc.rs`，不认 `PALLY_DATA_DIR`），换 data dir 时先把该文件换成新实例写出的那份 |
| 监听面（LO-2） | `lsof -nP -iTCP -sTCP:LISTEN` 里 pally 相关条目只有 `127.0.0.1`，无 `0.0.0.0` / `*` |
| 文件权限（LO-3） | `stat -f '%Sp %N' ~/.pally/ipc.json ~/.pally/ipc.key ~/.pally/pally.db` → `0600`；目录 `0700` |
| 原生通知 | 制造一条 R2 待审批：通知横幅出现（标题含任务/动作，不含 prompt/回复正文）；点通知进原生审批面板；审批完成后徽标减少 |
| Dock / 托盘计数 | Dock 徽标与菜单栏 `P n` 一致 = 待审批 + `interrupted` 任务；清零后徽标消失、标题回 `P` |
| 关窗驻留 | 关闭主窗口 → App 未退出、菜单栏仍有 `P`；点「显示主窗口」或 Dock 图标恢复；托盘「退出 Pally」结束进程 |
| 单实例 | 从 Finder 再启动一次 `Pally.app` → 第二个实例不出现窗口，已有实例被激活 |
| 窗口记忆 | 调整窗口位置/尺寸 → 退出重启 → 恢复上次位置（`PallyMainWindow`） |
| 外链 | 首页邮件 / 日历 / 提醒事项卡片点击 → 系统 App 打开；`file:` / `javascript:` 不打开（宿主日志拒绝） |
| 更新接线 | 已取消（改走平台官方渠道，ADR-0028 已下线）；`fetch-sparkle.sh` 与 `updater.rs` 待清理移除 |
| 地图卡（原生 `PallyMap`） | 让助理出一张地图卡 → 出现**真 WKWebView** 地图：有 Leaflet 的缩放控件 / 滚轮缩放与惯性；旧 TSX 兜底只有拖动、没有缩放。前置：启动日志有 `能力探针已报名单 2 个：PallyMap, PallyDiagram` |
| 图表卡（原生 `Canvas` + 宿主 `PallyDiagram`） | 「用 Mermaid 画个登录流程图」→ 结果卡由 `kit-mermaid` + Canvas 画出流程（桌面 / dev host 同一套）；gantt / classDiagram 这类未覆盖图型在桌面由 `PallyDiagram` 渲染 SVG 图。故意写坏语法 → 显示源码，不是空白 |
| Craft 应用（菜单 `Craft`，P1.31 / ADR-0037） | 见 §1.1 |

**判过**：上表全部符合；**判不过**：任一处与期望不符（截图 + 复现步骤记录到 issue）。

### 1.1 Craft 应用（P1.31 / ADR-0037）— 打开本地网页

**前置**：`pally serve` 在跑；工作区里有一个 craft 应用（让助理写一个，或终端 `pally craft new music`）。
菜单「Craft」展开时应列出该应用。

| 项 | 期望 |
| --- | --- |
| 菜单清单 | 应用列在 `Craft` 子菜单里；CLI 停掉后展开 → 只有一行「（CLI 没在跑，或还没有 craft 应用）」，不卡菜单（宿主 2s 超时） |
| 打开 | 点应用名 → 宿主 WebView 载入该应用目录里的页面；主进程不重启 |
| 能力边界 | 页面访问回环地址 / 远程脚本 / 工作目录其他位置：一律被拒；页面里没有任何 CLI 凭据 |
| 受限桥 | `openExternal` 只开白名单 scheme（`file:` / `javascript:` 被拒并打 `[craft] 拒绝打开 …`）；`previewArtifact` 受同一套文件闸；退出后回到会话 |
| 数据面 | 页面拿不到任何 CLI 数据（没有桥、没有快照）；要给它数据必须先定受限读端点 |

> **代码现状**：当前构建仍是改造前的 TSX 形态（原地加载 ES module），上表按 ADR-0037 的网页形态写成，
> 实际验收要等改造落地；旧形态的检查项（`PallyBridge` 空组件、`craft_build` 编译失败文案）随改造删除。

**判过**：上表全部符合（视觉观感由人判：换应用后不闪白、不残留旧界面元素）。
**判不过**：任一不符（记录：`ls -la <work_dir>/craft/<id>/build`、启动日志、截图）。

---

## 2. macOS 原生高风险面板（复验清单）

**前置**：菜单「高风险 → 审批…（⇧⌘A）」与「密钥设置…（⌘,）」可见（`apps/desktop/src/main.rs`）。

| 操作 | 期望 |
| --- | --- |
| 菜单 → 审批 | 原生 `NSAlert` 逐条出现；无待审批时弹「没有待审批」的明确空态，不是空白窗 |
| 有待审批时 | 每条显示风险等级、`action`、`resource`、参数哈希前缀（截断到 24 字符）、剩余有效期 |
| 点「批准」 | CLI 侧 `pally approval list` 不再列出该条；任务恢复执行并到 `succeeded` |
| R3 待审批 | 弹窗追加原生安全输入（登录密码）采集二次认证；留空则 CLI 以 `second_factor_required` 拒绝、审批仍待批。注意 CLI 只校验**是否提供了**二次认证（`apps/cli/src/api/server.rs`），密码本身不由 CLI 验证 |
| 点「拒绝」 | 审批置 `denied`，任务转 `rejected`；不执行该动作 |
| 菜单 → 密钥设置 | 输入框为 `NSSecureTextField`（不回显）；保存后 `pally secret check` 显示「已配置（长度 N，不打印明文）」 |

**证据**：在 `pally audit <task_id>` 里应能按任务回溯到 `approval_decided` 事件。

---

## 3. 真机装包与吊销（P1.9）— 未验

**前置**：`nsh keygen/certify/publish/verify/revoke` 链路可用（`DEPLOYMENT.md` §9）；信任根写入设备侧 `Trust/trusted-roots.json`。

| 步骤 | 期望 |
| --- | --- |
| 把 `.nshpkg` 放进设备下载目录 → 启动 | 运行的是**下发包**（版本号与包一致） |
| `nsh revoke --root <root.secret> --key <release-key-id> --sequence 1 --out revocations.nshrevoke`，清单随包更新 → 重启 | 拒绝加载，回退内置模块，**不崩** |
| 回滚清单序列（用更低 sequence） | 被拒（离线吊销不回滚），仍回退内置模块 |

模拟器版已由 `apps/mobile/scripts/drill-signing.sh` 自动化（§0.6）；真机只多一步「装包到设备下载目录」，代码路径相同（macOS `apps/desktop/src/packages.rs`、iOS `apps/mobile/Pally/TrustedPackages.swift`）。

---

## 4. 真云部署与成本账单（P1.7）

部署链路（§4.1）本身可跑通；**未验**的只有 §4.2 的账单。

### 4.1 部署（换账号或重建时照抄）

**前置**：Cloudflare 账号与 `wrangler`；本机 `~/.pally/ipc.key` 已存在（由 CLI 首次启动生成，先跑一次 `pally` 或 `pally serve`）。

```bash
cd apps/server && bun install

# 1) 建 D1 库，把返回的 database_id 回填到 apps/server/wrangler.toml
bunx wrangler d1 create pally-control

# 2) 远程建表
bunx wrangler d1 execute pally-control --remote --file=schema.sql

# 3) 数据面验票密钥 = 签发 agent 票据的 CLI 实例密钥；多实例用 TICKET_SECRETS（逗号分隔）
bunx wrangler secret put TICKET_SECRET < ~/.pally/ipc.key

# 4) 发布（打印 https://pally-server.<account>.workers.dev）
bunx wrangler deploy

# 5) 壳侧：pally serve --relay <url> 会把 relay 字段自动写进 ipc.json；iOS「连接」页可手填同三项
```

### 4.2 成本账单（未验）

**前置**：真实 provider Key 与真实用量，跑满一个计费周期（≥30 天）；同期 Cloudflare 侧可导出 Worker / D1 / DO 用量。

```bash
pally usage --days 30 > usage.json
pally cost model --days 30                   # 与 Cloudflare 账单对照，写回 COST-MODEL §4
```

**判定**：`docs/COST-MODEL.md` §4 的三项缺口（provider 账单 / 真云计费 / 托管开销）至少两项有据，才能把定价从「假设」改为「有依据」（NFR-COST-1）。

---

## 5. NAT 打洞可行性（P3.3）— 未验

**前置**：真云 Relay（§4.1）+ 至少两个不同网络（例如公司 Wi-Fi 与手机热点）。

```bash
pally relay probe --samples 20      # 分别在两个网络各跑一次
pally relay nat --json              # 同一台机器在每个网络各跑一次：NAT 映射分类（EIM / 对称型）
```

**NAT 分类怎么读**（`relay nat` 只测映射行为，过滤行为未测——公共 STUN 不支持 RFC 5780）：

| 判定 | 含义 | 对 P3.3 的结论 |
| --- | --- | --- |
| 无 NAT | 出口地址即公网地址 | 直连无障碍 |
| 端点无关映射（EIM，锥形） | 对不同目的地给同一个公网 `ip:port` | 两端互相打洞有戏，再做互连实验给成功率 |
| 地址 / 端口相关映射（对称型） | 对不同目的地给不同端口 | 直连打洞基本只能靠端口预测，按走 Relay 规划 |
| 无法判定 | 应答的目的地址不足两个 | 换 `--server` 或查 UDP 出站 |

**代理 TUN 陷阱（必读）**：机器开着代理软件的 TUN / fake-IP 模式时，默认路由经 `utun`（198.18.0.1）、系统解析器返回 198.18.x.x 假地址——按默认路由跑 `relay nat` 测到的是**代理隧道**的 NAT，不是物理网络的（`relay nat` 会在出口落 198.18/15 时打 ⚠）。测物理网络：

```bash
# 1) 用真实解析器拿 STUN 真实 IP（系统解析器此时不可信）
for h in stun.miwifi.com stun.chat.bilibili.com stun.cloudflare.com; do dig @223.5.5.5 +short $h A | head -1; done
# 2) 绑物理网卡（ifconfig 看名字，如 en0），服务器用真实 IP
pally relay nat --interface en0 --server <ip1>:3478 --server <ip2>:3478 --server <ip3>:3478 --json
```

**一条命令采点**：`apps/cli/scripts/nat-datapoint.sh [网卡]`——不带参数按默认路由（代理 TUN 会被标出），带 `en0` 之类物理网卡名则自动经 223.5.5.5 取真实 IP、绑网卡探测；输出 IP 脱敏的摘要与一行可直接贴进本节 / `ROADMAP.md` P3.3 的记录。

`relay probe` 的隧道延迟同样受此影响（出站走默认路由）；要量物理路径的 Relay 延迟，先关掉代理 TUN 再跑。

**判定**：记录每个网络的 P50/P95 与隧道附加延迟，以及 NAT 分类；若直连成立，需给出「省下的中转延迟」与「打洞成功率」（两端都是 EIM 才值得做互连实验）。**本地数字不可外推**（`COST-MODEL.md` §3 同一纪律）。

---

## 6. IM 钉钉 / 微信（P1.33）— 未验

前置：桌面壳重新 `cargo build`（本次改了 CLI `im/*` 与通讯页模块）；手机钉钉可登录。

| 项 | 操作 | 判据 |
| --- | --- | --- |
| 钉钉扫码一键创建 | 通讯页 → 选「钉钉」→「扫码创建钉钉应用」→ 手机钉钉扫码并确认 | 弹窗二维码出现；授权页可能显示 openClaw 品牌（钉钉侧限制，记录但不判不过）；确认后弹窗自动关闭、列表进入已连接态、`~/.pally/im.json` 出现 `providers.dingtalk`、系统提示「钉钉 IM 已连接」 |
| Stream 收消息 | 在钉钉里给机器人发一条消息（群聊需 @机器人） | 通讯页会话列表几秒内出现该会话（标注「来自已收消息」）；点开线程能看到消息 |
| 发送 | 在线程里回复一条 | 钉钉里收到回复（单聊 / 群聊都验）；发送失败时错误如实显示 |
| 断开 / 重连 | 点「断开钉钉」→ 重新手填 AppKey/Secret 连接 | 断开后会话清空、CLI 日志无 Stream 重连；重连后发消息能再收到 |
| 飞书回归 | 已连接飞书的环境：飞书列表 / 线程 / 发送各来一遍 | 行为与改造前一致（`im.json` v0 旧文件被迁移为 `providers.feishu`，连接不丢） |
| 微信扫码连接 | 通讯页卡片点「连接」→ 手机微信扫弹窗二维码并确认（首码过期会自动换码，最多 3 次；若弹「输入手机微信上显示的数字」则在输入框回填后提交） | 弹窗自动关闭、卡片进入「已连接 · <bot id>」；微信里出现「微信 ClawBot」联系人；`~/.pally/im.json` 出现 `providers.wechat` |
| 微信收发 | 在微信里给「微信 ClawBot」发一条消息 | 通讯页会话列表出现「微信用户」会话（仅私信，无群聊）；点开线程能看到消息；回复一条，微信里收到（发送缺 `context_token` 时 CLI 日志有 warn，服务端拒绝则错误如实显示） |
| 微信限制口径 | 把官方限制当预期核对 | 仅私信（拉群不可行属预期）；下行走 24h 窗口；协议不含昵称，会话固定显示「微信用户」；图片 / 语音 / 文件入站显示占位文案（本轮媒体不做） |
| Telegram 连接 | 通讯页选「Telegram」→ @BotFather 拿 Bot Token 粘贴连接 | 连接成功后卡片显示 `已连接 · @<bot username>`（身份由 getMe 解析，无需填 id）；填错 token 时错误如实显示且不落库 |
| Telegram 绑定与自动回复 | 卡片点「绑定当前助理」→ 手机 Telegram 给 bot 私聊发一条消息 | 助理在 app 会话 feed 里收到并回复，回复自动回到 Telegram 私聊；灵动岛胶囊与侧栏该助理头像亮「T」徽 |
| Telegram 群聊语义 | 把 bot 拉进群：普通消息发一条、@bot 发一条 | 普通（未 @）消息只进面板缓存、不触发回复；@bot 的消息触发自动回复并回群 |
| Slack 连接 | 建 App：开 Socket Mode（拿 xapp- token）+ Event Subscriptions（message.im / app_mention）→ 通讯页选「Slack」填两个 token 连接 | 连接成功后卡片显示 `已连接 · <team id>`；只填一个 token 时错误如实提示 |
| Slack 绑定与自动回复 | 卡片点「绑定当前助理」→ Slack 里给 bot 发一条 DM、再在频道里 @ 它 | DM 与频道 @ 都触发自动回复并回到 Slack；频道普通消息不触发；岛 / 侧栏亮「S」徽 |
| WhatsApp 口径 | 通讯页查看 WhatsApp 相关文案 | 如实标注「暂未接入：官方 API 是 webhook 推送、需要公网入口，本地 CLI 接不了」，无假连接按钮（ADR-0042） |

## 7. 结果回填

| 项 | 命令 | 判据 | 结论 | 证据放哪 |
| --- | --- | --- | --- | --- |
| macOS 窗口观感（§1） | 见 §1 命令与判定表 | 表内每行符合 | 通过 / 不通过 | `MATRIX.md` §1 对应行；截图入 issue |
| macOS 原生面板（§2） | 见 §2 表格 | 表内每行符合，且 `pally audit` 有 `approval_decided` | 通过 / 不通过 | `MATRIX.md` §1「原生高风险界面」行 |
| 真机装包与吊销（§3） | 见 §3 表格 | 三行全符合 | 通过 / 不通过 | `MATRIX.md` §1「签名包验签 + 离线吊销」行 |
| 成本账单（§4.2） | `pally usage` / `pally cost model` + 账单导出 | `COST-MODEL.md` §4 三项缺口 ≥2 项有据 | 通过 / 不通过 | `COST-MODEL.md` §4；`ROADMAP.md` P1.7 |
| 第二网络 NAT（§5） | `pally relay nat --json` / `nat-datapoint.sh` | 每个网络都有 NAT 分类；直连成立需附成功率 | 通过 / 不通过 | `ROADMAP.md` P3.3；`COST-MODEL.md` §3 |
| Managed 灰度（P1.8 余项） | 形态定案后按 `DEPLOYMENT.md` §5 部署 | 托管实例可注册设备、换票、经 Relay 建任务 | 通过 / 不通过 | `ROADMAP.md` P1.8 |

回填规则：

- 通过：把 `MATRIX.md` 对应行的「未验」改为「通过」，附环境与证据链接；不写执行过程。
- 不通过：开 issue，附截图/命令输出，并在 `ROADMAP.md` 对应交付物写「已知缺陷」。
- 新增自动化后：同步本手册 §0 与 `TESTING.md` §2.1 / §4.2，并把该项从「未验项一览」移出。
