// Pally 组件套件（kit）共享底座 —— 主题令牌 + 跨组件原子。
//
// 套件是 Pally 自己的组件，视觉规格按自己的设计档定：
// 色值按 oklch 主题变量精确换算成 sRGB（soft 档保留 alpha），尺寸 / 圆角 /
// 字号按桌面档。各套件页不自己调色，一律从这里取。

import { Overlay, Text, View, colorScheme, effect, type Align, type JSX, type Placement, type ViewStyle, type ViewRef } from "nsh";
import { Button, Tooltip } from "nsh/base";
import { Canvas, Path2D } from "nsh";
import { space, text } from "./tokens";
import { Icons, type IconsName } from "../Icons";
import {
	FOCUS_RING,
	MOTION_FEEDBACK,
	SPIN_DURATION,
	TDuration,
	createExitPresence,
	dropdownEnterMotion,
	dropdownEnterSpec,
	overlayExitSpec,
	tooltipEnterMotion,
} from "./motion";

/** 浅色档：套件主题色板。 */
const T_LIGHT = {
	/** `--background` */
	background: "#f5f5f5",
	/** `--foreground`（eclipse） */
	foreground: "#18181b",
	/** `--muted` */
	muted: "#71717a",
	/** `--surface`（white） */
	surface: "#ffffff",
	/** `--surface-secondary` */
	surfaceSecondary: "#efeff0",
	/** `--surface-tertiary` */
	surfaceTertiary: "#eaeaeb",
	/** `--default` */
	defaultBg: "#ebebec",
	/** `--default-hover` */
	defaultHover: "#e1e1e2",
	/** `--accent` */
	accent: "#0485f7",
	/** `--accent-hover` */
	accentHover: "#3592f9",
	/** `--accent-foreground`（snow） */
	accentFg: "#fcfcfc",
	/** `--accent-soft` / hover / foreground */
	accentSoft: "rgba(4,133,247,0.15)",
	accentSoftHover: "rgba(4,133,247,0.2)",
	accentSoftFg: "#1e63ae",
	/** `--success` 族（foreground 是 eclipse） */
	success: "#17c964",
	successHover: "#47cf74",
	successFg: "#18181b",
	successSoft: "rgba(23,201,100,0.15)",
	successSoftHover: "rgba(23,201,100,0.2)",
	successSoftFg: "#2a8f4e",
	/** `--warning` 族 */
	warning: "#f5a524",
	warningHover: "#dc952a",
	warningFg: "#18181b",
	warningSoft: "rgba(245,165,36,0.15)",
	warningSoftHover: "rgba(245,165,36,0.2)",
	warningSoftFg: "#ac772e",
	/** `--danger` 族 */
	danger: "#ff383c",
	dangerHover: "#ff5551",
	dangerFg: "#fcfcfc",
	dangerSoft: "rgba(255,56,60,0.15)",
	dangerSoftHover: "rgba(255,56,60,0.2)",
	dangerSoftFg: "#b43635",
	/** `--separator` */
	separator: "#e4e4e7",
	/** `--separator-tertiary`（surface 81% × 前景 19% ≈ zinc-300） */
	separatorTertiary: "#d4d4d8",
	/** `--border` */
	border: "#dedee0",
	/** `--default-soft` / hover */
	defaultSoft: "rgba(235,235,236,0.5)",
	defaultSoftHover: "rgba(235,235,236,0.6)",
	/** `--backdrop` */
	backdrop: "rgba(0,0,0,0.5)",
	/** 触发类 hover：`color-mix(foreground 3%)` */
	hoverTint: "rgba(24,24,27,0.03)",
	/** surface 档面板分隔线：`surface-foreground/6`。 */
	surfaceSeparator: "rgba(24,24,27,0.06)",
};

