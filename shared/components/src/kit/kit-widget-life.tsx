// 桌面小组件（快递 / 电影票根 / 维修进度 / 航班动态）：
// 全部支持 4×4 (small) 与 8×4 (medium) 双尺寸差异化排版 + 浅色/深色双主题自适应。

import { Canvas, Text, View, signal, type JSX } from "nsh";
import { WIDGET_NUM, type WidgetSize } from "./kit-widget";
import { widgetShell, widgetTheme } from "./kit-widget-theme";

// ============================================================================
// 1. DeliveryCard (4×4 预计送达 + 绿色进度条 · 8×4 左日期 + 右物流时间轴)
// ============================================================================

const DELIVERY_STAGES = [
	{ label: "Shipped", next: "Delivered", date: "Dec 25, Sat", pct: 62, step: 1 },
	{ label: "Out for Delivery", next: "Delivered", date: "Dec 25, Sat", pct: 84, step: 2 },
	{ label: "Delivered", next: "Signed", date: "Dec 25, Sat", pct: 100, step: 3 },
	{ label: "Ordered", next: "Shipped", date: "Dec 22, Wed", pct: 24, step: 0 },
] as const;

const TRACKING_STEPS = [
	{ title: "Order Confirmed", loc: "Shenzhen Hub · Dec 22" },
	{ title: "In Transit · Air Cargo", loc: "Shanghai Pudong · Dec 24" },
	{ title: "Out for Delivery", loc: "Jing'an Station · Today" },
	{ title: "Delivered", loc: "Front Desk Signed" },
] as const;

