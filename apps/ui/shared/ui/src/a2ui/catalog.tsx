// A2UI v1.0 Basic Catalog 原生 NSH 渲染器实现。
// 完整覆盖规范中的 18 个标准组件（Text / Image / Icon / Video / AudioPlayer /
// Row / Column / List / Card / Tabs / Divider / Modal / Button / TextField /
// CheckBox / ChoicePicker / Slider / DateTimeInput）及 v0.8 别名（MultipleChoice）。

import { Image, Scroll, Text, View, signal, type JSX, type ViewStyle } from "nsgo";
import { Button as NshButton } from "nsgo/base";
import { Icons, type IconsName } from "../../../components/src/Icons";
import { T, TShadow } from "../../../components/src/kit/kit";
import { Slider as KitSlider } from "../../../components/src/kit/kit-controls";
import { Checkbox as KitCheckbox, Input as KitInput } from "../../../components/src/kit/kit-forms";
import { Markdown } from "../../../components/src/kit/kit-markdown";
import { Tabs as KitTabs } from "../../../components/src/kit/kit-navigation";
import { WIDGET_CARD_SHADOW, WIDGET_NUM } from "../../../components/src/kit/kit-widget";
import { FOCUS_RING, MOTION_FEEDBACK } from "../../../components/src/kit/motion";
import { openExternal } from "../bridge";
import {
	A2UIDataModel,
	evaluateChecks,
	evaluateFunction,
	extractBoundPath,
	isSafeExternalUrl,
	isSafeMediaUrl,
	resolveDynamic,
	type A2UIEvalScope,
} from "./data-model";
import type {
	A2UIActionSpec,
	A2UICheckRule,
	A2UIChildList,
	A2UIComponentNode,
	A2UIDynamicValue,
	A2UISurfaceModel,
	A2UIUserAction,
} from "./types";

export interface A2UIRenderContext {
	surface: A2UISurfaceModel;
	model: A2UIDataModel;
	primaryColor: string;
	onAction?: (action: A2UIUserAction) => void;
	openUrl: (url: string) => void;
}

/** 将 A2UI Basic Catalog 的 Material 图标名映射到 Pally `Icons`（严格落在 icons-used.ts 白名单内）。 */
const A2UI_ICON_MAP: Record<string, IconsName> = {
	accountCircle: "circle-user",
	add: "plus",
	arrowBack: "arrow-left",
	arrowForward: "arrow-right",
	attachFile: "paperclip",
	calendarToday: "calendar",
	call: "smartphone",
	camera: "image",
	check: "check",
	close: "x",
	delete: "trash",
	download: "download",
	edit: "pencil",
	event: "calendar-days",
	error: "circle-x",
	fastForward: "fast-forward",
	favorite: "heart",
	favoriteOff: "heart",
	folder: "folder",
	help: "circle-question-mark",
	home: "house",
	info: "info",
	locationOn: "map-pin",
	lock: "lock",
	lockOpen: "lock-open",
	mail: "mail",
	menu: "menu",
	moreVert: "ellipsis-vertical",
	moreHoriz: "ellipsis",
	notificationsOff: "bell-off",
	notifications: "bell",
	pause: "pause",
	payment: "credit-card",
	person: "user",
	phone: "smartphone",
	photo: "image",
	play: "play",
	print: "file-text",
	refresh: "rotate-ccw",
	rewind: "undo-2",
	search: "search",
	send: "send",
	settings: "settings",
	share: "external-link",
	shoppingCart: "shopping-bag",
	skipNext: "skip-forward",
	skipPrevious: "arrow-left",
	star: "star",
	starHalf: "star",
	starOff: "star",
	stop: "square",
	upload: "arrow-up-from-line",
	visibility: "eye",
	visibilityOff: "eye-off",
	volumeDown: "volume-2",
	volumeMute: "volume-x",
	volumeOff: "volume-x",
	volumeUp: "volume-2",
	warning: "triangle-alert",
};

function mapIconName(raw: unknown): IconsName {
	if (typeof raw === "string") {
		if (raw in A2UI_ICON_MAP) return A2UI_ICON_MAP[raw]!;
		const lower = raw.toLowerCase();
		for (const [k, v] of Object.entries(A2UI_ICON_MAP)) {
			if (k.toLowerCase() === lower) return v;
		}
	}
	return "sparkle";
}

function mapJustify(val: unknown): ViewStyle["justifyContent"] {
	switch (val) {
		case "center": return "center";
		case "end": return "flex-end";
		case "spaceBetween": return "space-between";
		case "spaceAround": return "space-around";
		case "spaceEvenly": return "space-evenly";
		default: return "flex-start";
	}
}

function mapAlign(val: unknown): ViewStyle["alignItems"] {
	switch (val) {
		case "start": return "flex-start";
		case "center": return "center";
		case "end": return "flex-end";
		default: return "stretch";
	}
}

function weightStyle(node: A2UIComponentNode): ViewStyle {
	return typeof node.weight === "number" && Number.isFinite(node.weight) && node.weight > 0
		? { flex: node.weight, minWidth: 0 }
		: {};
}

