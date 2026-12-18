module: mavis/
level: L2
parent: CLAUDE.md
members:
  MavisApp.tsx: MiniMax Code 对话页 1:1 复刻入口，左侧任务导航 + 顶栏 + 会话流与输入区 + 右上工作区浮层，持有当前任务/输入草稿/追加消息/面板开关状态
  theme.ts: 参考页面设计令牌 C（灰阶/蓝强调/黑透明边框）与界面/等宽字体栈
  data.ts: 参考页面会话数据（任务列表、功能导航、PDF 文件卡片、tl;dr 用户消息、助手回复要点与有序列表）
  assets.ts: 从保存页面提取的 MiniMaxCode 字标、头像、代理头像与原始 SVG 图标数据 URI，iconUri 按前景色替换 currentColor
  components/Sidebar.tsx: 左侧 260px 导航栏（搜索/收起、新建任务、功能导航、项目 33、最近任务列表、底部用户区；不显示左上角品牌字标）
  components/TopBar.tsx: 56px 顶栏（任务标题与下拉、工作区面板开关）
  components/ChatFlow.tsx: 居中 768px 会话流（PDF 文件卡片与气泡、思考活动行、Markdown 要点与列表、追加消息）
  components/Composer.tsx: 底部悬浮输入区（回到底部圆钮、圆角输入卡片、附件、模型选择、发送按钮、AI 内容提示）
  components/WorkspacePanel.tsx: 右侧 288px 浮层工作区卡片（进度标题与说明，可折叠）
  components/Icon.tsx: SVG 图标渲染（data URI）
[PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
