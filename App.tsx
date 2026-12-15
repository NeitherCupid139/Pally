// [INPUT]: 依赖 ./chat/ChatApp 的书籍工作区与 nsgo 运行时
// [OUTPUT]: 挂载 Pally 默认应用
// [POS]: 默认入口。ChatApp 首屏是探索主页，建书后进入书籍工作台；画廊由 :gallery 源码项目单独启动。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { mount } from "nsgo";
import { ChatApp } from "./chat/ChatApp";

mount(ChatApp);
