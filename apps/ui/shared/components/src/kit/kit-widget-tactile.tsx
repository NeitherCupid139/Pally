// 器物感小组件（Tactile Object Widgets）：
// 遵循 tactile-object-widgets 设计语言 —— 一卡一材质、零流水线顶栏噪音、精密 Canvas 几何与微交互。
// - NoiseCard:    工业安全琥珀色微颗粒材质 + 32-80 范围读数 + 47.8 dB 超大字阶 + 弧形模拟刻度尺与三角指针
// - DecisionCard: 深黑硬件边框 + 弧形荧光绿 3D 滚筒视窗（Yes / No / Maybe 景深虚化）+ 高对比白胶囊 spin 按钮

import { Canvas, Text, View, signal, type JSX } from "nsgo";
import { WIDGET_NUM, WIDGET_SIZE, type WidgetSize } from "./kit-widget";

// ============================================================================
// 共享器物感 Canvas 工具：微颗粒质感 & 圆角矩形路径
// ============================================================================

/** 确定性伪随机微颗粒噪点（避免重绘闪烁，呈现阳极氧化/工业哑光漆面质感）。 */
export function drawMatteGrain(
	ctx: Parameters<NonNullable<Parameters<typeof Canvas>[0]["draw"]>>[0],
	w: number,
	h: number,
	count = 360,
	darkAlpha = 0.045,
	lightAlpha = 0.03,
) {
	let seed = 1337;
	const next = () => {
		seed = (seed * 16807) % 2147483647;
		return (seed - 1) / 2147483646;
	};
	for (let i = 0; i < count; i++) {
		const x = next() * w;
		const y = next() * h;
		const r = 0.55 + next() * 1.15;
		const isLight = next() > 0.55;
		ctx.fillStyle = isLight
			? `rgba(255,255,255,${lightAlpha})`
			: `rgba(18,12,4,${darkAlpha})`;
		ctx.beginPath();
		ctx.arc(x, y, r, 0, Math.PI * 2);
		ctx.fill();
	}
}

// ============================================================================
// 1. NoiseCard (4×4 工业安全琥珀色分贝计 · 8×4 分贝计 + 实时频谱与安全阈值)
// ============================================================================

interface NoiseSample {
	db: number;
	range: string;
	env: string;
	status: string;
	bars: readonly number[];
}

const NOISE_SAMPLES: readonly NoiseSample[] = [
	{
		db: 47.8,
		range: "32-80",
		env: "Quiet Studio",
		status: "OK · Safe Exposure",
		bars: [0.24, 0.36, 0.42, 0.54, 0.48, 0.38, 0.45, 0.52, 0.40, 0.33, 0.46, 0.30],
	},
	{
		db: 62.4,
		range: "40-85",
		env: "Coffee Shop",
		status: "Moderate · Ambient",
		bars: [0.46, 0.58, 0.68, 0.62, 0.74, 0.66, 0.58, 0.70, 0.64, 0.52, 0.60, 0.48],
	},
	{
		db: 34.2,
		range: "28-60",
		env: "Late Night Room",
		status: "Whisper Quiet",
		bars: [0.14, 0.18, 0.22, 0.16, 0.24, 0.20, 0.15, 0.22, 0.18, 0.14, 0.20, 0.16],
	},
	{
		db: 78.5,
		range: "55-96",
		env: "City Avenue",
		status: "Loud · Limit Exposure",
		bars: [0.72, 0.84, 0.78, 0.90, 0.86, 0.76, 0.88, 0.92, 0.80, 0.74, 0.84, 0.70],
	},
];

