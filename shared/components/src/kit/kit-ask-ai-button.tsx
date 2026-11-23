// 套件 · AskAiButton —— 彩虹渐变光泽圆角按钮。
//
// 复刻自圆角 3D 光泽「Ask AI」胶囊按钮：外层浅色圆角托座 + 内层彩虹渐变主体 +
// 顶部高光与多层内外阴影 + 双四芒星实心图标。

import { Canvas, Path2D, Text, View, signal, type ViewStyle } from "nsh";
import { Button } from "nsh/base";
import { DemoBlock, T } from "./kit";
import { space, text } from "./tokens";
import { FOCUS_RING, MOTION_FEEDBACK } from "./motion";

/** 彩虹光泽按钮预设尺寸。 */
export const ASK_AI_BUTTON_SIZES = {
	sm: { height: 40, px: 18, fontSize: 16, iconSize: 18, gap: 8, pad: 4 },
	md: { height: 50, px: 24, fontSize: 20, iconSize: 22, gap: 10, pad: 5 },
	lg: { height: 62, px: 30, fontSize: 25, iconSize: 28, gap: 12, pad: 6 },
} as const;

export type AskAiButtonSize = keyof typeof ASK_AI_BUTTON_SIZES;

/** 彩虹渐变色盘。 */
export const RAINBOW_GRADIENTS = {
	vivid:
		"linear-gradient(120deg, #ff3b7a 0%, #ff7a2f 18%, #f5be18 35%, #22c55e 52%, #06b6d4 69%, #4f46e5 85%, #d946ef 100%)",
	pastel:
		"linear-gradient(120deg, #ff6b9d 0%, #ffa06b 20%, #ffd86b 38%, #6ee7b7 56%, #67e8f9 74%, #93c5fd 88%, #d8b4fe 100%)",
	aurora:
		"linear-gradient(130deg, #ff4d8d 0%, #f97316 22%, #10b981 50%, #0ea5e9 76%, #8b5cf6 100%)",
} as const;

export type RainbowTone = keyof typeof RAINBOW_GRADIENTS;

/** 大小双四芒星实心图标（24×24 坐标系按目标尺寸等比缩放）。 */
function SparklePairIcon(props: { size: number; color?: string }) {
	const color = props.color ?? "#ffffff";
	const scale = props.size / 24;
	return (
		<Canvas
			style={{ width: props.size, height: props.size, flexShrink: 0 }}
			draw={(ctx) => {
				ctx.save();
				ctx.scale(scale, scale);
				ctx.fillStyle = color;
				// 右下主星
				ctx.fill(
					new Path2D(
						"M14.5 6.5 C15.2 11.2 17.8 13.8 22.5 14.5 C17.8 15.2 15.2 17.8 14.5 22.5 C13.8 17.8 11.2 15.2 6.5 14.5 C11.2 13.8 13.8 11.2 14.5 6.5 Z",
					),
				);
				// 左上小星
				ctx.fill(
					new Path2D(
						"M6.5 2.5 C7.0 5.2 8.3 6.5 11.0 7.0 C8.3 7.5 7.0 8.8 6.5 11.5 C6.0 8.8 4.7 7.5 2.0 7.0 C4.7 6.5 6.0 5.2 6.5 2.5 Z",
					),
				);
				ctx.restore();
			}}
		/>
	);
}

