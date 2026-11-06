// Intelligent UI —— OpenUI Lang 渲染层。
//
// 把 `intelligent-ui-lang.ts` 解析出来的声明式 UI 程序渲染成 NSH 组件：
// 模型输出的是「组件如何组合 + 状态如何流动」，用户看到的是一张可交互的答案
// （地图 / 图表 / 表单 / 时间轴 / 幻灯片式闪卡 …），而不是一段文字。
//
// 设计约束（与 COMPAT.md §1 一致）：
// - props 不解构，动态值一律读访问器（runtime.eval 内部读 signal）；
// - 条件用 <If>，列表用 <Each>，不在 JSX 里写 `cond ? a : b`；
// - 组件体只跑一次，交互后的重算由 signal 驱动。

import {
	Image,
	Scroll,
	Text,
	View,
	openUrl,
	signal,
	type DimensionValue,
	type JSX,
} from "nsh";
import { Icons, type IconsName } from "./Icons";
import { TextView } from "nsh/base";
import { space, text } from "./kit/tokens";
import { StyledButton, T, TShadow } from "./kit/kit";
import { Chart, type ChartRow, type ChartType, type FormatKind } from "./kit/kit-charts";
import { MapView, type MapMarkerData } from "./kit/kit-map";
import { Carousel, Celebration, Flashcard } from "./kit/kit-interactive";
import { WeatherCard, type WeatherDay, type WxIcon, type WxSky } from "./kit/kit-weather";
import { Badge, Kbd } from "./kit/kit-display";
import { Checkbox, Input, Select, type SelectSection } from "./kit/kit-forms";
import { Slider } from "./kit/kit-controls";
import {
	UIRuntime,
	parseUI,
	toNumber,
	truthy,
	type UIAction,
	type UINode,
	type UIScope,
} from "../../ui/src/ui-program-lang";

type CallNode = Extract<UINode, { type: "call" }>;

// ---------------------------------------------------------------------------
// 颜色 / 尺寸映射
// ---------------------------------------------------------------------------

const COLORS: Record<string, string> = {
	ink: T.foreground,
	muted: T.muted,
	faint: "#A1A1AA",
	surface: T.surface,
	info: T.accent,
	success: T.success,
	warning: T.warning,
	danger: T.danger,
	purple: "#A855F7",
	pink: "#EC4899",
	chart1: "#0285FF",
	chart2: "#17A34A",
	chart3: "#EAB308",
	chart4: "#F97316",
	chart5: "#A855F7",
	chart6: "#EC4899",
};

const SOFT_BG: Record<string, string> = {
	info: T.accentSoft,
	success: T.successSoft,
	warning: T.warningSoft,
	danger: T.dangerSoft,
	purple: "rgba(168,85,247,0.14)",
	pink: "rgba(236,72,153,0.14)",
	chart1: "rgba(2,133,255,0.14)",
	chart2: "rgba(23,163,74,0.14)",
	chart3: "rgba(234,179,8,0.18)",
	chart4: "rgba(249,115,22,0.14)",
	chart5: "rgba(168,85,247,0.14)",
	chart6: "rgba(236,72,153,0.14)",
};

function color(value: unknown, fallback = T.foreground): string {
	const key = typeof value === "string" ? value.trim() : "";
	if (!key) return fallback;
	return COLORS[key] ?? key;
}

function bgColor(value: unknown): string | undefined {
	const key = typeof value === "string" ? value.trim() : "";
	if (!key) return undefined;
	if (SOFT_BG[key]) return SOFT_BG[key];
	return COLORS[key] ?? key;
}

function radius(value: unknown): number | undefined {
	if (typeof value === "number") return value;
	if (typeof value !== "string") return undefined;
	switch (value) {
		case "sm":
			return 6;
		case "md":
			return 10;
		case "lg":
			return 16;
		case "xl":
			return 24;
		case "full":
			return 999;
		default: {
			const n = Number(value);
			return Number.isFinite(n) ? n : undefined;
		}
	}
}

const TITLE_SIZE: Record<string, number> = { sm: 15, md: 17, lg: 21, xl: 28, "2xl": 36, "3xl": 48 };
const TEXT_SIZE: Record<string, number> = { xs: 12, sm: 13, md: 15, lg: 17 };

function align(value: unknown): "flex-start" | "center" | "flex-end" | "stretch" {
	switch (value) {
		case "start":
			return "flex-start";
		case "center":
			return "center";
		case "end":
			return "flex-end";
		default:
			return "stretch";
	}
}

function justify(
	value: unknown,
): "flex-start" | "center" | "flex-end" | "space-between" {
	switch (value) {
		case "center":
			return "center";
		case "end":
			return "flex-end";
		case "between":
			return "space-between";
		default:
			return "flex-start";
	}
}

// ---------------------------------------------------------------------------
// 求值辅助
// ---------------------------------------------------------------------------

function ev(runtime: UIRuntime, node: UINode | undefined, scope?: UIScope): unknown {
	return node ? runtime.eval(node, scope) : undefined;
}

function evStr(
	runtime: UIRuntime,
	node: UINode | undefined,
	scope?: UIScope,
	fallback = "",
): string {
	const v = ev(runtime, node, scope);
	return v === null || v === undefined ? fallback : String(v);
}

function evNum(
	runtime: UIRuntime,
	node: UINode | undefined,
	scope?: UIScope,
	fallback = 0,
): number {
	const v = ev(runtime, node, scope);
	if (v === null || v === undefined || v === "") return fallback;
	const n = Number(v);
	return Number.isFinite(n) ? n : fallback;
}

function varName(node: UINode | undefined): string | null {
	return node && node.type === "var" ? node.name : null;
}

/** 把子节点规约成「可逐个渲染的节点列表」：数组摊平、标识符解析到语句。 */
function childNodes(runtime: UIRuntime, nodes: UINode[], scope?: UIScope): UINode[] {
	const out: UINode[] = [];
	for (const node of nodes) {
		if (node.type === "array") {
			out.push(...childNodes(runtime, node.items, scope));
		} else if (node.type === "ident") {
			const target = runtime.statements.get(node.name);
			if (target) {
				if (target.type === "array") out.push(...childNodes(runtime, target.items, scope));
				else out.push(target);
			}
		} else if (node.type === "literal" && node.value === null) {
			// 跳过 null
		} else {
			out.push(node);
		}
	}
	return out;
}

function optionsOf(value: unknown): { value: string; label: string }[] {
	if (!Array.isArray(value)) return [];
	return value
		.filter((v) => v !== null && v !== undefined)
		.map((v) => {
			if (typeof v === "string") return { value: v, label: v };
			if (v && typeof v === "object") {
				const o = v as Record<string, unknown>;
				return { value: String(o.value ?? o.label ?? ""), label: String(o.label ?? o.value ?? "") };
			}
			return { value: String(v), label: String(v) };
		});
}

// ---------------------------------------------------------------------------
// 渲染入口
// ---------------------------------------------------------------------------

export interface IntelligentUIProps {
	program: string;
	onAction?: (action: UIAction) => void;
	width?: number | DimensionValue;
	padding?: number;
	background?: string;
}

export function IntelligentUI(props: IntelligentUIProps) {
	let runtime: UIRuntime | null = null;
	let error = "";
	try {
		runtime = new UIRuntime(props.program);
		runtime.onAction = (action) => {
			if (action.type === "openUrl") {
				openUrl(action.url);
			}
			props.onAction?.(action);
		};
	} catch (e) {
		error = e instanceof Error ? e.message : String(e);
	}

	return (
		<View
			style={{ objectFit: "cover", width: props.width ?? "100%",
				padding: props.padding ?? 0,
				backgroundColor: props.background ?? "transparent",
			}}
		>
			<If
				when={runtime !== null}
				else={
					<View
						style={{
							padding: space.x4,
							borderRadius: 14,
							backgroundColor: T.dangerSoft,
							borderWidth: 1,
							borderColor: "rgba(255,56,60,0.25)",
							gap: 6,
						}}
					>
						<Text style={{ fontSize: text.sm.size, fontWeight: "600", color: T.dangerSoftFg }}>
							Intelligent UI 程序解析失败
						</Text>
						<Text style={{ fontSize: text.xs.size, color: T.dangerSoftFg }}>{error}</Text>
					</View>
				}
			>
				<RenderRoot runtime={runtime!} />
			</If>
		</View>
	);
}