/** 深色档：surface 抬到背景之上，soft 前景提亮以保住对比。 */
const T_DARK: { [K in keyof typeof T_LIGHT]: string } = {
	background: "#0a0a0a",
	foreground: "#fafafa",
	muted: "#a1a1a1",
	surface: "#171717",
	surfaceSecondary: "#1f1f1f",
	surfaceTertiary: "#262626",
	defaultBg: "#262626",
	defaultHover: "#303030",
	accent: "#3b9eff",
	accentHover: "#63aefc",
	accentFg: "#fcfcfc",
	accentSoft: "rgba(59,158,255,0.18)",
	accentSoftHover: "rgba(59,158,255,0.26)",
	accentSoftFg: "#8ec5ff",
	success: "#30d158",
	successHover: "#4ade80",
	successFg: "#0a0a0a",
	successSoft: "rgba(48,209,88,0.18)",
	successSoftHover: "rgba(48,209,88,0.26)",
	successSoftFg: "#6ee7a5",
	warning: "#ffb340",
	warningHover: "#ffc266",
	warningFg: "#0a0a0a",
	warningSoft: "rgba(255,179,64,0.18)",
	warningSoftHover: "rgba(255,179,64,0.26)",
	warningSoftFg: "#fbbf6e",
	danger: "#ff5b5f",
	dangerHover: "#ff7a7d",
	dangerFg: "#fcfcfc",
	dangerSoft: "rgba(255,91,95,0.2)",
	dangerSoftHover: "rgba(255,91,95,0.28)",
	dangerSoftFg: "#ff8b8d",
	separator: "#2a2a2a",
	separatorTertiary: "#3a3a3a",
	border: "#333333",
	defaultSoft: "rgba(38,38,38,0.6)",
	defaultSoftHover: "rgba(38,38,38,0.8)",
	backdrop: "rgba(0,0,0,0.6)",
	hoverTint: "rgba(250,250,250,0.05)",
	surfaceSeparator: "rgba(250,250,250,0.08)",
};

/** 套件主题色板（响应式）：读取时按当前 appearance 取浅色 / 深色。 */
export const T: { [K in keyof typeof T_LIGHT]: string } = new Proxy(
	{} as { [K in keyof typeof T_LIGHT]: string },
	{
		get: (_target, key) =>
			(colorScheme() === "dark" ? T_DARK : T_LIGHT)[
				key as keyof typeof T_LIGHT
			],
	},
);

const TShadow_LIGHT = {
	surface:
		"0 2px 4px 0 rgba(0,0,0,0.04), 0 1px 2px 0 rgba(0,0,0,0.06), 0 0 1px 0 rgba(0,0,0,0.06)",
	overlay:
		"0 2px 8px 0 rgba(0,0,0,0.06), 0 -6px 12px 0 rgba(0,0,0,0.03), 0 14px 28px 0 rgba(0,0,0,0.08)",
	field:
		"0 2px 4px 0 rgba(0,0,0,0.04), 0 1px 2px 0 rgba(0,0,0,0.06), 0 0 1px 0 rgba(0,0,0,0.06)",
};

const TShadow_DARK: { [K in keyof typeof TShadow_LIGHT]: string } = {
	surface:
		"0 2px 4px 0 rgba(0,0,0,0.4), 0 1px 2px 0 rgba(0,0,0,0.4), 0 0 1px 0 rgba(0,0,0,0.6)",
	overlay:
		"0 2px 8px 0 rgba(0,0,0,0.45), 0 -6px 12px 0 rgba(0,0,0,0.3), 0 14px 28px 0 rgba(0,0,0,0.55)",
	field:
		"0 2px 4px 0 rgba(0,0,0,0.4), 0 1px 2px 0 rgba(0,0,0,0.4), 0 0 1px 0 rgba(0,0,0,0.6)",
};

/** 主题阴影（`--surface-shadow` / `--overlay-shadow` / `--field-shadow`）。 */
export const TShadow: { [K in keyof typeof TShadow_LIGHT]: string } = new Proxy(
	{} as { [K in keyof typeof TShadow_LIGHT]: string },
	{
		get: (_target, key) =>
			(colorScheme() === "dark" ? TShadow_DARK : TShadow_LIGHT)[
				key as keyof typeof TShadow_LIGHT
			],
	},
);

