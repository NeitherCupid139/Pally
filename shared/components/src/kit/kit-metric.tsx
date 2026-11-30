// MetricCard —— 纯白拟物精密读数与仪器原语卡（融合 GaugeCard / RingCard / DateCard / TimerCard）：
// 四种专业形态全部统一为 Pally 纯白拟物卡片（零黑底/粉紫背景），精密感来自 Canvas 刻度、仪表盘与单一主题点睛色：
//   - gauge：200° 分段弧尺 / 线性游标尺（BMI / AQI / 评分）
//   - ring：360° 甜甜圈 / 进度环（预算 / 营养 / 饮水）
//   - dial：纯白精密时计倒数表盘（Dieter Rams 风格 48 刻度环 + 巨字天数，重做 DateCard）
//   - timer：纯白精密分钟刻度滑杆 + 倒计时（重做 TimerCard）

import {
	Canvas,
	PanResponder,
	Text,
	View,
	colorScheme,
	effect,
	signal,
	type CanvasRenderingContext2D,
} from "nsgo";
import { Button } from "nsgo/base";
import { Icons } from "../Icons";
import { T } from "./kit";
import { AnimatedNumber } from "./kit-animated-number";
import { GaugeCard, type GaugeMetric, type GaugeSegment } from "./kit-gauge";
import { RingCard, type RingSlice } from "./kit-ring";
import { FOCUS_RING, MOTION_FEEDBACK } from "./motion";
import {
	WIDGET_NUM,
	isMediumWidget,
	widgetAlpha,
	widgetSurfaceStyle,
	widgetWellStyle,
	type WidgetSizeInput,
} from "./kit-widget";

export interface MetricCardProps {
	title: string;
	variant?: "gauge" | "ring" | "dial" | "timer";
	/** 主读数字符串（如 "42" / "94" / "¥9,210"）。 */
	valueText?: string;
	unit?: string;
	subtitle?: string;
	badgeText?: string;
	accent?: string;
	/** 0..1 归一化进度（gauge / dial 用）。 */
	position?: number;
	/** gauge 分段定义。 */
	segments?: GaugeSegment[];
	activeSegment?: number;
	metrics?: GaugeMetric[];
	/** ring 甜甜圈段定义。 */
	slices?: RingSlice[];
	total?: number;
	/** dial 形态：7 日周历标签与高亮下标（默认末位）。 */
	weekDays?: { label: string; day: string; active?: boolean }[];
	/** timer 形态：初始分钟数、最小/最大分钟数、预设档位。 */
	minutes?: number;
	minMinutes?: number;
	maxMinutes?: number;
	presets?: number[];
	note?: string;
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
	accessibilityLabel?: string;
}

/** 纯白精密 48 刻度环形时计表盘（Dieter Rams / Braun 风格）。 */
function drawPrecisionDial(
	cx: CanvasRenderingContext2D,
	size: number,
	fill: number,
	accent: string,
	dark: boolean,
) {
	cx.clearRect(0, 0, size, size);
	const half = size / 2;
	const rOuter = half - 6;
	const count = 48;
	const clamped = Math.min(1, Math.max(0.06, fill));
	const lit = Math.max(1, Math.round(clamped * count));
	const dimStroke = dark ? "rgba(255,255,255,0.14)" : "rgba(24,24,27,0.12)";

	for (let i = 0; i < count; i++) {
		const angle = -Math.PI / 2 + (i / count) * Math.PI * 2;
		const isMajor = i % 12 === 0;
		const len = isMajor ? 11 : i % 4 === 0 ? 8 : 5.5;
		const rIn = rOuter - len;
		const active = i < lit;
		cx.beginPath();
		cx.moveTo(half + Math.cos(angle) * rIn, half + Math.sin(angle) * rIn);
		cx.lineTo(half + Math.cos(angle) * rOuter, half + Math.sin(angle) * rOuter);
		cx.lineWidth = isMajor ? 2.2 : 1.5;
		cx.lineCap = "round";
		cx.strokeStyle = active ? accent : dimStroke;
		cx.stroke();
	}
}

