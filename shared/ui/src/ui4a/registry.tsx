// UI4A-NSH 受控组件注册表（`$pally/ui`）。
//
// 所有生成式 TSX 只能从 `$pally/ui` 与 `nsh` 白名单导入组件，
// 确保 AI 生成的界面天然遵循 Pally 纯白悬浮设计令牌（small 300×300 / medium 600×300、
// 24/14/999 圆角、柔影、tabular-nums、AnimatedNumber、SoftIcon），写不出野样式。

import {
	Canvas,
	Text,
	View,
	type CanvasRenderingContext2D,
	type CanvasSize,
	type JSX,
	type ViewStyle,
} from "nsh";
import { Button as NshButton } from "nsh/base";
import { Icons, type IconsName } from "../../../components/src/Icons";
import { BUTTON_SIZES, BUTTON_VARIANTS, T } from "../../../components/src/kit/kit";
import { AnimatedNumber } from "../../../components/src/kit/kit-animated-number";
import { Slider as KitSlider } from "../../../components/src/kit/kit-controls";
import { Checkbox as KitCheckbox, Input as KitInput } from "../../../components/src/kit/kit-forms";
import { Tabs as KitTabs } from "../../../components/src/kit/kit-navigation";
import {
	SOFT_ICON_NAMES,
	SoftIcon as KitSoftIcon,
	type SoftIconName,
} from "../../../components/src/kit/kit-soft-icons";
import {
	WIDGET_CARD_SHADOW,
	WIDGET_NUM,
	widgetFrameStyle,
	type WidgetSizeInput,
} from "../../../components/src/kit/kit-widget";
import { FOCUS_RING, MOTION_FEEDBACK } from "../../../components/src/kit/motion";
import type { UI4AActionContract, UI4AActionOptions, UI4AHost } from "./types";

type MaybeGetter<V> = V | (() => V);

function readVal<V>(v: MaybeGetter<V>): V {
	return typeof v === "function" ? (v as () => V)() : v;
}

const NOAI_BRAND = Symbol("ui4a.noai");

/** 标记敏感值为 NoAI：本地组件可读，但在 Action Contract 跨越模型边界时自动剔除。 */
export function noai<V>(value: V): V & { readonly [NOAI_BRAND]: true } {
	if (typeof value === "object" && value !== null) {
		return Object.assign(Object.create(null), value, { [NOAI_BRAND]: true as const });
	}
	return { value, [NOAI_BRAND]: true as const } as unknown as V & { readonly [NOAI_BRAND]: true };
}

function isNoAI(v: unknown): boolean {
	return typeof v === "object" && v !== null && NOAI_BRAND in (v as Record<PropertyKey, unknown>);
}

/** 构造经由 NoAI 边界过滤的结构化 Action Contract 派发器。 */
export function createActionDispatcher(host: UI4AHost) {
	return function action(name: string, options: UI4AActionOptions = {}): UI4AActionContract {
		const rawState = options.state ?? {};
		const explicitNoAI = new Set(options.noai ?? []);
		const safeState: Record<string, unknown> = {};
		const redactedKeys: string[] = [];

		for (const [k, v] of Object.entries(rawState)) {
			if (explicitNoAI.has(k) || isNoAI(v)) {
				redactedKeys.push(k);
			} else {
				safeState[k] = v;
			}
		}

		const contract: UI4AActionContract = {
			name: String(name || "action"),
			origin: {
				surfaceId: host.surfaceId,
				...(options.componentId ? { componentId: options.componentId } : {}),
			},
			state: safeState,
			redactedKeys,
			execution: options.execution ?? "agent",
			...(options.userMessage ? { userMessage: options.userMessage } : {}),
			timestamp: new Date().toISOString(),
		};
		host.onAction?.(contract);
		return contract;
	};
}

// ---------------------------------------------------------------------------
// Pally 极简纯白悬浮视觉原语（`$pally/ui`）
// ---------------------------------------------------------------------------

