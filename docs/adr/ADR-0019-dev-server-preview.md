# ADR-0019：本地 dev server 预览：回环 URL 预览通道

| 字段 | 值 |
| --- | --- |
| 编号 | ADR-0019 |
| 状态 | 已采纳（修正 ADR-0018 D4 的「预览页不得访问 loopback」约束与备选表中「Node / Vite 起本地预览服务」的否决；ADR-0018 其余结论继续有效） |
| 关联 | ADR-0018（宿主侧产物预览）、ADR-0002（CLI 边界）、ADR-0003（NSH 跨端 UI）、ADR-0012（外部进程口径）；`PRD.md` §3.2；`ARCHITECTURE.md` §2.1、§7；`API_SPEC.md` §4、§6.3.10、§9.2；`PERMISSIONS.md` §8.3；`TESTING.md` §2.1、§2.3；`MATRIX.md` §1、§2；`shared/ui/COMPAT.md` C-80 |

## 背景

ADR-0018 的产物预览只认 `work_dir` 内的 `.html` / `.htm` 文件：任务产物必须已经是可直接打开的页面。实际任务越来越多产出 React / Vite 之类的**源码目录**——它不是可直接打开的页面（需要转译与打包），因此被挡在预览之外；当时的口径是「模型要产出可直接打开的构建产物（或单文件 HTML）」。

把「源码目录也能预览」做成现实有两条路：先构建成静态产物再走文件预览，或让宿主直接打开 agent 起的本地 dev server。本 ADR 记录后者的边界；前者仍是允许的交付形态。

## 决策

### D1 桥命令扩展为文件 / URL 二选一

`previewArtifact` 参数为 `{ path }`（文件，ADR-0018 的四道闸不变）或 `{ url }`（回环 URL，本 ADR）。
二者互斥；模块仍然不校验、不读文件、不发网络请求——只发意图。

### D2 URL 闸门（宿主侧，两端同构）

| # | 校验 | 拒绝后的效果 |
| --- | --- | --- |
| 1 | 可解析的 URL，scheme 恰为 `http`（不收 `https` / `file:` / 自定义 scheme） | 只记宿主日志，模块无 UI 反馈 |
| 2 | host 恰为字面回环地址 `127.0.0.1` 或 `[::1]` | 同上 |
| 3 | 显式端口，1–65535 | 同上 |
| 4 | 无 userinfo（`user:pass@`） | 同上 |

第 2 条刻意只收**字面地址**：`localhost` 等主机名的解析结果不受宿主控制，`0.0.0.0` / 局域网地址 / 域名一律拒绝。

### D3 载入与导航

- URL 模式用 `load(NSURLRequest)` 载入，不授予任何目录读权限（与文件模式的 `loadFileURL:allowingReadAccessToURL:` 分开）。
- `WKNavigationDelegate` 只放行 **scheme + host + 端口与目标 origin 完全一致**的导航；其余（`file:`、`https`、其它回环端口、`about:`、`data:`）一律取消；新窗口仍返回 `nil`。
- 预览页的 JS 是 dev server 自己的页面内容：跑在 WKWebView 独立进程与数据存储里，**没有** `x-pally-token`、读不到 `<data_dir>/ipc.json`；宿主不注入任何凭据。

### D4 CLI 侧：dev server URL 随交付文件一起列出

- `GET /v1/deliverables` 响应增加 `dev_servers`（契约 v1 加法）：只收**任务最终回复里出现**、且满足 D2 的 URL；`limit` 与文件列表同口径。格式由 CLI 判定，UI 只展示与转发。
- `AGENT_RULES` 明确 Web 项目的交付约定：单文件 HTML / 相对 base 的构建产物入口 `.html`，或后台启动 dev server（显式 `127.0.0.1` 与端口）并把完整 URL 写进最终回复；不要把只有源码的目录当交付物。

### D5 进程所有权与生命周期

dev server 是 agent 经 bash 工具启动的**独立进程**，不由 CLI 托管、也不由宿主托管；与用户自己起的本地进程同一口径（ADR-0012 已把「第二个 JS 运行时」限定为业务 UI 内嵌的 JS 环境，不覆盖用户 / agent 起的独立进程）。服务已停 / 端口不通时，预览窗内是 WebKit 的加载失败页；宿主只记日志、不给模块回执。

## 备选与否决理由

| 备选 | 否决 / 取舍理由 |
| --- | --- |
| 复用 `pally serve` 加免 token 静态 scope，WKWebView 加载 `http://127.0.0.1:<api_port>/…` | 要在 API 鉴权面上开一个免鉴权的口子，还要把导航放行到 API 端口——扩大暴露面换取一个 agent 自己能起的服务 |
| 只保留构建产物静态预览（模型 `base: './'`） | 保留为**允许**的交付形态，不作为唯一方案：源码目录仍需先构建，改码后要重建，任务里没有构建步骤时预览不可用 |
| 宿主侧跑构建管线（`npm run build`） | Node 工具链与依赖解析进宿主壳；iOS 没有 Node；构建本就由 agent 的 bash 工具覆盖 |
| CLI 托管 dev server 进程（子进程管理 / 端口分配） | 新增常驻进程生命周期与端口协商，且 CLI 不该替用户管开发服务器；交给 agent 的 bash 与用户口径一致 |

## 后果

- **正面**：源码级预览成立（React / Vite 的热更新直接可见）；不给 CLI 新增端口与常驻进程；`shared/host-capabilities.json` 与 `grant_tests` 不变（`webview` 仍不授予模块）；文件预览路径不变。
- **负面 / 约束**：预览页来自回环服务，页面 JS 能向本机其它端口发起请求（响应受 CORS 限制），也能被页面代码用于探测本地服务——这是「预览 agent 起的本地页面」的固有暴露；页面仍拿不到任何 CLI 凭据，CLI 端点鉴权照旧。iOS 需 `NSAllowsLocalNetworking` 放行本地明文 `http`。dev server 的生命周期不由产品管理，用户需要自己收尾（或由模型在任务里负责）。
- **取代关系**：ADR-0018 D4 的「预览页不得访问 loopback」改为「预览页不携带 token、不以已鉴权身份访问 loopback API；dev server 预览页由回环服务提供」；备选表中「Node / Vite 起本地预览服务」的否决不再适用于本通道。ADR-0018 其余结论（宿主承担渲染、`webview` 不授予模块、文件预览四道闸与 `file:` 导航策略）继续有效。