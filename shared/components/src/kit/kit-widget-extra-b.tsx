// 桌面小组件（智能家居 / 快捷指令 / 习惯打卡热力图 / 呼吸冥想）：
// 全部支持 4×4 (small) 与 8×4 (medium) 双尺寸差异化排版 + 浅色/深色双主题自适应。

import { Canvas, Text, View, signal, type JSX } from "nsh";
import { WIDGET_NUM, type WidgetSize } from "./kit-widget";
import { widgetShell, widgetTheme } from "./kit-widget-theme";

// ============================================================================
// 1. HomeCard (4×4 2×2 房间控制 · 8×4 2×4 全屋场景面板)
// ============================================================================

const HOME_TILES = [
	{ id: "light", title: "Living Room", onText: "80%", offText: "Off", color: "#FF9F0A", glyph: "bulb" as const },
	{ id: "ac", title: "Climate", onText: "24°C", offText: "Off", color: "#32ADE6", glyph: "fan" as const },
	{ id: "blinds", title: "Blinds", onText: "Open", offText: "Closed", color: "#34C759", glyph: "blinds" as const },
	{ id: "cinema", title: "Cinema", onText: "Active", offText: "Standby", color: "#AF52DE", glyph: "spark" as const },
	{ id: "desk", title: "Desk Lamp", onText: "Warm", offText: "Off", color: "#FF9F0A", glyph: "bulb" as const },
	{ id: "purifier", title: "Air Purifier", onText: "Auto", offText: "Off", color: "#32ADE6", glyph: "fan" as const },
	{ id: "lock", title: "Front Door", onText: "Locked", offText: "Unlocked", color: "#34C759", glyph: "blinds" as const },
	{ id: "sleep", title: "Good Night", onText: "Ready", offText: "Off", color: "#5E5CE6", glyph: "spark" as const },
] as const;

function HomeGlyph(props: { kind: "bulb" | "fan" | "blinds" | "spark"; color: string }): JSX.Element {
	return (
		<Canvas
			style={{ width: 22, height: 22 }}
			draw={(ctx) => {
				ctx.clearRect(0, 0, 22, 22);
				ctx.strokeStyle = props.color;
				ctx.fillStyle = props.color;
				ctx.lineWidth = 1.8;
				ctx.lineCap = "round";
				ctx.lineJoin = "round";

				if (props.kind === "bulb") {
					ctx.beginPath();
					ctx.arc(11, 9, 5, 0, Math.PI * 2);
					ctx.stroke();
					ctx.beginPath();
					ctx.moveTo(8.5, 16.5);
					ctx.lineTo(13.5, 16.5);
					ctx.moveTo(9.5, 19);
					ctx.lineTo(12.5, 19);
					ctx.stroke();
					return;
				}
				if (props.kind === "fan") {
					ctx.beginPath();
					ctx.arc(11, 11, 2, 0, Math.PI * 2);
					ctx.fill();
					for (let i = 0; i < 4; i++) {
						const a = (i * Math.PI) / 2;
						ctx.beginPath();
						ctx.arc(11 + Math.cos(a) * 4.8, 11 + Math.sin(a) * 4.8, 2.9, 0, Math.PI * 2);
						ctx.stroke();
					}
					return;
				}
				if (props.kind === "blinds") {
					ctx.beginPath();
					ctx.roundRect(3.5, 3.5, 15, 15, 2.5);
					ctx.stroke();
					ctx.beginPath();
					ctx.moveTo(3.5, 8.5);
					ctx.lineTo(18.5, 8.5);
					ctx.moveTo(3.5, 13.5);
					ctx.lineTo(18.5, 13.5);
					ctx.stroke();
					return;
				}
				ctx.beginPath();
				ctx.moveTo(11, 2.5);
				ctx.lineTo(13.3, 8.7);
				ctx.lineTo(19.5, 11);
				ctx.lineTo(13.3, 13.3);
				ctx.lineTo(11, 19.5);
				ctx.lineTo(8.7, 13.3);
				ctx.lineTo(2.5, 11);
				ctx.lineTo(8.7, 8.7);
				ctx.closePath();
				ctx.fill();
			}}
		/>
	);
}

