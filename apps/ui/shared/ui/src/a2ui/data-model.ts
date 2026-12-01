// A2UI 响应式 DataModel、JSON Pointer 读写与 v1.0 Basic Catalog 渲染端函数引擎。

import { signal } from "nsgo";
import type { A2UICheckRule, A2UIDynamicValue } from "./types";

export interface A2UIEvalScope {
	/** 当前集合模板迭代的基路径（如 "/items/0"），用于解析相对路径。 */
	basePath?: string;
	/** 当前集合模板迭代的 0-based 索引（供 @index 使用）。 */
	index?: number;
	/** 是否处于物理用户交互激活上下文（openUrl 强制校验）。 */
	userActivated?: boolean;
	/** 安全外链打开回调。 */
	openUrl?: (url: string) => void;
}

/** 解码 RFC 6901 JSON Pointer 段（~1 -> /, ~0 -> ~）。 */
function decodePointerToken(token: string): string {
	return token.replace(/~1/g, "/").replace(/~0/g, "~");
}

/** 将绝对或相对路径解析为规范化的 JSON Pointer 段数组。 */
export function resolvePointerSegments(path: string, basePath?: string): string[] {
	const raw = path.trim();
	if (!raw || raw === "/") return [];
	let full = raw;
	if (!raw.startsWith("/")) {
		const prefix = basePath && basePath !== "/" ? basePath.replace(/\/$/, "") : "";
		full = prefix ? `${prefix}/${raw}` : `/${raw}`;
	}
	return full
		.slice(1)
		.split("/")
		.filter((seg) => seg.length > 0)
		.map(decodePointerToken);
}

/** 按 JSON Pointer 段读取对象/数组中的值。 */
function readAt(root: unknown, segments: string[]): unknown {
	let cur: unknown = root;
	for (const seg of segments) {
		if (cur === null || cur === undefined) return undefined;
		if (Array.isArray(cur)) {
			const idx = Number(seg);
			if (!Number.isInteger(idx) || idx < 0 || idx >= cur.length) return undefined;
			cur = cur[idx];
		} else if (typeof cur === "object") {
			cur = (cur as Record<string, unknown>)[seg];
		} else {
			return undefined;
		}
	}
	return cur;
}

/** 不可变写入指定 JSON Pointer 路径，返回新的根对象。 */
function writeAt(root: unknown, segments: string[], value: unknown, remove = false): unknown {
	if (segments.length === 0) {
		if (remove) return {};
		if (typeof value === "object" && value !== null && !Array.isArray(value)) {
			return { ...(typeof root === "object" && root !== null && !Array.isArray(root) ? (root as Record<string, unknown>) : {}), ...(value as Record<string, unknown>) };
		}
		return value;
	}
	const [head, ...rest] = segments;
	const isArrIdx = Array.isArray(root) && /^\d+$/.test(head!);
	if (isArrIdx) {
		const idx = Number(head);
		const copy = [...(root as unknown[])];
		if (rest.length === 0) {
			if (remove) copy.splice(idx, 1);
			else copy[idx] = value;
		} else {
			copy[idx] = writeAt(copy[idx], rest, value, remove);
		}
		return copy;
	}

	const baseObj =
		typeof root === "object" && root !== null && !Array.isArray(root)
			? { ...(root as Record<string, unknown>) }
			: {};
	if (rest.length === 0) {
		if (remove) delete baseObj[head!];
		else baseObj[head!] = value;
	} else {
		baseObj[head!] = writeAt(baseObj[head!], rest, value, remove);
	}
	return baseObj;
}

/** 每个 A2UI Surface 独享的响应式数据模型（基于 NSH signal）。 */
export class A2UIDataModel {
	private readonly root = signal<Record<string, unknown>>({});

	constructor(ops: Array<{ path: string; value: unknown; remove?: boolean }> = []) {
		for (const op of ops) {
			this.apply(op.path, op.value, op.remove);
		}
	}

	snapshot(): Record<string, unknown> {
		return this.root();
	}

	get(path: string, basePath?: string): unknown {
		const segs = resolvePointerSegments(path, basePath);
		return readAt(this.root(), segs);
	}

