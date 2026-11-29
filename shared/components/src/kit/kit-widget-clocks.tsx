// 核心融合桌面小组件（时钟 / 秒表 / 日程 / 天气）：
// 全部支持 4×4 (small) 与 8×4 (medium) 双尺寸差异化排版 + 浅色/深色双主题自适应。
// - ClockCard:     4×4 可一键切换「1 城大表盘 / 4 城四表盘」；8×4 左主表盘 + 右四城数字时刻栏
// - StopwatchCard: 4×4 精密秒表表盘；8×4 左表盘 + 右数字读数/计次列表/控制钮
// - ScheduleCard:  4×4 单日大日期卡（18 Tuesday）；8×4 左日程列表 + 右交互月历
// - WeatherCard:   4×4 温度 + 彩虹 UV 刻度条；8×4 立体积云 + 6 日交互预报条

import { Canvas, Text, View, signal, type JSX } from "nsh";
import { WIDGET_NUM, WIDGET_SIZE, type WidgetSize } from "./kit-widget";
import { WidgetModePill, widgetShell, widgetTheme } from "./kit-widget-theme";

// ============================================================================
// 1. ClockCard (4×4 单盘/四盘可切换 · 8×4 主表盘 + 多城时刻)
// ============================================================================

const WORLD_CITIES = [
	{ code: "HKG", name: "HONG KONG", label: "Hong Kong", delta: "+8 HRS", shortDelta: "+8", meridiem: "PM", hour: 22, minute: 9, second: 24, isDay: false },
	{ code: "NYC", name: "NEW YORK", label: "New York", delta: "-5 HRS", shortDelta: "-5", meridiem: "AM", hour: 9, minute: 9, second: 24, isDay: true },
	{ code: "LON", name: "LONDON", label: "London", delta: "+0 HRS", shortDelta: "+0", meridiem: "PM", hour: 14, minute: 9, second: 24, isDay: true },
	{ code: "TYO", name: "TOKYO", label: "Tokyo", delta: "+9 HRS", shortDelta: "+9", meridiem: "PM", hour: 23, minute: 9, second: 24, isDay: false },
] as const;

function drawAnalogFace(
	ctx: Parameters<NonNullable<Parameters<typeof Canvas>[0]["draw"]>>[0],
	cx: number,
	cy: number,
	r: number,
	hour: number,
	minute: number,
	second: number,
	topLabel: string,
	bottomLabel: string,
	faceLight: boolean,
	compact: boolean,
) {
	const fg = faceLight ? "#1C1C1E" : "#F5F5F7";
	const sub = faceLight ? "#86868B" : "rgba(255,255,255,0.46)";
	const tickMinor = faceLight ? "rgba(28,28,30,0.24)" : "rgba(255,255,255,0.28)";

	// 表盘底面 + 轻微内影感
	ctx.fillStyle = faceLight ? "#FFFFFF" : "#0A0A0D";
	ctx.beginPath();
	ctx.arc(cx, cy, r, 0, Math.PI * 2);
	ctx.fill();

	ctx.strokeStyle = faceLight ? "rgba(0,0,0,0.06)" : "rgba(255,255,255,0.09)";
	ctx.lineWidth = 1;
	ctx.stroke();

	// 60 精密刻度
	for (let i = 0; i < 60; i++) {
		const a = (i / 60) * Math.PI * 2 - Math.PI / 2;
		const major = i % 5 === 0;
		const inner = major ? r - (compact ? 7.5 : 10) : r - (compact ? 4 : 5);
		ctx.strokeStyle = major ? fg : tickMinor;
		ctx.lineWidth = major ? (compact ? 1.4 : 1.9) : 0.85;
		ctx.beginPath();
		ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
		ctx.lineTo(cx + Math.cos(a) * (r - 2), cy + Math.sin(a) * (r - 2));
		ctx.stroke();
	}

	ctx.textAlign = "center";
	ctx.textBaseline = "middle";
	if (compact) {
		ctx.fillStyle = fg;
		ctx.font = "700 9.5px -apple-system, BlinkMacSystemFont, sans-serif";
		ctx.fillText("12", cx, cy - r + 15);
		ctx.fillStyle = sub;
		ctx.font = "700 10.5px -apple-system, BlinkMacSystemFont, sans-serif";
		ctx.fillText(bottomLabel, cx, cy + 18);
	} else {
		ctx.fillStyle = fg;
		ctx.font = "600 15.5px -apple-system, BlinkMacSystemFont, sans-serif";
		for (let n = 1; n <= 12; n++) {
			const a = (n / 12) * Math.PI * 2 - Math.PI / 2;
			const nr = r - 23;
			ctx.fillText(String(n), cx + Math.cos(a) * nr, cy + Math.sin(a) * nr);
		}
		ctx.fillStyle = sub;
		ctx.font = "700 11.5px -apple-system, BlinkMacSystemFont, sans-serif";
		ctx.fillText(topLabel, cx, cy - 28);
		ctx.fillText(bottomLabel, cx, cy + 31);
	}

	// 指针角度
	const hr12 = hour % 12;
	const hrA = ((hr12 + minute / 60) / 12) * Math.PI * 2 - Math.PI / 2;
	const minA = (minute / 60) * Math.PI * 2 - Math.PI / 2;
	const secA = (second / 60) * Math.PI * 2 - Math.PI / 2;

	const hrLen = r * 0.48;
	const minLen = r * 0.72;
	const secLen = r * 0.84;

	// 细连接柄 + 圆润胶囊主针
	ctx.strokeStyle = fg;
	ctx.lineCap = "round";
	ctx.lineWidth = compact ? 2.8 : 5;
	ctx.beginPath();
	ctx.moveTo(cx + Math.cos(hrA) * (compact ? 4 : 10), cy + Math.sin(hrA) * (compact ? 4 : 10));
	ctx.lineTo(cx + Math.cos(hrA) * hrLen, cy + Math.sin(hrA) * hrLen);
	ctx.stroke();

	ctx.lineWidth = compact ? 2.1 : 3.6;
	ctx.beginPath();
	ctx.moveTo(cx + Math.cos(minA) * (compact ? 4 : 10), cy + Math.sin(minA) * (compact ? 4 : 10));
	ctx.lineTo(cx + Math.cos(minA) * minLen, cy + Math.sin(minA) * minLen);
	ctx.stroke();

	if (!compact) {
		ctx.lineWidth = 1.8;
		ctx.beginPath();
		ctx.moveTo(cx, cy);
		ctx.lineTo(cx + Math.cos(hrA) * 12, cy + Math.sin(hrA) * 12);
		ctx.moveTo(cx, cy);
		ctx.lineTo(cx + Math.cos(minA) * 12, cy + Math.sin(minA) * 12);
		ctx.stroke();
	}

	// 红色秒针
	ctx.strokeStyle = "#FF3B30";
	ctx.lineWidth = compact ? 1.15 : 1.5;
	ctx.beginPath();
	ctx.moveTo(cx - Math.cos(secA) * (compact ? 9 : 15), cy - Math.sin(secA) * (compact ? 9 : 15));
	ctx.lineTo(cx + Math.cos(secA) * secLen, cy + Math.sin(secA) * secLen);
	ctx.stroke();

	ctx.fillStyle = "#FF3B30";
	ctx.beginPath();
	ctx.arc(cx, cy, compact ? 2.6 : 3.8, 0, Math.PI * 2);
	ctx.fill();
	ctx.fillStyle = faceLight ? "#FFFFFF" : "#0A0A0D";
	ctx.beginPath();
	ctx.arc(cx, cy, compact ? 1.1 : 1.6, 0, Math.PI * 2);
	ctx.fill();
}

