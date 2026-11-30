// 核心 Agent 卡片（时钟 / 秒表 / 日程 / 天气）：
// 全部支持 4×4 (small) 与 8×4 (medium) 双尺寸差异化排版 + 浅色/深色双主题自适应。
// - ClockCard:     4×4 可一键切换「1 城大表盘 / 4 城四表盘」；8×4 左主表盘 + 右四城数字时刻栏
// - StopwatchCard: 4×4 精密秒表表盘；8×4 左表盘 + 右数字读数/计次列表/控制钮
// - ScheduleCard:  4×4 单日大日期卡（18 Tuesday）；8×4 左日程列表 + 右交互月历
// - WeatherCard:   4×4 温度 + 彩虹 UV 刻度条；8×4 暮色大气渐变 + 6 日交互预报条

import { Canvas, Text, View, signal, type JSX } from "nsgo";
import { WIDGET_NUM, WIDGET_SIZE, type WidgetSize } from "./kit-widget";
import { WidgetKicker } from "./kit-widget-theme";

// ============================================================================
// 1. ClockCard (4×4 圆角方框沿边 60 刻度极简数字时钟 · 8×4 沿边时钟 + 四城时刻)
// ============================================================================

const WORLD_CITIES = [
	{ code: "CUP", name: "CUPERTINO", label: "Cupertino", delta: "-7 HRS", shortDelta: "-7", hour: 9, minute: 41, second: 36, isDay: true },
	{ code: "HKG", name: "HONG KONG", label: "Hong Kong", delta: "+8 HRS", shortDelta: "+8", hour: 22, minute: 9, second: 24, isDay: false },
	{ code: "LON", name: "LONDON", label: "London", delta: "+0 HRS", shortDelta: "+0", hour: 14, minute: 9, second: 48, isDay: true },
	{ code: "TYO", name: "TOKYO", label: "Tokyo", delta: "+9 HRS", shortDelta: "+9", hour: 23, minute: 9, second: 12, isDay: false },
] as const;

/** 沿圆角矩形周长均匀采样 60 个刻度点与内法线方向（贴合 Squircle 边缘而非内嵌小圆盘）。 */
function drawSquirclePerimeterTicks(
	ctx: Parameters<NonNullable<Parameters<typeof Canvas>[0]["draw"]>>[0],
	w: number,
	h: number,
	activeSeconds: number,
) {
	ctx.clearRect(0, 0, w, h);

	const inset = 15;
	const rw = w - inset * 2;
	const rh = h - inset * 2;
	const cr = 34;
	const cx = w / 2;
	const cy = h / 2;
	const halfW = rw / 2;
	const halfH = rh / 2;

	const straightH = Math.max(0, rw - cr * 2);
	const straightV = Math.max(0, rh - cr * 2);
	const quarterArc = (Math.PI / 2) * cr;

	type Seg =
		| { kind: "line"; len: number; x0: number; y0: number; x1: number; y1: number; nx: number; ny: number }
		| { kind: "arc"; len: number; acx: number; acy: number; a0: number; a1: number };

	const segs: Seg[] = [
		{ kind: "line", len: straightH / 2, x0: cx, y0: inset, x1: cx + halfW - cr, y1: inset, nx: 0, ny: 1 },
		{ kind: "arc", len: quarterArc, acx: cx + halfW - cr, acy: inset + cr, a0: -Math.PI / 2, a1: 0 },
		{ kind: "line", len: straightV, x0: w - inset, y0: inset + cr, x1: w - inset, y1: h - inset - cr, nx: -1, ny: 0 },
		{ kind: "arc", len: quarterArc, acx: cx + halfW - cr, acy: h - inset - cr, a0: 0, a1: Math.PI / 2 },
		{ kind: "line", len: straightH, x0: cx + halfW - cr, y0: h - inset, x1: cx - halfW + cr, y1: h - inset, nx: 0, ny: -1 },
		{ kind: "arc", len: quarterArc, acx: cx - halfW + cr, acy: h - inset - cr, a0: Math.PI / 2, a1: Math.PI },
		{ kind: "line", len: straightV, x0: inset, y0: h - inset - cr, x1: inset, y1: inset + cr, nx: 1, ny: 0 },
		{ kind: "arc", len: quarterArc, acx: cx - halfW + cr, acy: inset + cr, a0: Math.PI, a1: Math.PI * 1.5 },
		{ kind: "line", len: straightH / 2, x0: cx - halfW + cr, y0: inset, x1: cx, y1: inset, nx: 0, ny: 1 },
	];

	const totalLen = segs.reduce((s, seg) => s + seg.len, 0);
	const tickCount = 60;
	const tickLen = 11.5;

	for (let i = 0; i < tickCount; i++) {
		let d = (i / tickCount) * totalLen;
		let px = cx;
		let py = inset;
		let nx = 0;
		let ny = 1;

		for (const seg of segs) {
			if (d <= seg.len + 0.0001) {
				const t = seg.len > 0 ? d / seg.len : 0;
				if (seg.kind === "line") {
					px = seg.x0 + (seg.x1 - seg.x0) * t;
					py = seg.y0 + (seg.y1 - seg.y0) * t;
					nx = seg.nx;
					ny = seg.ny;
				} else {
					const a = seg.a0 + (seg.a1 - seg.a0) * t;
					px = seg.acx + Math.cos(a) * cr;
					py = seg.acy + Math.sin(a) * cr;
					nx = -Math.cos(a);
					ny = -Math.sin(a);
				}
				break;
			}
			d -= seg.len;
		}

		const isActive = i <= activeSeconds;
		ctx.strokeStyle = isActive ? "#111113" : "rgba(17, 17, 19, 0.22)";
		ctx.lineWidth = isActive ? 2.4 : 2.1;
		ctx.lineCap = "round";
		ctx.beginPath();
		ctx.moveTo(px, py);
		ctx.lineTo(px + nx * tickLen, py + ny * tickLen);
		ctx.stroke();
	}
}