export interface ButtonVariant {
	name: string;
	fg: string;
	bg: string;
	hover: string;
	pressed: string;
	border?: boolean;
	/** 覆盖默认胶囊圆角（999）。 */
	radius?: number;
	/** 渐变背景（优先于 bg，bg 作为兜底色）。 */
	bgImage?: string;
	/** 悬停态渐变背景（缺省沿用 bgImage）。 */
	hoverBgImage?: string;
	/** 按压态渐变背景（缺省沿用 bgImage）。 */
	pressedBgImage?: string;
	/** 按钮外阴影。 */
	shadow?: string;
	/** 悬停态外阴影（缺省沿用 shadow）。 */
	hoverShadow?: string;
	/** 按压态外阴影（缺省沿用 shadow）。 */
	pressedShadow?: string;
	/** 内发光层（叠加在按钮顶层的 inset 阴影）。 */
	innerGlow?: string;
	/** 内发光层混合模式（默认 plus-lighter）。 */
	innerGlowBlend?: "normal" | "plus-lighter" | "screen" | "overlay";
	/** 顶部光泽高光渐变层（叠加在按钮顶层）。 */
	topSheen?: string;
}

/** Button 的九档变体（bg / hover / pressed / 前景，outline 另有 1px 边框，光泽与彩虹光泽档带多层内外阴影）。
 * 每次读取按当前主题重算，避免在切主题时留下旧色。 */
const buttonVariants = (): ButtonVariant[] => [
	{ name: "主要", fg: T.accentFg, bg: T.accent, hover: T.accentHover, pressed: T.accentHover },
	{ name: "次要", fg: T.accentSoftFg, bg: T.defaultBg, hover: T.defaultHover, pressed: T.defaultHover },
	{ name: "三级", fg: T.foreground, bg: T.defaultBg, hover: T.defaultHover, pressed: T.defaultHover },
	{ name: "描边", fg: T.foreground, bg: "transparent", hover: T.defaultSoftHover, pressed: T.defaultBg, border: true },
	{ name: "幽灵", fg: T.foreground, bg: "transparent", hover: T.defaultBg, pressed: T.defaultBg },
	{ name: "危险", fg: T.dangerFg, bg: T.danger, hover: T.dangerHover, pressed: T.dangerHover },
	{ name: "柔和危险", fg: T.dangerSoftFg, bg: T.dangerSoft, hover: T.dangerSoftHover, pressed: T.dangerSoftHover },
	{
		name: "光泽",
		fg: "#ffffff",
		bg: "#128dff",
		hover: "#289aff",
		pressed: "#0b7ee8",
		shadow: "0 1px 2px 0 rgba(0,0,0,0.29), 0 0 0 1px #128dff",
		hoverShadow: "0 1px 2px 0 rgba(0,0,0,0.29), 0 0 0 1px #289aff",
		pressedShadow: "0 1px 2px 0 rgba(0,0,0,0.29), 0 0 0 1px #0b7ee8",
		innerGlow: "inset 0 -1px 12px 3px rgba(255,255,255,0.3), inset 0 0.5px 1px 0 rgba(255,255,255,0.65)",
		innerGlowBlend: "plus-lighter",
	},
	{
		name: "彩虹光泽",
		fg: "#ffffff",
		bg: "#6c5ce7",
		hover: "#7c6df0",
		pressed: "#5b4bd6",
		bgImage:
			"linear-gradient(120deg, #ff3b7a 0%, #ff7a2f 18%, #f5be18 35%, #22c55e 52%, #06b6d4 69%, #4f46e5 85%, #d946ef 100%)",
		hoverBgImage:
			"linear-gradient(120deg, #ff4f89 0%, #ff8a45 18%, #fac82b 35%, #34d36e 52%, #18c7e3 69%, #6058f2 85%, #e35af5 100%)",
		pressedBgImage:
			"linear-gradient(120deg, #e82c69 0%, #eb681e 18%, #dea90b 35%, #16ad4e 52%, #059db8 69%, #4038cf 85%, #c132d6 100%)",
		shadow: "0 4px 12px -2px rgba(108,92,231,0.34), 0 1px 3px 0 rgba(0,0,0,0.22)",
		hoverShadow: "0 6px 16px -2px rgba(108,92,231,0.42), 0 2px 5px 0 rgba(0,0,0,0.24)",
		pressedShadow: "0 2px 6px -1px rgba(108,92,231,0.28), 0 1px 2px 0 rgba(0,0,0,0.22)",
		innerGlow:
			"inset 0 -2px 12px 2px rgba(255,255,255,0.36), inset 0 1px 1.5px 0 rgba(255,255,255,0.75)",
		innerGlowBlend: "plus-lighter",
		topSheen:
			"linear-gradient(180deg, rgba(255,255,255,0.46) 0%, rgba(255,255,255,0.12) 42%, rgba(255,255,255,0) 68%)",
	},
];

