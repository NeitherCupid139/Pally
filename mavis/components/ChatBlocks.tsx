// [INPUT]: 依赖 ../../components/ui 的 tool-call/code-block/diff-block/citation/context-meter/message-actions/approval-card
// [OUTPUT]: 统一转出 7 个对话内富组件与类型，保持单一真相源
// [POS]: mavis/components 的兼容转出层。画廊与主页均共享 components/ui 下的唯一组件实现。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
export { ApprovalCard } from "../../components/ui/approval-card";
export { CitationRow, type CitationItem } from "../../components/ui/citation";
export { CodeBlockCard, type CodeBlockCardProps } from "../../components/ui/code-block";
export { ContextMeter } from "../../components/ui/context-meter";
export { DiffBlockCard, type DiffLine } from "../../components/ui/diff-block";
export { MessageActions } from "../../components/ui/message-actions";
export { ToolCallRow, type ToolCallRowProps } from "../../components/ui/tool-call";
