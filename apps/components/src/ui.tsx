// Fumadocs 外观的基础件：按钮、卡片、输入框、kbd、徽章。
//
// 每个都是「一张皮 + 一段行为」：行为交给 `nsh/base` 的 `Button`
// （按压态、键盘激活、读屏角色），这里只决定长什么样。
// 数值来自 `tokens.ts`，与截图一致。

import { Scroll, Text, View, type JSX } from "nsh";
import { Button } from "nsh/base";
import { color, layout, radius, space, text } from "./tokens";
import { Icon } from "./Icon";
import { type GrabProps, grabbable } from "../../../shared/grab/grab";

// ---------------------------------------------------------------------------
// 按钮
// ---------------------------------------------------------------------------

export type ButtonTone = "ghost" | "outline" | "primary";

export interface UIButtonProps extends GrabProps {
	tone?: ButtonTone;
	size?: "sm" | "md";
	icon?: string;
	/** 图标尺寸（默认 sm=14 / md=16）。 */
	iconSize?: number;
	label?: string;
	/** 无障碍标签（图标按钮必给）。 */
	accessibilityLabel?: string;
	disabled?: boolean;
	selected?: boolean;
	style?: import("nsh").ViewStyle;
	children?: JSX.Element | JSX.Element[];
	onPress?: () => void;
}

/**
 * 截图里的三种按钮：
 *   ghost   —— 顶栏的图标按钮（`hover:bg-fd-accent`）
 *   outline —— 「Copy Markdown / Open」（`border` + `bg-fd-secondary`）
 *   primary —— 实心主色（深色底、浅字）
 */
export function UIButton(props: UIButtonProps) {
	const tone = () => props.tone ?? "ghost";
	const size = () => props.size ?? "sm";
	const padding = () => {
		if (tone() === "outline") return { paddingHorizontal: space.x2, paddingVertical: space.x1_5 };
		return size() === "sm"
			? { paddingHorizontal: space.x2, paddingVertical: space.x1_5 }
			: { paddingHorizontal: space.x3, paddingVertical: space.x2 };
	};
	const look = () => {
		if (tone() === "outline") {
			return {
				backgroundColor: color.secondary,
				borderWidth: 1,
				borderColor: color.border,
			};
		}
		if (tone() === "primary") {
			return { backgroundColor: color.primary };
		}
		return { backgroundColor: "transparent" };
	};
	const foreground = () =>
		tone() === "primary" ? color.primaryForeground : color.secondaryForeground;

	return (
		<Button
			ref={props.ref}
			onLayout={props.onLayout}
			onPress={props.onPress}
			disabled={props.disabled}
			selected={props.selected}
			accessibilityLabel={props.accessibilityLabel}
			style={[
				{
					flexDirection: "row",
					alignItems: "center",
					justifyContent: "center",
					gap: space.x1_5,
					borderRadius: radius.md,
					...look(),
					...padding(),
				},
				props.style,
			]}
			hoverStyle={{ backgroundColor: tone() === "primary" ? color.primary : color.accent }}
			activeStyle={{ opacity: 0.85 }}
			disabledStyle={{ opacity: 0.5 }}
		>
			<If when={!!props.icon}>
				<Icon
					name={props.icon ?? ""}
					size={props.iconSize ?? 14}
					color={tone() === "primary" ? color.primaryForeground : color.icon}
				/>
			</If>
			<If when={!!props.label}>
				<Text
					style={{
						// 截图：`px-2 py-1.5 text-xs` —— 操作行那两个按钮是 12pt 的。
						fontSize: tone() === "outline" ? text.xs.size : text.sm.size,
						fontWeight: "500",
						color: tone() === "primary" ? color.primaryForeground : color.secondaryForeground,
					}}
				>
					{props.label ?? ""}
				</Text>
			</If>
			{props.children}
		</Button>
	);
}

/** 侧栏顶部 / 内容区顶栏那种「只有图标」的方按钮（`p-1.5 rounded-md`）。 */
export function IconButton(props: GrabProps & {
	name: string;
	size?: number;
	iconSize?: number;
	label: string;
	color?: string;
	onPress?: () => void;
	selected?: boolean;
}) {
	return (
		<Button
			ref={props.ref}
			onLayout={props.onLayout}
			onPress={props.onPress}
			accessibilityLabel={props.label}
			selected={props.selected}
			style={{
				width: props.size ?? 28,
				height: props.size ?? 28,
				alignItems: "center",
				justifyContent: "center",
				borderRadius: radius.md,
			}}
			hoverStyle={{ backgroundColor: color.accent }}
			activeStyle={{ backgroundColor: color.accent, opacity: 0.9 }}
		>
			<Icon
				name={props.name}
				size={props.iconSize ?? 16}
				color={props.color ?? color.mutedForeground}
			/>
		</Button>
	);
}

// ---------------------------------------------------------------------------
// 卡片 / 行
// ---------------------------------------------------------------------------

/** 卡片：`rounded-xl border bg-fd-card`（链接卡片、代码块外壳）。 */
export function Card(props: GrabProps & {
	children: JSX.Element | JSX.Element[];
	style?: import("nsh").ViewStyle;
	padding?: number;
	gap?: number;
	onPress?: () => void;
}) {
	const body = (
		<View
			ref={props.ref}
			onLayout={props.onLayout}
			style={{
				borderWidth: 1,
				borderColor: color.border,
				borderRadius: radius.xl,
				backgroundColor: color.card,
				padding: props.padding ?? space.x4,
				gap: props.gap ?? space.x1,
				...props.style,
			}}
		>
			{props.children}
		</View>
	);
	return (
		<If when={!!props.onPress} else={body}>
			<Button
				onPress={props.onPress}
				style={{ borderRadius: radius.xl }}
				hoverStyle={{ backgroundColor: color.accent }}
			>
				{body}
			</Button>
		</If>
	);
}

