# ACCEPTANCE-RUNBOOK — 剩余人工验收的执行手册

| 字段 | 值 |
| --- | --- |
| 文档编号 | PALLY-ACCEPTANCE-RUNBOOK |
| 文档版本 | v0.1.5-draft |
| 状态 | 草案（执行手册，不是需求） |
| 日期 | 2026-11-02 |
| 上游依据 | `ROADMAP.md` P0.9–P0.16 / P1.6 / P1.9、`MATRIX.md` |
| 下游文档 | — |

> **本文职责**：把「留人工」的项写成**可执行、可判定**的步骤。
> 每项给出：前置、命令、**看什么**、判过/判不过的标准、证据放哪。
> 不是需求文档，不定义新能力；与 `MATRIX.md` 冲突时以 `MATRIX.md` 为准。

---

## 0. 自动化部分（先跑，避免人工重复劳动）

```bash
# 1. 全量静态与单元/集成/契约测试
cargo fmt --all --check && cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace            # CLI 单测 + 集成 + 契约 + desktop
cd shared/ui && nsh check App.tsx && nsh test tests/ui.test.tsx

# 2. iOS 模拟器（渲染 + 原生入口 + 面板内容 + 任务页 + 详情 + 设置 + 画廊 + 新建 bot）
cd apps/mobile && xcodebuild -project Pally.xcodeproj -scheme Pally \
  -sdk iphonesimulator -destination 'platform=iOS Simulator,name=iPhone 17' \
  -derivedDataPath build/DD test

# 3. 桌面壳「是否真的在驱动桥」（无可见窗口也能跑）
apps/desktop/scripts/observe-bridge.sh --assert 16

# 4. 签名下发 → 验签加载 → 吊销拒绝（模拟器）
apps/mobile/scripts/drill-signing.sh
```

以上四项**全绿才进入人工验收**。任何一项红，先修，不要靠肉眼掩盖。

---

## 1. macOS 窗口观感（P0.9–P0.16）

> **已于 2026-11-02 人工执行并通过**。以下步骤保留为复验 / NSH 升级后的再验收清单。
> 注意：顶栏按钮与发送键自 2026-10-27 起是 Kit 组件（P0.14 / P0.16 已被 `COMPAT.md` C-29 / C-33 覆盖），判定按**现行 Kit 视觉**，不再按原生玻璃。

**前置**：`cargo build` 完成；`./target/debug/pally serve` 在跑；`~/.pally/ipc.json` 存在。

```bash
./target/debug/pally serve &
./target/debug/pally-desktop
```

**看什么**（逐条判定）：

| 项 | 期望 |
| --- | --- |
| 启动 | 出现窗口、无崩溃；首屏是 Home（或引导页，取决于是不是首次运行） |
| 顶栏按钮（Kit，C-29） | Secondary 档胶囊 / 圆形按钮观感正常；侧栏主页选中态 `ToggleButton` 有 accent-soft 选中底 |
| composer 发送键（Kit Primary，C-33） | 强调色底的正圆 / 胶囊，与其它 Secondary 按钮可区分；三态（录音 / 发送 / 语音）切换正常 |
| 桥数据 | Home 的计数与 `pally task list` 一致；新建任务后 ≤2s 内界面更新（无需重启） |
| 掉线提示 | `kill` 掉 `pally serve` → 8s 内出现「未连接本机 pally」横幅；重启 CLI → 横幅自动消失 |
| 空态 | 在新 data dir 启动（`PALLY_DATA_DIR=$(mktemp -d)`）→ 各页面不空白、不崩 |

**判过**：上表全部符合；**判不过**：任一处与期望不符（截图 + 复现步骤记录到 issue）。

---

## 2. macOS 原生高风险面板（P0.11）

> **已于 2026-11-02 人工执行并通过**（审批 / R3 二次认证 / 密钥设置）。以下保留为复验清单。

**前置**：菜单「审批…/密钥设置…」可见。

