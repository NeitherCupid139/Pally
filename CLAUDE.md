project: Pally - NSGo TSX 应用（macOS 原生，口语对话语音助手，支持语音转文字回看与文字双模切换）
stack: NSGo 0.6.0 + TSX + Tailwind 风格类 + Go 1.27

directory:
  mavis/: 口语对话语音助手工作台（MavisApp + theme/data/assets/badgeArt/workbench/voiceClient/settingsData/providerIcons + components/ 9 个界面组件）
  components/ui/: 组件库源码（55 个 coss 组件 + DatePicker/Icon），一文件一组件（57 个 tsx 文件 + entrance/motion/overlay/utils/icons-data 5 个 ts 文件）
  gallery/: 画廊调试页（左栏品牌墙 + 顶栏分类 + 卡片网格 + 详情舞台），演示分册四册，页面段保留 New Task/Project/Inbox，仅由 :gallery 源码入口启动
  bridge/: Go/TSX 桥包（kubai 图标桥、符号表与 pally/voice 语音对话桥）
  voice/: 双模语音与对话 Go 后端（配置持久化、OpenAI 兼容 HTTP 客户端、speech.cpp 子进程托管、/v1/realtime Silero VAD 流式客户端、TTS LRU 缓存与原生录音控制器）
  :gallery/: 独立源码项目（nsgo dev :gallery 挂载 GalleryApp，持有独立 go.mod 与本地模块替换）
  scripts/: 生成脚本、静态门禁、开发启动与本地语音服务脚本（kubai 图标名表与 Go 符号映射生成、lint-static 结构门禁、dev-gallery.sh、start-local-speech.sh，4 个文件）
  .agents/skills/: 随仓编程技能（nsgo 规范与 transitions-dev/transitions-polish 动效配方）

config:
  nsgo.yaml: 应用名 Pally、id dev.pally.app、主题文件与 macOS 构建目标
  theme.yaml: 设计令牌（中性色，明/暗两套，radius 10）
  App.tsx: 默认入口，挂载 MavisApp（口语对话语音助手）
  Gallery.tsx: 画廊根入口，挂载 GalleryApp，与 App.tsx 同级以自动加载根 nsgo.yaml 与 theme.yaml
  main.go: 嵌入 TSX 源码（mavis/、mavis/components/、components/ui/、gallery/）并挂载 App.tsx（PALLY_GALLERY=1 时挂载 Gallery.tsx），窗口 1440×900
  :gallery/nsgo.yaml: 画廊项目配置，主题指向父目录 theme.yaml
  :gallery/go.mod: 画廊独立模块，replace pally => .. 复用桥包与主仓源码
  scripts/dev-gallery.sh: 从仓库根以 PALLY_GALLERY=1 nsgo dev 启动画廊（原生 TSX 热更新）
  go.mod: 固定 NSGo、nsgo-icons-kubai 与 nsgo-tsx
