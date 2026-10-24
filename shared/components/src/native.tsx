// Layer 3 · 原生适配层（玻璃外壳）
//
// 约定：宿主注册原生组件时一并注册探针 `PallyComponentsCapability`，
// 它 emit `ready`，负载是已注册组件名（对象或 JSON 字符串）。
// 只有宿主真能画时才分流到原生；否则走 TSX 兜底（dev host / Web / 老系统）。

import { signal } from "nsh";
import { nativeComponent } from "nsh/native";

export const nativeReady = signal(false);

const registry = signal<Record<string, boolean>>({});

const Capability = nativeComponent<object, { ready: unknown }>(
	"PallyComponentsCapability",
	{ props: [], events: ["ready"] },
);

function parseNames(data: unknown): string[] {
	let value: unknown = data;
	if (typeof value === "string") {
		try {
			value = JSON.parse(value);
		} catch {
			return [];
		}
	}
	if (!value || typeof value !== "object") return [];
	const names = (value as { names?: unknown }).names;
	if (!Array.isArray(names)) return [];
	return names.filter((name): name is string => typeof name === "string");
}

export function ComponentsCapabilityView() {
	return Capability({
		onReady: (data) => {
			const next: Record<string, boolean> = {};
			for (const name of parseNames(data)) next[name] = true;
			registry.set(next);
			nativeReady.set(true);
		},
		style: { position: "absolute", width: 0, height: 0, opacity: 0 },
	});
}

export function hasNative(name: string): boolean {
	return registry()[name] === true;
}

export function nativeNames(): string[] {
	return Object.keys(registry());
}

// ---- 原生组件绑定（名称与宿主注册名必须一致） ----

/** 玻璃材质底：铺在内容后面的一层原生视图。 */
export const NativeGlassSurface = nativeComponent<
	{ radius: number; variant: string },
	{}
>("PallyGlassSurface", { props: ["radius", "variant"] });

/** 系统液态玻璃按钮（macOS `NSBezelStyleGlass` / iOS `glassButtonConfiguration`）。 */
export const NativeGlassButton = nativeComponent<
	{
		symbol: string;
		text: string;
		label: string;
		variant: string;
		disabled: boolean;
	},
	{ press: null }
>("PallyGlassButton", {
	props: ["symbol", "text", "label", "variant", "disabled"],
	events: ["press"],
});

/** 玻璃分段控件。 */
export const NativeGlassSegmented = nativeComponent<
	{ labels: string[]; selected: number; label: string },
	{ change: number }
>("PallyGlassSegmented", {
	props: ["labels", "selected", "label"],
	events: ["change"],
});

/** 搜索框（原生 `NSSearchField` / `UISearchTextField`）。 */
export const NativeSearchField = nativeComponent<
	{ value: string; placeholder: string; label: string },
	{ change: string; submit: null }
>("PallySearchField", {
	props: ["value", "placeholder", "label"],
	events: ["change", "submit"],
});

/** 侧栏材质（macOS `NSVisualEffectView` 的 `.sidebar`）。 */
export const NativeSidebar = nativeComponent<{ width: number }, {}>(
	"PallySidebar",
	{
		props: ["width"],
	},
);
