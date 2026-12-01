// 智能家居、习惯与冥想器物感 Agent 卡片（建筑陶瓷墙面开关板 / 森林绿 LED 打卡点阵 / 磨砂玉石呼吸仪）：
// 一卡一材质、零流水线白底顶栏，支持 4×4 (small) 与 8×4 (medium) 双尺寸。

import { Canvas, Text, View, signal, type JSX } from "nsgo";
import { Icons } from "../Icons";
import { WIDGET_NUM, WIDGET_SIZE, type WidgetSize } from "./kit-widget";

// ============================================================================
// 1. HomeCard (4×4 哑光石瓷 2×2 物理墙面开关板 · 8×4 2×4 全屋开关矩阵)
// ============================================================================

const HOME_TILES = [
	{ id: "light", title: "Living", onText: "80%", offText: "Off", led: "#F59E0B", icon: "sun" as const },
	{ id: "ac", title: "Climate", onText: "24°C", offText: "Off", led: "#0EA5E9", icon: "fan" as const },
	{ id: "blinds", title: "Blinds", onText: "Open", offText: "Closed", led: "#22C55E", icon: "layers" as const },
	{ id: "cinema", title: "Cinema", onText: "On", offText: "Off", led: "#A855F7", icon: "sparkles" as const },
	{ id: "desk", title: "Desk", onText: "Warm", offText: "Off", led: "#F59E0B", icon: "sun" as const },
	{ id: "purifier", title: "Air", onText: "Auto", offText: "Off", led: "#0EA5E9", icon: "fan" as const },
	{ id: "lock", title: "Door", onText: "Locked", offText: "Open", led: "#22C55E", icon: "lock" as const },
	{ id: "sleep", title: "Night", onText: "Ready", offText: "Off", led: "#6366F1", icon: "moon" as const },
] as const;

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
	const dim = WIDGET_SIZE[size];

	return (
		<View
			testID={props.testID ?? "home-card"}
			style={{
				width: dim.width,
				height: dim.height,
				borderRadius: 34,
				backgroundColor: "#E5E4DE",
				padding: 16,
				gap: 12,
				overflow: "hidden",
				boxShadow:
					"inset 0 1px 0 rgba(255,255,255,0.92), 0 0 0 1px rgba(24,24,20,0.09), 0 20px 44px -12px rgba(24,24,20,0.18)",
			}}
		>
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
									borderRadius: 20,
									padding: 15,
									justifyContent: "space-between",
									backgroundColor: on() ? "#FAFAF7" : "#D9D8D1",
									boxShadow: on()
										? "inset 0 1px 0 #FFFFFF, 0 8px 18px -6px rgba(20,20,16,0.18), 0 0 0 1px rgba(20,20,16,0.06)"
										: "inset 0 2px 6px rgba(20,20,16,0.12), inset 0 0 0 1px rgba(20,20,16,0.05)",
									cursor: "pointer",
								}}
							>
								<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
									<Icons name={tile.icon} size={20} color={on() ? "#181816" : "#8A8982"} />
									<View
										style={{
											width: 8,
											height: 8,
											borderRadius: 999,
											backgroundColor: on() ? tile.led : "rgba(24,24,20,0.16)",
											boxShadow: on() ? `0 0 8px ${tile.led}` : undefined,
										}}
									/>
								</View>
								<View style={{ gap: 1 }}>
									<Text style={{ fontSize: 14.5, fontWeight: "700", color: on() ? "#181816" : "#6F6E68", numberOfLines: 1 }}>
										{tile.title}
									</Text>
									<Text style={{ fontSize: 11.5, fontWeight: "700", color: on() ? tile.led : "#8A8982", fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace" }}>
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
// 2. HabitCard (4×4 深森绿 LED 打卡点阵板 · 8×4 十周荧光点阵板)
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
	const dim = WIDGET_SIZE[size];

	const ledColor = (lvl: number) => {
		if (lvl === 0) return "rgba(255,255,255,0.07)";
		if (lvl === 1) return "rgba(36,240,94,0.26)";
		if (lvl === 2) return "rgba(36,240,94,0.58)";
		return "#24F05E";
	};

	const cols = size === "medium" ? 14 : 7;

	return (
		<View
			testID={props.testID ?? "habit-card"}
			role="button"
			accessibilityLabel="习惯打卡热力图卡，点击切换今日打卡"
			onPress={() => checkedToday.set(!checkedToday())}
			style={{
				width: dim.width,
				height: dim.height,
				borderRadius: 34,
				backgroundColor: "#0C1811",
				padding: 24,
				justifyContent: "space-between",
				overflow: "hidden",
				boxShadow:
					"inset 0 1px 0 rgba(36,240,94,0.18), 0 0 0 1px rgba(36,240,94,0.12), 0 22px 48px -12px rgba(2,12,6,0.70)",
				cursor: "pointer",
			}}
		>
			<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
				<View style={{ flexDirection: "row", alignItems: "baseline", gap: 6 }}>
					<Text style={{ fontSize: 42, lineHeight: 44, fontWeight: "800", letterSpacing: -1.8, color: "#FFFFFF", ...WIDGET_NUM }}>
						{String(streak())}
					</Text>
					<Text style={{ fontSize: 14, fontWeight: "700", color: "#24F05E" }}>
						days
					</Text>
				</View>
				<View
					style={{
						width: 38,
						height: 38,
						borderRadius: 999,
						backgroundColor: checkedToday() ? "#24F05E" : "rgba(255,255,255,0.08)",
						alignItems: "center",
						justifyContent: "center",
					}}
				>
					<Icons name="check" size={18} strokeWidth={2.8} color={checkedToday() ? "#06190C" : "rgba(255,255,255,0.38)"} />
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
										borderRadius: 7,
										backgroundColor: ledColor(level),
										borderWidth: isToday ? 1.5 : 0,
										borderColor: isToday ? "#FFFFFF" : "transparent",
									}}
								/>
							);
						})}
					</View>
				))}
			</View>

			<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
				<Text style={{ fontSize: 12, fontWeight: "700", color: "rgba(220,252,231,0.58)", fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace" }}>
					{size === "medium" ? "DAILY READING · 89%" : "DAILY READING"}
				</Text>
				<Text style={{ fontSize: 12, fontWeight: "700", color: checkedToday() ? "#24F05E" : "rgba(220,252,231,0.45)" }}>
					{checkedToday() ? "CHECKED IN" : "TAP TO LOG"}
				</Text>
			</View>
		</View>
	);
}

