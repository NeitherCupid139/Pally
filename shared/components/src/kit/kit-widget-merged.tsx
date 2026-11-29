// 核心融合桌面小组件（设备电量 / 最近文件 / 财务账单）：
// 全部支持 4×4 (small) 交互切换子视图 + 8×4 (medium) 双栏同屏展示 + 浅色/深色双主题自适应。
// - DevicesCard: 4×4 可在「单设备 AirPods Max / 全部设备列表」间切换；8×4 左主力耳机 + 右全部设备电量
// - FilesCard:   4×4 可在「2×2 网格 / 详细列表」间切换；8×4 左 2×2 媒体文件网格 + 右详细创作列表
// - FinanceCard: 4×4 可在「运通白金余额 / 消费账单明细」间切换；8×4 左白金卡余额 + 右商户消费列表

import { Canvas, Text, View, signal, type JSX } from "nsh";
import { WIDGET_NUM, type WidgetSize } from "./kit-widget";
import { WidgetModePill, widgetShell, widgetTheme } from "./kit-widget-theme";

// ============================================================================
// 1. DevicesCard (4×4 单设备/全部可切换 · 8×4 双栏设备总览)
// ============================================================================

const ANC_MODES = ["Noise Cancellation", "Transparency", "Off"] as const;

interface DeviceItem {
	id: string;
	name: string;
	battery: number;
	icon: "phone" | "headphones" | "laptop";
}

const INITIAL_DEVICES: readonly DeviceItem[] = [
	{ id: "iphone", name: "Yuhang's iPhone", battery: 63, icon: "phone" },
	{ id: "sony", name: "SONY WH-1000XM4", battery: 82, icon: "headphones" },
	{ id: "mac", name: "MacBook Pro", battery: 75, icon: "laptop" },
];

function DeviceGlyph(props: { kind: DeviceItem["icon"]; color: string }): JSX.Element {
	return (
		<Canvas
			style={{ width: 20, height: 20 }}
			draw={(ctx) => {
				ctx.clearRect(0, 0, 20, 20);
				ctx.strokeStyle = props.color;
				ctx.fillStyle = props.color;
				ctx.lineWidth = 1.6;
				ctx.lineCap = "round";
				ctx.lineJoin = "round";

				if (props.kind === "phone") {
					ctx.beginPath();
					ctx.roundRect(5.5, 2.5, 9, 15, 2.2);
					ctx.stroke();
					ctx.beginPath();
					ctx.arc(10, 14.8, 0.9, 0, Math.PI * 2);
					ctx.fill();
					return;
				}
				if (props.kind === "headphones") {
					ctx.beginPath();
					ctx.arc(10, 10.5, 6.2, Math.PI, 0);
					ctx.stroke();
					ctx.beginPath();
					ctx.roundRect(3, 10.5, 3.2, 6, 1.4);
					ctx.roundRect(13.8, 10.5, 3.2, 6, 1.4);
					ctx.stroke();
					return;
				}
				ctx.beginPath();
				ctx.roundRect(3.5, 4, 13, 9, 1.5);
				ctx.stroke();
				ctx.beginPath();
				ctx.moveTo(2, 15.2);
				ctx.lineTo(18, 15.2);
				ctx.stroke();
			}}
		/>
	);
}