/** Small 档底部 24 格纯白浅灰凹槽刻度进度条。 */
function drawHorizonTicks(
	cx: CanvasRenderingContext2D,
	w: number,
	h: number,
	fill: number,
	accent: string,
	dark: boolean,
) {
	if (w <= 0 || h <= 0) return;
	cx.clearRect(0, 0, w, h);
	const count = 24;
	const lit = Math.max(1, Math.round(Math.min(1, Math.max(0.06, fill)) * count));
	const barW = 3;
	const gap = (w - barW * count) / (count - 1);
	const dim = dark ? "rgba(255,255,255,0.14)" : "rgba(24,24,27,0.12)";

	for (let i = 0; i < count; i++) {
		const x = i * (barW + gap);
		const isMajor = i % 6 === 0 || i === count - 1;
		const bh = isMajor ? h : h * 0.62;
		const y = h - bh;
		cx.fillStyle = i < lit ? accent : dim;
		cx.beginPath();
		cx.roundRect(x, y, barW, bh, 1.5);
		cx.fill();
	}
}

/** 纯白精密倒数表盘（variant = "dial"，重做 DateCard）。 */
function PrecisionDialCard(props: MetricCardProps) {
	const medium = isMediumWidget(props.size);
	const accent = props.accent ?? "#EA580C";
	const dark = () => colorScheme() === "dark";
	const tintAlpha = () => (dark() ? 0.2 : 0.1);
	const fill = props.position ?? 0.65;
	const dialSize = 196;

	const topBar = (
		<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
			<Text style={{ fontSize: 14, lineHeight: 20, fontWeight: "600", color: T.foreground, flex: 1, minWidth: 0, numberOfLines: 1 }}>
				{props.title}
			</Text>
			<If when={!!props.badgeText}>
				<View style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, backgroundColor: widgetAlpha(accent, tintAlpha()), flexShrink: 0 }}>
					<Text style={{ fontSize: 11, lineHeight: 14, fontWeight: "600", color: accent }}>
						{props.badgeText}
					</Text>
				</View>
			</If>
		</View>
	);

	return (
		<View
			testID={props.testID ?? "metric-dial-card"}
			role="group"
			accessibilityLabel={props.accessibilityLabel ?? `${props.title} ${props.valueText ?? ""}${props.unit ?? ""}`}
			style={{
				...widgetSurfaceStyle(props.size, props.width),
				padding: medium ? 22 : 18,
				flexDirection: medium ? "row" : "column",
				gap: medium ? 20 : 0,
			}}
		>
			<If
				when={medium}
				else={
					<View style={{ flex: 1, justifyContent: "space-between" }}>
						{topBar}
						<View style={{ gap: 4, alignItems: "flex-start" }}>
							<View style={{ flexDirection: "row", alignItems: "baseline", gap: 5 }}>
								<Text
									style={{
										...WIDGET_NUM,
										fontSize: 56,
										lineHeight: 60,
										fontWeight: "600",
										letterSpacing: -2.4,
										color: T.foreground,
									}}
									adjustsFontSizeToFit
								>
									{props.valueText ?? "0"}
								</Text>
								<If when={!!props.unit}>
									<Text style={{ fontSize: 16, lineHeight: 22, fontWeight: "500", color: T.muted }}>
										{props.unit}
									</Text>
								</If>
							</View>
							<If when={!!props.subtitle}>
								<Text style={{ ...WIDGET_NUM, fontSize: 12, lineHeight: 16, color: T.muted, numberOfLines: 1 }}>
									{props.subtitle}
								</Text>
							</If>
						</View>
						<View style={{ gap: 8 }}>
							<View style={{ ...widgetWellStyle(10), paddingHorizontal: 10, paddingVertical: 8 }}>
								<Canvas
									style={{ width: "100%", height: 14 }}
									draw={(cx, box) => drawHorizonTicks(cx, box.width, box.height, fill, accent, dark())}
								/>
							</View>
							<If when={!!props.note}>
								<Text style={{ ...WIDGET_NUM, fontSize: 11, lineHeight: 14, color: T.muted, numberOfLines: 1 }}>
									{props.note}
								</Text>
							</If>
						</View>
					</View>
				}
			>
				{/* Medium 左栏：事件信息 + 7 日极简日历条 + 备注 */}
				<View style={{ flex: 1, minWidth: 0, justifyContent: "space-between" }}>
					<View style={{ gap: 6 }}>
						{topBar}
						<If when={!!props.subtitle}>
							<Text style={{ ...WIDGET_NUM, fontSize: 13, lineHeight: 18, color: T.muted, numberOfLines: 1 }}>
								{props.subtitle}
							</Text>
						</If>
					</View>

					<If when={!!props.weekDays && props.weekDays.length > 0}>
						<View style={{ ...widgetWellStyle(14), paddingHorizontal: 10, paddingVertical: 10, flexDirection: "row", justifyContent: "space-between" }}>
							{(props.weekDays ?? []).slice(0, 7).map((d) => (
								<View style={{ alignItems: "center", gap: 4, flex: 1 }}>
									<Text style={{ fontSize: 10, lineHeight: 13, color: d.active ? accent : T.muted, fontWeight: d.active ? "600" : "400" }}>
										{d.label}
									</Text>
									<View
										style={{
											width: 26,
											height: 26,
											borderRadius: 13,
											backgroundColor: d.active ? accent : "transparent",
											alignItems: "center",
											justifyContent: "center",
										}}
									>
										<Text style={{ ...WIDGET_NUM, fontSize: 12, fontWeight: d.active ? "700" : "500", color: d.active ? "#FFFFFF" : T.foreground }}>
											{d.day}
										</Text>
									</View>
								</View>
							))}
						</View>
					</If>

					<If when={!!props.note}>
						<Text style={{ ...WIDGET_NUM, fontSize: 11.5, lineHeight: 16, color: T.muted, numberOfLines: 1 }}>
							{props.note}
						</Text>
					</If>
				</View>

				<View style={{ width: 1, backgroundColor: T.surfaceSeparator }} />

				{/* Medium 右栏：纯白 48 刻度精密环形表盘 */}
				<View style={{ width: 224, flexShrink: 0, alignItems: "center", justifyContent: "center", position: "relative" }}>
					<Canvas
						style={{ width: dialSize, height: dialSize }}
						draw={(cx) => drawPrecisionDial(cx, dialSize, fill, accent, dark())}
					/>
					<View style={{ position: "absolute", alignItems: "center", justifyContent: "center", gap: 2, pointerEvents: "none" }}>
						<View style={{ flexDirection: "row", alignItems: "baseline", gap: 3 }}>
							<Text style={{ ...WIDGET_NUM, fontSize: 44, lineHeight: 48, fontWeight: "600", letterSpacing: -1.8, color: T.foreground }}>
								{props.valueText ?? "0"}
							</Text>
							<If when={!!props.unit}>
								<Text style={{ fontSize: 14, lineHeight: 18, fontWeight: "500", color: T.muted }}>
									{props.unit}
								</Text>
							</If>
						</View>
						<If when={!!props.badgeText}>
							<Text style={{ fontSize: 10.5, lineHeight: 14, fontWeight: "600", letterSpacing: 0.6, color: accent }}>
								{props.badgeText}
							</Text>
						</If>
					</View>
				</View>
			</If>
		</View>
	);
}