// ============================================================================
// 3. MindfulnessCard (4×4 磨砂深玉呼吸石 · 8×4 呼吸石 + 时长鹅卵石键)
// ============================================================================

const DURATIONS = ["1 MIN", "3 MIN", "5 MIN"] as const;

export function MindfulnessCard(props: { size?: WidgetSize; testID?: string } = {}): JSX.Element {
	const size = props.size ?? "small";
	const active = signal(false);
	const durIdx = signal(0);
	const dim = WIDGET_SIZE[size];

	const renderLotus = (box: number) => (
		<Canvas
			style={{ width: box, height: box }}
			draw={(ctx) => {
				const expanded = active();
				const scale = box / 180;
				const petals = 8;
				const dist = expanded ? 34 : 23;
				const pr = expanded ? 44 : 38;

				ctx.clearRect(0, 0, box, box);
				ctx.save();
				ctx.scale(scale, scale);

				const aura = ctx.createRadialGradient(90, 90, 8, 90, 90, 86);
				aura.addColorStop(0, "rgba(94, 234, 212, 0.24)");
				aura.addColorStop(1, "rgba(94, 234, 212, 0)");
				ctx.fillStyle = aura;
				ctx.beginPath();
				ctx.arc(90, 90, 86, 0, Math.PI * 2);
				ctx.fill();

				for (let i = 0; i < petals; i++) {
					const a = (i / petals) * Math.PI * 2;
					const px = 90 + Math.cos(a) * dist;
					const py = 90 + Math.sin(a) * dist;
					const g = ctx.createRadialGradient(px, py, 2, px, py, pr);
					g.addColorStop(0, "rgba(153, 246, 228, 0.62)");
					g.addColorStop(1, "rgba(45, 212, 191, 0.14)");
					ctx.fillStyle = g;
					ctx.beginPath();
					ctx.arc(px, py, pr, 0, Math.PI * 2);
					ctx.fill();
				}

				ctx.fillStyle = "rgba(255,255,255,0.82)";
				ctx.beginPath();
				ctx.arc(90, 90, expanded ? 14 : 9, 0, Math.PI * 2);
				ctx.fill();
				ctx.restore();
			}}
		/>
	);

	const shellStyle = {
		width: dim.width,
		height: dim.height,
		borderRadius: 34,
		backgroundColor: "#0F3137",
		overflow: "hidden" as const,
		boxShadow:
			"inset 0 1px 0 rgba(153,246,228,0.22), 0 0 0 1px rgba(94,234,212,0.14), 0 22px 48px -12px rgba(4,20,24,0.62)",
	};

	if (size === "medium") {
		return (
			<View testID={props.testID ?? "mindfulness-card"} style={{ ...shellStyle, flexDirection: "row", alignItems: "center" }}>
				<View
					role="button"
					accessibilityLabel="呼吸花瓣"
					onPress={() => active.set(!active())}
					style={{ width: 300, height: 300, alignItems: "center", justifyContent: "center", cursor: "pointer" }}
				>
					{renderLotus(228)}
				</View>
				<View style={{ width: 1, height: 244, backgroundColor: "rgba(153,246,228,0.14)" }} />
				<View style={{ flex: 1, height: "100%", padding: 26, justifyContent: "space-between" }}>
					<View style={{ gap: 6 }}>
						<Text style={{ fontSize: 32, lineHeight: 36, fontWeight: "800", letterSpacing: -0.8, color: "#FFFFFF" }}>
							{active() ? "Inhale…" : "Breathe"}
						</Text>
						<Text style={{ fontSize: 13.5, lineHeight: 19, fontWeight: "500", color: "rgba(204,251,241,0.68)" }}>
							Follow the luminous petals for a quiet reset.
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
										paddingHorizontal: 13,
										height: 32,
										borderRadius: 999,
										backgroundColor: sel() ? "#5EEAD4" : "rgba(255,255,255,0.08)",
										alignItems: "center",
										justifyContent: "center",
										cursor: "pointer",
									}}
								>
									<Text style={{ fontSize: 12, fontWeight: "800", color: sel() ? "#082429" : "rgba(204,251,241,0.75)", ...WIDGET_NUM }}>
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
							height: 44,
							borderRadius: 999,
							backgroundColor: active() ? "rgba(255,255,255,0.14)" : "#FFFFFF",
							alignItems: "center",
							justifyContent: "center",
							cursor: "pointer",
						}}
					>
						<Text style={{ fontSize: 15, fontWeight: "800", color: active() ? "#FFFFFF" : "#0B252A" }}>
							{active() ? "Stop" : `Start ${DURATIONS[durIdx()]}`}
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
			style={{ ...shellStyle, padding: 22, justifyContent: "space-between", cursor: "pointer" }}
		>
			<View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
				{renderLotus(192)}
			</View>
			<View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", paddingHorizontal: 4 }}>
				<Text style={{ fontSize: 22, fontWeight: "800", letterSpacing: -0.4, color: "#FFFFFF" }}>
					{active() ? "Inhale…" : "Breathe"}
				</Text>
				<Text style={{ fontSize: 12.5, fontWeight: "700", color: "#5EEAD4", fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", ...WIDGET_NUM }}>
					{DURATIONS[durIdx()]}
				</Text>
			</View>
		</View>
	);
}
