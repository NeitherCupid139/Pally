module: chat/studio/
level: L2
parent: chat/CLAUDE.md
members:
  types.ts: 书籍研究工作台数据契约，定义 OutputCategory(doc/media/practice/visual)、BookSession、SourceSection、Notebook、NotebookSource、NotebookMessage、KnowledgeIdea、ResearchTodo 与 StudioArtifact
  data.ts: 初始数据与本地综合层，含四本主题书籍、每书可折叠历史会话、完整可读分节文献、未归书全局条目与四类目录精华
  StudioApp.tsx: 书籍三栏主舞台，左绑定文献/灵感/待办，中 Content 在阅读/多会话探究（`/` 指令、生成菜单与转为…）/精华消费（含迷你播客吸顶条）间流转，右四类目录
  SourcesPanel.tsx: 书籍左栏绑定资产面板，顶部切换文献/灵感/待办；文献页勾选上下文、FilePicker 导入并点选进入中栏阅读器
  SourceReaderView.tsx: 中栏沉浸式文献阅读器，呈现 30 秒速览与完整分节正文，每段支持「问这段」「摘为灵感」「标为待研」
  StudioPanel.tsx: 书籍右栏「目录」面板，按文稿/音视/演练/展示四类归档已生成精华，仅保留克制 `+` 弹窗生成入口
  ArtifactStage.tsx: 中栏精华沉浸舞台，播客带播放条与迷你条吸顶，PPT 带 16:9 翻页与缩略页条，做题与闪卡接学习闭环与文献溯源
  LearningViews.tsx: 学习闭环视图，术语卡间隔复习、做题 Quiz 即时批改、Speech 语音跟读评分
protocol: 变更时更新此头部，然后检查 CLAUDE.md
