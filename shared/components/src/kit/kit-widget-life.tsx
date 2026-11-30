// 出行与生活器物感 Agent 卡片（快递面单 / 影院票根 / 工坊维修铭牌 / 航空仪）：
// 一卡一材质、零流水线白底顶栏，支持 4×4 (small) 与 8×4 (medium) 双尺寸。

import { Canvas, Text, View, signal, type JSX } from "nsgo";
import { Icons } from "../Icons";
import { WIDGET_NUM, WIDGET_SIZE, type WidgetSize } from "./kit-widget";

// ============================================================================
// 1. DeliveryCard (4×4 牛皮纸热敏快递面单 · 8×4 面单 + 物流路由单)
// ============================================================================

const DELIVERY_STAGES = [
	{ label: "Shipped", next: "Delivered", date: "Dec 25", day: "SAT", step: 2 },
	{ label: "Out for Delivery", next: "Delivered", date: "Dec 25", day: "SAT", step: 3 },
	{ label: "Delivered", next: "Signed", date: "Dec 25", day: "SAT", step: 4 },
	{ label: "Ordered", next: "Shipped", date: "Dec 22", day: "WED", step: 1 },
] as const;

const TRACKING_STEPS = [
	{ title: "Order Confirmed", loc: "Shenzhen Hub · Dec 22" },
	{ title: "Air Cargo Transit", loc: "Shanghai Pudong · Dec 24" },
	{ title: "Out for Delivery", loc: "Jing'an Station · Today" },
	{ title: "Delivered", loc: "Front Desk Signed" },
] as const;

