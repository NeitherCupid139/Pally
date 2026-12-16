module: chat/studio/
level: L2
parent: chat/CLAUDE.md
members:
  types.ts: 书籍工作台数据契约，定义书籍章节、MDX 卡片、页边批注（MarginAnnotation）、FSRS 复习卡（ReviewCard）、学习设置（StudySettings）与生成成果
  data.ts: 初始数据与本地综合层，提供分属三空间的四本主题书籍、历史会话、右侧生成物与语音评分引擎
  mdx.ts: 受控 MDX 编解码器与 RichEditor 扩展定义，统一章节 H1 标题与正文为单画布 MDX，实现白名单 JSX 标签与 DocJSON 双向无损互转及实时标签解析
  MdxCards.tsx: MDX 文档流内嵌交互卡片渲染器（VoicePractice/AudioCard/VideoCard/Illustration/QuizCard/SourceRef/Callout），卡片内字段全量无边框原地 WYSIWYG 可编辑
  MarginAnnotations.tsx: 正文右侧页边批注栏，支持人工批注、AI 多轮追问、@引用资料或章节、一键采纳改写写回正文与转 FSRS 复习卡
  study.ts: 个人学习 Agent 服务层，封装 FSRS 调度、应用托管 SQLite+.mdx 读写、macOS 每日定时复习提醒与高信号自动出题
  StudioApp.tsx: 书籍主舞台，协调左悬浮会话、中栏 MDX 双轨正文与右侧页边批注、底部悬浮输入框、待复习入口与右栏按需抽屉
  BookSessionsPanel.tsx: 书籍内悬浮历史会话（Session）抽屉，支持关键词实时筛选、切换、新建/重命名/删除会话
  ExploreDrawer.tsx: 书籍右栏侧边栏（默认收起），顶部切换「生成物」「探究」与「资料」，支持生成物筛选删除与资料上下文勾选
  ArtifactStage.tsx: 书籍正面单画布 WYSIWYG 主舞台（H1 标题与正文、MDX 交互卡片、生成物统一所见即所得，键入 Markdown/MDX 标签即时渲染，支持右侧页边批注与按需切 MDX 源码）
[PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