/** 纯白精密专注计时器（variant = "timer"，重做 TimerCard）。 */
function PrecisionTimerCard(props: MetricCardProps) {
	const medium = isMediumWidget(props.size);
	const accent = props.accent ?? T.accent;
	const minM = props.minMinutes ?? 5;
	const maxM = props.maxMinutes ?? 90;
	const presets = props.presets ?? [15, 25, 45, 60];
	const dark = () => colorScheme() === "dark";
	const tintAlpha = () => (dark() ? 0.2 : 0.1);

	const selectedMin = signal(Math.min(maxM, Math.max(minM, props.minutes ?? 25)));
	const remainingSec = signal(selectedMin() * 60);
	const hasStarted = signal(false);
	const running = signal(false);

	const setRunning = (next: boolean) => {
		if (next === running()) return;
		running.set(next);
		if (next && !hasStarted()) {
			remainingSec.set(selectedMin() * 60);
			hasStarted.set(true);
		}
	};

	const selectPreset = (m: number) => {
		if (Number.isFinite(m) && !running()) {
			selectedMin.set(m);
			remainingSec.set(m * 60);
			hasStarted.set(false);
		}
	};
	const movePreset = (delta: number) => {
		if (presets.length === 0) return;
		const curIdx = presets.indexOf(selectedMin());
		const nextIdx = curIdx < 0 ? (delta > 0 ? 0 : presets.length - 1) : ((curIdx + delta) % presets.length + presets.length) % presets.length;
		selectPreset(presets[nextIdx]!);
	};

	effect(() => {
		if (!running()) return;
		const id = setInterval(() => {
			const next = remainingSec() - 1;
			if (next <= 0) {
				remainingSec.set(0);
				setRunning(false);
			} else {
				remainingSec.set(next);
			}
		}, 1000);
		return () => clearInterval(id);
	});

	const sliderWidth = signal(220);
	const updateFromX = (x: number) => {
		if (running()) return;
		const w = Math.max(1, sliderWidth());
		const ratio = Math.min(1, Math.max(0, x / w));
		const stepped = Math.round((minM + ratio * (maxM - minM)) / 5) * 5;
		const clamped = Math.min(maxM, Math.max(minM, stepped));
		selectedMin.set(clamped);
		remainingSec.set(clamped * 60);
		hasStarted.set(false);
	};
	const pan = PanResponder.create({
		onStartShouldSetPanResponder: () => !running(),
		onMoveShouldSetPanResponder: () => !running(),
		onPanResponderGrant: (e) => updateFromX(e.nativeEvent.locationX),
		onPanResponderMove: (e) => updateFromX(e.nativeEvent.locationX),
	});

	const resetTimer = () => {
		setRunning(false);
		hasStarted.set(false);
		remainingSec.set(selectedMin() * 60);
	};

	const readoutText = () => {
		if (!hasStarted()) return String(selectedMin());
		const sec = remainingSec();
		const m = Math.floor(sec / 60);
		const s = sec % 60;
		return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
	};
	const statusLabel = () => (running() ? "专注中" : hasStarted() ? "已暂停" : (props.badgeText ?? "就绪"));
	const sliderRatio = () =>
		hasStarted()
			? 1 - remainingSec() / Math.max(1, selectedMin() * 60)
			: (selectedMin() - minM) / Math.max(1, maxM - minM);

	const topBar = (
		<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
			<Text style={{ fontSize: 14, lineHeight: 20, fontWeight: "600", color: T.foreground, flex: 1, minWidth: 0, numberOfLines: 1 }}>
				{props.title}
			</Text>
			<View style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, backgroundColor: widgetAlpha(accent, tintAlpha()), flexShrink: 0 }}>
				<Text style={{ fontSize: 11, lineHeight: 14, fontWeight: "600", color: accent }}>
					{statusLabel()}
				</Text>
			</View>
		</View>
	);

	const readout = (
		<View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: medium ? "flex-start" : "center", gap: 6 }}>
			<AnimatedNumber
				value={readoutText}
				style={{
					...WIDGET_NUM,
					fontSize: hasStarted() ? (medium ? 44 : 40) : (medium ? 54 : 50),
					lineHeight: medium ? 58 : 54,
					fontWeight: "600",
					letterSpacing: -2,
					color: T.foreground,
				}}
			/>
			<If when={!hasStarted()}>
				<Text style={{ fontSize: 14, lineHeight: 20, fontWeight: "500", color: T.muted }}>min</Text>
			</If>
		</View>
	);

	const tickSlider = (
		<View
			focusable
			onKeyDown={(e: any) => {
				if (running()) return;
				if (e.key === "ArrowRight" || e.key === "ArrowUp") {
					const next = Math.min(maxM, selectedMin() + 5);
					selectedMin.set(next);
					remainingSec.set(next * 60);
				} else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
					const next = Math.max(minM, selectedMin() - 5);
					selectedMin.set(next);
					remainingSec.set(next * 60);
				}
			}}
			onLayout={({ bounds }) => {
				if (bounds.size.width > 0) sliderWidth.set(bounds.size.width);
			}}
			{...pan.panHandlers}
			style={{
				...widgetWellStyle(14),
				paddingHorizontal: 14,
				paddingVertical: 14,
				gap: 6,
				cursor: running() ? "default" : "ew-resize",
			}}
		>
			<Canvas
				style={{ width: "100%", height: 22 }}
				draw={(cx, box) => {
					const w = box.width;
					const h = box.height;
					if (w <= 0 || h <= 0) return;
					cx.clearRect(0, 0, w, h);
					const count = 25;
					const ratio = sliderRatio();
					const activeIdx = Math.round(ratio * (count - 1));
					const dim = dark() ? "rgba(255,255,255,0.18)" : "rgba(24,24,27,0.16)";
					for (let i = 0; i < count; i++) {
						const x = 4 + (i / (count - 1)) * (w - 8);
						const isMajor = i % 6 === 0;
						const isNeedle = i === activeIdx;
						const bh = isNeedle ? h : isMajor ? h * 0.68 : h * 0.42;
						const y = (h - bh) / 2;
						cx.fillStyle = isNeedle ? accent : i < activeIdx ? widgetAlpha(accent, 0.45) : dim;
						cx.beginPath();
						cx.roundRect(x - (isNeedle ? 2 : 1), y, isNeedle ? 4 : 2, bh, 2);
						cx.fill();
					}
				}}
			/>
			<View style={{ flexDirection: "row", justifyContent: "space-between" }}>
				<Text style={{ ...WIDGET_NUM, fontSize: 10, color: T.muted }}>{`${minM}m`}</Text>
				<Text style={{ fontSize: 10, color: T.muted }}>拖动或方向键调时长</Text>
				<Text style={{ ...WIDGET_NUM, fontSize: 10, color: T.muted }}>{`${maxM}m`}</Text>
			</View>
		</View>
	);

	const controls = (
		<View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
			<Button
				onPress={() => setRunning(!running())}
				accessibilityLabel={running() ? "暂停专注" : "开始专注"}
				selected={running()}
				style={{
					flex: 1,
					height: 36,
					borderRadius: 999,
					flexDirection: "row",
					alignItems: "center",
					justifyContent: "center",
					gap: 6,
					backgroundColor: running() ? T.hoverTint : T.accent,
					cursor: "pointer",
					...MOTION_FEEDBACK,
				}}
				hoverStyle={{ backgroundColor: running() ? T.defaultBg : T.accentHover }}
				activeStyle={{ transform: [{ scale: 0.98 }] }}
				focusStyle={{ boxShadow: FOCUS_RING }}
			>
				<Icons name={running() ? "pause" : "play"} size={13} color={running() ? T.foreground : "#FFFFFF"} />
				<Text style={{ fontSize: 13, fontWeight: "500", color: running() ? T.foreground : "#FFFFFF" }}>
					{running() ? "暂停" : hasStarted() ? "继续" : "开始专注"}
				</Text>
			</Button>
			<If when={hasStarted()}>
				<Button
					onPress={resetTimer}
					accessibilityLabel="重置计时"
					style={{
						width: 36,
						height: 36,
						borderRadius: 18,
						alignItems: "center",
						justifyContent: "center",
						backgroundColor: T.hoverTint,
						cursor: "pointer",
						...MOTION_FEEDBACK,
					}}
					hoverStyle={{ backgroundColor: T.defaultBg }}
					activeStyle={{ transform: [{ scale: 0.96 }] }}
					focusStyle={{ boxShadow: FOCUS_RING }}
				>
					<Icons name="rotate-ccw" size={14} color={T.foreground} />
				</Button>
			</If>
		</View>
	);

	return (
		<View
			testID={props.testID ?? "metric-timer-card"}
			role="group"
			accessibilityLabel={props.accessibilityLabel ?? `${props.title} ${selectedMin()} 分钟`}
			style={{
				...widgetSurfaceStyle(props.size, props.width),
				padding: medium ? 20 : 18,
				flexDirection: medium ? "row" : "column",
				gap: medium ? 20 : 0,
			}}
		>
			<If
				when={medium}
				else={
					<View style={{ flex: 1, justifyContent: "space-between" }}>
						{topBar}
						{readout}
						{tickSlider}
						{controls}
					</View>
				}
			>
				<View style={{ width: 224, flexShrink: 0, justifyContent: "space-between" }}>
					<View style={{ gap: 4 }}>
						{topBar}
						<If when={!!props.subtitle}>
							<Text style={{ fontSize: 12, lineHeight: 16, color: T.muted, numberOfLines: 1 }}>{props.subtitle}</Text>
						</If>
					</View>
					{readout}
					{controls}
				</View>

				<View style={{ width: 1, backgroundColor: T.surfaceSeparator }} />

				<View style={{ flex: 1, minWidth: 0, justifyContent: "space-between" }}>
					<View style={{ gap: 8 }}>
						<Text style={{ fontSize: 11.5, fontWeight: "600", color: T.muted }}>快速预设</Text>
						<View
							focusable
							onKeyDown={(e: any) => {
								if (e.key === "ArrowRight" || e.key === "Right") movePreset(1);
								else if (e.key === "ArrowLeft" || e.key === "Left") movePreset(-1);
								else if (e.key === "Home" && presets.length > 0) selectPreset(presets[0]!);
								else if (e.key === "End" && presets.length > 0) selectPreset(presets[presets.length - 1]!);
							}}
							style={{ flexDirection: "row", gap: 6 }}
						>
							{presets.map((m) => {
								const active = () => !hasStarted() && selectedMin() === m;
								return (
									<Button
										role="option"
										selected={active()}
										accessibilityLabel={`${m} 分钟`}
										onPress={() => selectPreset(m)}
										style={{
											flex: 1,
											height: 32,
											borderRadius: 999,
											alignItems: "center",
											justifyContent: "center",
											backgroundColor: active() ? widgetAlpha(accent, tintAlpha() * 1.4) : T.hoverTint,
											cursor: "pointer",
										}}
									>
										<Text style={{ ...WIDGET_NUM, fontSize: 12, fontWeight: "600", color: active() ? accent : T.foreground }}>
											{`${m}m`}
										</Text>
									</Button>
								);
							})}
						</View>
					</View>
					{tickSlider}
					<If when={!!props.note}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>{props.note}</Text>
					</If>
				</View>
			</If>
		</View>
	);
}