export function ClockCard(props: { size?: WidgetSize; testID?: string } = {}): JSX.Element {
	const size = props.size ?? "small";
	const quadMode = signal(false); // 4×4 下：false = 单城大表盘, true = 四城四表盘
	const cityIdx = signal(0);
	const city = () => WORLD_CITIES[cityIdx()]!;
	const p2 = (n: number) => (n < 10 ? `0${n}` : `${n}`);

	if (size === "medium") {
		return (
			<View
				testID={props.testID ?? "clock-card"}
				style={{
					...widgetShell("medium", true),
					flexDirection: "row",
					alignItems: "center",
					padding: 20,
					gap: 22,
				}}
			>
				{/* 左半：大表盘 */}
				<View
					role="button"
					accessibilityLabel="切换主表盘城市"
					onPress={() => cityIdx.set((cityIdx() + 1) % WORLD_CITIES.length)}
					style={{ width: 244, height: 260, alignItems: "center", justifyContent: "center", cursor: "pointer" }}
				>
					<Canvas
						style={{ width: 244, height: 244 }}
						draw={(ctx) => {
							const th = widgetTheme();
							const c = city();
							ctx.clearRect(0, 0, 244, 244);
							drawAnalogFace(
								ctx,
								122,
								122,
								112,
								c.hour,
								c.minute,
								c.second,
								th.isDark ? c.code : c.meridiem,
								c.shortDelta,
								!th.isDark,
								false,
							);
						}}
					/>
				</View>

				{/* 右半：四城数字时刻列表 */}
				<View style={{ flex: 1, height: "100%", justifyContent: "space-between", paddingVertical: 4 }}>
					<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
						<Text style={{ fontSize: 11.5, fontWeight: "700", letterSpacing: 1, color: widgetTheme().fgMuted }}>
							WORLD CLOCK
						</Text>
						<Text style={{ fontSize: 11.5, fontWeight: "600", color: widgetTheme().fgSub }}>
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
										backgroundColor: selected() ? widgetTheme().bg : "transparent",
										borderWidth: 1,
										borderColor: selected() ? widgetTheme().hairline : "transparent",
										cursor: "pointer",
									}}
								>
									<View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
										<View
											style={{
												width: 7,
												height: 7,
												borderRadius: 999,
												backgroundColor: c.isDay ? "#FF9F0A" : "#6366F1",
											}}
										/>
										<View>
											<Text style={{ fontSize: 15, fontWeight: "600", color: widgetTheme().fg }}>
												{c.label}
											</Text>
											<Text style={{ fontSize: 11.5, fontWeight: "500", color: widgetTheme().fgSub }}>
												{`Today · ${c.delta}`}
											</Text>
										</View>
									</View>
									<Text style={{ fontSize: 22, fontWeight: "600", color: widgetTheme().fg, ...WIDGET_NUM }}>
										{`${p2(c.hour)}:${p2(c.minute)}`}
									</Text>
								</View>
							);
						})}
					</View>
				</View>
			</View>
		);
	}

	// 4×4：单盘 / 四盘可一键切换
	return (
		<View
			testID={props.testID ?? "clock-card"}
			style={{
				...widgetShell("small", true),
				alignItems: "center",
				justifyContent: "center",
			}}
		>
			<View
				role="button"
				accessibilityLabel="模拟时钟表盘，点击切换城市"
				onPress={() => cityIdx.set((cityIdx() + 1) % WORLD_CITIES.length)}
				style={{ width: 300, height: 300, alignItems: "center", justifyContent: "center", cursor: "pointer" }}
			>
				<Canvas
					style={{ width: 300, height: 300 }}
					draw={(ctx) => {
						const th = widgetTheme();
						ctx.clearRect(0, 0, 300, 300);

						if (quadMode()) {
							const centers: [number, number][] = [
								[84, 96],
								[216, 96],
								[84, 220],
								[216, 220],
							];
							WORLD_CITIES.forEach((c, i) => {
								const [cx, cy] = centers[i]!;
								drawAnalogFace(
									ctx,
									cx,
									cy,
									52,
									c.hour,
									c.minute,
									c.second,
									"12",
									c.code,
									!th.isDark || c.isDay,
									true,
								);
							});
						} else {
							const c = city();
							drawAnalogFace(
								ctx,
								150,
								152,
								104,
								c.hour,
								c.minute,
								c.second,
								th.isDark ? c.code : c.meridiem,
								c.shortDelta,
								!th.isDark,
								false,
							);
						}
					}}
				/>
			</View>

			{/* 顶栏：左侧城市名 + 右侧「1城 / 4城」切换胶囊 */}
			<View
				style={{
					position: "absolute",
					left: 16,
					right: 16,
					top: 14,
					flexDirection: "row",
					alignItems: "center",
					justifyContent: "space-between",
				}}
			>
				<Text style={{ fontSize: 11, fontWeight: "700", letterSpacing: 0.9, color: widgetTheme().fgSub }}>
					{quadMode() ? "WORLD" : city().name}
				</Text>
				<WidgetModePill
					options={["1 城", "4 城"]}
					active={quadMode() ? 1 : 0}
					onToggle={() => quadMode.set(!quadMode())}
				/>
			</View>
		</View>
	);
}

