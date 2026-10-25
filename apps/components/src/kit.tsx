// Pally 组件套件（kit）共享底座 —— 主题令牌 + 跨组件原子。
//
// 套件是 Pally 自己的组件；**视觉规格**逐项对照 HeroUI v3（light 主题），
// 色值是其 oklch 主题变量精确换算成 sRGB 的结果（soft 档保留 alpha），尺寸 /
// 圆角 / 字号按其组件 css 的桌面档。各套件页不自己调色，一律从这里取。

import { Text, View, type JSX, type ViewStyle } from "nsh";
import { Button } from "nsh/base";
import { space, text } from "./tokens";
import { Icon } from "./Icon";

/** 套件主题色板（对照源：`@heroui/styles` themes/default/variables.css，light 档）。 */
export const T = {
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
} as const;

/** 主题阴影（`--surface-shadow` / `--overlay-shadow` / `--field-shadow`）。 */
export const TShadow = {
	surface:
		"0 2px 4px 0 rgba(0,0,0,0.04), 0 1px 2px 0 rgba(0,0,0,0.06), 0 0 1px 0 rgba(0,0,0,0.06)",
	overlay:
		"0 2px 8px 0 rgba(0,0,0,0.06), 0 -6px 12px 0 rgba(0,0,0,0.03), 0 14px 28px 0 rgba(0,0,0,0.08)",
	field:
		"0 2px 4px 0 rgba(0,0,0,0.04), 0 1px 2px 0 rgba(0,0,0,0.06), 0 0 1px 0 rgba(0,0,0,0.06)",
} as const;

/** Button 的七档变体（bg / hover / pressed / 前景，outline 另有 1px 边框）。 */
export const BUTTON_VARIANTS: {
	name: string;
	fg: string;
	bg: string;
	hover: string;
	pressed: string;
	border?: boolean;
}[] = [
	{ name: "Primary", fg: T.accentFg, bg: T.accent, hover: T.accentHover, pressed: T.accentHover },
	{ name: "Secondary", fg: T.accentSoftFg, bg: T.defaultBg, hover: T.defaultHover, pressed: T.defaultHover },
	{ name: "Tertiary", fg: T.foreground, bg: T.defaultBg, hover: T.defaultHover, pressed: T.defaultHover },
	{ name: "Outline", fg: T.foreground, bg: "transparent", hover: "rgba(235,235,236,0.6)", pressed: T.defaultBg, border: true },
	{ name: "Ghost", fg: T.foreground, bg: "transparent", hover: T.defaultBg, pressed: T.defaultBg },
	{ name: "Danger", fg: T.dangerFg, bg: T.danger, hover: T.dangerHover, pressed: T.dangerHover },
	{ name: "Danger Soft", fg: T.dangerSoftFg, bg: T.dangerSoft, hover: T.dangerSoftHover, pressed: T.dangerSoftHover },
];

/** Button 三档尺寸（桌面档）+ 各自的按压缩放系数。 */
export const BUTTON_SIZES = {
	sm: { height: 32, px: space.x3, fontSize: text.sm.size, scale: 0.98 },
	md: { height: 36, px: space.x4, fontSize: text.sm.size, scale: 0.97 },
	lg: { height: 40, px: space.x4, fontSize: text.base.size, scale: 0.96 },
} as const;

/** 套件共用的按钮：一颗 nsh/base Button + 上面搭好的档位（无信号派生样式）。 */
export function StyledButton(props: {
	label: string;
	/** `BUTTON_VARIANTS` 下标，默认 primary。 */
	variant?: number;
	size?: "sm" | "md" | "lg";
	/** lucide 图标名，与文案并排。 */
	icon?: string;
	/** 只有图标（label 进 accessibilityLabel）。 */
	iconOnly?: boolean;
	onPress?: () => void;
	/** 禁用态：0.5 不透明度、不响应。 */
	disabled?: boolean;
	/** 撑满所在容器的宽（fullWidth）。 */
	stretch?: boolean;
	/** 强制前景色（个别组件要 currentColor 语义时用）。 */
	fg?: string;
}) {
	const variant = BUTTON_VARIANTS[props.variant ?? 0];
	const dims = BUTTON_SIZES[props.size ?? "md"];
	const fg = props.fg ?? variant.fg;
	const style: ViewStyle = {
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "center",
		gap: space.x2,
		height: dims.height,
		width: props.iconOnly ? dims.height : undefined,
		paddingHorizontal: props.iconOnly ? 0 : dims.px,
		borderRadius: 999,
		backgroundColor: variant.bg,
		opacity: props.disabled ? 0.5 : 1,
		// transform 250ms ease（bg 的 100ms 近似为直切——NSH 只有单一时长档）
		transitionProperty: "transform",
		transitionDuration: 250,
		transitionTimingFunction: "ease",
	};
	if (variant.border) {
		style.borderWidth = 1;
		style.borderColor = T.border;
	}
	if (props.stretch) style.alignSelf = "stretch";
	return (
		<Button
			onPress={props.disabled ? () => {} : props.onPress}
			accessibilityLabel={props.label}
			style={style}
			hoverStyle={props.disabled ? {} : { backgroundColor: variant.hover }}
			activeStyle={{
				backgroundColor: variant.pressed,
				transform: [{ scale: dims.scale }],
			}}
		>
			<If when={!!props.icon}>
				<If
					when={props.icon === "loader-circle"}
					else={<Icon name={props.icon ?? "check"} size={16} color={fg} />}
				>
					<Spinner size={16} color={fg} />
				</If>
			</If>
			<If when={!props.iconOnly}>
				<Text style={{ fontSize: dims.fontSize, fontWeight: "500", color: fg }}>
					{props.label}
				</Text>
			</If>
		</Button>
	);
}

/** Spinner：loader-circle 图标 + `spin` 关键帧（宿主不支持时退化为静态）。 */
export function Spinner(props: { size?: number; color?: string }) {
	return (
		<View
			style={{
				animationName: "spin",
				animationDuration: "0.8s",
				animationIterationCount: "infinite",
				animationTimingFunction: "linear",
			}}
		>
			<Icon name="loader-circle" size={props.size ?? 16} color={props.color ?? T.muted} />
		</View>
	);
}

/** 套件页的示例小节：标题 + 内容。 */
export function DemoBlock(props: { title: string; children: JSX.Element | JSX.Element[] }) {
	return (
		<View style={{ gap: space.x2 }}>
			<Text style={{ fontSize: text.sm.size, fontWeight: "600", color: T.foreground }}>
				{props.title}
			</Text>
			{props.children}
		</View>
	);
}