export function MetricCard(props: MetricCardProps) {
	const variant = props.variant ?? "gauge";
	if (variant === "dial") return <PrecisionDialCard {...props} />;
	if (variant === "timer") return <PrecisionTimerCard {...props} />;
	if (variant === "ring") {
		return (
			<RingCard
				title={props.title}
				badgeText={props.badgeText}
				badgeColor={props.accent}
				centerValue={props.valueText ?? "0"}
				centerLabel={props.subtitle}
				slices={props.slices ?? []}
				total={props.total}
				note={props.note}
				size={props.size}
				width={props.width}
				testID={props.testID ?? "metric-ring-card"}
				accessibilityLabel={props.accessibilityLabel}
			/>
		);
	}
	return (
		<GaugeCard
			title={props.title}
			valueText={props.valueText ?? "0"}
			unit={props.unit}
			subtitle={props.subtitle}
			badgeText={props.badgeText}
			position={props.position ?? 0}
			segments={
				props.segments ?? [
					{ weight: 50, color: "#F59E0B", label: "一般" },
					{ weight: 50, color: "#10B981", label: "良好" },
				]
			}
			activeIndex={props.activeSegment ?? 0}
			metrics={props.metrics ?? []}
			note={props.note}
			size={props.size}
			width={props.width}
			testID={props.testID ?? "metric-gauge-card"}
			accessibilityLabel={props.accessibilityLabel}
		/>
	);
}