| 操作 | 期望 |
| --- | --- |
| 菜单 → 审批 | 原生 `NSAlert` 列表出现；列表为空时是明确的空态，不是空白窗 |
| 有 R2 待审批时 | 条目显示 `[R2] 动作`、资源、参数哈希前缀、剩余时间 |
| 点「批准」 | CLI 侧 `pally approval list` 状态变 `approved`；任务继续执行并到 `succeeded` |
| R3 待审批 | 弹出**系统密码/触控 ID** 二次认证；取消则不放行、也不消耗审批 |
| 菜单 → 密钥设置 | 输入框为安全输入；保存后 `pally secret check` 显示已配置（或如实显示后端） |

**证据**：在 `pally audit` 里应能按任务回溯到 `approval_decided` 事件。

---

## 3. 真机装包与吊销（P1.9）

**前置**：`nsh keygen/certify/publish` 链路可用；信任根写入设备侧 `Trust/trusted-roots.json`。

| 步骤 | 期望 |
| --- | --- |
| 把 `.nshpkg` 放进设备下载目录 → 启动 | 运行的是**下发包**（版本号与包一致） |
| `nsh revoke --key <release> --sequence 1`，清单随包更新 → 重启 | 拒绝加载，回退内置模块，**不崩** |
| 回滚清单序列（用更低 sequence） | 被拒（离线吊销不回滚），仍回退内置模块 |

模拟器版已在 `apps/mobile/scripts/drill-signing.sh` 自动化；真机只多一步「装包到设备下载目录」。

---

## 4. 真云（P1.1 / P1.2 / P1.8）与成本（P1.7）

**已于 2026-11-02 在真实账号执行**（经人工授权）：D1 `pally-control` 创建 + 建表、
`TICKET_SECRET` 上传、`wrangler deploy` → `https://pally-server.2694674113.workers.dev`；
控制面链路与数据面隧道远程全过，数字见 `DEPLOYMENT.md` §5.2。下面的命令保留为
再次部署 / 换账号时的步骤：

```bash
# 控制面 + 数据面
wrangler d1 create pally-control            # 记下 database_id 写进 wrangler.toml
# 数据面靠它验票：必须是**签发方**（CLI）的实例密钥；多实例用 TICKET_SECRETS（逗号分隔）
wrangler secret put TICKET_SECRET < ~/.pally/ipc.key
wrangler deploy                              # 记下 *.workers.dev 域名
# 壳侧：`pally serve --relay …` 会自动把 relay 字段写进 ipc.json（2026-11-02 起）；iOS「连接」页可手填同三项

# 成本基线（需要跑满一个计费周期）
pally usage --days 30 > usage.json
pally cost model                              # 与 Cloudflare 账单对照，写回 COST-MODEL §4
```

**判定**：`docs/COST-MODEL.md` §4 的三项缺口（provider 账单 / 真云计费 / 托管开销）至少两项有据，才能把定价从「假设」改为「有依据」。

---

## 5. NAT 打洞可行性（P3.3）

**前置**：真云 Relay + 至少两个不同网络（例如公司 Wi-Fi 与手机热点）。
**第一个数据点已有**（2026-11-02，本机当前网络）：隧道往返 P50 769 ms / P95 935 ms
（`DEPLOYMENT.md` §5.2）。第二个网络与打洞成功率仍待人工。

```bash
pally relay probe --samples 20      # 分别在家宽/移动网络各跑一次
pally relay nat --json              # 同一台机器在每个网络各跑一次：NAT 映射分类（EIM / 对称型）
```

**NAT 分类怎么读**（`relay nat` 只测映射行为，过滤行为未测——公共 STUN 不支持 RFC 5780）：

| 判定 | 含义 | 对 P3.3 的结论 |
| --- | --- | --- |
| 无 NAT | 出口地址即公网地址 | 直连无障碍 |
| 端点无关映射（EIM，锥形） | 对不同目的地给同一个公网 `ip:port` | 两端互相打洞有戏，再做互连实验给成功率 |
| 地址 / 端口相关映射（对称型） | 对不同目的地给不同端口 | 直连打洞基本只能靠端口预测，按走 Relay 规划 |
| 无法判定 | 应答的目的地址不足两个 | 换 `--server` 或查 UDP 出站 |

