module: chat/studio/
level: L2
parent: chat/CLAUDE.md
members:
  types.ts: 书籍工作台数据契约，定义空间归属（Notebook.spaceId）、文稿章节（BookChapter + ChapterMedia）、历史会话（BookSession）、参考资料（NotebookSource）与右栏生成成果及探究消息（StudioArtifact + NotebookMessage + VoiceScore）
  data.ts: 初始数据与本地综合层，提供分属三空间的四本主题书籍富媒体文稿章节、多条历史会话、右侧生成物列表（PPT/播客/视频/简报）与语音评分引擎
  StudioApp.tsx: 书籍主舞台，顶栏左上角悬浮展开历史会话（BookSessionsPanel）；中栏正文舞台（ArtifactStage）叠加底部居中悬浮输入框（提问/中英双语语音评分/录音提示条/导入/生成）；顶栏右侧展开右栏（ExploreDrawer）并将勾选资料注入 ACP 上下文
  BookSessionsPanel.tsx: 书籍内悬浮历史会话（Session）抽屉，支持关键词实时筛选、点击切换会话上下文与新建/重命名/删除会话
  ExploreDrawer.tsx: 书籍右栏侧边栏（默认收起），顶部切换「生成物」「探究」与「资料」，支持生成物分类筛选与删除、回复复制、语音评分卡片与本书资料上下文勾选管理
  ArtifactStage.tsx: 书籍正面主舞台，预览即编辑：点标题/简介/示范句或正文任一段落直接行内改，改动即时写回 Markdown 源；内嵌可播放媒体与章节翻页，预览生成物时支持复制、转为章节与删除
protocol: 变更时更新此头部，然后检查 CLAUDE.md