function RenderRoot(props: { runtime: UIRuntime }) {
	const root = props.runtime.statements.get("root");
	return (
		<If
			when={root !== undefined}
			else={
				<View style={{ padding: space.x4 }}>
					<Text style={{ fontSize: text.sm.size, color: T.muted }}>
						程序里没有 root 语句，无法确定从哪个组件开始渲染。
					</Text>
				</View>
			}
		>
			<Render node={root!} runtime={props.runtime} />
		</If>
	);
}

// ---------------------------------------------------------------------------
// 递归渲染
// ---------------------------------------------------------------------------

export function Render(props: {
	node: UINode;
	runtime: UIRuntime;
	scope?: UIScope;
}): JSX.Element {
	const node = props.node;

	if (node.type === "ident") {
		const target = props.runtime.statements.get(node.name);
		if (target) {
			return <Render node={target} runtime={props.runtime} scope={props.scope} />;
		}
		return <UIFallbackText text={node.name} />;
	}

	if (node.type === "cond") {
		return (
			<If
				when={truthy(props.runtime.eval(node.test, props.scope))}
				else={<Render node={node.else} runtime={props.runtime} scope={props.scope} />}
			>
				<Render node={node.then} runtime={props.runtime} scope={props.scope} />
			</If>
		);
	}

	if (node.type === "call") {
		if (node.callee.startsWith("@")) {
			return <RenderValue value={props.runtime.eval(node, props.scope)} runtime={props.runtime} />;
		}
		if (node.callee === "@Each") {
			return <UIEach node={node} runtime={props.runtime} scope={props.scope} />;
		}
		return <RenderComponent node={node} runtime={props.runtime} scope={props.scope} />;
	}

	if (node.type === "array") {
		return (
			<View style={{ flexDirection: "column", gap: space.x2 }}>
				<Each of={node.items} key={(item, i) => i}>
					{(item) => (
						<Render node={item()} runtime={props.runtime} scope={props.scope} />
					)}
				</Each>
			</View>
		);
	}

	return <RenderValue value={props.runtime.eval(node, props.scope)} runtime={props.runtime} />;
}

function RenderValue(props: { value: unknown; runtime: UIRuntime }): JSX.Element {
	const value = props.value;

	if (value && typeof value === "object" && "__ui" in value) {
		const vnode = value as { __ui: true; node: CallNode; scope?: UIScope };
		return <RenderComponent node={vnode.node} runtime={props.runtime} scope={vnode.scope} />;
	}

	if (Array.isArray(value)) {
		return (
			<View style={{ flexDirection: "column", gap: space.x2 }}>
				<Each of={value} key={(item, i) => i}>
					{(item) => <RenderValue value={item()} runtime={props.runtime} />}
				</Each>
			</View>
		);
	}

	if (value && typeof value === "object") {
		// 对象在文本位置无意义；安静地序列化，便于调试。
		return <UIFallbackText text={JSON.stringify(value)} />;
	}

	return <UIFallbackText text={value === null || value === undefined ? "" : String(value)} />;
}

function UIFallbackText(props: { text: string }) {
	return <Text style={{ fontSize: text.sm.size, color: T.foreground }}>{props.text}</Text>;
}

// ---------------------------------------------------------------------------
// 组件分发
// ---------------------------------------------------------------------------

function RenderComponent(props: {
	node: CallNode;
	runtime: UIRuntime;
	scope?: UIScope;
}): JSX.Element {
	const name = props.node.callee;

	switch (name) {
		case "Col":
			return <UICol node={props.node} runtime={props.runtime} scope={props.scope} />;
		case "Row":
			return <UIRow node={props.node} runtime={props.runtime} scope={props.scope} />;
		case "Box":
			return <UIBox node={props.node} runtime={props.runtime} scope={props.scope} />;
		case "Grid":
			return <UIGrid node={props.node} runtime={props.runtime} scope={props.scope} />;
		case "Card":
			return <UICard node={props.node} runtime={props.runtime} scope={props.scope} />;
		case "Divider":
			return <View style={{ height: 1, backgroundColor: T.separator, width: "100%" }} />;
		case "Spacer":
			return <View style={{ flex: 1 }} />;
		case "Form":
			return <UIForm node={props.node} runtime={props.runtime} scope={props.scope} />;
		case "Carousel":
			return <UICarousel node={props.node} runtime={props.runtime} scope={props.scope} />;

		case "Title":
			return <UITitle node={props.node} runtime={props.runtime} scope={props.scope} />;
		case "Text":
			return <UITextComp node={props.node} runtime={props.runtime} scope={props.scope} />;
		case "Caption":
			return <UICaption node={props.node} runtime={props.runtime} scope={props.scope} />;
		case "Label":
			return <UILabelComp node={props.node} runtime={props.runtime} scope={props.scope} />;
		case "Badge":
			return <UIBadge node={props.node} runtime={props.runtime} scope={props.scope} />;
		case "Link":
			return <UILink node={props.node} runtime={props.runtime} scope={props.scope} />;
		case "Markdown":
			return <UIMarkdown node={props.node} runtime={props.runtime} scope={props.scope} />;
		case "Quote":
			return <UIQuote node={props.node} runtime={props.runtime} scope={props.scope} />;
		case "Code":
			return <UICode node={props.node} runtime={props.runtime} scope={props.scope} />;
		case "List":
			return <UIList node={props.node} runtime={props.runtime} scope={props.scope} />;
		case "ListItem":
			return <UIListItem node={props.node} runtime={props.runtime} scope={props.scope} />;

		case "Button":
			return <UIButton node={props.node} runtime={props.runtime} scope={props.scope} />;
		case "IconButton":
			return <UIIconButton node={props.node} runtime={props.runtime} scope={props.scope} />;
		case "Pressable":
			return <UIPressable node={props.node} runtime={props.runtime} scope={props.scope} />;
		case "Input":
			return <UIInput node={props.node} runtime={props.runtime} scope={props.scope} />;
		case "TextArea":
			return <UITextArea node={props.node} runtime={props.runtime} scope={props.scope} />;
		case "Select":
			return <UISelect node={props.node} runtime={props.runtime} scope={props.scope} />;
		case "SegmentedControl":
			return <UISegmented node={props.node} runtime={props.runtime} scope={props.scope} />;
		case "Slider":
			return <UISlider node={props.node} runtime={props.runtime} scope={props.scope} />;
		case "Checkbox":
			return <UICheckbox node={props.node} runtime={props.runtime} scope={props.scope} />;
		case "RadioGroup":
			return <UIRadioGroup node={props.node} runtime={props.runtime} scope={props.scope} />;
		case "DatePicker":
			return <UIDatePicker node={props.node} runtime={props.runtime} scope={props.scope} />;
		case "Timer":
			return <UITimerComp node={props.node} runtime={props.runtime} scope={props.scope} />;

		case "Image":
			return <UIImage node={props.node} runtime={props.runtime} scope={props.scope} />;
		case "SearchImage":
			return <UISearchImage node={props.node} runtime={props.runtime} scope={props.scope} />;
		case "Icon":
			return <UIIcon node={props.node} runtime={props.runtime} scope={props.scope} />;
		case "Table":
			return <UITable node={props.node} runtime={props.runtime} scope={props.scope} />;
		case "Chart":
			return <UIChart node={props.node} runtime={props.runtime} scope={props.scope} />;
		case "Map":
			return <UIMap node={props.node} runtime={props.runtime} scope={props.scope} />;
		case "WeatherCard":
			return <UIWeatherCard node={props.node} runtime={props.runtime} scope={props.scope} />;
		case "MapMarker":
			// 单独出现时只展示标题（正常由 Map 消费）。
			return <UITextComp node={props.node} runtime={props.runtime} scope={props.scope} />;

		case "Flashcard":
			return <UIFlashcard node={props.node} runtime={props.runtime} scope={props.scope} />;
		case "Celebration":
			return <UICelebration node={props.node} runtime={props.runtime} scope={props.scope} />;

		default:
			return <UIUnknown name={name} />;
	}
}

function UIUnknown(props: { name: string }) {
	return (
		<View
			style={{
				paddingHorizontal: space.x3,
				paddingVertical: space.x2,
				borderRadius: 10,
				borderWidth: 1,
				borderColor: T.border,
				backgroundColor: T.surfaceSecondary,
				alignSelf: "flex-start",
			}}
		>
			<Text style={{ fontSize: text.xs.size, color: T.muted }}>
				{`未实现的组件：${props.name}`}
			</Text>
		</View>
	);
}