function drawNoiseGauge(
	ctx: Parameters<NonNullable<Parameters<typeof Canvas>[0]["draw"]>>[0],
	w: number,
	h: number,
	db: number,
) {
	ctx.clearRect(0, 0, w, h);
	const cx = w / 2;
	// 圆心在画布下方，形成大半径微弧刻度尺（与参考图一致）
	const R = 175;
	const cy = h + 128;

	// 归一化 db (30..90) -> 指针偏移角度（弧度）
	const norm = Math.max(0, Math.min(1, (db - 30) / 60));
	const totalTicks = 21;
	const spread = 0.62; // 左右总跨角（弧度）

	for (let i = 0; i < totalTicks; i++) {
		const t = i / (totalTicks - 1);
		// 刻度随读数微微平滑偏移，中心对齐读数位置
		const offset = (t - 0.5) * spread * 2 - (norm - 0.3) * 0.18;
		const angle = -Math.PI / 2 + offset;
		const isMajor = i % 5 === 0;
		const isCenter = Math.abs(offset) < 0.04;

		const outerR = R;
		const innerR = isCenter ? R - 20 : isMajor ? R - 18 : R - 12;

		const alpha = Math.max(0.18, 1 - Math.abs(offset) * 1.35);
		ctx.strokeStyle = isCenter || isMajor
			? `rgba(18, 13, 6, ${Math.min(0.95, alpha + 0.15)})`
			: `rgba(18, 13, 6, ${alpha * 0.42})`;
		ctx.lineWidth = isCenter ? 2.6 : isMajor ? 2.0 : 1.2;
		ctx.lineCap = "round";

		ctx.beginPath();
		ctx.moveTo(cx + Math.cos(angle) * innerR, cy + Math.sin(angle) * innerR);
		ctx.lineTo(cx + Math.cos(angle) * outerR, cy + Math.sin(angle) * outerR);
		ctx.stroke();
	}

	// 底部厚重等腰三角形物理指针（▲）
	const tipY = h - 42;
	const baseY = h - 14;
	const halfW = 16;
	ctx.fillStyle = "#1D160B";
	ctx.beginPath();
	ctx.moveTo(cx, tipY);
	ctx.lineTo(cx + halfW, baseY);
	ctx.lineTo(cx - halfW, baseY);
	ctx.closePath();
	ctx.fill();
}

