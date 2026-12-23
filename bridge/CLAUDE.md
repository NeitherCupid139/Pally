module: bridge/
level: L2
parent: CLAUDE.md
members:
  kubai_bridge.go: Go/TSX 图标边界，向 kubai 注册 Icon；name 经同包符号表解析，color 为 #RRGGBB accent，支持 hovered 外部驱动动效
  kubai_symbols_gen.go: 图标名到 kubai 惰性访问器的生成映射，由 scripts/gen-kubai-symbols.mjs 维护，仅供 kubai_bridge.go 使用
  voice_bridge.go: Go/TSX 语音对话桥，向 "pally/voice" 注册异步服务托管（speech.cpp 与 llama-server）、实时 VAD、TTS LRU 缓存、录音/ASR/对话/TTS/原生播放/健康检查、配置读写与路径查询函数
[PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
