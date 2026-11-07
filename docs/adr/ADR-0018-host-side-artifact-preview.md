# ADR-0018：产物预览由宿主原生 WKWebView 承担；结构化数据走 CLI 端点 + 首方组件

| 字段 | 值 |
| --- | --- |
| 编号 | ADR-0018 |
| 状态 | 已采纳（取代 ADR-0003 的「唯一 UI 运行时」结论部分；D4 的 loopback 约束与备选表「Node / Vite 起本地预览服务」的否决被 ADR-0019 修正） |
| 关联 | ADR-0003（NSH 跨端 UI）、ADR-0007（首方模块打包）；`PRD.md` §3.2；`ARCHITECTURE.md` §2.1、§2.1.1、§7；`API_SPEC.md` §4、§6.3、§9.1、§9.2；`PERMISSIONS.md` §8.3；`TESTING.md` §2.1；`MATRIX.md` §1；`shared/ui/COMPAT.md` C-79、C-80 |

## 背景

ADR-0003 定下「NSH（[Native Shell](https://nsh.dev/)）是唯一 UI 运行时，TSX 模块在 QuickJS 沙箱里跑，
能力按「声明 ∩ 授予」放行」。这条路线已经落地（`shared/ui` 随包内置、两端宿主壳嵌入同一份 grant）。

落地后有两处需求与这条路线正面冲突：

1. **产物预览**。Agent 任务会产出 HTML 报表 / 图表页，用户要在应用内直接看。NSH 的 TSX 路线要求
   我们自己写一套 HTML 渲染器；而 NSH 本身有 `WebView` 原语，把 `webview` 能力授予模块就能直接嵌——
   但那等于让「可下发 / 首方 TSX 模块」拿到浏览器内核：模块里的任意脚本都能导航、执行代码，
   与沙箱模型、`grantCapabilities` 最小集、以及「高危接口不可授予模块」这条硬约束直接冲突。
2. **结构化回答**。旧路线是让模型在回答末尾输出一段 OpenUI Lang 程序块，由 TSX 侧解释执行并渲染成卡片。
   这条路要长期维护一门领域语言 + 解释器 + 渲染层三件套；实际真正需要富渲染的数据只有天气一类，
   而它已经有首方组件（`WeatherCard`）可用。为一类数据养一门 DSL 与一个解释器不划算。

两件事的共同点是：**自由度应该从模型手里收回到代码里**。模型只需要说清楚「要什么」，
数据由 CLI 取、渲染由首方组件承担；浏览器能力则只留在宿主原生侧，不进入模块的能力授予面。

## 决策

### D1 产物预览由宿主原生 WKWebView 承担

模块通过宿主桥发一条命令，**宿主**做全部校验与渲染：

| 环节 | 事实 |
| --- | --- |
| 命令 | `previewArtifact`，参数 `{ path: string }`（模块 → 宿主；无回执，失败只记宿主日志） |
| 校验 ① | 路径必须是绝对路径，canonicalize 后必须落在 `work_dir` 内 |
| 校验 ② | 必须是普通文件（不是目录 / 管道 / 符号链接绕过） |
| 校验 ③ | 扩展名只允许 `.html` / `.htm`（其它一律拒绝） |
| 校验 ④ | 文件大小 ≤ 20 MiB |
| `work_dir` 来源 | `GET /v1/resources` 的 `data.storage.work_dir`（CLI 工作区根目录的绝对路径），宿主侧缓存后使用 |
| 渲染（macOS） | 宿主原生 `WKWebView`（`objc2-web-kit`），独立 `NSWindow` |
| 渲染（iOS） | 宿主原生 `WKWebView`，模态 `PreviewViewController` |
| 载入 | `loadFileURL:allowingReadAccessToURL:`，读权限**只授予该文件所在目录**（不是 `work_dir` 根） |
| 导航 | `WKNavigationDelegate` 拒绝一切非 `file:` 导航（`http` / `https` / `about` / `data` / `js` 一律不放行） |

模块侧只负责「发出这条命令」，**不做任何路径校验、不读文件、不打开 WebView**。

> URL 模式（本地 dev server）见 ADR-0019：宿主只放行 `http` + 字面回环地址 + 显式端口，
> 且导航限于目标 origin。

### D2 不把 `webview` 授予可下发 / 首方 TSX 模块

- `shared/host-capabilities.json` **不为预览改动**：`clipboard` 与 `network.hosts` 保持最小集
  （`images.unsplash.com`；地图底图 `tile.openstreetmap.org` 是 ADR-0022 的独立放行）。
- `apps/desktop/src/main.rs` 的 `grant_tests` 仍断言 `webview` / `statusBar` / `openUrl` / `keychain` / `fs` / `process`
  必须缺席，且网络白名单不含 loopback。
- `shared/ui/nsh.json` **不改**：模块不声明 `webview`；`shared/ui` 里不出现 `<WebView>`。
- 结论：**WebView 能力只存在于宿主原生路径，不进入 NSH 能力授予面**。预览是宿主行为，不是模块能力。

### D3 结构化数据走「CLI 结构化端点 + 首方组件」；OpenUI 退役

- **删除** OpenUI 全部实现：`shared/ui/src/ui-program.ts`、`shared/ui/src/ui-program-lang.ts`、
  `shared/components/src/intelligent-ui.tsx`、`shared/ui/tests/weather-app.tsx`；CLI 侧删掉
  `apps/cli/src/runtime/mod.rs` 的 `UI_PROGRAM` 常量，`system_prompt()` 只返回 `AGENT_RULES`
  （其中新增天气指令）。**不再要求模型输出任何 UI 程序。**
- **天气**是这条新路线的唯一样板：
  - 模型回答末尾附一个围栏块（`days` 省略 = 1）：

    ````
    ```weather
    {"city":"上海","days":3}
    ```
    ````
  - UI 解析为「正文 + 天气请求」：正文作为正文气泡；每个请求生成一条 `kind:"weather"` 消息，
    并向宿主发命令 `weather { requestId, city, days? }`。
  - 宿主 `GET /v1/weather?city=<urlencoded>&days=<1..7>`（需鉴权、非原生专用、只读），
    结果经事件 `weatherResult`（JSON 字符串）回模块：`{ ok, requestId, data?, error? }`。
  - 渲染用首方组件 `WeatherCard`（`shared/components/src/kit/kit-weather.tsx`），由结构化数据直接驱动；
    组件只渲染、不取数。
  - 查不到城市 / 上游网络失败时，工具侧按现有 `Error::tool` 如实报错；端点侧回统一错误信封
    （`{ status: "err", error: { code, message, retryable } }`），不补数、不猜、不回落假数据。

> **天气这一实现实例已被 ADR-0020 取代**：专用工具 `weather_fetch`、`GET /v1/weather` 与桥
> `weather` / `weatherResult` 已移除；天气改由模型经搜索产出结构化围栏，再由 `WeatherCard` 渲染。
> 本 ADR 关于「结构化数据 + 首方组件」的原则不变。

### D4 仍然只有一个**业务** JavaScript 环境

- 业务逻辑只有 NSH 的 QuickJS（CLI 侧无 JS）；这是 ADR-0003 的结论，**保留**。
- 预览页的 JS 是**被展示的文档内容**，不是产品运行时：它跑在 `WKWebView` 自己的进程与数据存储里，
  与 CLI 进程、NSH 沙箱、模块完全隔离；不携带 `x-pally-token`、不读
  `<data_dir>/ipc.json`（那里有 token，权限 0600）。文件预览页本身不访问 loopback；
  dev server 预览通道（页面由回环服务提供、但仍无凭据）见 ADR-0019。
- 因此「不允许第二个 JavaScript 运行时」这条铁律（`AGENTS.md` 铁律 7）的准确表述是：
  **业务 UI 只有 NSH QuickJS 一个 JS 环境；CLI 侧无 JS；宿主可仅为产物预览嵌入原生 WKWebView。**

## 备选与否决理由

| 备选 | 否决理由 |
| --- | --- |
| 在模块内用 NSH `WebView` 原语渲染（把 `webview` 授给模块） | 破坏沙箱模型：模块拿到浏览器内核即可任意导航与执行脚本，「声明 ∩ 授予」的最小集形同虚设，高危接口的防线也会被绕过；且与「审批 / 密钥等高危界面不进 TSX 沙箱」同源冲突 |
| 自研浏览器 / 自研 HTML 渲染器 | 要自己实现 HTML / CSS / JS 引擎，工作量巨大且无收益；系统 WebView 已在两端可用 |
| Node / Vite 起本地预览服务 | 引入第二个 JS 运行时与常驻进程（违反 ADR-0002 的 CLI 边界与铁律 7），还要额外开一个本地端口，扩大暴露面（本否决不适用于 ADR-0019 的 dev server 预览通道：起服务的是 agent 的 bash 独立进程，不是 CLI 内嵌运行时） |
| 保留 OpenUI 语言层继续演进 | 要长期维护一门 DSL + 解释器 + 渲染层；真正需要富渲染的只有天气一类，用结构化端点 + 首方组件即可覆盖；模型不配合或程序写坏时本来就回落文字 |
| 交给系统浏览器打开产物 | 丢失「在应用内查看」的闭环，且无法约束路径与目录读权限；预览内容的来源不可控 |
| 把结构化数据也做成模型可编程的渲染描述 | 等于回到 OpenUI：渲染逻辑交给模型即不可控；结构化数据 + 首方组件把可出现的界面收敛在代码里 |

## 后果

- **正面**：产物预览不污染模块的能力授予面（`shared/host-capabilities.json` 与 `grant_tests` 不变）；
  新增富展示类型走「CLI 结构化端点 + 首方组件」，不再需要模型学会一门语言；
  预览页与业务运行时进程级隔离。
- **负面**：预览页无法直接复用 TSX 组件——它是浏览器内容，只能渲染 HTML/CSS；
  每种富数据类型都要实现「一个端点 + 一个首方组件」，这是刻意的成本（把自由度从模型手里收回代码）。
- **约束**：文件预览路径必须落在 `work_dir` 内；只读该文件所在目录；拒绝一切非 `file:` 导航；
  预览页不携带 token、不以已鉴权身份访问 loopback API（dev server 通道见 ADR-0019）；
  macOS 与 iOS 两端均由宿主原生 WKWebView 承担。
- **取代关系**：ADR-0003 的「NSH 是唯一 UI 运行时」结论中关于「唯一」的部分被本 ADR 取代——
  NSH 仍是主 UI 与唯一业务 JS 环境，但产物预览由宿主原生 WKWebView 承担。
  ADR-0003 其余结论（签名下发、QuickJS 沙箱、能力授予）继续有效。