export function Widget(props: {
	size?: WidgetSizeInput;
	width?: number;
	padding?: number;
	gap?: number;
	children?: unknown;
}): JSX.Element {
	const frame = widgetFrameStyle(props.size ?? "medium", props.width);
	return (
		<View
			style={{
				...frame,
				borderRadius: 24,
				backgroundColor: T.surface,
				boxShadow: WIDGET_CARD_SHADOW,
				padding: props.padding ?? 20,
				gap: props.gap ?? 12,
				overflow: "hidden",
			}}
		>
			{props.children as JSX.Element}
		</View>
	);
}

export function Split(props: {
	ratio?: number;
	gap?: number;
	left?: unknown;
	right?: unknown;
	children?: unknown;
}): JSX.Element {
	const ratio = Math.min(0.75, Math.max(0.25, props.ratio ?? 0.5));
	const childArr = Array.isArray(props.children) ? props.children : [];
	const leftNode = props.left ?? childArr[0] ?? null;
	const rightNode = props.right ?? childArr[1] ?? null;
	return (
		<View
			style={{
				flex: 1,
				flexDirection: "row",
				alignItems: "stretch",
				gap: props.gap ?? 16,
				minWidth: 0,
				minHeight: 0,
				width: "100%",
			}}
		>
			<View style={{ flex: ratio, minWidth: 0, minHeight: 0 }}>{leftNode as JSX.Element}</View>
			<View accessible={false} style={{ width: 1, backgroundColor: T.surfaceSeparator, alignSelf: "stretch" }} />
			<View style={{ flex: 1 - ratio, minWidth: 0, minHeight: 0 }}>{rightNode as JSX.Element}</View>
		</View>
	);
}

export function Stack(props: {
	direction?: "row" | "column";
	align?: "start" | "center" | "end" | "stretch";
	justify?: "start" | "center" | "end" | "between" | "around";
	gap?: number;
	wrap?: boolean;
	flex?: number;
	children?: unknown;
}): JSX.Element {
	const dir = props.direction ?? "column";
	const alignMap = { start: "flex-start", center: "center", end: "flex-end", stretch: "stretch" } as const;
	const justMap = {
		start: "flex-start",
		center: "center",
		end: "flex-end",
		between: "space-between",
		around: "space-around",
	} as const;
	return (
		<View
			style={{
				flexDirection: dir,
				flexWrap: props.wrap ? "wrap" : "nowrap",
				alignItems: props.align ? alignMap[props.align] : dir === "column" ? "stretch" : "center",
				justifyContent: props.justify ? justMap[props.justify] : "flex-start",
				gap: props.gap ?? 8,
				minWidth: 0,
				maxWidth: "100%",
				...(props.flex !== undefined ? { flex: props.flex } : dir === "column" ? { width: "100%" } : {}),
			}}
		>
			{props.children as JSX.Element}
		</View>
	);
}

export function Well(props: {
	direction?: "row" | "column";
	align?: "start" | "center" | "end" | "stretch";
	justify?: "start" | "center" | "end" | "between";
	gap?: number;
	padding?: number;
	radius?: number;
	tone?: MaybeGetter<"default" | "surface" | "accentSoft" | "muted">;
	selected?: MaybeGetter<boolean>;
	interactive?: boolean;
	flex?: number;
	onPress?: () => void;
	children?: unknown;
}): JSX.Element {
	const dir = props.direction ?? "column";
	const interactive = props.interactive === true || typeof props.onPress === "function";
	const alignMap = { start: "flex-start", center: "center", end: "flex-end", stretch: "stretch" } as const;
	const justMap = { start: "flex-start", center: "center", end: "flex-end", between: "space-between" } as const;

	const style = (): ViewStyle => {
		const isSelected = readVal(props.selected) === true;
		const tone = isSelected ? "accentSoft" : (readVal(props.tone) ?? "default");
		const bg =
			tone === "accentSoft"
				? T.accentSoft
				: tone === "surface"
					? T.surface
					: tone === "muted"
						? T.defaultBg
						: T.hoverTint;
		return {
			flexDirection: dir,
			alignItems: props.align ? alignMap[props.align] : dir === "row" ? "center" : "stretch",
			justifyContent: props.justify ? justMap[props.justify] : "flex-start",
			padding: props.padding ?? 12,
			gap: props.gap ?? 8,
			borderRadius: props.radius ?? 14,
			backgroundColor: bg,
			borderWidth: isSelected ? 1.5 : 0,
			borderColor: isSelected ? T.accent : "transparent",
			minWidth: 0,
			...(props.flex !== undefined ? { flex: props.flex } : {}),
			...(interactive ? { cursor: "pointer", ...MOTION_FEEDBACK } : {}),
		};
	};

	return (
		<View
			role={interactive ? "button" : undefined}
			accessibilityState={interactive ? { selected: readVal(props.selected) === true } : undefined}
			onPress={props.onPress}
			style={style()}
			hoverStyle={interactive ? { backgroundColor: T.defaultBg } : undefined}
		>
			{props.children as JSX.Element}
		</View>
	);
}