export function NoiseCard(props: { size?: WidgetSize; testID?: string } = {}): JSX.Element {
	const size = props.size ?? "small";
	const idx = signal(0);
	const sample = () => NOISE_SAMPLES[idx()]!;
	const dim = WIDGET_SIZE[size];

	const amberSurface = (
		<Canvas
			style={{ position: "absolute", left: 0, top: 0, width: dim.width, height: dim.height }}
			draw={(ctx) => {
				const g = ctx.createLinearGradient(0, 0, dim.width * 0.35, dim.height);
				g.addColorStop(0, "#FFA514");
				g.addColorStop(0.55, "#F99A08");
				g.addColorStop(1, "#EC8904");
				ctx.fillStyle = g;
				ctx.fillRect(0, 0, dim.width, dim.height);

				drawMatteGrain(ctx, dim.width, dim.height, size === "medium" ? 640 : 380, 0.048, 0.032);
			}}
		/>
	);

	const faceplate = (width: number) => (
		<View
			style={{
				width,
				height: 300,
				paddingTop: 26,
				paddingBottom: 10,
				alignItems: "center",
				justifyContent: "space-between",
			}}
		>
			<Text
				style={{
					fontSize: 16,
					lineHeight: 20,
					fontWeight: "500",
					letterSpacing: 0.6,
					color: "rgba(24,16,6,0.52)",
					fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
					...WIDGET_NUM,
				}}
			>
				{sample().range}
			</Text>

			<View style={{ flexDirection: "row", alignItems: "baseline", gap: 4 }}>
				<Text
					style={{
						fontSize: 64,
						lineHeight: 68,
						fontWeight: "800",
						letterSpacing: -2.4,
						color: "#0C0A08",
						...WIDGET_NUM,
					}}
				>
					{sample().db.toFixed(1)}
				</Text>
				<Text
					style={{
						fontSize: 22,
						lineHeight: 26,
						fontWeight: "600",
						color: "rgba(12,10,8,0.72)",
					}}
				>
					dB
				</Text>
			</View>

			<Canvas
				style={{ width: width - 16, height: 104 }}
				draw={(ctx) => drawNoiseGauge(ctx, width - 16, 104, sample().db)}
			/>
		</View>
	);

	const shellStyle = {
		width: dim.width,
		height: dim.height,
		borderRadius: 34,
		backgroundColor: "#F99A08",
		overflow: "hidden" as const,
		boxShadow:
			"inset 0 1px 0 rgba(255,232,185,0.55), 0 0 0 1px rgba(120,68,0,0.14), 0 18px 40px -12px rgba(245,154,8,0.36), 0 4px 10px -2px rgba(0,0,0,0.14)",
		cursor: "pointer" as const,
	};

	if (size === "medium") {
		return (
			<View
				testID={props.testID ?? "noise-card"}
				role="button"
				accessibilityLabel="环境噪音分贝计，点击切换采样环境"
				onPress={() => idx.set((idx() + 1) % NOISE_SAMPLES.length)}
				style={{ ...shellStyle, flexDirection: "row" }}
			>
				{amberSurface}
				{faceplate(300)}
				<View
					style={{
						width: 1,
						marginVertical: 28,
						backgroundColor: "rgba(20,14,6,0.12)",
					}}
				/>
				<View style={{ flex: 1, padding: 26, justifyContent: "space-between" }}>
					<View style={{ gap: 4 }}>
						<Text
							style={{
								fontSize: 11,
								fontWeight: "700",
								letterSpacing: 1.2,
								color: "rgba(20,14,6,0.52)",
								fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
							}}
						>
							ACOUSTIC LEVEL
						</Text>
						<Text style={{ fontSize: 22, lineHeight: 26, fontWeight: "700", color: "#0C0A08" }}>
							{sample().env}
						</Text>
						<Text style={{ fontSize: 13, fontWeight: "600", color: "rgba(12,10,8,0.68)" }}>
							{sample().status}
						</Text>
					</View>

					<View style={{ height: 92, flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: 6 }}>
						{sample().bars.map((v, i) => (
							<View
								style={{
									flex: 1,
									height: Math.max(12, Math.round(v * 86)),
									borderRadius: 4,
									backgroundColor: i === 7 ? "#140F08" : "rgba(20,14,6,0.24)",
								}}
							/>
						))}
					</View>

					<View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
						<Text
							style={{
								fontSize: 11.5,
								fontWeight: "600",
								color: "rgba(20,14,6,0.58)",
								fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
							}}
						>
							TAP TO SAMPLE
						</Text>
						<Text
							style={{
								fontSize: 12,
								fontWeight: "700",
								color: "#0C0A08",
								...WIDGET_NUM,
							}}
						>
							{`${idx() + 1} / ${NOISE_SAMPLES.length}`}
						</Text>
					</View>
				</View>
			</View>
		);
	}

	return (
		<View
			testID={props.testID ?? "noise-card"}
			role="button"
			accessibilityLabel="环境噪音分贝计，点击切换采样环境"
			onPress={() => idx.set((idx() + 1) % NOISE_SAMPLES.length)}
			style={shellStyle}
		>
			{amberSurface}
			{faceplate(300)}
		</View>
	);
}

// ============================================================================
// 2. DecisionCard (4×4 荧光绿弧形视窗转盘 · 8×4 转盘 + 预设组与历史记录)
// ============================================================================

interface DecisionPreset {
	name: string;
	options: readonly [string, string, string];
}

const DECISION_PRESETS: readonly DecisionPreset[] = [
	{ name: "Classic", options: ["Yes", "Maybe", "No"] },
	{ name: "Launch", options: ["Ship", "Wait", "Cut"] },
	{ name: "Break", options: ["Coffee", "Tea", "Walk"] },
];

