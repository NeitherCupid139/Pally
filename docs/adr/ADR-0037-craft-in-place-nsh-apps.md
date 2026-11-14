# ADR-0037：Craft —— 模型现写的 NSH 小应用在宿主里**原地加载**（编译用 nsh 官方编译器，授予面为空）

| 字段 | 值 |
| --- | --- |
| 编号 | ADR-0037 |
| 状态 | 已采纳 |
| 关联 | ADR-0003（NSH 是主 UI 运行时）、ADR-0007（首方内嵌 / 第三方签名包两条加载路径不改）、ADR-0011（nsh 版本严格锁定）、ADR-0018（`webview` 不授予模块；D3 否决「为卡片养 DSL + 解释器」）、ADR-0022（富卡片围栏管线，与 Craft 是两条不同的面）；`apps/cli/src/craft/`、`apps/cli/src/tools/craft.rs`、`apps/cli/src/api/server.rs`（`/v1/craft`）、`apps/desktop/src/craft.rs`、`apps/desktop/src/bridge.rs`；`ROADMAP.md` P1.31 |

## 背景

用户对助理说「给我做个音乐播放器界面」时，期望的是**马上能用的界面**：不要重装应用、不要重启、不要等一次构建。仓库里已有的能力刚好够，但没人把它们连起来：