	set(path: string, value: unknown, basePath?: string): void {
		const segs = resolvePointerSegments(path, basePath);
		this.root.update((prev) => {
			const next = writeAt(prev, segs, value, false);
			return typeof next === "object" && next !== null && !Array.isArray(next)
				? (next as Record<string, unknown>)
				: prev;
		});
	}

	remove(path: string, basePath?: string): void {
		const segs = resolvePointerSegments(path, basePath);
		this.root.update((prev) => {
			const next = writeAt(prev, segs, undefined, true);
			return typeof next === "object" && next !== null && !Array.isArray(next)
				? (next as Record<string, unknown>)
				: prev;
		});
	}

	apply(path: string, value: unknown, remove = false): void {
		if (remove) this.remove(path);
		else this.set(path, value);
	}
}

// ---------------------------------------------------------------------------
// URL 安全校验（遵循 A2UI v1.0 Basic Catalog 安全强制要求）
// ---------------------------------------------------------------------------

/** 校验媒体 URL（Image / Video / AudioPlayer）：仅允许 http / https / data / 同源相对路径。 */
export function isSafeMediaUrl(raw: unknown): string | null {
	if (typeof raw !== "string") return null;
	// 去除首尾空白与控制字符，以及内部 tab/CR/LF
	const stripped = raw.replace(/[\t\r\n]/g, "").trim();
	if (!stripped) return null;
	if (/^[\x00-\x1f]/.test(stripped)) return null;

	const lower = stripped.toLowerCase();
	if (lower.startsWith("https://") || lower.startsWith("http://")) {
		const rest = stripped.slice(lower.startsWith("https://") ? 8 : 7);
		if (!rest || rest.startsWith("/") || rest.startsWith("\\")) return null;
		return stripped;
	}
	if (lower.startsWith("data:")) {
		// 仅允许图片/音视频 data URL，拒绝 data:text/html 等
		if (/^data:(?:image|audio|video)\//i.test(stripped)) return stripped;
		return null;
	}
	// 拒绝其他显式协议（javascript:, file:, blob:, ftp:, vbscript: 等）
	if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(stripped)) return null;
	// 拒绝协议相对路径 //host 或 \\host
	const normalizedSlash = stripped.replace(/\\/g, "/");
	if (normalizedSlash.startsWith("//")) return null;
	return stripped;
}

/** 校验 openUrl 目标链接：严格仅允许 http:// 或 https://。 */
export function isSafeExternalUrl(raw: unknown): string | null {
	if (typeof raw !== "string") return null;
	const stripped = raw.replace(/[\t\r\n]/g, "").trim();
	if (!stripped) return null;
	const lower = stripped.toLowerCase();
	if (lower.startsWith("https://") || lower.startsWith("http://")) {
		const rest = stripped.slice(lower.startsWith("https://") ? 8 : 7);
		if (!rest || rest.startsWith("/") || rest.startsWith("\\")) return null;
		return stripped;
	}
	return null;
}

// ---------------------------------------------------------------------------
// 动态值解析与 14 个 A2UI Basic Catalog 渲染端函数
// ---------------------------------------------------------------------------

/** 提取动态绑定里的 JSON Pointer 路径（若为静态值则返回 null）。 */
export function extractBoundPath(val: unknown): string | null {
	if (typeof val !== "object" || val === null) return null;
	const rec = val as Record<string, unknown>;
	if (typeof rec["@path"] === "string") return rec["@path"];
	if (typeof rec.path === "string" && !("componentId" in rec)) return rec.path;
	return null;
}

