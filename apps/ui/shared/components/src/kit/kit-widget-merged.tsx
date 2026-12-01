// 核心融合器物感 Agent 卡片（阳极银铝电量仪表 / 暖砂纸面印样盘 / 曜石黑叙事预算卡）：
// 一卡一材质、零流水线白底顶栏，支持 4×4 (small) 与 8×4 (medium) 双尺寸。

import { Canvas, Text, View, signal, type JSX } from "nsgo";
import { Icons } from "../Icons";
import { WIDGET_NUM, type WidgetSize } from "./kit-widget";

// ============================================================================
// 1. DevicesCard (4×4 阳极银铝电量仪表 · 8×4 电量仪表 + 内陷电池格矩阵)
// ============================================================================

const ANC_MODES = ["Noise Cancellation", "Transparency", "Off"] as const;

interface DeviceItem {
	id: string;
	name: string;
	battery: number;
	icon: "smartphone" | "volume-2" | "monitor";
}

const INITIAL_DEVICES: readonly DeviceItem[] = [
	{ id: "iphone", name: "Yuhang's iPhone", battery: 63, icon: "smartphone" },
	{ id: "sony", name: "SONY WH-1000XM4", battery: 82, icon: "volume-2" },
	{ id: "mac", name: "MacBook Pro", battery: 75, icon: "monitor" },
];

function SegmentedBatteryArc(props: { pct: number }): JSX.Element {
	return (
		<Canvas
			style={{ width: 108, height: 108 }}
			draw={(ctx) => {
				ctx.clearRect(0, 0, 108, 108);
				const cx = 54;
				const cy = 54;
				const r = 44;
				const total = 24;
				const lit = Math.round((props.pct / 100) * total);
				for (let i = 0; i < total; i++) {
					const a = (i / total) * Math.PI * 2 - Math.PI / 2;
					const on = i < lit;
					ctx.strokeStyle = on ? "#16C752" : "rgba(17,18,22,0.14)";
					ctx.lineWidth = 4.2;
					ctx.lineCap = "round";
					ctx.beginPath();
					ctx.moveTo(cx + Math.cos(a) * (r - 8), cy + Math.sin(a) * (r - 8));
					ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
					ctx.stroke();
				}
			}}
		/>
	);
}