export function ClockCard(props: { size?: WidgetSize; testID?: string } = {}): JSX.Element {
	const size = props.size ?? "small";
	const cityIdx = signal(0);
	const city = () => WORLD_CITIES[cityIdx()]!;
	const p2 = (n: number) => (n < 10 ? `0${n}` : `${n}`);
	const timeStr = () => `${city().hour}:${p2(city().minute)}`;

	const squircleClockFace = (box: number) => (
		<View
			role="button"
			accessibilityLabel="沿边刻度数字时钟，点击切换城市"
			onPress={() => cityIdx.set((cityIdx() + 1) % WORLD_CITIES.length)}
			style={{
				width: box,
				height: box,
				alignItems: "center",
				justifyContent: "center",
				cursor: "pointer",
				position: "relative",
			}}
		>
			<Canvas
				style={{ position: "absolute", left: 0, top: 0, width: box, height: box }}
				draw={(ctx) => drawSquirclePerimeterTicks(ctx, box, box, city().second)}
			/>
			<Text
				style={{
					fontSize: box >= 290 ? 96 : 80,
					lineHeight: box >= 290 ? 102 : 86,
					fontWeight: "800",
					letterSpacing: -4.2,
					color: "#0A0A0C",
					...WIDGET_NUM,
				}}
			>
				{timeStr()}
			</Text>
		</View>
	);

	const whiteShell = {
		width: WIDGET_SIZE[size].width,
		height: WIDGET_SIZE[size].height,
		borderRadius: 34,
		backgroundColor: "#FFFFFF",
		overflow: "hidden" as const,
		boxShadow:
			"inset 0 1px 0 #FFFFFF, 0 0 0 1px rgba(17,17,19,0.07), 0 18px 40px -12px rgba(0,0,0,0.16), 0 3px 8px -2px rgba(0,0,0,0.06)",
	};

	if (size === "medium") {
		return (
			<View
				testID={props.testID ?? "clock-card"}
				style={{
					...whiteShell,
					flexDirection: "row",
					alignItems: "center",
				}}
			>
				{squircleClockFace(300)}

				<View style={{ width: 1, height: 244, backgroundColor: "rgba(17,17,19,0.08)" }} />

				<View style={{ flex: 1, height: "100%", padding: 22, justifyContent: "space-between" }}>
					<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
						<WidgetKicker text="WORLD CLOCK" color="#8E8E93" />
						<Text style={{ fontSize: 11, fontWeight: "700", letterSpacing: 0.8, color: "#111113" }}>
							{city().name}
						</Text>
					</View>

					<View style={{ gap: 6 }}>
						{WORLD_CITIES.map((c, idx) => {
							const selected = () => cityIdx() === idx;
							return (
								<View
									role="button"
									accessibilityLabel={`选择城市 ${c.label}`}
									onPress={() => cityIdx.set(idx)}
									style={{
										flexDirection: "row",
										alignItems: "center",
										justifyContent: "space-between",
										paddingHorizontal: 14,
										paddingVertical: 10,
										borderRadius: 14,
										backgroundColor: selected() ? "#111113" : "transparent",
										cursor: "pointer",
									}}
								>
									<View>
										<Text style={{ fontSize: 14.5, fontWeight: "700", color: selected() ? "#FFFFFF" : "#111113" }}>
											{c.label}
										</Text>
										<Text style={{ fontSize: 11, fontWeight: "500", color: selected() ? "rgba(255,255,255,0.62)" : "#8E8E93" }}>
											{`Today · ${c.delta}`}
										</Text>
									</View>
									<Text
										style={{
											fontSize: 22,
											fontWeight: "700",
											letterSpacing: -0.6,
											color: selected() ? "#FFFFFF" : "#111113",
											...WIDGET_NUM,
										}}
									>
										{`${c.hour}:${p2(c.minute)}`}
									</Text>
								</View>
							);
						})}
					</View>
				</View>
			</View>
		);
	}

	return (
		<View
			testID={props.testID ?? "clock-card"}
			style={{
				...whiteShell,
				alignItems: "center",
				justifyContent: "center",
			}}
		>
			{squircleClockFace(300)}
		</View>
	);
}

