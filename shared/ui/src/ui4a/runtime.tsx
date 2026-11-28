// UI4A-NSH 沙箱执行器与 <UI4ASurface /> 渲染组件。
//
// 在 NSH QuickJS 内以严格白名单作用域执行 AI 生成的 TSX，产出真实 NSH 元素树：
// - 只注入 `$pally/ui` 与 `nsh`（View / Text / signal / computed / effect）白名单符号；
// - 屏蔽 globalThis / fetch / eval / Function 等全局越界能力；
// - 流式生成时保留上一帧可用界面，避免半截代码闪断或清空用户交互状态。

import { Text, View, computed, effect, signal, type JSX } from "nsh";
import { T } from "../../../components/src/kit/kit";
import { runUI4AProgram } from "./interpreter";
import { createPallyUIRegistry } from "./registry";
import { transpileUI4ATsx } from "./transpiler";
import type { UI4AActionContract, UI4AEvalResult, UI4AHost } from "./types";

const NSH_SAFE_EXPORTS: Record<string, unknown> = {
	View,
	Text,
	signal,
	computed,
	effect,
};

function __Frag(props: { children?: unknown }) {
	return props.children ?? null;
}

/** 将转译后的 __h(Tag, props, ...children) 转为 NSH JSX 元素。 */
function __h(tag: unknown, rawProps: Record<string, unknown> | null, ...rawChildren: unknown[]): JSX.Element {
	const flatChildren = rawChildren.flat(2).filter((c) => c !== null && c !== undefined && c !== false);
	const children =
		flatChildren.length === 0 ? undefined : flatChildren.length === 1 ? flatChildren[0] : flatChildren;
	const props: Record<string, unknown> = { ...(rawProps ?? {}) };
	if (children !== undefined) props.children = children;

	if (tag === __Frag) {
		return <View style={{ minWidth: 0 }}>{children as JSX.Element}</View>;
	}
	if (tag === View) {
		return <View {...(props as Record<string, unknown>)}>{children as JSX.Element}</View>;
	}
	if (tag === Text) {
		return <Text {...(props as Record<string, unknown>)}>{children as JSX.Element}</Text>;
	}
	if (typeof tag === "function") {
		return (tag as (p: Record<string, unknown>) => JSX.Element)(props);
	}
	return <Text style={{ color: T.danger, fontSize: 12.5 }}>{`不支持的 UI4A 标签：${String(tag)}`}</Text>;
}

/** 编译并在受控白名单作用域内实例化 UI4A TSX 组件。 */
export function evaluateUI4ATsx(code: string, host: UI4AHost, partial = false): UI4AEvalResult {
	const transpiled = transpileUI4ATsx(code);
	if (!transpiled.ok) {
		return { ok: false, error: transpiled.error, stage: transpiled.stage };
	}

	const pallyRegistry = createPallyUIRegistry(host);
	const scope: Record<string, unknown> = Object.create(null);
	const importedNames: string[] = [];

	for (const imp of transpiled.imports) {
		const mod = imp.module === "$pally/ui" ? pallyRegistry : NSH_SAFE_EXPORTS;
		for (const { imported, local } of imp.bindings) {
			if (!(imported in mod)) {
				return {
					ok: false,
					stage: "security",
					error: `模块 "${imp.module}" 未导出白名单符号 "${imported}"`,
				};
			}
			scope[local] = mod[imported];
			importedNames.push(`${imp.module}:${imported}`);
		}
	}

	try {
		const Component = runUI4AProgram(transpiled.source, scope, __h, __Frag);
		return {
			ok: true,
			imports: importedNames,
			partial,
			render: () => {
				try {
					return Component() as JSX.Element;
				} catch (err) {
					const msg = err instanceof Error ? err.message : "组件渲染异常";
					return (
						<View role="alert" style={{ padding: 12, borderRadius: 12, backgroundColor: "#FFF5F4", borderWidth: 1, borderColor: "#DCA6A2" }}>
							<Text style={{ color: "#8F1D18", fontSize: 12.5 }}>{`UI4A 渲染错误：${msg}`}</Text>
						</View>
					);
				}
			},
		};
	} catch (err) {
		return {
			ok: false,
			stage: "runtime",
			error: err instanceof Error ? err.message : "UI4A 执行失败",
		};
	}
}

/** 活 UI4A Surface 渲染组件：支持流式未闭合块兜底与 Action Contract 透传。 */
export function UI4ASurface(props: {
	surfaceId: string;
	code: string | (() => string);
	streaming?: boolean | (() => boolean);
	onAction?: (contract: UI4AActionContract) => void;
}): JSX.Element {
	let lastCode = "";
	let lastGoodRender: (() => JSX.Element) | null = null;
	let lastResult: UI4AEvalResult | null = null;

	const resolveCode = () => (typeof props.code === "function" ? props.code() : props.code);
	const isStreaming = () => (typeof props.streaming === "function" ? props.streaming() : props.streaming === true);

	return (
		<View accessibilityLabel={`UI4A surface ${props.surfaceId}`} style={{ width: "100%", maxWidth: 620, minWidth: 0 }}>
			{() => {
				const src = resolveCode();
				if (src !== lastCode || !lastResult) {
					lastCode = src;
					lastResult = evaluateUI4ATsx(src, { surfaceId: props.surfaceId, onAction: props.onAction }, isStreaming());
					if (lastResult.ok) lastGoodRender = lastResult.render;
				}
				if (lastResult.ok) return lastResult.render();
				if (isStreaming() && lastGoodRender) return lastGoodRender();
				if (isStreaming()) {
					return (
						<View style={{ padding: 14, borderRadius: 16, backgroundColor: T.hoverTint }}>
							<Text style={{ fontSize: 12.5, color: T.muted }}>正在流式构建交互组件…</Text>
						</View>
					);
				}
				return (
					<View role="alert" style={{ padding: 12, borderRadius: 12, backgroundColor: "#FFF5F4", borderWidth: 1, borderColor: "#DCA6A2", gap: 4 }}>
						<Text style={{ color: "#8F1D18", fontSize: 12.5, fontWeight: "600" }}>
							{`UI4A ${lastResult.stage === "security" ? "安全拦截" : "编译错误"}`}
						</Text>
						<Text style={{ color: "#7D2925", fontSize: 12 }}>{lastResult.error}</Text>
					</View>
				);
			}}
		</View>
	);
}
