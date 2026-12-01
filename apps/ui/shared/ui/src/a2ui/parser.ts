// A2UI 消息解析器：提取 ```a2ui 围栏块、解析 JSONL / JSON 数组消息，
// 并将 v1.0 / v0.9 / v0.8 消息归一化为统一的 A2UISurfaceModel 列表。

import {
	A2UI_BASIC_CATALOG_V1,
	type A2UIComponentNode,
	type A2UIMessageSegment,
	type A2UISurfaceModel,
	type A2UITheme,
} from "./types";

const A2UI_FENCE_OPEN = /^```(?:a2ui(?:\/(?:jsonl|json))?)\s*$/i;
const FENCE_CLOSE = /^```\s*$/;

/** 从 Markdown 正文中切分出普通文本与 ```a2ui（支持 ```a2ui/jsonl、```a2ui/json 与流式未闭合块）。 */
export function extractA2UIBlocks(markdown: string): A2UIMessageSegment[] {
	const segments: A2UIMessageSegment[] = [];
	const lines = markdown.split(/\r?\n/);
	let textBuf: string[] = [];
	let a2uiBuf: string[] | null = null;
	let blockIndex = 0;

	const flushText = () => {
		const joined = textBuf.join("\n").trim();
		if (joined) segments.push({ kind: "text", content: joined });
		textBuf = [];
	};

	for (const line of lines) {
		if (a2uiBuf === null) {
			if (A2UI_FENCE_OPEN.test(line.trim())) {
				flushText();
				a2uiBuf = [];
			} else {
				textBuf.push(line);
			}
		} else if (FENCE_CLOSE.test(line.trim())) {
			segments.push({
				kind: "a2ui",
				payload: a2uiBuf.join("\n"),
				closed: true,
				blockIndex: blockIndex++,
			});
			a2uiBuf = null;
		} else {
			a2uiBuf.push(line);
		}
	}

	if (a2uiBuf !== null) {
		segments.push({
			kind: "a2ui",
			payload: a2uiBuf.join("\n"),
			closed: false,
			blockIndex: blockIndex++,
		});
	} else {
		flushText();
	}

	return segments;
}

/** 将 v0.8 的 typed contents 邻接表递归转换为普通 JSON 对象。 */
function decodeV08Contents(entries: unknown): Record<string, unknown> {
	const out: Record<string, unknown> = {};
	if (!Array.isArray(entries)) return out;
	for (const item of entries) {
		if (typeof item !== "object" || item === null) continue;
		const rec = item as Record<string, unknown>;
		const key = typeof rec.key === "string" ? rec.key : "";
		if (!key) continue;
		if ("valueString" in rec) out[key] = rec.valueString;
		else if ("valueNumber" in rec) out[key] = rec.valueNumber;
		else if ("valueBoolean" in rec) out[key] = rec.valueBoolean;
		else if ("valueMap" in rec) out[key] = decodeV08Contents(rec.valueMap);
		else if ("value" in rec) out[key] = rec.value;
	}
	return out;
}

/** 归一化单个组件对象：同时支持 v0.9/v1.0 扁平对象与 v0.8 嵌套包装对象。 */
function normalizeComponent(raw: unknown): A2UIComponentNode | null {
	if (typeof raw !== "object" || raw === null) return null;
	const rec = raw as Record<string, unknown>;
	const id = typeof rec.id === "string" ? rec.id.trim() : "";
	if (!id) return null;

	// v0.9 / v1.0 扁平形态：{ id, component: "Text", ...props }
	if (typeof rec.component === "string" && rec.component.trim()) {
		const { id: _id, component, ...rest } = rec;
		return { id, component: component.trim(), ...rest };
	}

	// v0.8 包装形态：{ id, component: { Text: { ...props } } }
	if (typeof rec.component === "object" && rec.component !== null) {
		const wrapper = rec.component as Record<string, unknown>;
		const keys = Object.keys(wrapper);
		if (keys.length === 1) {
			const typeName = keys[0]!;
			const inner = wrapper[typeName];
			const props = typeof inner === "object" && inner !== null ? (inner as Record<string, unknown>) : {};
			const weight = typeof rec.weight === "number" ? rec.weight : undefined;
			return {
				id,
				component: typeName,
				...(weight !== undefined ? { weight } : {}),
				...props,
			};
		}
	}

	return null;
}