export const BUTTON_VARIANTS: ButtonVariant[] = new Proxy(
	[] as ButtonVariant[],
	{
		get(_target, key) {
			const list = buttonVariants();
			const value = Reflect.get(list, key);
			return typeof value === "function" ? value.bind(list) : value;
		},
	},
);

/** Button 三档尺寸（桌面档）+ 各自的按压缩放系数。 */
export const BUTTON_SIZES = {
	sm: { height: 32, px: space.x3, fontSize: text.sm.size, scale: 0.98 },
	md: { height: 36, px: space.x4, fontSize: text.sm.size, scale: 0.97 },
	lg: { height: 40, px: space.x4, fontSize: text.base.size, scale: 0.96 },
} as const;

/** 套件共用的按钮：一颗 nsh/base Button + 上面搭好的档位。
 *
 * **`disabled` 收布尔或访问器**（`disabled={() => !ok()}`）：组件体只跑一次，
 * 把 `props.disabled` 读进 `const style` 就是快照——2026-10-27 人工报「新建 bot
 * 输入了名字，创建钮还是灰的」，根因即此。所以禁用相关的三处（opacity /
 * onPress / hoverStyle）都在 JSX 表达式里**当场读** `off()`，由信号驱动重算。 */
export function StyledButton(props: {
	/** 静态文案，或随状态变化的访问器（同一颗按钮换文案，不换节点）。 */
	label: string | (() => string);
	/** `BUTTON_VARIANTS` 下标，默认 primary。 */
	variant?: number;
	size?: "sm" | "md" | "lg";
	/** lucide 图标名，与文案并排；也收访问器。 */
	icon?: IconsName | (() => IconsName | undefined);
	/** 自定义行首节点（品牌徽标等），有则顶替 `icon`。 */
	lead?: JSX.Element;
	/** 内容块定宽：各行行首（图标）对齐，整块仍居中。 */
	contentWidth?: number;
	/** 只有图标（label 进 accessibilityLabel）。 */
	iconOnly?: boolean;
	onPress?: () => void;
	/** 禁用态：0.5 不透明度、不响应（可传访问器，动态态用它）。 */
	disabled?: boolean | (() => boolean);
	/** 撑满所在容器的宽（fullWidth）。 */
	stretch?: boolean;
	/** 强制前景色（个别组件要 currentColor 语义时用）。 */
	fg?: string;
	/** 覆盖档位色（success 等不在七档里的语义色；只给要换的键）。 */
	override?: Partial<ButtonVariant>;
}) {
	const variantOf = () => {
		const base = BUTTON_VARIANTS[props.variant ?? 0];
		return props.override ? { ...base, ...props.override } : base;
	};
	const dims = BUTTON_SIZES[props.size ?? "md"];
	const fg = () => props.fg ?? variantOf().fg;
	/** 每次读都重新求值（JSX 表达式里现读现得，不是挂载快照）。 */
	const off = () => (typeof props.disabled === "function" ? props.disabled() : !!props.disabled);
	const label = () => (typeof props.label === "function" ? props.label() : props.label);
	const icon = () => (typeof props.icon === "function" ? props.icon() : props.icon);
	const style = (): ViewStyle => {
		const variant = variantOf();
		const next: ViewStyle = {
			position: "relative",
			flexDirection: "row",
			alignItems: "center",
			justifyContent: "center",
			gap: space.x2,
			height: dims.height,
			width: props.iconOnly ? dims.height : undefined,
			paddingHorizontal: props.iconOnly ? 0 : dims.px,
			borderRadius: variant.radius ?? 999,
			backgroundColor: variant.bg,
			// 反馈先于结果：底色、按压缩放、禁用透明度同走 140ms（C-2 三层）。
			...MOTION_FEEDBACK,
		};
		if (variant.bgImage) next.backgroundImage = variant.bgImage;
		if (variant.border) {
			next.borderWidth = 1;
			next.borderColor = T.border;
		}
		if (variant.shadow) next.boxShadow = variant.shadow;
		if (props.stretch) next.alignSelf = "stretch";
		return next;
	};
	const hoverStyle = (): ViewStyle => {
		const variant = variantOf();
		const next: ViewStyle = { backgroundColor: variant.hover };
		if (variant.hoverBgImage ?? variant.bgImage) next.backgroundImage = variant.hoverBgImage ?? variant.bgImage;
		if (variant.hoverShadow ?? variant.shadow) next.boxShadow = variant.hoverShadow ?? variant.shadow;
		return next;
	};
	const activeStyle = (): ViewStyle => {
		const variant = variantOf();
		const next: ViewStyle = {
			backgroundColor: variant.pressed,
			transform: [{ scale: dims.scale }],
		};
		if (variant.pressedBgImage ?? variant.bgImage) next.backgroundImage = variant.pressedBgImage ?? variant.bgImage;
		if (variant.pressedShadow ?? variant.shadow) next.boxShadow = variant.pressedShadow ?? variant.shadow;
		return next;
	};
	const focusStyle = (): ViewStyle => {
		const variant = variantOf();
		return {
			boxShadow: variant.shadow ? `${variant.shadow}, ${FOCUS_RING}` : FOCUS_RING,
		};
	};
	return (
		<Button
			onPress={() => {
				if (!off()) props.onPress?.();
			}}
			accessibilityLabel={label()}
			style={[style(), { opacity: off() ? 0.5 : 1 }]}
			hoverStyle={off() ? {} : hoverStyle()}
			activeStyle={off() ? {} : activeStyle()}
			focusStyle={off() ? {} : focusStyle()}
		>
			<If when={!!variantOf().topSheen}>
				<View
					style={{
						position: "absolute",
						top: 0,
						right: 0,
						bottom: 0,
						left: 0,
						borderRadius: variantOf().radius ?? 999,
						backgroundImage: variantOf().topSheen,
						mixBlendMode: variantOf().innerGlowBlend ?? "plus-lighter",
						pointerEvents: "none",
					}}
				/>
			</If>
			<If when={!!variantOf().innerGlow}>
				<View
					style={{
						position: "absolute",
						top: 0,
						right: 0,
						bottom: 0,
						left: 0,
						borderRadius: variantOf().radius ?? 999,
						boxShadow: variantOf().innerGlow,
						mixBlendMode: variantOf().innerGlowBlend ?? "plus-lighter",
						pointerEvents: "none",
					}}
				/>
			</If>
			<View
				style={{
					flexDirection: "row",
					alignItems: "center",
					gap: space.x2,
					width: props.contentWidth,
				}}
			>
				<If when={!!props.lead}>{props.lead}</If>
				<If when={!props.lead && !!icon()}>
					<If
						when={icon() === "loader-circle"}
						else={<Icons name={icon() ?? "check"} size={16} color={fg()} />}
					>
						<Spinner size={16} color={fg()} />
					</If>
				</If>
				<If when={!props.iconOnly}>
					<Text style={{ fontSize: dims.fontSize, fontWeight: "500", color: fg() }}>
						{label()}
					</Text>
				</If>
			</View>
		</Button>
	);
}

