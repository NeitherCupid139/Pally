// 健康、效率与金融器物感 Agent 卡片（睡眠监测仪 / 屏幕时间遥测计 / 纸书陈列架 / 碳黑运动三环 / 荧光示波器行情仪）：
// 一卡一材质、零流水线白底顶栏，支持 4×4 (small) 与 8×4 (medium) 双尺寸。

import { Canvas, Text, View, signal, type JSX } from "nsgo";
import { Icons } from "../Icons";
import { WIDGET_NUM, WIDGET_SIZE, type WidgetSize } from "./kit-widget";

// ============================================================================
// 1. SleepCard (4×4 午夜靛蓝睡眠监测仪 · 8×4 监测仪 + 宽幅七夜胶囊图)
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

export function SleepCard(props: { size?: WidgetSize; testID?: string } = {}): JSX.Element {
	const size = props.size ?? "small";
	const selectedIdx = signal<number | null>(null);
	const displayHrs = () => (selectedIdx() === null ? 6 : SLEEP_DAYS[selectedIdx()!]!.hrs);
	const displayMins = () => (selectedIdx() === null ? 27 : SLEEP_DAYS[selectedIdx()!]!.mins);
	const dim = WIDGET_SIZE[size];

	const renderCapsules = (chartH: number, barW: number) => (
		<View style={{ gap: 8, flex: 1, justifyContent: "flex-end" }}>
			<View style={{ height: chartH, flexDirection: "row", justifyContent: "space-between", alignItems: "stretch" }}>
				{SLEEP_DAYS.map((d, i) => {
					const active = () => selectedIdx() === i;
					const topPct = Math.round(d.start * 100);
					const hPct = Math.round((d.end - d.start) * 100);
					return (
						<View
							role="button"
							accessibilityLabel={`睡眠柱 ${d.day}`}
							onPress={() => selectedIdx.set(selectedIdx() === i ? null : i)}
							style={{ width: 28, height: "100%", alignItems: "center", cursor: "pointer", position: "relative" }}
						>
							<View style={{ position: "absolute", top: 0, bottom: 0, width: 2, backgroundColor: "rgba(148,163,184,0.12)", borderRadius: 999 }} />
							<View
								style={{
									position: "absolute",
									top: `${topPct}%`,
									height: `${hPct}%`,
									width: barW,
									borderRadius: 999,
									backgroundColor: active() ? "#99F6E4" : "#2DD4BF",
									boxShadow: active() ? "0 0 14px rgba(94,234,212,0.55)" : undefined,
								}}
							/>
						</View>
					);
				})}
			</View>
			<View style={{ flexDirection: "row", justifyContent: "space-between" }}>
				{SLEEP_DAYS.map((d, i) => (
					<View style={{ width: 28, alignItems: "center" }}>
						<Text style={{ fontSize: 11, fontWeight: "700", color: selectedIdx() === i ? "#5EEAD4" : "rgba(148,163,184,0.55)", fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace" }}>
							{d.day}
						</Text>
					</View>
				))}
			</View>
		</View>
	);

	const shellStyle = {
		width: dim.width,
		height: dim.height,
		borderRadius: 34,
		backgroundColor: "#101628",
		overflow: "hidden" as const,
		boxShadow:
			"inset 0 1px 0 rgba(94,234,212,0.18), 0 0 0 1px rgba(94,234,212,0.10), 0 22px 48px -12px rgba(4,8,20,0.68)",
	};

	if (size === "medium") {
		return (
			<View testID={props.testID ?? "sleep-card"} style={{ ...shellStyle, flexDirection: "row" }}>
				<View style={{ width: 280, padding: 24, justifyContent: "space-between" }}>
					<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
						<Text style={{ fontSize: 12, fontWeight: "700", color: "#5EEAD4", fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace" }}>SLEEP</Text>
						<Icons name="moon" size={16} color="#5EEAD4" />
					</View>
					<View style={{ flexDirection: "row", alignItems: "baseline", gap: 4 }}>
						<Text style={{ fontSize: 52, lineHeight: 54, fontWeight: "800", letterSpacing: -2, color: "#FFFFFF", ...WIDGET_NUM }}>{String(displayHrs())}</Text>
						<Text style={{ fontSize: 18, fontWeight: "700", color: "#5EEAD4" }}>h</Text>
						<Text style={{ fontSize: 52, lineHeight: 54, fontWeight: "800", letterSpacing: -2, color: "#FFFFFF", ...WIDGET_NUM }}>{String(displayMins())}</Text>
						<Text style={{ fontSize: 18, fontWeight: "700", color: "#5EEAD4" }}>m</Text>
					</View>
					<View style={{ flexDirection: "row", justifyContent: "space-between", paddingTop: 12, borderTopWidth: 1, borderTopColor: "rgba(148,163,184,0.14)" }}>
						<View>
							<Text style={{ fontSize: 10, fontWeight: "700", color: "rgba(148,163,184,0.58)" }}>BED</Text>
							<Text style={{ fontSize: 17, fontWeight: "800", color: "#FFFFFF", ...WIDGET_NUM }}>23:45</Text>
						</View>
						<View style={{ alignItems: "flex-end" }}>
							<Text style={{ fontSize: 10, fontWeight: "700", color: "rgba(148,163,184,0.58)" }}>WAKE</Text>
							<Text style={{ fontSize: 17, fontWeight: "800", color: "#FFFFFF", ...WIDGET_NUM }}>06:30</Text>
						</View>
					</View>
				</View>
				<View style={{ width: 1, marginVertical: 24, backgroundColor: "rgba(148,163,184,0.12)" }} />
				<View style={{ flex: 1, padding: 24 }}>{renderCapsules(214, 14)}</View>
			</View>
		);
	}

	return (
		<View testID={props.testID ?? "sleep-card"} style={{ ...shellStyle, padding: 24, justifyContent: "space-between" }}>
			<View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between" }}>
				<View style={{ flexDirection: "row", alignItems: "baseline", gap: 3 }}>
					<Text style={{ fontSize: 44, lineHeight: 46, fontWeight: "800", letterSpacing: -1.8, color: "#FFFFFF", ...WIDGET_NUM }}>{String(displayHrs())}</Text>
					<Text style={{ fontSize: 17, fontWeight: "700", color: "#5EEAD4" }}>h</Text>
					<Text style={{ fontSize: 44, lineHeight: 46, fontWeight: "800", letterSpacing: -1.8, color: "#FFFFFF", ...WIDGET_NUM }}>{String(displayMins())}</Text>
					<Text style={{ fontSize: 17, fontWeight: "700", color: "#5EEAD4" }}>m</Text>
				</View>
				<Icons name="moon" size={18} color="#5EEAD4" />
			</View>
			{renderCapsules(138, 12)}
		</View>
	);
}

// ============================================================================
// 2. ScreenTimeCard (4×4 石墨灰分段遥测计 · 8×4 遥测计 + 七日柱状信号栏)
// ============================================================================

const SCREEN_MODES = [
	{
		label: "TODAY",
		total: "3h 10m",
		bars: [0.42, 0.65, 0.50, 0.78, 0.60, 0.88, 0.54],
		apps: [
			{ name: "Sketch", time: "1h 37m", share: 51, accent: "#F59E0B" },
			{ name: "Things", time: "52m", share: 27, accent: "#38BDF8" },
			{ name: "Figma", time: "41m", share: 22, accent: "#C084FC" },
		],
	},
	{
		label: "DAILY AVG",
		total: "4h 05m",
		bars: [0.58, 0.72, 0.64, 0.84, 0.70, 0.76, 0.68],
		apps: [
			{ name: "Sketch", time: "1h 54m", share: 46, accent: "#F59E0B" },
			{ name: "Things", time: "1h 02m", share: 26, accent: "#38BDF8" },
			{ name: "Figma", time: "1h 09m", share: 28, accent: "#C084FC" },
		],
	},
] as const;

export function ScreenTimeCard(props: { size?: WidgetSize; testID?: string } = {}): JSX.Element {
	const size = props.size ?? "small";
	const modeIdx = signal(0);
	const mode = () => SCREEN_MODES[modeIdx()]!;
	const dim = WIDGET_SIZE[size];

	const shellStyle = {
		width: dim.width,
		height: dim.height,
		borderRadius: 34,
		backgroundColor: "#1D1E22",
		overflow: "hidden" as const,
		boxShadow:
			"inset 0 1px 0 rgba(255,255,255,0.12), 0 0 0 1px rgba(255,255,255,0.07), 0 22px 48px -12px rgba(0,0,0,0.60)",
		cursor: "pointer" as const,
	};

	const telemetryPane = (
		<View style={{ width: 300, height: 300, padding: 24, justifyContent: "space-between" }}>
			<View style={{ gap: 2 }}>
				<Text style={{ fontSize: 11, fontWeight: "800", letterSpacing: 1.2, color: "#8E9099", fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace" }}>
					{mode().label}
				</Text>
				<Text style={{ fontSize: 48, lineHeight: 52, fontWeight: "800", letterSpacing: -2, color: "#FFFFFF", ...WIDGET_NUM }}>
					{mode().total}
				</Text>
			</View>

			<View style={{ flexDirection: "row", height: 14, borderRadius: 7, overflow: "hidden", gap: 3 }}>
				{mode().apps.map((app) => (
					<View style={{ flex: app.share, height: 14, borderRadius: 4, backgroundColor: app.accent }} />
				))}
			</View>

			<View style={{ gap: 9 }}>
				{mode().apps.map((app) => (
					<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
						<View style={{ flexDirection: "row", alignItems: "center", gap: 9 }}>
							<View style={{ width: 8, height: 8, borderRadius: 999, backgroundColor: app.accent }} />
							<Text style={{ fontSize: 15, fontWeight: "700", color: "#F5F5F7" }}>{app.name}</Text>
						</View>
						<Text style={{ fontSize: 14, fontWeight: "600", color: "#8E9099", fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", ...WIDGET_NUM }}>
							{app.time}
						</Text>
					</View>
				))}
			</View>
		</View>
	);

	if (size === "medium") {
		const days = ["M", "T", "W", "T", "F", "S", "S"];
		return (
			<View
				testID={props.testID ?? "screen-time-card"}
				role="button"
				accessibilityLabel="屏幕使用时间卡，点击切换今日与日均"
				onPress={() => modeIdx.set((modeIdx() + 1) % SCREEN_MODES.length)}
				style={{ ...shellStyle, flexDirection: "row" }}
			>
				{telemetryPane}
				<View style={{ width: 1, marginVertical: 24, backgroundColor: "rgba(255,255,255,0.08)" }} />
				<View style={{ flex: 1, padding: 24, justifyContent: "space-between" }}>
					<Text style={{ fontSize: 11, fontWeight: "800", letterSpacing: 1.2, color: "#8E9099", fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace" }}>
						7-DAY TELEMETRY
					</Text>
					<View style={{ height: 158, flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", paddingHorizontal: 4 }}>
						{mode().bars.map((v, i) => (
							<View style={{ alignItems: "center", gap: 8 }}>
								<View
									style={{
										width: 22,
										height: Math.round(v * 132),
										borderRadius: 7,
										backgroundColor: i === 5 ? "#38BDF8" : "rgba(255,255,255,0.14)",
									}}
								/>
								<Text style={{ fontSize: 11, fontWeight: "700", color: i === 5 ? "#38BDF8" : "#7A7C85", fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace" }}>
									{days[i]}
								</Text>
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
			style={shellStyle}
		>
			{telemetryPane}
		</View>
	);
}

// ============================================================================
// 3. BookCard (4×4 哑光石板灰纸书陈列架 + 底栏目标环 · 8×4 纸书陈列 + 章节摘录)
// ============================================================================

const BOOKS = [
	{
		topTitle: "THINKING,",
		subTitle: "FAST AND SLOW",
		author: "DANIEL KAHNEMAN",
		chapter: "Ch. 1 · Two Systems",
		quote: "Nothing in life is as important as you think it is, while you are thinking about it.",
		pct: 0.72,
		goalText: "8 min to goal",
		coverBg: "#F7F6F2",
		ink: "#1E1E20",
		pencil: true,
	},
	{
		topTitle: "THE DESIGN OF",
		subTitle: "EVERYDAY THINGS",
		author: "DON NORMAN",
		chapter: "Ch. 2 · Affordances",
		quote: "Good design is actually a lot harder to notice than poor design.",
		pct: 0.85,
		goalText: "4 min to goal",
		coverBg: "#F4F1EA",
		ink: "#1E1E20",
		pencil: false,
	},
] as const;

function PaperbackBookCover(props: {
	topTitle: string;
	subTitle: string;
	author: string;
	coverBg: string;
	ink: string;
	pencil: boolean;
	w: number;
	h: number;
}): JSX.Element {
	return (
		<View
			style={{
				width: props.w,
				height: props.h,
				borderRadius: 6,
				backgroundColor: props.coverBg,
				overflow: "hidden",
				boxShadow:
					"-2px 0 0 rgba(255,255,255,0.65), 10px 14px 26px -6px rgba(0,0,0,0.42), 2px 4px 8px rgba(0,0,0,0.22)",
				flexDirection: "row",
			}}
		>
			<View style={{ width: 6, backgroundColor: "rgba(0,0,0,0.06)" }} />
			<View style={{ width: 1, backgroundColor: "rgba(255,255,255,0.85)" }} />

			<View
				style={{
					flex: 1,
					paddingHorizontal: 10,
					paddingVertical: 14,
					alignItems: "center",
					justifyContent: "space-between",
				}}
			>
				<View style={{ alignItems: "center", gap: 3 }}>
					<Text
						style={{
							fontSize: 11.5,
							lineHeight: 14,
							fontWeight: "600",
							letterSpacing: 1.2,
							color: props.ink,
							textAlign: "center",
						}}
					>
						{props.topTitle}
					</Text>
					<Text
						style={{
							fontSize: 10.5,
							lineHeight: 13,
							fontWeight: "500",
							letterSpacing: 0.9,
							color: "#4A4A4E",
							textAlign: "center",
						}}
					>
						{props.subTitle}
					</Text>
				</View>

				<Canvas
					style={{ width: props.w - 28, height: 22 }}
					draw={(ctx) => {
						const cw = props.w - 28;
						ctx.clearRect(0, 0, cw, 22);
						ctx.strokeStyle = "rgba(30,30,32,0.24)";
						ctx.lineWidth = 1;
						ctx.beginPath();
						ctx.moveTo(8, 12);
						ctx.bezierCurveTo(cw * 0.35, 3, cw * 0.65, 20, cw - 8, 10);
						ctx.stroke();

						if (props.pencil) {
							const py = 11;
							ctx.fillStyle = "#D97777";
							ctx.fillRect(14, py - 2.5, 7, 5);
							ctx.fillStyle = "#A1A1AA";
							ctx.fillRect(21, py - 2.5, 4, 5);
							ctx.fillStyle = "#EAB308";
							ctx.fillRect(25, py - 2.5, cw - 52, 5);
							ctx.fillStyle = "#E5C89B";
							ctx.beginPath();
							ctx.moveTo(cw - 27, py - 2.5);
							ctx.lineTo(cw - 17, py);
							ctx.lineTo(cw - 27, py + 2.5);
							ctx.closePath();
							ctx.fill();
							ctx.fillStyle = "#27272A";
							ctx.beginPath();
							ctx.moveTo(cw - 20, py - 0.9);
							ctx.lineTo(cw - 17, py);
							ctx.lineTo(cw - 20, py + 0.9);
							ctx.closePath();
							ctx.fill();
						}
					}}
				/>

				<Text
					style={{
						fontSize: 9.5,
						lineHeight: 12,
						fontWeight: "700",
						letterSpacing: 1.3,
						color: props.ink,
						textAlign: "center",
					}}
				>
					{props.author}
				</Text>
			</View>
		</View>
	);
}

function GoalRing(props: { pct: number }): JSX.Element {
	return (
		<Canvas
			style={{ width: 24, height: 24 }}
			draw={(ctx) => {
				ctx.clearRect(0, 0, 24, 24);
				const cx = 12;
				const cy = 12;
				const r = 8.5;
				ctx.lineWidth = 4.2;
				ctx.lineCap = "round";

				ctx.strokeStyle = "rgba(255,255,255,0.34)";
				ctx.beginPath();
				ctx.arc(cx, cy, r, 0, Math.PI * 2);
				ctx.stroke();

				ctx.strokeStyle = "#FFFFFF";
				ctx.beginPath();
				ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + props.pct * Math.PI * 2);
				ctx.stroke();
			}}
		/>
	);
}

export function BookCard(props: { size?: WidgetSize; testID?: string } = {}): JSX.Element {
	const size = props.size ?? "small";
	const idx = signal(0);
	const b = () => BOOKS[idx()]!;
	const dim = size === "medium" ? { width: 600, height: 300 } : { width: 300, height: 300 };

	const shellStyle = {
		width: dim.width,
		height: dim.height,
		borderRadius: 34,
		backgroundColor: "#757579",
		overflow: "hidden" as const,
		boxShadow:
			"inset 0 1px 0 rgba(255,255,255,0.22), 0 0 0 1px rgba(255,255,255,0.08), 0 20px 44px -12px rgba(0,0,0,0.38)",
		cursor: "pointer" as const,
	};

	const shelfFooter = (
		<View
			style={{
				height: 60,
				backgroundColor: "#86868A",
				paddingHorizontal: 24,
				flexDirection: "row",
				alignItems: "center",
				gap: 12,
			}}
		>
			<GoalRing pct={b().pct} />
			<Text
				style={{
					fontSize: 18,
					lineHeight: 22,
					fontWeight: "600",
					letterSpacing: -0.3,
					color: "#FFFFFF",
					...WIDGET_NUM,
				}}
			>
				{b().goalText}
			</Text>
		</View>
	);

	if (size === "medium") {
		return (
			<View
				testID={props.testID ?? "book-card"}
				role="button"
				accessibilityLabel="纸书阅读目标卡，点击切换书籍"
				onPress={() => idx.set((idx() + 1) % BOOKS.length)}
				style={{ ...shellStyle, justifyContent: "space-between" }}
			>
				<View style={{ flex: 1, flexDirection: "row", padding: 24, gap: 26, alignItems: "center" }}>
					<PaperbackBookCover
						topTitle={b().topTitle}
						subTitle={b().subTitle}
						author={b().author}
						coverBg={b().coverBg}
						ink={b().ink}
						pencil={b().pencil}
						w={128}
						h={186}
					/>
					<View style={{ flex: 1, height: "100%", justifyContent: "space-between", paddingVertical: 4 }}>
						<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
							<Text style={{ fontSize: 11, fontWeight: "700", letterSpacing: 1.2, color: "rgba(255,255,255,0.65)" }}>
								{b().chapter.toUpperCase()}
							</Text>
							<Icons name="book-open" size={24} color="#FFFFFF" />
						</View>

						<View style={{ gap: 6 }}>
							<Text style={{ fontSize: 22, lineHeight: 26, fontWeight: "700", color: "#FFFFFF" }}>
								{`${b().topTitle} ${b().subTitle}`}
							</Text>
							<Text style={{ fontSize: 13.5, lineHeight: 19, fontWeight: "500", color: "rgba(255,255,255,0.78)" }}>
								{`“${b().quote}”`}
							</Text>
						</View>

						<Text style={{ fontSize: 12, fontWeight: "600", color: "rgba(255,255,255,0.62)" }}>
							{b().author}
						</Text>
					</View>
				</View>
				{shelfFooter}
			</View>
		);
	}

	return (
		<View
			testID={props.testID ?? "book-card"}
			role="button"
			accessibilityLabel="纸书阅读目标卡，点击切换书籍"
			onPress={() => idx.set((idx() + 1) % BOOKS.length)}
			style={{ ...shellStyle, justifyContent: "space-between" }}
		>
			<View
				style={{
					flex: 1,
					paddingHorizontal: 24,
					paddingTop: 22,
					paddingBottom: 16,
					flexDirection: "row",
					alignItems: "flex-start",
					justifyContent: "space-between",
				}}
			>
				<PaperbackBookCover
					topTitle={b().topTitle}
					subTitle={b().subTitle}
					author={b().author}
					coverBg={b().coverBg}
					ink={b().ink}
					pencil={b().pencil}
					w={128}
					h={186}
				/>
				<View style={{ paddingTop: 4, paddingRight: 2 }}>
					<Icons name="book-open" size={32} color="#FFFFFF" />
				</View>
			</View>
			{shelfFooter}
		</View>
	);
}

// ============================================================================
// 4. ActivityCard (4×4 碳黑荧光运动三环表盘 · 8×4 三环表盘 + 荧光能量条)
// ============================================================================

export function ActivityCard(props: { size?: WidgetSize; testID?: string } = {}): JSX.Element {
	const size = props.size ?? "small";
	const boost = signal(0);
	const move = () => Math.min(600, 520 + boost() * 25);
	const ex = () => Math.min(45, 28 + boost() * 4);
	const stand = () => Math.min(12, 10 + (boost() % 3));
	const dim = WIDGET_SIZE[size];

	const renderRings = (box: number) => (
		<Canvas
			style={{ width: box, height: box }}
			draw={(ctx) => {
				const scale = box / 180;
				ctx.clearRect(0, 0, box, box);
				ctx.save();
				ctx.scale(scale, scale);

				const rings: [number, number, string, string][] = [
					[74, move() / 600, "#FA114F", "rgba(250,17,79,0.20)"],
					[53, ex() / 30, "#92E82A", "rgba(146,232,42,0.20)"],
					[32, stand() / 12, "#00D4FF", "rgba(0,212,255,0.20)"],
				];
				for (const [r, pct, col, track] of rings) {
					ctx.lineWidth = 16;
					ctx.lineCap = "round";
					ctx.strokeStyle = track;
					ctx.beginPath();
					ctx.arc(90, 90, r, 0, Math.PI * 2);
					ctx.stroke();

					ctx.strokeStyle = col;
					ctx.beginPath();
					ctx.arc(90, 90, r, -Math.PI / 2, -Math.PI / 2 + Math.min(1, pct) * Math.PI * 2);
					ctx.stroke();
				}
				ctx.restore();
			}}
		/>
	);

	const shellStyle = {
		width: dim.width,
		height: dim.height,
		borderRadius: 34,
		backgroundColor: "#0A0B0D",
		overflow: "hidden" as const,
		boxShadow:
			"inset 0 1px 0 rgba(255,255,255,0.12), 0 0 0 1px rgba(255,255,255,0.07), 0 22px 48px -12px rgba(0,0,0,0.70)",
		cursor: "pointer" as const,
	};

	if (size === "medium") {
		return (
			<View
				testID={props.testID ?? "activity-card"}
				role="button"
				accessibilityLabel="健身三环卡，点击增加运动量"
				onPress={() => boost.set((boost() + 1) % 4)}
				style={{ ...shellStyle, flexDirection: "row", alignItems: "center" }}
			>
				<View style={{ width: 300, height: 300, alignItems: "center", justifyContent: "center" }}>
					{renderRings(228)}
				</View>
				<View style={{ width: 1, height: 244, backgroundColor: "rgba(255,255,255,0.08)" }} />
				<View style={{ flex: 1, height: "100%", padding: 24, justifyContent: "space-between" }}>
					<View style={{ gap: 16 }}>
						{[
							{ label: "MOVE", val: `${move()} / 600 CAL`, pct: Math.min(100, Math.round((move() / 600) * 100)), col: "#FA114F" },
							{ label: "EXERCISE", val: `${ex()} / 30 MIN`, pct: Math.min(100, Math.round((ex() / 30) * 100)), col: "#92E82A" },
							{ label: "STAND", val: `${stand()} / 12 HRS`, pct: Math.min(100, Math.round((stand() / 12) * 100)), col: "#00D4FF" },
						].map((r) => (
							<View style={{ gap: 6 }}>
								<View style={{ flexDirection: "row", justifyContent: "space-between" }}>
									<Text style={{ fontSize: 11.5, fontWeight: "800", letterSpacing: 1, color: r.col }}>{r.label}</Text>
									<Text style={{ fontSize: 14, fontWeight: "700", color: "#FFFFFF", ...WIDGET_NUM }}>{r.val}</Text>
								</View>
								<View style={{ height: 7, borderRadius: 999, backgroundColor: "rgba(255,255,255,0.10)", overflow: "hidden" }}>
									<View style={{ width: `${r.pct}%`, height: 7, borderRadius: 999, backgroundColor: r.col }} />
								</View>
							</View>
						))}
					</View>
					<View style={{ flexDirection: "row", justifyContent: "space-between", paddingTop: 12, borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.08)" }}>
						<Text style={{ fontSize: 13.5, fontWeight: "700", color: "#A1A1AA", ...WIDGET_NUM }}>8,420 Steps</Text>
						<Text style={{ fontSize: 13.5, fontWeight: "700", color: "#A1A1AA", ...WIDGET_NUM }}>6.1 km</Text>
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
			style={{ ...shellStyle, padding: 22, justifyContent: "space-between" }}
		>
			<View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
				{renderRings(186)}
			</View>
			<View style={{ flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 4 }}>
				<Text style={{ fontSize: 17, fontWeight: "800", color: "#FA114F", ...WIDGET_NUM }}>{`${move()}`}</Text>
				<Text style={{ fontSize: 17, fontWeight: "800", color: "#92E82A", ...WIDGET_NUM }}>{`${ex()}m`}</Text>
				<Text style={{ fontSize: 17, fontWeight: "800", color: "#00D4FF", ...WIDGET_NUM }}>{`${stand()}h`}</Text>
			</View>
		</View>
	);
}

// ============================================================================
// 5. StocksCard (4×4 曜石黑荧光示波器行情仪 · 8×4 示波器 + 物理通道按键板)
// ============================================================================

const STOCKS = [
	{ symbol: "AAPL", name: "Apple Inc.", whole: "$228", frac: ".45", delta: "+2.41%", up: true, pts: [0.32, 0.40, 0.36, 0.50, 0.47, 0.62, 0.58, 0.72, 0.68, 0.84, 0.90] },
	{ symbol: "NVDA", name: "NVIDIA Corp.", whole: "$136", frac: ".20", delta: "+4.18%", up: true, pts: [0.20, 0.28, 0.26, 0.44, 0.52, 0.48, 0.68, 0.76, 0.73, 0.88, 0.95] },
	{ symbol: "TSLA", name: "Tesla, Inc.", whole: "$249", frac: ".80", delta: "-1.35%", up: false, pts: [0.80, 0.73, 0.76, 0.64, 0.60, 0.66, 0.50, 0.46, 0.48, 0.40, 0.34] },
] as const;

function PhosphorScopeTrace(props: { pts: readonly number[]; up: boolean; w: number; h: number }): JSX.Element {
	return (
		<Canvas
			style={{ width: props.w, height: props.h }}
			draw={(ctx) => {
				const { pts, up, w, h } = props;
				const col = up ? "#24F05E" : "#FF453A";
				const glowCol = up ? "rgba(36, 240, 94, 0.22)" : "rgba(255, 69, 58, 0.24)";
				const fillTop = up ? "rgba(36, 240, 94, 0.16)" : "rgba(255, 69, 58, 0.16)";
				ctx.clearRect(0, 0, w, h);

				ctx.fillStyle = up ? "#070C08" : "#0D0708";
				ctx.beginPath();
				ctx.roundRect(0, 0, w, h, 18);
				ctx.fill();

				ctx.fillStyle = "rgba(255,255,255,0.10)";
				const cols = 10;
				const rows = 4;
				for (let r = 1; r <= rows; r++) {
					for (let c = 1; c <= cols; c++) {
						ctx.beginPath();
						ctx.arc((c / (cols + 1)) * w, (r / (rows + 1)) * h, 1.0, 0, Math.PI * 2);
						ctx.fill();
					}
				}

				ctx.strokeStyle = "rgba(255,255,255,0.09)";
				ctx.lineWidth = 1;
				ctx.setLineDash([2, 4]);
				ctx.beginPath();
				ctx.moveTo(12, h * 0.55);
				ctx.lineTo(w - 12, h * 0.55);
				ctx.stroke();
				ctx.setLineDash([]);

				const xy = pts.map((v, i) => [14 + (i / (pts.length - 1)) * (w - 28), h - 14 - v * (h - 28)] as const);

				const traceSmooth = () => {
					ctx.moveTo(xy[0]![0], xy[0]![1]);
					for (let i = 0; i < xy.length - 1; i++) {
						const [x0, y0] = xy[i]!;
						const [x1, y1] = xy[i + 1]!;
						const mx = (x0 + x1) / 2;
						ctx.bezierCurveTo(mx, y0, mx, y1, x1, y1);
					}
				};

				const grad = ctx.createLinearGradient(0, 8, 0, h);
				grad.addColorStop(0, fillTop);
				grad.addColorStop(1, "rgba(0,0,0,0)");
				ctx.fillStyle = grad;
				ctx.beginPath();
				traceSmooth();
				ctx.lineTo(xy[xy.length - 1]![0], h - 4);
				ctx.lineTo(xy[0]![0], h - 4);
				ctx.closePath();
				ctx.fill();

				ctx.strokeStyle = glowCol;
				ctx.lineWidth = 7;
				ctx.lineCap = "round";
				ctx.beginPath();
				traceSmooth();
				ctx.stroke();

				ctx.strokeStyle = col;
				ctx.lineWidth = 2.4;
				ctx.beginPath();
				traceSmooth();
				ctx.stroke();

				const [lx, ly] = xy[xy.length - 1]!;
				ctx.fillStyle = glowCol;
				ctx.beginPath();
				ctx.arc(lx, ly, 9, 0, Math.PI * 2);
				ctx.fill();
				ctx.fillStyle = col;
				ctx.beginPath();
				ctx.arc(lx, ly, 3.8, 0, Math.PI * 2);
				ctx.fill();

				ctx.strokeStyle = "rgba(255,255,255,0.07)";
				ctx.lineWidth = 1;
				ctx.beginPath();
				ctx.roundRect(0.5, 0.5, w - 1, h - 1, 18);
				ctx.stroke();
			}}
		/>
	);
}

export function StocksCard(props: { size?: WidgetSize; testID?: string } = {}): JSX.Element {
	const size = props.size ?? "small";
	const idx = signal(0);
	const s = () => STOCKS[idx()]!;
	const dim = size === "medium" ? { width: 600, height: 300 } : { width: 300, height: 300 };

	const scopeFaceplate = (
		<View
			role="button"
			accessibilityLabel="股票荧光示波器行情卡，点击切换标的"
			onPress={() => idx.set((idx() + 1) % STOCKS.length)}
			style={{
				width: 300,
				height: 300,
				padding: 20,
				justifyContent: "space-between",
				cursor: "pointer",
			}}
		>
			<View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between" }}>
				<View style={{ gap: 1 }}>
					<Text style={{ fontSize: 22, lineHeight: 26, fontWeight: "800", letterSpacing: -0.4, color: "#FFFFFF" }}>
						{s().symbol}
					</Text>
					<Text style={{ fontSize: 12, fontWeight: "500", color: "#7A7A82" }}>
						{s().name}
					</Text>
				</View>
				<Text
					style={{
						fontSize: 16,
						fontWeight: "700",
						color: s().up ? "#24F05E" : "#FF453A",
						fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
						...WIDGET_NUM,
					}}
				>
					{s().delta}
				</Text>
			</View>

			<PhosphorScopeTrace pts={s().pts} up={s().up} w={260} h={126} />

			<View style={{ flexDirection: "row", alignItems: "baseline" }}>
				<Text
					style={{
						fontSize: 44,
						lineHeight: 46,
						fontWeight: "700",
						letterSpacing: -1.8,
						color: "#FFFFFF",
						...WIDGET_NUM,
					}}
				>
					{s().whole}
				</Text>
				<Text
					style={{
						fontSize: 26,
						lineHeight: 30,
						fontWeight: "600",
						letterSpacing: -0.8,
						color: "#6E6E76",
						...WIDGET_NUM,
					}}
				>
					{s().frac}
				</Text>
			</View>
		</View>
	);

	const shellStyle = {
		width: dim.width,
		height: dim.height,
		borderRadius: 34,
		backgroundColor: "#0D0E10",
		overflow: "hidden" as const,
		boxShadow:
			"inset 0 1px 0 rgba(255,255,255,0.12), 0 0 0 1px rgba(255,255,255,0.07), 0 22px 48px -12px rgba(0,0,0,0.66)",
	};

	if (size === "medium") {
		return (
			<View testID={props.testID ?? "stocks-card"} style={{ ...shellStyle, flexDirection: "row" }}>
				{scopeFaceplate}
				<View style={{ width: 1, marginVertical: 24, backgroundColor: "rgba(255,255,255,0.08)" }} />
				<View style={{ flex: 1, padding: 22, justifyContent: "space-between" }}>
					<View style={{ gap: 10 }}>
						{STOCKS.map((st, i) => {
							const active = () => idx() === i;
							const ledColor = st.up ? "#24F05E" : "#FF453A";
							return (
								<View
									role="button"
									accessibilityLabel={`选择股票 ${st.symbol}`}
									onPress={() => idx.set(i)}
									style={{
										flexDirection: "row",
										alignItems: "center",
										justifyContent: "space-between",
										paddingHorizontal: 16,
										paddingVertical: 14,
										borderRadius: 16,
										backgroundColor: active() ? "#191B1F" : "#111215",
										borderWidth: 1,
										borderColor: active() ? "rgba(255,255,255,0.16)" : "rgba(255,255,255,0.05)",
										cursor: "pointer",
									}}
								>
									<View style={{ flexDirection: "row", alignItems: "center", gap: 11 }}>
										<View
											style={{
												width: 7,
												height: 7,
												borderRadius: 999,
												backgroundColor: active() ? ledColor : "rgba(255,255,255,0.22)",
											}}
										/>
										<View>
											<Text style={{ fontSize: 16, fontWeight: "800", color: "#FFFFFF" }}>{st.symbol}</Text>
											<Text style={{ fontSize: 11.5, fontWeight: "500", color: "#7A7A82" }}>{st.name}</Text>
										</View>
									</View>
									<View style={{ alignItems: "flex-end", gap: 2 }}>
										<Text style={{ fontSize: 15.5, fontWeight: "700", color: "#FFFFFF", ...WIDGET_NUM }}>
											{`${st.whole}${st.frac}`}
										</Text>
										<Text
											style={{
												fontSize: 12,
												fontWeight: "700",
												color: ledColor,
												fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
												...WIDGET_NUM,
											}}
										>
											{st.delta}
										</Text>
									</View>
								</View>
							);
						})}
					</View>

					<View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 4 }}>
						<Text
							style={{
								fontSize: 11,
								fontWeight: "600",
								letterSpacing: 1,
								color: "#6E6E76",
								fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
							}}
						>
							CH {idx() + 1} / 3
						</Text>
						<Text
							style={{
								fontSize: 11.5,
								fontWeight: "600",
								color: s().up ? "#24F05E" : "#FF453A",
								fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
							}}
						>
							{s().up ? "BULLISH" : "BEARISH"}
						</Text>
					</View>
				</View>
			</View>
		);
	}

	return (
		<View testID={props.testID ?? "stocks-card"} style={shellStyle}>
			{scopeFaceplate}
		</View>
	);
}