/** 解析任意 A2UI DynamicValue（字面量 / @path / path / @call / call / v0.8 literal*）。 */
export function resolveDynamic(
	model: A2UIDataModel,
	val: A2UIDynamicValue,
	scope: A2UIEvalScope = {},
): unknown {
	if (val === null || val === undefined) return val;
	if (typeof val !== "object") return val;
	if (Array.isArray(val)) return val.map((item) => resolveDynamic(model, item, scope));

	const rec = val as Record<string, unknown>;
	if (typeof rec["@path"] === "string") return model.get(rec["@path"], scope.basePath);
	if (typeof rec.path === "string" && !("componentId" in rec)) {
		return model.get(rec.path, scope.basePath);
	}
	if ("literalString" in rec) return rec.literalString;
	if ("literalNumber" in rec) return rec.literalNumber;
	if ("literalBoolean" in rec) return rec.literalBoolean;
	if ("literalArray" in rec) return rec.literalArray;

	const fnName =
		typeof rec["@call"] === "string"
			? rec["@call"]
			: typeof rec.call === "string"
				? rec.call
				: null;
	if (fnName) {
		const rawArgs =
			typeof rec.args === "object" && rec.args !== null
				? (rec.args as Record<string, unknown>)
				: {};
		return evaluateFunction(model, fnName, rawArgs, scope);
	}

	return val;
}

/** 轻量 TR35 日期格式化（覆盖 yyyy/yy/MMMM/MMM/MM/M/dd/d/EEEE/E/HH/H/hh/h/mm/ss/a）。 */
function formatTR35Date(input: unknown, pattern: string): string {
	const d = input instanceof Date ? input : new Date(typeof input === "number" || typeof input === "string" ? input : NaN);
	if (Number.isNaN(d.getTime())) return String(input ?? "");

	const monthsShort = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
	const monthsLong = [
		"January", "February", "March", "April", "May", "June",
		"July", "August", "September", "October", "November", "December",
	];
	const daysShort = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
	const daysLong = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

	const pad2 = (n: number) => String(n).padStart(2, "0");
	const h24 = d.getHours();
	const h12 = h24 % 12 === 0 ? 12 : h24 % 12;

	return pattern.replace(
		/yyyy|yy|MMMM|MMM|MM|M|dd|d|EEEE|E|HH|H|hh|h|mm|ss|a/g,
		(tok) => {
			switch (tok) {
				case "yyyy": return String(d.getFullYear());
				case "yy": return String(d.getFullYear()).slice(-2);
				case "MMMM": return monthsLong[d.getMonth()] ?? "";
				case "MMM": return monthsShort[d.getMonth()] ?? "";
				case "MM": return pad2(d.getMonth() + 1);
				case "M": return String(d.getMonth() + 1);
				case "dd": return pad2(d.getDate());
				case "d": return String(d.getDate());
				case "EEEE": return daysLong[d.getDay()] ?? "";
				case "E": return daysShort[d.getDay()] ?? "";
				case "HH": return pad2(h24);
				case "H": return String(h24);
				case "hh": return pad2(h12);
				case "h": return String(h12);
				case "mm": return pad2(d.getMinutes());
				case "ss": return pad2(d.getSeconds());
				case "a": return h24 < 12 ? "AM" : "PM";
				default: return tok;
			}
		},
	);
}

/** 解析 formatString 插值块内的单个表达式（字面量、路径或具名参数函数调用）。 */
function evalInterpolationExpr(model: A2UIDataModel, expr: string, scope: A2UIEvalScope): unknown {
	const s = expr.trim();
	if (!s) return "";
	if ((s.startsWith("'") && s.endsWith("'")) || (s.startsWith("\"") && s.endsWith("\""))) {
		return s.slice(1, -1);
	}
	if (s === "true") return true;
	if (s === "false") return false;
	if (s === "null") return null;
	if (/^-?\d+(?:\.\d+)?$/.test(s)) return Number(s);

	// 函数调用：funcName(k1: v1, k2: v2)
	const fnMatch = /^(@?[A-Za-z_][A-Za-z0-9_]*)\(([\s\S]*)\)$/.exec(s);
	if (fnMatch) {
		const fnName = fnMatch[1]!;
		const argsBody = fnMatch[2]!.trim();
		const args: Record<string, unknown> = {};
		if (argsBody) {
			// 按顶层逗号切分具名参数
			let depth = 0;
			let quote: string | null = null;
			let start = 0;
			const parts: string[] = [];
			for (let i = 0; i < argsBody.length; i++) {
				const ch = argsBody[i]!;
				if (quote) {
					if (ch === quote && argsBody[i - 1] !== "\\") quote = null;
				} else if (ch === "'" || ch === "\"") {
					quote = ch;
				} else if (ch === "(" || ch === "{" || ch === "[") {
					depth++;
				} else if (ch === ")" || ch === "}" || ch === "]") {
					depth--;
				} else if (ch === "," && depth === 0) {
					parts.push(argsBody.slice(start, i).trim());
					start = i + 1;
				}
			}
			const tail = argsBody.slice(start).trim();
			if (tail) parts.push(tail);

			for (const p of parts) {
				const colon = p.indexOf(":");
				if (colon > 0) {
					const k = p.slice(0, colon).trim();
					const vRaw = p.slice(colon + 1).trim();
					const inner = vRaw.startsWith("${") && vRaw.endsWith("}") ? vRaw.slice(2, -1) : vRaw;
					args[k] = evalInterpolationExpr(model, inner, scope);
				}
			}
		}
		return evaluateFunction(model, fnName, args, scope);
	}

	// 默认视为 JSON Pointer 路径（绝对或相对）
	return model.get(s, scope.basePath);
}