/** Spinner：loader-circle 图标 + `spin` 关键帧（宿主不支持时退化为静态）。
 * 规格 = spinner.css 的 `inline-flex size-* animate-spin-fast`（0.75s linear）：
 * **旋转盒必须自给方形尺寸**（=图标大小、图标居中）——不设宽高会被父列
 * stretch 成通栏，旋转中心落在盒中心，图标缩在左端绕它「公转」而不是
 * 自转（2026-10-26 人工报）。 */
export function Spinner(props: { size?: number; color?: string }) {
	const size = props.size ?? 16;
	return (
		<View
			style={{
				width: size,
				height: size,
				alignItems: "center",
				justifyContent: "center",
				animationName: "spin",
				animationDuration: SPIN_DURATION,
				animationIterationCount: "infinite",
				animationTimingFunction: "linear",
			}}
		>
			<Icons name="loader-circle" size={size} color={props.color ?? T.muted} />
		</View>
	);
}

/** 套件页的示例小节：标题 + 内容。
 *
 * raised 已废弃（2026-10-25）：浮层全部改由 `KitPopover`（层 1 `Overlay`）
 * 承载，渲染在根 surface 顶层、不存在跨块压盖，不再需要递减 zIndex。 */
export function DemoBlock(props: {
	title: string;
	/** 已废弃；仅兼容旧调用，不生效。 */
	raised?: boolean | number;
	children: JSX.Element | JSX.Element[];
}) {
	return (
		<View style={{ gap: space.x2 }}>
			<Text style={{ fontSize: text.sm.size, fontWeight: "600", color: T.foreground }}>
				{props.title}
			</Text>
			{props.children}
		</View>
	);
}

