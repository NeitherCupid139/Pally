// [INPUT]: 依赖 ./mavis/MavisApp 与 nsgo 运行时
// [OUTPUT]: 挂载 Pally 默认应用（口语对话语音助手）
// [POS]: 默认入口。MavisApp 提供口语对话语音助手工作台（语音/文字双模聊天流、场景/词本/复盘、默认收起的提词与对照抽屉）；画廊由 :gallery 单独启动。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { mount } from "nsgo";
import { MavisApp } from "./mavis/MavisApp";

mount(MavisApp);
