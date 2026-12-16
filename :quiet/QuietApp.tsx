// [INPUT]: 依赖 ../quiet/QuietApp 组件与 nsgo 运行时
// [OUTPUT]: 挂载 Pally Quiet 复刻应用
// [POS]: :quiet 源码项目的 TSX 入口。只为 nsgo dev :quiet 提供独立 Quiet 编辑器复刻页，默认应用不引用此文件。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { mount } from "nsgo";
import { QuietApp } from "../quiet/QuietApp";

mount(QuietApp);
