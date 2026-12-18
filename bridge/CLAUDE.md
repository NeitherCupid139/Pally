module: bridge/
level: L2
parent: CLAUDE.md
members:
  kubai_bridge.go: Go/TSX 图标边界，向 kubai 注册 Icon；name 经同包符号表解析，color 为 #RRGGBB accent，支持 hovered 外部驱动动效
  kubai_symbols_gen.go: 图标名到 kubai 惰性访问器的生成映射，由 scripts/gen-kubai-symbols.mjs 维护，仅供 kubai_bridge.go 使用
  editor_bridge.go: 注册 pally/native 模块：工作区根与运行环境、真实 Git 状态/历史/show/diff/提交/冲突、读写仓库文件、探测并直接调用本机 Claude Code/Codex/OpenCode/Gemini CLI 与内置 OpenAI/Anthropic/Ollama 对话、LSP 补全入口
  lsp_bridge.go: 基于 go.lsp.dev/protocol + jsonrpc2 的 LSP 客户端，按语言启动 gopls/typescript-language-server/pyright-langserver/rust-analyzer 通过 stdio 获取补全，未安装时退回文档内标识符补全
  lsp_bridge_test.go: 用进程内假 LSP 服务器验证初始化、didOpen/didChange 与补全转换，及兜底补全
  jimo/: 即墨（nsgo-dev/jimo）原生 Markdown 编辑器子包，向 TSX 注册 pally/jimo.JimoEditor
[PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