/** 彩虹光泽圆角按钮。 */
export function AskAiButton(props: {
	label?: string | (() => string);
	size?: AskAiButtonSize;
	tone?: RainbowTone;
	/** 是否包裹外层浅色圆角托座（默认开启，还原截屏轮廓）。 */
	cradle?: boolean;
	disabled?: boolean | (() => boolean);
	onPress?: () => void;
}) {
	const dims = ASK_AI_BUTTON_SIZES[props.size ?? "lg"];
	const tone = props.tone ?? "vivid";
	const withCradle = props.cradle ?? true;
	const off = () =>
		typeof props.disabled === "function" ? props.disabled() : !!props.disabled;
	const label = () =>
		typeof props.label === "function"
			? props.label()
			: (props.label ?? "Ask AI");

	const buttonStyle = (): ViewStyle => ({
		position: "relative",
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "center",
		gap: dims.gap,
		height: dims.height,
		paddingHorizontal: dims.px,
		borderRadius: 999,
		overflow: "hidden",
		backgroundColor: "#6c5ce7",
		backgroundImage: RAINBOW_GRADIENTS[tone],
		boxShadow:
			"0 8px 18px -4px rgba(108,92,231,0.38), 0 2px 6px 0 rgba(0,0,0,0.16), inset 0 1.5px 2px 0 rgba(255,255,255,0.72), inset 0 -8px 16px 0 rgba(255,255,255,0.34), inset 0 0 10px 0 rgba(0,0,0,0.12)",
		opacity: off() ? 0.5 : 1,
		...MOTION_FEEDBACK,
	});

	const core = (
		<Button
			onPress={() => {
				if (!off()) props.onPress?.();
			}}
			accessibilityLabel={label()}
			style={buttonStyle()}
			hoverStyle={
				off()
					? {}
					: {
							transform: [{ scale: 1.02 }],
							boxShadow:
								"0 10px 22px -4px rgba(108,92,231,0.46), 0 4px 10px 0 rgba(0,0,0,0.18), inset 0 1.5px 2px 0 rgba(255,255,255,0.82), inset 0 -8px 16px 0 rgba(255,255,255,0.4), inset 0 0 10px 0 rgba(0,0,0,0.1)",
						}
			}
			activeStyle={
				off()
					? {}
					: {
							transform: [{ scale: 0.96 }],
							boxShadow:
								"0 4px 10px -2px rgba(108,92,231,0.32), 0 1px 3px 0 rgba(0,0,0,0.16), inset 0 1px 2px 0 rgba(255,255,255,0.6), inset 0 -6px 12px 0 rgba(255,255,255,0.28), inset 0 0 12px 0 rgba(0,0,0,0.18)",
						}
			}
			focusStyle={
				off()
					? {}
					: {
							boxShadow: `0 8px 18px -4px rgba(108,92,231,0.38), ${FOCUS_RING}`,
						}
			}
		>
			{/* 顶部光泽高光层 */}
			<View
				style={{
					position: "absolute",
					top: 0,
					right: 0,
					bottom: 0,
					left: 0,
					borderRadius: 999,
					backgroundImage:
						"linear-gradient(180deg, rgba(255,255,255,0.46) 0%, rgba(255,255,255,0.12) 42%, rgba(255,255,255,0) 68%)",
					mixBlendMode: "plus-lighter",
					pointerEvents: "none",
				}}
			/>
			{/* 内壁柔光轮廓 */}
			<View
				style={{
					position: "absolute",
					top: 0,
					right: 0,
					bottom: 0,
					left: 0,
					borderRadius: 999,
					boxShadow:
						"inset 0 -2px 12px 2px rgba(255,255,255,0.35), inset 0 1px 1.5px 0 rgba(255,255,255,0.75)",
					mixBlendMode: "plus-lighter",
					pointerEvents: "none",
				}}
			/>
			<SparklePairIcon size={dims.iconSize} color="#ffffff" />
			<Text
				style={{
					fontSize: dims.fontSize,
					fontWeight: "700",
					letterSpacing: -0.3,
					color: "#ffffff",
				}}
			>
				{label()}
			</Text>
		</Button>
	);

	if (!withCradle) return core;

	return (
		<View
			style={{
				alignSelf: "flex-start",
				padding: dims.pad,
				borderRadius: 999,
				backgroundColor: T.surface,
				borderWidth: 1,
				borderColor: "rgba(0,0,0,0.06)",
				boxShadow:
					"0 4px 14px -2px rgba(0,0,0,0.08), 0 1px 3px 0 rgba(0,0,0,0.05)",
			}}
		>
			{core}
		</View>
	);
}

/** 画廊演示页。 */
export function AskAiButtonDemo() {
	const count = signal(0);
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="默认（彩虹光泽）">
				<View style={{ gap: space.x3, alignItems: "flex-start" }}>
					<AskAiButton
						label="Ask AI"
						size="lg"
						onPress={() => count.update((n) => n + 1)}
					/>
					<If when={count() > 0}>
						<Text style={{ fontSize: text.xs.size, color: T.muted }}>
							{`已触发 ${count()} 次`}
						</Text>
					</If>
				</View>
			</DemoBlock>
			<DemoBlock title="尺寸">
				<View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: space.x4 }}>
					<AskAiButton label="Ask AI" size="sm" />
					<AskAiButton label="Ask AI" size="md" />
					<AskAiButton label="Ask AI" size="lg" />
				</View>
			</DemoBlock>
			<DemoBlock title="彩虹色阶">
				<View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: space.x4 }}>
					<AskAiButton label="Vivid" size="md" tone="vivid" />
					<AskAiButton label="Pastel" size="md" tone="pastel" />
					<AskAiButton label="Aurora" size="md" tone="aurora" />
				</View>
			</DemoBlock>
			<DemoBlock title="无外框 / 禁用">
				<View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: space.x4 }}>
					<AskAiButton label="Ask AI" size="md" cradle={false} />
					<AskAiButton label="Ask AI" size="md" disabled />
				</View>
			</DemoBlock>
		</View>
	);
}
