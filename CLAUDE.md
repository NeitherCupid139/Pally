project: Pally - NSGo TSX 书籍工作区与组件画廊（macOS 原生，默认探索主页，画廊由源码选项启动）
stack: NSGo 0.6.0 + TSX + Tailwind 风格类 + Go 1.27

directory:
  components/ui/: 组件库源码（55 个 coss 组件 + DatePicker/Icon），一文件一组件（57 个文件 + icons-data.ts 数据文件）
  gallery/: 画廊调试页（左栏品牌墙 + 顶栏分类 + 卡片网格 + 详情舞台），演示分册四册，仅由 :gallery 源码入口启动
  chat/: Chat UI 组件家族与书籍工作区（探索主页 + 全局待办/资源库/灵感 + 书架 + 书内三区：左目录 / 中正面文稿·音视·PPT / 右下角唤起右侧探究与语音评分）
  bridge/: Go/TSX 桥包（kubai 图标、pally/agent ACP、pally/studio 文件面板），两个 Go 入口空导入注册
  :gallery/: 独立源码项目（nsgo dev :gallery 挂载 GalleryApp，持有独立 go.mod 与本地模块替换）
  scripts/: 生成脚本与静态门禁（kubai 图标名表与 Go 符号映射生成、lint-static 空回调、弹层动画与画廊侧栏结构门禁，2 个文件）
  .agents/skills/nsgo/: NSGo 编程技能（agent 规范，随仓）

config:
  nsgo.yaml: 应用名 Pally、id dev.pally.app、主题文件与 macOS 构建目标
  theme.yaml: 设计令牌（中性色，明/暗两套，radius 10）
  App.tsx: 默认入口，挂载 ChatApp，首屏为探索主页
  main.go: 嵌入全部 TSX 源码并挂载 App.tsx，窗口 1440×900
  :gallery/nsgo.yaml: 画廊项目配置，主题指向父目录 theme.yaml
  :gallery/go.mod: 画廊独立模块，replace pally => .. 复用桥包与主仓源码
  go.mod: 固定 NSGo 版本，nsgo 命令优先级以模块锁定为准
