module: mavis/
level: L2
parent: CLAUDE.md
members:
  MavisApp.tsx: 口语对话语音助手主工作台入口，根容器与侧栏统一 sidebar 背景色；接入真实录音/ASR/LLM/TTS 双模流与实时 VAD 打断循环，中栏挂载 TopBar + VoiceChatStage 或 场景/词本/复盘/提醒 视图，右侧挂默认收起的提词与对照抽屉
  workbench.ts: 对话工作台共享状态层，统一维护右栏抽屉、语音/文字双模、实时 VAD 态、ASR/TTS/LLM 三路本地/在线切换与按服务商隔离的持久化档案
  voiceClient.ts: 语音与对话服务客户端层，封装 Go 桥 "pally/voice" 调用（含三路独立配置、托管服务、实时 VAD 轮询、TTS 缓存统计/清理）与 nsgo/audio 单路 WAV 播放控制
  theme.ts: 响应式语义令牌层 C（经 getter 实时代理 theme.yaml 的明暗双色令牌，含 success）与界面/等宽字体栈
  settingsData.ts: 设置页静态数据层（ASR/TTS/LLM 三路本地与在线服务商预设、语种、音色、分类导航与跨栏搜索索引）
  providerIcons.ts: AI 服务商图标资源层（18 家品牌明暗双色 48px PNG data URI）
  data.ts: 口语对话语音助手数据层（练习导航 场景/词本/复盘、按时间分组的语音会话记录、聊天转写记录、场景预设、词本卡片与复盘统计）
  assets.ts: 内嵌用户头像位图 data URI（AVATAR_URI），供 Sidebar 底部头像渲染
  badgeArt.ts: 助理工牌矢量图元层（蓝色鱼纹挂绳与金属夹扣、海岸天空背景、三态 Q 版角色、蓝海豹伙伴、欢呼光线、山峰徽标/条码/海浪）
  components/Sidebar.tsx: 应用侧边栏唯一装配层，复用 UiSidebar 骨架，顶置“开始对话”，中段组织口语练习组（场景/词本/复盘），下段按 今天/昨天/更早 折叠语音对话记录，底部配提醒与语音设置弹窗，供 MavisApp、gallery/demos-overlay 与 gallery/pages 同源使用
  components/TopBar.tsx: 单行顶栏，含侧栏展开钮、当前对话标题与时长副标题、右栏“对照”抽屉开关
  components/VoiceChatStage.tsx: 聊天软件形态的双模对话主舞台；语音气泡接入真实 WAV 回放与按需 TTS 合成，底部集成实时 VAD 开关、流式字幕行与双模胶囊输入栏
  components/PracticeViews.tsx: 口语练习辅助视图集合（ScenariosView 场景 / VocabView 词本 / ReviewView 复盘）
  components/RightSidebar.tsx: 默认收起的「提词与对照」抽屉（字幕双语对照 / 本轮新词 / 表达润色），供 MavisApp 与 gallery/pages 同源挂载
  components/AssistantBadge.tsx: 透明 PVC 卡套助理工牌（蓝色鱼纹双层挂绳 + 金属夹扣 + 海岸 Q 版角色与蓝海豹伙伴 + 铭牌/山峰徽标/条码/海浪），支持摆动、呼吸、眨眼与悬停/点击欢呼互动
  components/WorkspaceViews.tsx: 辅助视图集合（PluginsView 由 SettingsDialog 挂载，InboxView 由 Footer 提醒钮进入）
  components/SettingsDialog.tsx: 复刻 Curio 的双栏 macOS 设置弹窗（左栏独立 语音识别 (ASR) / 语音合成 (TTS) / AI 模型 / 外观 / 插件・技能，ASR 与 TTS 各自独立本地/在线切换、服务商隔离与 Curio 滑杆）
  components/AISettingsPanel.tsx: AI 模型多服务商隔离配置面板（支持本地 llama-server 应用内托管启停与 GGUF/HF 规格、Ollama/LM Studio 与在线 API 切换、品牌图标下拉、粘贴/显隐 Key、拉取模型与芯片、对话偏好与连通测试）
[PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
