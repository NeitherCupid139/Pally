module: bridge/
level: L2
parent: CLAUDE.md
members:
  agent_bridge.go: Go/TSX ACP 边界，向 pally/agent 注册 askAgent；按 backend 走 stdio 子进程，回传标题、摘要、三色板、标签与代码；无 HTTP 与密钥落盘
  kubai_bridge.go: Go/TSX 图标边界，向 kubai 注册 Icon；name 经同包符号表解析，color 为 #RRGGBB accent，根盒按 kubai 画布比例放宽防裁剪
  kubai_symbols_gen.go: 图标名到 kubai 惰性访问器的生成映射，由 scripts/gen-kubai-symbols.mjs 维护，仅供 kubai_bridge.go 使用
  studio_picker_bridge.go: Go/TSX 文件边界，向 pally/studio 注册 FilePicker；把 core.PickFiles 结果转成 TSX 事件，路径仅作本地引用
[PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
