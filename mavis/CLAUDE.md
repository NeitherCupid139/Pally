module: mavis/
level: L2
parent: CLAUDE.md
members:
  MavisApp.tsx: 口语对话语音助手主工作台入口，根容器与侧栏统一 sidebar 背景色；中栏挂载 TopBar + VoiceChatStage 或 场景/词本/复盘/提醒 视图，右侧挂默认收起的提词与对照抽屉
  workbench.ts: 对话工作台共享状态层，管理右栏抽屉开关与页签（subtitles/vocab/rewrite）、语音/文字输入模式（voice/text）与语音状态（idle/listening/speaking）
  theme.ts: 响应式语义令牌层 C（经 getter 实时代理 theme.yaml 的明暗双色令牌）与界面/等宽字体栈
  data.ts: 口语对话语音助手数据层（练习导航 场景/词本/复盘、按时间分组的语音会话记录、聊天转写记录、场景预设、词本卡片与复盘统计）
  assets.ts: 字标、头像、代理头像与原始 SVG 图标数据 URI，iconUri 按前景色替换 currentColor
  badgeArt.ts: 助理工牌矢量图元层（蓝色鱼纹挂绳与金属夹扣、海岸天空背景、三态 Q 版角色、蓝海豹伙伴、欢呼光线、山峰徽标/条码/海浪）
  components/Sidebar.tsx: 应用侧边栏唯一装配层，复用 UiSidebar 骨架，顶置“开始对话”，中段组织口语练习组（场景/词本/复盘），下段按 今天/昨天/更早 折叠语音对话记录，底部配提醒与语音设置弹窗，供 MavisApp、gallery/demos-overlay 与 gallery/pages 同源使用
  components/TopBar.tsx: 单行顶栏，含侧栏展开钮、当前对话标题与时长副标题、语音/文字快捷切换胶囊、右栏“对照”抽屉开关
  components/VoiceChatStage.tsx: 聊天软件形态的双模对话主舞台；语音气泡附带播放波形与逐字转写便于复习，底部一键切换 语音 / 文字 模式
  components/PracticeViews.tsx: 口语练习辅助视图集合（ScenariosView 场景 / VocabView 词本 / ReviewView 复盘）
  components/RightSidebar.tsx: 默认收起的「提词与对照」抽屉（字幕双语对照 / 本轮新词 / 表达润色），供 MavisApp 与 gallery/pages 同源挂载
  components/AssistantBadge.tsx: 透明 PVC 卡套助理工牌（蓝色鱼纹双层挂绳 + 金属夹扣 + 海岸 Q 版角色与蓝海豹伙伴 + 铭牌/山峰徽标/条码/海浪），支持摆动、呼吸、眨眼与悬停/点击欢呼互动
  components/WorkspaceViews.tsx: 辅助视图集合（PluginsView 由 SettingsDialog 挂载，InboxView 由 Footer 提醒钮进入）
  components/SettingsDialog.tsx: 独立语音设置弹窗（顶部切换 语音设置 / 插件・技能，含音色、语速、自动转文字、英韩混搭、汉字词繁体注记与深色外观）
  components/Icon.tsx: SVG 图标渲染（data URI）
[PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