export function DeliveryCard(props: { size?: WidgetSize; testID?: string } = {}): JSX.Element {
	const size = props.size ?? "small";
	const stageIdx = signal(0);
	const stage = () => DELIVERY_STAGES[stageIdx()]!;

	if (size === "medium") {
		return (
			<View
				testID={props.testID ?? "delivery-card"}
				role="button"
				accessibilityLabel="快递追踪卡，点击推进物流阶段"
				onPress={() => stageIdx.set((stageIdx() + 1) % DELIVERY_STAGES.length)}
				style={{
					...widgetShell("medium"),
					flexDirection: "row",
					padding: 24,
					gap: 24,
					cursor: "pointer",
				}}
			>
				<View style={{ width: 246, justifyContent: "space-between" }}>
					<Text style={{ fontSize: 11.5, fontWeight: "700", letterSpacing: 1, color: widgetTheme().fgSub }}>
						ESTIMATED TIME
					</Text>
					<View style={{ gap: 4 }}>
						<Text style={{ fontSize: 34, lineHeight: 38, fontWeight: "700", color: widgetTheme().fg, letterSpacing: -0.8 }}>
							{stage().date}
						</Text>
						<Text style={{ fontSize: 13, fontWeight: "500", color: widgetTheme().fgSub }}>
							SF Express · SF142980312
						</Text>
					</View>
					<View style={{ gap: 10 }}>
						<View style={{ height: 8, borderRadius: 999, backgroundColor: widgetTheme().track, overflow: "hidden" }}>
							<View style={{ width: `${stage().pct}%`, height: 8, borderRadius: 999, backgroundColor: "#34C759" }} />
						</View>
						<View style={{ flexDirection: "row", justifyContent: "space-between" }}>
							<Text style={{ fontSize: 14, fontWeight: "700", color: widgetTheme().fg }}>{stage().label}</Text>
							<Text style={{ fontSize: 14, fontWeight: "500", color: widgetTheme().fgMuted }}>{stage().next}</Text>
						</View>
					</View>
				</View>

				<View style={{ width: 1, backgroundColor: widgetTheme().hairline, marginVertical: 4 }} />

				<View style={{ flex: 1, justifyContent: "space-between" }}>
					<Text style={{ fontSize: 11.5, fontWeight: "700", letterSpacing: 1, color: widgetTheme().fgMuted }}>
						TRACKING TIMELINE
					</Text>
					<View style={{ gap: 12 }}>
						{TRACKING_STEPS.map((st, i) => {
							const done = () => i <= stage().step;
							return (
								<View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
									<View
										style={{
											width: 10,
											height: 10,
											borderRadius: 999,
											backgroundColor: done() ? "#34C759" : widgetTheme().track,
										}}
									/>
									<View style={{ flex: 1, minWidth: 0 }}>
										<Text style={{ fontSize: 14, fontWeight: done() ? "700" : "500", color: done() ? widgetTheme().fg : widgetTheme().fgMuted }}>
											{st.title}
										</Text>
										<Text style={{ fontSize: 11.5, fontWeight: "500", color: widgetTheme().fgSub }}>
											{st.loc}
										</Text>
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
			testID={props.testID ?? "delivery-card"}
			role="button"
			accessibilityLabel="快递配送进度卡，点击切换物流阶段"
			onPress={() => stageIdx.set((stageIdx() + 1) % DELIVERY_STAGES.length)}
			style={{
				...widgetShell("small"),
				padding: 24,
				justifyContent: "space-between",
				cursor: "pointer",
			}}
		>
			<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
				<Text style={{ fontSize: 12, fontWeight: "700", letterSpacing: 0.9, color: widgetTheme().fgSub }}>
					ESTIMATED TIME
				</Text>
				<View style={{ width: 30, height: 30, borderRadius: 999, backgroundColor: "rgba(52,199,89,0.16)", alignItems: "center", justifyContent: "center" }}>
					<View style={{ width: 9, height: 9, borderRadius: 999, backgroundColor: "#34C759" }} />
				</View>
			</View>
			<View style={{ gap: 6 }}>
				<Text style={{ fontSize: 36, lineHeight: 40, fontWeight: "700", color: widgetTheme().fg, letterSpacing: -0.8 }}>
					{stage().date}
				</Text>
				<Text style={{ fontSize: 13, fontWeight: "500", color: widgetTheme().fgSub }}>SF Express · Standard</Text>
			</View>
			<View style={{ gap: 12 }}>
				<View style={{ height: 8, borderRadius: 999, backgroundColor: widgetTheme().track, overflow: "hidden" }}>
					<View style={{ width: `${stage().pct}%`, height: 8, borderRadius: 999, backgroundColor: "#34C759" }} />
				</View>
				<View style={{ flexDirection: "row", justifyContent: "space-between" }}>
					<Text style={{ fontSize: 15, fontWeight: "700", color: widgetTheme().fg }}>{stage().label}</Text>
					<Text style={{ fontSize: 15, fontWeight: "500", color: widgetTheme().fgMuted }}>{stage().next}</Text>
				</View>
			</View>
		</View>
	);
}

// ============================================================================
// 2. TicketCard (4×4 海报头 + 厅排座 · 8×4 左海报 + 右完整票根与条码)
// ============================================================================

const TICKET_SLOTS = [
	{ title: "Dune · IMAX", date: "Dec 24, Fri", time: "19:30", cinema: "Grand Cinema · Hall 7", screen: "7", row: "H", seat: "21" },
	{ title: "Interstellar", date: "Dec 26, Sun", time: "20:15", cinema: "Lumiere IMAX · Hall 3", screen: "3", row: "F", seat: "14" },
] as const;

export function TicketCard(props: { size?: WidgetSize; testID?: string } = {}): JSX.Element {
	const size = props.size ?? "small";
	const idx = signal(0);
	const t = () => TICKET_SLOTS[idx()]!;

	const renderPoster = (w: number, h: number, fadeBottom: boolean) => (
		<Canvas
			style={{ width: w, height: h }}
			draw={(ctx) => {
				const baseHex = widgetTheme().isDark ? "#232F38" : "#2C3942";
				const bg = ctx.createLinearGradient(0, 0, w, h);
				bg.addColorStop(0, "#1C242B");
				bg.addColorStop(0.5, "#3E4A52");
				bg.addColorStop(1, "#182128");
				ctx.fillStyle = bg;
				ctx.fillRect(0, 0, w, h);

				const orb = ctx.createRadialGradient(w * 0.42, h * 0.42, 8, w * 0.42, h * 0.42, Math.max(w, h) * 0.52);
				orb.addColorStop(0, "rgba(254, 215, 170, 0.85)");
				orb.addColorStop(0.45, "rgba(180, 140, 105, 0.42)");
				orb.addColorStop(1, "rgba(28, 36, 43, 0)");
				ctx.fillStyle = orb;
				ctx.fillRect(0, 0, w, h);

				if (fadeBottom) {
					const fade = ctx.createLinearGradient(0, h * 0.5, 0, h);
					fade.addColorStop(0, "rgba(44,57,66,0)");
					fade.addColorStop(1, baseHex);
					ctx.fillStyle = fade;
					ctx.fillRect(0, h * 0.5, w, h * 0.5);
				}
			}}
		/>
	);

	if (size === "medium") {
		return (
			<View
				testID={props.testID ?? "ticket-card"}
				role="button"
				accessibilityLabel="电影票根卡，点击切换场次"
				onPress={() => idx.set((idx() + 1) % TICKET_SLOTS.length)}
				style={{
					...widgetShell("medium"),
					backgroundColor: widgetTheme().isDark ? "#232F38" : "#2C3942",
					flexDirection: "row",
					cursor: "pointer",
				}}
			>
				<View style={{ width: 220, height: 300, overflow: "hidden" }}>
					{renderPoster(220, 300, false)}
					<View style={{ position: "absolute", left: 20, bottom: 20, gap: 2 }}>
						<Text style={{ fontSize: 11, fontWeight: "700", letterSpacing: 1, color: "rgba(255,255,255,0.72)" }}>
							ADMIT ONE
						</Text>
						<Text style={{ fontSize: 22, fontWeight: "800", color: "#FFFFFF" }}>{t().title}</Text>
					</View>
				</View>

				<View style={{ flex: 1, padding: 24, justifyContent: "space-between" }}>
					<View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" }}>
						<View style={{ gap: 2 }}>
							<Text style={{ fontSize: 26, fontWeight: "700", color: "#FFFFFF" }}>{t().date}</Text>
							<Text style={{ fontSize: 13.5, fontWeight: "500", color: "rgba(255,255,255,0.68)" }}>{t().cinema}</Text>
						</View>
						<Text style={{ fontSize: 22, fontWeight: "700", color: "#FED7AA", ...WIDGET_NUM }}>{t().time}</Text>
					</View>

					<View style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 14, borderTopWidth: 1, borderBottomWidth: 1, borderColor: "rgba(255,255,255,0.14)" }}>
						{[
							{ val: t().screen, label: "SCREEN" },
							{ val: t().row, label: "ROW" },
							{ val: t().seat, label: "SEAT" },
						].map((col) => (
							<View style={{ gap: 2 }}>
								<Text style={{ fontSize: 28, lineHeight: 30, fontWeight: "700", color: "#FFFFFF", ...WIDGET_NUM }}>{col.val}</Text>
								<Text style={{ fontSize: 10.5, fontWeight: "700", letterSpacing: 0.9, color: "rgba(255,255,255,0.56)" }}>{col.label}</Text>
							</View>
						))}
					</View>

					{/* 精致条形码 */}
					<Canvas
						style={{ width: 332, height: 38 }}
						draw={(ctx) => {
							ctx.clearRect(0, 0, 332, 38);
							ctx.fillStyle = "rgba(255,255,255,0.78)";
							const widths = [3, 1, 2, 4, 1, 2, 1, 3, 2, 1, 4, 2, 1, 3, 1, 2, 3, 1, 2, 4, 1, 2, 1, 3, 2, 1, 3, 2, 1, 4, 2, 1, 3, 2, 1, 2, 3];
							let x = 0;
							widths.forEach((w, i) => {
								if (i % 2 === 0) ctx.fillRect(x, 4, w * 2.2, 30);
								x += w * 2.2 + 2.4;
							});
						}}
					/>
				</View>
			</View>
		);
	}

	return (
		<View
			testID={props.testID ?? "ticket-card"}
			role="button"
			accessibilityLabel="电影票根卡，点击切换场次"
			onPress={() => idx.set((idx() + 1) % TICKET_SLOTS.length)}
			style={{
				...widgetShell("small"),
				backgroundColor: widgetTheme().isDark ? "#232F38" : "#2C3942",
				cursor: "pointer",
			}}
		>
			<View style={{ height: 124, overflow: "hidden" }}>{renderPoster(300, 124, true)}</View>
			<View style={{ flex: 1, paddingHorizontal: 22, paddingBottom: 22, justifyContent: "space-between" }}>
				<View style={{ gap: 2 }}>
					<Text style={{ fontSize: 12, fontWeight: "700", letterSpacing: 0.8, color: "rgba(255,255,255,0.56)" }}>
						{t().title.toUpperCase()}
					</Text>
					<Text style={{ fontSize: 26, lineHeight: 30, fontWeight: "700", color: "#FFFFFF" }}>{t().date}</Text>
				</View>
				<View style={{ borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.14)", paddingTop: 14, flexDirection: "row", justifyContent: "space-between" }}>
					{[
						{ val: t().screen, label: "SCREEN" },
						{ val: t().row, label: "ROW" },
						{ val: t().seat, label: "SEAT" },
					].map((col) => (
						<View style={{ gap: 2 }}>
							<Text style={{ fontSize: 26, lineHeight: 28, fontWeight: "700", color: "#FFFFFF", ...WIDGET_NUM }}>{col.val}</Text>
							<Text style={{ fontSize: 10.5, fontWeight: "700", letterSpacing: 0.8, color: "rgba(255,255,255,0.56)" }}>{col.label}</Text>
						</View>
					))}
				</View>
			</View>
			<View style={{ position: "absolute", left: -8, bottom: 84, width: 16, height: 16, borderRadius: 999, backgroundColor: "rgba(0,0,0,0.22)" }} />
			<View style={{ position: "absolute", right: -8, bottom: 84, width: 16, height: 16, borderRadius: 999, backgroundColor: "rgba(0,0,0,0.22)" }} />
		</View>
	);
}

// ============================================================================
// 3. RepairCard (4×4 Apple Watch 状态 · 8×4 左设备 + 右三步维修进度)
// ============================================================================

const REPAIR_STAGES = [
	{ status: "Under Repair…", pill: "Physical Inspection", date: "Dec 28", sub: "Estimated Pickup", color: "#5E5CE6", step: 1 },
	{ status: "Diagnostic", pill: "Hardware Check", date: "Dec 26", sub: "In Progress", color: "#0A84FF", step: 0 },
	{ status: "Completed", pill: "Ready for Pickup", date: "Today", sub: "Apple Store Nanjing Rd", color: "#30D158", step: 2 },
] as const;

function WatchArt(): JSX.Element {
	return (
		<Canvas
			style={{ width: 58, height: 68, flexShrink: 0 }}
			draw={(ctx) => {
				ctx.clearRect(0, 0, 58, 68);
				ctx.fillStyle = "#27272A";
				ctx.beginPath();
				ctx.roundRect(17, 2, 24, 16, 4);
				ctx.roundRect(17, 50, 24, 16, 4);
				ctx.fill();
				ctx.fillStyle = "#18181B";
				ctx.beginPath();
				ctx.roundRect(10, 14, 38, 40, 11);
				ctx.fill();
				ctx.strokeStyle = "rgba(255,255,255,0.16)";
				ctx.lineWidth = 1;
				ctx.stroke();
				ctx.fillStyle = "#52525B";
				ctx.beginPath();
				ctx.roundRect(48, 22, 3.5, 9, 1.5);
				ctx.fill();
				const scr = ctx.createLinearGradient(14, 18, 44, 50);
				scr.addColorStop(0, "#1E293B");
				scr.addColorStop(1, "#09090B");
				ctx.fillStyle = scr;
				ctx.beginPath();
				ctx.roundRect(14, 18, 30, 32, 8);
				ctx.fill();
				ctx.strokeStyle = "#38BDF8";
				ctx.lineWidth = 2;
				ctx.beginPath();
				ctx.arc(29, 34, 8, -Math.PI / 2, Math.PI * 1.1);
				ctx.stroke();
			}}
		/>
	);
}

export function RepairCard(props: { size?: WidgetSize; testID?: string } = {}): JSX.Element {
	const size = props.size ?? "small";
	const idx = signal(0);
	const cur = () => REPAIR_STAGES[idx()]!;

	if (size === "medium") {
		const steps = ["Hardware Diagnostic", "Physical Inspection & Repair", "Quality Check & Ready"];
		return (
			<View
				testID={props.testID ?? "repair-card"}
				role="button"
				accessibilityLabel="设备维修状态卡，点击推进维修进度"
				onPress={() => idx.set((idx() + 1) % REPAIR_STAGES.length)}
				style={{
					...widgetShell("medium"),
					flexDirection: "row",
					padding: 24,
					gap: 24,
					cursor: "pointer",
				}}
			>
				<View style={{ width: 246, justifyContent: "space-between" }}>
					<View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
						<WatchArt />
						<View style={{ gap: 2 }}>
							<Text style={{ fontSize: 18, fontWeight: "700", color: widgetTheme().fg }}>Apple Watch</Text>
							<Text style={{ fontSize: 14.5, fontWeight: "600", color: widgetTheme().fgSub }}>Series 7 · GPS</Text>
						</View>
					</View>
					<View style={{ gap: 8 }}>
						<Text style={{ fontSize: 15, fontWeight: "600", color: cur().color }}>{cur().status}</Text>
						<View style={{ alignSelf: "flex-start", paddingHorizontal: 14, height: 30, borderRadius: 999, backgroundColor: cur().color, alignItems: "center", justifyContent: "center" }}>
							<Text style={{ fontSize: 13, fontWeight: "700", color: "#FFFFFF" }}>{cur().pill}</Text>
						</View>
					</View>
					<Text style={{ fontSize: 12.5, fontWeight: "500", color: widgetTheme().fgSub }}>Case ID · R5402918</Text>
				</View>

				<View style={{ width: 1, backgroundColor: widgetTheme().hairline, marginVertical: 4 }} />

				<View style={{ flex: 1, justifyContent: "space-between" }}>
					<View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" }}>
						<Text style={{ fontSize: 11.5, fontWeight: "700", letterSpacing: 1, color: widgetTheme().fgMuted }}>
							REPAIR PROGRESS
						</Text>
						<Text style={{ fontSize: 13, fontWeight: "700", color: widgetTheme().fg }}>{cur().date}</Text>
					</View>
					<View style={{ gap: 14 }}>
						{steps.map((label, i) => {
							const done = () => i <= cur().step;
							return (
								<View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
									<View
										style={{
											width: 24,
											height: 24,
											borderRadius: 999,
											backgroundColor: done() ? cur().color : widgetTheme().track,
											alignItems: "center",
											justifyContent: "center",
										}}
									>
										<Text style={{ fontSize: 11, fontWeight: "800", color: done() ? "#FFFFFF" : widgetTheme().fgMuted }}>
											{done() ? "✓" : String(i + 1)}
										</Text>
									</View>
									<Text style={{ fontSize: 14.5, fontWeight: done() ? "700" : "500", color: done() ? widgetTheme().fg : widgetTheme().fgMuted }}>
										{label}
									</Text>
								</View>
							);
						})}
					</View>
					<Text style={{ fontSize: 12.5, fontWeight: "500", color: widgetTheme().fgSub }}>{cur().sub}</Text>
				</View>
			</View>
		);
	}

	return (
		<View
			testID={props.testID ?? "repair-card"}
			role="button"
			accessibilityLabel="设备维修状态卡，点击推进维修进度"
			onPress={() => idx.set((idx() + 1) % REPAIR_STAGES.length)}
			style={{
				...widgetShell("small"),
				padding: 22,
				justifyContent: "space-between",
				cursor: "pointer",
			}}
		>
			<View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
				<WatchArt />
				<View style={{ flex: 1, minWidth: 0, gap: 2 }}>
					<Text style={{ fontSize: 17, lineHeight: 21, fontWeight: "700", color: widgetTheme().fg }}>Apple Watch</Text>
					<Text style={{ fontSize: 15, fontWeight: "600", color: widgetTheme().fgSub }}>Series 7</Text>
				</View>
			</View>
			<View style={{ gap: 10 }}>
				<Text style={{ fontSize: 15.5, fontWeight: "600", color: cur().color }}>{cur().status}</Text>
				<View style={{ alignSelf: "flex-start", paddingHorizontal: 14, height: 32, borderRadius: 999, backgroundColor: cur().color, alignItems: "center", justifyContent: "center" }}>
					<Text style={{ fontSize: 13.5, fontWeight: "700", color: "#FFFFFF" }}>{cur().pill}</Text>
				</View>
			</View>
			<View style={{ gap: 2 }}>
				<Text style={{ fontSize: 20, fontWeight: "700", color: widgetTheme().fg }}>{cur().date}</Text>
				<Text style={{ fontSize: 12.5, fontWeight: "500", color: widgetTheme().fgSub }}>{cur().sub}</Text>
			</View>
		</View>
	);
}

// ============================================================================
// 4. FlightCard (4×4 起飞时刻 + 虚线航迹 · 8×4 完整 NRT → JFK 登机信息)
// ============================================================================

const FLIGHTS = [
	{ code: "JL 006", dep: "NRT", depCity: "Tokyo Narita", arr: "JFK", arrCity: "New York", depTime: "16:40", arrTime: "15:25", gate: "G62", terminal: "T2", status: "On Time · 2h 15m", pct: 0.36 },
	{ code: "NH 920", dep: "PVG", depCity: "Shanghai", arr: "HND", arrCity: "Tokyo Haneda", depTime: "14:25", arrTime: "18:10", gate: "D74", terminal: "T2", status: "Boarding · Now", pct: 0.72 },
] as const;

export function FlightCard(props: { size?: WidgetSize; testID?: string } = {}): JSX.Element {
	const size = props.size ?? "small";
	const idx = signal(0);
	const f = () => FLIGHTS[idx()]!;

	const renderTrack = (w: number) => (
		<Canvas
			style={{ width: w, height: 26 }}
			draw={(ctx) => {
				const th = widgetTheme();
				const y = 13;
				const curX = 14 + (w - 28) * f().pct;
				ctx.clearRect(0, 0, w, 26);

				ctx.strokeStyle = th.track;
				ctx.lineWidth = 2.5;
				ctx.setLineDash([4, 5]);
				ctx.beginPath();
				ctx.moveTo(curX, y);
				ctx.lineTo(w - 10, y);
				ctx.stroke();

				ctx.setLineDash([]);
				ctx.strokeStyle = "#0A84FF";
				ctx.lineWidth = 2.8;
				ctx.lineCap = "round";
				ctx.beginPath();
				ctx.moveTo(10, y);
				ctx.lineTo(curX, y);
				ctx.stroke();

				ctx.fillStyle = "#0A84FF";
				ctx.beginPath();
				ctx.arc(10, y, 4, 0, Math.PI * 2);
				ctx.fill();
				ctx.fillStyle = th.track;
				ctx.beginPath();
				ctx.arc(w - 10, y, 4, 0, Math.PI * 2);
				ctx.fill();

				ctx.fillStyle = "#0A84FF";
				ctx.beginPath();
				ctx.moveTo(curX + 8, y);
				ctx.lineTo(curX - 5, y - 6);
				ctx.lineTo(curX - 2, y);
				ctx.lineTo(curX - 5, y + 6);
				ctx.closePath();
				ctx.fill();
			}}
		/>
	);

	if (size === "medium") {
		return (
			<View
				testID={props.testID ?? "flight-card"}
				role="button"
				accessibilityLabel="航班动态卡，点击切换航班"
				onPress={() => idx.set((idx() + 1) % FLIGHTS.length)}
				style={{
					...widgetShell("medium"),
					padding: 24,
					justifyContent: "space-between",
					cursor: "pointer",
				}}
			>
				<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
					<View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
						<Text style={{ fontSize: 14, fontWeight: "800", letterSpacing: 0.8, color: "#0A84FF" }}>{f().code}</Text>
						<Text style={{ fontSize: 13.5, fontWeight: "600", color: "#34C759" }}>{f().status}</Text>
					</View>
					<View style={{ flexDirection: "row", gap: 8 }}>
						<View style={{ paddingHorizontal: 10, height: 26, borderRadius: 999, backgroundColor: widgetTheme().pillBg, alignItems: "center", justifyContent: "center" }}>
							<Text style={{ fontSize: 12, fontWeight: "700", color: widgetTheme().fg }}>{`TERMINAL ${f().terminal}`}</Text>
						</View>
						<View style={{ paddingHorizontal: 10, height: 26, borderRadius: 999, backgroundColor: widgetTheme().pillBg, alignItems: "center", justifyContent: "center" }}>
							<Text style={{ fontSize: 12, fontWeight: "700", color: widgetTheme().fg, ...WIDGET_NUM }}>{`GATE ${f().gate}`}</Text>
						</View>
					</View>
				</View>

				<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 20 }}>
					<View style={{ gap: 2 }}>
						<Text style={{ fontSize: 40, lineHeight: 44, fontWeight: "700", color: widgetTheme().fg, ...WIDGET_NUM }}>{f().dep}</Text>
						<Text style={{ fontSize: 13, fontWeight: "500", color: widgetTheme().fgSub }}>{f().depCity}</Text>
					</View>
					<View style={{ flex: 1, alignItems: "center" }}>{renderTrack(280)}</View>
					<View style={{ alignItems: "flex-end", gap: 2 }}>
						<Text style={{ fontSize: 40, lineHeight: 44, fontWeight: "700", color: widgetTheme().fg, ...WIDGET_NUM }}>{f().arr}</Text>
						<Text style={{ fontSize: 13, fontWeight: "500", color: widgetTheme().fgSub }}>{f().arrCity}</Text>
					</View>
				</View>

				<View style={{ borderTopWidth: 1, borderTopColor: widgetTheme().hairline, paddingTop: 14, flexDirection: "row", justifyContent: "space-between" }}>
					<View>
						<Text style={{ fontSize: 11, fontWeight: "700", color: widgetTheme().fgMuted }}>DEPARTURE</Text>
						<Text style={{ fontSize: 20, fontWeight: "700", color: widgetTheme().fg, ...WIDGET_NUM }}>{f().depTime}</Text>
					</View>
					<View style={{ alignItems: "center" }}>
						<Text style={{ fontSize: 11, fontWeight: "700", color: widgetTheme().fgMuted }}>SEAT</Text>
						<Text style={{ fontSize: 20, fontWeight: "700", color: widgetTheme().fg, ...WIDGET_NUM }}>12A</Text>
					</View>
					<View style={{ alignItems: "flex-end" }}>
						<Text style={{ fontSize: 11, fontWeight: "700", color: widgetTheme().fgMuted }}>ARRIVAL</Text>
						<Text style={{ fontSize: 20, fontWeight: "700", color: widgetTheme().fg, ...WIDGET_NUM }}>{f().arrTime}</Text>
					</View>
				</View>
			</View>
		);
	}

	return (
		<View
			testID={props.testID ?? "flight-card"}
			role="button"
			accessibilityLabel="航班航程卡，点击切换航班"
			onPress={() => idx.set((idx() + 1) % FLIGHTS.length)}
			style={{
				...widgetShell("small"),
				padding: 22,
				justifyContent: "space-between",
				cursor: "pointer",
			}}
		>
			<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
				<Text style={{ fontSize: 13, fontWeight: "700", letterSpacing: 0.8, color: "#0A84FF" }}>{f().code}</Text>
				<View style={{ paddingHorizontal: 10, height: 24, borderRadius: 999, backgroundColor: widgetTheme().pillBg, alignItems: "center", justifyContent: "center" }}>
					<Text style={{ fontSize: 11.5, fontWeight: "700", color: widgetTheme().fg, ...WIDGET_NUM }}>{`GATE ${f().gate}`}</Text>
				</View>
			</View>
			<View style={{ gap: 4 }}>
				<Text style={{ fontSize: 44, lineHeight: 46, fontWeight: "700", color: widgetTheme().fg, letterSpacing: -1, ...WIDGET_NUM }}>
					{f().depTime}
				</Text>
				<Text style={{ fontSize: 15, fontWeight: "600", color: widgetTheme().fgSub }}>{`${f().dep}  ·  ${f().arr}`}</Text>
			</View>
			<View style={{ gap: 10 }}>
				{renderTrack(256)}
				<Text style={{ fontSize: 13, fontWeight: "600", color: "#34C759" }}>{f().status}</Text>
			</View>
		</View>
	);
}
