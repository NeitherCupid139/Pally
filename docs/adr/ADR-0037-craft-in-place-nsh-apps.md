# ADR-0037：Craft 在宿主中原地加载模型生成的 NSH 小应用

| 字段 | 值 |
| --- | --- |
| 文档编号 | ADR-0037 |
| 状态 | 已采纳；NSH TSX 形态已落地，网页形态仍是候选且必须另开 ADR |
| 负责 | 模型生成小应用的编译、磁盘布局、宿主加载、能力授予与应用桥 |
| 不负责 | 首方主 UI 或第三方签名模块的分发（ADR-0007）、通用网页沙箱、Craft 的多人共享 |
| 上游 | ADR-0003、ADR-0007、ADR-0011、ADR-0018、ADR-0022；`ROADMAP.md` P1.31 |
| 下游 | `apps/cli/src/craft/`、`tools/craft.rs`、`/v1/craft`；`apps/desktop/src/craft.rs`、宿主桥 |

NSH 指 [nsh.dev](https://nsh.dev/) 的 Native Shell。

## 背景

用户希望在要求助理制作小应用后，可以直接在当前桌面宿主打开，而不是重装应用或重启进程。NSH runtime 能在同一 view 中替换正在运行的应用，官方 `nsh-bundler` 可将 TSX 编译为可加载的 ES module；关键问题是模型代码的能力授予和它与 CLI 数据的隔离。

## 决策

### 编译由 CLI 使用官方编译器完成

`pally craft build <id>` 与 `craft_build` 调用 `nsh_bundler::bundle`，把 NSH TSX 项目编成单文件 ES module。`nsh-bundler = "=0.5.0"` 与 `.nsh-version` 严格匹配；不 shell out 用户机器上的 `nsh` 命令，也不自研 TSX 转译器。宿主只加载编译好的文本，不负责编译。

### 目录与产物

应用目录位于 `<work_dir>/craft/<app-id>/`，使模型可用工作区文件工具写入并沿用现有交付物与预览路径边界：

```text
App.tsx
nsh.json                         # 可选：name / capabilities 声明
build/bundle.js                  # 单文件 ES module
build/{bundle.js.map,app.json,capabilities.json}
build/meta.json                  # schema_version=1，只记录构建事实，不存正文
```

### 宿主原地加载、空授予

宿主从原生专用端点 `GET /v1/craft/bundle?id=` 取构建产物，使用当前 `AppView` 原地替换主界面；不重启进程，也不新建窗口。Craft app 使用 `dev.pally.craft.<id>` 独立存储目录，资源根限制到它自己的应用目录，沙箱限额仍按屏类型设置。宿主启动时保存主产物，退出 Craft 后重新加载主界面。

加载时授予集合为空：不含网络（包括 loopback）、文件系统、剪贴板或 WebView。模块声明也不能扩大宿主授予，符合“声明 ∩ 授予”规则。

### 受限 `PallyCraft` 桥

Craft 运行期间不注册有数据和任务快照的 `PallyBridge`；它不轮询、不投递 CLI 快照，也不接受一般任务命令。仅有以下宿主桥操作：

| 命令 | 宿主处理 |
| --- | --- |
| `openExternal { url }` | 走外链 scheme 白名单 |
| `previewArtifact { path | url }` | 走 ADR-0018/0019 的文件或回环 URL 校验 |
| `craftExit` | 返回主界面 |

以后若需给 Craft 应用读取真实 CLI 数据，必须先定义受限只读契约端点，不得先接入完整桥再试图过滤数据。

### 触发方式与执行策略

模型用已有 `write` 工具写 `App.tsx`，再调用 `craft_build`；该动作 `craft.build` 为 R1，自动执行并经过 Executor 的策略、幂等和审计。生成内容约定只使用 NSH 元素，不使用 npm、浏览器 API 或网络。用户通过桌面 Craft 菜单选择应用加载，也可从菜单或 `craftExit` 返回；终端提供 `pally craft new|list|build|show`。编译本身不授予新权限，应用发起的外链与预览分别执行各自已有校验。

### 两种形态及网页形态的边界

NSH TSX 是当前默认且已落地的形态。网页形态（模型生成 HTML/CSS/JS）只是候选，不在本 ADR 中授权。macOS 可读取工作区文件，但 iPhone 缺少“CLI 文件传给手机沙盒”的通道；网页形态必须先补文件通道并另开 ADR。

动态网页也不能被称为沙箱：当前 WebKit 绑定没有 `WKContentRuleList`，无法保证阻止页面 `fetch` 或远程脚本。若未来采用网页形态，页面只能读自己的目录、只能有受限桥命令、不得访问凭据或 CLI 快照，并必须明确其自身可见和可发出的内容就是全部能力边界。启用该形态前需修改相应平台例外清单和 `PRD.md` §3.2。

## 备选方案

| 方案 | 不采用的原因 |
| --- | --- |
| 自研 TSX 到 `nsh:rt` 转译器 | 复刻官方编译器，随 NSH 升级易失配 |
| shell out `nsh build` | 把用户预装开发工具变成运行前提 |
| 把产物放入 `<data_dir>` | 模型文件工具只能写入 `work_dir`，不能完成该路径写入 |
| 给模块授予 `webview` 或 loopback | 违背能力最小化和本地 API 边界 |
| 复用完整 `PallyBridge` 并少投递部分快照 | 容易漏发任务、审批或个人数据；默认应不给数据通道 |
| 为小应用另建 JSON UI DSL | 需要维护语言和解释器，反而限制任意界面表达 |

## 后果

- 现行 Craft 只显示应用自身界面、打开白名单外链或预览已校验产物；没有真实 CLI 数据访问。
- `nsh-bundler` 引入 rolldown/oxc 纯 Rust 依赖；rolldown 需锁在 1.2.13，以避免其依赖的 semver/API 不一致导致构建失败。
- `.nsh-version` 升级时必须同步升级编译器并重编已有应用。
- macOS Craft 菜单是当前唯一应用入口；主 UI 列表和 iOS `loadBundle` 尚未接入。观感与窗口行为须人工验收。
- 当前 NSH `nsh/base` 元素可用；`shared/components` 的 Kit 源码未能由工作区应用直接 import，需单独的源码分发方案。