export function HomeCard(props: { size?: WidgetSize; testID?: string } = {}): JSX.Element {
	const size = props.size ?? "small";
	const state = signal<Record<string, boolean>>({
		light: true,
		ac: true,
		blinds: false,
		cinema: false,
		desk: true,
		purifier: true,
		lock: true,
		sleep: false,
	});
	const toggle = (id: string) => {
		const cur = state();
		state.set({ ...cur, [id]: !cur[id] });
	};

	const cols = size === "medium" ? 4 : 2;
	const visible = HOME_TILES.slice(0, cols * 2);

	return (
		<View testID={props.testID ?? "home-card"} style={{ ...widgetShell(size, true), padding: 16, gap: 12 }}>
			{[0, cols].map((start) => (
				<View style={{ flex: 1, flexDirection: "row", gap: 12 }}>
					{visible.slice(start, start + cols).map((tile) => {
						const on = () => !!state()[tile.id];
						return (
							<View
								role="button"
								accessibilityLabel={`${tile.title} 开关`}
								onPress={() => toggle(tile.id)}
								style={{
									flex: 1,
									borderRadius: 18,
									padding: 14,
									justifyContent: "space-between",
									backgroundColor: on() ? widgetTheme().bg : widgetTheme().tileBg,
									borderWidth: 1,
									borderColor: on() ? tile.color : widgetTheme().hairline,
									cursor: "pointer",
								}}
							>
								<View style={{ width: 34, height: 34, borderRadius: 999, backgroundColor: on() ? tile.color : widgetTheme().pillBg, alignItems: "center", justifyContent: "center" }}>
									<HomeGlyph kind={tile.glyph} color={on() ? "#FFFFFF" : widgetTheme().fgSub} />
								</View>
								<View style={{ gap: 2 }}>
									<Text style={{ fontSize: 13.5, fontWeight: "700", color: widgetTheme().fg, numberOfLines: 1 }}>{tile.title}</Text>
									<Text style={{ fontSize: 11.5, fontWeight: "600", color: on() ? tile.color : widgetTheme().fgMuted }}>
										{on() ? tile.onText : tile.offText}
									</Text>
								</View>
							</View>
						);
					})}
				</View>
			))}
		</View>
	);
}

// ============================================================================
// 2. ShortcutsCard (4×4 2×2 四色块 · 8×4 2×4 八项高频自动化)
// ============================================================================

const SHORTCUTS = [
	{ id: "focus", title: "Focus Mode", bg: "#5E5CE6", icon: "☾" },
	{ id: "note", title: "Quick Note", bg: "#FF9F0A", icon: "✎" },
	{ id: "home", title: "Go Home", bg: "#34C759", icon: "➤" },
	{ id: "trans", title: "Translate", bg: "#0A84FF", icon: "文" },
	{ id: "timer", title: "25m Timer", bg: "#FF375F", icon: "⏱" },
	{ id: "scan", title: "Scan Doc", bg: "#32ADE6", icon: "⊞" },
	{ id: "water", title: "Log Water", bg: "#30B0C7", icon: "💧" },
	{ id: "music", title: "Lo-Fi Radio", bg: "#AF52DE", icon: "♪" },
] as const;

export function ShortcutsCard(props: { size?: WidgetSize; testID?: string } = {}): JSX.Element {
	const size = props.size ?? "small";
	const lastRun = signal<string | null>(null);
	const cols = size === "medium" ? 4 : 2;
	const visible = SHORTCUTS.slice(0, cols * 2);

	return (
		<View testID={props.testID ?? "shortcuts-card"} style={{ ...widgetShell(size), padding: 16, gap: 12 }}>
			{[0, cols].map((start) => (
				<View style={{ flex: 1, flexDirection: "row", gap: 12 }}>
					{visible.slice(start, start + cols).map((item) => {
						const ran = () => lastRun() === item.id;
						return (
							<View
								role="button"
								accessibilityLabel={`快捷指令 ${item.title}`}
								onPress={() => lastRun.set(ran() ? null : item.id)}
								style={{
									flex: 1,
									borderRadius: 18,
									padding: 14,
									justifyContent: "space-between",
									backgroundColor: item.bg,
									cursor: "pointer",
								}}
							>
								<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
									<Text style={{ fontSize: 20, fontWeight: "700", color: "#FFFFFF" }}>{item.icon}</Text>
									<If when={ran()}>
										<Text style={{ fontSize: 11, fontWeight: "800", color: "rgba(255,255,255,0.92)" }}>✓</Text>
									</If>
								</View>
								<Text style={{ fontSize: 14, lineHeight: 18, fontWeight: "700", color: "#FFFFFF", numberOfLines: 1 }}>
									{item.title}
								</Text>
							</View>
						);
					})}
				</View>
			))}
		</View>
	);
}

// ============================================================================
// 3. HabitCard (4×4 5×7 热力图 · 8×4 5×14 双月热力图 + 月度统计)
// ============================================================================

