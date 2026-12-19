module: editor/
level: L2
parent: CLAUDE.md
members:
  EditorApp.tsx: REX 独立岛屿风格工作台入口，使用 ResizablePanelGroup 承载可拖拽三栏（左多项目侧栏 / 中编辑区含代码与 AI 对话标签页及底部面板 / 右资源管理器）并持久化尺寸与项目列表，装配主题/设置/Git/AI/Onboarding
  theme.ts: 明暗双主题岛屿调色板 V()（canvas 底布 + 独立圆角岛屿边框/手柄令牌）、界面字体 F() 与字体选项、侧栏视图/面板标签/设置分类类型
  settings.ts: 12 类编辑器设置结构、默认值与持久化（Storage），文件内容存储与真实格式化 formatSource
  workspace.ts: 工作区数据层，把 data/notes 笔记映射为文件树并补充 src 示例代码、扩展列表、语言元信息
  git.ts: pally/native Go 桥的 TS 包装（工作区根、Git 状态/历史/提交/冲突、外部 Agent 探测与调用、内置模型对话）
  ai.ts: 中部 AI 对话标签页多会话类型、持久化、内置/外部 Agent 回复与错误处理
  lsp.ts: LSP 数据层，经 pally/native 的 lspComplete/lspStatus 请求补全并解析为编辑器补全项
  data/notes.ts: 笔记内容源，提供文件夹目录与信号生理等 15 篇 GFM Markdown 笔记
  components/ProjectsSidebar.tsx: 最左侧多项目侧栏，项目列表切换、输入名称添加与移除项目
  components/Sidebar.tsx: 右侧资源管理器四种视图：文件树/大纲、搜索、真实 Git changes+history+提交与冲突 AI 处理、扩展管理
  components/Tabs.tsx: 编辑器标签栏，支持文件/设置/Git Diff 标签切换、关闭与未保存圆点
  components/EditorPane.tsx: 编辑区双引擎分流：Markdown 文件挂载 pally/jimo.JimoEditor 即墨原生编辑器，代码文件挂载 NSGo Editor 并通过 onCompletionRequest 接入 LSP 补全（无服务器时退回文档内标识符），均响应式跟随明暗主题与字体设置
  components/SettingsPage.tsx: 12 分类设置页：外观/编辑器/文件/Markdown/格式化/Git/终端/插件/AI/模块/快捷键/关于，字体与主题真实切换
  components/Panel.tsx: 底部面板，只有真实 nsgo Terminal（libghostty-vt）终端
  components/StatusBar.tsx: 底部状态栏，左侧视图 Tab 与面包屑，右侧真实分支/更改/未保存计数/光标行列/语言与面板开关
  components/DiffPage.tsx: Git Diff 页面，使用 nsgo DiffView 展示提交或工作区补丁
  components/Onboarding.tsx: 首次启动五步引导整页（欢迎/连接工作区/外观/模型/完成），铺满窗口不套编辑器壳，写钥匙串与设置，可跳过
  components/AIPanel.tsx: 中部编辑区 AI 对话标签页内容（embedded 嵌入），多会话切换，支持内置模型与 Claude Code/Codex/OpenCode/Gemini CLI 外部 Agent
[PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
