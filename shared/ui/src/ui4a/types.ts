// UI4A-NSH 协议与 Action Contract 类型定义。
//
// 源自 Mind Lab UI4A（UI for Agent）核心心智模型：
//   import + component + state + action
// 模型直接书写面向 NSH 的 TSX，从受控白名单注册表（$pally/ui、nsh）导入原语；
// 所有用户手势通过结构化 Action Contract 流转（Origin / State / Execution / NoAI 可见性边界）。

import type { JSX } from "nsh";

/** Action 触发来源。 */
export interface UI4AActionOrigin {
	surfaceId: string;
	componentId?: string;
}

/** Action 执行模式：本地处理 或 回传给 Agent 作为下一轮结构化事件。 */
export type UI4AActionExecution = "local" | "agent";

/** 经由 NoAI 边界过滤后的结构化 Action 事件。 */
export interface UI4AActionContract {
	name: string;
	origin: UI4AActionOrigin;
	/** 允许跨过边界送给模型的状态字段（已剔除 NoAI 字段）。 */
	state: Record<string, unknown>;
	/** 被标记为 NoAI、仅保留在本地的字段名列表（供审计可见，不透传值）。 */
	redactedKeys: string[];
	execution: UI4AActionExecution;
	userMessage?: string;
	timestamp: string;
}

/** `action(...)` 声明入参。 */
export interface UI4AActionOptions {
	componentId?: string;
	state?: Record<string, unknown>;
	/** 明确留在本地、不发给模型的字段名。 */
	noai?: string[];
	execution?: UI4AActionExecution;
	userMessage?: string;
}

/** UI4A 宿主上下文：由聊天消息流或画廊注入。 */
export interface UI4AHost {
	surfaceId: string;
	onAction?: (contract: UI4AActionContract) => void;
}

/** 切分后的消息片段：普通 Markdown 文本或 ```ui4a/tsx 活组件块。 */
export type UI4AMessageSegment =
	| { kind: "text"; content: string }
	| { kind: "ui4a"; code: string; closed: boolean; blockIndex: number };

/** 编译/求值结果。 */
export type UI4AEvalResult =
	| { ok: true; render: () => JSX.Element; imports: string[]; partial: boolean }
	| { ok: false; error: string; stage: "security" | "syntax" | "runtime" };
