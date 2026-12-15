// [INPUT]: 依赖 ../gallery/GalleryApp 组件与 nsgo 运行时
// [OUTPUT]: 挂载 Pally 画廊调试应用
// [POS]: :gallery 源码项目的 TSX 入口。只为 nsgo dev :gallery 提供组件画廊，默认应用不引用此文件。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { mount } from "nsgo";
import { GalleryApp } from "../gallery/GalleryApp";

mount(GalleryApp);