/** 从一段原始文本（JSONL、JSON 数组、或单个 JSON 对象）中解析出 A2UI 消息对象列表。 */
export function parseRawA2UIMessages(raw: string): {
	messages: Array<Record<string, unknown>>;
	parseError: string | null;
} {
	const trimmed = raw.trim();
	if (!trimmed) return { messages: [], parseError: null };

	// 1. 先尝试整体 JSON 解析（支持 v1.0 文档里的 JSON 数组或单对象消息）
	if (trimmed.startsWith("[") || (trimmed.startsWith("{") && !trimmed.includes("\n{"))) {
		try {
			const parsed = JSON.parse(trimmed);
			if (Array.isArray(parsed)) {
				return {
					messages: parsed.filter((x): x is Record<string, unknown> => typeof x === "object" && x !== null),
					parseError: null,
				};
			}
			if (typeof parsed === "object" && parsed !== null) {
				return { messages: [parsed as Record<string, unknown>], parseError: null };
			}
		} catch {
			// 继续尝试 JSONL 逐行解析（流式未闭合 JSON 数组也会回落到逐对象扫描）
		}
	}

	// 2. JSONL 逐行解析（A2UI 标准线格式：每行一个 JSON 对象）
	const messages: Array<Record<string, unknown>> = [];
	const lines = trimmed.split(/\r?\n/);
	let lastErr: string | null = null;
	let multiLineBuf = "";

	for (const rawLine of lines) {
		const line = rawLine.trim();
		if (!line || line === "[" || line === "]" || line === ",") continue;
		const clean = line.endsWith(",") ? line.slice(0, -1).trim() : line;
		const candidate = multiLineBuf ? `${multiLineBuf}\n${clean}` : clean;
		try {
			const obj = JSON.parse(candidate);
			if (typeof obj === "object" && obj !== null && !Array.isArray(obj)) {
				messages.push(obj as Record<string, unknown>);
				multiLineBuf = "";
				lastErr = null;
			} else if (Array.isArray(obj)) {
				for (const item of obj) {
					if (typeof item === "object" && item !== null) {
						messages.push(item as Record<string, unknown>);
					}
				}
				multiLineBuf = "";
				lastErr = null;
			}
		} catch (err) {
			multiLineBuf = candidate;
			lastErr = err instanceof Error ? err.message : "JSON 解析失败";
		}
	}

	return {
		messages,
		parseError: messages.length === 0 ? lastErr : null,
	};
}

