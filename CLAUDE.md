project: Pally - NSGo TSX 书籍工作区、MDX 页边批注与个人学习复习应用（macOS 原生，默认探索主页，画廊由源码选项启动）
stack: NSGo 0.6.0 + TSX + Tailwind 风格类 + Go 1.27 + go-fsrs/v3 + ncruces/go-sqlite3

directory:
  components/ui/: 组件库源码（55 个 coss 组件 + DatePicker/Icon），一文件一组件（57 个文件 + icons-data.ts 数据文件）
  gallery/: 画廊调试页（左栏品牌墙 + 顶栏分类 + 卡片网格 + 详情舞台），演示分册四册，仅由 :gallery 源码入口启动
  chat/: Chat UI 组件家族与书籍工作区（探索主页 + 今日复习 FSRS 队列 + 待办/资源库/灵感 + 书架 + 书内 MDX 双轨舞台与右侧页边批注）
  quiet/: 独立 Quiet 编辑器复刻页（侧栏文件夹树 + 顶栏面包屑 + 纸面正文 + 斜杠菜单 + 块手柄 + 选区气泡条，6 个文件）
  bridge/: Go/TSX 桥包（kubai 图标、pally/agent ACP 学习与创作契约、pally/studio 文件面板、pally/mdx RichEditor NodeViews 桥、pally/fsrs 复习调度、pally/storage 托管 SQLite+.mdx 持久化）
  :gallery/: 独立源码项目（nsgo dev :gallery 挂载 GalleryApp，持有独立 go.mod 与本地模块替换）
  :quiet/: 独立源码项目（nsgo dev :quiet 挂载 QuietApp，持有独立 go.mod 与本地模块替换）
  scripts/: 生成脚本、静态门禁与开发启动脚本（kubai 图标名表与 Go 符号映射生成、lint-static 结构门禁、dev-gallery.sh、dev-quiet.sh，4 个文件）
  .agents/skills/nsgo/: NSGo 编程技能（agent 规范，随仓）

config:
  nsgo.yaml: 应用名 Pally、id dev.pally.app、主题文件与 macOS 构建目标
  theme.yaml: 设计令牌（中性色，明/暗两套，radius 10）
  App.tsx: 默认入口，挂载 ChatApp，首屏为探索主页
  main.go: 嵌入全部 TSX 源码并挂载 App.tsx，窗口 1440×900
  :gallery/nsgo.yaml: 画廊项目配置，主题指向父目录 theme.yaml
  :gallery/go.mod: 画廊独立模块，replace pally => .. 复用桥包与主仓源码
  :quiet/nsgo.yaml: Quiet 复刻项目配置，主题指向父目录 theme.yaml
  :quiet/go.mod: Quiet 复刻独立模块，replace pally => .. 复用桥包与主仓源码
  scripts/dev-gallery.sh: 从仓库根启动画廊，转发参数给 nsgo dev :gallery
  scripts/dev-quiet.sh: 从仓库根启动 Quiet 复刻页，转发参数给 nsgo dev :quiet
  go.mod: 固定 NSGo、go-fsrs/v3 与纯 Go SQLite 版本