function AirPodsMaxArt(): JSX.Element {
	return (
		<Canvas
			style={{ width: 104, height: 108 }}
			draw={(ctx) => {
				const th = widgetTheme();
				ctx.clearRect(0, 0, 104, 108);

				const sh = ctx.createRadialGradient(52, 98, 6, 52, 98, 34);
				sh.addColorStop(0, th.isDark ? "rgba(0,0,0,0.45)" : "rgba(15,23,42,0.16)");
				sh.addColorStop(1, "rgba(15,23,42,0)");
				ctx.fillStyle = sh;
				ctx.beginPath();
				ctx.ellipse(52, 98, 34, 6.5, 0, 0, Math.PI * 2);
				ctx.fill();

				const archGrad = ctx.createLinearGradient(18, 14, 86, 14);
				archGrad.addColorStop(0, "#7C91A8");
				archGrad.addColorStop(0.5, "#B6C7D9");
				archGrad.addColorStop(1, "#6C8199");
				ctx.strokeStyle = archGrad;
				ctx.lineWidth = 8;
				ctx.lineCap = "round";
				ctx.beginPath();
				ctx.arc(52, 50, 32, Math.PI * 1.04, Math.PI * 1.96);
				ctx.stroke();

				ctx.strokeStyle = "rgba(255,255,255,0.72)";
				ctx.lineWidth = 1.8;
				ctx.beginPath();
				ctx.arc(52, 50, 32, Math.PI * 1.12, Math.PI * 1.88);
				ctx.stroke();

				ctx.strokeStyle = "#CBD5E1";
				ctx.lineWidth = 3;
				ctx.beginPath();
				ctx.moveTo(21, 50);
				ctx.lineTo(21, 64);
				ctx.moveTo(83, 50);
				ctx.lineTo(83, 64);
				ctx.stroke();

				const drawCup = (x: number, y: number, isLeft: boolean) => {
					const g = ctx.createLinearGradient(x, y, x + 22, y + 38);
					g.addColorStop(0, "#E2ECF5");
					g.addColorStop(0.42, "#B3C5D8");
					g.addColorStop(1, "#7A90A8");
					ctx.fillStyle = g;
					ctx.beginPath();
					ctx.roundRect(x, y, 20, 36, 9.5);
					ctx.fill();

					ctx.fillStyle = "rgba(255,255,255,0.45)";
					ctx.beginPath();
					ctx.roundRect(x + (isLeft ? 3 : 13.5), y + 5, 3, 25, 1.5);
					ctx.fill();

					ctx.fillStyle = "#526375";
					ctx.beginPath();
					ctx.roundRect(x + (isLeft ? 14.5 : 1), y + 3, 5, 30, 2.5);
					ctx.fill();
				};
				drawCup(11, 58, true);
				drawCup(73, 58, false);
			}}
		/>
	);
}