// ============================================================================
// 2. StopwatchCard (4×4 表盘 · 8×4 表盘 + 计次与控制栏)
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

	const renderDial = (box: number, radius: number) => (
		<Canvas
			style={{ width: box, height: box }}
			draw={(ctx) => {
				const th = widgetTheme();
				const cx = box / 2;
				const cy = box / 2;
				ctx.clearRect(0, 0, box, box);

				const bgGrad = ctx.createRadialGradient(cx, cy - 16, 8, cx, cy, radius + 10);
				if (th.isDark) {
					bgGrad.addColorStop(0, "#202024");
					bgGrad.addColorStop(1, "#0B0B0D");
				} else {
					bgGrad.addColorStop(0, "#FFFFFF");
					bgGrad.addColorStop(1, "#F5F5F9");
				}
				ctx.fillStyle = bgGrad;
				ctx.beginPath();
				ctx.arc(cx, cy, radius + 6, 0, Math.PI * 2);
				ctx.fill();

				if (!th.isDark) {
					ctx.strokeStyle = "rgba(0,0,0,0.06)";
					ctx.lineWidth = 1;
					ctx.stroke();
				}

				for (let i = 0; i < 240; i++) {
					const angle = (i / 240) * Math.PI * 2 - Math.PI / 2;
					const isFive = i % 20 === 0;
					const isSec = i % 4 === 0;
					const inner = isFive ? radius - 13 : isSec ? radius - 8.5 : radius - 5;
					ctx.strokeStyle = th.isDark
						? isFive ? "rgba(255,255,255,0.92)" : isSec ? "rgba(255,255,255,0.40)" : "rgba(255,255,255,0.16)"
						: isFive ? "rgba(28,28,30,0.90)" : isSec ? "rgba(28,28,30,0.36)" : "rgba(28,28,30,0.15)";
					ctx.lineWidth = isFive ? 1.9 : isSec ? 1.15 : 0.75;
					ctx.beginPath();
					ctx.moveTo(cx + Math.cos(angle) * inner, cy + Math.sin(angle) * inner);
					ctx.lineTo(cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius);
					ctx.stroke();
				}

				ctx.fillStyle = th.isDark ? "rgba(255,255,255,0.88)" : "#1C1C1E";
				ctx.font = "600 12px -apple-system, BlinkMacSystemFont, sans-serif";
				ctx.textAlign = "center";
				ctx.textBaseline = "middle";
				for (let n = 5; n <= 60; n += 5) {
					const angle = (n / 60) * Math.PI * 2 - Math.PI / 2;
					const nr = radius - 26;
					ctx.fillText(String(n), cx + Math.cos(angle) * nr, cy + Math.sin(angle) * nr);
				}

				// 30 分钟子表盘
				const subCy = cy - radius * 0.32;
				const subR = radius * 0.20;
				for (let i = 0; i < 30; i++) {
					const a = (i / 30) * Math.PI * 2 - Math.PI / 2;
					const major = i % 5 === 0;
					ctx.strokeStyle = th.isDark ? "rgba(255,255,255,0.45)" : "rgba(28,28,30,0.42)";
					ctx.lineWidth = major ? 1.2 : 0.7;
					ctx.beginPath();
					ctx.moveTo(cx + Math.cos(a) * (subR - (major ? 4.5 : 2.5)), subCy + Math.sin(a) * (subR - (major ? 4.5 : 2.5)));
					ctx.lineTo(cx + Math.cos(a) * subR, subCy + Math.sin(a) * subR);
					ctx.stroke();
				}
				const minsAngle = (((elapsed() / 60000) % 30) / 30) * Math.PI * 2 - Math.PI / 2;
				ctx.strokeStyle = "#FF9500";
				ctx.lineWidth = 1.5;
				ctx.lineCap = "round";
				ctx.beginPath();
				ctx.moveTo(cx, subCy);
				ctx.lineTo(cx + Math.cos(minsAngle) * (subR - 5), subCy + Math.sin(minsAngle) * (subR - 5));
				ctx.stroke();

				// 数字读数
				ctx.fillStyle = th.isDark ? "#FFFFFF" : "#1C1C1E";
				ctx.font = "500 19px ui-monospace, SFMono-Regular, Menlo, monospace";
				ctx.fillText(formatStopwatch(elapsed()), cx, cy + radius * 0.34);

				// 橙色秒针
				const secAngle = (((elapsed() / 1000) % 60) / 60) * Math.PI * 2 - Math.PI / 2;
				ctx.strokeStyle = "#FF9500";
				ctx.lineWidth = 2.2;
				ctx.lineCap = "round";
				ctx.beginPath();
				ctx.moveTo(cx - Math.cos(secAngle) * 18, cy - Math.sin(secAngle) * 18);
				ctx.lineTo(cx + Math.cos(secAngle) * (radius - 5), cy + Math.sin(secAngle) * (radius - 5));
				ctx.stroke();

				ctx.fillStyle = "#FF9500";
				ctx.beginPath();
				ctx.arc(cx, cy, 5, 0, Math.PI * 2);
				ctx.fill();
				ctx.fillStyle = th.isDark ? "#161618" : "#FFFFFF";
				ctx.beginPath();
				ctx.arc(cx, cy, 2.2, 0, Math.PI * 2);
				ctx.fill();
			}}
		/>
	);

	if (size === "medium") {
		return (
			<View
				testID={props.testID ?? "stopwatch-card"}
				style={{
					...widgetShell("medium", true),
					flexDirection: "row",
					alignItems: "center",
					padding: 20,
					gap: 24,
				}}
			>
				<View role="button" accessibilityLabel="秒表表盘" onPress={toggle} style={{ cursor: "pointer" }}>
					{renderDial(256, 114)}
				</View>

				<View style={{ flex: 1, height: "100%", justifyContent: "space-between", paddingVertical: 6 }}>
					<View style={{ gap: 4 }}>
						<Text style={{ fontSize: 11.5, fontWeight: "700", letterSpacing: 1, color: widgetTheme().fgMuted }}>
							STOPWATCH
						</Text>
						<Text
							style={{
								fontSize: 38,
								lineHeight: 42,
								fontWeight: "600",
								color: widgetTheme().fg,
								letterSpacing: -1,
								...WIDGET_NUM,
							}}
						>
							{formatStopwatch(elapsed())}
						</Text>
					</View>

					{/* 计次列表 */}
					<View style={{ gap: 6 }}>
						<Each of={laps().map((ms, i) => ({ ms, idx: laps().length - i }))} key={(r) => `${r.idx}-${r.ms}`}>
							{(r) => (
								<View
									style={{
										flexDirection: "row",
										justifyContent: "space-between",
										paddingVertical: 6,
										borderBottomWidth: 1,
										borderBottomColor: widgetTheme().hairline,
									}}
								>
									<Text style={{ fontSize: 13, fontWeight: "600", color: widgetTheme().fgSub }}>
										{`Lap ${r().idx}`}
									</Text>
									<Text style={{ fontSize: 13.5, fontWeight: "600", color: widgetTheme().fg, ...WIDGET_NUM }}>
										{formatStopwatch(r().ms)}
									</Text>
								</View>
							)}
						</Each>
					</View>

					{/* 控制按钮行 */}
					<View style={{ flexDirection: "row", gap: 10 }}>
						<View
							role="button"
							accessibilityLabel={running() ? "暂停秒表" : "开始秒表"}
							onPress={toggle}
							style={{
								flex: 1,
								height: 36,
								borderRadius: 999,
								backgroundColor: running() ? "rgba(255,59,48,0.16)" : "rgba(52,199,89,0.18)",
								alignItems: "center",
								justifyContent: "center",
								cursor: "pointer",
							}}
						>
							<Text style={{ fontSize: 13.5, fontWeight: "700", color: running() ? "#FF3B30" : "#34C759" }}>
								{running() ? "Pause" : "Start"}
							</Text>
						</View>
						<View
							role="button"
							accessibilityLabel={running() ? "计次" : "重置秒表"}
							onPress={lapOrReset}
							style={{
								flex: 1,
								height: 36,
								borderRadius: 999,
								backgroundColor: widgetTheme().pillBg,
								alignItems: "center",
								justifyContent: "center",
								cursor: "pointer",
							}}
						>
							<Text style={{ fontSize: 13.5, fontWeight: "700", color: widgetTheme().fg }}>
								{running() ? "Lap" : "Reset"}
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
				...widgetShell("small", true),
				alignItems: "center",
				justifyContent: "center",
				cursor: "pointer",
			}}
		>
			{renderDial(300, 126)}
		</View>
	);
}