const HEATMAP_70: number[] = [
	1, 2, 3, 2, 0, 2, 3, 2, 3, 1, 2, 3, 2, 3,
	2, 3, 1, 3, 2, 1, 2, 3, 2, 2, 3, 1, 3, 2,
	0, 2, 3, 3, 2, 3, 2, 1, 3, 3, 2, 2, 3, 3,
	2, 1, 2, 3, 3, 2, 3, 2, 2, 3, 3, 2, 1, 3,
	3, 2, 3, 2, 3, 3, 2, 3, 2, 3, 3, 2, 3, 2,
];

export function HabitCard(props: { size?: WidgetSize; testID?: string } = {}): JSX.Element {
	const size = props.size ?? "small";
	const checkedToday = signal(true);
	const streak = () => (checkedToday() ? 14 : 13);

	const cellColor = (lvl: number, isDark: boolean) => {
		if (lvl === 0) return isDark ? "rgba(255,255,255,0.08)" : "#ECEEF2";
		if (lvl === 1) return isDark ? "rgba(48,209,88,0.32)" : "#B7EFC5";
		if (lvl === 2) return isDark ? "rgba(48,209,88,0.62)" : "#52D17A";
		return "#30D158";
	};

	const cols = size === "medium" ? 14 : 7;

	return (
		<View
			testID={props.testID ?? "habit-card"}
			role="button"
			accessibilityLabel="习惯打卡热力图卡，点击切换今日打卡"
			onPress={() => checkedToday.set(!checkedToday())}
			style={{ ...widgetShell(size), padding: 22, justifyContent: "space-between", cursor: "pointer" }}
		>
			<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
				<View style={{ gap: 2 }}>
					<Text style={{ fontSize: 11.5, fontWeight: "700", letterSpacing: 0.9, color: "#30D158" }}>DAILY READING</Text>
					<Text style={{ fontSize: 20, fontWeight: "700", color: widgetTheme().fg }}>{`${streak()} Day Streak`}</Text>
				</View>
				<View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
					<If when={size === "medium"}>
						<Text style={{ fontSize: 13, fontWeight: "600", color: widgetTheme().fgSub, ...WIDGET_NUM }}>
							62 / 70 Days · 89%
						</Text>
					</If>
					<View style={{ width: 30, height: 30, borderRadius: 999, backgroundColor: checkedToday() ? "#30D158" : widgetTheme().pillBg, alignItems: "center", justifyContent: "center" }}>
						<Text style={{ fontSize: 14, fontWeight: "800", color: checkedToday() ? "#FFFFFF" : widgetTheme().fgMuted }}>✓</Text>
					</View>
				</View>
			</View>

			<View style={{ gap: 7 }}>
				{[0, 1, 2, 3, 4].map((row) => (
					<View style={{ flexDirection: "row", justifyContent: "space-between" }}>
						{HEATMAP_70.slice(row * 14, row * 14 + cols).map((v, col) => {
							const isToday = row === 4 && col === cols - 1;
							const level = isToday ? (checkedToday() ? 3 : 0) : v;
							return (
								<View
									style={{
										width: size === "medium" ? 32 : 28,
										height: 22,
										borderRadius: 6,
										backgroundColor: cellColor(level, widgetTheme().isDark),
										borderWidth: isToday ? 1.5 : 0,
										borderColor: isToday ? widgetTheme().fg : "transparent",
									}}
								/>
							);
						})}
					</View>
				))}
			</View>

			<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
				<Text style={{ fontSize: 12, fontWeight: "500", color: widgetTheme().fgSub }}>
					{size === "medium" ? "Last 10 Weeks · 30 mins daily goal" : "Last 35 days"}
				</Text>
				<Text style={{ fontSize: 12, fontWeight: "600", color: checkedToday() ? "#30D158" : widgetTheme().fgMuted }}>
					{checkedToday() ? "Done Today" : "Tap to Check In"}
				</Text>
			</View>
		</View>
	);
}

// ============================================================================
// 4. MindfulnessCard (4×4 呼吸花瓣 · 8×4 左花瓣 + 右时长选择与今日静心)
// ============================================================================

const DURATIONS = ["1 MIN", "3 MIN", "5 MIN"] as const;