export function Divider(props: { axis?: "horizontal" | "vertical" }): JSX.Element {
	const vert = props.axis === "vertical";
	return (
		<View
			accessible={false}
			style={{
				width: vert ? 1 : "100%",
				height: vert ? "100%" : 1,
				minHeight: vert ? 18 : undefined,
				backgroundColor: T.surfaceSeparator,
			}}
		/>
	);
}

export function Display(props: {
	text?: MaybeGetter<string | number>;
	children?: unknown;
	role?: "hero" | "title" | "body" | "caption" | "mono";
	animate?: boolean;
	prefix?: MaybeGetter<string>;
	suffix?: MaybeGetter<string>;
	unit?: MaybeGetter<string>;
	tone?: MaybeGetter<"default" | "muted" | "accent" | "danger" | "success">;
	accent?: MaybeGetter<string>;
	align?: "left" | "center" | "right";
}): JSX.Element {
	const role = props.role ?? "body";
	const fontSize = role === "hero" ? 42 : role === "title" ? 15.5 : role === "caption" ? 12 : role === "mono" ? 12.5 : 13.5;
	const lineHeight = role === "hero" ? 46 : role === "title" ? 20 : role === "caption" ? 16 : 19;
	const fontWeight = role === "hero" ? "700" : role === "title" ? "600" : "500";

	const rawVal = () => {
		if (props.text !== undefined) return readVal(props.text);
		if (typeof props.children === "function") return (props.children as () => string | number)();
		return props.children ?? "";
	};
	const colorOf = () => {
		const custom = props.accent !== undefined ? readVal(props.accent) : "";
		if (custom) return custom;
		const tone = readVal(props.tone) ?? (role === "caption" ? "muted" : "default");
		if (tone === "accent") return T.accent;
		if (tone === "muted") return T.muted;
		if (tone === "danger") return T.danger;
		if (tone === "success") return "#10B981";
		return T.foreground;
	};

	if (props.animate) {
		const unitVal = () => (props.unit !== undefined ? readVal(props.unit) : "");
		return (
			<View style={{ flexDirection: "row", alignItems: "baseline", gap: 4, minWidth: 0 }}>
				<AnimatedNumber
					value={() => {
						const v = rawVal();
						return typeof v === "number" ? v : String(v ?? "");
					}}
					prefix={props.prefix !== undefined ? readVal(props.prefix) : undefined}
					suffix={props.suffix !== undefined ? readVal(props.suffix) : undefined}
					variant={role === "hero" ? "pop" : "subtle"}
					style={{ fontSize, lineHeight, fontWeight, color: colorOf(), ...WIDGET_NUM }}
				/>
				{() => (unitVal() ? <Text style={{ fontSize: 13.5, fontWeight: "600", color: T.muted }}>{unitVal()}</Text> : null)}
			</View>
		);
	}

	return (
		<View style={{ flexDirection: "row", alignItems: "baseline", gap: 4, minWidth: 0 }}>
			<Text
				style={{
					fontSize,
					lineHeight,
					fontWeight,
					color: colorOf(),
					...(role === "mono" ? { fontFamily: "monospace" } : {}),
					...(props.align ? { textAlign: props.align } : {}),
					...WIDGET_NUM,
				}}
			>
				{() => {
					const pre = props.prefix !== undefined ? readVal(props.prefix) : "";
					const suf = props.suffix !== undefined ? readVal(props.suffix) : "";
					return `${pre}${String(rawVal() ?? "")}${suf}`;
				}}
			</Text>
			{() => {
				const u = props.unit !== undefined ? readVal(props.unit) : "";
				return u ? <Text style={{ fontSize: 12.5, fontWeight: "500", color: T.muted }}>{u}</Text> : null;
			}}
		</View>
	);
}

