module: bridge/
level: L2
parent: CLAUDE.md
members:
  agent_bridge.go: Go/TSX ACP 边界，向 pally/agent 注册 askAgent/askAnnotation/generateQuiz/gradeAnswer；经 stdio 子进程走固定 JSON 契约，无 HTTP 与密钥落盘
  fsrs_bridge.go: Go/TSX 间隔重复边界，向 pally/fsrs 注册 newCard/preview/review/retrievability；直接复用开源 go-fsrs/v3 算法
  kubai_bridge.go: Go/TSX 图标边界，向 kubai 注册 Icon；name 经同包符号表解析，color 为 #RRGGBB accent
  kubai_symbols_gen.go: 图标名到 kubai 惰性访问器的生成映射，由 scripts/gen-kubai-symbols.mjs 维护，仅供 kubai_bridge.go 使用
  mdx_editor_bridge.go: Go/TSX MDX 富文本渲染桥，向 pally/mdx 注册 MdxEditor 与 setNodeAttrs/deleteNodeAt；在 ui/richeditor 上透出自定义 NodeViews 并支持卡片原地编辑与删除
  storage_bridge.go: Go/TSX 托管持久化边界，向 pally/storage 注册 loadState/saveState/appendReviewLog；数据托管在应用专属目录内（SQLite + 章节 .mdx 文件）
  studio_picker_bridge.go: Go/TSX 文件边界，向 pally/studio 注册 FilePicker；把 core.PickFiles 结果转成 TSX 事件，路径仅作本地引用
[PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
