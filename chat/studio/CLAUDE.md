module: chat/studio/
level: L2
parent: chat/CLAUDE.md
members:
  types.ts: 书籍工作台数据契约，区分文稿章节（BookChapter + ChapterMedia）、历史会话（BookSession）与右栏生成成果及探究消息（StudioArtifact + NotebookMessage + VoiceScore）
  data.ts: 初始数据与本地综合层，提供四本主题书籍的富媒体文稿章节（内含插画/视频/音频块）、多条历史会话、右侧生成物列表（PPT/播客/视频/简报）与语音评分引擎
  StudioApp.tsx: 书籍主舞台，顶栏左上角固定按钮按需以悬浮遮挡形式展开历史会话（BookSessionsPanel）；中栏正文舞台（ArtifactStage）叠加底部居中悬浮输入框（提问/语音评分/生成）；顶栏右侧按钮按需展开右栏（ExploreDrawer）
  BookSessionsPanel.tsx: 书籍内悬浮历史会话（Session）抽屉，支持关键词实时筛选、点击切换会话上下文与弹窗新建会话
  ExploreDrawer.tsx: 书籍右栏侧边栏（默认收起），顶部切换「生成物」与「探究」，集中展示本书生成的 PPT/播客/视频/简报及当前会话探究对话与语音评分卡片
  ArtifactStage.tsx: 书籍正面主舞台，默认呈现富媒体文稿（正文 + 内嵌插画/视频/音频块 + 口语示范条），点选右侧生成物时支持临时放大预览并一键返回正文
protocol: 变更时更新此头部，然后检查 CLAUDE.md