function drawSpinnerWindow(
	ctx: Parameters<NonNullable<Parameters<typeof Canvas>[0]["draw"]>>[0],
	w: number,
	h: number,
	options: readonly [string, string, string],
	activeIdx: number,
	spinOffset: number,
) {
	ctx.clearRect(0, 0, w, h);

	// 黑色硬件机身底色
	ctx.fillStyle = "#060608";
	ctx.fillRect(0, 0, w, h);

	const inset = 10;
	const innerW = w - inset * 2;
	const innerH = h - inset * 2;
	const r = 26;

	// 裁剪在硬件内边框内
	ctx.save();
	ctx.beginPath();
	ctx.roundRect(inset, inset, innerW, innerH, r);
	ctx.clip();

	// 顶部荧光绿弧形滚筒视窗（底部为平滑下凸弧线，模拟实体圆窗）
	const arcEdgeY = h * 0.56;
	const arcMidY = h * 0.68;

	const greenGrad = ctx.createLinearGradient(0, inset, 0, arcMidY);
	greenGrad.addColorStop(0, "#23D633");
	greenGrad.addColorStop(0.5, "#2BE03B");
	greenGrad.addColorStop(1, "#1ECA2D");

	ctx.fillStyle = greenGrad;
	ctx.beginPath();
	ctx.moveTo(inset, inset);
	ctx.lineTo(w - inset, inset);
	ctx.lineTo(w - inset, arcEdgeY);
	ctx.quadraticCurveTo(w / 2, arcMidY + 26, inset, arcEdgeY);
	ctx.closePath();
	ctx.fill();

	// 视窗顶部与边缘微暗角（营造玻璃罩下的弧面立体感）
	const topShade = ctx.createLinearGradient(0, inset, 0, inset + 36);
	topShade.addColorStop(0, "rgba(0, 38, 6, 0.24)");
	topShade.addColorStop(1, "rgba(0, 38, 6, 0)");
	ctx.fillStyle = topShade;
	ctx.fillRect(inset, inset, innerW, 40);

	// 滚筒文字（左/中/右三项沿弧面排布，两侧旋转缩放并叠加多层软虚化）
	const cx = w / 2;
	const cy = h * 0.37;
	const len = options.length;
	const leftWord = options[(activeIdx + len - 1) % len]!;
	const centerWord = options[activeIdx % len]!;
	const rightWord = options[(activeIdx + 1) % len]!;

	const drawBlurredTiltedText = (
		label: string,
		x: number,
		y: number,
		rot: number,
		fontSize: number,
		baseAlpha: number,
	) => {
		ctx.save();
		ctx.translate(x, y);
		ctx.rotate(rot);
		ctx.textAlign = "center";
		ctx.textBaseline = "middle";
		ctx.font = `700 ${fontSize}px -apple-system, BlinkMacSystemFont, sans-serif`;

		// 多层微小偏移叠印，在任意 Canvas 宿主下稳定模拟光学景深虚化
		const offsets: [number, number, number][] = [
			[-2.2, 0, 0.16],
			[2.2, 0, 0.16],
			[0, -1.8, 0.14],
			[0, 1.8, 0.14],
			[0, 0, baseAlpha],
		];
		for (const [ox, oy, a] of offsets) {
			ctx.fillStyle = `rgba(255, 255, 255, ${a})`;
			ctx.fillText(label, ox, oy);
		}
		ctx.restore();
	};

	// 左侧退远词（如 "No"）
	drawBlurredTiltedText(leftWord, cx - 108 + spinOffset * 18, cy - 8, 0.30, 42, 0.44);
	// 右侧退远词（如 "Maybe"）
	drawBlurredTiltedText(rightWord, cx + 114 + spinOffset * 18, cy - 8, -0.30, 42, 0.44);

	// 中央锐利主角词（如 "Yes"）
	ctx.save();
	ctx.translate(cx + spinOffset * 28, cy + 4);
	ctx.textAlign = "center";
	ctx.textBaseline = "middle";
	ctx.font = "700 54px -apple-system, BlinkMacSystemFont, sans-serif";
	ctx.fillStyle = "rgba(0, 48, 8, 0.14)";
	ctx.fillText(centerWord, 0, 2);
	ctx.fillStyle = "#FFFFFF";
	ctx.fillText(centerWord, 0, 0);
	ctx.restore();

	// 弧形下沿高光与暗边
	ctx.strokeStyle = "rgba(0, 0, 0, 0.35)";
	ctx.lineWidth = 3;
	ctx.beginPath();
	ctx.moveTo(inset, arcEdgeY);
	ctx.quadraticCurveTo(w / 2, arcMidY + 26, w - inset, arcEdgeY);
	ctx.stroke();

	ctx.restore();

	// 外圈厚重哑光黑边框高光
	ctx.strokeStyle = "rgba(255,255,255,0.10)";
	ctx.lineWidth = 1.5;
	ctx.beginPath();
	ctx.roundRect(1, 1, w - 2, h - 2, 33);
	ctx.stroke();
}