/** 锚定浮层的统一挂法（2026-10-25 定案，取代「绝对定位 + zIndex + raised」）。
 *
 * 面板由层 1 的 `Overlay` 承载：渲染在根 surface 顶层——不会被后面的示例块
 * 盖住（zIndex 只在兄弟节点间比较的整类问题消失）、不随父布局裁切，还跟着
 * 触发器滚动移动；按**触发器与面板以外**的任意区域（`onPressOutside`——
 * 触发器本身不算外部，再按触发钮仍是正常开合）或 ESC / Android 返回
 * （`onCancel`）都要收起——Overlay 的文档语义是「关闭是应用的事」，所以这里
 * 只回调，由调用方把 open 置回 false。
 *
 * anchor 是触发器（或其包壳 View）的 ref 信号：`ref={(node) => sig.set(node)}`
 * ——sig.set 是原生方法不能解下来裸传，必须包闭包。width 是面板宽：锚定
 * Overlay **不继承触发器宽度**，固定宽的直接给数；随容器撑满的（stretch）
 * 按所在容器算好传定值。菜单内容（MenuBody / SuggestPopover / DatePickerBody
 * 等）是自带底色阴影的整卡，不用再包样式。 */
/** 锚定浮层表面：每次挂载按 transitions.dev 05-menu-dropdown 入场（scale 0.97→1，250ms）；
 *  `exiting` 时先播 150ms 离场（1 → 0.97 + 透明归 0），播完父级才卸载。 */
function PopoverSurface(props: {
	placement: Placement;
	style?: ViewStyle;
	exiting?: () => boolean;
	children: JSX.Element | JSX.Element[];
}) {
	const offsetY = props.placement === "top" ? 4 : -4;
	const enter = dropdownEnterMotion(offsetY);
	let wasExiting = false;
	effect(() => {
		const exiting = props.exiting?.() ?? false;
		if (exiting) {
			wasExiting = true;
			void enter.play(overlayExitSpec());
		} else if (wasExiting) {
			// 离场途中又被打开：从当前值补播入场，不留在半透明状态。
			wasExiting = false;
			void enter.play(dropdownEnterSpec(offsetY));
		}
	});
	return (
		<View style={[props.style ?? {}, enter.style]}>
			{props.children}
		</View>
	);
}

