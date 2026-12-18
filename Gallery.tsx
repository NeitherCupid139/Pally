// [INPUT]: 依赖 ./gallery/GalleryApp 组件与 nsgo 运行时
// [OUTPUT]: 挂载 Pally 画廊调试应用
// [POS]: 仓库根画廊 TSX 入口。与 App.tsx 同级以读取根 nsgo.yaml 与 theme.yaml，由 main.go 在 PALLY_GALLERY=1 时挂载并享原生 TSX 热更新。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { mount } from "nsgo";
import { GalleryApp } from "./gallery/GalleryApp";

mount(GalleryApp);