export function DevicesCard(props: { size?: WidgetSize; testID?: string } = {}): JSX.Element {
	const size = props.size ?? "small";
	const listMode = signal(false); // 4×4: false = 单设备 AirPods Max, true = 全部设备
	const ancIdx = signal(0);
	const connectedMap = signal<Record<string, boolean>>({ iphone: true, sony: false, mac: true });

	const toggleDevice = (id: string) => {
		const cur = connectedMap();
		connectedMap.set({ ...cur, [id]: !cur[id] });
	};

	const renderDeviceList = () => (
		<View style={{ flex: 1, justifyContent: "space-between" }}>
			<View style={{ gap: 2 }}>
				{INITIAL_DEVICES.map((dev, idx) => {
					const isConnected = () => !!connectedMap()[dev.id];
					return (
						<View
							role="button"
							accessibilityLabel={`${dev.name} 切换连接状态`}
							onPress={() => toggleDevice(dev.id)}
							style={{
								flexDirection: "row",
								alignItems: "center",
								gap: 12,
								paddingVertical: 10,
								borderTopWidth: idx === 0 ? 0 : 1,
								borderTopColor: widgetTheme().hairline,
								cursor: "pointer",
							}}
						>
							<DeviceGlyph
								kind={dev.icon}
								color={isConnected() ? widgetTheme().fg : widgetTheme().fgMuted}
							/>
							<View style={{ flex: 1, minWidth: 0, gap: 2 }}>
								<Text style={{ fontSize: 14.5, fontWeight: "600", color: isConnected() ? widgetTheme().fg : widgetTheme().fgSub, numberOfLines: 1 }}>
									{dev.name}
								</Text>
								<Text style={{ fontSize: 12, fontWeight: "500", color: isConnected() ? widgetTheme().fgSub : widgetTheme().fgMuted, ...WIDGET_NUM }}>
									{isConnected() ? `${dev.battery}% · Connected` : "Not Connected"}
								</Text>
							</View>
							{/* 迷你电量条 */}
							<If when={isConnected()}>
								<View style={{ width: 34, height: 6, borderRadius: 999, backgroundColor: widgetTheme().track, overflow: "hidden" }}>
									<View style={{ width: `${dev.battery}%`, height: 6, borderRadius: 999, backgroundColor: "#34C759" }} />
								</View>
							</If>
						</View>
					);
				})}
			</View>

			<View
				style={{
					borderTopWidth: 1,
					borderTopColor: widgetTheme().hairline,
					paddingTop: 10,
					flexDirection: "row",
					alignItems: "center",
					justifyContent: "space-between",
				}}
			>
				<Text style={{ fontSize: 11, fontWeight: "700", letterSpacing: 0.7, color: widgetTheme().fgMuted }}>
					3 MORE DEVICES
				</Text>
				<Text style={{ fontSize: 13, fontWeight: "700", color: widgetTheme().fg, ...WIDGET_NUM }}>
					75%
				</Text>
			</View>
		</View>
	);

	if (size === "medium") {
		return (
			<View
				testID={props.testID ?? "devices-card"}
				style={{
					...widgetShell("medium"),
					flexDirection: "row",
					padding: 22,
					gap: 22,
				}}
			>
				{/* 左栏：AirPods Max 主力设备 */}
				<View
					role="button"
					accessibilityLabel="AirPods Max 切换降噪模式"
					onPress={() => ancIdx.set((ancIdx() + 1) % ANC_MODES.length)}
					style={{ width: 256, justifyContent: "space-between", cursor: "pointer" }}
				>
					<View style={{ flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between" }}>
						<AirPodsMaxArt />
						<Text style={{ fontSize: 40, lineHeight: 44, fontWeight: "600", color: widgetTheme().fg, letterSpacing: -1.2, ...WIDGET_NUM }}>
							72%
						</Text>
					</View>
					<View style={{ gap: 4 }}>
						<Text style={{ fontSize: 20, lineHeight: 24, fontWeight: "700", color: widgetTheme().fg }}>
							yuhang's Airpods Max
						</Text>
						<Text style={{ fontSize: 14, fontWeight: "500", color: widgetTheme().fgSub }}>
							{ANC_MODES[ancIdx()]}
						</Text>
					</View>
				</View>

				<View style={{ width: 1, backgroundColor: widgetTheme().hairline, marginVertical: 4 }} />

				{/* 右栏：全部已连接设备列表 */}
				{renderDeviceList()}
			</View>
		);
	}

	return (
		<View
			testID={props.testID ?? "devices-card"}
			style={{
				...widgetShell("small"),
				padding: 20,
				justifyContent: "space-between",
			}}
		>
			{/* 顶栏切换：单设备 / 全部 */}
			<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
				<Text style={{ fontSize: 11, fontWeight: "700", letterSpacing: 0.9, color: widgetTheme().fgMuted }}>
					{listMode() ? "DEVICES" : "AUDIO"}
				</Text>
				<WidgetModePill
					options={["单设备", "全部"]}
					active={listMode() ? 1 : 0}
					onToggle={() => listMode.set(!listMode())}
				/>
			</View>

			<If when={!listMode()}>
				<View
					role="button"
					accessibilityLabel="AirPods Max 切换降噪模式"
					onPress={() => ancIdx.set((ancIdx() + 1) % ANC_MODES.length)}
					style={{ flex: 1, justifyContent: "space-between", paddingTop: 10, cursor: "pointer" }}
				>
					<View style={{ flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between" }}>
						<AirPodsMaxArt />
						<Text style={{ fontSize: 40, lineHeight: 44, fontWeight: "600", color: widgetTheme().fg, letterSpacing: -1.2, ...WIDGET_NUM }}>
							72%
						</Text>
					</View>
					<View style={{ gap: 4 }}>
						<Text style={{ fontSize: 20, lineHeight: 24, fontWeight: "700", color: widgetTheme().fg }}>
							yuhang's Airpods Max
						</Text>
						<Text style={{ fontSize: 14, fontWeight: "500", color: widgetTheme().fgSub }}>
							{ANC_MODES[ancIdx()]}
						</Text>
					</View>
				</View>
			</If>

			<If when={listMode()}>
				<View style={{ flex: 1, paddingTop: 6 }}>{renderDeviceList()}</View>
			</If>
		</View>
	);
}

// ============================================================================
// 2. FilesCard (4×4 网格/列表可切换 · 8×4 左 2×2 网格 + 右详细列表)
// ============================================================================

export function FilesCard(props: { size?: WidgetSize; testID?: string } = {}): JSX.Element {
	const size = props.size ?? "small";
	const listMode = signal(false); // 4×4: false = 2×2 网格, true = 详细列表
	const selected = signal(0);

	const renderBento = (tileDim: number) => (
		<View style={{ gap: 10 }}>
			<View style={{ flexDirection: "row", gap: 10 }}>
				{/* Music 专辑 */}
				<View
					role="button"
					accessibilityLabel="Apple Music 专辑封面"
					onPress={() => selected.set(0)}
					style={{
						width: tileDim,
						height: tileDim,
						borderRadius: 16,
						overflow: "hidden",
						borderWidth: selected() === 0 ? 2 : 1,
						borderColor: selected() === 0 ? "#0A84FF" : widgetTheme().hairline,
						cursor: "pointer",
					}}
				>
					<Canvas
						style={{ width: tileDim, height: tileDim }}
						draw={(ctx) => {
							const bg = ctx.createRadialGradient(tileDim / 2, tileDim * 0.45, 8, tileDim / 2, tileDim / 2, tileDim * 0.65);
							bg.addColorStop(0, "#F3F4F6");
							bg.addColorStop(1, "#CBD5E1");
							ctx.fillStyle = bg;
							ctx.fillRect(0, 0, tileDim, tileDim);
							ctx.strokeStyle = "rgba(15,23,42,0.16)";
							ctx.lineWidth = 3;
							ctx.beginPath();
							ctx.arc(tileDim / 2, tileDim / 2, tileDim * 0.34, 0, Math.PI * 2);
							ctx.stroke();
							ctx.fillStyle = "#1E293B";
							ctx.beginPath();
							ctx.arc(tileDim / 2, tileDim * 0.42, tileDim * 0.13, 0, Math.PI * 2);
							ctx.fill();
							ctx.fillStyle = "#0F172A";
							ctx.beginPath();
							ctx.arc(tileDim / 2, tileDim * 0.86, tileDim * 0.26, Math.PI, 0);
							ctx.fill();
						}}
					/>
					<View style={{ position: "absolute", right: 6, bottom: 6, width: 22, height: 22, borderRadius: 6, backgroundColor: "#FA2D48", alignItems: "center", justifyContent: "center" }}>
						<Text style={{ fontSize: 11, fontWeight: "800", color: "#FFFFFF" }}>♪</Text>
					</View>
				</View>

				{/* PNG 风景图 */}
				<View
					role="button"
					accessibilityLabel="PNG 图像文件"
					onPress={() => selected.set(1)}
					style={{
						width: tileDim,
						height: tileDim,
						borderRadius: 16,
						overflow: "hidden",
						borderWidth: selected() === 1 ? 2 : 1,
						borderColor: selected() === 1 ? "#0A84FF" : widgetTheme().hairline,
						cursor: "pointer",
					}}
				>
					<Canvas
						style={{ width: tileDim, height: tileDim }}
						draw={(ctx) => {
							const th = widgetTheme();
							const split = tileDim * 0.68;
							const sky = ctx.createLinearGradient(0, 0, 0, split);
							sky.addColorStop(0, "#3B82F6");
							sky.addColorStop(1, "#93C5FD");
							ctx.fillStyle = sky;
							ctx.fillRect(0, 0, tileDim, split);
							ctx.fillStyle = "#1E3A8A";
							ctx.beginPath();
							ctx.moveTo(0, split);
							ctx.lineTo(tileDim * 0.34, split * 0.52);
							ctx.lineTo(tileDim * 0.68, split * 0.86);
							ctx.lineTo(tileDim * 0.86, split * 0.65);
							ctx.lineTo(tileDim, split);
							ctx.closePath();
							ctx.fill();
							ctx.fillStyle = th.bg;
							ctx.fillRect(0, split, tileDim, tileDim - split);
							ctx.fillStyle = th.fg;
							ctx.font = "700 11.5px -apple-system, BlinkMacSystemFont, sans-serif";
							ctx.textAlign = "center";
							ctx.textBaseline = "middle";
							ctx.fillText("PNG", tileDim / 2, split + (tileDim - split) / 2);
						}}
					/>
				</View>
			</View>

			<View style={{ flexDirection: "row", gap: 10 }}>
				{/* Lr 黑白人像 */}
				<View
					role="button"
					accessibilityLabel="Lightroom 黑白照片"
					onPress={() => selected.set(2)}
					style={{
						width: tileDim,
						height: tileDim,
						borderRadius: 16,
						overflow: "hidden",
						borderWidth: selected() === 2 ? 2 : 1,
						borderColor: selected() === 2 ? "#0A84FF" : widgetTheme().hairline,
						cursor: "pointer",
					}}
				>
					<Canvas
						style={{ width: tileDim, height: tileDim }}
						draw={(ctx) => {
							ctx.fillStyle = "#E5E7EB";
							ctx.fillRect(0, 0, tileDim, tileDim);
							ctx.fillStyle = "#111827";
							ctx.beginPath();
							ctx.ellipse(tileDim / 2, tileDim / 2, tileDim * 0.36, tileDim * 0.20, -0.15, 0, Math.PI * 2);
							ctx.fill();
							ctx.fillStyle = "#F9FAFB";
							ctx.beginPath();
							ctx.ellipse(tileDim / 2, tileDim / 2, tileDim * 0.28, tileDim * 0.13, -0.15, 0, Math.PI * 2);
							ctx.fill();
							ctx.fillStyle = "#030712";
							ctx.beginPath();
							ctx.arc(tileDim / 2, tileDim / 2, tileDim * 0.10, 0, Math.PI * 2);
							ctx.fill();
						}}
					/>
					<View style={{ position: "absolute", right: 6, bottom: 6, width: 22, height: 22, borderRadius: 6, backgroundColor: "#001E36", borderWidth: 1, borderColor: "#31A8FF", alignItems: "center", justifyContent: "center" }}>
						<Text style={{ fontSize: 10, fontWeight: "800", color: "#31A8FF" }}>Lr</Text>
					</View>
				</View>

				{/* Think Different iA 文档 */}
				<View
					role="button"
					accessibilityLabel="Think Different 笔记"
					onPress={() => selected.set(3)}
					style={{
						width: tileDim,
						height: tileDim,
						borderRadius: 16,
						backgroundColor: widgetTheme().bg,
						borderWidth: selected() === 3 ? 2 : 1,
						borderColor: selected() === 3 ? "#0A84FF" : widgetTheme().hairline,
						padding: 11,
						justifyContent: "space-between",
						cursor: "pointer",
					}}
				>
					<View style={{ gap: 1 }}>
						<Text style={{ fontSize: 14, lineHeight: 17, fontWeight: "700", color: widgetTheme().fg }}>Think</Text>
						<Text style={{ fontSize: 14, lineHeight: 17, fontWeight: "700", color: widgetTheme().fg }}>Different</Text>
					</View>
					<Text style={{ fontSize: 10.5, fontWeight: "500", color: widgetTheme().fgSub, ...WIDGET_NUM }}>2021/5/17</Text>
				</View>
			</View>
		</View>
	);

	const renderList = () => (
		<View style={{ flex: 1, gap: 10, justifyContent: "center" }}>
			{[
				{ idx: 2, title: "Portrait By Jack…", meta: "17/11/21 · Lightroom", badge: "Lr", bg: "#001E36", fg: "#31A8FF" },
				{ idx: 3, title: "Think Different", meta: "7:37 · iA Writer", badge: "iA", bg: widgetTheme().bg, fg: widgetTheme().fg },
				{ idx: 1, title: "Alpine Sky.png", meta: "Yesterday · 4.2 MB", badge: "PNG", bg: "#0A84FF", fg: "#FFFFFF" },
			].map((row) => (
				<View
					role="button"
					accessibilityLabel={row.title}
					onPress={() => selected.set(row.idx)}
					style={{
						flex: 1,
						borderRadius: 16,
						backgroundColor: selected() === row.idx ? widgetTheme().tileActiveBg : widgetTheme().tileBg,
						paddingHorizontal: 14,
						flexDirection: "row",
						alignItems: "center",
						gap: 12,
						cursor: "pointer",
					}}
				>
					<View
						style={{
							width: 34,
							height: 34,
							borderRadius: 9,
							backgroundColor: row.bg,
							borderWidth: 1,
							borderColor: widgetTheme().hairline,
							alignItems: "center",
							justifyContent: "center",
						}}
					>
						<Text style={{ fontSize: 10.5, fontWeight: "800", color: row.fg }}>{row.badge}</Text>
					</View>
					<View style={{ flex: 1, minWidth: 0, gap: 2 }}>
						<Text style={{ fontSize: 15, fontWeight: "700", color: widgetTheme().fg, numberOfLines: 1 }}>
							{row.title}
						</Text>
						<Text style={{ fontSize: 12, fontWeight: "500", color: widgetTheme().fgSub, ...WIDGET_NUM }}>
							{row.meta}
						</Text>
					</View>
				</View>
			))}
		</View>
	);

	if (size === "medium") {
		return (
			<View
				testID={props.testID ?? "files-card"}
				style={{
					...widgetShell("medium", true),
					flexDirection: "row",
					padding: 20,
					gap: 20,
					alignItems: "center",
				}}
			>
				{renderBento(124)}
				<View style={{ flex: 1, height: "100%", justifyContent: "space-between", gap: 10 }}>
					<Text style={{ fontSize: 11.5, fontWeight: "700", letterSpacing: 1, color: widgetTheme().fgMuted }}>
						RECENT WORKS
					</Text>
					{renderList()}
				</View>
			</View>
		);
	}

	return (
		<View
			testID={props.testID ?? "files-card"}
			style={{
				...widgetShell("small", true),
				padding: 16,
				justifyContent: "space-between",
			}}
		>
			<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
				<Text style={{ fontSize: 11, fontWeight: "700", letterSpacing: 0.9, color: widgetTheme().fgMuted }}>
					RECENT FILES
				</Text>
				<WidgetModePill
					options={["网格", "列表"]}
					active={listMode() ? 1 : 0}
					onToggle={() => listMode.set(!listMode())}
				/>
			</View>

			<If when={!listMode()}>
				<View style={{ alignItems: "center", paddingTop: 6 }}>{renderBento(112)}</View>
			</If>

			<If when={listMode()}>
				<View style={{ flex: 1, paddingTop: 10 }}>{renderList()}</View>
			</If>
		</View>
	);
}

// ============================================================================
// 3. FinanceCard (4×4 余额/消费可切换 · 8×4 左白金卡余额 + 右消费明细)
// ============================================================================

const SPENDING_ITEMS = [
	{ name: "Starbucks", meta: "Today · Coffee", amount: "$17.32", bg: "#00704A", mark: "★" },
	{ name: "Apple Store", meta: "Yesterday · Tech", amount: "$127.00", bg: "#1C1C1E", mark: "" },
	{ name: "Uber Trip", meta: "May 16 · Transit", amount: "$34.50", bg: "#111827", mark: "U" },
] as const;

export function FinanceCard(props: { size?: WidgetSize; testID?: string } = {}): JSX.Element {
	const size = props.size ?? "small";
	const spendingMode = signal(false); // 4×4: false = Amex 余额, true = 消费明细
	const masked = signal(false);

	const renderAmexHeader = (w: number, h: number) => (
		<Canvas
			style={{ width: w, height: h }}
			draw={(ctx) => {
				const th = widgetTheme();
				const bg = ctx.createLinearGradient(0, 0, w, h);
				if (th.isDark) {
					bg.addColorStop(0, "#2E3138");
					bg.addColorStop(1, "#1F2126");
				} else {
					bg.addColorStop(0, "#EDEFF2");
					bg.addColorStop(1, "#D5D9E0");
				}
				ctx.fillStyle = bg;
				ctx.fillRect(0, 0, w, h);

				const cx = 20;
				const cy = 18;
				const cw = 122;
				const ch = 76;
				ctx.fillStyle = th.isDark ? "rgba(0,0,0,0.42)" : "rgba(15,23,42,0.14)";
				ctx.beginPath();
				ctx.roundRect(cx + 2, cy + 5, cw, ch, 8);
				ctx.fill();

				const cardGrad = ctx.createLinearGradient(cx, cy, cx + cw, cy + ch);
				cardGrad.addColorStop(0, "#F7F8FA");
				cardGrad.addColorStop(0.38, "#D4D9E2");
				cardGrad.addColorStop(0.65, "#E8ECF2");
				cardGrad.addColorStop(1, "#A8B0BC");
				ctx.fillStyle = cardGrad;
				ctx.beginPath();
				ctx.roundRect(cx, cy, cw, ch, 8);
				ctx.fill();
				ctx.strokeStyle = "rgba(255,255,255,0.75)";
				ctx.lineWidth = 1;
				ctx.stroke();

				ctx.strokeStyle = "rgba(55,65,81,0.30)";
				ctx.lineWidth = 0.9;
				ctx.beginPath();
				ctx.roundRect(cx + 5, cy + 5, cw - 10, ch - 10, 4);
				ctx.stroke();

				ctx.fillStyle = "rgba(55,65,81,0.52)";
				ctx.font = "700 7px -apple-system, BlinkMacSystemFont, sans-serif";
				ctx.textAlign = "center";
				ctx.fillText("AMERICAN EXPRESS", cx + cw / 2, cy + 17);

				ctx.strokeStyle = "rgba(55,65,81,0.38)";
				ctx.lineWidth = 1.1;
				ctx.beginPath();
				ctx.arc(cx + cw / 2, cy + 44, 14, 0, Math.PI * 2);
				ctx.stroke();
				ctx.fillStyle = "rgba(55,65,81,0.16)";
				ctx.fill();
			}}
		/>
	);

	if (size === "medium") {
		return (
			<View
				testID={props.testID ?? "finance-card"}
				style={{
					...widgetShell("medium"),
					flexDirection: "row",
				}}
			>
				{/* 左栏：Amex 卡片 + 余额 */}
				<View
					role="button"
					accessibilityLabel="点击隐藏或显示金额"
					onPress={() => masked.set(!masked())}
					style={{ width: 280, justifyContent: "space-between", cursor: "pointer" }}
				>
					<View style={{ height: 108, overflow: "hidden" }}>{renderAmexHeader(280, 108)}</View>
					<View style={{ flex: 1, padding: 20, justifyContent: "space-between" }}>
						<View style={{ gap: 2 }}>
							<Text style={{ fontSize: 17, fontWeight: "700", color: widgetTheme().fg }}>American Express</Text>
							<Text style={{ fontSize: 13, fontWeight: "600", color: widgetTheme().fgSub, ...WIDGET_NUM }}>•••• 3872</Text>
						</View>
						<View style={{ gap: 2 }}>
							<Text style={{ fontSize: 10.5, fontWeight: "700", letterSpacing: 0.9, color: widgetTheme().fgMuted }}>BALANCE</Text>
							<View style={{ flexDirection: "row", alignItems: "baseline" }}>
								<Text style={{ fontSize: 32, lineHeight: 36, fontWeight: "700", color: widgetTheme().fg, letterSpacing: -0.6, ...WIDGET_NUM }}>
									{masked() ? "$•,•••" : "$1,789"}
								</Text>
								<Text style={{ fontSize: 20, fontWeight: "600", color: widgetTheme().fgMuted, ...WIDGET_NUM }}>
									{masked() ? ".••" : ".22"}
								</Text>
							</View>
						</View>
					</View>
				</View>

				<View style={{ width: 1, backgroundColor: widgetTheme().hairline, marginVertical: 20 }} />

				{/* 右栏：消费账单汇总 */}
				<View style={{ flex: 1, padding: 22, justifyContent: "space-between" }}>
					<View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between" }}>
						<View style={{ gap: 2 }}>
							<Text style={{ fontSize: 10.5, fontWeight: "700", letterSpacing: 0.9, color: widgetTheme().fgMuted }}>
								TOTAL SPENDING
							</Text>
							<Text style={{ fontSize: 28, lineHeight: 32, fontWeight: "700", color: widgetTheme().fg, ...WIDGET_NUM }}>
								{masked() ? "$•••.••" : "$397.25"}
							</Text>
						</View>
						<Text style={{ fontSize: 11.5, fontWeight: "600", color: widgetTheme().fgSub }}>This Week</Text>
					</View>

					<View style={{ gap: 10 }}>
						{SPENDING_ITEMS.map((row) => (
							<View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
								<View
									style={{
										width: 34,
										height: 34,
										borderRadius: 999,
										backgroundColor: row.name === "Apple Store" && widgetTheme().isDark ? "#2C2C2E" : row.bg,
										alignItems: "center",
										justifyContent: "center",
									}}
								>
									<Text style={{ fontSize: 15, fontWeight: "700", color: "#FFFFFF" }}>{row.mark}</Text>
								</View>
								<View style={{ flex: 1, minWidth: 0 }}>
									<Text style={{ fontSize: 14.5, fontWeight: "700", color: widgetTheme().fg }}>{row.name}</Text>
									<Text style={{ fontSize: 11.5, fontWeight: "500", color: widgetTheme().fgSub }}>{row.meta}</Text>
								</View>
								<Text style={{ fontSize: 14.5, fontWeight: "700", color: widgetTheme().fg, ...WIDGET_NUM }}>
									{row.amount}
								</Text>
							</View>
						))}
					</View>
				</View>
			</View>
		);
	}

	return (
		<View testID={props.testID ?? "finance-card"} style={{ ...widgetShell("small") }}>
			<If when={!spendingMode()}>
				<View style={{ flex: 1 }}>
					<View style={{ height: 108, overflow: "hidden" }}>{renderAmexHeader(300, 108)}</View>
					<View
						role="button"
						accessibilityLabel="点击隐藏或显示金额"
						onPress={() => masked.set(!masked())}
						style={{ flex: 1, padding: 20, justifyContent: "space-between", cursor: "pointer" }}
					>
						<View style={{ gap: 2 }}>
							<Text style={{ fontSize: 17, fontWeight: "700", color: widgetTheme().fg }}>American Express</Text>
							<Text style={{ fontSize: 13, fontWeight: "600", color: widgetTheme().fgSub, ...WIDGET_NUM }}>•••• 3872</Text>
						</View>
						<View style={{ gap: 2 }}>
							<Text style={{ fontSize: 10.5, fontWeight: "700", letterSpacing: 0.9, color: widgetTheme().fgMuted }}>BALANCE</Text>
							<View style={{ flexDirection: "row", alignItems: "baseline" }}>
								<Text style={{ fontSize: 32, lineHeight: 36, fontWeight: "700", color: widgetTheme().fg, letterSpacing: -0.6, ...WIDGET_NUM }}>
									{masked() ? "$•,•••" : "$1,789"}
								</Text>
								<Text style={{ fontSize: 20, fontWeight: "600", color: widgetTheme().fgMuted, ...WIDGET_NUM }}>
									{masked() ? ".••" : ".22"}
								</Text>
							</View>
						</View>
					</View>
				</View>
			</If>

			<If when={spendingMode()}>
				<View style={{ flex: 1, padding: 20, paddingTop: 46, justifyContent: "space-between" }}>
					<View style={{ gap: 2 }}>
						<Text style={{ fontSize: 34, lineHeight: 38, fontWeight: "700", color: widgetTheme().fg, letterSpacing: -0.8, ...WIDGET_NUM }}>
							$397.25
						</Text>
						<Text style={{ fontSize: 11, fontWeight: "700", letterSpacing: 0.9, color: widgetTheme().fgMuted }}>
							TOTAL SPENDING
						</Text>
					</View>
					<View style={{ gap: 12 }}>
						{SPENDING_ITEMS.slice(0, 2).map((row) => (
							<View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
								<View
									style={{
										width: 38,
										height: 38,
										borderRadius: 999,
										backgroundColor: row.name === "Apple Store" && widgetTheme().isDark ? "#2C2C2E" : row.bg,
										alignItems: "center",
										justifyContent: "center",
									}}
								>
									<Text style={{ fontSize: 16, fontWeight: "700", color: "#FFFFFF" }}>{row.mark}</Text>
								</View>
								<View style={{ flex: 1, minWidth: 0, gap: 1 }}>
									<Text style={{ fontSize: 15.5, fontWeight: "700", color: widgetTheme().fg }}>{row.name}</Text>
									<Text style={{ fontSize: 13.5, fontWeight: "600", color: widgetTheme().fgSub, ...WIDGET_NUM }}>{row.amount}</Text>
								</View>
							</View>
						))}
					</View>
				</View>
			</If>

			{/* 右上角切换：余额 / 明细 */}
			<View style={{ position: "absolute", right: 14, top: 14 }}>
				<WidgetModePill
					options={["余额", "明细"]}
					active={spendingMode() ? 1 : 0}
					onToggle={() => spendingMode.set(!spendingMode())}
				/>
			</View>
		</View>
	);
}