export function DecisionCard(props: { size?: WidgetSize; testID?: string } = {}): JSX.Element {
	const size = props.size ?? "small";
	const presetIdx = signal(0);
	const activeIdx = signal(0);
	const spinOffset = signal(0);
	const spinning = signal(false);
	const history = signal<string[]>(["Yes", "No", "Yes"]);

	const preset = () => DECISION_PRESETS[presetIdx()]!;

	const triggerSpin = () => {
		if (spinning()) return;
		spinning.set(true);
		let steps = 0;
		const totalSteps = 7 + (Date.now() % 4);
		const timer = setInterval(() => {
			steps += 1;
			activeIdx.set((activeIdx() + 1) % 3);
			spinOffset.set(steps % 2 === 0 ? 0.35 : -0.35);
			if (steps >= totalSteps) {
				clearInterval(timer);
				spinOffset.set(0);
				spinning.set(false);
				const landed = preset().options[activeIdx() % 3]!;
				history.set([landed, ...history().slice(0, 3)]);
			}
		}, 75);
	};

	const drumPane = (
		<View style={{ width: 300, height: 300, position: "relative" }}>
			<Canvas
				style={{ position: "absolute", left: 0, top: 0, width: 300, height: 300 }}
				draw={(ctx) =>
					drawSpinnerWindow(ctx, 300, 300, preset().options, activeIdx(), spinOffset())
				}
			/>

			<View
				style={{
					position: "absolute",
					left: 0,
					right: 0,
					bottom: 28,
					alignItems: "center",
				}}
			>
				<View
					role="button"
					accessibilityLabel="转动决策转盘"
					onPress={triggerSpin}
					style={{
						height: 50,
						paddingHorizontal: 28,
						borderRadius: 999,
						backgroundColor: "#F5F5F7",
						flexDirection: "row",
						alignItems: "center",
						justifyContent: "center",
						gap: 8,
						boxShadow: "0 6px 18px rgba(0,0,0,0.45), inset 0 1px 0 #FFFFFF",
						cursor: "pointer",
					}}
				>
					<Canvas
						style={{ width: 20, height: 20 }}
						draw={(ctx) => {
							ctx.clearRect(0, 0, 20, 20);
							ctx.strokeStyle = "#0A0A0C";
							ctx.lineWidth = 2.4;
							ctx.lineCap = "round";
							ctx.lineJoin = "round";
							ctx.beginPath();
							ctx.arc(10, 10, 6.5, -Math.PI * 0.85, -Math.PI * 0.12);
							ctx.stroke();
							ctx.beginPath();
							ctx.moveTo(15.2, 4.2);
							ctx.lineTo(16.4, 7.6);
							ctx.lineTo(13.0, 7.4);
							ctx.stroke();
							ctx.beginPath();
							ctx.arc(10, 10, 6.5, Math.PI * 0.15, Math.PI * 0.88);
							ctx.stroke();
							ctx.beginPath();
							ctx.moveTo(4.8, 15.8);
							ctx.lineTo(3.6, 12.4);
							ctx.lineTo(7.0, 12.6);
							ctx.stroke();
						}}
					/>
					<Text
						style={{
							fontSize: 22,
							lineHeight: 26,
							fontWeight: "700",
							letterSpacing: -0.4,
							color: "#0A0A0C",
						}}
					>
						spin
					</Text>
				</View>
			</View>
		</View>
	);

	const shellStyle = {
		width: WIDGET_SIZE[size].width,
		height: WIDGET_SIZE[size].height,
		borderRadius: 34,
		backgroundColor: "#0B0B0D",
		overflow: "hidden" as const,
		boxShadow:
			"inset 0 1px 0 rgba(255,255,255,0.10), 0 0 0 1px rgba(255,255,255,0.06), 0 22px 48px -12px rgba(0,0,0,0.62)",
	};

	if (size === "medium") {
		return (
			<View testID={props.testID ?? "decision-card"} style={{ ...shellStyle, flexDirection: "row" }}>
				{drumPane}
				<View
					style={{
						width: 1,
						marginVertical: 26,
						backgroundColor: "rgba(255,255,255,0.08)",
					}}
				/>
				<View style={{ flex: 1, padding: 26, justifyContent: "space-between" }}>
					<View style={{ gap: 10 }}>
						<Text
							style={{
								fontSize: 11,
								fontWeight: "700",
								letterSpacing: 1.2,
								color: "rgba(255,255,255,0.42)",
								fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
							}}
						>
							DRUM PRESET
						</Text>
						<View style={{ flexDirection: "row", gap: 8 }}>
							{DECISION_PRESETS.map((p, i) => {
								const sel = () => presetIdx() === i;
								return (
									<View
										role="button"
										accessibilityLabel={`预设 ${p.name}`}
										onPress={() => {
											presetIdx.set(i);
											activeIdx.set(0);
										}}
										style={{
											paddingHorizontal: 12,
											height: 30,
											borderRadius: 999,
											backgroundColor: sel() ? "#24D834" : "rgba(255,255,255,0.08)",
											alignItems: "center",
											justifyContent: "center",
											cursor: "pointer",
										}}
									>
										<Text
											style={{
												fontSize: 12,
												fontWeight: "700",
												color: sel() ? "#061908" : "rgba(255,255,255,0.72)",
											}}
										>
											{p.name}
										</Text>
									</View>
								);
							})}
						</View>
					</View>

					<View style={{ gap: 8 }}>
						<Text
							style={{
								fontSize: 11,
								fontWeight: "700",
								letterSpacing: 1.2,
								color: "rgba(255,255,255,0.42)",
								fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
							}}
						>
							RECENT SPINS
						</Text>
						<View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
							<Each of={history()} key={(item, i) => `${item}-${i}`}>
								{(item) => (
									<View
										style={{
											paddingHorizontal: 12,
											height: 28,
											borderRadius: 999,
											backgroundColor: "rgba(255,255,255,0.07)",
											borderWidth: 1,
											borderColor: "rgba(255,255,255,0.08)",
											alignItems: "center",
											justifyContent: "center",
										}}
									>
										<Text style={{ fontSize: 13, fontWeight: "600", color: "#F5F5F7" }}>
											{item()}
										</Text>
									</View>
								)}
							</Each>
						</View>
					</View>

					<View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
						<Text style={{ fontSize: 12, fontWeight: "500", color: "rgba(255,255,255,0.45)" }}>
							Active Result
						</Text>
						<Text style={{ fontSize: 16, fontWeight: "700", color: "#24D834" }}>
							{preset().options[activeIdx() % 3]}
						</Text>
					</View>
				</View>
			</View>
		);
	}

	return (
		<View testID={props.testID ?? "decision-card"} style={shellStyle}>
			{drumPane}
		</View>
	);
}
