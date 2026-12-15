module: :gallery/
level: L2
parent: CLAUDE.md
members:
  main.go: 画廊独立 Go 入口。entry 用变量持有以避开 TSX 预编译扫描，运行时从父目录源码现场编译 :gallery/GalleryApp.tsx；空导入 bridge 注册全部 TSX 桥
  GalleryApp.tsx: 画廊 TSX 入口。相对导入 ../gallery/GalleryApp 并 mount；只服务 nsgo dev :gallery，默认应用不引用
  nsgo.yaml: 画廊项目身份 dev.pally.gallery，本地开发目标 native，主题复用父目录 theme.yaml
  go.mod: 独立模块 pallygallery，replace pally => .. 复用 bridge 与父仓源码，并声明 nsgo-tsx tool
  go.sum: 独立模块的依赖校验和，由 go mod tidy 生成
  tsconfig.json: 继承父目录生成声明，覆盖画廊入口与父目录组件/工作区源码，供 nsgo check :gallery 类型检查
[PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