/** `kbd`：侧栏 ⌘ K 那种小键帽。 */
export function Kbd(props: { children: string }) {
	return (
		<View
			style={{
				paddingHorizontal: space.x1_5,
				paddingVertical: 1,
				borderWidth: 1,
				borderColor: color.border,
				borderRadius: radius.sm,
				backgroundColor: color.background,
			}}
		>
			<Text style={{ fontSize: text.xs.size, lineHeight: text.sm.line, color: color.mutedForeground }}>
				{props.children}
			</Text>
		</View>
	);
}

/** 行内代码：`` `nsh` ``（`prose code` 的样子）。 */
export function Code(props: { children: string }) {
	return (
		<View
			style={{
				paddingHorizontal: 3,
				paddingVertical: 3,
				borderWidth: 1,
				borderColor: color.border,
				borderRadius: 5,
				backgroundColor: color.muted,
			}}
		>
			<Text style={{ fontSize: 13, color: color.foreground, fontFamily: "monospace" }}>
				{props.children}
			</Text>
		</View>
	);
}

/** 分隔线（`border-b` / `border-y`）。 */
export function Divider(props?: { vertical?: boolean }) {
	return (
		<View
			style={
				props?.vertical
					? { width: 1, alignSelf: "stretch", backgroundColor: color.border }
					: { height: 1, alignSelf: "stretch", backgroundColor: color.border }
			}
		/>
	);
}

/** 徽章：来源标签（原来 `Badge` 的对应物，但换成截图的中性配色）。 */
export function Tag(props: {
	children: JSX.Element | string;
	tone?: "neutral" | "primary" | "ok" | "warn";
}) {
	const look = () => {
		switch (props.tone) {
			case "primary":
				return { bg: "rgba(23,23,23,0.10)", fg: color.primary };
			case "ok":
				return { bg: "rgba(14,138,99,0.12)", fg: "#0e8a63" };
			case "warn":
				return { bg: "rgba(180,83,9,0.12)", fg: "#b45309" };
			default:
				return { bg: color.secondary, fg: color.mutedForeground };
		}
	};
	return (
		<View
			style={{
				height: 20,
				paddingHorizontal: space.x1_5,
				borderRadius: radius.md,
				alignItems: "center",
				justifyContent: "center",
				backgroundColor: look().bg,
			}}
		>
			<Text style={{ fontSize: 11, fontWeight: "600", color: look().fg }}>{props.children}</Text>
		</View>
	);
}

/** 横向排布的小行（图标 + 文字 + 右侧箭头），文档卡片与上下页用它。 */
export function Row(props: {
	icon?: string;
	iconColor?: string;
	children: JSX.Element | JSX.Element[];
	gap?: number;
	align?: "flex-start" | "center";
	style?: import("nsh").ViewStyle;
}) {
	return (
		<View
			style={{
				flexDirection: "row",
				alignItems: props.align ?? "center",
				gap: props.gap ?? space.x1_5,
				...props.style,
			}}
		>
			<If when={!!props.icon}>
				<Icon name={props.icon ?? ""} size={14} color={props.iconColor ?? color.foreground} />
			</If>
			{props.children}
		</View>
	);
}

/** 代码区外壳：`bg-fd-secondary` + 横向滚动的 `<pre>`。 */
export function CodeBlock(props: {
	code: string;
	token?: (line: string) => { text: string; color: string }[];
	style?: import("nsh").ViewStyle;
}) {
	return (
		<View
			style={{
				backgroundColor: color.secondary,
				borderWidth: 1,
				borderColor: color.border,
				borderTopWidth: 0,
				borderBottomLeftRadius: radius.xl,
				borderBottomRightRadius: radius.xl,
				overflow: "hidden",
			}}
		>
			<Scroll horizontal style={{ maxHeight: 600 }}>
				<View style={{ paddingVertical: space.x3_5, paddingHorizontal: space.x4 }}>
					<View style={{ flexDirection: "row", flexWrap: "wrap" }}>
						{props.token ? (
							props.token(props.code).map((part) => (
								<Text
									style={{
										fontSize: text.code.size,
										lineHeight: text.code.line,
										fontFamily: "monospace",
										color: part.color,
									}}
								>
									{part.text}
								</Text>
							))
						) : (
							<Text
								style={{
									fontSize: text.code.size,
									lineHeight: text.code.line,
									fontFamily: "monospace",
									color: "#4c4f69",
								}}
							>
								{props.code}
							</Text>
						)}
					</View>
				</View>
			</Scroll>
		</View>
	);
}

// 就地包装（悬停即高亮、⌘C 复制，见 `shared/grab/grab.tsx`）：本文件的三个
// 交互件在消费处一律用 Grabbable 版本。
const GrabbableUIButton = grabbable("UIButton", UIButton, "apps/components/src/ui.tsx");
const GrabbableIconButton = grabbable("IconButton", IconButton, "apps/components/src/ui.tsx");
const GrabbableCard = grabbable("Card", Card, "apps/components/src/ui.tsx");
export { GrabbableUIButton, GrabbableIconButton, GrabbableCard };

export { layout };