export function Badge(props: {
	text?: MaybeGetter<string>;
	children?: unknown;
	tone?: MaybeGetter<"neutral" | "accent" | "success" | "warning" | "danger">;
	accent?: MaybeGetter<string>;
}): JSX.Element {
	const label = () => {
		if (props.text !== undefined) return String(readVal(props.text) ?? "");
		if (typeof props.children === "function") return String((props.children as () => unknown)() ?? "");
		return String(props.children ?? "");
	};
	const custom = () => (props.accent !== undefined ? readVal(props.accent) : "");
	const tone = () => readVal(props.tone) ?? "neutral";
	const bg = () => {
		const c = custom();
		if (c) return `${c}1A`;
		const t = tone();
		if (t === "accent") return T.accentSoft;
		if (t === "success") return "rgba(16, 185, 129, 0.14)";
		if (t === "warning") return "rgba(245, 158, 11, 0.15)";
		if (t === "danger") return "rgba(239, 68, 68, 0.14)";
		return T.defaultBg;
	};
	const fg = () => {
		const c = custom();
		if (c) return c;
		const t = tone();
		if (t === "accent") return T.accent;
		if (t === "success") return "#059669";
		if (t === "warning") return "#D97706";
		if (t === "danger") return T.danger;
		return T.muted;
	};
	return (
		<View style={{ alignSelf: "flex-start", paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999, backgroundColor: bg() }}>
			<Text style={{ fontSize: 11.5, lineHeight: 15, fontWeight: "600", color: fg(), ...WIDGET_NUM }}>{label()}</Text>
		</View>
	);
}

export function Meter(props: {
	variant?: "bar" | "range";
	value?: MaybeGetter<number>;
	min?: number;
	max?: number;
	start?: MaybeGetter<number>;
	end?: MaybeGetter<number>;
	accent?: string;
	gradient?: "thermal" | "accent";
	height?: number;
}): JSX.Element {
	const min = props.min ?? 0;
	const max = props.max ?? 100;
	const span = Math.max(1e-6, max - min);
	const h = props.height ?? 6;
	const accent = props.accent ?? T.accent;

	if (props.variant === "range") {
		const leftPct = () => Math.max(0, Math.min(100, ((Number(readVal(props.start) ?? min) - min) / span) * 100));
		const widthPct = () => {
			const s = Number(readVal(props.start) ?? min);
			const e = Number(readVal(props.end) ?? max);
			return Math.max(8, Math.min(100 - leftPct(), ((e - s) / span) * 100));
		};
		return (
			<View style={{ flex: 1, minWidth: 52, height: h, borderRadius: h / 2, backgroundColor: T.defaultBg, overflow: "hidden", position: "relative" }}>
				<View
					style={{
						position: "absolute",
						top: 0,
						bottom: 0,
						left: `${leftPct()}%`,
						width: `${widthPct()}%`,
						borderRadius: h / 2,
						...(props.gradient === "thermal"
							? { backgroundImage: "linear-gradient(90deg, #64D2FF 0%, #FFD60A 60%, #FF9F0A 100%)" }
							: { backgroundColor: accent }),
					}}
				/>
			</View>
		);
	}

	const pct = () => Math.max(0, Math.min(100, ((Number(readVal(props.value) ?? 0) - min) / span) * 100));
	return (
		<View style={{ width: "100%", height: h, borderRadius: h / 2, backgroundColor: T.defaultBg, overflow: "hidden" }}>
			<View style={{ height: "100%", width: `${pct()}%`, borderRadius: h / 2, backgroundColor: accent }} />
		</View>
	);
}