export function MindfulnessCard(props: { size?: WidgetSize; testID?: string } = {}): JSX.Element {
	const size = props.size ?? "small";
	const active = signal(false);
	const durIdx = signal(0);

	const renderLotus = (box: number) => (
		<Canvas
			style={{ width: box, height: box }}
			draw={(ctx) => {
				const expanded = active();
				const scale = box / 156;
				const petals = 8;
				const dist = expanded ? 28 : 20;
				const pr = expanded ? 38 : 34;

				ctx.clearRect(0, 0, box, box);
				ctx.save();
				ctx.scale(scale, scale);

				for (let i = 0; i < petals; i++) {
					const a = (i / petals) * Math.PI * 2;
					const px = 78 + Math.cos(a) * dist;
					const py = 78 + Math.sin(a) * dist;
					const g = ctx.createRadialGradient(px, py, 2, px, py, pr);
					g.addColorStop(0, "rgba(72, 219, 228, 0.54)");
					g.addColorStop(1, "rgba(28, 168, 184, 0.14)");
					ctx.fillStyle = g;
					ctx.beginPath();
					ctx.arc(px, py, pr, 0, Math.PI * 2);
					ctx.fill();
				}

				ctx.fillStyle = "rgba(255,255,255,0.68)";
				ctx.beginPath();
				ctx.arc(78, 78, expanded ? 12 : 8, 0, Math.PI * 2);
				ctx.fill();
				ctx.restore();
			}}
		/>
	);

	const bg = () => (widgetTheme().isDark ? "#0D1F24" : "#EFF9FA");

	if (size === "medium") {
		return (
			<View
				testID={props.testID ?? "mindfulness-card"}
				style={{ ...widgetShell("medium"), backgroundColor: bg(), flexDirection: "row", padding: 24, gap: 24, alignItems: "center" }}
			>
				<View role="button" accessibilityLabel="呼吸花瓣" onPress={() => active.set(!active())} style={{ cursor: "pointer" }}>
					{renderLotus(220)}
				</View>
				<View style={{ flex: 1, height: "100%", justifyContent: "space-between", paddingVertical: 6 }}>
					<View style={{ gap: 4 }}>
						<Text style={{ fontSize: 11.5, fontWeight: "700", letterSpacing: 1, color: "#32B8C6" }}>MINDFULNESS</Text>
						<Text style={{ fontSize: 28, fontWeight: "700", color: widgetTheme().fg }}>
							{active() ? "Inhale Slowly…" : "Breathe"}
						</Text>
						<Text style={{ fontSize: 13.5, fontWeight: "500", color: widgetTheme().fgSub }}>
							Take a quiet moment to focus on your breath.
						</Text>
					</View>

					<View style={{ flexDirection: "row", gap: 8 }}>
						{DURATIONS.map((label, i) => {
							const sel = () => durIdx() === i;
							return (
								<View
									role="button"
									accessibilityLabel={`呼吸时长 ${label}`}
									onPress={() => durIdx.set(i)}
									style={{
										paddingHorizontal: 12,
										height: 30,
										borderRadius: 999,
										backgroundColor: sel() ? "#32B8C6" : widgetTheme().pillBg,
										alignItems: "center",
										justifyContent: "center",
										cursor: "pointer",
									}}
								>
									<Text style={{ fontSize: 12, fontWeight: "700", color: sel() ? "#FFFFFF" : widgetTheme().fg, ...WIDGET_NUM }}>
										{label}
									</Text>
								</View>
							);
						})}
					</View>

					<View
						role="button"
						accessibilityLabel={active() ? "停止呼吸" : "开始呼吸"}
						onPress={() => active.set(!active())}
						style={{
							height: 38,
							borderRadius: 999,
							backgroundColor: "#32B8C6",
							alignItems: "center",
							justifyContent: "center",
							cursor: "pointer",
						}}
					>
						<Text style={{ fontSize: 14, fontWeight: "700", color: "#FFFFFF" }}>
							{active() ? "Stop Session" : `Start ${DURATIONS[durIdx()]}`}
						</Text>
					</View>
				</View>
			</View>
		);
	}

	return (
		<View
			testID={props.testID ?? "mindfulness-card"}
			role="button"
			accessibilityLabel="呼吸冥想专注卡，点击开始或结束呼吸"
			onPress={() => active.set(!active())}
			style={{ ...widgetShell("small"), backgroundColor: bg(), padding: 22, justifyContent: "space-between", cursor: "pointer" }}
		>
			<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
				<Text style={{ fontSize: 12, fontWeight: "700", letterSpacing: 0.9, color: "#32B8C6" }}>MINDFULNESS</Text>
				<Text style={{ fontSize: 12, fontWeight: "700", color: widgetTheme().fgSub, ...WIDGET_NUM }}>{DURATIONS[durIdx()]}</Text>
			</View>
			<View style={{ alignItems: "center", justifyContent: "center" }}>{renderLotus(156)}</View>
			<View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between" }}>
				<Text style={{ fontSize: 22, fontWeight: "700", color: widgetTheme().fg }}>{active() ? "Inhale…" : "Breathe"}</Text>
				<Text style={{ fontSize: 13, fontWeight: "600", color: "#32B8C6" }}>{active() ? "Tap to Stop" : "Start"}</Text>
			</View>
		</View>
	);
}
