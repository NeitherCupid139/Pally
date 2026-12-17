module: editor/
level: L2
parent: CLAUDE.md
members:
  EditorApp.tsx: VS Code 风格代码编辑器页面入口，持有工作区文件/标签/侧栏/面板/光标状态并装配各界面组件
  theme.ts: VS Code 暗色设计令牌与侧栏视图/面板标签类型
  workspace.ts: 工作区数据层，把 data/notes 笔记映射为文件树并补充 src 示例代码、扩展列表、终端输出与语言元信息
  data/notes.ts: 笔记内容源，提供文件夹目录与信号生理等 15 篇 GFM Markdown 笔记
  components/Sidebar.tsx: 侧栏四种视图，文件树递归渲染 + 当前文件大纲、搜索内容过滤、更改列表与扩展列表
  components/Tabs.tsx: 编辑器标签栏，支持文件标签切换/关闭/未保存圆点与设置页标签
  components/EditorPane.tsx: NSGo 代码编辑器与无打开文件时的欢迎页（面包屑移至底部状态栏）
  components/SettingsPage.tsx: 设置页，字体大小/行高/制表符/自动换行/显示行号实时写回编辑器
  components/Panel.tsx: 底部面板，问题/输出/终端三个标签与静态终端会话输出
  components/StatusBar.tsx: 底部蓝色状态栏，左侧文件树/搜索/源代码管理/扩展/设置图标 Tab 与面包屑，右侧分支/错误/光标行列/编码/语言与面板开关
[PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