// ============================================================================
// 3. ScheduleCard (4×4 单日大日期 · 8×4 日程列表 + 迷你月历)
// ============================================================================

interface ScheduleItem {
	title: string;
	time: string;
	color: string;
}

const SCHEDULE_BY_DAY: Record<number, ScheduleItem[]> = {
	18: [
		{ title: "Studio Working", time: "ALL-DAY", color: "#7B61FF" },
		{ title: "Google I/O Keynote", time: "17:30 - 19:30", color: "#0A84FF" },
	],
	19: [
		{ title: "Design System Sync", time: "10:00 - 11:00", color: "#34C759" },
		{ title: "Prototype Review", time: "15:00 - 16:30", color: "#FF9F0A" },
	],
	20: [
		{ title: "Product Sprint", time: "ALL-DAY", color: "#0A84FF" },
		{ title: "1:1 with Yuhang", time: "14:00 - 14:45", color: "#FF3B30" },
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
			{ title: "Focus Deep Work", time: "09:30 - 12:00", color: "#7B61FF" },
			{ title: "Weekly Wrap-up", time: "16:00 - 17:00", color: "#34C759" },
		];

	if (size === "small") {
		const weekday = () => WEEKDAY_NAMES[(selectedDay() + 5) % 7]!;
		const mainEvent = () => items()[1] ?? items()[0]!;
		return (
			<View
				testID={props.testID ?? "schedule-card"}
				role="button"
				accessibilityLabel="单日日程卡，点击切换日期"
				onPress={() => selectedDay.set(selectedDay() === 20 ? 18 : selectedDay() + 1)}
				style={{
					...widgetShell("small"),
					padding: 22,
					justifyContent: "space-between",
					cursor: "pointer",
				}}
			>
				<View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
					<Text
						style={{
							fontSize: 54,
							lineHeight: 56,
							fontWeight: "600",
							color: widgetTheme().fg,
							letterSpacing: -1.6,
							...WIDGET_NUM,
						}}
					>
						{String(selectedDay())}
					</Text>
					<View style={{ gap: 2 }}>
						<Text style={{ fontSize: 16, fontWeight: "700", color: "#FF3B30" }}>
							{weekday()}
						</Text>
						<Text style={{ fontSize: 14, fontWeight: "600", color: widgetTheme().fgSub }}>
							May 2021
						</Text>
					</View>
				</View>

				<View style={{ flexDirection: "row", alignItems: "stretch", gap: 12 }}>
					<View style={{ width: 4, borderRadius: 999, backgroundColor: mainEvent().color }} />
					<View style={{ flex: 1, minWidth: 0, gap: 4 }}>
						<Text style={{ fontSize: 18, lineHeight: 22, fontWeight: "600", color: widgetTheme().fg, numberOfLines: 1 }}>
							{mainEvent().title}
						</Text>
						<Text style={{ fontSize: 13.5, fontWeight: "500", color: widgetTheme().fgSub, ...WIDGET_NUM }}>
							{mainEvent().time}
						</Text>
					</View>
				</View>

				<View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
					<View style={{ flexDirection: "row", gap: 4 }}>
						<View style={{ width: 3.5, height: 14, borderRadius: 999, backgroundColor: "#FF453A" }} />
						<View style={{ width: 3.5, height: 14, borderRadius: 999, backgroundColor: "#FFD60A" }} />
						<View style={{ width: 3.5, height: 14, borderRadius: 999, backgroundColor: "#30D158" }} />
					</View>
					<Text style={{ fontSize: 12, fontWeight: "700", letterSpacing: 0.6, color: widgetTheme().fgMuted }}>
						3 MORE ENTRIES
					</Text>
				</View>
			</View>
		);
	}

	return (
		<View
			testID={props.testID ?? "schedule-card"}
			style={{
				...widgetShell("medium"),
				flexDirection: "row",
				padding: 24,
				gap: 24,
			}}
		>
			<View style={{ flex: 1, justifyContent: "space-between", minWidth: 0 }}>
				<View style={{ gap: 16 }}>
					<Text style={{ fontSize: 11.5, fontWeight: "700", letterSpacing: 1.1, color: widgetTheme().fgMuted }}>
						TODAY SCHEDULE
					</Text>

					<View style={{ gap: 14 }}>
						<Each of={items()} key={(it) => `${selectedDay()}-${it.title}`}>
							{(it) => (
								<View style={{ flexDirection: "row", alignItems: "stretch", gap: 12 }}>
									<View style={{ width: 4, borderRadius: 999, backgroundColor: it().color }} />
									<View style={{ flex: 1, gap: 3, minWidth: 0 }}>
										<Text style={{ fontSize: 19, lineHeight: 23, fontWeight: "600", color: widgetTheme().fg, numberOfLines: 1 }}>
											{it().title}
										</Text>
										<Text style={{ fontSize: 13, lineHeight: 17, fontWeight: "500", color: widgetTheme().fgSub, ...WIDGET_NUM }}>
											{it().time}
										</Text>
									</View>
								</View>
							)}
						</Each>
					</View>
				</View>

				<View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
					<View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
						<View style={{ width: 3.5, height: 14, borderRadius: 999, backgroundColor: "#FF453A" }} />
						<View style={{ width: 3.5, height: 14, borderRadius: 999, backgroundColor: "#FFD60A" }} />
						<View style={{ width: 3.5, height: 14, borderRadius: 999, backgroundColor: "#30D158" }} />
					</View>
					<Text style={{ fontSize: 12, fontWeight: "700", letterSpacing: 0.7, color: widgetTheme().fgSub }}>
						3 MORE ENTRIES
					</Text>
				</View>
			</View>

			<View style={{ width: 1, backgroundColor: widgetTheme().hairline, marginVertical: 4 }} />

			<View style={{ width: 244, justifyContent: "space-between" }}>
				<View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", paddingHorizontal: 4 }}>
					<Text style={{ fontSize: 13, fontWeight: "700", letterSpacing: 0.8, color: "#FF3B30" }}>
						MAY 2021
					</Text>
					<Text style={{ fontSize: 12, fontWeight: "600", color: widgetTheme().fgMuted, ...WIDGET_NUM }}>
						{`Day ${selectedDay()}`}
					</Text>
				</View>

				<View style={{ flexDirection: "row", justifyContent: "space-between" }}>
					{WEEKDAYS.map((d) => (
						<View style={{ width: 32, alignItems: "center" }}>
							<Text style={{ fontSize: 11, fontWeight: "700", color: widgetTheme().fgMuted }}>{d}</Text>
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
											backgroundColor: isSelected() ? "#FF3B30" : "transparent",
											cursor: "pointer",
										}}
									>
										<Text
											style={{
												fontSize: 13,
												fontWeight: isSelected() ? "700" : "500",
												color: isSelected() ? "#FFFFFF" : widgetTheme().fg,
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
// 4. WeatherCard (4×4 温度 + 彩虹 UV 条 · 8×4 立体积云 + 六日预报条)
// ============================================================================

interface ForecastDay {
	day: string;
	temp: number;
	hi: number;
	lo: number;
	uv: string;
	uvPos: number;
	cond: string;
	icon: "cloud" | "wind" | "sun";
}

const SHANGHAI_DAYS: readonly ForecastDay[] = [
	{ day: "MON", temp: 21, hi: 26, lo: 18, uv: "2 · Low", uvPos: 0.18, cond: "Mostly Cloudy", icon: "cloud" },
	{ day: "TUE", temp: 22, hi: 27, lo: 19, uv: "3 · Moderate", uvPos: 0.30, cond: "Breezy", icon: "wind" },
	{ day: "WED", temp: 23, hi: 28, lo: 20, uv: "2 · Low", uvPos: 0.18, cond: "Partly Cloudy", icon: "sun" },
	{ day: "THU", temp: 27, hi: 30, lo: 22, uv: "6 · High", uvPos: 0.58, cond: "Sunny", icon: "sun" },
	{ day: "FRI", temp: 24, hi: 28, lo: 20, uv: "4 · Moderate", uvPos: 0.38, cond: "Partly Cloudy", icon: "cloud" },
	{ day: "SAT", temp: 23, hi: 27, lo: 19, uv: "2 · Low", uvPos: 0.22, cond: "Windy", icon: "wind" },
];

function MiniWeatherGlyph(props: { kind: ForecastDay["icon"] }): JSX.Element {
	return (
		<Canvas
			style={{ width: 28, height: 22 }}
			draw={(ctx) => {
				ctx.clearRect(0, 0, 28, 22);
				if (props.kind === "sun") {
					ctx.fillStyle = "#FFFFFF";
					ctx.strokeStyle = "#FFFFFF";
					ctx.lineWidth = 1.6;
					ctx.lineCap = "round";
					ctx.beginPath();
					ctx.arc(14, 11, 4.5, 0, Math.PI * 2);
					ctx.fill();
					for (let i = 0; i < 8; i++) {
						const a = (i * Math.PI) / 4;
						ctx.beginPath();
						ctx.moveTo(14 + Math.cos(a) * 6.8, 11 + Math.sin(a) * 6.8);
						ctx.lineTo(14 + Math.cos(a) * 9.2, 11 + Math.sin(a) * 9.2);
						ctx.stroke();
					}
					return;
				}
				if (props.kind === "wind") {
					ctx.strokeStyle = "rgba(255,255,255,0.92)";
					ctx.lineWidth = 1.7;
					ctx.lineCap = "round";
					ctx.beginPath();
					ctx.moveTo(5, 8);
					ctx.lineTo(18, 8);
					ctx.arc(18, 6, 2, Math.PI / 2, -Math.PI * 0.8, true);
					ctx.stroke();

					ctx.beginPath();
					ctx.moveTo(4, 12);
					ctx.lineTo(22, 12);
					ctx.arc(22, 14.2, 2.2, -Math.PI / 2, Math.PI * 0.8);
					ctx.stroke();

					ctx.beginPath();
					ctx.moveTo(7, 16);
					ctx.lineTo(16, 16);
					ctx.stroke();
					return;
				}
				ctx.fillStyle = "#FFFFFF";
				ctx.beginPath();
				ctx.arc(10.5, 13.5, 4.2, 0, Math.PI * 2);
				ctx.arc(15.2, 10.8, 5.2, 0, Math.PI * 2);
				ctx.arc(19.8, 13.8, 3.8, 0, Math.PI * 2);
				ctx.fillRect(10.5, 12.2, 9.3, 5.4);
				ctx.fill();
			}}
		/>
	);
}

export function WeatherCard(props: { size?: WidgetSize; testID?: string } = {}): JSX.Element {
	const size = props.size ?? "small";
	const activeIdx = signal(2);
	const current = () => SHANGHAI_DAYS[activeIdx()] ?? SHANGHAI_DAYS[2]!;
	const dim = WIDGET_SIZE[size];

	if (size === "small") {
		return (
			<View
				testID={props.testID ?? "weather-card"}
				role="button"
				accessibilityLabel="天气与紫外线卡，点击切换天气"
				onPress={() => activeIdx.set((activeIdx() + 1) % SHANGHAI_DAYS.length)}
				style={{
					...widgetShell("small"),
					backgroundColor: "#4E6275",
					cursor: "pointer",
				}}
			>
				<Canvas
					style={{ position: "absolute", left: 0, top: 0, width: dim.width, height: dim.height }}
					draw={(ctx) => {
						const th = widgetTheme();
						const g = ctx.createLinearGradient(0, 0, dim.width, dim.height);
						if (th.isDark) {
							g.addColorStop(0, "#3D5266");
							g.addColorStop(1, "#233242");
						} else {
							g.addColorStop(0, "#6E859B");
							g.addColorStop(1, "#44586B");
						}
						ctx.fillStyle = g;
						ctx.fillRect(0, 0, dim.width, dim.height);

						const sun = ctx.createRadialGradient(236, 56, 6, 236, 56, 86);
						sun.addColorStop(0, "rgba(255,255,255,0.28)");
						sun.addColorStop(1, "rgba(255,255,255,0)");
						ctx.fillStyle = sun;
						ctx.fillRect(0, 0, dim.width, dim.height);
					}}
				/>

				<View style={{ flex: 1, padding: 24, justifyContent: "space-between" }}>
					<View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" }}>
						<Text style={{ fontSize: 64, lineHeight: 66, fontWeight: "300", color: "#FFFFFF", ...WIDGET_NUM }}>
							{`${current().temp}°`}
						</Text>
						<View style={{ alignItems: "flex-end", gap: 2, marginTop: 6 }}>
							<Text style={{ fontSize: 13, fontWeight: "700", color: "#FFFFFF" }}>Shanghai ➤</Text>
							<Text style={{ fontSize: 11, fontWeight: "600", color: "rgba(255,255,255,0.72)" }}>UV INDEX</Text>
						</View>
					</View>

					<View style={{ gap: 10 }}>
						<Text style={{ fontSize: 17, fontWeight: "600", color: "#FFFFFF" }}>
							{current().uv}
						</Text>
						<Canvas
							style={{ width: 252, height: 14 }}
							draw={(ctx) => {
								ctx.clearRect(0, 0, 252, 14);
								const barGrad = ctx.createLinearGradient(0, 0, 252, 0);
								barGrad.addColorStop(0, "#34D399");
								barGrad.addColorStop(0.35, "#FBBF24");
								barGrad.addColorStop(0.68, "#F97316");
								barGrad.addColorStop(0.88, "#EF4444");
								barGrad.addColorStop(1, "#A855F7");
								ctx.fillStyle = barGrad;
								ctx.beginPath();
								ctx.roundRect(0, 4, 252, 6, 3);
								ctx.fill();

								const dx = Math.max(7, Math.min(245, current().uvPos * 252));
								ctx.fillStyle = "#FFFFFF";
								ctx.beginPath();
								ctx.arc(dx, 7, 5.5, 0, Math.PI * 2);
								ctx.fill();
								ctx.strokeStyle = "rgba(15,23,42,0.35)";
								ctx.lineWidth = 1.5;
								ctx.stroke();
							}}
						/>
					</View>

					<View style={{ gap: 3 }}>
						<Text style={{ fontSize: 18, fontWeight: "600", color: "#FFFFFF" }}>
							{current().cond}
						</Text>
						<Text style={{ fontSize: 14.5, fontWeight: "500", color: "rgba(255,255,255,0.78)", ...WIDGET_NUM }}>
							{`H:${current().hi}°  L:${current().lo}°`}
						</Text>
					</View>
				</View>
			</View>
		);
	}

	return (
		<View
			testID={props.testID ?? "weather-card"}
			style={{
				...widgetShell("medium"),
				backgroundColor: "#4A5E73",
			}}
		>
			<Canvas
				style={{ position: "absolute", left: 0, top: 0, width: dim.width, height: dim.height }}
				draw={(ctx) => {
					const th = widgetTheme();
					const w = dim.width;
					const h = dim.height;
					const grad = ctx.createLinearGradient(0, 0, w * 0.4, h);
					if (th.isDark) {
						grad.addColorStop(0, "#4B6076");
						grad.addColorStop(0.5, "#36485B");
						grad.addColorStop(1, "#253343");
					} else {
						grad.addColorStop(0, "#758CA3");
						grad.addColorStop(0.48, "#586F85");
						grad.addColorStop(1, "#415569");
					}
					ctx.fillStyle = grad;
					ctx.fillRect(0, 0, w, h);

					const shadows: [number, number, number, number][] = [
						[205, 138, 52, 0.28],
						[268, 136, 68, 0.34],
						[330, 132, 60, 0.30],
						[380, 128, 44, 0.22],
					];
					for (const [sx, sy, sr, sa] of shadows) {
						const sg = ctx.createRadialGradient(sx, sy, sr * 0.1, sx, sy, sr);
						sg.addColorStop(0, `rgba(38, 52, 68, ${sa})`);
						sg.addColorStop(1, "rgba(38, 52, 68, 0)");
						ctx.fillStyle = sg;
						ctx.beginPath();
						ctx.arc(sx, sy, sr, 0, Math.PI * 2);
						ctx.fill();
					}

					const puffs: [number, number, number, number][] = [
						[188, 136, 36, 0.45],
						[224, 122, 48, 0.68],
						[266, 106, 58, 0.82],
						[312, 98, 56, 0.86],
						[354, 108, 46, 0.72],
						[386, 118, 34, 0.50],
						[248, 130, 50, 0.76],
						[296, 124, 54, 0.80],
						[340, 126, 44, 0.68],
					];
					for (const [px, py, pr, alpha] of puffs) {
						const cg = ctx.createRadialGradient(px - pr * 0.28, py - pr * 0.32, pr * 0.08, px, py, pr);
						cg.addColorStop(0, `rgba(255,255,255,${alpha})`);
						cg.addColorStop(0.55, `rgba(232,240,248,${alpha * 0.68})`);
						cg.addColorStop(1, "rgba(210,224,238,0)");
						ctx.fillStyle = cg;
						ctx.beginPath();
						ctx.arc(px, py, pr, 0, Math.PI * 2);
						ctx.fill();
					}
				}}
			/>

			<View style={{ flex: 1, padding: 24, justifyContent: "space-between" }}>
				<View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" }}>
					<View style={{ gap: 4 }}>
						<View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
							<Text style={{ fontSize: 22, fontWeight: "600", color: "#FFFFFF" }}>Shanghai</Text>
							<Text style={{ fontSize: 13, color: "rgba(255,255,255,0.85)" }}>➤</Text>
						</View>
						<Text style={{ fontSize: 16, fontWeight: "500", color: "rgba(255,255,255,0.82)" }}>
							{`${current().cond} · UV ${current().uv}`}
						</Text>
					</View>

					<View style={{ alignItems: "flex-end", gap: 2 }}>
						<Text style={{ fontSize: 64, lineHeight: 66, fontWeight: "300", color: "#FFFFFF", ...WIDGET_NUM }}>
							{`${current().temp}°`}
						</Text>
						<Text style={{ fontSize: 14, fontWeight: "500", color: "rgba(255,255,255,0.80)", ...WIDGET_NUM }}>
							{`H ${current().hi}°  L ${current().lo}°`}
						</Text>
					</View>
				</View>

				<View
					style={{
						borderTopWidth: 1,
						borderTopColor: "rgba(255,255,255,0.18)",
						paddingTop: 14,
						flexDirection: "row",
						justifyContent: "space-between",
					}}
				>
					{SHANGHAI_DAYS.map((d, idx) => {
						const selected = () => activeIdx() === idx;
						return (
							<View
								role="button"
								accessibilityLabel={`${d.day} ${d.temp}度`}
								onPress={() => activeIdx.set(idx)}
								style={{
									flex: 1,
									alignItems: "center",
									gap: 6,
									paddingVertical: 6,
									borderRadius: 12,
									backgroundColor: selected() ? "rgba(255,255,255,0.15)" : "transparent",
									cursor: "pointer",
								}}
							>
								<Text
									style={{
										fontSize: 11.5,
										fontWeight: "700",
										letterSpacing: 0.6,
										color: selected() ? "#FFFFFF" : "rgba(255,255,255,0.68)",
									}}
								>
									{d.day}
								</Text>
								<MiniWeatherGlyph kind={d.icon} />
								<Text style={{ fontSize: 16, fontWeight: "600", color: "#FFFFFF", ...WIDGET_NUM }}>
									{`${d.temp}°`}
								</Text>
							</View>
						);
					})}
				</View>
			</View>
		</View>
	);
}
