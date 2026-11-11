# ADR-0029：浏览器自动化走 agent-browser，观察面与画中画由宿主承担

| 字段 | 值 |
| --- | --- |
| 编号 | ADR-0029 |
| 状态 | 已采纳（铁律 7 的宿主原生例外清单再加一类：画中画浮窗只渲染 CLI 落盘的帧文件，无 webview、无模块交互；浏览器操作的策略面完全沿用 MCP 现状，不新增也不放松） |
| 关联 | ADR-0012（MCP 外挂工具进 Registry 走同一套策略/审批/审计）、ADR-0018 / ADR-0019（宿主原生窗口先例与闸门范式）、ADR-0026（宿主原生组件的第二类先例）；`apps/cli/src/browser.rs`、`apps/cli/src/api/server.rs`（`/v1/browser/*`）、`apps/desktop/src/pip.rs`、`apps/desktop/src/bridge.rs`、`shared/ui/src/bridge.tsx`、`shared/ui/src/components/SidePanelTabs.tsx`、`shared/ui/src/components/Settings.tsx`；`shared/ui/COMPAT.md` C-62 / C-129 |

## 背景

任务执行中涉及浏览器操作时，用户看不到助理在浏览器里做什么。选型 [vercel-labs/agent-browser](https://github.com/vercel-labs/agent-browser)：Rust CLI + 守护进程走 CDP，多会话（`--session` / `AGENT_BROWSER_SESSION`），每个会话自带 WS 截屏流（base64 JPEG，`maxFps` 可控），官方 stdio MCP server（`agent-browser mcp`）。自研浏览器自动化（Playwright 封装、自管 CDP）工程面远大于收益，违反生态复用优先（铁律 10）。

## 决策

### D1 浏览器操作 = agent-browser 的 MCP server（零自研）

用户在设置 → MCP 里一键写入（`McpSection` 的浏览器启用块，读 `GET /v1/browser/status` 判断装没装）：

```json
{ "command": "agent-browser", "args": ["mcp"], "env": { "AGENT_BROWSER_SESSION": "pally" } }
```

工具以 `mcp__agent_browser__*` 进 Registry：与一切 MCP 工具同纪律——`mcp.call` **R2 逐次审批**（`policy::BASE_RULES`，不新增不放松）、幂等键、`tool_started/finished` 审计；模型经 `guarded_toolset` 自动拿到工具定义。agent-browser 官方 skill（`agent-browser skills get core`）放进 `~/.agents/skills` 即被现有目录技能机制注入 prompt（纯提示词，不授予工具）。MCP 工具集 OnceLock 进程内一次加载：写完配置要重启 `pally serve`。

### D2 观察面只观察：会话发现 + 帧落盘（`apps/cli/src/browser.rs`）

serve 启动挂观察任务：`session list` 枚举会话（不限 Pally 自己的会话）→ 逐会话 `stream status --json` 拿 WS 端口 → 连 `ws://127.0.0.1:<port>/?maxFps=2` → 帧 base64 解码后**原子写** `<data_dir>/browser-frames/<session>-<seq>.jpg`（每会话只留最新 3 张）。未安装 agent-browser 一切静默为空。注册表暴露为 `GET /v1/browser/sessions`（路径 + 序号元数据，**帧字节不过 API**）；`GET /v1/browser/status` 给设置页。帧是网页画面、可能含敏感页面：只落本机 data_dir，不进日志与审计正文（NFR-PRIV-1）。

### D3 面板画面 = 真帧进 `<Image>`，桥上只有元数据

NSH 平台 `<Image>` 支持绝对文件路径（nsh-core `image/loader.rs::resolve`），新文件名天然破缓存。宿主 1s 轮询 `/v1/browser/sessions`、变化才 emit `browserSessions`（小 JSON）；「本机」页 `AgentScreen` 的 `src` 接最新帧路径（优先 `pally` 会话），无会话回落 kit 组件的 FauxWindow 空态。不做降质帧过桥——那条路每帧 80–160 KB 打 QuickJS，收益为零。

### D4 画中画 = 宿主 NSWindow + NSImageView（`apps/desktop/src/pip.rs`）

面板开着且停在本机页 → 屏幕卡已可见，模块发空意图（全收起）；面板关着 / 展开被挤掉 / 停在资源页 → 发「想要的会话」全量意图（`browserPip {sessions}`），宿主 diff 现开浮窗逐个建/关。窗 = `Titled|Closable` + `NSFloatingWindowLevel` 置浮 + NSImageView 等比缩放（只缩不放）；每窗一个后台线程 1s 轮询会话表，`frame_rev` 变了才读帧文件、把**字节** dispatch 回主线程换图（`PIPS` 是主线程 thread_local，后台线程不碰窗对象）。会话消失 → 窗自动关；用户点关闭钮 → emit `browserPipClosed {name}`，模块记「手动关」不再自动弹（面板重新可见或会话重现即清账）。多会话 = 多窗。

### D5 边界（与铁律对齐）

- 模块不获得 `webview`、不接触 loopback、`host-capabilities.json` 不变（`grant_tests` 依旧全绿）；画中画窗无任何输入通道（不能点进浏览器）。
- 画中画的「何时弹」是**显示意图**（模块按自己可见性算），业务判定仍全在 CLI；宿主只做它擅长的开窗与渲染。
- 帧文件经 API 暴露的是本机绝对路径——与 deliverables 的 path 同一先例；消费方（面板 / 浮窗）本来就在本机。
- iOS：`browserPip` / `browserSessions` 已透传，画中画以应用内原生浮层呈现（不是系统 AVPictureInPicture）；帧图仍来自 CLI 落盘路径，模块不获 `webview` 能力。

## 后果

- 面板屏幕卡从 mock（FauxWindow）升级为可选真画面；「教它一个任务」录制接 CLI 的 `/v1/teach/start` / `stop`：只记起点，停止时把录制窗口内 `tool_started` 事件的工具名归纳成技能草稿，用户确认后经 `skills.save` 落盘，不自动建任务、不授予工具。
- 观察面常驻一个轻轮询（有会话 1s、空转 3s）+ 每会话一条 WS 连接；未装 agent-browser 时成本为一个每 2s 失败一次的子进程探测。
- `mcp.json` 的 agent-browser 配置与 CLI 重启耦合（D1）；设置文案已写明。