// ---------------------------------------------------------------------------
// 布局
// ---------------------------------------------------------------------------

function UICol(props: { node: CallNode; runtime: UIRuntime; scope?: UIScope }) {
	const gapRaw = evNum(props.runtime, props.node.args[1], props.scope, Number.NaN);
	const gap = Number.isNaN(gapRaw) ? space.x3 : gapRaw * 4;
	const items = childNodes(props.runtime, props.node.args[0] ? [props.node.args[0]] : [], props.scope);
	return (
		<View
			style={{
				flexDirection: "column",
				gap,
				width: "100%",
				alignItems: align(ev(props.runtime, props.node.args[2], props.scope)),
			}}
		>
			<Each of={items} key={(item, i) => i}>
				{(item) => <Render node={item()} runtime={props.runtime} scope={props.scope} />}
			</Each>
		</View>
	);
}

function UIRow(props: { node: CallNode; runtime: UIRuntime; scope?: UIScope }) {
	const gapRaw = evNum(props.runtime, props.node.args[1], props.scope, Number.NaN);
	const gap = Number.isNaN(gapRaw) ? space.x3 : gapRaw * 4;
	const rawItems = childNodes(props.runtime, props.node.args[0] ? [props.node.args[0]] : [], props.scope);
	// Spacer 在 NSH 的行布局里容易把后一个文本挤出可视区；改成 space-between 并过滤掉它。
	const hasSpacer = rawItems.some((n) => n.type === "call" && n.callee === "Spacer");
	const items = hasSpacer ? rawItems.filter((n) => !(n.type === "call" && n.callee === "Spacer")) : rawItems;
	const wrap = ev(props.runtime, props.node.args[4], props.scope) === true;
	return (
		<View
			style={{
				flexDirection: "row",
				gap,
				alignItems: align(ev(props.runtime, props.node.args[2], props.scope)),
				justifyContent: hasSpacer ? "space-between" : justify(ev(props.runtime, props.node.args[3], props.scope)),
				flexWrap: wrap ? "wrap" : "nowrap",
				alignSelf: "stretch",
			}}
		>
			<Each of={items} key={(item, i) => i}>
				{(item) => <Render node={item()} runtime={props.runtime} scope={props.scope} />}
			</Each>
		</View>
	);
}

function UIBox(props: { node: CallNode; runtime: UIRuntime; scope?: UIScope }) {
	const a = props.node.args;
	const items = childNodes(props.runtime, a[0] ? [a[0]] : [], props.scope);
	const direction = ev(props.runtime, a[1], props.scope) === "row" ? "row" : "column";
	const gap = a[2] ? evNum(props.runtime, a[2], props.scope, 0) * 4 : undefined;
	const padding = a[3] ? evNum(props.runtime, a[3], props.scope, 0) * 4 : undefined;
	const background = bgColor(ev(props.runtime, a[4], props.scope));
	const r = radius(ev(props.runtime, a[5], props.scope));
	const border = ev(props.runtime, a[6], props.scope) === true;
	const width = ev(props.runtime, a[7], props.scope) as number | string | undefined;
	const height = ev(props.runtime, a[8], props.scope) as number | string | undefined;
	const flex = a[9] ? evNum(props.runtime, a[9], props.scope, 0) : undefined;

	return (
		<View
			style={{
				flexDirection: direction,
				gap,
				padding,
				backgroundColor: background,
				borderRadius: r,
				borderWidth: border ? 1 : undefined,
				borderColor: border ? T.border : undefined,
				width: width as DimensionValue | undefined,
				height: height as DimensionValue | undefined,
				flex: flex !== undefined ? Math.max(0, flex) : undefined,
				alignItems: align(ev(props.runtime, a[10], props.scope)),
				justifyContent: justify(ev(props.runtime, a[11], props.scope)),
				flexWrap: ev(props.runtime, a[12], props.scope) === true ? "wrap" : "nowrap",
				overflow: r !== undefined ? "hidden" : undefined,
			}}
		>
			<Each of={items} key={(item, i) => i}>
				{(item) => <Render node={item()} runtime={props.runtime} scope={props.scope} />}
			</Each>
		</View>
	);
}

function UIGrid(props: { node: CallNode; runtime: UIRuntime; scope?: UIScope }) {
	const a = props.node.args;
	const items = childNodes(props.runtime, a[0] ? [a[0]] : [], props.scope);
	// NSH 在百分比 / flex 均分的窄格里会给带内边距的子节点算出零宽；网格退化为纵向堆叠，
	// 保证每个子项都能完整渲染（画廊演示与回答卡的内容优先于多列排布）。
	const gap = a[3] ? evNum(props.runtime, a[3], props.scope, 0) * 4 : space.x3;
	return (
		<View style={{ flexDirection: "column", gap, width: "100%" }}>
			<Each of={items} key={(item, i) => i}>
				{(item) => <Render node={item()} runtime={props.runtime} scope={props.scope} />}
			</Each>
		</View>
	);
}

function UICard(props: { node: CallNode; runtime: UIRuntime; scope?: UIScope }) {
	const a = props.node.args;
	const variant = ev(props.runtime, a[1], props.scope);
	// NSH 布局在 16pt 内边距下会把内容挤成零宽；卡片内边距封顶 12。
	const padding = Math.min(12, a[2] ? evNum(props.runtime, a[2], props.scope, 0) * 4 : space.x3);
	const gap = Math.min(12, a[3] ? evNum(props.runtime, a[3], props.scope, 0) * 4 : space.x2);
	const soft = variant === "soft";
	const items = childNodes(props.runtime, a[0] ? [a[0]] : [], props.scope);

	return (
		<View
			style={{
				flexDirection: "column",
				gap,
				padding,
				backgroundColor: soft ? T.surfaceSecondary : T.surface,
				borderRadius: 16,
				width: "100%",
			}}
		>
			<Each of={items} key={(item, i) => i}>
				{(item) => <Render node={item()} runtime={props.runtime} scope={props.scope} />}
			</Each>
		</View>
	);
}

function UIForm(props: { node: CallNode; runtime: UIRuntime; scope?: UIScope }) {
	const items = childNodes(props.runtime, props.node.args[0] ? [props.node.args[0]] : [], props.scope);
	return (
		<View style={{ width: "100%", gap: space.x4 }}>
			<Each of={items} key={(item, i) => i}>
				{(item) => <Render node={item()} runtime={props.runtime} scope={props.scope} />}
			</Each>
		</View>
	);
}

function UICarousel(props: { node: CallNode; runtime: UIRuntime; scope?: UIScope }) {
	const items = childNodes(props.runtime, props.node.args[0] ? [props.node.args[0]] : [], props.scope);
	const itemWidth = evNum(props.runtime, props.node.args[1], props.scope, 280);
	return (
		<Carousel
			items={items}
			itemWidth={itemWidth}
			height={180}
			renderItem={(item) => (
				<View style={{ padding: space.x3, width: "100%" }}>
					<Render node={item} runtime={props.runtime} scope={props.scope} />
				</View>
			)}
		/>
	);
}

// ---------------------------------------------------------------------------
// 文本
// ---------------------------------------------------------------------------

function UITitle(props: { node: CallNode; runtime: UIRuntime; scope?: UIScope }) {
	const sizeName = evStr(props.runtime, props.node.args[1], props.scope, "md");
	const size = TITLE_SIZE[sizeName] ?? TITLE_SIZE["md"]!;
	const fg = color(ev(props.runtime, props.node.args[2], props.scope));
	return (
		<Text
			style={{
				fontSize: size,
				lineHeight: size * 1.25,
				fontWeight: "600",
				color: fg,
				flexShrink: 1,
			}}
		>
			{evStr(props.runtime, props.node.args[0], props.scope)}
		</Text>
	);
}

function markdownText(
	props: { node: CallNode; runtime: UIRuntime; scope?: UIScope },
	index: number,
): string {
	const value = props.runtime.eval(props.node.args[index]!, props.scope);
	if (Array.isArray(value)) {
		return value
			.map((v) => (v && typeof v === "object" && "text" in v ? String((v as { text: unknown }).text) : String(v ?? "")))
			.join("");
	}
	return value === null || value === undefined ? "" : String(value);
}

