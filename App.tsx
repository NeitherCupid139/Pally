// [INPUT]: 依赖 ./mavis/MavisApp 的 MiniMax Code 对话页复刻与 nsgo 运行时
// [OUTPUT]: 挂载 Pally 默认应用（MiniMax Code 对话页 1:1 复刻）
// [POS]: 默认入口。MavisApp 提供左侧任务导航/顶栏/会话流与输入区/右侧工作区浮层；VS Code 风格编辑器仍在 editor/，画廊由 :gallery 单独启动。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { mount } from "nsgo";
import { MavisApp } from "./mavis/MavisApp";

mount(MavisApp);
