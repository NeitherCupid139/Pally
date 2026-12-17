module: bridge/jimo/
level: L2
parent: bridge/CLAUDE.md
members:
  editor.go: 注册 pally/jimo.JimoEditor 原生组件，集成即墨即时排版写作、格式工具栏、源码切换、查找替换、专注/打字机模式、链接弹窗、选区气泡与 HTML 导出
  markdown.go: 接入 nsgo-dev/jimo 的 manuscript 无损 Markdown 往返引擎、CJK 行内输入规则、双向文本块视图、跨标记查找、字数统计与 Goldmark HTML 导出
  highlight.go: 接入 nsgo-dev/jimo 的 Chroma 代码块语法高亮插件，按 codeBlock 增量缓存 UTF-16 装饰区间并支持明暗两套配色
[PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
