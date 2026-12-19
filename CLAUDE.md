project: Pally - NSGo TSX 应用（macOS 原生，默认入口为 MiniMax Code 对话页复刻，VS Code 编辑器与画廊由源码选项启动）
stack: NSGo 0.6.0 + TSX + Tailwind 风格类 + Go 1.27

directory:
  mavis/: MiniMax Code 对话页 1:1 复刻（MavisApp + theme/data/task/assets/badgeArt/workbench + components/ 14 个界面组件）
  components/ui/: 组件库源码（64 个 coss 组件 + DatePicker/Icon），一文件一组件（66 个 tsx 文件 + entrance/motion/overlay/utils/icons-data 5 个 ts 文件）
  gallery/: 画廊调试页（左栏品牌墙 + 顶栏分类 + 卡片网格 + 详情舞台），演示分册五册，仅由 :gallery 源码入口启动
  editor/: VS Code 风格代码编辑器页（EditorApp + theme/workspace/settings/git/ai + components/ 10 个界面组件 + data/notes 笔记内容）
  bridge/: Go/TSX 桥包（kubai 图标桥与符号表 + editor_bridge.go 的 pally/native Git/Agent/模型桥 + jimo/ 即墨原生 Markdown 编辑器子包）
  :gallery/: 独立源码项目（nsgo dev :gallery 挂载 GalleryApp，持有独立 go.mod 与本地模块替换）
  scripts/: 生成脚本、静态门禁与开发启动脚本（kubai 图标名表与 Go 符号映射生成、lint-static 结构门禁、dev-gallery.sh，3 个文件）
  .agents/skills/: 随仓编程技能（nsgo 规范与 transitions-dev/transitions-polish 动效配方）

config:
  nsgo.yaml: 应用名 Pally、id dev.pally.app、主题文件与 macOS 构建目标
  theme.yaml: 设计令牌（中性色，明/暗两套，radius 10）
  App.tsx: 默认入口，挂载 MavisApp，首屏为 MiniMax Code 对话页复刻（VS Code 风格编辑器仍在 editor/）
  Gallery.tsx: 画廊根入口，挂载 GalleryApp，与 App.tsx 同级以自动加载根 nsgo.yaml 与 theme.yaml
  main.go: 嵌入 TSX 源码（mavis/、mavis/components/、editor/、editor/components/、editor/data/、components/ui/、gallery/）并挂载 App.tsx（PALLY_GALLERY=1 时挂载 Gallery.tsx 享原生 TSX 热更新），注册 pkg/editor、pkg/diff、pkg/terminal，窗口 1440×900
  :gallery/nsgo.yaml: 画廊项目配置，主题指向父目录 theme.yaml
  :gallery/go.mod: 画廊独立模块，replace pally => .. 复用桥包与主仓源码
  scripts/dev-gallery.sh: 从仓库根以 PALLY_GALLERY=1 nsgo dev 启动画廊（原生 TSX 热更新）
  go.mod: 固定 NSGo、nsgo-icons-kubai 与 nsgo-tsx