/** 将 A2UI 消息流归约为 Surface 模型列表（支持多 Surface 与增量更新）。 */
export function buildA2UISurfaces(raw: string, fallbackSurfaceId = "main"): {
	surfaces: A2UISurfaceModel[];
	error: string | null;
} {
	const { messages, parseError } = parseRawA2UIMessages(raw);
	if (messages.length === 0) {
		return { surfaces: [], error: parseError };
	}

	const map = new Map<string, A2UISurfaceModel>();

	const ensureSurface = (surfaceId: string): A2UISurfaceModel => {
		const sid = surfaceId || fallbackSurfaceId;
		let s = map.get(sid);
		if (!s) {
			s = {
				surfaceId: sid,
				catalogId: A2UI_BASIC_CATALOG_V1,
				rootId: "root",
				ready: true,
				theme: {},
				components: new Map(),
				initialData: {},
				dataOps: [],
			};
			map.set(sid, s);
		}
		return s;
	};

	const ingestComponents = (surface: A2UISurfaceModel, list: unknown) => {
		if (!Array.isArray(list)) return;
		for (const item of list) {
			const node = normalizeComponent(item);
			if (node) surface.components.set(node.id, node);
		}
	};

	for (const msg of messages) {
		// v0.9 / v1.0: createSurface
		if (typeof msg.createSurface === "object" && msg.createSurface !== null) {
			const cs = msg.createSurface as Record<string, unknown>;
			const sid = typeof cs.surfaceId === "string" ? cs.surfaceId : fallbackSurfaceId;
			const surface = ensureSurface(sid);
			if (typeof cs.catalogId === "string" && cs.catalogId.trim()) {
				surface.catalogId = cs.catalogId.trim();
			}
			if (typeof cs.root === "string" && cs.root.trim()) {
				surface.rootId = cs.root.trim();
			}
			if (typeof cs.theme === "object" && cs.theme !== null) {
				surface.theme = { ...surface.theme, ...(cs.theme as A2UITheme) };
			}
			if (Array.isArray(cs.components)) {
				ingestComponents(surface, cs.components);
			}
			if (typeof cs.dataModel === "object" && cs.dataModel !== null) {
				surface.dataOps.push({ path: "/", value: cs.dataModel });
			}
			surface.ready = true;
			continue;
		}

		// v0.9 / v1.0: updateComponents
		if (typeof msg.updateComponents === "object" && msg.updateComponents !== null) {
			const uc = msg.updateComponents as Record<string, unknown>;
			const sid = typeof uc.surfaceId === "string" ? uc.surfaceId : fallbackSurfaceId;
			const surface = ensureSurface(sid);
			ingestComponents(surface, uc.components);
			continue;
		}

		// v0.9 / v1.0: updateDataModel
		if (typeof msg.updateDataModel === "object" && msg.updateDataModel !== null) {
			const ud = msg.updateDataModel as Record<string, unknown>;
			const sid = typeof ud.surfaceId === "string" ? ud.surfaceId : fallbackSurfaceId;
			const surface = ensureSurface(sid);
			const path = typeof ud.path === "string" && ud.path.trim() ? ud.path.trim() : "/";
			if ("value" in ud) {
				surface.dataOps.push({ path, value: ud.value });
			} else {
				surface.dataOps.push({ path, value: undefined, remove: true });
			}
			continue;
		}

		// v0.8: surfaceUpdate
		if (typeof msg.surfaceUpdate === "object" && msg.surfaceUpdate !== null) {
			const su = msg.surfaceUpdate as Record<string, unknown>;
			const sid = typeof su.surfaceId === "string" ? su.surfaceId : fallbackSurfaceId;
			const surface = ensureSurface(sid);
			ingestComponents(surface, su.components);
			continue;
		}

		// v0.8: dataModelUpdate
		if (typeof msg.dataModelUpdate === "object" && msg.dataModelUpdate !== null) {
			const du = msg.dataModelUpdate as Record<string, unknown>;
			const sid = typeof du.surfaceId === "string" ? du.surfaceId : fallbackSurfaceId;
			const surface = ensureSurface(sid);
			const rawPath = typeof du.path === "string" ? du.path.trim() : "";
			const path = rawPath ? (rawPath.startsWith("/") ? rawPath : `/${rawPath}`) : "/";
			const decoded = decodeV08Contents(du.contents);
			surface.dataOps.push({ path, value: decoded });
			continue;
		}

		// v0.8: beginRendering
		if (typeof msg.beginRendering === "object" && msg.beginRendering !== null) {
			const br = msg.beginRendering as Record<string, unknown>;
			const sid = typeof br.surfaceId === "string" ? br.surfaceId : fallbackSurfaceId;
			const surface = ensureSurface(sid);
			if (typeof br.root === "string" && br.root.trim()) {
				surface.rootId = br.root.trim();
			}
			if (typeof br.catalogId === "string" && br.catalogId.trim()) {
				surface.catalogId = br.catalogId.trim();
			}
			if (typeof br.styles === "object" && br.styles !== null) {
				surface.theme = { ...surface.theme, ...(br.styles as A2UITheme) };
			}
			surface.ready = true;
			continue;
		}

		// v0.8 / v0.9 / v1.0: deleteSurface
		if (typeof msg.deleteSurface === "object" && msg.deleteSurface !== null) {
			const ds = msg.deleteSurface as Record<string, unknown>;
			const sid = typeof ds.surfaceId === "string" ? ds.surfaceId : "";
			if (sid) map.delete(sid);
		}
	}

	return {
		surfaces: Array.from(map.values()).filter((s) => s.components.size > 0),
		error: null,
	};
}