function UITextComp(props: { node: CallNode; runtime: UIRuntime; scope?: UIScope }) {
	const sizeName = evStr(props.runtime, props.node.args[1], props.scope, "md");
	const size = TEXT_SIZE[sizeName] ?? TEXT_SIZE["md"]!;
	const fg = color(ev(props.runtime, props.node.args[2], props.scope));
	const weightRaw = evStr(props.runtime, props.node.args[3], props.scope, "normal");
	const weight = weightRaw === "medium" ? "500" : weightRaw === "semibold" ? "600" : "400";
	const italic = ev(props.runtime, props.node.args[4], props.scope) === true;
	const strike = ev(props.runtime, props.node.args[5], props.scope) === true;

	const raw = markdownText(props, 0);
	const style = {
		fontSize: size,
		lineHeight: size * 1.55,
		color: fg,
		fontWeight: weight as "400" | "500" | "600",
		fontStyle: italic ? ("italic" as const) : undefined,
		textDecorationLine: strike ? ("line-through" as const) : undefined,
		flexShrink: 1,
	};

	// 纯文本走 Text（行内、可收缩）；带 Markdown 标记才交给 TextView（块级富文本）。
	if (!/[\*`\[]/.test(raw)) {
		return <Text style={style}>{raw}</Text>;
	}
	return <TextViewLite markdown={raw} style={style} />;
}

function UICaption(props: { node: CallNode; runtime: UIRuntime; scope?: UIScope }) {
	const raw = evStr(props.runtime, props.node.args[0], props.scope);
	return (
		<Text style={{ fontSize: text.xs.size, lineHeight: text.xs.line, color: T.muted }}>{raw}</Text>
	);
}

function UILabelComp(props: { node: CallNode; runtime: UIRuntime; scope?: UIScope }) {
	return (
		<Text style={{ fontSize: text.sm.size, fontWeight: "600", color: T.foreground }}>
			{evStr(props.runtime, props.node.args[0], props.scope)}
		</Text>
	);
}

const BADGE_COLOR: Record<string, "default" | "accent" | "success" | "warning" | "danger"> = {
	neutral: "default",
	info: "accent",
	success: "success",
	warning: "warning",
	danger: "danger",
	purple: "accent",
	pink: "danger",
};

function UIBadge(props: { node: CallNode; runtime: UIRuntime; scope?: UIScope }) {
	const label = evStr(props.runtime, props.node.args[0], props.scope);
	const colorName = evStr(props.runtime, props.node.args[1], props.scope, "neutral");
	const iconName = evStr(props.runtime, props.node.args[2], props.scope);
	return (
		<Badge
			standalone
			color={BADGE_COLOR[colorName] ?? "default"}
			icon={iconName ? (iconName as IconsName) : undefined}
			style={{ alignSelf: "flex-start" }}
		>
			{label}
		</Badge>
	);
}

function UILink(props: { node: CallNode; runtime: UIRuntime; scope?: UIScope }) {
	const label = evStr(props.runtime, props.node.args[0], props.scope);
	const url = evStr(props.runtime, props.node.args[1], props.scope);
	return (
		<View
			role="button"
			onPress={() => {
				if (url.startsWith("https://") || url.startsWith("http://")) openUrl(url);
			}}
			style={{ flexDirection: "row", alignItems: "center", gap: 4, alignSelf: "flex-start" }}
		>
			<Text style={{ fontSize: text.sm.size, color: T.accentSoftFg, textDecorationLine: "underline" }}>
				{label || url}
			</Text>
			<Icons name="arrow-right" size={12} color={T.accentSoftFg} />
		</View>
	);
}

function UIMarkdown(props: { node: CallNode; runtime: UIRuntime; scope?: UIScope }) {
	return <TextViewLite markdown={evStr(props.runtime, props.node.args[0], props.scope)} />;
}

function UIQuote(props: { node: CallNode; runtime: UIRuntime; scope?: UIScope }) {
	const body = evStr(props.runtime, props.node.args[0], props.scope);
	return (
		<View
			style={{
				width: "100%",
				borderLeftWidth: 3,
				borderLeftColor: T.separatorTertiary,
				paddingLeft: space.x3,
				paddingVertical: 2,
			}}
		>
			<TextViewLite markdown={body} style={{ color: T.muted, fontStyle: "italic" }} />
		</View>
	);
}

function UICode(props: { node: CallNode; runtime: UIRuntime; scope?: UIScope }) {
	const body = evStr(props.runtime, props.node.args[0], props.scope);
	const language = evStr(props.runtime, props.node.args[1], props.scope);
	return (
		<View
			style={{
				width: "100%",
				borderRadius: 12,
				borderWidth: 1,
				borderColor: T.border,
				backgroundColor: T.surfaceSecondary,
				padding: space.x3,
				gap: 4,
			}}
		>
			<If when={language !== ""}>
				<Text style={{ fontSize: 10, color: T.muted, fontFamily: "monospace" }}>{language}</Text>
			</If>
			<Scroll horizontal style={{ width: "100%" }}>
				<Text style={{ fontSize: 12, lineHeight: 18, fontFamily: "monospace", color: T.foreground }}>
					{body}
				</Text>
			</Scroll>
		</View>
	);
}

function TextViewLite(props: {
	markdown: string;
	style?: {
		fontSize?: number;
		lineHeight?: number;
		color?: string;
		fontWeight?: "400" | "500" | "600";
		fontStyle?: "italic";
		textDecorationLine?: "line-through";
	};
}) {
	return (
		<View style={{ flexShrink: 1, minWidth: 0 }}>
			<TextView markdown={props.markdown} styles={{ root: props.style }} />
		</View>
	);
}

/** 轻量 Markdown 净化为纯文本（供不需要块级排版的场景）。 */
function stripMarkdown(text: string): string {
	return text
		.replace(/\*\*(.+?)\*\*/g, "$1")
		.replace(/\*(.+?)\*/g, "$1")
		.replace(/`(.+?)`/g, "$1")
		.replace(/\[(.+?)\]\((.+?)\)/g, "$1");
}

// ---------------------------------------------------------------------------
// 列表
// ---------------------------------------------------------------------------

function UIList(props: { node: CallNode; runtime: UIRuntime; scope?: UIScope }) {
	const markerRaw = evStr(props.runtime, props.node.args[1], props.scope, "bullet");
	const marker = markerRaw === "number" ? "number" : markerRaw === "none" ? "none" : "bullet";
	const itemsValue = ev(props.runtime, props.node.args[0], props.scope);
	const items = Array.isArray(itemsValue) ? itemsValue : [];

	return (
		<View style={{ width: "100%", gap: 6 }}>
			<Each of={items} key={(item, i) => i}>
				{(item, idx) => (
					<View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
						<If when={marker !== "none"}>
							<View
								style={{
									minWidth: 18,
									height: 20,
									alignItems: "center",
									justifyContent: "center",
								}}
							>
								<If
									when={marker === "number"}
									else={<View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: T.muted, marginTop: 7 }} />}
								>
									<Text style={{ fontSize: text.xs.size, color: T.muted, fontWeight: "600" }}>
										{String(idx() + 1)}
									</Text>
								</If>
							</View>
						</If>
						<View style={{ flex: 1 }}>
							<If
								when={item() !== null && typeof item() === "object" && "__ui" in (item() as object)}
								else={<Text style={{ fontSize: text.sm.size, lineHeight: 21, color: T.foreground }}>{String(item() ?? "")}</Text>}
							>
								<RenderValue value={item()} runtime={props.runtime} />
							</If>
						</View>
					</View>
				)}
			</Each>
		</View>
	);
}

function UIListItem(props: { node: CallNode; runtime: UIRuntime; scope?: UIScope }) {
	const title = evStr(props.runtime, props.node.args[0], props.scope);
	const description = evStr(props.runtime, props.node.args[1], props.scope);
	const marker = evStr(props.runtime, props.node.args[2], props.scope);
	return (
		<View style={{ width: "100%", gap: 2 }}>
			<Text style={{ fontSize: text.sm.size, fontWeight: "600", color: T.foreground }}>
				{marker ? `${marker}  ${title}` : title}
			</Text>
			<Text
				style={{
					fontSize: text.xs.size,
					lineHeight: 19,
					color: T.muted,
				}}
			>
				{description}
			</Text>
		</View>
	);
}

// ---------------------------------------------------------------------------
// 输入
// ---------------------------------------------------------------------------

function actionNode(node: CallNode, index: number): UINode | undefined {
	const arg = node.args[index];
	if (!arg) return undefined;
	if (arg.type === "call" && arg.callee.startsWith("@")) return arg;
	return undefined;
}

function runOrSend(runtime: UIRuntime, node: CallNode, index: number, label: string, scope?: UIScope) {
	const action = actionNode(node, index);
	if (action) {
		runtime.runAction(action, scope);
	} else if (label) {
		runtime.onAction?.({ type: "assistant", message: label });
	}
}

const BUTTON_VARIANT: Record<string, number> = {
	solid: 0,
	outline: 3,
	soft: 1,
	ghost: 4,
};

function UIButton(props: { node: CallNode; runtime: UIRuntime; scope?: UIScope }) {
	const label = evStr(props.runtime, props.node.args[0], props.scope);
	const variantName = evStr(props.runtime, props.node.args[2], props.scope, "solid");
	const colorName = evStr(props.runtime, props.node.args[3], props.scope, "primary");
	const sizeName = evStr(props.runtime, props.node.args[4], props.scope, "md");
	const iconName = evStr(props.runtime, props.node.args[5], props.scope);
	const disabled = ev(props.runtime, props.node.args[6], props.scope) === true;
	const block = ev(props.runtime, props.node.args[7], props.scope) === true;

	const variant =
		colorName === "danger"
			? variantName === "solid"
				? 5
				: 6
			: colorName === "success" && variantName === "solid"
				? 0
				: BUTTON_VARIANT[variantName] ?? 0;

	return (
		<View style={{ width: block ? "100%" : undefined, alignSelf: "flex-start" }}>
			<StyledButton
				label={label}
				variant={variant}
				size={sizeName === "sm" ? "sm" : sizeName === "lg" ? "lg" : "md"}
				icon={iconName ? (iconName as IconsName) : undefined}
				disabled={disabled}
				stretch={block}
				onPress={() => runOrSend(props.runtime, props.node, 1, label, props.scope)}
			/>
		</View>
	);
}

function UIIconButton(props: { node: CallNode; runtime: UIRuntime; scope?: UIScope }) {
	const iconName = evStr(props.runtime, props.node.args[0], props.scope);
	const label = evStr(props.runtime, props.node.args[2], props.scope, iconName);
	const variantName = evStr(props.runtime, props.node.args[3], props.scope, "outline");
	return (
		<StyledButton
			label={label}
			iconOnly
			icon={iconName as IconsName}
			variant={variantName === "solid" ? 0 : variantName === "ghost" ? 4 : 3}
			onPress={() => runOrSend(props.runtime, props.node, 1, label, props.scope)}
		/>
	);
}

function UIPressable(props: { node: CallNode; runtime: UIRuntime; scope?: UIScope }) {
	const selected = ev(props.runtime, props.node.args[2], props.scope) === true;
	const padding = props.node.args[3] ? evNum(props.runtime, props.node.args[3], props.scope, 0) * 4 : space.x3;
	const background = bgColor(ev(props.runtime, props.node.args[4], props.scope)) ?? T.surface;
	const r = radius(ev(props.runtime, props.node.args[5], props.scope)) ?? 12;
	const items = childNodes(props.runtime, props.node.args[0] ? [props.node.args[0]] : [], props.scope);

	return (
		<View
			role="button"
			onPress={() => runOrSend(props.runtime, props.node, 1, "", props.scope)}
			style={{
				padding,
				borderRadius: r,
				backgroundColor: background,
				borderWidth: selected ? 2 : 1,
				borderColor: selected ? T.accent : T.border,
				alignSelf: "flex-start",
				minWidth: 80,
			}}
		>
			<Each of={items} key={(item, i) => i}>
				{(item) => <Render node={item()} runtime={props.runtime} scope={props.scope} />}
			</Each>
		</View>
	);
}

function UIInput(props: { node: CallNode; runtime: UIRuntime; scope?: UIScope }) {
	const name = varName(props.node.args[0]);
	const label = evStr(props.runtime, props.node.args[1], props.scope);
	const typeName = evStr(props.runtime, props.node.args[2], props.scope, "text");
	const placeholder = evStr(props.runtime, props.node.args[3], props.scope);
	const numeric = typeName === "number";

	return (
		<View style={{ width: "100%", gap: 6 }}>
			<If when={label !== ""}>
				<Text style={{ fontSize: text.xs.size, fontWeight: "600", color: T.muted }}>{label}</Text>
			</If>
			<Input
				value={() => (name ? String(props.runtime.varValue(name) ?? "") : "")}
				onChange={(next) => {
					if (!name) return;
					if (numeric) {
						const parsed = Number(next.replace(/,/g, ""));
						props.runtime.setVar(name, next.trim() === "" ? 0 : Number.isFinite(parsed) ? parsed : 0);
					} else {
						props.runtime.setVar(name, next);
					}
				}}
				placeholder={placeholder || label}
			/>
		</View>
	);
}

function UITextArea(props: { node: CallNode; runtime: UIRuntime; scope?: UIScope }) {
	const name = varName(props.node.args[0]);
	const label = evStr(props.runtime, props.node.args[1], props.scope);
	const placeholder = evStr(props.runtime, props.node.args[2], props.scope);
	return (
		<View style={{ width: "100%", gap: 6 }}>
			<If when={label !== ""}>
				<Text style={{ fontSize: text.xs.size, fontWeight: "600", color: T.muted }}>{label}</Text>
			</If>
			<Input
				multiline
				value={() => (name ? String(props.runtime.varValue(name) ?? "") : "")}
				onChange={(next) => {
					if (name) props.runtime.setVar(name, next);
				}}
				placeholder={placeholder || label}
			/>
		</View>
	);
}

function UISelect(props: { node: CallNode; runtime: UIRuntime; scope?: UIScope }) {
	const name = varName(props.node.args[0]);
	const options = optionsOf(ev(props.runtime, props.node.args[1], props.scope));
	const label = evStr(props.runtime, props.node.args[2], props.scope);
	const placeholder = evStr(props.runtime, props.node.args[3], props.scope, "请选择…");
	const sections: SelectSection[] = [
		{ kind: "section", items: options.map((o) => ({ id: o.value, label: o.label })) },
	];

	return (
		<View style={{ width: "100%", gap: 6 }}>
			<If when={label !== ""}>
				<Text style={{ fontSize: text.xs.size, fontWeight: "600", color: T.muted }}>{label}</Text>
			</If>
			<Select
				sections={sections}
				selected={() => {
					const current = name ? String(props.runtime.varValue(name) ?? "") : "";
					return new Set(current ? [current] : []);
				}}
				onToggle={(id) => {
					if (name) props.runtime.setVar(name, id);
				}}
				placeholder={placeholder}
				stretch
				panelWidth={260}
			/>
		</View>
	);
}

function UISegmented(props: { node: CallNode; runtime: UIRuntime; scope?: UIScope }) {
	const name = varName(props.node.args[0]);
	const options = optionsOf(ev(props.runtime, props.node.args[1], props.scope));
	const current = () => (name ? String(props.runtime.varValue(name) ?? "") : "");

	return (
		<View
			style={{
				flexDirection: "row",
				padding: 3,
				borderRadius: 10,
				backgroundColor: T.defaultBg,
				gap: 2,
				alignSelf: "flex-start",
			}}
		>
			<Each of={options} key={(o) => o.value}>
				{(item) => {
					const o = item();
					const active = () => current() === o.value;
					return (
						<View
							role="button"
							onPress={() => {
								if (name) props.runtime.setVar(name, o.value);
							}}
							style={{
								paddingHorizontal: space.x3,
								paddingVertical: 6,
								borderRadius: 8,
								backgroundColor: active() ? T.surface : "transparent",
								boxShadow: active() ? TShadow.surface : undefined,
							}}
						>
							<Text
								style={{
									fontSize: text.xs.size,
									fontWeight: active() ? "600" : "500",
									color: active() ? T.foreground : T.muted,
								}}
							>
								{o.label}
							</Text>
						</View>
					);
				}}
			</Each>
		</View>
	);
}

function UISlider(props: { node: CallNode; runtime: UIRuntime; scope?: UIScope }) {
	const name = varName(props.node.args[0]);
	const min = evNum(props.runtime, props.node.args[1], props.scope, 0);
	const max = evNum(props.runtime, props.node.args[2], props.scope, 100);
	const step = evNum(props.runtime, props.node.args[3], props.scope, 1);
	const label = evStr(props.runtime, props.node.args[4], props.scope);
	const unit = evStr(props.runtime, props.node.args[5], props.scope);

	const current = () => (name ? toNumber(props.runtime.varValue(name)) : min);

	return (
		<View style={{ width: "100%", gap: 6 }}>
			<View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
				<Text style={{ fontSize: text.xs.size, fontWeight: "600", color: T.muted }}>{label}</Text>
				<Text style={{ fontSize: text.xs.size, fontWeight: "600", color: T.foreground }}>
					{`${current()}${unit}`}
				</Text>
			</View>
			<Slider
				value={() => current()}
				minValue={min}
				maxValue={max}
				step={step}
				extent={280}
				onChange={(next) => {
					if (name) props.runtime.setVar(name, Array.isArray(next) ? next[0] : next);
				}}
			/>
		</View>
	);
}

function UICheckbox(props: { node: CallNode; runtime: UIRuntime; scope?: UIScope }) {
	const name = varName(props.node.args[0]);
	const label = evStr(props.runtime, props.node.args[1], props.scope);
	const lineThrough = ev(props.runtime, props.node.args[2], props.scope) === true;
	const checked = () => (name ? truthy(props.runtime.varValue(name)) : false);

	return (
		<View style={{ flexDirection: "row", alignItems: "center", gap: 8, width: "100%" }}>
			<Checkbox
				selected={checked}
				onToggle={() => {
					if (name) props.runtime.setVar(name, !checked());
				}}
			/>
			<Text
				style={{
					fontSize: text.sm.size,
					color: T.foreground,
					textDecorationLine: checked() && lineThrough ? "line-through" : undefined,
				}}
			>
				{label}
			</Text>
		</View>
	);
}

function UIRadioGroup(props: { node: CallNode; runtime: UIRuntime; scope?: UIScope }) {
	const name = varName(props.node.args[0]);
	const options = optionsOf(ev(props.runtime, props.node.args[1], props.scope));
	const label = evStr(props.runtime, props.node.args[2], props.scope);
	const current = () => (name ? String(props.runtime.varValue(name) ?? "") : "");

	return (
		<View style={{ width: "100%", gap: 8 }}>
			<If when={label !== ""}>
				<Text style={{ fontSize: text.xs.size, fontWeight: "600", color: T.muted }}>{label}</Text>
			</If>
			<Each of={options} key={(o) => o.value}>
				{(item) => {
					const o = item();
					const active = () => current() === o.value;
					return (
						<View
							role="button"
							onPress={() => {
								if (name) props.runtime.setVar(name, o.value);
							}}
							style={{
								flexDirection: "row",
								alignItems: "center",
								gap: 8,
								paddingVertical: 6,
							}}
						>
							<View
								style={{
									width: 16,
									height: 16,
									borderRadius: 8,
									borderWidth: active() ? 5 : 1.5,
									borderColor: active() ? T.accent : T.separatorTertiary,
									backgroundColor: T.surface,
								}}
							/>
							<Text style={{ fontSize: text.sm.size, color: T.foreground }}>{o.label}</Text>
						</View>
					);
				}}
			</Each>
		</View>
	);
}

function UIDatePicker(props: { node: CallNode; runtime: UIRuntime; scope?: UIScope }) {
	const name = varName(props.node.args[0]);
	const label = evStr(props.runtime, props.node.args[1], props.scope, "日期");
	const current = () => (name ? String(props.runtime.varValue(name) ?? "") : "");

	const shift = (days: number) => {
		if (!name) return;
		const d = new Date(current());
		if (Number.isNaN(d.getTime())) return;
		d.setDate(d.getDate() + days);
		props.runtime.setVar(name, d.toISOString().slice(0, 10));
	};

	return (
		<View style={{ width: "100%", gap: 6 }}>
			<Text style={{ fontSize: text.xs.size, fontWeight: "600", color: T.muted }}>{label}</Text>
			<View
				style={{
					flexDirection: "row",
					alignItems: "center",
					justifyContent: "space-between",
					paddingHorizontal: space.x3,
					height: 36,
					borderRadius: 12,
					backgroundColor: T.surface,
					boxShadow: TShadow.field,
				}}
			>
				<View role="button" onPress={() => shift(-1)} style={{ padding: 4 }}>
					<Icons name="chevron-left" size={16} color={T.muted} />
				</View>
				<Text style={{ fontSize: text.sm.size, color: T.foreground, fontWeight: "500" }}>
					{current() || "选择日期"}
				</Text>
				<View role="button" onPress={() => shift(1)} style={{ padding: 4 }}>
					<Icons name="chevron-right" size={16} color={T.muted} />
				</View>
			</View>
		</View>
	);
}

function UITimerComp(props: { node: CallNode; runtime: UIRuntime; scope?: UIScope }) {
	const name = varName(props.node.args[0]);
	const label = evStr(props.runtime, props.node.args[1], props.scope, "倒计时");
	const left = () => (name ? Math.max(0, Math.round(toNumber(props.runtime.varValue(name)))) : 0);

	return (
		<View
			style={{
				flexDirection: "row",
				alignItems: "center",
				justifyContent: "space-between",
				width: "100%",
				paddingHorizontal: space.x4,
				paddingVertical: space.x3,
				borderRadius: 14,
				borderWidth: 1,
				borderColor: T.border,
				backgroundColor: T.surface,
			}}
		>
			<View style={{ gap: 2 }}>
				<Text style={{ fontSize: text.xs.size, fontWeight: "600", color: T.muted }}>{label}</Text>
				<Text style={{ fontSize: 24, fontWeight: "700", fontFamily: "monospace", color: T.foreground }}>
					{`${String(Math.floor(left() / 60)).padStart(2, "0")}:${String(left() % 60).padStart(2, "0")}`}
				</Text>
			</View>
			<View style={{ flexDirection: "row", gap: 8 }}>
				<StyledButton
					label="-1 分"
					variant={1}
					size="sm"
					onPress={() => {
						if (name) props.runtime.setVar(name, Math.max(0, left() - 60));
					}}
				/>
				<StyledButton
					label="+1 分"
					variant={1}
					size="sm"
					onPress={() => {
						if (name) props.runtime.setVar(name, left() + 60);
					}}
				/>
			</View>
		</View>
	);
}

// ---------------------------------------------------------------------------
// 媒体与数据
// ---------------------------------------------------------------------------

function UIImage(props: { node: CallNode; runtime: UIRuntime; scope?: UIScope }) {
	const src = evStr(props.runtime, props.node.args[0], props.scope);
	const radiusRaw = evNum(props.runtime, props.node.args[1], props.scope, Number.NaN);
	const r = Number.isNaN(radiusRaw) ? 12 : radiusRaw;
	return (
		<View style={{ width: "100%", borderRadius: r, overflow: "hidden", backgroundColor: T.surfaceSecondary }}>
			<Image src={src} style={{ width: "100%", height: 180 }} />
		</View>
	);
}

function UISearchImage(props: { node: CallNode; runtime: UIRuntime; scope?: UIScope }) {
	const query = evStr(props.runtime, props.node.args[0], props.scope);
	return (
		<View
			style={{
				width: "100%",
				height: 150,
				borderRadius: 12,
				backgroundColor: T.surfaceSecondary,
				borderWidth: 1,
				borderColor: T.border,
				alignItems: "center",
				justifyContent: "center",
				gap: 6,
			}}
		>
			<Icons name="image" size={24} color={T.muted} />
			<Text style={{ fontSize: text.xs.size, color: T.muted }}>{query || "图片"}</Text>
		</View>
	);
}

const ICON_SIZE: Record<string, number> = { sm: 14, md: 16, lg: 20, xl: 24 };

function UIIcon(props: { node: CallNode; runtime: UIRuntime; scope?: UIScope }) {
	const name = evStr(props.runtime, props.node.args[0], props.scope);
	const sizeName = evStr(props.runtime, props.node.args[1], props.scope, "md");
	const size = ICON_SIZE[sizeName] ?? 16;
	const fg = color(ev(props.runtime, props.node.args[2], props.scope));
	return <Icons name={name as IconsName} size={size} color={fg} />;
}

function UITable(props: { node: CallNode; runtime: UIRuntime; scope?: UIScope }) {
	const headersValue = ev(props.runtime, props.node.args[0], props.scope);
	const rowsValue = ev(props.runtime, props.node.args[1], props.scope);
	const headers = Array.isArray(headersValue) ? headersValue.map(String) : [];
	const rows = Array.isArray(rowsValue) ? (rowsValue as unknown[][]) : [];

	return (
		<View
			style={{
				width: "100%",
				borderRadius: 12,
				borderWidth: 1,
				borderColor: T.border,
				overflow: "hidden",
			}}
		>
			<View style={{ width: "100%", backgroundColor: T.surfaceSecondary }}>
				<Text style={{ fontSize: text.xs.size, fontWeight: "600", color: T.muted, paddingHorizontal: space.x3, paddingVertical: 8 }}>
					{headers.join("   ·   ")}
				</Text>
			</View>
			<Each of={rows} key={(row, i) => `${i}:${JSON.stringify(row)}`}>
				{(row, idx) => (
					<View
						style={{
							width: "100%",
							paddingHorizontal: space.x3,
							paddingVertical: 8,
							borderTopWidth: 1,
							borderTopColor: T.separator,
							backgroundColor: idx() % 2 === 0 ? T.surface : "transparent",
						}}
					>
						<Text style={{ fontSize: text.sm.size, lineHeight: 20, color: T.foreground }}>
							{Array.isArray(row()) ? (row() as unknown[]).map((cell) => (cell && typeof cell === "object" ? "◆" : String(cell ?? ""))).join("   ·   ") : ""}
						</Text>
					</View>
				)}
			</Each>
		</View>
	);
}

function UIChart(props: { node: CallNode; runtime: UIRuntime; scope?: UIScope }) {
	const a = props.node.args;
	const typeName = evStr(props.runtime, a[0], props.scope, "bar");
	const rowsValue = ev(props.runtime, a[1], props.scope);
	const x = evStr(props.runtime, a[2], props.scope, "label");
	const seriesValue = ev(props.runtime, a[3], props.scope);
	const formatName = evStr(props.runtime, a[4], props.scope);
	const currency = evStr(props.runtime, a[5], props.scope, "USD");
	const stacked = ev(props.runtime, a[6], props.scope) === true;

	const rows: ChartRow[] = Array.isArray(rowsValue)
		? (rowsValue.filter((r) => r !== null && typeof r === "object") as ChartRow[])
		: [];
	const series = Array.isArray(seriesValue) ? seriesValue.map(String) : [];

	return (
		<Chart
			type={typeName as ChartType}
			rows={rows}
			x={x}
			series={series}
			format={formatName ? (formatName as FormatKind) : "number"}
			currency={currency}
			stacked={stacked}
			height={220}
		/>
	);
}

/** `WeatherCard(城市, 预报数组)`：天气专用卡片，数组逐项必须是真实工具结果。 */
const WX_ICON_NAMES: WxIcon[] = ["sun", "cloud", "rain", "bolt"];
const WX_SKY_NAMES: WxSky[] = ["clear", "cloudy", "rain", "storm"];

function UIWeatherCard(props: { node: CallNode; runtime: UIRuntime; scope?: UIScope }) {
	const a = props.node.args;
	const place = evStr(props.runtime, a[0], props.scope).trim();
	const rows = ev(props.runtime, a[1], props.scope);

	const days: WeatherDay[] = [];
	if (Array.isArray(rows)) {
		for (const row of rows) {
			if (!row || typeof row !== "object" || Array.isArray(row)) continue;
			const o = row as Record<string, unknown>;
			const icon = String(o.icon ?? "") as WxIcon;
			const sky = String(o.sky ?? "") as WxSky;
			const t = Number(o.t);
			const hi = Number(o.hi);
			const lo = Number(o.lo);
			// 只在字段齐全、且数字来自真实值时收下；不替模型补数。
			if (!WX_ICON_NAMES.includes(icon) || !WX_SKY_NAMES.includes(sky)) continue;
			if (![t, hi, lo].every((n) => Number.isFinite(n))) continue;
			days.push({
				day: String(o.day ?? ""),
				tab: String(o.tab ?? ""),
				icon,
				sky,
				cond: String(o.cond ?? ""),
				t,
				hi,
				lo,
			});
		}
	}
	if (!place || days.length === 0) return <UIFallbackText text="天气数据不可用" />;
	return <WeatherCard place={place} days={days} />;
}

interface RawMarker {
	title: string;
	lat: number;
	lng: number;
	category: string;
}

function UIMap(props: { node: CallNode; runtime: UIRuntime; scope?: UIScope }) {
	const listValue = ev(props.runtime, props.node.args[0], props.scope);
	const items = Array.isArray(listValue) ? listValue : [];

	const raw: RawMarker[] = [];
	items.forEach((item) => {
		if (item && typeof item === "object" && "__ui" in item) {
			const node = (item as { node: CallNode }).node;
			raw.push({
				title: evStr(props.runtime, node.args[0], props.scope),
				lat: evNum(props.runtime, node.args[1], props.scope, 0),
				lng: evNum(props.runtime, node.args[2], props.scope, 0),
				category: evStr(props.runtime, node.args[3], props.scope),
			});
		}
	});

	const lats = raw.map((m) => m.lat);
	const lngs = raw.map((m) => m.lng);
	const minLat = lats.length ? Math.min(...lats) : 0;
	const maxLat = lats.length ? Math.max(...lats) : 1;
	const minLng = lngs.length ? Math.min(...lngs) : 0;
	const maxLng = lngs.length ? Math.max(...lngs) : 1;

	const palette = ["#0285FF", "#17A34A", "#F59E0B", "#EC4899", "#A855F7", "#0EA5C6"];

	const markers: MapMarkerData[] = raw.map((m, i) => ({
		id: `m${i}`,
		title: m.title,
		category: m.category,
		x: 30 + ((m.lng - minLng) / (maxLng - minLng || 1)) * 340,
		y: 24 + ((maxLat - m.lat) / (maxLat - minLat || 1)) * 150,
		color: palette[i % palette.length],
	}));

	return <MapView markers={markers} showRoute={true} height={230} />;
}

// ---------------------------------------------------------------------------
// 互动
// ---------------------------------------------------------------------------

function UIFlashcard(props: { node: CallNode; runtime: UIRuntime; scope?: UIScope }) {
	const front = evStr(props.runtime, props.node.args[0], props.scope);
	const back = evStr(props.runtime, props.node.args[1], props.scope, "（背面未提供内容）");
	const tag = evStr(props.runtime, props.node.args[2], props.scope);
	const hint = evStr(props.runtime, props.node.args[3], props.scope);
	const counter = evStr(props.runtime, props.node.args[4], props.scope);
	return (
		<Flashcard front={front} back={back} tag={tag || undefined} hint={hint || undefined} counter={counter || undefined} />
	);
}

function UICelebration(props: { node: CallNode; runtime: UIRuntime; scope?: UIScope }) {
	const active = ev(props.runtime, props.node.args[0], props.scope) === true;
	const count = evNum(props.runtime, props.node.args[1], props.scope, 50);
	return <Celebration active={active} count={count} height={150} />;
}

// ---------------------------------------------------------------------------
// @Each
// ---------------------------------------------------------------------------

function UIEach(props: { node: CallNode; runtime: UIRuntime; scope?: UIScope }) {
	const listValue = ev(props.runtime, props.node.args[0], props.scope);
	const list = Array.isArray(listValue) ? listValue : [];
	const varNode = props.node.args[1];
	const varName = varNode && varNode.type === "literal" && typeof varNode.value === "string" ? varNode.value : "item";
	const body = props.node.args[2];

	return (
		<View style={{ flexDirection: "column", gap: space.x2, width: "100%" }}>
			<Each of={list} key={(item, i) => i}>
				{(item, idx) => (
					<Render
						node={body!}
						runtime={props.runtime}
						scope={{ ...(props.scope ?? {}), [varName!]: item(), i: idx() }}
					/>
				)}
			</Each>
		</View>
	);
}

// ---------------------------------------------------------------------------
// 演示
// ---------------------------------------------------------------------------

const TRIP_PROGRAM = `
root = Col([head, photos, stats, timeline, map, actions], 6)

head = Col([Title("旧金山一日漫游", "2xl"), Text("从渡轮大厦的咖啡香出发，穿过九曲花街，在金门大桥看日落。全程约 **6.4 公里**，适合步行与公交混搭。", "md", "muted")], 2)

photos = Grid([p1, p2, p3], 3, 120, 2)
p1 = SearchImage("Ferry Building San Francisco")
p2 = SearchImage("Lombard Street San Francisco")
p3 = SearchImage("Golden Gate Bridge sunset")

stats = Grid([s1, s2, s3], 3, 80, 3)
s1 = Box([Caption("步行距离"), Title("6.4 km", "xl")], null, 1, 3, "surface", "lg", null, "100%")
s2 = Box([Caption("公交一日票"), Title("$5.50", "xl")], null, 1, 3, "surface", "lg", null, "100%")
s3 = Box([Caption("日落时间"), Title("19:42", "xl")], null, 1, 3, "surface", "lg", null, "100%")

timeline = Card([Title("行程时间线", "md"), List([
  ListItem("渡轮大厦 · 早餐", "Blue Bottle 咖啡与 Acme 酸面包，顺路逛农夫市集。", "08:30"),
  ListItem("渔人码头 · 海狮", "39 号码头看海狮晒太阳，尝一碗蛤蜊浓汤。", "10:15"),
  ListItem("九曲花街 · 拍照", "从 Hyde 街自上而下走，绣球花在春天最盛。", "13:00"),
  ListItem("金门大桥 · 日落", "Battery East 步道视野最好，风大记得加外套。", "18:30")
], "none", true)], "soft", 4)

map = Map([m1, m2, m3, m4], true)
m1 = MapMarker("渡轮大厦", 37.7955, -122.3937, "美食")
m2 = MapMarker("渔人码头", 37.8080, -122.4177, "地标")
m3 = MapMarker("九曲花街", 37.8021, -122.4187, "街区")
m4 = MapMarker("金门大桥", 37.8199, -122.4783, "全景")

actions = Row([Button("按这个方案定制", @ToAssistant("按这个方案帮我定制旧金山一日游"), "solid", null, null, "arrow-right"), Button("复制行程", @CopyToClipboard("旧金山一日漫游：渡轮大厦 → 渔人码头 → 九曲花街 → 金门大桥"), "outline", null, null, "copy"), Spacer(), Badge("可编辑", "success")], 2, null, null, true)
`;

const BUDGET_PROGRAM = `
root = Col([head, input, sliders, result, chart], 6)

head = Col([Title("这次旅行大概花多少？", "2xl"), Text("拖动滑块调整人数与预算档位，右边的估算会实时更新。", "md", "muted")], 2)

$people = 2
$nights = 3
$level = "舒适"

input = Grid([
  Slider($people, 1, 6, 1, "出行人数", " 人"),
  Slider($nights, 1, 10, 1, "住宿晚数", " 晚")
], 2, null, 4)

sliders = SegmentedControl($level, [{value: "经济", label: "经济"}, {value: "舒适", label: "舒适"}, {value: "奢华", label: "奢华"}])

hourly = $level == "经济" ? 380 : $level == "舒适" ? 760 : 1680
total = hourly * $nights * $people

result = Card([Caption("预估总花费"), Title("¥" + @Round(total, 0), "2xl"), Badge($level + " 档", "info"), Divider(), Text("人均 ¥" + @Round(total / (@Max($people, 1)), 0), "sm", "muted"), Text("住宿 ¥" + @Round(hourly * $nights * $people * 0.6, 0), "sm", "muted")], "soft", 4)

chart = Chart("bar", rows, "label", ["value"], "currency")
rows = [{label: "住宿", value: @Round(hourly * $nights * $people * 0.6, 0)}, {label: "餐饮", value: @Round(hourly * $nights * $people * 0.25, 0)}, {label: "交通", value: @Round(hourly * $nights * $people * 0.15, 0)}]
`;

const STUDY_PROGRAM = `
root = Col([head, deck, progress, celebration], 6)

head = Col([Title("用清单复习西班牙语", "2xl"), Caption("把今天背过的词勾掉；全部勾完会有庆祝动效。")], 2)

$done1 = false
$done2 = false
$done3 = false
$done4 = false

deck = Card([
  Checkbox($done1, "la biblioteca → 图书馆", true),
  Checkbox($done2, "aprender → 学习", true),
  Checkbox($done3, "el desayuno → 早餐", true),
  Checkbox($done4, "rápidamente → 迅速地", true)
], "soft", 4)

done = @Count(@Filter([$done1, $done2, $done3, $done4], "", "==", true))
progress = Row([Text("已完成 " + done + " / 4", "sm", "muted", "semibold"), Spacer(), Button("重置清单", @Reset($done1, $done2, $done3, $done4), "ghost", null, "sm", "rotate-ccw")], 2, null, null, true)

celebration = Celebration(done == 4, 40)
`;

const LOGISTICS_PROGRAM = `
root = Col([head, table, form, footer], 6)

head = Col([Title("给团队订一次团建晚餐", "2xl"), Text("先选人数与餐标，再把表单发给行政。", "md", "muted")], 2)

$guests = 12
$budget = 200
$venue = "江景餐厅"

table = Table(["方案", "人均", "适合人数", "备注"], [
  ["江景餐厅", "¥280", "8-16 人", Badge("推荐", "success")],
  ["私房菜", "¥360", "6-12 人", Badge("安静", "info")],
  ["自助餐", "¥198", "10-30 人", Badge("灵活", "warning")]
])

form = Card([Title("发送预订需求", "md"), Input($guests, "参加人数", "number"), Slider($budget, 100, 500, 10, "人均预算", " 元"), SegmentedControl($venue, [{value: "江景餐厅", label: "江景餐厅"}, {value: "私房菜", label: "私房菜"}, {value: "自助餐", label: "自助餐"}]), Row([Button("我是行政，帮我发出去", @ToAssistant("帮我给团队发一封团建晚餐预订需求", {guests: $guests, budget: $budget, venue: $venue}), "solid", null, null, "send"), Spacer(), Badge("草稿", "warning")], 2, null, null, true)], "soft", 4)

footer = Caption("金额为演示估算，不含酒水与服务费。")
`;

export function IntelligentUIDemo() {
	return (
		<View style={{ flexDirection: "column", gap: space.x8, width: "100%" }}>
			<DemoSection title="行程规划 · 答案即界面" note="地图 / 照片 / 时间线 / 统计卡由同一门语言组合而成，模型只写组件与状态。">
				<IntelligentUI program={TRIP_PROGRAM} padding={space.x3} />
			</DemoSection>

			<DemoSection title="可交互预算 · 拖动即重算" note="Slider 绑定 $变量，@Round / @Max 在渲染期求值，结果与图表跟着变。">
				<IntelligentUI program={BUDGET_PROGRAM} padding={space.x3} />
			</DemoSection>

			<DemoSection title="清单复习 · 状态驱动的进度" note="Checkbox 绑定变量，@Count(@Filter(...)) 实时算出进度，全部勾完触发庆祝动效。">
				<IntelligentUI program={STUDY_PROGRAM} padding={space.x3} />
			</DemoSection>

			<DemoSection title="团队预订 · 表格 + 表单" note="表格里的单元格可以是组件；表单提交时把变量作为 context 发回助理。">
				<IntelligentUI program={LOGISTICS_PROGRAM} padding={space.x3} />
			</DemoSection>
		</View>
	);
}

function DemoSection(props: { title: string; note: string; children: JSX.Element }) {
	return (
		<View style={{ flexDirection: "column", gap: space.x3, width: "100%" }}>
			<View style={{ flexDirection: "column", gap: 2 }}>
				<Text style={{ fontSize: text.base.size, fontWeight: "600", color: T.foreground }}>
					{props.title}
				</Text>
				<Text style={{ fontSize: text.xs.size, color: T.muted }}>{props.note}</Text>
			</View>
			<View
				style={{
					width: "100%",
					borderRadius: 20,
					borderWidth: 1,
					borderColor: T.border,
					backgroundColor: "#FCFCFD",
					boxShadow: TShadow.surface,
					overflow: "hidden",
				}}
			>
				{props.children}
			</View>
		</View>
	);
}