// ============================================================================
// 2. StopwatchCard (4×4 钛灰机械计时表 · 8×4 机械表盘 + 实体计次纸带与橙黑双键)
// ============================================================================

function formatStopwatch(ms: number): string {
	const totalCentis = Math.floor(Math.max(0, ms) / 10);
	const centis = totalCentis % 100;
	const totalSecs = Math.floor(totalCentis / 100);
	const secs = totalSecs % 60;
	const mins = Math.floor(totalSecs / 60) % 100;
	const p = (n: number) => (n < 10 ? `0${n}` : `${n}`);
	return `${p(mins)}:${p(secs)}.${p(centis)}`;
}

export function StopwatchCard(props: { size?: WidgetSize; initialMs?: number; testID?: string } = {}): JSX.Element {
	const size = props.size ?? "small";
	const elapsed = signal(props.initialMs ?? 10250);
	const running = signal(false);
	const laps = signal<number[]>([3420, 6830]);
	let timer: ReturnType<typeof setInterval> | null = null;

	const toggle = () => {
		if (running()) {
			running.set(false);
			if (timer) {
				clearInterval(timer);
				timer = null;
			}
		} else {
			running.set(true);
			const startAt = Date.now() - elapsed();
			timer = setInterval(() => {
				if (!running()) return;
				elapsed.set(Date.now() - startAt);
			}, 40);
		}
	};

	const lapOrReset = () => {
		if (running()) {
			laps.set([elapsed(), ...laps().slice(0, 2)]);
		} else {
			elapsed.set(props.initialMs ?? 10250);
			laps.set([3420, 6830]);
		}
	};

	const renderChrono = (box: number, radius: number) => (
		<Canvas
			style={{ width: box, height: box }}
			draw={(ctx) => {
				const cx = box / 2;
				const cy = box / 2;
				ctx.clearRect(0, 0, box, box);

				const dialGrad = ctx.createRadialGradient(cx, cy - 22, 10, cx, cy, radius + 14);
				dialGrad.addColorStop(0, "#232428");
				dialGrad.addColorStop(0.75, "#151619");
				dialGrad.addColorStop(1, "#0D0E10");
				ctx.fillStyle = dialGrad;
				ctx.beginPath();
				ctx.arc(cx, cy, radius + 10, 0, Math.PI * 2);
				ctx.fill();

				ctx.strokeStyle = "rgba(255,255,255,0.08)";
				ctx.lineWidth = 1.2;
				ctx.stroke();

				for (let i = 0; i < 120; i++) {
					const angle = (i / 120) * Math.PI * 2 - Math.PI / 2;
					const isFive = i % 10 === 0;
					const isSec = i % 2 === 0;
					const inner = isFive ? radius - 14 : isSec ? radius - 8.5 : radius - 5;
					ctx.strokeStyle = isFive
						? "rgba(255,255,255,0.92)"
						: isSec
							? "rgba(255,255,255,0.34)"
							: "rgba(255,255,255,0.14)";
					ctx.lineWidth = isFive ? 2.0 : isSec ? 1.1 : 0.8;
					ctx.lineCap = "round";
					ctx.beginPath();
					ctx.moveTo(cx + Math.cos(angle) * inner, cy + Math.sin(angle) * inner);
					ctx.lineTo(cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius);
					ctx.stroke();
				}

				ctx.fillStyle = "rgba(255,255,255,0.78)";
				ctx.font = "700 11.5px ui-monospace, SFMono-Regular, Menlo, monospace";
				ctx.textAlign = "center";
				ctx.textBaseline = "middle";
				for (let n = 5; n <= 60; n += 5) {
					const angle = (n / 60) * Math.PI * 2 - Math.PI / 2;
					const nr = radius - 26;
					ctx.fillText(String(n), cx + Math.cos(angle) * nr, cy + Math.sin(angle) * nr);
				}

				const winW = 114;
				const winH = 28;
				const winY = cy + radius * 0.28 - winH / 2;
				ctx.fillStyle = "#090A0C";
				ctx.beginPath();
				ctx.roundRect(cx - winW / 2, winY, winW, winH, 7);
				ctx.fill();
				ctx.strokeStyle = "rgba(255,255,255,0.08)";
				ctx.lineWidth = 1;
				ctx.stroke();

				ctx.fillStyle = "#F5F5F7";
				ctx.font = "700 15.5px ui-monospace, SFMono-Regular, Menlo, monospace";
				ctx.fillText(formatStopwatch(elapsed()), cx, winY + winH / 2 + 0.5);

				const secAngle = (((elapsed() / 1000) % 60) / 60) * Math.PI * 2 - Math.PI / 2;
				ctx.strokeStyle = "#FF5E1A";
				ctx.lineWidth = 2.6;
				ctx.lineCap = "round";
				ctx.beginPath();
				ctx.moveTo(cx - Math.cos(secAngle) * 20, cy - Math.sin(secAngle) * 20);
				ctx.lineTo(cx + Math.cos(secAngle) * (radius - 6), cy + Math.sin(secAngle) * (radius - 6));
				ctx.stroke();

				ctx.fillStyle = "#FF5E1A";
				ctx.beginPath();
				ctx.arc(cx, cy, 5.5, 0, Math.PI * 2);
				ctx.fill();
				ctx.fillStyle = "#151619";
				ctx.beginPath();
				ctx.arc(cx, cy, 2.2, 0, Math.PI * 2);
				ctx.fill();
			}}
		/>
	);

	const shellStyle = {
		width: WIDGET_SIZE[size].width,
		height: WIDGET_SIZE[size].height,
		borderRadius: 34,
		backgroundColor: "#141518",
		overflow: "hidden" as const,
		boxShadow:
			"inset 0 1px 0 rgba(255,255,255,0.12), 0 0 0 1px rgba(255,255,255,0.07), 0 22px 48px -12px rgba(0,0,0,0.62)",
	};

	if (size === "medium") {
		return (
			<View testID={props.testID ?? "stopwatch-card"} style={{ ...shellStyle, flexDirection: "row", alignItems: "center" }}>
				<View
					role="button"
					accessibilityLabel="秒表表盘"
					onPress={toggle}
					style={{ width: 300, height: 300, alignItems: "center", justifyContent: "center", cursor: "pointer" }}
				>
					{renderChrono(270, 118)}
				</View>

				<View style={{ width: 1, height: 244, backgroundColor: "rgba(255,255,255,0.08)" }} />

				<View style={{ flex: 1, height: "100%", padding: 24, justifyContent: "space-between" }}>
					<Text
						style={{
							fontSize: 40,
							lineHeight: 44,
							fontWeight: "700",
							color: "#FFFFFF",
							letterSpacing: -1.4,
							fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
							...WIDGET_NUM,
						}}
					>
						{formatStopwatch(elapsed())}
					</Text>

					<View style={{ gap: 6 }}>
						<Each of={laps().map((ms, i) => ({ ms, idx: laps().length - i }))} key={(r) => `${r.idx}-${r.ms}`}>
							{(r) => (
								<View
									style={{
										flexDirection: "row",
										justifyContent: "space-between",
										paddingVertical: 7,
										borderBottomWidth: 1,
										borderBottomColor: "rgba(255,255,255,0.08)",
									}}
								>
									<Text style={{ fontSize: 12.5, fontWeight: "600", color: "#7A7A82", fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace" }}>
										{`LAP 0${r().idx}`}
									</Text>
									<Text style={{ fontSize: 14, fontWeight: "700", color: "#F5F5F7", fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", ...WIDGET_NUM }}>
										{formatStopwatch(r().ms)}
									</Text>
								</View>
							)}
						</Each>
					</View>

					<View style={{ flexDirection: "row", gap: 10 }}>
						<View
							role="button"
							accessibilityLabel={running() ? "暂停秒表" : "开始秒表"}
							onPress={toggle}
							style={{
								flex: 1,
								height: 40,
								borderRadius: 999,
								backgroundColor: running() ? "#FF3B30" : "#FF5E1A",
								alignItems: "center",
								justifyContent: "center",
								cursor: "pointer",
							}}
						>
							<Text style={{ fontSize: 14, fontWeight: "800", color: "#FFFFFF" }}>
								{running() ? "PAUSE" : "START"}
							</Text>
						</View>
						<View
							role="button"
							accessibilityLabel={running() ? "计次" : "重置秒表"}
							onPress={lapOrReset}
							style={{
								flex: 1,
								height: 40,
								borderRadius: 999,
								backgroundColor: "#24262B",
								alignItems: "center",
								justifyContent: "center",
								cursor: "pointer",
							}}
						>
							<Text style={{ fontSize: 14, fontWeight: "700", color: "#F5F5F7" }}>
								{running() ? "LAP" : "RESET"}
							</Text>
						</View>
					</View>
				</View>
			</View>
		);
	}

	return (
		<View
			testID={props.testID ?? "stopwatch-card"}
			role="button"
			accessibilityLabel="秒表计时卡，点击开始或暂停"
			onPress={toggle}
			style={{
				...shellStyle,
				alignItems: "center",
				justifyContent: "center",
				cursor: "pointer",
			}}
		>
			{renderChrono(300, 126)}
		</View>
	);
}

// ============================================================================
// 3. ScheduleCard (4×4 暖纸红顶撕页台历 · 8×4 撕页台历 + 印刷感月历网格)
// ============================================================================

interface ScheduleItem {
	title: string;
	time: string;
	color: string;
}

const SCHEDULE_BY_DAY: Record<number, ScheduleItem[]> = {
	18: [
		{ title: "Studio Working", time: "ALL-DAY", color: "#6D54F8" },
		{ title: "Google I/O Keynote", time: "17:30 - 19:30", color: "#007AFF" },
	],
	19: [
		{ title: "Design System Sync", time: "10:00 - 11:00", color: "#16A34A" },
		{ title: "Prototype Review", time: "15:00 - 16:30", color: "#EA580C" },
	],
	20: [
		{ title: "Product Sprint", time: "ALL-DAY", color: "#007AFF" },
		{ title: "1:1 with Yuhang", time: "14:00 - 14:45", color: "#DC2626" },
	],
};

const MAY_2021_CELLS: (number | null)[] = [
	null, null, null, null, null, null, 1,
	2, 3, 4, 5, 6, 7, 8,
	9, 10, 11, 12, 13, 14, 15,
	16, 17, 18, 19, 20, 21, 22,
	23, 24, 25, 26, 27, 28, 29,
	30, 31, null, null, null, null, null,
];

const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];
const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export function ScheduleCard(props: { size?: WidgetSize; testID?: string } = {}): JSX.Element {
	const size = props.size ?? "small";
	const selectedDay = signal(18);
	const items = () =>
		SCHEDULE_BY_DAY[selectedDay()] ?? [
			{ title: "Focus Deep Work", time: "09:30 - 12:00", color: "#6D54F8" },
			{ title: "Weekly Wrap-up", time: "16:00 - 17:00", color: "#16A34A" },
		];

	const weekday = () => WEEKDAY_NAMES[(selectedDay() + 5) % 7]!;
	const mainEvent = () => items()[1] ?? items()[0]!;

	const paperShell = {
		width: WIDGET_SIZE[size].width,
		height: WIDGET_SIZE[size].height,
		borderRadius: 34,
		backgroundColor: "#F6F3EB",
		overflow: "hidden" as const,
		boxShadow:
			"inset 0 1px 0 rgba(255,255,255,0.9), 0 0 0 1px rgba(28,24,18,0.10), 0 20px 42px -12px rgba(28,24,18,0.18)",
	};

	const deskBlock = (
		<View
			role="button"
			accessibilityLabel="单日撕页台历卡，点击切换日期"
			onPress={() => selectedDay.set(selectedDay() === 20 ? 18 : selectedDay() + 1)}
			style={{ width: 300, height: 300, cursor: "pointer" }}
		>
			<View
				style={{
					height: 54,
					backgroundColor: "#DC3B2E",
					paddingHorizontal: 24,
					flexDirection: "row",
					alignItems: "center",
					justifyContent: "space-between",
				}}
			>
				<View style={{ width: 10, height: 10, borderRadius: 999, backgroundColor: "rgba(30,8,6,0.45)" }} />
				<Text style={{ fontSize: 13.5, fontWeight: "800", letterSpacing: 1.4, color: "#FFF8F6" }}>
					{`MAY · ${weekday().toUpperCase()}`}
				</Text>
				<View style={{ width: 10, height: 10, borderRadius: 999, backgroundColor: "rgba(30,8,6,0.45)" }} />
			</View>

			<View style={{ flex: 1, paddingHorizontal: 24, paddingTop: 14, paddingBottom: 22, justifyContent: "space-between" }}>
				<Text
					style={{
						fontSize: 92,
						lineHeight: 92,
						fontWeight: "800",
						letterSpacing: -4.5,
						color: "#171614",
						...WIDGET_NUM,
					}}
				>
					{String(selectedDay())}
				</Text>

				<View
					style={{
						flexDirection: "row",
						alignItems: "center",
						gap: 11,
						paddingTop: 12,
						borderTopWidth: 1,
						borderTopColor: "rgba(23,22,20,0.10)",
					}}
				>
					<View style={{ width: 4, height: 32, borderRadius: 999, backgroundColor: mainEvent().color }} />
					<View style={{ flex: 1, minWidth: 0, gap: 2 }}>
						<Text style={{ fontSize: 15.5, lineHeight: 19, fontWeight: "700", color: "#171614", numberOfLines: 1 }}>
							{mainEvent().title}
						</Text>
						<Text style={{ fontSize: 12, fontWeight: "600", color: "#6E6A60", fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", ...WIDGET_NUM }}>
							{mainEvent().time}
						</Text>
					</View>
				</View>
			</View>
		</View>
	);

	if (size === "small") {
		return (
			<View testID={props.testID ?? "schedule-card"} style={paperShell}>
				{deskBlock}
			</View>
		);
	}

	return (
		<View testID={props.testID ?? "schedule-card"} style={{ ...paperShell, flexDirection: "row" }}>
			{deskBlock}

			<View style={{ width: 1, marginVertical: 22, backgroundColor: "rgba(23,22,20,0.10)" }} />

			<View style={{ flex: 1, padding: 22, justifyContent: "space-between" }}>
				<View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", paddingHorizontal: 4 }}>
					<Text style={{ fontSize: 13, fontWeight: "800", letterSpacing: 1.1, color: "#DC3B2E" }}>
						MAY 2021
					</Text>
					<Text style={{ fontSize: 11.5, fontWeight: "600", color: "#7C776C", ...WIDGET_NUM }}>
						{`${items().length} events`}
					</Text>
				</View>

				<View style={{ flexDirection: "row", justifyContent: "space-between" }}>
					{WEEKDAYS.map((d) => (
						<View style={{ width: 32, alignItems: "center" }}>
							<Text style={{ fontSize: 11, fontWeight: "700", color: "#9C9689" }}>{d}</Text>
						</View>
					))}
				</View>

				<View style={{ gap: 4 }}>
					{[0, 1, 2, 3, 4, 5].map((row) => (
						<View style={{ flexDirection: "row", justifyContent: "space-between" }}>
							{MAY_2021_CELLS.slice(row * 7, row * 7 + 7).map((day) => {
								if (day === null) return <View style={{ width: 32, height: 28 }} />;
								const isSelected = () => selectedDay() === day;
								return (
									<View
										role="button"
										accessibilityLabel={`5月${day}日`}
										onPress={() => selectedDay.set(day)}
										style={{
											width: 32,
											height: 28,
											borderRadius: 999,
											alignItems: "center",
											justifyContent: "center",
											backgroundColor: isSelected() ? "#DC3B2E" : "transparent",
											cursor: "pointer",
										}}
									>
										<Text
											style={{
												fontSize: 13,
												fontWeight: isSelected() ? "800" : "600",
												color: isSelected() ? "#FFFFFF" : "#1E1D1A",
												...WIDGET_NUM,
											}}
										>
											{String(day)}
										</Text>
									</View>
								);
							})}
						</View>
					))}
				</View>
			</View>
		</View>
	);
}

// ============================================================================
// 4. WeatherCard (4×4 陶瓷天色微颗粒气压温度计 · 8×4 温度计 + 六日热力柱带)
// ============================================================================

interface ForecastDay {
	day: string;
	temp: number;
	hi: number;
	lo: number;
	cond: string;
	skyTop: string;
	skyMid: string;
	skyBot: string;
	orb: "sun" | "partly" | "cloud";
}

const SHANGHAI_DAYS: readonly ForecastDay[] = [
	{ day: "MON", temp: 21, hi: 26, lo: 18, cond: "Mostly Cloudy", skyTop: "#4B6178", skyMid: "#5D748D", skyBot: "#3E5268", orb: "cloud" },
	{ day: "TUE", temp: 22, hi: 27, lo: 19, cond: "Breezy", skyTop: "#2E6BB8", skyMid: "#3B7ED0", skyBot: "#245596", orb: "partly" },
	{ day: "WED", temp: 23, hi: 28, lo: 20, cond: "Partly Cloudy", skyTop: "#1B6EF3", skyMid: "#2F86F8", skyBot: "#1554C4", orb: "partly" },
	{ day: "THU", temp: 27, hi: 30, lo: 22, cond: "Sunny", skyTop: "#E05A2B", skyMid: "#EC7A34", skyBot: "#C6451E", orb: "sun" },
	{ day: "FRI", temp: 24, hi: 28, lo: 20, cond: "Partly Cloudy", skyTop: "#2672D8", skyMid: "#3C8CEB", skyBot: "#1C59B0", orb: "partly" },
	{ day: "SAT", temp: 23, hi: 27, lo: 19, cond: "Overcast", skyTop: "#546372", skyMid: "#667686", skyBot: "#424F5D", orb: "cloud" },
];

function drawWeatherGrain(
	ctx: Parameters<NonNullable<Parameters<typeof Canvas>[0]["draw"]>>[0],
	w: number,
	h: number,
	count: number,
) {
	let seed = 4201;
	const next = () => {
		seed = (seed * 16807) % 2147483647;
		return (seed - 1) / 2147483646;
	};
	for (let i = 0; i < count; i++) {
		const x = next() * w;
		const y = next() * h;
		const r = 0.55 + next() * 1.1;
		ctx.fillStyle = next() > 0.5 ? "rgba(255,255,255,0.04)" : "rgba(0,0,0,0.045)";
		ctx.beginPath();
		ctx.arc(x, y, r, 0, Math.PI * 2);
		ctx.fill();
	}
}

function drawCelestialOrb(
	ctx: Parameters<NonNullable<Parameters<typeof Canvas>[0]["draw"]>>[0],
	orb: ForecastDay["orb"],
) {
	ctx.clearRect(0, 0, 72, 72);
	if (orb === "sun" || orb === "partly") {
		const sx = orb === "partly" ? 42 : 36;
		const sy = orb === "partly" ? 28 : 36;
		const sr = orb === "partly" ? 18 : 22;

		const halo = ctx.createRadialGradient(sx, sy, sr * 0.4, sx, sy, sr * 1.9);
		halo.addColorStop(0, "rgba(255, 240, 175, 0.55)");
		halo.addColorStop(1, "rgba(255, 240, 175, 0)");
		ctx.fillStyle = halo;
		ctx.beginPath();
		ctx.arc(sx, sy, sr * 1.9, 0, Math.PI * 2);
		ctx.fill();

		const sunGrad = ctx.createRadialGradient(sx - 5, sy - 6, 2, sx, sy, sr);
		sunGrad.addColorStop(0, "#FFFBEB");
		sunGrad.addColorStop(0.55, "#FDE047");
		sunGrad.addColorStop(1, "#F59E0B");
		ctx.fillStyle = sunGrad;
		ctx.beginPath();
		ctx.arc(sx, sy, sr, 0, Math.PI * 2);
		ctx.fill();
	}

	if (orb === "cloud" || orb === "partly") {
		const cy = orb === "partly" ? 46 : 42;
		const cloudGrad = ctx.createLinearGradient(0, cy - 18, 0, cy + 12);
		cloudGrad.addColorStop(0, "rgba(255,255,255,0.96)");
		cloudGrad.addColorStop(1, "rgba(226,236,248,0.82)");
		ctx.fillStyle = cloudGrad;
		ctx.beginPath();
		ctx.arc(24, cy - 2, 11, 0, Math.PI * 2);
		ctx.arc(38, cy - 7, 14, 0, Math.PI * 2);
		ctx.arc(50, cy - 1, 10, 0, Math.PI * 2);
		ctx.roundRect(14, cy - 3, 44, 14, 7);
		ctx.fill();
	}
}

function drawThermalRail(
	ctx: Parameters<NonNullable<Parameters<typeof Canvas>[0]["draw"]>>[0],
	w: number,
	h: number,
	temp: number,
	lo: number,
	hi: number,
) {
	ctx.clearRect(0, 0, w, h);
	const minScale = 14;
	const maxScale = 34;
	const ticks = 21;
	const padX = 4;
	const usableW = w - padX * 2;
	const loNorm = Math.max(0, Math.min(1, (lo - minScale) / (maxScale - minScale)));
	const hiNorm = Math.max(0, Math.min(1, (hi - minScale) / (maxScale - minScale)));
	const curNorm = Math.max(0, Math.min(1, (temp - minScale) / (maxScale - minScale)));

	for (let i = 0; i < ticks; i++) {
		const t = i / (ticks - 1);
		const x = padX + t * usableW;
		const inRange = t >= loNorm && t <= hiNorm;
		const major = i % 5 === 0;
		const len = major ? 12 : 7;
		ctx.strokeStyle = inRange ? "rgba(255,255,255,0.88)" : "rgba(255,255,255,0.28)";
		ctx.lineWidth = major ? 1.8 : 1.2;
		ctx.lineCap = "round";
		ctx.beginPath();
		ctx.moveTo(x, h / 2 - len / 2);
		ctx.lineTo(x, h / 2 + len / 2);
		ctx.stroke();
	}

	const cx = padX + curNorm * usableW;
	ctx.fillStyle = "#FFFFFF";
	ctx.beginPath();
	ctx.roundRect(cx - 2.5, h / 2 - 11, 5, 22, 2.5);
	ctx.fill();
}

export function WeatherCard(props: { size?: WidgetSize; testID?: string } = {}): JSX.Element {
	const size = props.size ?? "small";
	const activeIdx = signal(2);
	const current = () => SHANGHAI_DAYS[activeIdx()] ?? SHANGHAI_DAYS[2]!;
	const dim = WIDGET_SIZE[size];

	const ceramicSky = (
		<Canvas
			style={{ position: "absolute", left: 0, top: 0, width: dim.width, height: dim.height }}
			draw={(ctx) => {
				const c = current();
				const g = ctx.createLinearGradient(0, 0, dim.width * 0.4, dim.height);
				g.addColorStop(0, c.skyTop);
				g.addColorStop(0.55, c.skyMid);
				g.addColorStop(1, c.skyBot);
				ctx.fillStyle = g;
				ctx.fillRect(0, 0, dim.width, dim.height);

				drawWeatherGrain(ctx, dim.width, dim.height, size === "medium" ? 560 : 320);
			}}
		/>
	);

	const faceplate = (
		<View
			role="button"
			accessibilityLabel="天气气压温度计，点击切换日期"
			onPress={() => activeIdx.set((activeIdx() + 1) % SHANGHAI_DAYS.length)}
			style={{
				width: 300,
				height: 300,
				paddingHorizontal: 24,
				paddingVertical: 22,
				justifyContent: "space-between",
				cursor: "pointer",
			}}
		>
			<View style={{ flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between" }}>
				<View style={{ gap: 2, paddingTop: 2 }}>
					<Text style={{ fontSize: 18, lineHeight: 22, fontWeight: "700", letterSpacing: -0.3, color: "#FFFFFF" }}>
						Shanghai
					</Text>
					<Text style={{ fontSize: 13.5, lineHeight: 17, fontWeight: "500", color: "rgba(255,255,255,0.78)" }}>
						{current().cond}
					</Text>
				</View>
				<Canvas
					style={{ width: 72, height: 72, marginTop: -8, marginRight: -6 }}
					draw={(ctx) => drawCelestialOrb(ctx, current().orb)}
				/>
			</View>

			<Text
				style={{
					fontSize: 84,
					lineHeight: 86,
					fontWeight: "800",
					letterSpacing: -4,
					color: "#FFFFFF",
					...WIDGET_NUM,
				}}
			>
				{`${current().temp}°`}
			</Text>

			<View style={{ gap: 6 }}>
				<Canvas
					style={{ width: 252, height: 24 }}
					draw={(ctx) => drawThermalRail(ctx, 252, 24, current().temp, current().lo, current().hi)}
				/>
				<View style={{ flexDirection: "row", justifyContent: "space-between" }}>
					<Text
						style={{
							fontSize: 12,
							fontWeight: "600",
							color: "rgba(255,255,255,0.72)",
							fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
							...WIDGET_NUM,
						}}
					>
						{`L ${current().lo}°`}
					</Text>
					<Text
						style={{
							fontSize: 12,
							fontWeight: "600",
							color: "rgba(255,255,255,0.72)",
							fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
							...WIDGET_NUM,
						}}
					>
						{`H ${current().hi}°`}
					</Text>
				</View>
			</View>
		</View>
	);

	const shellStyle = {
		width: dim.width,
		height: dim.height,
		borderRadius: 34,
		backgroundColor: current().skyMid,
		overflow: "hidden" as const,
		boxShadow:
			"inset 0 1px 0 rgba(255,255,255,0.34), 0 0 0 1px rgba(0,0,0,0.08), 0 20px 44px -12px rgba(15,40,90,0.36)",
	};

	if (size === "medium") {
		return (
			<View testID={props.testID ?? "weather-card"} style={{ ...shellStyle, flexDirection: "row" }}>
				{ceramicSky}
				{faceplate}
				<View style={{ width: 1, marginVertical: 26, backgroundColor: "rgba(255,255,255,0.16)" }} />
				<View style={{ flex: 1, paddingHorizontal: 22, paddingVertical: 24, justifyContent: "space-between" }}>
					<View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" }}>
						<Text
							style={{
								fontSize: 11.5,
								fontWeight: "700",
								letterSpacing: 1.1,
								color: "rgba(255,255,255,0.68)",
								fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
							}}
						>
							6-DAY THERMAL
						</Text>
						<Text
							style={{
								fontSize: 12,
								fontWeight: "700",
								color: "#FFFFFF",
								fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
							}}
						>
							{current().day}
						</Text>
					</View>

					<View style={{ flex: 1, flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", paddingTop: 14, gap: 6 }}>
						{SHANGHAI_DAYS.map((d, idx) => {
							const selected = () => activeIdx() === idx;
							const barH = Math.max(36, Math.round(((d.temp - 15) / 16) * 124));
							return (
								<View
									role="button"
									accessibilityLabel={`${d.day} ${d.temp}度`}
									onPress={() => activeIdx.set(idx)}
									style={{
										flex: 1,
										alignItems: "center",
										gap: 8,
										cursor: "pointer",
									}}
								>
									<Text
										style={{
											fontSize: 13.5,
											fontWeight: selected() ? "800" : "600",
											color: selected() ? "#FFFFFF" : "rgba(255,255,255,0.72)",
											...WIDGET_NUM,
										}}
									>
										{`${d.temp}°`}
									</Text>
									<View
										style={{
											width: 24,
											height: barH,
											borderRadius: 999,
											backgroundColor: selected() ? "#FFFFFF" : "rgba(255,255,255,0.22)",
											boxShadow: selected() ? "0 6px 16px rgba(0,0,0,0.22)" : undefined,
										}}
									/>
									<Text
										style={{
											fontSize: 11,
											fontWeight: "700",
											letterSpacing: 0.5,
											color: selected() ? "#FFFFFF" : "rgba(255,255,255,0.60)",
											fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
										}}
									>
										{d.day}
									</Text>
								</View>
							);
						})}
					</View>
				</View>
			</View>
		);
	}

	return (
		<View testID={props.testID ?? "weather-card"} style={shellStyle}>
			{ceramicSky}
			{faceplate}
		</View>
	);
}
