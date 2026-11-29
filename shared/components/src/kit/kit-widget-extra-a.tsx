// 桌面小组件（睡眠 / 屏幕时间 / 阅读 / 健身三环 / 股票行情）：
// 全部支持 4×4 (small) 与 8×4 (medium) 双尺寸差异化排版 + 浅色/深色双主题自适应。

import { Canvas, Text, View, signal, type JSX } from "nsh";
import { WIDGET_NUM, type WidgetSize } from "./kit-widget";
import { widgetShell, widgetTheme } from "./kit-widget-theme";

// ============================================================================
// 1. SleepCard (4×4 平均卧床 + 7日悬浮柱 · 8×4 左统计与作息 + 右高清 7日柱图)
// ============================================================================

const SLEEP_DAYS = [
	{ day: "F", start: 0.25, end: 0.68, hrs: 6, mins: 12 },
	{ day: "S", start: 0.30, end: 0.80, hrs: 7, mins: 15 },
	{ day: "S", start: 0.28, end: 0.72, hrs: 6, mins: 25 },
	{ day: "M", start: 0.22, end: 0.65, hrs: 6, mins: 18 },
	{ day: "T", start: 0.20, end: 0.70, hrs: 6, mins: 54 },
	{ day: "W", start: 0.26, end: 0.64, hrs: 5, mins: 48 },
	{ day: "T", start: 0.24, end: 0.72, hrs: 6, mins: 58 },
] as const;

function BedBadge(): JSX.Element {
	return (
		<View style={{ width: 38, height: 38, borderRadius: 999, backgroundColor: "#40B6C2", alignItems: "center", justifyContent: "center" }}>
			<Canvas
				style={{ width: 22, height: 22 }}
				draw={(ctx) => {
					ctx.clearRect(0, 0, 22, 22);
					ctx.strokeStyle = "#FFFFFF";
					ctx.fillStyle = "#FFFFFF";
					ctx.lineWidth = 1.8;
					ctx.lineCap = "round";
					ctx.beginPath();
					ctx.moveTo(3, 8);
					ctx.lineTo(3, 16);
					ctx.moveTo(3, 13);
					ctx.lineTo(19, 13);
					ctx.moveTo(19, 11);
					ctx.lineTo(19, 16);
					ctx.stroke();
					ctx.beginPath();
					ctx.arc(7, 10, 1.8, 0, Math.PI * 2);
					ctx.fill();
					ctx.beginPath();
					ctx.roundRect(10, 9.2, 8.5, 3, 1.5);
					ctx.fill();
				}}
			/>
		</View>
	);
}

