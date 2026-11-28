// UI4A-NSH 安全白名单 TSX 子集转译器（零外部依赖，纯 JS 运行在 NSH QuickJS 内）。
//
// 职责：
// 1. 解析并校验 `import { ... } from "..."`：只允许 `$pally/ui` 与 `nsh`，拒绝任何外部/危险模块；
// 2. 静态安全扫描：禁止 `eval` / `Function` / `fetch` / `globalThis` / `window` / `document` / `__proto__` 等越界访问；
// 3. 剥离轻量 TypeScript 类型标注（`interface` / `type` / `as const` / 简单参数与变量类型 / 泛型调用）；
// 4. 将 JSX 语法转为 `__h(Tag, props, ...children)` 调用，并自动把含 `()` 调用的动态 prop/子表达式包装为响应式访问器；
// 5. 提取消息正文里的 ```ui4a/tsx 围栏块（支持流式未闭合块）。

import type { UI4AMessageSegment } from "./types";

export const ALLOWED_UI4A_MODULES = new Set(["$pally/ui", "nsh"]);

const FORBIDDEN_PATTERN =
	/\b(eval|Function|globalThis|window|document|fetch|XMLHttpRequest|WebSocket|Worker|process|require|__proto__|constructor|prototype)\b/;

export interface ParsedImport {
	module: string;
	bindings: Array<{ imported: string; local: string }>;
}

export interface TranspileResult {
	ok: true;
	/** 剥离 import 与轻量 TS 类型后的 TSX 源码（供纯 AST 解释器执行）。 */
	source: string;
	imports: ParsedImport[];
}

export interface TranspileError {
	ok: false;
	stage: "security" | "syntax";
	error: string;
}

/** 将包含 ```ui4a/tsx 围栏的 Markdown 文本切分为普通文本与活组件块（支持流式未闭合块）。 */
export function extractUI4ABlocks(markdown: string): UI4AMessageSegment[] {
	const segments: UI4AMessageSegment[] = [];
	const fenceRe = /```ui4a\/tsx[ \t]*\r?\n/g;
	let cursor = 0;
	let blockIndex = 0;
	let match: RegExpExecArray | null;

	while ((match = fenceRe.exec(markdown)) !== null) {
		if (match.index > cursor) {
			const before = markdown.slice(cursor, match.index);
			if (before.trim().length > 0) segments.push({ kind: "text", content: before });
		}
		const codeStart = match.index + match[0].length;
		const closeIdx = markdown.indexOf("\n```", codeStart);
		if (closeIdx >= 0) {
			const code = markdown.slice(codeStart, closeIdx);
			segments.push({ kind: "ui4a", code, closed: true, blockIndex: blockIndex++ });
			const afterClose = markdown.indexOf("\n", closeIdx + 4);
			cursor = afterClose >= 0 ? afterClose + 1 : markdown.length;
			fenceRe.lastIndex = cursor;
		} else {
			const code = markdown.slice(codeStart);
			segments.push({ kind: "ui4a", code, closed: false, blockIndex: blockIndex++ });
			cursor = markdown.length;
			break;
		}
	}

	if (cursor < markdown.length) {
		const tail = markdown.slice(cursor);
		if (tail.trim().length > 0) segments.push({ kind: "text", content: tail });
	}
	return segments;
}