- NSH（[nsh.dev](https://nsh.dev/)）的宿主支持**在同一个 view 里换掉正在跑的应用**：macOS `AppView::load` 的语义是
  "Runs `app`, replacing what ran."（引擎按屏替换，进程与窗口都不动）；iOS 有 `NshAppView.loadBundle(at:)` / `run(pkg)`。
- 运行时能跑**源码包**：`BundleCode::Source`，`Bundle::read()` 读 `bundle.js` + 同目录 `bundle.js.map` /
  `app.json` / `capabilities.json`（并且刻意**只**接受源码：磁盘上的 `.nshc` 要求「可信来源」）。
- nsh 的 JSX 编译器是**发布在 crates.io 上的库**：`nsh-bundler`（rolldown + oxc，纯 Rust，无 Node），
  `compile_module` 把一个 TSX 模块编成只 import 原生模块的 ES module，`bundle()` 编整个应用目录。
- 能力面按「声明 ∩ 授予」放行（`nsh-core` 的 `Access::each`），授予由宿主在 load 时给，按 app id 分存储目录。

缺的只是三件事：**谁编译**、**放哪**、**它能碰到什么**。前两件是工程问题；第三件是本 ADR 的正题——
「模型现写的代码」是本系统里最不可信的一类输入（ADR-0005 的口径：对方内容与下发模块一律按不可信处理）。

**先把一件事澄清**（它常被误读成「用户还要自己编译、自己重启」）：

| 环节 | 谁做 | 事实 |
| --- | --- | --- |
| 写 | 模型 | `write` 一个 `App.tsx`（工具就是它平时写文件那个） |
| 编译 | 模型，一次工具调用 | `craft_build`（动作 `craft.build`，**R1 自动执行**，不弹审批、不用人在终端敲命令） |
| 加载 | 人，一次点击 | 菜单里点应用名 → 宿主 `AppView::load` **原地换**（不重启进程、不新开窗口） |

所以用户侧的步骤是「说要什么 → 点一下打开」。真正缺的不是编译，而是**入口**（现在只有桌面菜单）与
**数据通道**（D4：craft 应用默认拿不到 CLI 数据）。这两件才是后续该补的。

## 决策

### D1 编译在 CLI 侧，用 nsh 官方的编译器，不引第二套工具链

`pally craft build <id>`（与工具 `craft_build`）调 `nsh_bundler::bundle`，把应用目录编成**单文件 ES module**。
版本与 `.nsh-version` / 宿主严格相等（`nsh-bundler = "=0.5.0"`，ADR-0011）：产物必须能被同一个版本的空壳加载。

不 shell out `nsh build`（用户机器上未必装 nsh），不自研 TSX → `nsh:rt` 的转译（那是复刻官方编译器，
且随 nsh 升级必断）。**宿主不做任何转译**：它只加载编译好的文本。

### D2 应用在工作区里：`<work_dir>/craft/<app-id>/`

```
App.tsx                 模型写的入口（同目录 .tsx/.ts 可互相 import）
nsh.json                可选：name / capabilities 的声明来源
build/bundle.js         产物（宿主加载的就是它）
build/{bundle.js.map,app.json,capabilities.json}   nsh 的落盘形状（与 `Bundle::read` 同形）
build/meta.json         构建清单（schema_version = 1；只记事实，不含正文）
```

为什么不在 `<data_dir>`：文件工具**只允许 `work_dir` 内的路径**（防穿越），模型用 `write` 就写不进去。
放在工作区还顺带复用了既有事实面：应用目录出现在交付物列表里，产物预览 / 外链的 `work_dir` 校验也天然成立。

### D3 加载：同一个 view 里原地替换，授予面为空集

宿主是加载者与授权者：

| 环节 | 事实 |
| --- | --- |
| 取产物 | `GET /v1/craft/bundle?id=`（**原生专用**：这是要跑的代码，永不进模块的能力面） |
| 加载（macOS） | `view.load(App::Js(Bundle::source(code)))` —— 同一个 `AppView`，不新开进程、不重启 |
| 授权 | `Policy { granted: Some(parse_capabilities("{}")) }`：**空集**。没有网络（含 loopback）、没有 `fs`、没有 `clipboard`、没有 `webview` |
| 身份 | app id = `dev.pally.craft.<id>`（`app.json`）：NSH 按 app id 分存储目录，与首方 `dev.pally.app` 隔离；限额仍按屏档（P1.10） |
| 资源 | 应用的 `asset:/…` 根 = 它自己的目录（宿主 `set_asset_base`） |
| 退回 | 重新 `load` 主产物（随包内置模块或验签下载包）；宿主启动时就记下那一份 |

### D4 取数默认不给：craft 应用只有受限桥 `PallyCraft`

craft 应用期间，宿主**不注册可用的 `PallyBridge`**：挂上去拿到的是一模一样的空组件——不轮询、不投递任何
CLI 快照、不接受任何命令。它能用的只有一条受限通道（宿主原生组件 `PallyCraft`）：

| 命令 | 宿主动作 |
| --- | --- |
| `openExternal { url }` | 走既有外链白名单（`external.rs`） |
| `previewArtifact { path \| url }` | 走既有预览校验（work_dir 内 / 回环 URL，`preview.rs`） |
| `craftExit` | 退回主界面 |

**要给 craft 应用更多数据，必须先在这条 ADR 里写下受限读端点**（契约 v1 加法追加）——不是「先接上桥再说」。

### D5 谁触发：模型用工具、用户用菜单

- **模型**：写 `craft/<id>/App.tsx`（`write`，R1）→ 调 `craft_build`（动作 `craft.build`，**R1**，走
  `Executor` 的策略 / 幂等 / 审计）。工具描述里写明约定：只用 nsh 原生元素、没有 npm / 浏览器 API / 网络、
  界面只是界面。
- **人**：桌面壳菜单「Craft」展开时重建子菜单（清单来自 `GET /v1/craft`，CLI 不在就显一行提示），
  选中即原地加载；「退回主界面」或应用内的 `craftExit` 退出。
- **终端**：`pally craft new | list | build | show`。

### D6 权限不扩张：加载 craft 代码不产生审批，它引起的动作照常

craft 代码本身是空授予面（D3），加载它不新增任何权限，所以**不给它一条审批路径**——审批管的是动作，
不是画界面。它引起的动作（外链、产物预览、以后的受限读）各自走既有的宿主校验 / CLI 策略与审批。

### D7 两种形态：NSH 应用（已落地）与本地网页应用（候选，先决条件写在这里）

「craft 应用」有两条技术形态，取舍在**同一台机器上跑得到什么**，不在「要不要编译」：

| | 形态一：NSH TSX（本 ADR 已落地） | 形态二：本地网页（HTML/JS，候选） |
| --- | --- | --- |
| 模型怎么写 | TSX，只会它认识的那套元素（`nsh` / `nsh/base`） | HTML/CSS/JS——模型最熟、生态最大（Canvas / WebAudio / `<audio>` / 各种库） |
| 编译 | 一次工具调用（`nsh-bundler` 编成**一个文本**） | **零构建**（vanilla 就行；要 npm/Vite 就得机器上有 Node） |
| macOS 加载 | 已接：`AppView::load`（原地，不重启） | 可行：`loadFileURL` 直接读工作区里的 `index.html`（今天 `previewArtifact` 文件模式就是这么做的，**同机没有额外通道问题**） |
| **iPhone 加载** | **产物是一个文本**：`GET /v1/craft/bundle`（走 IPC）拿到 → 写进沙盒 → `NshAppView.loadBundle(at:)`。官方语义明确：`bundle.js` 源包可以这样加载（字节码只认 app 包内 / 签名包）。壳侧还差这一小段，链路本身是通的 | **缺文件通道**：今天 `previewArtifact {path}` 在 iOS 上是用 **Mac 的绝对路径**造 file URL（`PallyBridgeComponent.swift` 的 `validatedPreviewURL`）——真机上那个路径不存在，等于不通（同机 / Catalyst 才通）。要让 iPhone 跑网页，必须先加一条「CLI 发文件 → 手机落沙盒 → `loadFileURL`」的原生专用端点 |
| 观感 | 原生控件（与主界面同族） | 网页（自带一套观感，与主界面不同族） |
| 沙盒 | NSH：QuickJS + 声明 ∩ 授予（空集） | 浏览器引擎：**没有 NSH 那套能力模型**，见 D8 |
| 媒体 | 模块没有音频/视频播放能力 | `<audio>` / WebAudio 直接可用（「做个音乐播放器」这类需求，形态二明显更强） |

**结论（本 ADR 的立场）**：形态一是**已落地且跨端代价最小**的那条（iPhone 上只差「取文本 + 落沙盒 + loadBundle」）；
形态二**表达力与媒体能力更强**，但在 iPhone 上必须先补文件通道，且要按 D8 的边界另开 ADR。
默认形态定为**形态一**；形态二作为候选，先决条件：① 文件通道端点；② D8 的 ADR（改写铁律 7 的例外清单与 PRD §3.2）。

### D8 若做网页形态：它不是沙盒，边界必须按「它自己能看到/能发的就是全部」来定

「宿主原生 WKWebView 承载页面」已有先例（ADR-0018 预览、ADR-0026 地图、ADR-0036 图表），
但三道先例的页面都是**我们 vendored 的固定资源**；craft 网页是**模型现写的、可交互的、长期在的**页面，所以：

- 页面来源：只从**应用自己的目录**读（`loadFileURL(allowingReadAccessTo:)`），导航一切非 `file:`、
  或跳出该目录的请求一律取消（与预览同一套闸门）。
- 页面拿不到任何凭据与 CLI 数据：没有 `x-pally-token`、读不到 `ipc.json`、没有宿主快照；
  它能发起的只有宿主白名单的那几条命令（同 D4 的 `openExternal` / `previewArtifact` / `craftExit`）。
- **`fetch` / 远程脚本拦不住**：本仓库的 `objc2-web-kit` 绑定里**没有 `WKContentRuleList`**，
  引擎层的子资源请求做不了内容规则抑制。所以网页形态的正确说法是
  「页面自己能看到、能发出的，就是它的全部」——不能当沙盒用，也就不能往里放任何需要「保证不外联」的东西。
- 由此，网页形态**必须另开 ADR**（改动铁律 7 的例外清单与 `PRD.md` §3.2），本 ADR 只记先决条件与边界。

## 备选与否决

- **自研 TSX → `nsh:rt` 转译器**：等于复刻 `nsh-bundler`（含组件包装、props 拆分、`setup` 契约），
  且随 nsh 升级必断；官方编译器已发布，没有理由。否决。
- **shell out `nsh build`**：把「用户机器上装了 nsh」变成运行前提。否决。
- **产物落 `<data_dir>`**：模型写不进去（文件工具的 work_dir 约束）。否决。
- **给「可下发 / 首方 TSX 模块」`webview` 能力、让模块自己装网页**：违反铁律 7 与 ADR-0018 D2；否决。
  （注意区分：**宿主**用 WKWebView 承载页面是既有机制——预览 / 地图 / 图表三道先例；craft 的网页形态
  属于这一类，见 D7/D8，它是**未决**的候选，不是被否决的方案。）
- **craft 应用直连 CLI 的 loopback**：违反铁律 6 与 P0.11 的边界（模块不授予 loopback）。否决。
- **JSON 规格 + 首方渲染器画**：ADR-0018 D3 已否决「为一类数据养一门 DSL + 解释器」；craft 要的正是任意界面的自由度。否决。
- **复用 `PallyBridge` 但少发几段快照**：执行面太大（任务 / 审批 / 邮件 / 健康…），漏一段就是数据外泄。默认不给。否决。

## 后果

- **CLI 依赖树显著变大**：`nsh-bundler` 带进 rolldown + oxc 家族（纯 Rust，无 C 依赖，维持「无系统依赖」口径）。
  rolldown 家族必须钉在 **1.2.13**：上游 `rolldown_std_utils` 的 semver 声明与实际 API 不一致，
  升到 1.3.x 会让 `rolldown 1.2.13` 编译失败（`cargo update` 后要 `--precise 1.2.13` 回钉）。
- **craft 应用拿不到任何 CLI 数据**（D4）：v1 的界面只能展示自己算出来的东西 + 开外链 / 预览产物。
  要「显示真实数据」（如正在播放的音乐）得先加受限读端点。
- **构建质量随 nsh 升级**：`.nsh-version` 一动，`nsh-bundler` 与宿主一起升，旧产物需重编（与 `.nshpkg` 同一约束，ADR-0011）。
- **验收口径**：编译与产物形状可在终端自动验证（`pally craft build` + 检查 `build/*`）；
  **界面观感与窗口行为必须人工**（仓库既定分工：视觉不自动化）。
- **入口现状**：桌面壳菜单是唯一入口；`shared/ui` 里的应用列表 / 聊天内打开、以及 iOS 壳（`loadBundle`）
  都未接——它们是后续增量，不影响本条决策。
- **跨端事实**（D7 的表）：形态一在 iPhone 上只差「取文本 → 落沙盒 → `loadBundle`」这一小段壳侧代码；
  形态二（网页）在 iPhone 上还缺文件通道，且要先按 D8 开新 ADR。**别把「形态二看起来更省事」当成结论**：
  它在设备上的先决条件更多。
- **组件复用范围**：craft 应用画界面用的是 `nsh` 的原生元素与 `nsh/base` 组件（宿主按
  `vec![nsh_base::registry()]` 服务，与主模块同一份）；**我们自己的玻璃 Kit（`shared/components`）暂不能
  import**——构建器要求被 import 的文件都在应用目录内，而 Kit 在仓库里。要在 craft 应用里复用它，
  得先把 Kit 源码放进应用目录（或做一层「随包供 kit 源码」的机制），留后续增量。