function checksOf(node: A2UIComponentNode): A2UICheckRule[] | undefined {
	if (Array.isArray(node["@checks"])) return node["@checks"] as A2UICheckRule[];
	if (Array.isArray(node.checks)) return node.checks as A2UICheckRule[];
	return undefined;
}

/** 解析静态/动态 ChildList，返回待渲染的 (componentId, childScope) 列表。 */
function expandChildren(
	ctx: A2UIRenderContext,
	raw: unknown,
	scope: A2UIEvalScope,
): Array<{ id: string; scope: A2UIEvalScope; key: string }> {
	if (!raw) return [];
	if (Array.isArray(raw)) {
		return raw
			.filter((x): x is string => typeof x === "string")
			.map((id, i) => ({ id, scope, key: `${id}:${i}` }));
	}
	if (typeof raw === "object") {
		const obj = raw as Record<string, unknown>;
		if (Array.isArray(obj.explicitList)) {
			return obj.explicitList
				.filter((x): x is string => typeof x === "string")
				.map((id, i) => ({ id, scope, key: `${id}:${i}` }));
		}
		const tplPath =
			typeof obj.path === "string"
				? obj.path
				: typeof obj.dataBinding === "string"
					? obj.dataBinding
					: null;
		const componentId = typeof obj.componentId === "string" ? obj.componentId : null;
		if (tplPath && componentId) {
			const listVal = ctx.model.get(tplPath, scope.basePath);
			const prefix = tplPath.startsWith("/")
				? tplPath.replace(/\/$/, "")
				: `${(scope.basePath ?? "").replace(/\/$/, "")}/${tplPath}`;
			if (Array.isArray(listVal)) {
				return listVal.map((_, idx) => ({
					id: componentId,
					scope: { ...scope, basePath: `${prefix}/${idx}`, index: idx },
					key: `${componentId}:${idx}`,
				}));
			}
			if (typeof listVal === "object" && listVal !== null) {
				return Object.keys(listVal as Record<string, unknown>).map((k, idx) => ({
					id: componentId,
					scope: { ...scope, basePath: `${prefix}/${k}`, index: idx },
					key: `${componentId}:${k}`,
				}));
			}
		}
	}
	return [];
}

/** 派发 Button.action：支持 v1.0 functionCall（如 openUrl）与标准 userAction 事件。 */
function dispatchAction(
	ctx: A2UIRenderContext,
	sourceComponentId: string,
	actionSpec: A2UIActionSpec | undefined,
	scope: A2UIEvalScope,
): void {
	if (!actionSpec) return;

	// 1. 本地函数动作（如 openUrl）
	if (actionSpec.functionCall) {
		const fnName = actionSpec.functionCall["@call"] ?? actionSpec.functionCall.call;
		if (fnName) {
			evaluateFunction(ctx.model, fnName, actionSpec.functionCall.args ?? {}, {
				...scope,
				userActivated: true,
				openUrl: ctx.openUrl,
			});
		}
		return;
	}

	// 2. 服务端事件动作（v0.9/v1.0 event 对象 或 v0.8 name + context）
	const eventName = actionSpec.event?.name ?? actionSpec.name;
	if (!eventName) return;

	const rawContext = actionSpec.event?.context ?? actionSpec.context;
	const resolvedContext: Record<string, unknown> = {};
	if (Array.isArray(rawContext)) {
		for (const entry of rawContext) {
			if (entry && typeof entry.key === "string") {
				resolvedContext[entry.key] = resolveDynamic(ctx.model, entry.value, scope);
			}
		}
	} else if (typeof rawContext === "object" && rawContext !== null) {
		for (const [k, v] of Object.entries(rawContext)) {
			resolvedContext[k] = resolveDynamic(ctx.model, v as A2UIDynamicValue, scope);
		}
	}

	ctx.onAction?.({
		name: eventName,
		surfaceId: ctx.surface.surfaceId,
		sourceComponentId,
		timestamp: new Date().toISOString(),
		context: resolvedContext,
	});
}

// ---------------------------------------------------------------------------
// 主递归节点渲染器（内置循环引用防护）
// ---------------------------------------------------------------------------

