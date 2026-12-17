// [INPUT]: 依赖 ./editor/EditorApp 的 VS Code 风格代码编辑器与 nsgo 运行时
// [OUTPUT]: 挂载 Pally 默认应用（VS Code 风格代码编辑器）
// [POS]: 默认入口。EditorApp 提供标题栏/活动栏/资源管理器/标签栏/代码编辑区/底部面板/状态栏；画廊由 :gallery 源码项目单独启动。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { mount } from "nsgo";
import { EditorApp } from "./editor/EditorApp";

mount(EditorApp);
