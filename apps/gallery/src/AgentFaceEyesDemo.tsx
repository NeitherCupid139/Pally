// Live AgentFaceEyes demo in Gallery: 2×5 circular face expression showcase
// + interactive live stage with controls for expression, state, gaze, blink,
// squint, spacing, scale, ink color, face surface, and animation toggle.

import { Text, View, signal } from "nsh";
import {
	AGENT_FACE_EXPRESSIONS,
	AGENT_FACE_EXPRESSION_LABELS,
	AGENT_FACE_INK,
	AGENT_FACE_STATES,
	AGENT_FACE_STATE_LABELS,
	AGENT_FACE_SURFACE,
	AgentFaceEyes,
	expressionForState,
	type AgentFaceExpression,
	type AgentFaceState,
} from "../../../shared/components/src/kit/agent-face-eyes";
import { color, space, text } from "../../../shared/components/src/kit/tokens";

const SPACING_PRESETS = [20, 23, 25, 28, 31] as const;
const SCALE_PRESETS = [0.8, 0.9, 1.0, 1.1, 1.2] as const;

const GAZE_PRESETS: readonly { label: string; value: { x: number; y: number } | null }[] = [
	{ label: "自动", value: null },
	{ label: "居中", value: { x: 0, y: 0 } },
	{ label: "左", value: { x: -1, y: 0 } },
	{ label: "右", value: { x: 1, y: 0 } },
	{ label: "上", value: { x: 0, y: -1 } },
	{ label: "下", value: { x: 0, y: 1 } },
	{ label: "右上", value: { x: 0.75, y: -0.75 } },
	{ label: "左下", value: { x: -0.75, y: 0.75 } },
];

const LEVEL_PRESETS: readonly { label: string; value: number | undefined }[] = [
	{ label: "自动", value: undefined },
	{ label: "0%", value: 0 },
	{ label: "35%", value: 0.35 },
	{ label: "70%", value: 0.7 },
	{ label: "100%", value: 1 },
];

const INK_SWATCHES = [
	{ label: "墨黑（默认）", value: AGENT_FACE_INK },
	{ label: "暖棕", value: "#3B2417" },
	{ label: "深海蓝", value: "#1D3557" },
	{ label: "松绿", value: "#14532D" },
	{ label: "靛紫", value: "#4C1D95" },
	{ label: "砖红", value: "#9A3412" },
] as const;

