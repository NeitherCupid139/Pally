// Layer 3 · Button —— 苹果风格外观，行为交给 `nsh/base` 的 Button（层 2）。
//
// 原生优先：宿主注册了 `PallyButton` 且内容是纯文本时走 SwiftUI；
// 否则用这里的 TSX 兜底（带图标的按钮一律留在 TSX）。

import { Text, type JSX } from "nsh";
import { Button as BaseButton } from "nsh/base";
import { NativeButton, hasNative } from "./native";
import { colors, font, radii, space } from "./tokens";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "destructive";

export interface ButtonProps {
	variant?: ButtonVariant;
	disabled?: boolean;
	onPress?: () => void;
	accessibilityLabel?: string;
	/** 撑满可用宽度（Sheet / 表单里的主操作）。 */
	block?: boolean;
	style?: import("nsh").ViewStyle;
	children: JSX.Element | string;
}

const background: Record<ButtonVariant, string> = {
	primary: colors.accent,
	secondary: colors.fill,
	ghost: "transparent",
	destructive: colors.destructive,
};

const foreground: Record<ButtonVariant, string> = {
	primary: colors.onAccent,
	secondary: colors.label,
	ghost: colors.accent,
	destructive: colors.onAccent,
};

export function Button(props: ButtonProps) {
	const variant = () => props.variant ?? "primary";
	const textOnly = () => typeof props.children === "string";
	const label = () =>
		props.accessibilityLabel ??
		(typeof props.children === "string" ? props.children : undefined);

	const fallback = (
		<BaseButton
			disabled={props.disabled}
			onPress={props.onPress}
			accessibilityLabel={label()}
			style={{
				height: 44,
				flexDirection: "row",
				alignItems: "center",
				justifyContent: "center",
				gap: space.x2,
				borderRadius: radii.lg,
				paddingHorizontal: space.x4,
				backgroundColor: background[variant()],
				opacity: props.disabled ? 0.4 : 1,
				...(props.block ? { width: "100%" } : null),
				...props.style,
			}}
		>
			{typeof props.children === "string" ? (
				<Text
					style={{
						color: foreground[variant()],
						fontSize: font.body,
						fontWeight: "600",
					}}
				>
					{props.children}
				</Text>
			) : (
				props.children
			)}
		</BaseButton>
	);

	return (
		<If when={hasNative("PallyButton") && textOnly()} else={fallback}>
			<NativeButton
				title={typeof props.children === "string" ? props.children : ""}
				variant={variant()}
				disabled={!!props.disabled}
				block={!!props.block}
				onPress={props.onPress}
				style={{
					height: 44,
					...(props.block ? { width: "100%" } : null),
					...props.style,
				}}
			/>
		</If>
	);
}
