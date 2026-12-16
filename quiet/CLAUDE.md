module: quiet/
level: L2
parent: CLAUDE.md
members:
  QuietApp.tsx: Quiet 独立复刻页页面壳，组装侧栏文件夹树、顶栏面包屑、独立标题输入、搜索浮层、文档信息大纲与专注模式
  QuietEditor.tsx: Quiet 纸面正文编辑器，基于 NSGo RichEditor 提供斜杠菜单、块手柄转换、选区气泡条、图版与公式 NodeView
  quietExtensions.ts: 编辑内核扩展与纯函数层，定义 callout/math/mathBlock/figure 扩展、斜杠块表、$…$ 公式标记、顶层块定位与目录字数
  quietData.ts: Quiet 复刻页初始数据，提供文件夹树与信号生理等 15 篇 GFM Markdown 示例笔记
  quietTheme.ts: Quiet 复刻页本地设计令牌，明暗两套纸面/侧栏/代码/高亮块/图版色值与字体常量
[PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