export function Spark(props: {
	variant?: "line" | "bars" | "pulse";
	points?: MaybeGetter<number[]>;
	accent?: string;
	height?: number;
	highlightIndex?: MaybeGetter<number>;
}): JSX.Element {
	const variant = props.variant ?? "line";
	const height = props.height ?? 88;
	const accent = props.accent ?? T.accent;
	const pointsOf = (): number[] => {
		const raw = props.points !== undefined ? readVal(props.points) : undefined;
		if (Array.isArray(raw) && raw.length > 0) return raw.map(Number).filter(Number.isFinite);
		if (variant === "pulse") {
			return [0.5, 0.5, 0.52, 0.48, 0.5, 0.58, 0.5, 0.42, 0.94, 0.14, 0.62, 0.5, 0.56, 0.52, 0.5, 0.5, 0.52, 0.48, 0.5, 0.58, 0.5, 0.42, 0.9, 0.18, 0.6, 0.5, 0.55, 0.5];
		}
		return [0.35, 0.5, 0.42, 0.68, 0.6, 0.82, 0.74];
	};
	const draw = (cx: CanvasRenderingContext2D, size: CanvasSize) => {
		const w = size.width;
		const h = size.height;
		cx.clearRect(0, 0, w, h);
		const pts = pointsOf();
		if (pts.length === 0) return;
		const padX = 6;
		const padY = 8;
		const innerW = Math.max(1, w - padX * 2);
		const innerH = Math.max(1, h - padY * 2);
		const hiIdx = props.highlightIndex !== undefined ? Number(readVal(props.highlightIndex)) : -1;

		if (variant === "bars") {
			const gap = 4;
			const barW = Math.max(4, (innerW - gap * (pts.length - 1)) / pts.length);
			pts.forEach((v, i) => {
				const norm = Math.max(0.06, Math.min(1, v));
				const bh = norm * innerH;
				const x = padX + i * (barW + gap);
				const y = padY + innerH - bh;
				cx.fillStyle = i === hiIdx ? accent : `${accent}55`;
				cx.beginPath();
				const r = Math.min(barW / 2, bh / 2, 4);
				cx.moveTo(x + r, y);
				cx.lineTo(x + barW - r, y);
				cx.quadraticCurveTo(x + barW, y, x + barW, y + r);
				cx.lineTo(x + barW, y + bh);
				cx.lineTo(x, y + bh);
				cx.lineTo(x, y + r);
				cx.quadraticCurveTo(x, y, x + r, y);
				cx.closePath();
				cx.fill();
			});
			return;
		}
		cx.strokeStyle = accent;
		cx.lineWidth = variant === "pulse" ? 2.4 : 2.6;
		cx.lineCap = "round";
		cx.lineJoin = "round";
		cx.beginPath();
		pts.forEach((v, i) => {
			const norm = Math.max(0, Math.min(1, v));
			const x = padX + (pts.length === 1 ? innerW / 2 : (i / (pts.length - 1)) * innerW);
			const y = padY + (1 - norm) * innerH;
			if (i === 0) cx.moveTo(x, y);
			else cx.lineTo(x, y);
		});
		cx.stroke();
	};
	return <Canvas style={{ width: "100%", height }} draw={draw} />;
}