export function DeliveryCard(props: { size?: WidgetSize; testID?: string } = {}): JSX.Element {
	const size = props.size ?? "small";
	const stageIdx = signal(0);
	const stage = () => DELIVERY_STAGES[stageIdx()]!;
	const dim = WIDGET_SIZE[size];

	const kraftBg = (
		<Canvas
			style={{ position: "absolute", left: 0, top: 0, width: dim.width, height: dim.height }}
			draw={(ctx) => {
				const g = ctx.createLinearGradient(0, 0, dim.width * 0.5, dim.height);
				g.addColorStop(0, "#DEC298");
				g.addColorStop(0.55, "#D3B384");
				g.addColorStop(1, "#C6A270");
				ctx.fillStyle = g;
				ctx.fillRect(0, 0, dim.width, dim.height);

				let seed = 8821;
				const next = () => {
					seed = (seed * 16807) % 2147483647;
					return (seed - 1) / 2147483646;
				};
				for (let i = 0; i < (size === "medium" ? 420 : 240); i++) {
					ctx.fillStyle = next() > 0.5 ? "rgba(255,255,255,0.05)" : "rgba(48,30,10,0.055)";
					ctx.beginPath();
					ctx.arc(next() * dim.width, next() * dim.height, 0.7 + next() * 1.1, 0, Math.PI * 2);
					ctx.fill();
				}
			}}
		/>
	);

	const segmentBlocks = (
		<View style={{ flexDirection: "row", gap: 5 }}>
			{[1, 2, 3, 4].map((seg) => (
				<View
					style={{
						flex: 1,
						height: 8,
						borderRadius: 3,
						backgroundColor: seg <= stage().step ? "#1A1510" : "rgba(26,21,16,0.16)",
					}}
				/>
			))}
		</View>
	);

	const labelPane = (
		<View style={{ width: 300, height: 300, padding: 22, justifyContent: "space-between" }}>
			{/* 顶部黑色物流封条 */}
			<View
				style={{
					flexDirection: "row",
					alignItems: "center",
					justifyContent: "space-between",
					backgroundColor: "#1A1510",
					borderRadius: 12,
					paddingHorizontal: 14,
					height: 36,
				}}
			>
				<Text style={{ fontSize: 11.5, fontWeight: "800", letterSpacing: 1.1, color: "#F5E8D3", fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace" }}>
					SF·142980312
				</Text>
				<Text style={{ fontSize: 11, fontWeight: "800", color: "#F59E0B", fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace" }}>
					{stage().day}
				</Text>
			</View>

			<View style={{ gap: 2 }}>
				<Text
					style={{
						fontSize: 54,
						lineHeight: 56,
						fontWeight: "800",
						letterSpacing: -2.2,
						color: "#18130E",
						...WIDGET_NUM,
					}}
				>
					{stage().date}
				</Text>
				<Text style={{ fontSize: 14, fontWeight: "700", color: "rgba(24,19,14,0.68)" }}>
					{stage().label}
				</Text>
			</View>

			<View style={{ gap: 10 }}>
				{segmentBlocks}
				<Canvas
					style={{ width: 256, height: 26 }}
					draw={(ctx) => {
						ctx.clearRect(0, 0, 256, 26);
						ctx.fillStyle = "rgba(24,19,14,0.82)";
						const bars = [3, 1, 2, 1, 4, 2, 1, 3, 1, 2, 3, 1, 2, 4, 1, 2, 1, 3, 2, 1, 4, 1, 2, 3, 1, 2, 2, 1, 3, 1, 2];
						let x = 0;
						bars.forEach((bw, i) => {
							if (i % 2 === 0) ctx.fillRect(x, 0, bw * 2.3, 24);
							x += bw * 2.3 + 2.5;
						});
					}}
				/>
			</View>
		</View>
	);

	const shellStyle = {
		width: dim.width,
		height: dim.height,
		borderRadius: 34,
		backgroundColor: "#D3B384",
		overflow: "hidden" as const,
		boxShadow:
			"inset 0 1px 0 rgba(255,244,224,0.55), 0 0 0 1px rgba(68,46,18,0.16), 0 20px 44px -12px rgba(48,30,10,0.28)",
		cursor: "pointer" as const,
	};

	if (size === "medium") {
		return (
			<View
				testID={props.testID ?? "delivery-card"}
				role="button"
				accessibilityLabel="快递追踪卡，点击推进物流阶段"
				onPress={() => stageIdx.set((stageIdx() + 1) % DELIVERY_STAGES.length)}
				style={{ ...shellStyle, flexDirection: "row" }}
			>
				{kraftBg}
				{labelPane}
				<View style={{ width: 1, marginVertical: 24, backgroundColor: "rgba(24,19,14,0.16)" }} />
				<View style={{ flex: 1, padding: 24, justifyContent: "space-between" }}>
					<Text style={{ fontSize: 11, fontWeight: "800", letterSpacing: 1.2, color: "rgba(24,19,14,0.55)", fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace" }}>
						ROUTE MANIFEST
					</Text>
					<View style={{ gap: 12 }}>
						{TRACKING_STEPS.map((st, i) => {
							const done = () => i < stage().step;
							return (
								<View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
									<View
										style={{
											width: 10,
											height: 10,
											borderRadius: 3,
											backgroundColor: done() ? "#18130E" : "rgba(24,19,14,0.18)",
										}}
									/>
									<View style={{ flex: 1, minWidth: 0 }}>
										<Text style={{ fontSize: 14.5, fontWeight: done() ? "800" : "600", color: done() ? "#18130E" : "rgba(24,19,14,0.45)" }}>
											{st.title}
										</Text>
										<Text style={{ fontSize: 11.5, fontWeight: "600", color: "rgba(24,19,14,0.58)" }}>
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
			style={shellStyle}
		>
			{kraftBg}
			{labelPane}
		</View>
	);
}

// ============================================================================
// 2. TicketCard (4×4 深绯红丝绒穿孔影院票根 · 8×4 双联撕裂票根 + 烫金条码)
// ============================================================================

const TICKET_SLOTS = [
	{ title: "DUNE", format: "IMAX 70MM", date: "DEC 24", time: "19:30", cinema: "Grand Cinema · Hall 7", screen: "07", row: "H", seat: "21" },
	{ title: "INTERSTELLAR", format: "IMAX LASER", date: "DEC 26", time: "20:15", cinema: "Lumiere · Hall 3", screen: "03", row: "F", seat: "14" },
] as const;

export function TicketCard(props: { size?: WidgetSize; testID?: string } = {}): JSX.Element {
	const size = props.size ?? "small";
	const idx = signal(0);
	const t = () => TICKET_SLOTS[idx()]!;
	const dim = WIDGET_SIZE[size];
	const gold = "#E8C688";

	const velvetCanvas = (
		<Canvas
			style={{ position: "absolute", left: 0, top: 0, width: dim.width, height: dim.height }}
			draw={(ctx) => {
				const g = ctx.createLinearGradient(0, 0, dim.width * 0.4, dim.height);
				g.addColorStop(0, "#8B1E2B");
				g.addColorStop(0.55, "#6E1520");
				g.addColorStop(1, "#4C0D15");
				ctx.fillStyle = g;
				ctx.fillRect(0, 0, dim.width, dim.height);

				// 穿孔撕裂虚线
				ctx.strokeStyle = "rgba(232, 198, 136, 0.34)";
				ctx.lineWidth = 1.5;
				ctx.setLineDash([5, 5]);
				ctx.beginPath();
				if (size === "medium") {
					ctx.moveTo(300, 18);
					ctx.lineTo(300, 282);
				} else {
					ctx.moveTo(20, 194);
					ctx.lineTo(280, 194);
				}
				ctx.stroke();
				ctx.setLineDash([]);

				// 实体半圆撕口缺口
				ctx.fillStyle = "#0D0B0E";
				if (size === "medium") {
					ctx.beginPath();
					ctx.arc(300, 0, 11, 0, Math.PI * 2);
					ctx.arc(300, 300, 11, 0, Math.PI * 2);
					ctx.fill();
				} else {
					ctx.beginPath();
					ctx.arc(0, 194, 11, 0, Math.PI * 2);
					ctx.arc(300, 194, 11, 0, Math.PI * 2);
					ctx.fill();
				}
			}}
		/>
	);

	const shellStyle = {
		width: dim.width,
		height: dim.height,
		borderRadius: 34,
		backgroundColor: "#6E1520",
		overflow: "hidden" as const,
		boxShadow:
			"inset 0 1px 0 rgba(255,215,180,0.24), 0 0 0 1px rgba(232,198,136,0.18), 0 22px 48px -12px rgba(42,6,12,0.62)",
		cursor: "pointer" as const,
	};

	const mainStub = (
		<View style={{ width: 300, height: 300, padding: 24, justifyContent: "space-between" }}>
			<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
				<Text style={{ fontSize: 11, fontWeight: "800", letterSpacing: 1.4, color: gold, fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace" }}>
					{t().format}
				</Text>
				<Text style={{ fontSize: 12, fontWeight: "700", color: "rgba(255,244,230,0.72)", fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", ...WIDGET_NUM }}>
					{`${t().date} · ${t().time}`}
				</Text>
			</View>

			<View style={{ gap: 4 }}>
				<Text style={{ fontSize: 34, lineHeight: 36, fontWeight: "800", letterSpacing: -0.8, color: "#FFFDF9", numberOfLines: 1 }}>
					{t().title}
				</Text>
				<Text style={{ fontSize: 13, fontWeight: "500", color: "rgba(255,244,230,0.68)" }}>
					{t().cinema}
				</Text>
			</View>

			<View style={{ flexDirection: "row", justifyContent: "space-between", paddingTop: 18 }}>
				{[
					{ val: t().screen, label: "HALL" },
					{ val: t().row, label: "ROW" },
					{ val: t().seat, label: "SEAT" },
				].map((col) => (
					<View style={{ gap: 2 }}>
						<Text style={{ fontSize: 32, lineHeight: 34, fontWeight: "800", color: gold, ...WIDGET_NUM }}>{col.val}</Text>
						<Text style={{ fontSize: 10, fontWeight: "700", letterSpacing: 1.2, color: "rgba(255,244,230,0.52)" }}>{col.label}</Text>
					</View>
				))}
			</View>
		</View>
	);

	if (size === "medium") {
		return (
			<View
				testID={props.testID ?? "ticket-card"}
				role="button"
				accessibilityLabel="电影票根卡，点击切换场次"
				onPress={() => idx.set((idx() + 1) % TICKET_SLOTS.length)}
				style={{ ...shellStyle, flexDirection: "row" }}
			>
				{velvetCanvas}
				{mainStub}
				<View style={{ flex: 1, padding: 26, justifyContent: "space-between" }}>
					<View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
						<Text style={{ fontSize: 11, fontWeight: "800", letterSpacing: 1.5, color: gold, fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace" }}>
							ADMIT ONE
						</Text>
						<Icons name="ticket-percent" size={18} color={gold} />
					</View>

					<View style={{ gap: 4 }}>
						<Text style={{ fontSize: 12, fontWeight: "600", color: "rgba(255,244,230,0.58)" }}>SHOWTIME</Text>
						<Text style={{ fontSize: 44, lineHeight: 46, fontWeight: "800", letterSpacing: -1.6, color: "#FFFFFF", ...WIDGET_NUM }}>
							{t().time}
						</Text>
					</View>

					<Canvas
						style={{ width: 248, height: 38 }}
						draw={(ctx) => {
							ctx.clearRect(0, 0, 248, 38);
							ctx.fillStyle = "rgba(232, 198, 136, 0.85)";
							const widths = [3, 1, 2, 4, 1, 2, 1, 3, 2, 1, 4, 2, 1, 3, 1, 2, 3, 1, 2, 4, 1, 2, 1, 3, 2, 1, 3, 2];
							let x = 0;
							widths.forEach((w, i) => {
								if (i % 2 === 0) ctx.fillRect(x, 2, w * 2.1, 34);
								x += w * 2.1 + 2.4;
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
			style={shellStyle}
		>
			{velvetCanvas}
			{mainStub}
		</View>
	);
}

// ============================================================================
// 3. RepairCard (4×4 工业钢蓝工坊诊断铭牌 · 8×4 铭牌 + 三段工单指示灯)
// ============================================================================

const REPAIR_STAGES = [
	{ status: "INSPECTING", pill: "Physical Inspection", date: "Dec 28", sub: "Estimated Pickup", led: "#60A5FA", step: 1 },
	{ status: "DIAGNOSTIC", pill: "Hardware Check", date: "Dec 26", sub: "Running Tests", led: "#FBBF24", step: 0 },
	{ status: "READY", pill: "Ready for Pickup", date: "Today", sub: "Nanjing Rd Store", led: "#24F05E", step: 2 },
] as const;

export function RepairCard(props: { size?: WidgetSize; testID?: string } = {}): JSX.Element {
	const size = props.size ?? "small";
	const idx = signal(0);
	const cur = () => REPAIR_STAGES[idx()]!;
	const dim = WIDGET_SIZE[size];

	const shellStyle = {
		width: dim.width,
		height: dim.height,
		borderRadius: 34,
		backgroundColor: "#1D2B3A",
		overflow: "hidden" as const,
		boxShadow:
			"inset 0 1px 0 rgba(186,214,248,0.18), 0 0 0 1px rgba(148,184,224,0.12), 0 22px 48px -12px rgba(8,14,24,0.62)",
		cursor: "pointer" as const,
	};

	const mainPlate = (
		<View style={{ width: 300, height: 300, padding: 24, justifyContent: "space-between" }}>
			<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
				<View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
					<View style={{ width: 9, height: 9, borderRadius: 999, backgroundColor: cur().led }} />
					<Text style={{ fontSize: 12, fontWeight: "800", letterSpacing: 1.2, color: cur().led, fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace" }}>
						{cur().status}
					</Text>
				</View>
				<Text style={{ fontSize: 11.5, fontWeight: "700", color: "rgba(210,226,245,0.48)", fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace" }}>
					#R5402918
				</Text>
			</View>

			<View style={{ gap: 4 }}>
				<Text style={{ fontSize: 28, lineHeight: 32, fontWeight: "800", letterSpacing: -0.6, color: "#FFFFFF" }}>
					Apple Watch
				</Text>
				<Text style={{ fontSize: 14, fontWeight: "600", color: "rgba(210,226,245,0.68)" }}>
					{`Series 7 · ${cur().pill}`}
				</Text>
			</View>

			<View style={{ gap: 10 }}>
				<View style={{ flexDirection: "row", gap: 6 }}>
					{[0, 1, 2].map((s) => (
						<View
							style={{
								flex: 1,
								height: 7,
								borderRadius: 999,
								backgroundColor: s <= cur().step ? cur().led : "rgba(255,255,255,0.12)",
							}}
						/>
					))}
				</View>
				<View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" }}>
					<Text style={{ fontSize: 22, fontWeight: "800", color: "#FFFFFF", ...WIDGET_NUM }}>{cur().date}</Text>
					<Text style={{ fontSize: 12, fontWeight: "600", color: "rgba(210,226,245,0.58)" }}>{cur().sub}</Text>
				</View>
			</View>
		</View>
	);

	if (size === "medium") {
		const steps = ["Hardware Diagnostic", "Physical Inspection & Repair", "Quality Check & Ready"];
		return (
			<View
				testID={props.testID ?? "repair-card"}
				role="button"
				accessibilityLabel="设备维修状态卡，点击推进维修进度"
				onPress={() => idx.set((idx() + 1) % REPAIR_STAGES.length)}
				style={{ ...shellStyle, flexDirection: "row" }}
			>
				{mainPlate}
				<View style={{ width: 1, marginVertical: 24, backgroundColor: "rgba(186,214,248,0.12)" }} />
				<View style={{ flex: 1, padding: 24, justifyContent: "space-between" }}>
					<View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
						<Text style={{ fontSize: 11, fontWeight: "800", letterSpacing: 1.2, color: "rgba(210,226,245,0.52)", fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace" }}>
							WORKBENCH LOG
						</Text>
						<Icons name="wrench" size={16} color={cur().led} />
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
											borderRadius: 8,
											backgroundColor: done() ? cur().led : "rgba(255,255,255,0.08)",
											alignItems: "center",
											justifyContent: "center",
										}}
									>
										{done() ? (
											<Icons name="check" size={13} color="#0D1824" />
										) : (
											<Text style={{ fontSize: 11, fontWeight: "700", color: "rgba(210,226,245,0.45)" }}>{String(i + 1)}</Text>
										)}
									</View>
									<Text style={{ fontSize: 14.5, fontWeight: done() ? "700" : "500", color: done() ? "#FFFFFF" : "rgba(210,226,245,0.45)" }}>
										{label}
									</Text>
								</View>
							);
						})}
					</View>
					<Text style={{ fontSize: 12, fontWeight: "600", color: "rgba(210,226,245,0.55)", fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace" }}>
						TAP TO ADVANCE STAGE
					</Text>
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
			style={shellStyle}
		>
			{mainPlate}
		</View>
	);
}

// ============================================================================
// 4. FlightCard (4×4 深空航空雷达仪 · 8×4 航空雷达仪 + 登机门/座位仪表栏)
// ============================================================================

const FLIGHTS = [
	{ code: "JL 006", dep: "NRT", depCity: "Tokyo Narita", arr: "JFK", arrCity: "New York", depTime: "16:40", arrTime: "15:25", gate: "G62", terminal: "T2", status: "ON TIME · 2H 15M", pct: 0.38 },
	{ code: "NH 920", dep: "PVG", depCity: "Shanghai", arr: "HND", arrCity: "Tokyo Haneda", depTime: "14:25", arrTime: "18:10", gate: "D74", terminal: "T2", status: "BOARDING · NOW", pct: 0.72 },
] as const;

function FlightRadarArc(props: { w: number; pct: number }): JSX.Element {
	return (
		<Canvas
			style={{ width: props.w, height: 48 }}
			draw={(ctx) => {
				const { w, pct } = props;
				ctx.clearRect(0, 0, w, 48);
				const x0 = 10;
				const x1 = w - 10;
				const yBase = 38;
				const peakY = 8;

				// 虚线总航线弧
				ctx.strokeStyle = "rgba(148, 197, 255, 0.22)";
				ctx.lineWidth = 2;
				ctx.setLineDash([4, 4]);
				ctx.beginPath();
				ctx.moveTo(x0, yBase);
				ctx.quadraticCurveTo(w / 2, peakY, x1, yBase);
				ctx.stroke();
				ctx.setLineDash([]);

				// 已飞航段发光轨迹
				const steps = 28;
				const endStep = Math.max(1, Math.round(steps * pct));
				ctx.strokeStyle = "#38BDF8";
				ctx.lineWidth = 2.8;
				ctx.lineCap = "round";
				ctx.beginPath();
				for (let i = 0; i <= endStep; i++) {
					const t = i / steps;
					const px = (1 - t) * (1 - t) * x0 + 2 * (1 - t) * t * (w / 2) + t * t * x1;
					const py = (1 - t) * (1 - t) * yBase + 2 * (1 - t) * t * peakY + t * t * yBase;
					if (i === 0) ctx.moveTo(px, py);
					else ctx.lineTo(px, py);
				}
				ctx.stroke();

				// 当前位置发光雷达点
				const t = pct;
				const cx = (1 - t) * (1 - t) * x0 + 2 * (1 - t) * t * (w / 2) + t * t * x1;
				const cy = (1 - t) * (1 - t) * yBase + 2 * (1 - t) * t * peakY + t * t * yBase;
				ctx.fillStyle = "rgba(56, 189, 248, 0.28)";
				ctx.beginPath();
				ctx.arc(cx, cy, 9, 0, Math.PI * 2);
				ctx.fill();
				ctx.fillStyle = "#FFFFFF";
				ctx.beginPath();
				ctx.arc(cx, cy, 4, 0, Math.PI * 2);
				ctx.fill();
			}}
		/>
	);
}

export function FlightCard(props: { size?: WidgetSize; testID?: string } = {}): JSX.Element {
	const size = props.size ?? "small";
	const idx = signal(0);
	const f = () => FLIGHTS[idx()]!;
	const dim = WIDGET_SIZE[size];

	const shellStyle = {
		width: dim.width,
		height: dim.height,
		borderRadius: 34,
		backgroundColor: "#0B162B",
		overflow: "hidden" as const,
		boxShadow:
			"inset 0 1px 0 rgba(125,211,252,0.20), 0 0 0 1px rgba(56,189,248,0.14), 0 22px 48px -12px rgba(4,10,24,0.68)",
		cursor: "pointer" as const,
	};

	const mainInstrument = (
		<View style={{ width: 300, height: 300, padding: 24, justifyContent: "space-between" }}>
			<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
				<Text style={{ fontSize: 13, fontWeight: "800", letterSpacing: 1.1, color: "#38BDF8", fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace" }}>
					{f().code}
				</Text>
				<Text style={{ fontSize: 12, fontWeight: "800", color: "#24F05E", fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", ...WIDGET_NUM }}>
					{`GATE ${f().gate}`}
				</Text>
			</View>

			<View style={{ gap: 2 }}>
				<Text style={{ fontSize: 58, lineHeight: 60, fontWeight: "800", letterSpacing: -2.4, color: "#FFFFFF", ...WIDGET_NUM }}>
					{f().depTime}
				</Text>
				<Text style={{ fontSize: 16, fontWeight: "700", letterSpacing: 1.4, color: "rgba(224,242,254,0.78)", fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace" }}>
					{`${f().dep}  →  ${f().arr}`}
				</Text>
			</View>

			<View style={{ gap: 4 }}>
				<FlightRadarArc w={252} pct={f().pct} />
				<Text style={{ fontSize: 11.5, fontWeight: "700", letterSpacing: 0.9, color: "#38BDF8", fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace" }}>
					{f().status}
				</Text>
			</View>
		</View>
	);

	if (size === "medium") {
		return (
			<View
				testID={props.testID ?? "flight-card"}
				role="button"
				accessibilityLabel="航班动态卡，点击切换航班"
				onPress={() => idx.set((idx() + 1) % FLIGHTS.length)}
				style={{ ...shellStyle, flexDirection: "row" }}
			>
				{mainInstrument}
				<View style={{ width: 1, marginVertical: 24, backgroundColor: "rgba(125,211,252,0.14)" }} />
				<View style={{ flex: 1, padding: 24, justifyContent: "space-between" }}>
					<View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" }}>
						<View>
							<Text style={{ fontSize: 34, lineHeight: 36, fontWeight: "800", color: "#FFFFFF", fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace" }}>{f().dep}</Text>
							<Text style={{ fontSize: 12, fontWeight: "500", color: "rgba(224,242,254,0.58)" }}>{f().depCity}</Text>
						</View>
						<View style={{ alignItems: "flex-end" }}>
							<Text style={{ fontSize: 34, lineHeight: 36, fontWeight: "800", color: "#38BDF8", fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace" }}>{f().arr}</Text>
							<Text style={{ fontSize: 12, fontWeight: "500", color: "rgba(224,242,254,0.58)" }}>{f().arrCity}</Text>
						</View>
					</View>

					<View style={{ flexDirection: "row", justifyContent: "space-between", padding: 16, borderRadius: 18, backgroundColor: "rgba(56,189,248,0.08)", borderWidth: 1, borderColor: "rgba(56,189,248,0.16)" }}>
						{[
							{ k: "TERMINAL", v: f().terminal },
							{ k: "GATE", v: f().gate },
							{ k: "SEAT", v: "12A" },
						].map((cell) => (
							<View style={{ gap: 2 }}>
								<Text style={{ fontSize: 10, fontWeight: "700", letterSpacing: 1, color: "rgba(224,242,254,0.52)" }}>{cell.k}</Text>
								<Text style={{ fontSize: 22, fontWeight: "800", color: "#FFFFFF", ...WIDGET_NUM }}>{cell.v}</Text>
							</View>
						))}
					</View>

					<View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" }}>
						<Text style={{ fontSize: 11.5, fontWeight: "700", color: "rgba(224,242,254,0.52)", fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace" }}>
							ARRIVAL LOCAL
						</Text>
						<Text style={{ fontSize: 24, fontWeight: "800", color: "#FFFFFF", ...WIDGET_NUM }}>
							{f().arrTime}
						</Text>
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
			style={shellStyle}
		>
			{mainInstrument}
		</View>
	);
}