const FACE_SURFACE_PRESETS = [
	{ label: "浅灰（默认）", bg: AGENT_FACE_SURFACE },
	{ label: "暖米", bg: "#F4EFE6" },
	{ label: "雾蓝", bg: "#E8F1FC" },
	{ label: "薄荷", bg: "#E7F5EE" },
	{ label: "蜜桃", bg: "#FDECE6" },
	{ label: "深墨", bg: "#26272B" },
] as const;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function AgentFaceEyesDemo() {
	const expression = signal<AgentFaceExpression>("neutral");
	const activeState = signal<AgentFaceState | null>(null);
	const animated = signal(true);
	const spacing = signal<number>(25);
	const scale = signal<number>(1.0);
	const gazeIdx = signal<number>(0);
	const blinkIdx = signal<number>(0);
	const squintIdx = signal<number>(0);
	const ink = signal<string>(AGENT_FACE_INK);
	const faceColor = signal<string>(AGENT_FACE_SURFACE);

	const activeGaze = () => GAZE_PRESETS[gazeIdx()]!.value;
	const activeBlink = () => LEVEL_PRESETS[blinkIdx()]!.value;
	const activeSquint = () => LEVEL_PRESETS[squintIdx()]!.value;

	const selectExpression = (expr: AgentFaceExpression) => {
		activeState.set(null);
		expression.set(expr);
	};

	const selectState = (st: AgentFaceState) => {
		activeState.set(st);
		expression.set(expressionForState(st, "neutral"));
	};

	const resetAll = () => {
		expression.set("neutral");
		activeState.set(null);
		animated.set(true);
		spacing.set(25);
		scale.set(1.0);
		gazeIdx.set(0);
		blinkIdx.set(0);
		squintIdx.set(0);
		ink.set(AGENT_FACE_INK);
		faceColor.set(AGENT_FACE_SURFACE);
	};

	const pill = (label: string, active: boolean, onPress: () => void) => (
		<View
			role="button"
			accessibilityLabel={label}
			onPress={onPress}
			style={{
				paddingTop: 6,
				paddingBottom: 6,
				paddingLeft: 12,
				paddingRight: 12,
				borderRadius: 999,
				backgroundColor: active ? color.primary : color.secondary,
				cursor: "pointer",
			}}
		>
			<Text
				style={{
					fontSize: 12,
					fontWeight: active ? "600" : "500",
					color: active ? color.primaryForeground : color.secondaryForeground,
				}}
			>
				{label}
			</Text>
		</View>
	);

	const sectionLabel = (label: string) => (
		<Text
			style={{
				fontSize: text.xs.size,
				fontWeight: "600",
				color: color.mutedForeground,
				letterSpacing: 0.6,
			}}
		>
			{label}
		</Text>
	);

	const firstRow = AGENT_FACE_EXPRESSIONS.slice(0, 5);
	const secondRow = AGENT_FACE_EXPRESSIONS.slice(5, 10);

	const renderFaceTile = (expr: AgentFaceExpression) => {
		const selected = () => expression() === expr;
		const tileFaceColor = () =>
			selected() && faceColor() === AGENT_FACE_SURFACE ? "#E8E8E8" : faceColor();
		return (
			<View
				role="button"
				accessibilityLabel={AGENT_FACE_EXPRESSION_LABELS[expr]}
				onPress={() => selectExpression(expr)}
				style={{ alignItems: "center", gap: 6, cursor: "pointer" }}
			>
				<View
					style={{
						width: 96,
						height: 96,
						borderRadius: 22,
						backgroundColor: selected() ? "#F5F5F5" : "transparent",
						alignItems: "center",
						justifyContent: "center",
					}}
				>
					<AgentFaceEyes
						size={76}
						expression={expr}
						animated={false}
						spacing={spacing()}
						scale={scale()}
						ink={ink()}
						faceColor={tileFaceColor()}
					/>
				</View>
				<Text
					style={{
						fontSize: 11,
						fontWeight: selected() ? "600" : "500",
						color: selected() ? color.foreground : color.mutedForeground,
					}}
				>
					{AGENT_FACE_EXPRESSION_LABELS[expr]}
				</Text>
			</View>
		);
	};

	return (
		<View style={{ gap: space.x6 }}>
			{/* 10 款表情总览（2×5 网格） */}
			<View
				style={{
					gap: 14,
					padding: 24,
					borderRadius: 24,
					backgroundColor: color.card,
					borderWidth: 1,
					borderColor: color.border,
				}}
			>
				<View style={{ flexDirection: "row", flexWrap: "wrap", gap: 14 }}>
					{firstRow.map(renderFaceTile)}
				</View>
				<View style={{ flexDirection: "row", flexWrap: "wrap", gap: 14 }}>
					{secondRow.map(renderFaceTile)}
				</View>
			</View>

			{/* 主舞台：动态预览 + 参数调节 */}
			<View
				style={{
					flexDirection: "row",
					flexWrap: "wrap",
					gap: space.x6,
					alignItems: "flex-start",
					padding: 24,
					borderRadius: 24,
					backgroundColor: color.card,
					borderWidth: 1,
					borderColor: color.border,
				}}
			>
				<View style={{ alignItems: "center", gap: 10 }}>
					<View
						style={{
							width: 240,
							height: 240,
							borderRadius: 36,
							backgroundColor: "#F6F6F6",
							alignItems: "center",
							justifyContent: "center",
						}}
					>
						<AgentFaceEyes
							size={188}
							expression={expression()}
							state={activeState() ?? undefined}
							animated={animated()}
							spacing={spacing()}
							scale={scale()}
							ink={ink()}
							faceColor={faceColor()}
							lookAt={activeGaze()}
							blink={activeBlink()}
							squint={activeSquint()}
						/>
					</View>
					<Text style={{ fontSize: 13, fontWeight: "600", color: color.foreground }}>
						{activeState()
							? `${AGENT_FACE_EXPRESSION_LABELS[expression()]} · ${AGENT_FACE_STATE_LABELS[activeState()!]}`
							: AGENT_FACE_EXPRESSION_LABELS[expression()]}
					</Text>
					<Text style={{ fontSize: 11, color: color.mutedForeground }}>
						{`spacing ${spacing()} · scale ${scale().toFixed(1)} · ink ${ink()}`}
					</Text>
				</View>

				<View style={{ flex: 1, minWidth: 280, gap: 14 }}>
					<View style={{ gap: 8 }}>
						{sectionLabel("表情（expression）")}
						<View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
							{AGENT_FACE_EXPRESSIONS.map((expr) =>
								pill(AGENT_FACE_EXPRESSION_LABELS[expr], expression() === expr, () =>
									selectExpression(expr),
								),
							)}
						</View>
					</View>

					<View style={{ gap: 8 }}>
						{sectionLabel("状态映射（state）与播放")}
						<View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
							{AGENT_FACE_STATES.map((st) =>
								pill(AGENT_FACE_STATE_LABELS[st], activeState() === st, () => selectState(st)),
							)}
							{pill("动态开启", animated(), () => animated.set(true))}
							{pill("静止", !animated(), () => animated.set(false))}
						</View>
					</View>

					<View style={{ gap: 8 }}>
						{sectionLabel(`眼距（spacing：${spacing()}）`)}
						<View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
							{pill("−", false, () => spacing.set(clamp(spacing() - 1, 16, 36)))}
							{SPACING_PRESETS.map((v) =>
								pill(v === 25 ? "25（默认）" : String(v), spacing() === v, () => spacing.set(v)),
							)}
							{pill("+", false, () => spacing.set(clamp(spacing() + 1, 16, 36)))}
						</View>
					</View>

					<View style={{ gap: 8 }}>
						{sectionLabel(`五官缩放（scale：${scale().toFixed(1)}）`)}
						<View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
							{pill("−", false, () =>
								scale.set(Math.round(clamp(scale() - 0.1, 0.6, 1.35) * 10) / 10),
							)}
							{SCALE_PRESETS.map((v) =>
								pill(v === 1.0 ? "1.0（默认）" : v.toFixed(1), Math.abs(scale() - v) < 0.01, () =>
									scale.set(v),
								),
							)}
							{pill("+", false, () =>
								scale.set(Math.round(clamp(scale() + 0.1, 0.6, 1.35) * 10) / 10),
							)}
						</View>
					</View>

					<View style={{ gap: 8 }}>
						{sectionLabel("视线方向（lookAt）")}
						<View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
							{GAZE_PRESETS.map((g, i) => pill(g.label, gazeIdx() === i, () => gazeIdx.set(i)))}
						</View>
					</View>

					<View style={{ gap: 8 }}>
						{sectionLabel("眨眼闭合（blink）")}
						<View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
							{LEVEL_PRESETS.map((lv, i) =>
								pill(lv.label, blinkIdx() === i, () => blinkIdx.set(i)),
							)}
						</View>
					</View>

					<View style={{ gap: 8 }}>
						{sectionLabel("眯眼（squint）")}
						<View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
							{LEVEL_PRESETS.map((lv, i) =>
								pill(lv.label, squintIdx() === i, () => squintIdx.set(i)),
							)}
						</View>
					</View>

					<View style={{ gap: 8 }}>
						{sectionLabel("墨色（ink）与脸盘底色（faceColor）")}
						<View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, alignItems: "center" }}>
							{INK_SWATCHES.map((sw) => {
								const active = () => ink() === sw.value;
								return (
									<View
										role="button"
										accessibilityLabel={sw.label}
										onPress={() => ink.set(sw.value)}
										style={{
											width: 24,
											height: 24,
											borderRadius: 999,
											backgroundColor: sw.value,
											cursor: "pointer",
											boxShadow: active()
												? `0 0 0 2px #fff, 0 0 0 3.5px ${color.primary}`
												: "inset 0 0 0 1px rgba(0,0,0,0.18)",
										}}
									/>
								);
							})}
							<View style={{ width: 8 }} />
							{FACE_SURFACE_PRESETS.map((sf) =>
								pill(sf.label, faceColor() === sf.bg, () => faceColor.set(sf.bg)),
							)}
							{pill("重置默认", false, resetAll)}
						</View>
					</View>
				</View>
			</View>
		</View>
	);
}