export function renderA2UINode(
	ctx: A2UIRenderContext,
	componentId: string,
	scope: A2UIEvalScope = {},
	visited: Set<string> = new Set(),
	inheritedFg?: string,
): JSX.Element | null {
	if (!componentId || visited.has(componentId)) return null;
	const node = ctx.surface.components.get(componentId);
	if (!node) return null;

	const nextVisited = new Set(visited);
	nextVisited.add(componentId);
	const wStyle = weightStyle(node);

	switch (node.component) {
		case "Text":
			return (
				<A2UIText
					ctx={ctx}
					node={node}
					scope={scope}
					style={wStyle}
					inheritedFg={inheritedFg}
				/>
			);
		case "Image":
			return <A2UIImage ctx={ctx} node={node} scope={scope} style={wStyle} />;
		case "Icon":
			return (
				<A2UIIcon
					ctx={ctx}
					node={node}
					scope={scope}
					style={wStyle}
					inheritedFg={inheritedFg}
				/>
			);
		case "Video":
			return <A2UIVideo ctx={ctx} node={node} scope={scope} style={wStyle} />;
		case "AudioPlayer":
			return <A2UIAudioPlayer ctx={ctx} node={node} scope={scope} style={wStyle} />;
		case "Row":
			return (
				<View
					style={{
						flexDirection: "row",
						justifyContent: mapJustify(node.justify),
						alignItems: mapAlign(node.align),
						gap: 10,
						minWidth: 0,
						maxWidth: "100%",
						...wStyle,
					}}
				>
					{() =>
						expandChildren(ctx, node.children as A2UIChildList, scope).map((c) =>
							renderA2UINode(ctx, c.id, c.scope, nextVisited, inheritedFg),
						)
					}
				</View>
			);
		case "Column":
			return (
				<View
					style={{
						flexDirection: "column",
						justifyContent: mapJustify(node.justify),
						alignItems: mapAlign(node.align),
						gap: 10,
						minWidth: 0,
						maxWidth: "100%",
						...wStyle,
					}}
				>
					{() =>
						expandChildren(ctx, node.children as A2UIChildList, scope).map((c) =>
							renderA2UINode(ctx, c.id, c.scope, nextVisited, inheritedFg),
						)
					}
				</View>
			);
		case "List": {
			const horizontal = node.direction === "horizontal";
			return (
				<Scroll
					horizontal={horizontal}
					style={{
						width: "100%",
						maxHeight: horizontal ? undefined : 340,
						...wStyle,
					}}
					contentStyle={{
						flexDirection: horizontal ? "row" : "column",
						alignItems: mapAlign(node.align),
						gap: 10,
					}}
				>
					{() =>
						expandChildren(ctx, node.children as A2UIChildList, scope).map((c) => (
							<View style={horizontal ? { maxWidth: 260, flexShrink: 0 } : { width: "100%", minWidth: 0 }}>
								{renderA2UINode(ctx, c.id, c.scope, nextVisited, inheritedFg)}
							</View>
						))
					}
				</Scroll>
			);
		}
		case "Card": {
			const childId = typeof node.child === "string" ? node.child : "";
			// 遵循 A2UI 规范 §4：卡片使用清晰描边与圆角，嵌套 Card 时层次自然区分。
			const isRootCard = componentId === ctx.surface.rootId;
			return (
				<View
					style={{
						width: isRootCard ? "100%" : undefined,
						maxWidth: "100%",
						minWidth: 0,
						padding: isRootCard ? 18 : 14,
						borderRadius: isRootCard ? 22 : 16,
						backgroundColor: isRootCard ? T.surface : T.hoverTint,
						borderWidth: 1,
						borderColor: T.surfaceSeparator,
						boxShadow: isRootCard ? WIDGET_CARD_SHADOW : undefined,
						...wStyle,
					}}
				>
					{renderA2UINode(ctx, childId, scope, nextVisited, inheritedFg)}
				</View>
			);
		}
		case "Tabs":
			return (
				<A2UITabs
					ctx={ctx}
					node={node}
					scope={scope}
					visited={nextVisited}
					style={wStyle}
				/>
			);
		case "Divider": {
			const vertical = node.axis === "vertical";
			return (
				<View
					accessible={false}
					style={{
						width: vertical ? 1 : "100%",
						height: vertical ? "100%" : 1,
						minHeight: vertical ? 18 : undefined,
						backgroundColor: T.surfaceSeparator,
						marginVertical: vertical ? 0 : 2,
						marginHorizontal: vertical ? 2 : 0,
						...wStyle,
					}}
				/>
			);
		}
		case "Modal":
			return (
				<A2UIModal
					ctx={ctx}
					node={node}
					scope={scope}
					visited={nextVisited}
					style={wStyle}
				/>
			);
		case "Button":
			return (
				<A2UIButton
					ctx={ctx}
					node={node}
					scope={scope}
					visited={nextVisited}
					style={wStyle}
				/>
			);
		case "TextField":
			return <A2UITextField ctx={ctx} node={node} scope={scope} style={wStyle} />;
		case "CheckBox":
			return <A2UICheckBox ctx={ctx} node={node} scope={scope} style={wStyle} />;
		case "ChoicePicker":
		case "MultipleChoice":
			return <A2UIChoicePicker ctx={ctx} node={node} scope={scope} style={wStyle} />;
		case "Slider":
			return <A2UISlider ctx={ctx} node={node} scope={scope} style={wStyle} />;
		case "DateTimeInput":
			return <A2UIDateTimeInput ctx={ctx} node={node} scope={scope} style={wStyle} />;
		default:
			return (
				<View style={{ padding: 8, borderRadius: 10, backgroundColor: T.hoverTint, ...wStyle }}>
					<Text style={{ fontSize: 12, color: T.muted }}>
						{`未注册的 A2UI 组件：${node.component}`}
					</Text>
				</View>
			);
	}
}

// ---------------------------------------------------------------------------
// 18 个 Basic Catalog 组件的原生 NSH 实现
// ---------------------------------------------------------------------------