/** 检查源代码安全边界并转译为可在沙箱执行的 JS 函数体。 */
export function transpileUI4ATsx(source: string): TranspileResult | TranspileError {
	const imports: ParsedImport[] = [];

	// 1. 解析并移除顶层 import 语句
	const importRe = /^\s*import\s+(?:type\s+)?\{([^}]*)\}\s+from\s+["']([^"']+)["']\s*;?[ \t]*$/gm;
	let stripped = source.replace(importRe, (full, names: string, mod: string) => {
		if (/^\s*import\s+type\b/.test(full)) return "";
		const bindings = names
			.split(",")
			.map((s) => s.trim())
			.filter(Boolean)
			.filter((s) => !s.startsWith("type "))
			.map((entry) => {
				const parts = entry.split(/\s+as\s+/);
				return {
					imported: parts[0]!.trim(),
					local: (parts[1] ?? parts[0]!).trim(),
				};
			});
		imports.push({ module: mod, bindings });
		return "";
	});

	// 拒绝未匹配的任意 import 语法（如 default import / namespace import / 动态 import）
	if (/\bimport\s*\(/.test(stripped) || /^\s*import\s+/m.test(stripped)) {
		return { ok: false, stage: "security", error: "仅支持命名导入 import { ... } from \"$pally/ui\" 或 \"nsh\"" };
	}

	for (const imp of imports) {
		if (!ALLOWED_UI4A_MODULES.has(imp.module)) {
			return {
				ok: false,
				stage: "security",
				error: `模块 "${imp.module}" 不在 UI4A 白名单内（仅允许 $pally/ui 与 nsh）`,
			};
		}
	}

	// 2. 静态危险标识符检查（忽略字符串字面量与注释内容）
	const codeWithoutStrings = stripCommentsAndStrings(stripped);
	const forbidden = FORBIDDEN_PATTERN.exec(codeWithoutStrings);
	if (forbidden) {
		return {
			ok: false,
			stage: "security",
			error: `禁止在 UI4A 组件中访问受限标识符 "${forbidden[1]}"`,
		};
	}

	// 3. 剥离轻量 TS 类型标注
	stripped = stripBasicTypeScript(stripped);

	if (!/\bexport\s+(?:default\s+)?function\b|\bexport\s+default\b/.test(stripped)) {
		return { ok: false, stage: "syntax", error: "UI4A TSX 需要导出默认组件（export default function ...）" };
	}

	return { ok: true, source: stripped, imports };
}

function stripCommentsAndStrings(code: string): string {
	let out = "";
	let i = 0;
	while (i < code.length) {
		const ch = code[i]!;
		const next = code[i + 1];
		if (ch === "/" && next === "/") {
			while (i < code.length && code[i] !== "\n") i++;
			out += "\n";
			continue;
		}
		if (ch === "/" && next === "*") {
			i += 2;
			while (i < code.length && !(code[i] === "*" && code[i + 1] === "/")) i++;
			i += 2;
			continue;
		}
		if (ch === '"' || ch === "'" || ch === "`") {
			const quote = ch;
			i++;
			while (i < code.length) {
				if (code[i] === "\\") {
					i += 2;
					continue;
				}
				if (code[i] === quote) {
					i++;
					break;
				}
				i++;
			}
			out += '""';
			continue;
		}
		out += ch;
		i++;
	}
	return out;
}

function stripBasicTypeScript(code: string): string {
	let out = code;
	// 移除 interface Foo { ... } 与 type Foo = ...;
	out = out.replace(/^\s*(?:export\s+)?interface\s+\w+[^{]*\{[\s\S]*?^\s*\}/gm, "");
	out = out.replace(/^\s*(?:export\s+)?type\s+\w+\s*=\s*[^;\n]+;?/gm, "");
	// 移除 signal<T>(...) / computed<T>(...) 等泛型调用参数
	out = out.replace(/\b(signal|computed|Array)\s*<[^>()\n]+>\s*\(/g, "$1(");
	// 移除 `as const` / `as string` / `as number`
	out = out.replace(/\s+as\s+(?:const|string|number|boolean|unknown|any)\b/g, "");
	// 移除常见函数参数简单类型标注（如 `(i: number)` -> `(i)`）
	out = out.replace(/\(([^()]*)\)/g, (full, inner: string) => {
		if (!inner.includes(":")) return full;
		if (inner.includes("{") || inner.includes("?")) return full;
		const cleaned = inner.replace(/(\b[A-Za-z_$][\w$]*)\s*:\s*(?:string|number|boolean|unknown|any)(?:\[\])?/g, "$1");
		return `(${cleaned})`;
	});
	return out;
}
