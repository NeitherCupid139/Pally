// Layer 3 · 原生适配层
//
// 约定（沿用仓库已有的 `nativeui.tsx` 做法）：
// - 宿主注册原生组件时一并注册一个**能力探针** `PallyComponentsCapability`，
//   它 emit `ready`，负载是已注册的组件名列表（`{ names: [...] }`）。
// - 模块用 `hasNative(name)` 判断，只有宿主真能画时才分流到原生；
//   `nsh run` 开发宿主、Web、老系统一律走 TSX 兜底，不会出现空白视图。
// - 原生组件与 TSX 兜底的 props 语义一一对应，宿主只负责「画」与转发事件。

import { signal } from "nsh";
import { nativeComponent } from "nsh/native";

/** 宿主注册过原生组件集合。 */
export const nativeReady = signal(false);

/** 已注册的原生组件名（名称 → true）。 */
const registry = signal<Record<string, boolean>>({});

const Capability = nativeComponent<object, { ready: unknown }>(
	"PallyComponentsCapability",
	{ props: [], events: ["ready"] },
);

/** 探针载荷既可能是对象，也可能是 JSON 字符串（不同宿主实现不同）。 */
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

/** 挂在应用根部的隐形探针：宿主注册了原生组件集合才会发 `ready`。 */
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

/** 宿主是否注册了某个原生组件。 */
export function hasNative(name: string): boolean {
	return registry()[name] === true;
}

/** 当前可用的原生组件名（画廊用来展示「此刻走的是哪条路」）。 */
export function nativeNames(): string[] {
	return Object.keys(registry());
}

// ---- 原生组件绑定（名称与宿主注册名必须一致） ----

export const NativeButton = nativeComponent<
	{ title: string; variant: string; disabled: boolean; block: boolean },
	{ press: null }
>("PallyButton", {
	props: ["title", "variant", "disabled", "block"],
	events: ["press"],
});

export const NativeSwitch = nativeComponent<
	{ on: boolean; label: string },
	{ change: boolean }
>("PallySwitch", { props: ["on", "label"], events: ["change"] });

export const NativeTextField = nativeComponent<
	{ value: string; placeholder: string; label: string; secure: boolean },
	{ change: string; submit: null }
>("PallyTextField", {
	props: ["value", "placeholder", "label", "secure"],
	events: ["change", "submit"],
});

export const NativeSegmentedControl = nativeComponent<
	{ labels: string[]; selected: number; label: string },
	{ change: number }
>("PallySegmentedControl", {
	props: ["labels", "selected", "label"],
	events: ["change"],
});