export function DevicesCard(props: { size?: WidgetSize; testID?: string } = {}): JSX.Element {
	const size = props.size ?? "small";
	const listMode = signal(false);
	const ancIdx = signal(0);
	const connectedMap = signal<Record<string, boolean>>({ iphone: true, sony: false, mac: true });

	const toggleDevice = (id: string) => {
		const cur = connectedMap();
		connectedMap.set({ ...cur, [id]: !cur[id] });
	};

	const dim = size === "medium" ? { width: 600, height: 300 } : { width: 300, height: 300 };

	const aluminumBg = (
		<Canvas
			style={{ position: "absolute", left: 0, top: 0, width: dim.width, height: dim.height }}
			draw={(ctx) => {
				const g = ctx.createLinearGradient(0, 0, dim.width * 0.45, dim.height);
				g.addColorStop(0, "#EEF0F4");
				g.addColorStop(0.55, "#E4E7ED");
				g.addColorStop(1, "#D8DCE4");
				ctx.fillStyle = g;
				ctx.fillRect(0, 0, dim.width, dim.height);
			}}
		/>
	);

	const shellStyle = {
		width: dim.width,
		height: dim.height,
		borderRadius: 34,
		backgroundColor: "#E4E7ED",
		overflow: "hidden" as const,
		boxShadow:
			"inset 0 1px 0 rgba(255,255,255,0.92), 0 0 0 1px rgba(17,18,22,0.09), 0 20px 44px -12px rgba(17,18,22,0.18)",
	};

	const renderHeroAudio = () => (
		<View
			role="button"
			accessibilityLabel="AirPods Max 切换降噪模式"
			onPress={() => ancIdx.set((ancIdx() + 1) % ANC_MODES.length)}
			style={{ flex: 1, justifyContent: "space-between", cursor: "pointer" }}
		>
			<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
				<View style={{ width: 108, height: 108, alignItems: "center", justifyContent: "center" }}>
					<SegmentedBatteryArc pct={72} />
					<View style={{ position: "absolute" }}>
						<Icons name="volume-2" size={26} color="#141518" />
					</View>
				</View>
				<Text
					style={{
						fontSize: 54,
						lineHeight: 56,
						fontWeight: "800",
						letterSpacing: -2.4,
						color: "#111216",
						...WIDGET_NUM,
					}}
				>
					72%
				</Text>
			</View>

			<View style={{ gap: 3 }}>
				<Text style={{ fontSize: 19, lineHeight: 23, fontWeight: "700", letterSpacing: -0.4, color: "#111216" }}>
					yuhang's Airpods Max
				</Text>
				<Text style={{ fontSize: 13, fontWeight: "600", color: "#5E626E" }}>
					{ANC_MODES[ancIdx()]}
				</Text>
			</View>
		</View>
	);

	const renderDeviceCells = () => (
		<View style={{ flex: 1, justifyContent: "space-between", gap: 8 }}>
			{INITIAL_DEVICES.map((dev) => {
				const isConnected = () => !!connectedMap()[dev.id];
				return (
					<View
						role="button"
						accessibilityLabel={`${dev.name} 切换连接状态`}
						onPress={() => toggleDevice(dev.id)}
						style={{
							flex: 1,
							borderRadius: 16,
							backgroundColor: isConnected() ? "#F7F8FA" : "rgba(17,18,22,0.04)",
							borderWidth: 1,
							borderColor: isConnected() ? "rgba(17,18,22,0.08)" : "transparent",
							paddingHorizontal: 14,
							flexDirection: "row",
							alignItems: "center",
							gap: 12,
							cursor: "pointer",
						}}
					>
						<Icons name={dev.icon} size={17} color={isConnected() ? "#111216" : "#8E929E"} />
						<View style={{ flex: 1, minWidth: 0, gap: 1 }}>
							<Text style={{ fontSize: 14, fontWeight: "700", color: isConnected() ? "#111216" : "#787C88", numberOfLines: 1 }}>
								{dev.name}
							</Text>
							<Text style={{ fontSize: 11, fontWeight: "600", color: isConnected() ? "#16A34A" : "#8E929E", ...WIDGET_NUM }}>
								{isConnected() ? `${dev.battery}% · Connected` : "Standby"}
							</Text>
						</View>
						<If when={isConnected()}>
							<View style={{ width: 36, height: 12, borderRadius: 4, backgroundColor: "rgba(17,18,22,0.10)", padding: 2 }}>
								<View style={{ width: `${dev.battery}%`, height: "100%", borderRadius: 2, backgroundColor: "#16C752" }} />
							</View>
						</If>
					</View>
				);
			})}
		</View>
	);

	if (size === "medium") {
		return (
			<View testID={props.testID ?? "devices-card"} style={{ ...shellStyle, flexDirection: "row" }}>
				{aluminumBg}
				<View style={{ width: 300, padding: 24 }}>{renderHeroAudio()}</View>
				<View style={{ width: 1, marginVertical: 24, backgroundColor: "rgba(17,18,22,0.10)" }} />
				<View style={{ flex: 1, padding: 22 }}>{renderDeviceCells()}</View>
			</View>
		);
	}

	return (
		<View testID={props.testID ?? "devices-card"} style={shellStyle}>
			{aluminumBg}
			<View style={{ flex: 1, padding: 22, justifyContent: "space-between" }}>
				<View style={{ flexDirection: "row", justifyContent: "flex-end" }}>
					<View
						role="button"
						accessibilityLabel="切换视图 单设备 / 全部"
						onPress={() => listMode.set(!listMode())}
						style={{
							flexDirection: "row",
							alignItems: "center",
							padding: 2,
							borderRadius: 999,
							backgroundColor: "rgba(17,18,22,0.08)",
							cursor: "pointer",
						}}
					>
						{(["单设备", "全部"] as const).map((label, i) => {
							const on = (listMode() ? 1 : 0) === i;
							return (
								<View
									style={{
										paddingHorizontal: 9,
										height: 22,
										borderRadius: 999,
										alignItems: "center",
										justifyContent: "center",
										backgroundColor: on ? "#141518" : "transparent",
									}}
								>
									<Text style={{ fontSize: 10.5, fontWeight: "700", color: on ? "#FFFFFF" : "#5E626E" }}>
										{label}
									</Text>
								</View>
							);
						})}
					</View>
				</View>

				<If when={!listMode()}>
					<View style={{ flex: 1, paddingTop: 6 }}>{renderHeroAudio()}</View>
				</If>
				<If when={listMode()}>
					<View style={{ flex: 1, paddingTop: 10 }}>{renderDeviceCells()}</View>
				</If>
			</View>
		</View>
	);
}

// ============================================================================
// 2. FilesCard (4×4 暖砂纸面印样陈列盘 · 8×4 印样盘 + 纸质索引清单)
// ============================================================================

