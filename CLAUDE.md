project: Pally - NSGo TSX 组件库与画廊调试页（macOS 原生，Web 同源可构建）
stack: NSGo 0.6.0 + TSX + Tailwind 风格类 + Go 1.27

directory:
  components/ui/: 组件库源码（56 个 coss 组件 + DatePicker/Icon），一文件一组件（58 个文件 + icons-data.ts 数据文件）
  gallery/: 画廊调试页（左栏品牌墙 + 顶栏分类 + 卡片网格 + 详情舞台），演示分册四册
  chat/: Chat UI 家族（会话/消息/气泡/输入框/时间线件）、群聊演示页与灵感工作台（画板列表/真实 Agent 改稿/多模式角色阵容）
  scripts/: 生成脚本与静态门禁（kubai 图标名表与 Go 符号映射生成、lint-static 空回调、弹层动画与画廊侧栏结构门禁，2 个文件）
  .agents/skills/nsgo/: NSGo 编程技能（agent 规范，随仓）

config:
  nsgo.yaml: 应用名 Pally、id dev.pally.app、主题文件与 macOS 构建目标
  theme.yaml: 设计令牌（中性色，明/暗两套，radius 10）
  main.go: 嵌入全部 TSX 源码并挂载 App.tsx，窗口 1440×900
  kubai_bridge.go: 注册 nsgo-icons-kubai 的 Icon 组件为 TSX 模块 "kubai"（符号映射在 kubai_symbols_gen.go）
  agent_bridge.go: 注册 pally/agent.askAgent 异步函数，按 backend 通过 ACP stdio 驱动 Pi/OpenCode/Claude Code/Codex；提示词注入目标技术栈并返回实现代码；无 HTTP 与密钥
  go.mod: 固定 NSGo 版本，nsgo 命令优先级以模块锁定为准
