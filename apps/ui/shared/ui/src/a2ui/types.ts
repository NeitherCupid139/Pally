// A2UI (https://a2ui.org/) NSH 协议类型定义。
// 兼容 A2UI v1.0 / v0.9（createSurface / updateComponents / updateDataModel / deleteSurface）
// 与 v0.8 遗留格式（beginRendering / surfaceUpdate / dataModelUpdate）。

export const A2UI_BASIC_CATALOG_V1 = "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json";
export const A2UI_BASIC_CATALOG_V09 = "https://a2ui.org/specification/v0_9/catalogs/basic/catalog.json";

/** 动态值：字面量、JSON Pointer 绑定（@path / path）、或渲染端函数调用（@call / call）。 */
export type A2UIDynamicValue<T = unknown> =
	| T
	| { "@path": string }
	| { path: string }
	| { "@call": string; args?: Record<string, unknown> }
	| { call: string; args?: Record<string, unknown> }
	| { literalString: string }
	| { literalNumber: number }
	| { literalBoolean: boolean }
	| { literalArray: unknown[] };

/** 子节点列表：静态 ID 数组，或按 DataModel 集合路径展开的动态模板。 */
export type A2UIChildList =
	| string[]
	| { explicitList: string[] }
	| { path: string; componentId: string }
	| { dataBinding: string; componentId: string };

/** 组件校验规则（@checks / checks）。 */
export interface A2UICheckRule {
	condition: A2UIDynamicValue<boolean>;
	message: string;
}

/** Button 触发的协议动作：支持服务端事件（event / name+context）或本地函数调用（functionCall）。 */
export interface A2UIActionSpec {
	/** v0.9 / v1.0 事件动作 */
	event?: {
		name: string;
		context?: Record<string, A2UIDynamicValue>;
	};
	/** v0.8 / 简写事件动作 */
	name?: string;
	context?:
		| Record<string, A2UIDynamicValue>
		| Array<{ key: string; value: A2UIDynamicValue }>;
	/** v1.0 本地函数动作（如 openUrl） */
	functionCall?: {
		"@call"?: string;
		call?: string;
		args?: Record<string, A2UIDynamicValue>;
	};
}

/** 归一化后的扁平 A2UI 组件节点（v0.9 / v1.0 标准形态）。 */
export interface A2UIComponentNode {
	id: string;
	component: string;
	weight?: number;
	"@checks"?: A2UICheckRule[];
	checks?: A2UICheckRule[];
	[prop: string]: unknown;
}

/** Surface 主题配置（createSurface.theme / beginRendering.styles）。 */
export interface A2UITheme {
	primaryColor?: string;
	font?: string;
	[key: string]: unknown;
}

/** 单个解析后的 A2UI Surface 状态。 */
export interface A2UISurfaceModel {
	surfaceId: string;
	catalogId: string;
	rootId: string;
	ready: boolean;
	theme: A2UITheme;
	components: Map<string, A2UIComponentNode>;
	initialData: Record<string, unknown>;
	dataOps: Array<{ path: string; value: unknown; remove?: boolean }>;
}

/** 客户端回传给 Agent 的标准 A2UI userAction 载荷。 */
export interface A2UIUserAction {
	name: string;
	surfaceId: string;
	sourceComponentId: string;
	timestamp: string;
	context: Record<string, unknown>;
}

/** Markdown 文本切分结果：普通文本段 vs ```a2ui 围栏块。 */
export type A2UIMessageSegment =
	| { kind: "text"; content: string }
	| { kind: "a2ui"; payload: string; closed: boolean; blockIndex: number };