const FILE_TILES = [
	{ idx: 0, title: "Midnight Mix", tag: "FLAC", meta: "42 MB", icon: "radio" as const, surface: "#1E1A2E", ink: "#FFFFFF", accent: "#FB7185" },
	{ idx: 1, title: "Alpine Sky", tag: "RAW", meta: "4.2 MB", icon: "image" as const, surface: "#1E3A5F", ink: "#FFFFFF", accent: "#38BDF8" },
	{ idx: 2, title: "Portrait", tag: "LR", meta: "17/11", icon: "sparkles" as const, surface: "#FFFFFF", ink: "#141416", accent: "#0284C7" },
	{ idx: 3, title: "Manifesto", tag: "MD", meta: "Draft", icon: "file-text" as const, surface: "#FAF7F0", ink: "#141416", accent: "#78716C" },
] as const;

export function FilesCard(props: { size?: WidgetSize; testID?: string } = {}): JSX.Element {
	const size = props.size ?? "small";
	const selected = signal(0);
	const dim = size === "medium" ? { width: 600, height: 300 } : { width: 300, height: 300 };

	const shellStyle = {
		width: dim.width,
		height: dim.height,
		borderRadius: 34,
		backgroundColor: "#E5DFD2",
		overflow: "hidden" as const,
		boxShadow:
			"inset 0 1px 0 rgba(255,255,255,0.75), 0 0 0 1px rgba(40,34,24,0.10), 0 20px 44px -12px rgba(40,34,24,0.20)",
	};

	const renderSheets = (tileDim: number) => (
		<View style={{ gap: 12 }}>
			{[0, 2].map((start) => (
				<View style={{ flexDirection: "row", gap: 12 }}>
					{FILE_TILES.slice(start, start + 2).map((tile) => {
						const isSel = () => selected() === tile.idx;
						return (
							<View
								role="button"
								accessibilityLabel={tile.title}
								onPress={() => selected.set(tile.idx)}
								style={{
									width: tileDim,
									height: tileDim,
									borderRadius: 18,
									backgroundColor: tile.surface,
									padding: 13,
									justifyContent: "space-between",
									boxShadow: isSel()
										? "0 0 0 2px #141416, 0 12px 24px -6px rgba(24,20,14,0.34)"
										: "0 6px 14px -4px rgba(24,20,14,0.18)",
									cursor: "pointer",
								}}
							>
								<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
									<Icons name={tile.icon} size={17} color={tile.accent} />
									<Text
										style={{
											fontSize: 10,
											fontWeight: "800",
											letterSpacing: 0.8,
											color: tile.ink === "#FFFFFF" ? "rgba(255,255,255,0.58)" : "#8C877E",
											fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
										}}
									>
										{tile.tag}
									</Text>
								</View>
								<View style={{ gap: 2 }}>
									<Text style={{ fontSize: 13.5, lineHeight: 17, fontWeight: "700", color: tile.ink, numberOfLines: 1 }}>
										{tile.title}
									</Text>
									<Text
										style={{
											fontSize: 10.5,
											fontWeight: "600",
											color: tile.ink === "#FFFFFF" ? "rgba(255,255,255,0.62)" : "#78736A",
											...WIDGET_NUM,
										}}
									>
										{tile.meta}
									</Text>
								</View>
							</View>
						);
					})}
				</View>
			))}
		</View>
	);

	if (size === "medium") {
		return (
			<View testID={props.testID ?? "files-card"} style={{ ...shellStyle, flexDirection: "row", alignItems: "center" }}>
				<View style={{ width: 300, height: 300, alignItems: "center", justifyContent: "center" }}>
					{renderSheets(120)}
				</View>
				<View style={{ width: 1, height: 244, backgroundColor: "rgba(40,34,24,0.12)" }} />
				<View style={{ flex: 1, height: "100%", padding: 24, justifyContent: "space-between" }}>
					<Text style={{ fontSize: 11, fontWeight: "800", letterSpacing: 1.2, color: "#787166", fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace" }}>
						CONTACT SHEET · 04
					</Text>
					<View style={{ gap: 6 }}>
						{FILE_TILES.map((row) => {
							const active = () => selected() === row.idx;
							return (
								<View
									role="button"
									accessibilityLabel={row.title}
									onPress={() => selected.set(row.idx)}
									style={{
										flexDirection: "row",
										alignItems: "center",
										justifyContent: "space-between",
										paddingHorizontal: 14,
										paddingVertical: 11,
										borderRadius: 14,
										backgroundColor: active() ? "#191816" : "rgba(255,255,255,0.45)",
										cursor: "pointer",
									}}
								>
									<View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
										<Icons name={row.icon} size={15} color={active() ? row.accent : "#57534E"} />
										<Text style={{ fontSize: 14.5, fontWeight: "700", color: active() ? "#FFFFFF" : "#1C1917" }}>
											{row.title}
										</Text>
									</View>
									<Text
										style={{
											fontSize: 11.5,
											fontWeight: "600",
											color: active() ? "rgba(255,255,255,0.68)" : "#78716C",
											fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
											...WIDGET_NUM,
										}}
									>
										{`${row.tag} · ${row.meta}`}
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
			testID={props.testID ?? "files-card"}
			style={{ ...shellStyle, alignItems: "center", justifyContent: "center" }}
		>
			{renderSheets(122)}
		</View>
	);
}

// ============================================================================
// 3. FinanceCard (4×4 曜石黑叙事排版预算卡 · 8×4 叙事预算 + 深色消费明细)
// ============================================================================

interface BudgetProfile {
	balance: string;
	last4: string;
	spentToday: string;
	lastAmount: string;
	merchant: string;
	brandColor: string;
	accent: string;
}

const BUDGET_PROFILES: readonly BudgetProfile[] = [
	{
		balance: "$1,341.46",
		last4: "*7654",
		spentToday: "$87.9",
		lastAmount: "$23",
		merchant: "Starbucks",
		brandColor: "#00704A",
		accent: "#24F05E",
	},
	{
		balance: "$4,820.10",
		last4: "*3872",
		spentToday: "$127.0",
		lastAmount: "$127",
		merchant: "Apple Store",
		brandColor: "#2C2C30",
		accent: "#38BDF8",
	},
];

const SPENDING_ITEMS = [
	{ name: "Starbucks", meta: "Today · 09:18", amount: "$23.00", accent: "#00704A", icon: "coffee" as const },
	{ name: "Whole Foods", meta: "Today · 08:05", amount: "$64.90", accent: "#16A34A", icon: "shopping-bag" as const },
	{ name: "Apple Store", meta: "Yesterday · Hardware", amount: "$127.00", accent: "#A1A1AA", icon: "apple" as const },
] as const;

function InlineBrandBadge(props: { merchant: string; color: string }): JSX.Element {
	return (
		<Canvas
			style={{ width: 26, height: 26 }}
			draw={(ctx) => {
				ctx.clearRect(0, 0, 26, 26);
				ctx.fillStyle = props.color;
				ctx.beginPath();
				ctx.arc(13, 13, 12.5, 0, Math.PI * 2);
				ctx.fill();

				ctx.strokeStyle = "rgba(255,255,255,0.88)";
				ctx.lineWidth = 1.4;
				ctx.beginPath();
				ctx.arc(13, 13, 9.5, 0, Math.PI * 2);
				ctx.stroke();

				ctx.fillStyle = "#FFFFFF";
				ctx.beginPath();
				ctx.arc(13, 11.2, 3.2, 0, Math.PI * 2);
				ctx.fill();
				ctx.beginPath();
				ctx.arc(13, 19.5, 5.2, Math.PI * 1.12, Math.PI * 1.88);
				ctx.fill();
			}}
		/>
	);
}

export function FinanceCard(props: { size?: WidgetSize; testID?: string } = {}): JSX.Element {
	const size = props.size ?? "small";
	const profileIdx = signal(0);
	const p = () => BUDGET_PROFILES[profileIdx()]!;
	const dim = size === "medium" ? { width: 600, height: 300 } : { width: 300, height: 300 };

	const obsidianBg = (
		<Canvas
			style={{ position: "absolute", left: 0, top: 0, width: dim.width, height: dim.height }}
			draw={(ctx) => {
				const g = ctx.createLinearGradient(0, 0, dim.width * 0.6, dim.height);
				g.addColorStop(0, "#1E1E22");
				g.addColorStop(0.45, "#121215");
				g.addColorStop(1, "#0A0A0C");
				ctx.fillStyle = g;
				ctx.fillRect(0, 0, dim.width, dim.height);
			}}
		/>
	);

	const proseLineStyle = {
		flexDirection: "row" as const,
		alignItems: "center" as const,
		flexWrap: "nowrap" as const,
	};
	const mutedWord = {
		fontSize: 25,
		lineHeight: 33,
		fontWeight: "500" as const,
		letterSpacing: -0.6,
		color: "#7E7E87",
	};
	const brightWord = {
		fontSize: 25,
		lineHeight: 33,
		fontWeight: "600" as const,
		letterSpacing: -0.6,
		color: "#F5F5F7",
		...WIDGET_NUM,
	};

	const narrativePane = (
		<View
			role="button"
			accessibilityLabel="预算叙事卡，点击切换银行卡"
			onPress={() => profileIdx.set((profileIdx() + 1) % BUDGET_PROFILES.length)}
			style={{
				width: 300,
				height: 300,
				paddingHorizontal: 24,
				paddingVertical: 26,
				justifyContent: "space-between",
				cursor: "pointer",
			}}
		>
			<Text
				style={{
					fontSize: 31,
					lineHeight: 36,
					fontWeight: "600",
					letterSpacing: -0.9,
					color: p().accent,
					...WIDGET_NUM,
				}}
			>
				{p().balance}
			</Text>

			<View style={{ gap: 2 }}>
				<View style={proseLineStyle}>
					<Text style={mutedWord}>{"on card "}</Text>
					<Text style={brightWord}>{p().last4}</Text>
				</View>
				<View style={proseLineStyle}>
					<Text style={brightWord}>{p().spentToday}</Text>
					<Text style={mutedWord}>{" spent"}</Text>
				</View>
				<View style={proseLineStyle}>
					<Text style={mutedWord}>{"today. Last "}</Text>
					<Text style={brightWord}>{p().lastAmount}</Text>
				</View>
				<Text style={mutedWord}>purchase at</Text>
			</View>

			<View style={{ flexDirection: "row", alignItems: "center", gap: 9 }}>
				<InlineBrandBadge merchant={p().merchant} color={p().brandColor} />
				<Text
					style={{
						fontSize: 26,
						lineHeight: 30,
						fontWeight: "600",
						letterSpacing: -0.6,
						color: "#FFFFFF",
					}}
				>
					{p().merchant}
				</Text>
			</View>
		</View>
	);

	const shellStyle = {
		width: dim.width,
		height: dim.height,
		borderRadius: 34,
		backgroundColor: "#111113",
		overflow: "hidden" as const,
		boxShadow:
			"inset 0 1px 0 rgba(255,255,255,0.14), 0 0 0 1px rgba(255,255,255,0.08), 0 22px 48px -12px rgba(0,0,0,0.62)",
	};

	if (size === "medium") {
		return (
			<View testID={props.testID ?? "finance-card"} style={{ ...shellStyle, flexDirection: "row" }}>
				{obsidianBg}
				{narrativePane}
				<View style={{ width: 1, marginVertical: 26, backgroundColor: "rgba(255,255,255,0.09)" }} />
				<View style={{ flex: 1, padding: 26, justifyContent: "space-between" }}>
					<View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between" }}>
						<Text style={{ fontSize: 11, fontWeight: "700", letterSpacing: 1.2, color: "#7E7E87" }}>
							RECENT ACTIVITY
						</Text>
						<Text style={{ fontSize: 12, fontWeight: "600", color: p().accent, ...WIDGET_NUM }}>
							{p().last4}
						</Text>
					</View>

					<View>
						{SPENDING_ITEMS.map((row, idx) => (
							<View
								style={{
									flexDirection: "row",
									alignItems: "center",
									gap: 12,
									paddingVertical: 11,
									borderTopWidth: idx === 0 ? 0 : 1,
									borderTopColor: "rgba(255,255,255,0.08)",
								}}
							>
								<View
									style={{
										width: 32,
										height: 32,
										borderRadius: 999,
										backgroundColor: "rgba(255,255,255,0.08)",
										alignItems: "center",
										justifyContent: "center",
									}}
								>
									<Icons name={row.icon} size={15} color="#F5F5F7" />
								</View>
								<View style={{ flex: 1, minWidth: 0 }}>
									<Text style={{ fontSize: 15, fontWeight: "600", color: "#F5F5F7" }}>{row.name}</Text>
									<Text style={{ fontSize: 11.5, fontWeight: "500", color: "#7E7E87" }}>{row.meta}</Text>
								</View>
								<Text style={{ fontSize: 15, fontWeight: "700", color: "#FFFFFF", ...WIDGET_NUM }}>
									{row.amount}
								</Text>
							</View>
						))}
					</View>

					<View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
						<Text style={{ fontSize: 12, fontWeight: "500", color: "#7E7E87" }}>Daily Limit</Text>
						<Text style={{ fontSize: 13, fontWeight: "700", color: "#F5F5F7", ...WIDGET_NUM }}>
							$87.9 / $200
						</Text>
					</View>
				</View>
			</View>
		);
	}

	return (
		<View testID={props.testID ?? "finance-card"} style={shellStyle}>
			{obsidianBg}
			{narrativePane}
		</View>
	);
}
