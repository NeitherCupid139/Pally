// [INPUT]: 依赖 ../../components/ui/thinking-reasoning
// [OUTPUT]: 转出 ThinkingReasoning 与 ThinkingReasoningProps，保持单一真相源
// [POS]: mavis/components 的兼容转出层。画廊与主页共享 components/ui/thinking-reasoning.tsx。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
export { ThinkingReasoning, type ThinkingReasoningProps } from "../../components/ui/thinking-reasoning";
