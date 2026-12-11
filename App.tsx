// [INPUT]: 依赖 ./components/ui 的组件与 nsgo 运行时
// [OUTPUT]: 挂载 Pally 画廊应用
// [POS]: 应用入口。画廊页在 ./gallery，Chat 在 ./chat。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { mount } from "nsgo";
import { GalleryApp } from "./gallery/GalleryApp";

mount(GalleryApp);