export function KitPopover(props: {
	open: () => boolean;
	anchor: () => ViewRef | null;
	/** 面板宽；不传按内容收缩。 */
	width?: number;
	placement?: Placement;
	align?: Align;
	offset?: number;
	onClose: () => void;
	style?: ViewStyle;
	children: JSX.Element | JSX.Element[];
}) {
	const placement = props.placement ?? "bottom";
	// 锚点没就位（还没布局）时先不挂；离场途中锚点若被卸载，沿用最后一枚
	// 好锚点——否则 Overlay 会在空锚上重新定位、闪到角落。
	let lastAnchor: ViewRef | null = null;
	const anchor = () => {
		const node = props.anchor();
		if (node) lastAnchor = node;
		return node ?? lastAnchor;
	};
	const presence = createExitPresence(() => props.open() && !!props.anchor());
	return (
		<If when={presence.mounted()}>
			<Overlay
				anchor={anchor()}
				placement={placement}
				align={props.align ?? "start"}
				offset={props.offset ?? 6}
				// 贴边留 8pt：窄窗口里锚点靠右时，面板会被推到窗口内，而不是被裁掉
				// （贴纸选择器 328pt 宽，锚在气泡右上角，窗口 390pt 时右半截整个看不见）。
				margin={8}
				onPressOutside={props.onClose}
				onCancel={props.onClose}
				style={{ width: props.width }}
			>
				<PopoverSurface placement={placement} style={props.style} exiting={presence.exiting}>
					{props.children}
				</PopoverSurface>
			</Overlay>
		</If>
	);
}

/** Tooltip 气泡（对照 tooltip.css）：bg-overlay（白）+ overlay 影 + 圆角
 * min(32, radius-xl = 12) + p 8 + 12px 字 + max-w-xs 320。 */
export const tooltipBubble = (): ViewStyle => ({
	maxWidth: 320,
	padding: space.x2,
	borderRadius: 12,
	backgroundColor: T.surface,
	boxShadow: TShadow.overlay,
});

/** 原规格 `Tooltip.Arrow` 的 12×12 SVG：`M0 0C5.48483 8 6.5 8 12 0Z`——一枚曲线
 * 齿，底边 12 宽、齿尖在 y=6；fill --overlay、stroke border/40。齿朝下是基准
 * （top 档），bottom / left / right 对应 CSS 的 rotate 180 / −90 / 90。齿底那条
 * 边贴着气泡不描（CSS 里它被气泡盖住）。画布 7 = 齿高 6 + 1 描边余量。 */
function TooltipArrow(props: { placement: Placement }) {
	const vertical = props.placement === "top" || props.placement === "bottom";
	return (
		<Canvas
			style={{ width: vertical ? 12 : 7, height: vertical ? 7 : 12 }}
			draw={(ctx) => {
				ctx.save();
				if (props.placement === "bottom") {
					ctx.translate(12, 7);
					ctx.rotate(Math.PI);
				} else if (props.placement === "left") {
					ctx.translate(0, 12);
					ctx.rotate(-Math.PI / 2);
				} else if (props.placement === "right") {
					ctx.translate(7, 0);
					ctx.rotate(Math.PI / 2);
				}
				ctx.fillStyle = T.surface;
				ctx.fill(new Path2D("M0 0C5.48483 8 6.5 8 12 0Z"));
				ctx.lineWidth = 1;
				ctx.strokeStyle = T.border;
				ctx.stroke(new Path2D("M0 0C5.48483 8 6.5 8 12 0"));
				ctx.restore();
			}}
		/>
	);
}