/** formatString 核心插值引擎（支持 ${expression} 与转义 \${）。 */
function runFormatString(model: A2UIDataModel, template: string, scope: A2UIEvalScope): string {
	let out = "";
	let i = 0;
	while (i < template.length) {
		if (template[i] === "\\" && template.slice(i + 1, i + 3) === "${") {
			out += "${";
			i += 3;
			continue;
		}
		if (template[i] === "$" && template[i + 1] === "{") {
			let depth = 1;
			let j = i + 2;
			let quote: string | null = null;
			while (j < template.length && depth > 0) {
				const ch = template[j]!;
				if (quote) {
					if (ch === quote && template[j - 1] !== "\\") quote = null;
				} else if (ch === "'" || ch === "\"") {
					quote = ch;
				} else if (ch === "{") {
					depth++;
				} else if (ch === "}") {
					depth--;
				}
				j++;
			}
			if (depth === 0) {
				const expr = template.slice(i + 2, j - 1);
				const val = evalInterpolationExpr(model, expr, scope);
				out += val === null || val === undefined ? "" : String(val);
				i = j;
				continue;
			}
		}
		out += template[i]!;
		i++;
	}
	return out;
}

/** 安全 regex 校验（遵循 A2UI 256 码点模式上限与 4096 码点值上限）。 */
function safeRegexTest(value: string, pattern: string): boolean {
	if ([...pattern].length > 256) return false;
	if ([...value].length > 4096) return false;
	// 拒绝反向引用、后行断言、命名捕获、Unicode 属性转义等不安全特性
	if (/\\[1-9k]|\\p\{|\\P\{|\(\?<[=!a-zA-Z_]/.test(pattern)) return false;
	try {
		return new RegExp(pattern, "u").test(value);
	} catch {
		return false;
	}
}

/** 执行 A2UI v1.0 Basic Catalog 渲染端函数。 */
export function evaluateFunction(
	model: A2UIDataModel,
	name: string,
	rawArgs: Record<string, unknown>,
	scope: A2UIEvalScope = {},
): unknown {
	const arg = (key: string) => resolveDynamic(model, rawArgs[key], scope);

	switch (name) {
		case "@index": {
			const base = typeof scope.index === "number" ? scope.index : 0;
			const offset = Number(arg("offset") ?? 0);
			return base + (Number.isFinite(offset) ? offset : 0);
		}
		case "formatString": {
			const tpl = String(arg("value") ?? "");
			return runFormatString(model, tpl, scope);
		}
		case "formatNumber": {
			const num = Number(arg("value"));
			if (!Number.isFinite(num)) return String(arg("value") ?? "");
			const decimals = arg("decimals");
			const grouping = arg("grouping") !== false;
			const opts: Intl.NumberFormatOptions = { useGrouping: grouping };
			if (typeof decimals === "number" && Number.isInteger(decimals) && decimals >= 0) {
				opts.minimumFractionDigits = decimals;
				opts.maximumFractionDigits = decimals;
			}
			try {
				return new Intl.NumberFormat(undefined, opts).format(num);
			} catch {
				return typeof decimals === "number" ? num.toFixed(decimals) : String(num);
			}
		}
		case "formatCurrency": {
			const num = Number(arg("value"));
			const currency = String(arg("currency") ?? "USD");
			if (!Number.isFinite(num)) return String(arg("value") ?? "");
			const decimals = arg("decimals");
			const grouping = arg("grouping") !== false;
			const opts: Intl.NumberFormatOptions = {
				style: "currency",
				currency,
				useGrouping: grouping,
			};
			if (typeof decimals === "number" && Number.isInteger(decimals) && decimals >= 0) {
				opts.minimumFractionDigits = decimals;
				opts.maximumFractionDigits = decimals;
			}
			try {
				return new Intl.NumberFormat(undefined, opts).format(num);
			} catch {
				return `${currency} ${typeof decimals === "number" ? num.toFixed(decimals) : num}`;
			}
		}
		case "formatDate": {
			const val = arg("value");
			const fmt = String(arg("format") ?? "yyyy-MM-dd");
			return formatTR35Date(val, fmt);
		}
		case "pluralize": {
			const num = Number(arg("value") ?? 0);
			const other = String(arg("other") ?? "");
			if (num === 0 && rawArgs.zero !== undefined) return String(arg("zero"));
			if (num === 1 && rawArgs.one !== undefined) return String(arg("one"));
			if (num === 2 && rawArgs.two !== undefined) return String(arg("two"));
			try {
				const cat = new Intl.PluralRules().select(num);
				if (rawArgs[cat] !== undefined) return String(arg(cat));
			} catch {
				// fallback to other
			}
			return other;
		}
		case "required": {
			const v = arg("value");
			if (v === null || v === undefined || v === "") return false;
			if (Array.isArray(v) && v.length === 0) return false;
			return true;
		}
		case "regex": {
			const v = String(arg("value") ?? "");
			const p = String(arg("pattern") ?? "");
			return safeRegexTest(v, p);
		}
		case "length": {
			const s = String(arg("value") ?? "");
			const min = arg("min");
			const max = arg("max");
			if (typeof min === "number" && s.length < min) return false;
			if (typeof max === "number" && s.length > max) return false;
			return true;
		}
		case "numeric": {
			const num = Number(arg("value"));
			if (!Number.isFinite(num)) return false;
			const min = arg("min");
			const max = arg("max");
			if (typeof min === "number" && num < min) return false;
			if (typeof max === "number" && num > max) return false;
			return true;
		}
		case "email": {
			const s = String(arg("value") ?? "");
			return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
		}
		case "and": {
			const vals = Array.isArray(rawArgs.values) ? rawArgs.values : [];
			return vals.every((item) => Boolean(resolveDynamic(model, item, scope)));
		}
		case "or": {
			const vals = Array.isArray(rawArgs.values) ? rawArgs.values : [];
			return vals.some((item) => Boolean(resolveDynamic(model, item, scope)));
		}
		case "not": {
			return !Boolean(arg("value"));
		}
		case "openUrl": {
			if (!scope.userActivated) return undefined;
			const safe = isSafeExternalUrl(arg("url"));
			if (safe) scope.openUrl?.(safe);
			return undefined;
		}
		default:
			return undefined;
	}
}

/** 评估组件的 @checks / checks 校验规则，返回第一条未通过的错误信息（或 null）。 */
export function evaluateChecks(
	model: A2UIDataModel,
	checks: A2UICheckRule[] | undefined,
	scope: A2UIEvalScope = {},
): string | null {
	if (!Array.isArray(checks) || checks.length === 0) return null;
	for (const rule of checks) {
		const res = resolveDynamic(model, rule.condition, scope);
		const ok =
			typeof res === "object" && res !== null && "valid" in res
				? Boolean((res as { valid: unknown }).valid)
				: Boolean(res);
		if (!ok) return rule.message || "输入不符合要求";
	}
	return null;
}