export function SoftIcon(props: { name: MaybeGetter<string>; size?: number }): JSX.Element {
	const sz = props.size ?? 32;
	const validName = (): SoftIconName => {
		const raw = String(readVal(props.name) ?? "sparkle");
		return (SOFT_ICON_NAMES as readonly string[]).includes(raw) ? (raw as SoftIconName) : "sparkle";
	};
	return (
		<View style={{ width: sz, height: sz, alignItems: "center", justifyContent: "center" }}>
			{() => <KitSoftIcon name={validName()} size={sz} />}
		</View>
	);
}

export function Icon(props: { name: IconsName; size?: number; color?: string }): JSX.Element {
	return <Icons name={props.name} size={props.size ?? 17} color={props.color ?? T.foreground} />;
}

export function Button(props: {
	label?: MaybeGetter<string>;
	children?: unknown;
	variant?: "primary" | "secondary" | "ghost";
	onPress?: () => void;
}): JSX.Element {
	const idx = props.variant === "primary" ? 0 : props.variant === "ghost" ? 4 : 1;
	const v = BUTTON_VARIANTS[idx]!;
	const dims = BUTTON_SIZES.md;
	const fg = idx === 0 ? T.accentFg : T.foreground;
	return (
		<NshButton
			onPress={props.onPress}
			style={{
				alignSelf: "flex-start",
				flexDirection: "row",
				alignItems: "center",
				justifyContent: "center",
				height: dims.height,
				minWidth: 44,
				paddingHorizontal: idx === 4 ? 10 : dims.px,
				borderRadius: v.radius ?? 999,
				backgroundColor: v.bg,
				...MOTION_FEEDBACK,
			}}
			hoverStyle={{ backgroundColor: v.hover }}
			activeStyle={{ backgroundColor: v.pressed, transform: [{ scale: dims.scale }] }}
			focusStyle={{ boxShadow: FOCUS_RING }}
		>
			<Text style={{ fontSize: 13.5, fontWeight: "600", color: fg }}>
				{() =>
					props.label !== undefined
						? String(readVal(props.label) ?? "")
						: typeof props.children === "function"
							? String((props.children as () => unknown)() ?? "")
							: String(props.children ?? "")
				}
			</Text>
		</NshButton>
	);
}

export function Tabs(props: {
	tabs: string[];
	active: MaybeGetter<number>;
	onChange: (index: number) => void;
	size?: "sm" | "md";
}): JSX.Element {
	return (
		<KitTabs
			tabs={props.tabs}
			active={() => readVal(props.active)}
			onChange={props.onChange}
			size={props.size ?? "sm"}
		/>
	);
}

export function Input(props: {
	value: MaybeGetter<string>;
	onChange: (next: string) => void;
	placeholder?: string;
}): JSX.Element {
	return <KitInput value={() => readVal(props.value)} onChange={props.onChange} placeholder={props.placeholder} />;
}

export function Checkbox(props: {
	selected: MaybeGetter<boolean>;
	onToggle: () => void;
	label?: string;
	children?: unknown;
}): JSX.Element {
	return (
		<KitCheckbox selected={() => readVal(props.selected)} onToggle={props.onToggle}>
			{props.label ?? String(props.children ?? "")}
		</KitCheckbox>
	);
}

export function Slider(props: {
	value: MaybeGetter<number>;
	min?: number;
	max?: number;
	step?: number;
	onChange: (next: number) => void;
}): JSX.Element {
	return (
		<KitSlider
			value={() => readVal(props.value)}
			minValue={props.min ?? 0}
			maxValue={props.max ?? 100}
			step={props.step ?? 1}
			onChange={(next) => props.onChange(Array.isArray(next) ? (next[0] ?? 0) : next)}
		/>
	);
}

/** 构造注入到 UI4A 沙箱的 `$pally/ui` 受控模块表。 */
export function createPallyUIRegistry(host: UI4AHost): Record<string, unknown> {
	return {
		Widget,
		Split,
		Stack,
		Well,
		Divider,
		Display,
		Badge,
		Meter,
		Spark,
		SoftIcon,
		Icon,
		Button,
		Tabs,
		Input,
		Checkbox,
		Slider,
		noai,
		action: createActionDispatcher(host),
		T,
	};
}
