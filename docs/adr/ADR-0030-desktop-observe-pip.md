# ADR-0030：桌面自动化走 agent-desktop，观察面与画中画复用 ADR-0029 管道

| 字段 | 值 |
| --- | --- |
| 编号 | ADR-0030 |
| 状态 | 已采纳（扩展 ADR-0029 的观察面/画中画管道到第二个来源；决策只写差异，管道与闸门口径完全沿用） |
| 关联 | ADR-0029（browser 观察面 + 画中画管道）、ADR-0012（MCP 外挂工具）；`apps/cli/src/desktop.rs`、`apps/cli/src/mcp/mod.rs`（`note_call` 钩子）、`apps/cli/src/api/server.rs`（`/v1/desktop/*`）、`apps/desktop/src/bridge.rs`（双源合并）、`shared/ui/src/components/SidePanelTabs.tsx`、`shared/ui/src/components/Settings.tsx`；`shared/ui/COMPAT.md` C-106 |

## 背景

继 agent-browser 之后，人工要求「桌面软件也一样」：接入 [vercel-labs/agent-desktop](https://github.com/vercel-labs/agent-desktop)——Rust + C 库的 computer-use CLI，走 macOS 无障碍树（AX）操作原生桌面 app（不动物理鼠标；物理输入合成要显式 `--headed`），自带 stdio MCP server（`agent-desktop mcp`，约 60 个命令 → 工具名 `desktop_*`）。与 agent-browser 的两处结构差异：**无截屏流**（画面 = 逐次 `screenshot` 命令，要 macOS 屏幕录制权限；AX 操作本身要辅助功能权限）；**目标模型**是每条命令带 `--app <名称/bundle-id/PID>`（缺省 = 前台 app），会话只是磁盘命名空间。外部事实的置信度与出处见仓库外文档 agent-browser.dev/desktop；`screenshot` 的确切输出形态（PNG 落盘 vs base64）实现时以实测为准。

## 决策

### D1 操作面 = agent-desktop 的 MCP server（零自研，同 ADR-0029 D1）

设置 → MCP 的「桌面」块一键写入：`{command: "agent-desktop", args: ["mcp"], env: {AGENT_DESKTOP_SESSION: "pally"}}`。工具 `mcp__agent_desktop__*` 走 `mcp.call` **R2 现状闸门**——桌面 computer-use 直接动用户真实 app，逐次审批恰好合适，不放松。块内诚实显示两个 macOS 权限状态（辅助功能 / 屏幕录制，来自 `GET /v1/desktop/status`；解析不到 = null 未知）与安装指引。重启 serve 生效（OnceLock，同款文案）。

### D2 目标提取在 MCP 客户层瞬时通报（不查审计）

`tool_started` 审计只存 `params_hash`（NFR-PRIV-1），**不能**从审计事件提取目标。改在 `McpTool::run`（`src/mcp/mod.rs`）调用前钩一个 [`crate::desktop::note_call`]：agent-desktop 的调用把原始参数（`app` / `window_id`）瞬时写进观察面的内存注册表——只存本进程内存，不落盘。活跃窗口 = 最近 120s 内有过该前缀调用；目标缺省回落前台（screenshot 不带 `--app`）。

### D3 画面 = 每 2s 一条 screenshot 命令（无流的替代）

观察面（`apps/cli/src/desktop.rs`，镜像 `browser.rs`）对新鲜目标 spawn `agent-desktop screenshot [--app X] <tmp>`，成功后原子换名到 `<data_dir>/desktop-frames/<app>-<seq>.jpg`（每目标留 3 张；换名即破消费方缓存）。注册表形状与 browser 完全一致（复用 `BrowserSessionView`），端点 `GET /v1/desktop/sessions` + `GET /v1/desktop/status`。截图是进程 spawn（每帧一次），2s 一拍——1s 太密。

### D4 管道复用：宿主合并双源，模块零改动

宿主 `spawn_browser_poll` 改为拉 `/v1/browser/sessions` + `/v1/desktop/sessions` **合并**（桌面源失败不影响浏览器源），按 `updated_at` 降序后 emit 同一个 `browserSessions` 事件。模块（面板屏幕卡 `src`、画中画意图 effect、PiP 关闭记账）与 `pip.rs` **零改动**——浮窗按会话名工作，桌面目标名即会话名，多目标 = 多窗。`preferredBrowserSession` 从「优先 pally 会话」改为「最近活跃」（合并列表第一条）。

### D5 边界

- 模块能力面不变（无 webview、无 loopback、`host-capabilities.json` 不动）；画中画窗无输入通道（与 ADR-0029 同款红线）。
- AX / 屏幕录制权限属于 agent-desktop 与 macOS 的要求：CLI 只**诚实探测呈现**（`status --json` 宽松解析；解析不到 = null），不代办授权。
- v1 简化：同时只截「最近活跃目标」一个桌面画面（agent 在多 app 间切换时帧跟着走）；多目标并发截屏留到有真实需求时再做。
- iOS 的 `browserSessions` 事件合并桌面观察面会话（与桌面桥同形）。

## 后果

- 设置 → MCP 出现「桌面」块；`mcp.json` 里 agent-desktop 与 agent-browser 并列，重启 serve 后各自工具集生效。
- 观察面空转成本：每 2s 一次失败子进程探测（未装时）；有目标时每 2s 一条 screenshot 子进程（比浏览器常驻流重，可接受）。
