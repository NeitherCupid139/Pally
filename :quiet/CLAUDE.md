module: :quiet/
level: L2
parent: CLAUDE.md
members:
  main.go: Quiet 复刻独立 Go 入口。entry 用变量持有以避开 TSX 预编译扫描，运行时从父目录源码现场编译 :quiet/QuietApp.tsx；空导入 bridge 注册全部 TSX 桥
  QuietApp.tsx: Quiet 复刻 TSX 入口。相对导入 ../quiet/QuietApp 并 mount；只服务 nsgo dev :quiet，默认应用不引用
  nsgo.yaml: Quiet 复刻项目身份 dev.pally.quiet，本地开发目标 native，主题复用父目录 theme.yaml
  go.mod: 独立模块 pallyquiet，replace pally => .. 复用 bridge 与父仓源码，并声明 nsgo-tsx tool
  go.sum: 独立模块的依赖校验和，由 go mod tidy 生成
  tsconfig.json: 继承父目录生成声明，覆盖复刻入口与 quiet/、components/ui/ 源码，供 nsgo check :quiet 类型检查
[PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
