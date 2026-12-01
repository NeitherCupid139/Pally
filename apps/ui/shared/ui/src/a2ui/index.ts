// A2UI (https://a2ui.org/) NSH 实现统一导出入口。

export { A2UISurface } from "./surface";
export { createA2UIRenderContext, renderA2UINode, type A2UIRenderContext } from "./catalog";
export {
	A2UIDataModel,
	evaluateChecks,
	evaluateFunction,
	extractBoundPath,
	isSafeExternalUrl,
	isSafeMediaUrl,
	resolveDynamic,
	resolvePointerSegments,
	type A2UIEvalScope,
} from "./data-model";
export { buildA2UISurfaces, extractA2UIBlocks, parseRawA2UIMessages } from "./parser";
export {
	A2UI_BASIC_CATALOG_V09,
	A2UI_BASIC_CATALOG_V1,
	type A2UIActionSpec,
	type A2UICheckRule,
	type A2UIChildList,
	type A2UIComponentNode,
	type A2UIDynamicValue,
	type A2UIMessageSegment,
	type A2UISurfaceModel,
	type A2UITheme,
	type A2UIUserAction,
} from "./types";