**第一个网络的 NAT 数据点**（2026-11-02，小米路由器 LAN，`--interface en0` + 真实 IP）：**锥形**（EIM）——两次运行 5/5 与 4/5 应答，所有目的地映射到同一公网端口（端口不保持、按序递增）；境内 STUN 30–40 ms、Cloudflare 约 190 ms、Google 约 220–290 ms。P2P 打洞有戏。**同机按默认路由测得的「对称型 / Google 0.9 s」是代理 TUN 隧道的特征，已作废**（见下「代理 TUN 陷阱」）。

**代理 TUN 陷阱（必读）**：机器开着代理软件的 TUN / fake-IP 模式时，默认路由经 `utun`（198.18.0.1）、系统解析器返回 198.18.x.x 假地址——按默认路由跑 `relay nat` 测到的是**代理隧道**的 NAT，不是物理网络的（`relay nat` 会在出口落 198.18/15 时打 ⚠）。测物理网络：

```bash
# 1) 用真实解析器拿 STUN 真实 IP（系统解析器此时不可信）
for h in stun.miwifi.com stun.chat.bilibili.com stun.cloudflare.com; do dig @223.5.5.5 +short $h A | head -1; done
# 2) 绑物理网卡（ifconfig 看名字，如 en0），服务器用真实 IP
pally relay nat --interface en0 --server <ip1>:3478 --server <ip2>:3478 --server <ip3>:3478 --json
```

**一条命令采点**：`apps/cli/scripts/nat-datapoint.sh [网卡]`——不带参数按默认路由（代理 TUN 会被标出），带 `en0` 之类物理网卡名则自动经 223.5.5.5 取真实 IP、绑网卡探测；输出 IP 脱敏的摘要与一行可直接贴进本节 / ROADMAP P3.3 的记录。换到第二个网络后各跑一次即可。

`relay probe` 的隧道延迟同样受此影响（出站走默认路由）；要量物理路径的 Relay 延迟，先关掉代理 TUN 再跑。

**判定**：记录 P50/P95 与隧道附加延迟，以及每个网络的 NAT 分类；若直连成立，需给出「省下的中转延迟」与「打洞成功率」（两端都是 EIM 才值得做互连实验）。**本地数字不可外推**（`COST-MODEL.md` §3 同一纪律）。

---

## 6. 结果回填

- 通过项：把 `MATRIX.md` 对应行的「待人工」改为「通过（日期 + 环境）」。
- 不通过：开 issue，附截图/命令输出，并在 `ROADMAP.md` 对应交付物写「已知缺陷」。
- 新增自动化后：同步本手册 §0 与 `TESTING.md`。

---

## 变更记录

| 版本 | 日期 | 变更 |
| --- | --- | --- |
| v0.1.0-draft | 2026-11-02 | 初稿：自动化前置、macOS 观感、原生面板、真机装包吊销、真云与成本、NAT 探测的执行步骤与判定标准 |
| v0.1.1-draft | 2026-11-02 | §4 真云步骤已按人工授权执行并记录结果指向；壳侧 relay 字段改为自动写入；§5 记录第一个真实网络延迟数据点 |
| v0.1.2-draft | 2026-11-02 | §1 / §2 已于当日人工执行并通过（P0.9–P0.13 收口，`ROADMAP.md` v1.40）；§1 顶栏 / 发送键判定行按现行 Kit 视觉改写（P0.14 / P0.16 已被 C-29 / C-33 覆盖，原「系统液态玻璃 / prominent 玻璃」期望已失效）。余项：§3 真机装包吊销（P1.9）、§4 成本账单（P1.7）、§5 第二网络（P3.3） |
| v0.1.3-draft | 2026-11-02 | §5 补 `pally relay nat`（NAT 映射分类）命令、判读表与第一个数据点（本机当前网络：对称型）；判定项加入「每个网络的 NAT 分类」 |
| v0.1.4-draft | 2026-11-02 | §5 数据点更正：物理网络为锥形（`--interface en0` + 真实 IP 实测），按默认路由测得的对称型是代理 TUN 隧道特征、作废；补「代理 TUN 陷阱」操作步骤（真实解析器取 IP + 绑物理网卡） |
| v0.1.5-draft | 2026-11-02 | §5 补一条命令采点脚本 `apps/cli/scripts/nat-datapoint.sh`（默认路由 / 绑网卡两种路径本机均实跑通过） |