/** 悬浮提示。**挂法是 nsh/base 的 `Tooltip` 经触发器
 * 包壳的 `tooltip` 属性**——GPUI `.tooltip()` 的 NSH 形态：桌面端指针停在触发
 * 器上 `delay` 毫秒后出现在 `placement` 侧（那侧没位置自动翻到对侧）、指针离开
 * 或按下即收起、渲染在一切之上、**永不抢指针**（触发器照常可按可 hover）；
 * 触摸屏没有悬浮，不显示（原规格的 Tooltip 本来就是指针 / 焦点组件）。
 * 2026-10-26 前是 `onPress` 切换 + KitPopover，人工报「不能悬浮出现」后改；
 * 这是仓库里 `tooltip` 属性的首次使用，宿主若不渲染，回退路径是包壳 View 的
 * `onMouseEnter` / `onMouseLeave` 驱动信号 + KitPopover，只改本函数内部。
 *
 * children 是触发器，包进一层 `alignSelf: flex-start` 的 View（即
 * `.tooltip__trigger` 的 inline-block），Button / Avatar / Chip 任何触发器走同
 * 一条路；要撑满网格格子的（Placement 示例的 w-full 按钮）用 triggerStyle 给
 * 包壳 `flex: 1`——行容器里 alignSelf stretch 只拉伸纵向，撑不开横向。
 *
 * offset 与原规格同口径（气泡边到触发器：默认 3、带箭头 7）。带箭头时箭头与
 * 气泡叠成一列 / 一行一起当 Tooltip 的内容，所以交给宿主的 offset 要减掉箭头
 * 的 7。delay 默认 0——文档全部示例都是 `delay={0}`；主题默认 1500 / 关闭
 * 500 的 CSS 变量这里没有对应物。 */
export function KitTooltip(props: {
	/** 气泡文案；传元素则按自定义内容原样放进气泡。 */
	content: JSX.Element;
	placement?: Placement;
	/** 对齐（nsh/base Tooltip 的口径；nsh 样式 Align 的 baseline 等档不适用）。 */
	align?: "start" | "center" | "end";
	/** 气泡边到触发器的距离（原规格 `offset` 口径）。 */
	offset?: number;
	/** showArrow。 */
	arrow?: boolean;
	delay?: number;
	disabled?: boolean;
	/** 覆盖气泡样式（Customization 的 className）。 */
	style?: ViewStyle;
	/** 触发器包壳的样式（默认 `alignSelf: flex-start`；网格格子给 `flex: 1`）。 */
	triggerStyle?: ViewStyle;
	children: JSX.Element | JSX.Element[];
}) {
	const placement = props.placement ?? "top";
	const arrow = !!props.arrow;
	const offset = Math.max(0, (props.offset ?? (arrow ? 7 : 3)) - (arrow ? 7 : 0));
	const vertical = placement === "top" || placement === "bottom";
	// 箭头在气泡朝向触发器的那一侧：top 气泡在上箭头在下、left 气泡在左箭头在右，
	// bottom / right 反之（箭头排在前面）。
	const arrowFirst = placement === "bottom" || placement === "right";
	const tipEnter = tooltipEnterMotion();
	return (
		<View
			style={{ alignSelf: "flex-start", ...(props.triggerStyle ?? {}) }}
			tooltip={
				<Tooltip
					placement={placement}
					align={props.align ?? "center"}
					offset={offset}
					delay={props.delay ?? TDuration.micro}
					disabled={props.disabled}
					style={{ flexDirection: vertical ? "column" : "row", alignItems: "center" }}
				>
					<If when={arrow && arrowFirst}>
						<TooltipArrow placement={placement} />
					</If>
					<View style={[tooltipBubble(), props.style ?? {}, tipEnter.style]}>
						<If when={typeof props.content === "string"} else={props.content}>
							<Text style={{ fontSize: text.xs.size, lineHeight: text.xs.line, color: T.foreground }}>
								{props.content}
							</Text>
						</If>
					</View>
					<If when={arrow && !arrowFirst}>
						<TooltipArrow placement={placement} />
					</If>
				</Tooltip>
			}
		>
			{props.children}
		</View>
	);
}