function A2UIText(props: {
	ctx: A2UIRenderContext;
	node: A2UIComponentNode;
	scope: A2UIEvalScope;
	style: ViewStyle;
	inheritedFg?: string;
}): JSX.Element {
	const variant = String(props.node.variant ?? props.node.usageHint ?? "body");
	const textVal = () => {
		const raw = resolveDynamic(props.ctx.model, props.node.text as A2UIDynamicValue, props.scope);
		return raw === null || raw === undefined ? "" : String(raw);
	};

	const spec = (() => {
		switch (variant) {
			case "h1": return { size: 26, lh: 32, weight: "700" as const, muted: false };
			case "h2": return { size: 21, lh: 27, weight: "700" as const, muted: false };
			case "h3": return { size: 17, lh: 23, weight: "600" as const, muted: false };
			case "h4": return { size: 15, lh: 21, weight: "600" as const, muted: false };
			case "h5": return { size: 14, lh: 19, weight: "600" as const, muted: false };
			case "caption": return { size: 12, lh: 17, weight: "400" as const, muted: true };
			default: return { size: 14, lh: 20, weight: "400" as const, muted: false };
		}
	})();

	const color = props.inheritedFg ?? (spec.muted ? T.muted : T.foreground);
	const hasMarkdown = () => {
		const s = textVal();
		return !props.inheritedFg && variant === "body" && /(\*\*|__|`|\[.+\]\(.+\)|^#|\n- )/m.test(s);
	};

	return (
		<View style={{ minWidth: 0, ...props.style }}>
			<If
				when={hasMarkdown()}
				else={
					<Text
						style={{
							fontSize: spec.size,
							lineHeight: spec.lh,
							fontWeight: spec.weight,
							color,
							...WIDGET_NUM,
						}}
					>
						{textVal()}
					</Text>
				}
			>
				<Markdown
					markdown={textVal()}
					selectable
					links="open"
					fontSize={spec.size}
					lineHeight={spec.lh}
					color={color}
				/>
			</If>
		</View>
	);
}

function A2UIImage(props: {
	ctx: A2UIRenderContext;
	node: A2UIComponentNode;
	scope: A2UIEvalScope;
	style: ViewStyle;
}): JSX.Element | null {
	const variant = String(props.node.variant ?? props.node.usageHint ?? "mediumFeature");
	const fitRaw = String(props.node.fit ?? (variant === "header" ? "cover" : "cover"));
	const objectFit =
		fitRaw === "contain"
			? "contain"
			: fitRaw === "fill"
				? "fill"
				: fitRaw === "none"
					? "none"
					: fitRaw === "scaleDown"
						? "scale-down"
						: "cover";

	const safeUrl = () =>
		isSafeMediaUrl(resolveDynamic(props.ctx.model, props.node.url as A2UIDynamicValue, props.scope));
	const altText = () =>
		String(resolveDynamic(props.ctx.model, props.node.description as A2UIDynamicValue, props.scope) ?? "");

	const dims: ViewStyle = (() => {
		switch (variant) {
			case "icon": return { width: 24, height: 24, borderRadius: 6, flexShrink: 0 };
			case "avatar": return { width: 40, height: 40, borderRadius: 20, flexShrink: 0 };
			case "smallFeature": return { width: 96, height: 96, borderRadius: 12, flexShrink: 0 };
			case "largeFeature": return { width: "100%", height: 260, borderRadius: 14 };
			case "header": return { width: "100%", height: 180, borderRadius: 14 };
			default: return { width: "100%", maxWidth: 300, height: 180, borderRadius: 12 };
		}
	})();

	return (
		<If when={!!safeUrl()}>
			<View style={{ overflow: "hidden", backgroundColor: T.hoverTint, ...dims, ...props.style }}>
				<Image
					src={safeUrl()!}
					accessibilityLabel={altText() || undefined}
					style={{ width: "100%", height: "100%", objectFit }}
				/>
			</View>
		</If>
	);
}

function A2UIIcon(props: {
	ctx: A2UIRenderContext;
	node: A2UIComponentNode;
	scope: A2UIEvalScope;
	style: ViewStyle;
	inheritedFg?: string;
}): JSX.Element {
	const resolved = () => {
		const raw = resolveDynamic(props.ctx.model, props.node.name as A2UIDynamicValue, props.scope);
		return mapIconName(raw);
	};
	return (
		<View style={{ alignItems: "center", justifyContent: "center", flexShrink: 0, ...props.style }}>
			<Icons name={resolved()} size={20} color={props.inheritedFg ?? T.foreground} />
		</View>
	);
}

function A2UIVideo(props: {
	ctx: A2UIRenderContext;
	node: A2UIComponentNode;
	scope: A2UIEvalScope;
	style: ViewStyle;
}): JSX.Element | null {
	const safeUrl = () =>
		isSafeMediaUrl(resolveDynamic(props.ctx.model, props.node.url as A2UIDynamicValue, props.scope));
	const poster = () =>
		isSafeMediaUrl(resolveDynamic(props.ctx.model, props.node.posterUrl as A2UIDynamicValue, props.scope));
	const openable = () => isSafeExternalUrl(safeUrl());

	return (
		<If when={!!safeUrl()}>
			<View
				style={{
					width: "100%",
					borderRadius: 14,
					overflow: "hidden",
					backgroundColor: "#111827",
					borderWidth: 1,
					borderColor: T.surfaceSeparator,
					...props.style,
				}}
			>
				<View style={{ width: "100%", height: 180, alignItems: "center", justifyContent: "center", position: "relative" }}>
					<If when={!!poster()}>
						<Image
							src={poster()!}
							style={{ position: "absolute", left: 0, top: 0, width: "100%", height: "100%", objectFit: "cover", opacity: 0.72 }}
						/>
					</If>
					<NshButton
						onPress={() => {
							const target = openable();
							if (target) props.ctx.openUrl(target);
						}}
						accessibilityLabel="播放视频"
						style={{
							width: 48,
							height: 48,
							borderRadius: 24,
							backgroundColor: "rgba(255,255,255,0.92)",
							alignItems: "center",
							justifyContent: "center",
							...MOTION_FEEDBACK,
						}}
						hoverStyle={{ transform: [{ scale: 1.06 }] }}
					>
						<Icons name="play" size={20} color="#111827" />
					</NshButton>
				</View>
				<View style={{ paddingHorizontal: 12, paddingVertical: 8, flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: T.hoverTint }}>
					<Icons name="video" size={14} color={T.muted} />
					<Text style={{ fontSize: 12, color: T.muted, flex: 1, numberOfLines: 1 }}>{safeUrl()!}</Text>
				</View>
			</View>
		</If>
	);
}

function A2UIAudioPlayer(props: {
	ctx: A2UIRenderContext;
	node: A2UIComponentNode;
	scope: A2UIEvalScope;
	style: ViewStyle;
}): JSX.Element | null {
	const safeUrl = () =>
		isSafeMediaUrl(resolveDynamic(props.ctx.model, props.node.url as A2UIDynamicValue, props.scope));
	const desc = () =>
		String(resolveDynamic(props.ctx.model, props.node.description as A2UIDynamicValue, props.scope) ?? "音频");
	const openable = () => isSafeExternalUrl(safeUrl());

	return (
		<If when={!!safeUrl()}>
			<View
				style={{
					width: "100%",
					flexDirection: "row",
					alignItems: "center",
					gap: 10,
					paddingHorizontal: 12,
					paddingVertical: 10,
					borderRadius: 14,
					backgroundColor: T.hoverTint,
					borderWidth: 1,
					borderColor: T.surfaceSeparator,
					...props.style,
				}}
			>
				<NshButton
					onPress={() => {
						const target = openable();
						if (target) props.ctx.openUrl(target);
					}}
					accessibilityLabel={`播放 ${desc()}`}
					style={{
						width: 34,
						height: 34,
						borderRadius: 17,
						backgroundColor: props.ctx.primaryColor,
						alignItems: "center",
						justifyContent: "center",
						flexShrink: 0,
						...MOTION_FEEDBACK,
					}}
				>
					<Icons name="play" size={15} color="#FFFFFF" />
				</NshButton>
				<View style={{ flex: 1, minWidth: 0, gap: 2 }}>
					<Text style={{ fontSize: 13, fontWeight: "600", color: T.foreground, numberOfLines: 1 }}>
						{desc()}
					</Text>
					<Text style={{ fontSize: 11.5, color: T.muted, numberOfLines: 1 }}>{safeUrl()!}</Text>
				</View>
				<Icons name="volume-2" size={16} color={T.muted} />
			</View>
		</If>
	);
}

function A2UITabs(props: {
	ctx: A2UIRenderContext;
	node: A2UIComponentNode;
	scope: A2UIEvalScope;
	visited: Set<string>;
	style: ViewStyle;
}): JSX.Element {
	const rawTabs = Array.isArray(props.node.tabs)
		? (props.node.tabs as Array<{ title: A2UIDynamicValue; child: string }>)
		: Array.isArray(props.node.tabItems)
			? (props.node.tabItems as Array<{ title: A2UIDynamicValue; child: string }>)
			: [];
	const selectedIndex = signal(0);
	const labels = rawTabs.map((item) =>
		String(resolveDynamic(props.ctx.model, item.title, props.scope) ?? ""),
	);

	return (
		<View style={{ width: "100%", minWidth: 0, gap: 10, ...props.style }}>
			<If when={labels.length > 0}>
				<KitTabs
					tabs={labels}
					active={() => selectedIndex()}
					onChange={(idx) => selectedIndex.set(idx)}
					size="sm"
					width="100%"
				/>
			</If>
			{() => {
				const active = rawTabs[selectedIndex()] ?? rawTabs[0];
				return active ? renderA2UINode(props.ctx, active.child, props.scope, props.visited) : null;
			}}
		</View>
	);
}

function A2UIModal(props: {
	ctx: A2UIRenderContext;
	node: A2UIComponentNode;
	scope: A2UIEvalScope;
	visited: Set<string>;
	style: ViewStyle;
}): JSX.Element {
	const open = signal(false);
	const triggerId = String(props.node.trigger ?? props.node.entryPointChild ?? "");
	const contentId = String(props.node.content ?? props.node.contentChild ?? "");

	return (
		<View style={{ minWidth: 0, ...props.style }}>
			<View onPress={() => open.set(true)} style={{ alignSelf: "flex-start" }}>
				{renderA2UINode(props.ctx, triggerId, props.scope, props.visited)}
			</View>
			<If when={open()}>
				<View
					style={{
						marginTop: 8,
						padding: 16,
						borderRadius: 18,
						backgroundColor: T.surface,
						borderWidth: 1,
						borderColor: T.surfaceSeparator,
						boxShadow: TShadow.overlay,
						gap: 12,
					}}
				>
					<View style={{ flexDirection: "row", justifyContent: "flex-end" }}>
						<NshButton
							onPress={() => open.set(false)}
							accessibilityLabel="关闭弹窗"
							style={{
								width: 28,
								height: 28,
								borderRadius: 14,
								backgroundColor: T.hoverTint,
								alignItems: "center",
								justifyContent: "center",
							}}
							hoverStyle={{ backgroundColor: T.defaultBg }}
						>
							<Icons name="x" size={14} color={T.muted} />
						</NshButton>
					</View>
					{renderA2UINode(props.ctx, contentId, props.scope, props.visited)}
				</View>
			</If>
		</View>
	);
}

function A2UIButton(props: {
	ctx: A2UIRenderContext;
	node: A2UIComponentNode;
	scope: A2UIEvalScope;
	visited: Set<string>;
	style: ViewStyle;
}): JSX.Element {
	const variant = String(
		props.node.variant ?? (props.node.primary === true ? "primary" : "default"),
	);
	const isPrimary = variant === "primary";
	const isBorderless = variant === "borderless";
	const fg = isPrimary ? "#FFFFFF" : isBorderless ? props.ctx.primaryColor : T.foreground;
	const childId = typeof props.node.child === "string" ? props.node.child : "";
	const errorMsg = signal<string | null>(null);

	const handlePress = () => {
		const err = evaluateChecks(props.ctx.model, checksOf(props.node), props.scope);
		errorMsg.set(err);
		if (err) return;
		dispatchAction(
			props.ctx,
			props.node.id,
			props.node.action as A2UIActionSpec | undefined,
			props.scope,
		);
	};

	return (
		<View style={{ alignSelf: "flex-start", gap: 4, ...props.style }}>
			<NshButton
				onPress={handlePress}
				style={{
					alignSelf: "flex-start",
					minHeight: 36,
					paddingHorizontal: isBorderless ? 8 : 16,
					paddingVertical: 7,
					borderRadius: 999,
					flexDirection: "row",
					alignItems: "center",
					justifyContent: "center",
					gap: 6,
					backgroundColor: isPrimary
						? props.ctx.primaryColor
						: isBorderless
							? "transparent"
							: T.hoverTint,
					borderWidth: isPrimary || isBorderless ? 0 : 1,
					borderColor: T.surfaceSeparator,
					...MOTION_FEEDBACK,
				}}
				hoverStyle={{
					opacity: isPrimary ? 0.92 : 1,
					backgroundColor: isPrimary
						? props.ctx.primaryColor
						: isBorderless
							? T.hoverTint
							: T.defaultBg,
				}}
				activeStyle={{ transform: [{ scale: 0.97 }] }}
				focusStyle={{ boxShadow: FOCUS_RING }}
			>
				{renderA2UINode(props.ctx, childId, props.scope, props.visited, fg)}
			</NshButton>
			<If when={!!errorMsg()}>
				<Text style={{ fontSize: 11.5, color: T.danger }}>{errorMsg()!}</Text>
			</If>
		</View>
	);
}

function A2UITextField(props: {
	ctx: A2UIRenderContext;
	node: A2UIComponentNode;
	scope: A2UIEvalScope;
	style: ViewStyle;
}): JSX.Element {
	const variant = String(props.node.variant ?? props.node.textFieldType ?? "shortText");
	const boundPath = extractBoundPath(props.node.value ?? props.node.text);
	const localVal = signal(
		String(resolveDynamic(props.ctx.model, (props.node.value ?? props.node.text) as A2UIDynamicValue, props.scope) ?? ""),
	);
	const touched = signal(false);

	const currentVal = () => {
		if (boundPath) {
			const v = props.ctx.model.get(boundPath, props.scope.basePath);
			return v === null || v === undefined ? "" : String(v);
		}
		return localVal();
	};
	const label = () =>
		String(resolveDynamic(props.ctx.model, props.node.label as A2UIDynamicValue, props.scope) ?? "");
	const placeholder = () =>
		String(resolveDynamic(props.ctx.model, props.node.placeholder as A2UIDynamicValue, props.scope) ?? "");
	const checkError = () =>
		touched() ? evaluateChecks(props.ctx.model, checksOf(props.node), props.scope) : null;

	return (
		<View style={{ width: "100%", minWidth: 0, gap: 5, ...props.style }}>
			<If when={!!label()}>
				<Text style={{ fontSize: 12.5, fontWeight: "500", color: T.foreground }}>{label()}</Text>
			</If>
			<KitInput
				value={currentVal}
				placeholder={placeholder() || undefined}
				multiline={variant === "longText"}
				onChange={(next) => {
					touched.set(true);
					if (boundPath) {
						const valToStore =
							variant === "number" && next.trim() !== "" && Number.isFinite(Number(next))
								? Number(next)
								: next;
						props.ctx.model.set(boundPath, valToStore, props.scope.basePath);
					} else {
						localVal.set(next);
					}
				}}
			/>
			<If when={!!checkError()}>
				<Text style={{ fontSize: 11.5, color: T.danger }}>{checkError()!}</Text>
			</If>
		</View>
	);
}

function A2UICheckBox(props: {
	ctx: A2UIRenderContext;
	node: A2UIComponentNode;
	scope: A2UIEvalScope;
	style: ViewStyle;
}): JSX.Element {
	const boundPath = extractBoundPath(props.node.value);
	const localChecked = signal(
		Boolean(resolveDynamic(props.ctx.model, props.node.value as A2UIDynamicValue, props.scope)),
	);
	const checked = () =>
		boundPath
			? Boolean(props.ctx.model.get(boundPath, props.scope.basePath))
			: localChecked();
	const label = () =>
		String(resolveDynamic(props.ctx.model, props.node.label as A2UIDynamicValue, props.scope) ?? "");

	return (
		<View style={{ minWidth: 0, ...props.style }}>
			<KitCheckbox
				selected={checked}
				onToggle={() => {
					const next = !checked();
					if (boundPath) props.ctx.model.set(boundPath, next, props.scope.basePath);
					else localChecked.set(next);
				}}
			>
				{label()}
			</KitCheckbox>
		</View>
	);
}

function A2UIChoicePicker(props: {
	ctx: A2UIRenderContext;
	node: A2UIComponentNode;
	scope: A2UIEvalScope;
	style: ViewStyle;
}): JSX.Element {
	const variant = String(props.node.variant ?? "mutuallyExclusive");
	const multi = variant === "multipleSelection";
	const displayStyle = String(props.node.displayStyle ?? "checkbox");
	const filterable = props.node.filterable === true;
	const filterQuery = signal("");

	const boundPath = extractBoundPath(props.node.value ?? props.node.selections);
	const initRaw = resolveDynamic(
		props.ctx.model,
		(props.node.value ?? props.node.selections) as A2UIDynamicValue,
		props.scope,
	);
	const localSelected = signal<string[]>(Array.isArray(initRaw) ? initRaw.map(String) : []);

	const selectedList = (): string[] => {
		if (boundPath) {
			const v = props.ctx.model.get(boundPath, props.scope.basePath);
			return Array.isArray(v) ? v.map(String) : [];
		}
		return localSelected();
	};

	const setSelected = (next: string[]) => {
		if (boundPath) props.ctx.model.set(boundPath, next, props.scope.basePath);
		else localSelected.set(next);
	};

	const toggleOption = (val: string) => {
		const cur = selectedList();
		if (multi) {
			const next = cur.includes(val) ? cur.filter((x) => x !== val) : [...cur, val];
			setSelected(next);
		} else {
			setSelected(cur.includes(val) ? [] : [val]);
		}
	};

	const rawOptions = Array.isArray(props.node.options)
		? (props.node.options as Array<{ label: A2UIDynamicValue; value: string }>)
		: [];
	const visibleOptions = () => {
		const q = filterQuery().trim().toLowerCase();
		return rawOptions
			.map((opt) => ({
				label: String(resolveDynamic(props.ctx.model, opt.label, props.scope) ?? opt.value),
				value: String(opt.value),
			}))
			.filter((opt) => !q || opt.label.toLowerCase().includes(q));
	};
	const label = () =>
		String(resolveDynamic(props.ctx.model, props.node.label as A2UIDynamicValue, props.scope) ?? "");

	return (
		<View style={{ width: "100%", minWidth: 0, gap: 8, ...props.style }}>
			<If when={!!label()}>
				<Text style={{ fontSize: 12.5, fontWeight: "500", color: T.foreground }}>{label()}</Text>
			</If>
			<If when={filterable}>
				<KitInput
					value={() => filterQuery()}
					onChange={(v) => filterQuery.set(v)}
					placeholder="筛选选项…"
				/>
			</If>
			<If
				when={displayStyle === "chips"}
				else={
					<View style={{ gap: 6 }}>
						{() =>
							visibleOptions().map((opt) => {
								const active = selectedList().includes(opt.value);
								return (
									<NshButton
										onPress={() => toggleOption(opt.value)}
										style={{
											flexDirection: "row",
											alignItems: "center",
											gap: 8,
											paddingHorizontal: 10,
											paddingVertical: 7,
											borderRadius: 10,
											backgroundColor: active ? T.accentSoft : T.hoverTint,
											borderWidth: 1,
											borderColor: active ? props.ctx.primaryColor : "transparent",
											...MOTION_FEEDBACK,
										}}
									>
										<View
											style={{
												width: 16,
												height: 16,
												borderRadius: multi ? 4 : 8,
												borderWidth: 1.5,
												borderColor: active ? props.ctx.primaryColor : T.muted,
												backgroundColor: active ? props.ctx.primaryColor : "transparent",
												alignItems: "center",
												justifyContent: "center",
											}}
										>
											<If when={active}>
												<Icons name="check" size={11} color="#FFFFFF" />
											</If>
										</View>
										<Text style={{ fontSize: 13, color: T.foreground }}>{opt.label}</Text>
									</NshButton>
								);
							})
						}
					</View>
				}
			>
				<View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
					{() =>
						visibleOptions().map((opt) => {
							const active = selectedList().includes(opt.value);
							return (
								<NshButton
									onPress={() => toggleOption(opt.value)}
									style={{
										height: 30,
										paddingHorizontal: 12,
										borderRadius: 999,
										alignItems: "center",
										justifyContent: "center",
										backgroundColor: active ? T.accentSoft : T.hoverTint,
										borderWidth: 1,
										borderColor: active ? props.ctx.primaryColor : "transparent",
										...MOTION_FEEDBACK,
									}}
									hoverStyle={{ backgroundColor: active ? T.accentSoftHover : T.defaultBg }}
								>
									<Text
										style={{
											fontSize: 12.5,
											fontWeight: "600",
											color: active ? props.ctx.primaryColor : T.foreground,
										}}
									>
										{opt.label}
									</Text>
								</NshButton>
							);
						})
					}
				</View>
			</If>
		</View>
	);
}

function A2UISlider(props: {
	ctx: A2UIRenderContext;
	node: A2UIComponentNode;
	scope: A2UIEvalScope;
	style: ViewStyle;
}): JSX.Element {
	const min = Number(props.node.min ?? props.node.minValue ?? 0);
	const max = Number(props.node.max ?? props.node.maxValue ?? 100);
	const steps = typeof props.node.steps === "number" && props.node.steps > 0 ? props.node.steps : undefined;
	const step = steps ? (max - min) / steps : (max - min <= 5 ? 0.1 : 1);

	const boundPath = extractBoundPath(props.node.value);
	const initVal = Number(resolveDynamic(props.ctx.model, props.node.value as A2UIDynamicValue, props.scope) ?? min);
	const localVal = signal(Number.isFinite(initVal) ? initVal : min);

	const curVal = () => {
		if (boundPath) {
			const v = Number(props.ctx.model.get(boundPath, props.scope.basePath));
			return Number.isFinite(v) ? v : min;
		}
		return localVal();
	};
	const label = () =>
		String(resolveDynamic(props.ctx.model, props.node.label as A2UIDynamicValue, props.scope) ?? "");

	return (
		<View style={{ width: "100%", minWidth: 0, gap: 6, ...props.style }}>
			<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
				<Text style={{ fontSize: 12.5, fontWeight: "500", color: T.foreground }}>{label()}</Text>
				<Text style={{ fontSize: 12.5, fontWeight: "600", color: props.ctx.primaryColor, ...WIDGET_NUM }}>
					{String(Math.round(curVal() * 100) / 100)}
				</Text>
			</View>
			<KitSlider
				value={curVal}
				minValue={min}
				maxValue={max}
				step={step}
				onChange={(next) => {
					const v = Array.isArray(next) ? (next[0] ?? min) : next;
					if (boundPath) props.ctx.model.set(boundPath, v, props.scope.basePath);
					else localVal.set(v);
				}}
			/>
		</View>
	);
}

function A2UIDateTimeInput(props: {
	ctx: A2UIRenderContext;
	node: A2UIComponentNode;
	scope: A2UIEvalScope;
	style: ViewStyle;
}): JSX.Element {
	const enableDate = props.node.enableDate !== false;
	const enableTime = props.node.enableTime === true;
	const placeholder =
		enableDate && enableTime ? "YYYY-MM-DDTHH:mm" : enableTime ? "HH:mm" : "YYYY-MM-DD";

	const boundPath = extractBoundPath(props.node.value);
	const localVal = signal(
		String(resolveDynamic(props.ctx.model, props.node.value as A2UIDynamicValue, props.scope) ?? ""),
	);
	const currentVal = () => {
		if (boundPath) {
			const v = props.ctx.model.get(boundPath, props.scope.basePath);
			return v === null || v === undefined ? "" : String(v);
		}
		return localVal();
	};
	const label = () =>
		String(resolveDynamic(props.ctx.model, props.node.label as A2UIDynamicValue, props.scope) ?? "");

	return (
		<View style={{ width: "100%", minWidth: 0, gap: 5, ...props.style }}>
			<If when={!!label()}>
				<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
					<Icons name={enableDate ? "calendar" : "clock"} size={13} color={T.muted} />
					<Text style={{ fontSize: 12.5, fontWeight: "500", color: T.foreground }}>{label()}</Text>
				</View>
			</If>
			<KitInput
				value={currentVal}
				placeholder={placeholder}
				onChange={(next) => {
					if (boundPath) props.ctx.model.set(boundPath, next, props.scope.basePath);
					else localVal.set(next);
				}}
			/>
		</View>
	);
}

/** 构造默认的 A2UI 渲染上下文（绑定 Pally 宿主外链打开与主题主色）。 */
export function createA2UIRenderContext(
	surface: A2UISurfaceModel,
	model: A2UIDataModel,
	onAction?: (action: A2UIUserAction) => void,
): A2UIRenderContext {
	const primary =
		typeof surface.theme.primaryColor === "string" && surface.theme.primaryColor.trim()
			? surface.theme.primaryColor.trim()
			: T.accent;
	return {
		surface,
		model,
		primaryColor: primary,
		onAction,
		openUrl: (url: string) => openExternal(url),
	};
}