export function SleepCard(props: { size?: WidgetSize; testID?: string } = {}): JSX.Element {
	const size = props.size ?? "small";
	const selectedIdx = signal<number | null>(null);
	const displayHrs = () => (selectedIdx() === null ? 6 : SLEEP_DAYS[selectedIdx()!]!.hrs);
	const displayMins = () => (selectedIdx() === null ? 27 : SLEEP_DAYS[selectedIdx()!]!.mins);

	const renderChart = (chartH: number, barW: number) => (
		<View style={{ gap: 6, flex: 1, justifyContent: "flex-end" }}>
			<View style={{ height: chartH, position: "relative", justifyContent: "space-between" }}>
				{(["00", "05", "10"] as const).map((tick) => (
					<View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
						<View style={{ flex: 1, height: 1, backgroundColor: widgetTheme().hairline }} />
						<Text style={{ fontSize: 10.5, fontWeight: "600", color: widgetTheme().fgMuted, width: 18, ...WIDGET_NUM }}>
							{tick}
						</Text>
					</View>
				))}
				<View style={{ position: "absolute", left: 0, right: 26, top: 4, bottom: 4, flexDirection: "row", justifyContent: "space-around", alignItems: "stretch" }}>
					{SLEEP_DAYS.map((d, i) => {
						const active = () => selectedIdx() === i;
						const topPct = Math.round(d.start * 100);
						const hPct = Math.round((d.end - d.start) * 100);
						return (
							<View
								role="button"
								accessibilityLabel={`睡眠柱 ${d.day}`}
								onPress={() => selectedIdx.set(selectedIdx() === i ? null : i)}
								style={{ width: 28, height: "100%", alignItems: "center", cursor: "pointer" }}
							>
								<View
									style={{
										position: "absolute",
										top: `${topPct}%`,
										height: `${hPct}%`,
										width: barW,
										borderRadius: 999,
										backgroundColor: active() ? "#5AD3DF" : "#40B6C2",
									}}
								/>
							</View>
						);
					})}
				</View>
			</View>
			<View style={{ flexDirection: "row", paddingRight: 26, justifyContent: "space-around" }}>
				{SLEEP_DAYS.map((d, i) => (
					<Text style={{ fontSize: 11, fontWeight: selectedIdx() === i ? "700" : "600", color: selectedIdx() === i ? "#40B6C2" : widgetTheme().fgMuted }}>
						{d.day}
					</Text>
				))}
			</View>
		</View>
	);

	if (size === "medium") {
		return (
			<View testID={props.testID ?? "sleep-card"} style={{ ...widgetShell("medium"), flexDirection: "row", padding: 24, gap: 24 }}>
				<View style={{ width: 224, justifyContent: "space-between" }}>
					<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
						<Text style={{ fontSize: 11.5, fontWeight: "700", letterSpacing: 0.9, color: "#40B6C2" }}>AVG TIME IN BED</Text>
						<BedBadge />
					</View>
					<View style={{ gap: 4 }}>
						<View style={{ flexDirection: "row", alignItems: "baseline", gap: 4 }}>
							<Text style={{ fontSize: 36, lineHeight: 40, fontWeight: "700", color: widgetTheme().fg, ...WIDGET_NUM }}>{String(displayHrs())}</Text>
							<Text style={{ fontSize: 16, fontWeight: "600", color: widgetTheme().fgSub }}>hr</Text>
							<Text style={{ fontSize: 36, lineHeight: 40, fontWeight: "700", color: widgetTheme().fg, ...WIDGET_NUM }}>{String(displayMins())}</Text>
							<Text style={{ fontSize: 16, fontWeight: "600", color: widgetTheme().fgSub }}>min</Text>
						</View>
						<Text style={{ fontSize: 12.5, fontWeight: "500", color: widgetTheme().fgMuted }}>5–11 Nov 2021</Text>
					</View>
					<View style={{ flexDirection: "row", justifyContent: "space-between", borderTopWidth: 1, borderTopColor: widgetTheme().hairline, paddingTop: 12 }}>
						<View>
							<Text style={{ fontSize: 10.5, fontWeight: "700", color: widgetTheme().fgMuted }}>BEDTIME</Text>
							<Text style={{ fontSize: 16, fontWeight: "700", color: widgetTheme().fg, ...WIDGET_NUM }}>23:45</Text>
						</View>
						<View style={{ alignItems: "flex-end" }}>
							<Text style={{ fontSize: 10.5, fontWeight: "700", color: widgetTheme().fgMuted }}>WAKE UP</Text>
							<Text style={{ fontSize: 16, fontWeight: "700", color: widgetTheme().fg, ...WIDGET_NUM }}>06:30</Text>
						</View>
					</View>
				</View>
				<View style={{ width: 1, backgroundColor: widgetTheme().hairline, marginVertical: 4 }} />
				{renderChart(214, 12)}
			</View>
		);
	}

	return (
		<View testID={props.testID ?? "sleep-card"} style={{ ...widgetShell("small"), padding: 22, justifyContent: "space-between" }}>
			<View style={{ flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between" }}>
				<View style={{ gap: 4 }}>
					<Text style={{ fontSize: 11.5, fontWeight: "700", letterSpacing: 0.8, color: "#40B6C2" }}>AVG TIME IN BED</Text>
					<View style={{ flexDirection: "row", alignItems: "baseline", gap: 4 }}>
						<Text style={{ fontSize: 28, lineHeight: 32, fontWeight: "700", color: widgetTheme().fg, ...WIDGET_NUM }}>{String(displayHrs())}</Text>
						<Text style={{ fontSize: 15, fontWeight: "600", color: widgetTheme().fgSub }}>hr</Text>
						<Text style={{ fontSize: 28, lineHeight: 32, fontWeight: "700", color: widgetTheme().fg, ...WIDGET_NUM }}>{String(displayMins())}</Text>
						<Text style={{ fontSize: 15, fontWeight: "600", color: widgetTheme().fgSub }}>min</Text>
					</View>
					<Text style={{ fontSize: 12, fontWeight: "500", color: widgetTheme().fgMuted }}>5–11 Nov 2021</Text>
				</View>
				<BedBadge />
			</View>
			{renderChart(112, 9)}
		</View>
	);
}

// ============================================================================
// 2. ScreenTimeCard (4×4 应用排行 · 8×4 左每日分布柱 + 右应用排行)
// ============================================================================

const SCREEN_MODES = [
	{
		label: "Today",
		total: "3h 10m",
		bars: [0.42, 0.65, 0.50, 0.78, 0.60, 0.88, 0.54],
		apps: [
			{ name: "Sketch", time: "1h 37m", pct: 82, kind: "sketch" as const },
			{ name: "Things", time: "52m", pct: 46, kind: "things" as const },
			{ name: "Figma", time: "41m", pct: 36, kind: "figma" as const },
		],
	},
	{
		label: "Daily Avg",
		total: "4h 05m",
		bars: [0.58, 0.72, 0.64, 0.84, 0.70, 0.76, 0.68],
		apps: [
			{ name: "Sketch", time: "1h 54m", pct: 88, kind: "sketch" as const },
			{ name: "Things", time: "1h 02m", pct: 52, kind: "things" as const },
			{ name: "Figma", time: "1h 09m", pct: 58, kind: "figma" as const },
		],
	},
] as const;

function MiniAppGlyph(props: { kind: "sketch" | "things" | "figma" }): JSX.Element {
	return (
		<Canvas
			style={{ width: 32, height: 32, flexShrink: 0 }}
			draw={(ctx) => {
				ctx.clearRect(0, 0, 32, 32);
				if (props.kind === "sketch") {
					ctx.fillStyle = "#FDB300";
					ctx.beginPath();
					ctx.moveTo(16, 4);
					ctx.lineTo(28, 12);
					ctx.lineTo(16, 28);
					ctx.lineTo(4, 12);
					ctx.closePath();
					ctx.fill();
					ctx.fillStyle = "#EA6C00";
					ctx.beginPath();
					ctx.moveTo(4, 12);
					ctx.lineTo(28, 12);
					ctx.lineTo(16, 28);
					ctx.closePath();
					ctx.fill();
					ctx.fillStyle = "#FDAD00";
					ctx.beginPath();
					ctx.moveTo(10, 12);
					ctx.lineTo(22, 12);
					ctx.lineTo(16, 28);
					ctx.closePath();
					ctx.fill();
					return;
				}
				if (props.kind === "things") {
					ctx.fillStyle = "#2F80ED";
					ctx.beginPath();
					ctx.roundRect(2, 2, 28, 28, 7);
					ctx.fill();
					ctx.fillStyle = "#FFFFFF";
					ctx.beginPath();
					ctx.roundRect(6, 6, 20, 20, 4);
					ctx.fill();
					ctx.strokeStyle = "#1E293B";
					ctx.lineWidth = 2.4;
					ctx.lineCap = "round";
					ctx.lineJoin = "round";
					ctx.beginPath();
					ctx.moveTo(11, 16.5);
					ctx.lineTo(14.5, 20);
					ctx.lineTo(21, 12);
					ctx.stroke();
					return;
				}
				ctx.fillStyle = "#1E1E1E";
				ctx.beginPath();
				ctx.roundRect(2, 2, 28, 28, 7);
				ctx.fill();
				const dots: [number, number, string][] = [
					[13, 10, "#F24E1E"],
					[19, 10, "#FF7262"],
					[13, 16, "#A259FF"],
					[19, 16, "#1ABCFE"],
					[13, 22, "#0ACF83"],
				];
				for (const [x, y, col] of dots) {
					ctx.fillStyle = col;
					ctx.beginPath();
					ctx.arc(x, y, 3.1, 0, Math.PI * 2);
					ctx.fill();
				}
			}}
		/>
	);
}

export function ScreenTimeCard(props: { size?: WidgetSize; testID?: string } = {}): JSX.Element {
	const size = props.size ?? "small";
	const modeIdx = signal(0);
	const mode = () => SCREEN_MODES[modeIdx()]!;

	if (size === "medium") {
		const days = ["M", "T", "W", "T", "F", "S", "S"];
		return (
			<View
				testID={props.testID ?? "screen-time-card"}
				role="button"
				accessibilityLabel="屏幕使用时间卡，点击切换今日与日均"
				onPress={() => modeIdx.set((modeIdx() + 1) % SCREEN_MODES.length)}
				style={{ ...widgetShell("medium"), flexDirection: "row", padding: 24, gap: 24, cursor: "pointer" }}
			>
				<View style={{ width: 240, justifyContent: "space-between" }}>
					<View style={{ gap: 2 }}>
						<Text style={{ fontSize: 11.5, fontWeight: "700", letterSpacing: 1, color: widgetTheme().fgMuted }}>
							{`SCREEN TIME · ${mode().label.toUpperCase()}`}
						</Text>
						<Text style={{ fontSize: 34, lineHeight: 38, fontWeight: "700", color: widgetTheme().fg, ...WIDGET_NUM }}>
							{mode().total}
						</Text>
					</View>

					<View style={{ gap: 6 }}>
						<View style={{ height: 110, flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", paddingHorizontal: 4 }}>
							{mode().bars.map((v, i) => (
								<View
									style={{
										width: 18,
										height: Math.round(v * 106),
										borderRadius: 6,
										backgroundColor: i === 5 ? "#0A84FF" : widgetTheme().track,
									}}
								/>
							))}
						</View>
						<View style={{ flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 8 }}>
							{days.map((d) => (
								<Text style={{ fontSize: 11, fontWeight: "600", color: widgetTheme().fgMuted }}>{d}</Text>
							))}
						</View>
					</View>
				</View>

				<View style={{ width: 1, backgroundColor: widgetTheme().hairline, marginVertical: 4 }} />

				<View style={{ flex: 1, justifyContent: "space-between" }}>
					<Text style={{ fontSize: 11.5, fontWeight: "700", letterSpacing: 1, color: widgetTheme().fgMuted }}>MOST USED</Text>
					<View style={{ gap: 16 }}>
						{mode().apps.map((app) => (
							<View style={{ gap: 6 }}>
								<View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
									<MiniAppGlyph kind={app.kind} />
									<Text style={{ flex: 1, fontSize: 16, fontWeight: "600", color: widgetTheme().fg }}>{app.name}</Text>
									<Text style={{ fontSize: 14.5, fontWeight: "600", color: widgetTheme().fgSub, ...WIDGET_NUM }}>{app.time}</Text>
								</View>
								<View style={{ height: 5, borderRadius: 999, backgroundColor: widgetTheme().track, overflow: "hidden" }}>
									<View style={{ width: `${app.pct}%`, height: 5, borderRadius: 999, backgroundColor: "#0A84FF" }} />
								</View>
							</View>
						))}
					</View>
				</View>
			</View>
		);
	}

	return (
		<View
			testID={props.testID ?? "screen-time-card"}
			role="button"
			accessibilityLabel="屏幕使用时间卡，点击切换今日与日均"
			onPress={() => modeIdx.set((modeIdx() + 1) % SCREEN_MODES.length)}
			style={{ ...widgetShell("small"), padding: 22, justifyContent: "space-between", cursor: "pointer" }}
		>
			<View style={{ gap: 14 }}>
				{mode().apps.map((app) => (
					<View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
						<MiniAppGlyph kind={app.kind} />
						<Text style={{ flex: 1, fontSize: 17, fontWeight: "600", color: widgetTheme().fg }}>{app.name}</Text>
						<Text style={{ fontSize: 15, fontWeight: "500", color: widgetTheme().fgSub, ...WIDGET_NUM }}>{app.time}</Text>
					</View>
				))}
			</View>
			<View style={{ borderTopWidth: 1, borderTopColor: widgetTheme().hairline, paddingTop: 14, flexDirection: "row", alignItems: "baseline", justifyContent: "space-between" }}>
				<Text style={{ fontSize: 12, fontWeight: "700", letterSpacing: 0.6, color: widgetTheme().fgMuted }}>{mode().label.toUpperCase()}</Text>
				<Text style={{ fontSize: 30, lineHeight: 34, fontWeight: "700", color: widgetTheme().fg, ...WIDGET_NUM }}>{mode().total}</Text>
			</View>
		</View>
	);
}

// ============================================================================
// 3. BookCard (4×4 精装书封 + 进度 · 8×4 左大书封 + 右章节摘要与每日目标)
// ============================================================================

const BOOKS = [
	{ title: "Gestalt Principles", author: "Rudolf Arnheim", chapter: "Ch. 4 · Visual Balance", quote: "Every visual pattern is a dynamic field of forces.", pct: 64, left: "42 mins left", spine: "#4A6260", cover: "#5D7875" },
	{ title: "The Design of Everyday Things", author: "Don Norman", chapter: "Ch. 2 · Affordances", quote: "Good design is actually a lot harder to notice than poor design.", pct: 82, left: "18 mins left", spine: "#3B4A6B", cover: "#4F628B" },
] as const;

function BookCoverArt(props: { cover: string; spine: string; w: number; h: number }): JSX.Element {
	return (
		<Canvas
			style={{ width: props.w, height: props.h, flexShrink: 0 }}
			draw={(ctx) => {
				const s = props.w / 88;
				ctx.clearRect(0, 0, props.w, props.h);
				ctx.save();
				ctx.scale(s, s);
				ctx.fillStyle = "rgba(0,0,0,0.20)";
				ctx.beginPath();
				ctx.roundRect(6, 8, 78, 110, 6);
				ctx.fill();

				const g = ctx.createLinearGradient(4, 4, 82, 114);
				g.addColorStop(0, props.cover);
				g.addColorStop(1, props.spine);
				ctx.fillStyle = g;
				ctx.beginPath();
				ctx.roundRect(4, 4, 78, 110, 6);
				ctx.fill();

				ctx.fillStyle = "rgba(0,0,0,0.22)";
				ctx.fillRect(11, 4, 2.5, 110);
				ctx.fillStyle = "rgba(255,255,255,0.18)";
				ctx.fillRect(13.5, 4, 1.5, 110);

				ctx.fillStyle = "rgba(255,255,255,0.85)";
				ctx.fillRect(24, 28, 42, 3.5);
				ctx.fillStyle = "rgba(255,255,255,0.52)";
				ctx.fillRect(24, 36, 28, 2.5);

				ctx.strokeStyle = "rgba(255,255,255,0.26)";
				ctx.lineWidth = 1;
				ctx.beginPath();
				ctx.arc(46, 76, 16, 0, Math.PI * 2);
				ctx.stroke();
				ctx.restore();
			}}
		/>
	);
}

export function BookCard(props: { size?: WidgetSize; testID?: string } = {}): JSX.Element {
	const size = props.size ?? "small";
	const idx = signal(0);
	const b = () => BOOKS[idx()]!;

	if (size === "medium") {
		return (
			<View
				testID={props.testID ?? "book-card"}
				role="button"
				accessibilityLabel="阅读进度卡，点击切换书籍"
				onPress={() => idx.set((idx() + 1) % BOOKS.length)}
				style={{ ...widgetShell("medium"), flexDirection: "row", padding: 24, gap: 24, alignItems: "center", cursor: "pointer" }}
			>
				<BookCoverArt cover={b().cover} spine={b().spine} w={156} h={216} />
				<View style={{ flex: 1, height: "100%", justifyContent: "space-between", paddingVertical: 4 }}>
					<View style={{ gap: 4 }}>
						<Text style={{ fontSize: 11.5, fontWeight: "700", letterSpacing: 1, color: widgetTheme().fgMuted }}>
							{`READING NOW · ${b().chapter.toUpperCase()}`}
						</Text>
						<Text style={{ fontSize: 22, lineHeight: 26, fontWeight: "700", color: widgetTheme().fg }}>{b().title}</Text>
						<Text style={{ fontSize: 13.5, fontWeight: "500", color: widgetTheme().fgSub }}>{b().author}</Text>
					</View>

					<View style={{ padding: 12, borderRadius: 14, backgroundColor: widgetTheme().tileBg }}>
						<Text style={{ fontSize: 13, lineHeight: 18, fontWeight: "500", color: widgetTheme().fgSub }}>
							{`“${b().quote}”`}
						</Text>
					</View>

					<View style={{ gap: 8 }}>
						<View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" }}>
							<Text style={{ fontSize: 28, fontWeight: "700", color: widgetTheme().fg, ...WIDGET_NUM }}>{`${b().pct}%`}</Text>
							<Text style={{ fontSize: 12.5, fontWeight: "600", color: widgetTheme().fgSub }}>{b().left}</Text>
						</View>
						<View style={{ height: 7, borderRadius: 999, backgroundColor: widgetTheme().track, overflow: "hidden" }}>
							<View style={{ width: `${b().pct}%`, height: 7, borderRadius: 999, backgroundColor: b().cover }} />
						</View>
					</View>
				</View>
			</View>
		);
	}

	return (
		<View
			testID={props.testID ?? "book-card"}
			role="button"
			accessibilityLabel="电子书阅读进度卡，点击切换书籍"
			onPress={() => idx.set((idx() + 1) % BOOKS.length)}
			style={{ ...widgetShell("small"), padding: 22, justifyContent: "space-between", cursor: "pointer" }}
		>
			<View style={{ flexDirection: "row", gap: 16, alignItems: "center" }}>
				<BookCoverArt cover={b().cover} spine={b().spine} w={88} h={122} />
				<View style={{ flex: 1, minWidth: 0, gap: 6 }}>
					<Text style={{ fontSize: 11, fontWeight: "700", letterSpacing: 0.8, color: widgetTheme().fgMuted }}>READING NOW</Text>
					<Text style={{ fontSize: 18, lineHeight: 22, fontWeight: "700", color: widgetTheme().fg }}>{b().title}</Text>
					<Text style={{ fontSize: 13, fontWeight: "500", color: widgetTheme().fgSub, numberOfLines: 1 }}>{b().author}</Text>
				</View>
			</View>
			<View style={{ gap: 10 }}>
				<View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between" }}>
					<Text style={{ fontSize: 28, lineHeight: 32, fontWeight: "700", color: widgetTheme().fg, ...WIDGET_NUM }}>{`${b().pct}%`}</Text>
					<Text style={{ fontSize: 12.5, fontWeight: "500", color: widgetTheme().fgSub }}>{b().left}</Text>
				</View>
				<View style={{ height: 6, borderRadius: 999, backgroundColor: widgetTheme().track, overflow: "hidden" }}>
					<View style={{ width: `${b().pct}%`, height: 6, borderRadius: 999, backgroundColor: b().cover }} />
				</View>
			</View>
		</View>
	);
}

// ============================================================================
// 4. ActivityCard (4×4 发光三环 · 8×4 左大三环 + 右三项条形进度与步数)
// ============================================================================

export function ActivityCard(props: { size?: WidgetSize; testID?: string } = {}): JSX.Element {
	const size = props.size ?? "small";
	const boost = signal(0);
	const move = () => Math.min(600, 520 + boost() * 25);
	const ex = () => Math.min(45, 28 + boost() * 4);
	const stand = () => Math.min(12, 10 + (boost() % 3));

	const renderRings = (box: number) => (
		<Canvas
			style={{ width: box, height: box }}
			draw={(ctx) => {
				const th = widgetTheme();
				const cx = box / 2;
				const cy = box / 2;
				const scale = box / 152;
				ctx.clearRect(0, 0, box, box);
				ctx.save();
				ctx.scale(scale, scale);

				const rings: [number, number, string, string][] = [
					[64, move() / 600, "#FA114F", th.isDark ? "rgba(250,17,79,0.22)" : "rgba(250,17,79,0.15)"],
					[46, ex() / 30, "#92E82A", th.isDark ? "rgba(146,232,42,0.22)" : "rgba(146,232,42,0.18)"],
					[28, stand() / 12, "#00D4FF", th.isDark ? "rgba(0,212,255,0.22)" : "rgba(0,212,255,0.18)"],
				];
				for (const [r, pct, col, track] of rings) {
					ctx.lineWidth = 14;
					ctx.lineCap = "round";
					ctx.strokeStyle = track;
					ctx.beginPath();
					ctx.arc(76, 76, r, 0, Math.PI * 2);
					ctx.stroke();

					ctx.strokeStyle = col;
					ctx.beginPath();
					ctx.arc(76, 76, r, -Math.PI / 2, -Math.PI / 2 + Math.min(1, pct) * Math.PI * 2);
					ctx.stroke();
				}
				ctx.restore();
			}}
		/>
	);

	if (size === "medium") {
		return (
			<View
				testID={props.testID ?? "activity-card"}
				role="button"
				accessibilityLabel="健身三环卡，点击增加运动量"
				onPress={() => boost.set((boost() + 1) % 4)}
				style={{ ...widgetShell("medium"), flexDirection: "row", padding: 24, gap: 26, alignItems: "center", cursor: "pointer" }}
			>
				{renderRings(228)}
				<View style={{ flex: 1, height: "100%", justifyContent: "space-between", paddingVertical: 4 }}>
					<Text style={{ fontSize: 11.5, fontWeight: "700", letterSpacing: 1, color: widgetTheme().fgMuted }}>ACTIVITY RINGS</Text>
					<View style={{ gap: 14 }}>
						{[
							{ label: "MOVE", val: `${move()} / 600 CAL`, pct: Math.min(100, Math.round((move() / 600) * 100)), col: "#FA114F" },
							{ label: "EXERCISE", val: `${ex()} / 30 MIN`, pct: Math.min(100, Math.round((ex() / 30) * 100)), col: "#82D616" },
							{ label: "STAND", val: `${stand()} / 12 HRS`, pct: Math.min(100, Math.round((stand() / 12) * 100)), col: "#00C7EE" },
						].map((r) => (
							<View style={{ gap: 5 }}>
								<View style={{ flexDirection: "row", justifyContent: "space-between" }}>
									<Text style={{ fontSize: 11.5, fontWeight: "700", color: r.col }}>{r.label}</Text>
									<Text style={{ fontSize: 13.5, fontWeight: "700", color: widgetTheme().fg, ...WIDGET_NUM }}>{r.val}</Text>
								</View>
								<View style={{ height: 6, borderRadius: 999, backgroundColor: widgetTheme().track, overflow: "hidden" }}>
									<View style={{ width: `${r.pct}%`, height: 6, borderRadius: 999, backgroundColor: r.col }} />
								</View>
							</View>
						))}
					</View>
					<View style={{ flexDirection: "row", justifyContent: "space-between", borderTopWidth: 1, borderTopColor: widgetTheme().hairline, paddingTop: 10 }}>
						<Text style={{ fontSize: 12.5, fontWeight: "600", color: widgetTheme().fgSub, ...WIDGET_NUM }}>8,420 Steps</Text>
						<Text style={{ fontSize: 12.5, fontWeight: "600", color: widgetTheme().fgSub, ...WIDGET_NUM }}>6.1 km</Text>
					</View>
				</View>
			</View>
		);
	}

	return (
		<View
			testID={props.testID ?? "activity-card"}
			role="button"
			accessibilityLabel="健身三环卡，点击增加运动量"
			onPress={() => boost.set((boost() + 1) % 4)}
			style={{ ...widgetShell("small"), padding: 20, justifyContent: "space-between", cursor: "pointer" }}
		>
			<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
				{renderRings(152)}
				<View style={{ gap: 10, alignItems: "flex-end" }}>
					<View style={{ alignItems: "flex-end" }}>
						<Text style={{ fontSize: 10.5, fontWeight: "700", color: "#FA114F" }}>MOVE</Text>
						<Text style={{ fontSize: 18, fontWeight: "700", color: widgetTheme().fg, ...WIDGET_NUM }}>{`${move()}`}</Text>
					</View>
					<View style={{ alignItems: "flex-end" }}>
						<Text style={{ fontSize: 10.5, fontWeight: "700", color: "#82D616" }}>EXERCISE</Text>
						<Text style={{ fontSize: 18, fontWeight: "700", color: widgetTheme().fg, ...WIDGET_NUM }}>{`${ex()}m`}</Text>
					</View>
					<View style={{ alignItems: "flex-end" }}>
						<Text style={{ fontSize: 10.5, fontWeight: "700", color: "#00C7EE" }}>STAND</Text>
						<Text style={{ fontSize: 18, fontWeight: "700", color: widgetTheme().fg, ...WIDGET_NUM }}>{`${stand()}h`}</Text>
					</View>
				</View>
			</View>
			<View style={{ borderTopWidth: 1, borderTopColor: widgetTheme().hairline, paddingTop: 12, flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
				<Text style={{ fontSize: 13, fontWeight: "700", color: widgetTheme().fg }}>Activity</Text>
				<Text style={{ fontSize: 12.5, fontWeight: "600", color: widgetTheme().fgSub, ...WIDGET_NUM }}>{`${move()}/600 CAL`}</Text>
			</View>
		</View>
	);
}

// ============================================================================
// 5. StocksCard (4×4 单股平滑曲线 · 8×4 左主股大曲线 + 右自选股列表)
// ============================================================================

const STOCKS = [
	{ symbol: "AAPL", name: "Apple Inc.", price: "228.45", delta: "+2.41%", up: true, pts: [0.35, 0.42, 0.38, 0.50, 0.48, 0.62, 0.58, 0.70, 0.66, 0.82, 0.88] },
	{ symbol: "NVDA", name: "NVIDIA Corp.", price: "136.20", delta: "+4.18%", up: true, pts: [0.22, 0.30, 0.28, 0.45, 0.52, 0.48, 0.68, 0.74, 0.72, 0.86, 0.94] },
	{ symbol: "TSLA", name: "Tesla, Inc.", price: "249.80", delta: "-1.35%", up: false, pts: [0.78, 0.72, 0.75, 0.64, 0.60, 0.66, 0.52, 0.48, 0.50, 0.42, 0.36] },
] as const;

function SmoothSparkline(props: { pts: readonly number[]; up: boolean; w: number; h: number }): JSX.Element {
	return (
		<Canvas
			style={{ width: props.w, height: props.h }}
			draw={(ctx) => {
				const { pts, up, w, h } = props;
				const col = up ? "#34C759" : "#FF3B30";
				ctx.clearRect(0, 0, w, h);

				const xy = pts.map((v, i) => [6 + (i / (pts.length - 1)) * (w - 14), h - 10 - v * (h - 22)] as const);

				const traceSmooth = () => {
					ctx.moveTo(xy[0]![0], xy[0]![1]);
					for (let i = 0; i < xy.length - 1; i++) {
						const [x0, y0] = xy[i]!;
						const [x1, y1] = xy[i + 1]!;
						const mx = (x0 + x1) / 2;
						ctx.bezierCurveTo(mx, y0, mx, y1, x1, y1);
					}
				};

				const grad = ctx.createLinearGradient(0, 0, 0, h);
				grad.addColorStop(0, up ? "rgba(52,199,89,0.28)" : "rgba(255,59,48,0.28)");
				grad.addColorStop(1, "rgba(0,0,0,0)");
				ctx.fillStyle = grad;
				ctx.beginPath();
				traceSmooth();
				ctx.lineTo(xy[xy.length - 1]![0], h - 4);
				ctx.lineTo(xy[0]![0], h - 4);
				ctx.closePath();
				ctx.fill();

				ctx.strokeStyle = col;
				ctx.lineWidth = 2.6;
				ctx.lineCap = "round";
				ctx.beginPath();
				traceSmooth();
				ctx.stroke();

				const [lx, ly] = xy[xy.length - 1]!;
				ctx.fillStyle = col;
				ctx.beginPath();
				ctx.arc(lx, ly, 4.5, 0, Math.PI * 2);
				ctx.fill();
			}}
		/>
	);
}

export function StocksCard(props: { size?: WidgetSize; testID?: string } = {}): JSX.Element {
	const size = props.size ?? "small";
	const idx = signal(0);
	const s = () => STOCKS[idx()]!;

	if (size === "medium") {
		return (
			<View testID={props.testID ?? "stocks-card"} style={{ ...widgetShell("medium"), flexDirection: "row", padding: 22, gap: 22 }}>
				<View style={{ width: 286, justifyContent: "space-between" }}>
					<View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" }}>
						<View>
							<Text style={{ fontSize: 22, fontWeight: "800", color: widgetTheme().fg }}>{s().symbol}</Text>
							<Text style={{ fontSize: 12.5, fontWeight: "500", color: widgetTheme().fgSub }}>{s().name}</Text>
						</View>
						<View style={{ paddingHorizontal: 10, height: 24, borderRadius: 999, backgroundColor: s().up ? "rgba(52,199,89,0.16)" : "rgba(255,59,48,0.16)", alignItems: "center", justifyContent: "center" }}>
							<Text style={{ fontSize: 12, fontWeight: "700", color: s().up ? "#34C759" : "#FF3B30", ...WIDGET_NUM }}>{s().delta}</Text>
						</View>
					</View>
					<SmoothSparkline pts={s().pts} up={s().up} w={286} h={118} />
					<Text style={{ fontSize: 30, fontWeight: "700", color: widgetTheme().fg, ...WIDGET_NUM }}>{`$${s().price}`}</Text>
				</View>

				<View style={{ width: 1, backgroundColor: widgetTheme().hairline, marginVertical: 4 }} />

				<View style={{ flex: 1, justifyContent: "space-between" }}>
					<Text style={{ fontSize: 11.5, fontWeight: "700", letterSpacing: 1, color: widgetTheme().fgMuted }}>WATCHLIST</Text>
					<View style={{ gap: 10 }}>
						{STOCKS.map((st, i) => {
							const active = () => idx() === i;
							return (
								<View
									role="button"
									accessibilityLabel={`选择股票 ${st.symbol}`}
									onPress={() => idx.set(i)}
									style={{
										flexDirection: "row",
										alignItems: "center",
										justifyContent: "space-between",
										padding: 12,
										borderRadius: 14,
										backgroundColor: active() ? widgetTheme().tileActiveBg : widgetTheme().tileBg,
										cursor: "pointer",
									}}
								>
									<View>
										<Text style={{ fontSize: 15, fontWeight: "800", color: widgetTheme().fg }}>{st.symbol}</Text>
										<Text style={{ fontSize: 11.5, fontWeight: "500", color: widgetTheme().fgSub }}>{st.name}</Text>
									</View>
									<View style={{ alignItems: "flex-end", gap: 2 }}>
										<Text style={{ fontSize: 14.5, fontWeight: "700", color: widgetTheme().fg, ...WIDGET_NUM }}>{`$${st.price}`}</Text>
										<Text style={{ fontSize: 12, fontWeight: "700", color: st.up ? "#34C759" : "#FF3B30", ...WIDGET_NUM }}>{st.delta}</Text>
									</View>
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
			testID={props.testID ?? "stocks-card"}
			role="button"
			accessibilityLabel="股票迷你行情卡，点击切换标的"
			onPress={() => idx.set((idx() + 1) % STOCKS.length)}
			style={{ ...widgetShell("small"), padding: 22, justifyContent: "space-between", cursor: "pointer" }}
		>
			<View style={{ flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between" }}>
				<View style={{ gap: 2 }}>
					<Text style={{ fontSize: 22, fontWeight: "800", color: widgetTheme().fg, letterSpacing: -0.4 }}>{s().symbol}</Text>
					<Text style={{ fontSize: 12.5, fontWeight: "500", color: widgetTheme().fgSub }}>{s().name}</Text>
				</View>
				<View style={{ paddingHorizontal: 10, height: 26, borderRadius: 999, backgroundColor: s().up ? "rgba(52,199,89,0.16)" : "rgba(255,59,48,0.16)", alignItems: "center", justifyContent: "center" }}>
					<Text style={{ fontSize: 12.5, fontWeight: "700", color: s().up ? "#34C759" : "#FF3B30", ...WIDGET_NUM }}>{s().delta}</Text>
				</View>
			</View>
			<SmoothSparkline pts={s().pts} up={s().up} w={256} h={96} />
			<View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between" }}>
				<Text style={{ fontSize: 32, lineHeight: 36, fontWeight: "700", color: widgetTheme().fg, letterSpacing: -0.6, ...WIDGET_NUM }}>{`$${s().price}`}</Text>
				<Text style={{ fontSize: 12, fontWeight: "600", color: widgetTheme().fgMuted }}>NASDAQ</Text>
			</View>
		</View>
	);
}
