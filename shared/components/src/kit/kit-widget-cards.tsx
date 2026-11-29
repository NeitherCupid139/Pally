// 桌面小组件（智能建议 / 即时消息 / 下载进度 / 播客播放）：
// 全部支持 4×4 (small) 与 8×4 (medium) 双尺寸差异化排版 + 浅色/深色双主题自适应。

import { Canvas, Text, View, signal, type JSX } from "nsh";
import { Icons } from "../Icons";
import { WIDGET_NUM, WIDGET_SIZE, type WidgetSize } from "./kit-widget";
import { widgetShell, widgetTheme } from "./kit-widget-theme";

// ============================================================================
// 1. SiriCard (4×4 主推建议 · 8×4 主推 + 右侧快捷建议列)
// ============================================================================

const SIRI_SUGGESTIONS = [
	{ app: "Things 3", time: "9:41 PM", reason: "Based On Routine", tint: "#2F80ED", sub: "Inbox · 4 tasks due" },
	{ app: "Calendar", time: "10:00 AM", reason: "Based On Location", tint: "#FF453A", sub: "Google I/O Keynote" },
	{ app: "Bear Notes", time: "2:15 PM", reason: "Based On Recent", tint: "#E5484D", sub: "Think Different draft" },
] as const;

function SiriOrb(): JSX.Element {
	return (
		<Canvas
			style={{ width: 32, height: 32, flexShrink: 0 }}
			draw={(ctx) => {
				ctx.clearRect(0, 0, 32, 32);
				const cx = 16;
				const cy = 16;
				const r = 14;
				const base = ctx.createRadialGradient(cx, cy, 2, cx, cy, r);
				base.addColorStop(0, "#1E2A6E");
				base.addColorStop(0.7, "#11163A");
				base.addColorStop(1, "#0B0E24");
				ctx.fillStyle = base;
				ctx.beginPath();
				ctx.arc(cx, cy, r, 0, Math.PI * 2);
				ctx.fill();

				const blobs: [number, number, number, string][] = [
					[12, 13, 9, "rgba(56, 189, 248, 0.85)"],
					[20, 14, 9, "rgba(236, 72, 153, 0.82)"],
					[16, 20, 8, "rgba(129, 140, 248, 0.85)"],
				];
				for (const [bx, by, br, col] of blobs) {
					const g = ctx.createRadialGradient(bx, by, 1, bx, by, br);
					g.addColorStop(0, col);
					g.addColorStop(1, "rgba(0,0,0,0)");
					ctx.fillStyle = g;
					ctx.beginPath();
					ctx.arc(bx, by, br, 0, Math.PI * 2);
					ctx.fill();
				}

				const core = ctx.createRadialGradient(cx, cy, 0, cx, cy, 6);
				core.addColorStop(0, "rgba(255,255,255,0.92)");
				core.addColorStop(1, "rgba(255,255,255,0)");
				ctx.fillStyle = core;
				ctx.beginPath();
				ctx.arc(cx, cy, 6, 0, Math.PI * 2);
				ctx.fill();

				ctx.strokeStyle = "rgba(255,255,255,0.32)";
				ctx.lineWidth = 1;
				ctx.beginPath();
				ctx.arc(cx, cy, r - 0.5, 0, Math.PI * 2);
				ctx.stroke();
			}}
		/>
	);
}

function ThingsAppIcon(props: { accent: string; dim?: number }): JSX.Element {
	const d = props.dim ?? 88;
	return (
		<Canvas
			style={{ width: d, height: d }}
			draw={(ctx) => {
				const th = widgetTheme();
				const s = d / 92;
				ctx.clearRect(0, 0, d, d);
				ctx.save();
				ctx.scale(s, s);
				ctx.fillStyle = th.isDark ? "rgba(0,0,0,0.38)" : "rgba(15,23,42,0.14)";
				ctx.beginPath();
				ctx.roundRect(8, 10, 76, 78, 20);
				ctx.fill();

				const grad = ctx.createLinearGradient(0, 4, 0, 84);
				grad.addColorStop(0, "#59ADFF");
				grad.addColorStop(0.5, "#3389F5");
				grad.addColorStop(1, props.accent);
				ctx.fillStyle = grad;
				ctx.beginPath();
				ctx.roundRect(6, 4, 80, 80, 20);
				ctx.fill();
				ctx.strokeStyle = "rgba(255,255,255,0.32)";
				ctx.lineWidth = 1;
				ctx.stroke();

				const paperGrad = ctx.createLinearGradient(16, 14, 16, 74);
				paperGrad.addColorStop(0, "#FFFFFF");
				paperGrad.addColorStop(1, "#EEF2F6");
				ctx.fillStyle = paperGrad;
				ctx.beginPath();
				ctx.roundRect(16, 14, 60, 60, 12);
				ctx.fill();

				ctx.strokeStyle = "#1D2432";
				ctx.lineWidth = 6.2;
				ctx.lineCap = "round";
				ctx.lineJoin = "round";
				ctx.beginPath();
				ctx.moveTo(31, 46);
				ctx.lineTo(42.5, 57.5);
				ctx.lineTo(62, 31.5);
				ctx.stroke();
				ctx.restore();
			}}
		/>
	);
}

export function SiriCard(props: { size?: WidgetSize; testID?: string } = {}): JSX.Element {
	const size = props.size ?? "small";
	const idx = signal(0);
	const item = () => SIRI_SUGGESTIONS[idx()]!;

	if (size === "medium") {
		return (
			<View
				testID={props.testID ?? "siri-card"}
				style={{
					...widgetShell("medium"),
					flexDirection: "row",
					padding: 22,
					gap: 22,
				}}
			>
				{/* 左半：主推建议 */}
				<View style={{ width: 256, justifyContent: "space-between" }}>
					<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
						<Text style={{ fontSize: 11.5, fontWeight: "700", letterSpacing: 1.1, color: widgetTheme().fgMuted }}>
							SUGGESTIONS
						</Text>
						<SiriOrb />
					</View>
					<ThingsAppIcon accent={item().tint} dim={84} />
					<View style={{ gap: 5 }}>
						<Text style={{ fontSize: 20, lineHeight: 24, fontWeight: "600", color: widgetTheme().fg, numberOfLines: 1 }}>
							{`Open “${item().app}”`}
						</Text>
						<View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
							<Icons name="clock" size={12.5} color={widgetTheme().fgSub} />
							<Text style={{ fontSize: 12, fontWeight: "500", color: widgetTheme().fgSub, ...WIDGET_NUM }}>
								{`${item().time} · ${item().reason}`}
							</Text>
						</View>
					</View>
				</View>

				<View style={{ width: 1, backgroundColor: widgetTheme().hairline, marginVertical: 4 }} />

				{/* 右半：更多智能推荐队列 */}
				<View style={{ flex: 1, justifyContent: "space-between" }}>
					<Text style={{ fontSize: 11.5, fontWeight: "700", letterSpacing: 1, color: widgetTheme().fgMuted }}>
						NEXT UP
					</Text>
					<View style={{ gap: 10 }}>
						{SIRI_SUGGESTIONS.map((s, i) => {
							const active = () => idx() === i;
							return (
								<View
									role="button"
									accessibilityLabel={`选择建议 ${s.app}`}
									onPress={() => idx.set(i)}
									style={{
										flexDirection: "row",
										alignItems: "center",
										gap: 12,
										padding: 12,
										borderRadius: 16,
										backgroundColor: active() ? widgetTheme().tileActiveBg : widgetTheme().tileBg,
										cursor: "pointer",
									}}
								>
									<View style={{ width: 10, height: 10, borderRadius: 999, backgroundColor: s.tint }} />
									<View style={{ flex: 1, minWidth: 0, gap: 2 }}>
										<Text style={{ fontSize: 14.5, fontWeight: "700", color: widgetTheme().fg }}>{s.app}</Text>
										<Text style={{ fontSize: 12, fontWeight: "500", color: widgetTheme().fgSub, numberOfLines: 1 }}>
											{s.sub}
										</Text>
									</View>
									<Text style={{ fontSize: 11.5, fontWeight: "600", color: widgetTheme().fgMuted, ...WIDGET_NUM }}>
										{s.time}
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
			testID={props.testID ?? "siri-card"}
			role="button"
			accessibilityLabel="Siri 建议卡，点击切换建议"
			onPress={() => idx.set((idx() + 1) % SIRI_SUGGESTIONS.length)}
			style={{
				...widgetShell("small"),
				padding: 22,
				justifyContent: "space-between",
				cursor: "pointer",
			}}
		>
			<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
				<Text style={{ fontSize: 12, fontWeight: "700", letterSpacing: 1.1, color: widgetTheme().fgMuted }}>
					SUGGESTIONS
				</Text>
				<SiriOrb />
			</View>
			<ThingsAppIcon accent={item().tint} />
			<View style={{ gap: 6 }}>
				<Text style={{ fontSize: 21, lineHeight: 25, fontWeight: "600", color: widgetTheme().fg, numberOfLines: 1 }}>
					{`Open “${item().app}”`}
				</Text>
				<View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
					<Icons name="clock" size={13} color={widgetTheme().fgSub} />
					<Text style={{ fontSize: 12.5, fontWeight: "500", color: widgetTheme().fgSub, numberOfLines: 1, ...WIDGET_NUM }}>
						{`${item().time} · ${item().reason}`}
					</Text>
				</View>
			</View>
		</View>
	);
}

// ============================================================================
// 2. MessageCard (4×4 单气泡 · 8×4 会话列表 + 聊天气泡)
// ============================================================================

const MESSAGES_FEED = [
	{
		sender: "Kip Collison",
		time: "13 mins ago",
		text: "Here's to the crazy ones. The misfits, the rebels. The troublemakers…",
		reply: "Always love that quote. Let's ship it!",
		unread: 9,
	},
	{
		sender: "Lin Yuhang",
		time: "4 mins ago",
		text: "The round pegs in the square holes. The ones who see things differently.",
		reply: "Reviewing the updated 8×4 layout now.",
		unread: 3,
	},
	{
		sender: "Maya Chen",
		time: "Just now",
		text: "Let's review the final widget specs at 5:30 PM right before the keynote!",
		reply: "Count me in, see you at 5:30.",
		unread: 1,
	},
] as const;

export function MessageCard(props: { size?: WidgetSize; testID?: string } = {}): JSX.Element {
	const size = props.size ?? "small";
	const msgIdx = signal(0);
	const msg = () => MESSAGES_FEED[msgIdx()]!;

	if (size === "medium") {
		return (
			<View
				testID={props.testID ?? "message-card"}
				style={{
					...widgetShell("medium"),
					flexDirection: "row",
					padding: 20,
					gap: 20,
				}}
			>
				{/* 左栏：联系人会话列表 */}
				<View style={{ width: 218, justifyContent: "space-between" }}>
					<Text style={{ fontSize: 11.5, fontWeight: "700", letterSpacing: 1, color: widgetTheme().fgMuted }}>
						MESSAGES
					</Text>
					<View style={{ gap: 8 }}>
						{MESSAGES_FEED.map((m, i) => {
							const active = () => msgIdx() === i;
							return (
								<View
									role="button"
									accessibilityLabel={`切换会话 ${m.sender}`}
									onPress={() => msgIdx.set(i)}
									style={{
										flexDirection: "row",
										alignItems: "center",
										gap: 10,
										padding: 10,
										borderRadius: 14,
										backgroundColor: active() ? widgetTheme().tileActiveBg : "transparent",
										cursor: "pointer",
									}}
								>
									<View
										style={{
											width: 34,
											height: 34,
											borderRadius: 999,
											backgroundColor: active() ? "#0A84FF" : widgetTheme().pillBg,
											alignItems: "center",
											justifyContent: "center",
										}}
									>
										<Text style={{ fontSize: 13, fontWeight: "700", color: active() ? "#FFFFFF" : widgetTheme().fg }}>
											{m.sender.slice(0, 1)}
										</Text>
									</View>
									<View style={{ flex: 1, minWidth: 0, gap: 1 }}>
										<Text style={{ fontSize: 14, fontWeight: "700", color: widgetTheme().fg, numberOfLines: 1 }}>
											{m.sender}
										</Text>
										<Text style={{ fontSize: 11.5, fontWeight: "500", color: widgetTheme().fgSub }}>
											{m.time}
										</Text>
									</View>
									<View style={{ paddingHorizontal: 7, height: 20, borderRadius: 999, backgroundColor: widgetTheme().pillBg, alignItems: "center", justifyContent: "center" }}>
										<Text style={{ fontSize: 11, fontWeight: "700", color: widgetTheme().fg, ...WIDGET_NUM }}>
											{`+${m.unread}`}
										</Text>
									</View>
								</View>
							);
						})}
					</View>
				</View>

				<View style={{ width: 1, backgroundColor: widgetTheme().hairline, marginVertical: 4 }} />

				{/* 右栏：完整双气泡对话 */}
				<View style={{ flex: 1, justifyContent: "space-between", paddingVertical: 2 }}>
					<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
						<Text style={{ fontSize: 16, fontWeight: "700", color: widgetTheme().fg }}>{msg().sender}</Text>
						<Text style={{ fontSize: 12, fontWeight: "500", color: widgetTheme().fgSub }}>{msg().time}</Text>
					</View>

					<View style={{ gap: 10 }}>
						<View
							style={{
								alignSelf: "flex-start",
								maxWidth: "90%",
								backgroundColor: "#0A84FF",
								borderRadius: 18,
								borderBottomLeftRadius: 5,
								paddingHorizontal: 14,
								paddingVertical: 11,
							}}
						>
							<Text style={{ fontSize: 14, lineHeight: 20, fontWeight: "500", color: "#FFFFFF" }}>
								{msg().text}
							</Text>
						</View>
						<View
							style={{
								alignSelf: "flex-end",
								maxWidth: "82%",
								backgroundColor: widgetTheme().tileBg,
								borderRadius: 18,
								borderBottomRightRadius: 5,
								paddingHorizontal: 14,
								paddingVertical: 10,
							}}
						>
							<Text style={{ fontSize: 13.5, lineHeight: 19, fontWeight: "500", color: widgetTheme().fg }}>
								{msg().reply}
							</Text>
						</View>
					</View>

					<Text style={{ fontSize: 11.5, fontWeight: "500", color: widgetTheme().fgMuted }}>
						Delivered · iMessage
					</Text>
				</View>
			</View>
		);
	}

	return (
		<View
			testID={props.testID ?? "message-card"}
			role="button"
			accessibilityLabel="即时消息气泡卡，点击查看下一条"
			onPress={() => msgIdx.set((msgIdx() + 1) % MESSAGES_FEED.length)}
			style={{
				...widgetShell("small"),
				padding: 20,
				justifyContent: "space-between",
				cursor: "pointer",
			}}
		>
			<View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
				<View style={{ width: 42, height: 42, borderRadius: 999, backgroundColor: "#1F2937", overflow: "hidden" }}>
					<Canvas
						style={{ width: 42, height: 42 }}
						draw={(ctx) => {
							const g = ctx.createLinearGradient(0, 0, 42, 42);
							g.addColorStop(0, "#64748B");
							g.addColorStop(1, "#1E293B");
							ctx.fillStyle = g;
							ctx.fillRect(0, 0, 42, 42);
							ctx.fillStyle = "#E2E8F0";
							ctx.beginPath();
							ctx.arc(21, 16, 7.5, 0, Math.PI * 2);
							ctx.fill();
							ctx.beginPath();
							ctx.arc(21, 38, 13, Math.PI, 0);
							ctx.fill();
						}}
					/>
				</View>
				<View style={{ flex: 1, minWidth: 0, gap: 1 }}>
					<Text style={{ fontSize: 16, fontWeight: "700", color: widgetTheme().fg, numberOfLines: 1 }}>{msg().sender}</Text>
					<Text style={{ fontSize: 12.5, fontWeight: "500", color: widgetTheme().fgSub }}>{msg().time}</Text>
				</View>
			</View>

			<View
				style={{
					backgroundColor: "#0A84FF",
					borderRadius: 20,
					borderBottomLeftRadius: 6,
					paddingHorizontal: 16,
					paddingVertical: 14,
					boxShadow: "0 8px 20px -6px rgba(10, 132, 255, 0.42)",
				}}
			>
				<Text style={{ fontSize: 15.5, lineHeight: 22, fontWeight: "500", color: "#FFFFFF" }}>{msg().text}</Text>
			</View>

			<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
				<Text style={{ fontSize: 11.5, fontWeight: "600", color: widgetTheme().fgMuted }}>Messages</Text>
				<View style={{ paddingHorizontal: 10, height: 26, borderRadius: 999, backgroundColor: widgetTheme().pillBg, alignItems: "center", justifyContent: "center" }}>
					<Text style={{ fontSize: 13, fontWeight: "700", color: widgetTheme().fg, ...WIDGET_NUM }}>{`+${msg().unread}`}</Text>
				</View>
			</View>
		</View>
	);
}

// ============================================================================
// 3. DownloadCard (4×4 视频预览 + 72% · 8×4 高清预览 + 速率与队列)
// ============================================================================

export function DownloadCard(props: { size?: WidgetSize; testID?: string } = {}): JSX.Element {
	const size = props.size ?? "small";
	const pct = signal(72);
	const dim = WIDGET_SIZE[size];
	const bump = () => pct.set(pct() >= 100 ? 36 : Math.min(100, pct() + 14));

	const renderThumb = (w: number, h: number) => (
		<View style={{ width: w, height: h, borderRadius: 16, backgroundColor: "#0B1119", overflow: "hidden", borderWidth: 1, borderColor: widgetTheme().hairline }}>
			<Canvas
				style={{ width: w, height: h }}
				draw={(ctx) => {
					const g = ctx.createLinearGradient(0, 0, w, h);
					g.addColorStop(0, "#1D2B3E");
					g.addColorStop(0.5, "#0F1724");
					g.addColorStop(1, "#2A1F3D");
					ctx.fillStyle = g;
					ctx.fillRect(0, 0, w, h);

					const glow = ctx.createRadialGradient(w / 2, h * 0.45, 6, w / 2, h * 0.45, w * 0.36);
					glow.addColorStop(0, "rgba(96, 165, 250, 0.45)");
					glow.addColorStop(1, "rgba(96, 165, 250, 0)");
					ctx.fillStyle = glow;
					ctx.fillRect(0, 0, w, h);

					ctx.fillStyle = "rgba(255,255,255,0.18)";
					ctx.beginPath();
					ctx.arc(w / 2, h / 2, 20, 0, Math.PI * 2);
					ctx.fill();
					ctx.fillStyle = "#FFFFFF";
					ctx.beginPath();
					ctx.moveTo(w / 2 - 5, h / 2 - 8);
					ctx.lineTo(w / 2 + 9, h / 2);
					ctx.lineTo(w / 2 - 5, h / 2 + 8);
					ctx.closePath();
					ctx.fill();
				}}
			/>
		</View>
	);

	if (size === "medium") {
		return (
			<View
				testID={props.testID ?? "download-card"}
				role="button"
				accessibilityLabel="下载进度卡，点击推进进度"
				onPress={bump}
				style={{
					...widgetShell("medium"),
					backgroundColor: widgetTheme().isDark ? "#16202C" : "#FFFFFF",
					flexDirection: "row",
					padding: 22,
					gap: 22,
					alignItems: "center",
					cursor: "pointer",
				}}
			>
				{renderThumb(240, 256)}
				<View style={{ flex: 1, height: "100%", justifyContent: "space-between", paddingVertical: 4 }}>
					<View style={{ gap: 6 }}>
						<Text style={{ fontSize: 11.5, fontWeight: "700", letterSpacing: 1, color: widgetTheme().fgMuted }}>
							DOWNLOADING · 4K HDR
						</Text>
						<Text style={{ fontSize: 22, lineHeight: 26, fontWeight: "700", color: widgetTheme().fg }}>
							Introducing Apple Silicon
						</Text>
						<Text style={{ fontSize: 13.5, fontWeight: "500", color: widgetTheme().fgSub }}>
							youtube.com · 1.84 GB / 2.56 GB
						</Text>
					</View>

					<View style={{ gap: 10 }}>
						<View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" }}>
							<Text style={{ fontSize: 34, fontWeight: "700", color: widgetTheme().fg, ...WIDGET_NUM }}>
								{`${pct()}%`}
							</Text>
							<Text style={{ fontSize: 13, fontWeight: "600", color: widgetTheme().fgSub, ...WIDGET_NUM }}>
								42.6 MB/s · 18s left
							</Text>
						</View>
						<View style={{ height: 8, borderRadius: 999, backgroundColor: widgetTheme().track, overflow: "hidden" }}>
							<View
								style={{
									width: `${pct()}%`,
									height: 8,
									borderRadius: 999,
									backgroundColor: widgetTheme().isDark ? "#FFFFFF" : "#0A84FF",
								}}
							/>
						</View>
					</View>
				</View>
			</View>
		);
	}

	return (
		<View
			testID={props.testID ?? "download-card"}
			role="button"
			accessibilityLabel="下载进度卡，点击推进进度"
			onPress={bump}
			style={{
				...widgetShell("small"),
				backgroundColor: widgetTheme().isDark ? "#16202C" : "#FFFFFF",
				cursor: "pointer",
			}}
		>
			<If when={widgetTheme().isDark}>
				<Canvas
					style={{ position: "absolute", left: 0, top: 0, width: dim.width, height: dim.height }}
					draw={(ctx) => {
						const g = ctx.createLinearGradient(0, 0, dim.width, dim.height);
						g.addColorStop(0, "#243447");
						g.addColorStop(0.55, "#172230");
						g.addColorStop(1, "#0F1722");
						ctx.fillStyle = g;
						ctx.fillRect(0, 0, dim.width, dim.height);
					}}
				/>
			</If>

			<View style={{ flex: 1, padding: 22, justifyContent: "space-between" }}>
				{renderThumb(256, 126)}
				<View style={{ gap: 3 }}>
					<Text style={{ fontSize: 18, fontWeight: "700", color: widgetTheme().fg, numberOfLines: 1 }}>
						Introducing Apple…
					</Text>
					<Text style={{ fontSize: 13, fontWeight: "500", color: widgetTheme().fgSub }}>youtube.com</Text>
				</View>
				<View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
					<View style={{ flex: 1, height: 7, borderRadius: 999, backgroundColor: widgetTheme().track, overflow: "hidden" }}>
						<View style={{ width: `${pct()}%`, height: 7, borderRadius: 999, backgroundColor: widgetTheme().isDark ? "#FFFFFF" : "#0A84FF" }} />
					</View>
					<Text style={{ fontSize: 15, fontWeight: "700", color: widgetTheme().fg, ...WIDGET_NUM }}>{`${pct()}%`}</Text>
				</View>
			</View>
		</View>
	);
}

// ============================================================================
// 4. PodcastCard (4×4 封面标 + -37:25 · 8×4 左封面与倍速 + 右声波进度与章节)
// ============================================================================

const SPEEDS = ["1x", "1.25x", "1.5x", "2x"] as const;

function PodcastWaveIcon(props: { size?: number } = {}): JSX.Element {
	const d = props.size ?? 46;
	return (
		<Canvas
			style={{ width: d, height: d }}
			draw={(ctx) => {
				const s = d / 46;
				ctx.clearRect(0, 0, d, d);
				ctx.save();
				ctx.scale(s, s);
				ctx.fillStyle = "#FFFFFF";
				ctx.beginPath();
				ctx.roundRect(0, 0, 46, 46, 12);
				ctx.fill();
				ctx.strokeStyle = "rgba(0,0,0,0.06)";
				ctx.lineWidth = 1;
				ctx.stroke();

				const bars: [number, number, string][] = [
					[11, 10, "#4285F4"],
					[17, 20, "#EA4335"],
					[23, 28, "#FBBC05"],
					[29, 20, "#34A853"],
					[35, 10, "#A855F7"],
				];
				ctx.lineCap = "round";
				ctx.lineWidth = 3.4;
				for (const [x, h, col] of bars) {
					ctx.strokeStyle = col;
					ctx.beginPath();
					ctx.moveTo(x, 23 - h / 2);
					ctx.lineTo(x, 23 + h / 2);
					ctx.stroke();
				}
				ctx.restore();
			}}
		/>
	);
}

export function PodcastCard(props: { size?: WidgetSize; testID?: string } = {}): JSX.Element {
	const size = props.size ?? "small";
	const speedIdx = signal(0);
	const playing = signal(true);
	const dim = WIDGET_SIZE[size];

	const bgCanvas = (
		<Canvas
			style={{ position: "absolute", left: 0, top: 0, width: dim.width, height: dim.height }}
			draw={(ctx) => {
				const th = widgetTheme();
				const g = ctx.createLinearGradient(0, 0, dim.width, dim.height);
				if (th.isDark) {
					g.addColorStop(0, "#4B369D");
					g.addColorStop(0.55, "#2F226A");
					g.addColorStop(1, "#1D1546");
				} else {
					g.addColorStop(0, "#FFFFFF");
					g.addColorStop(0.6, "#F5F2FF");
					g.addColorStop(1, "#EAE4FF");
				}
				ctx.fillStyle = g;
				ctx.fillRect(0, 0, dim.width, dim.height);
			}}
		/>
	);

	const ink = () => (widgetTheme().isDark ? "#FFFFFF" : "#22184D");
	const subInk = () => (widgetTheme().isDark ? "rgba(224,218,255,0.68)" : "#6D5CAE");

	if (size === "medium") {
		return (
			<View
				testID={props.testID ?? "podcast-card"}
				style={{
					...widgetShell("medium"),
					backgroundColor: widgetTheme().isDark ? "#2C2063" : "#F3F0FF",
				}}
			>
				{bgCanvas}
				<View style={{ flex: 1, flexDirection: "row", padding: 24, gap: 24, alignItems: "center" }}>
					<View style={{ width: 220, height: "100%", justifyContent: "space-between" }}>
						<PodcastWaveIcon size={64} />
						<View style={{ gap: 4 }}>
							<Text style={{ fontSize: 22, lineHeight: 26, fontWeight: "700", color: ink() }}>
								Need Bad Wonder
							</Text>
							<Text style={{ fontSize: 13.5, fontWeight: "500", color: subInk() }}>
								Dressing · June 14, 2021
							</Text>
						</View>
					</View>

					<View style={{ flex: 1, height: "100%", justifyContent: "space-between" }}>
						<View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
							<Text style={{ fontSize: 11.5, fontWeight: "700", letterSpacing: 1, color: subInk() }}>
								EPISODE 42 · CHAPTER 3
							</Text>
							<View
								role="button"
								accessibilityLabel={`播放倍速 ${SPEEDS[speedIdx()]}`}
								onPress={() => speedIdx.set((speedIdx() + 1) % SPEEDS.length)}
								style={{
									paddingHorizontal: 12,
									height: 28,
									borderRadius: 999,
									backgroundColor: widgetTheme().isDark ? "rgba(255,255,255,0.16)" : "rgba(75,54,157,0.12)",
									alignItems: "center",
									justifyContent: "center",
									cursor: "pointer",
								}}
							>
								<Text style={{ fontSize: 12.5, fontWeight: "700", color: ink(), ...WIDGET_NUM }}>
									{SPEEDS[speedIdx()]}
								</Text>
							</View>
						</View>

						{/* 声波进度条 */}
						<Canvas
							style={{ width: 300, height: 56 }}
							draw={(ctx) => {
								const dark = widgetTheme().isDark;
								ctx.clearRect(0, 0, 300, 56);
								const heights = [16, 28, 42, 22, 34, 48, 30, 18, 40, 50, 26, 36, 44, 20, 32, 46, 28, 18, 34, 24, 38, 22, 14, 30];
								const gap = 300 / heights.length;
								heights.forEach((h, i) => {
									const played = i < 14;
									ctx.fillStyle = played
										? dark ? "#FFFFFF" : "#4B369D"
										: dark ? "rgba(255,255,255,0.24)" : "rgba(75,54,157,0.20)";
									ctx.beginPath();
									ctx.roundRect(i * gap + 2, 28 - h / 2, 5, h, 2.5);
									ctx.fill();
								});
							}}
						/>

						<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
							<Text style={{ fontSize: 32, lineHeight: 36, fontWeight: "700", color: ink(), ...WIDGET_NUM }}>
								-37:25
							</Text>
							<View
								role="button"
								accessibilityLabel={playing() ? "暂停播客" : "播放播客"}
								onPress={() => playing.set(!playing())}
								style={{
									width: 44,
									height: 44,
									borderRadius: 999,
									backgroundColor: widgetTheme().isDark ? "#FFFFFF" : "#4B369D",
									alignItems: "center",
									justifyContent: "center",
									cursor: "pointer",
								}}
							>
								<Text style={{ fontSize: 16, fontWeight: "800", color: widgetTheme().isDark ? "#22184D" : "#FFFFFF" }}>
									{playing() ? "❚❚" : "▶"}
								</Text>
							</View>
						</View>
					</View>
				</View>
			</View>
		);
	}

	return (
		<View
			testID={props.testID ?? "podcast-card"}
			style={{
				...widgetShell("small"),
				backgroundColor: widgetTheme().isDark ? "#2C2063" : "#F3F0FF",
			}}
		>
			{bgCanvas}
			<View style={{ flex: 1, padding: 22, justifyContent: "space-between" }}>
				<PodcastWaveIcon />
				<View style={{ gap: 5 }}>
					<Text style={{ fontSize: 22, lineHeight: 26, fontWeight: "700", color: ink(), numberOfLines: 1 }}>
						Need Bad Wonder
					</Text>
					<Text style={{ fontSize: 13.5, fontWeight: "500", color: subInk(), numberOfLines: 1 }}>
						Dressing · June 14, 2021
					</Text>
				</View>
				<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
					<Text style={{ fontSize: 34, lineHeight: 38, fontWeight: "700", color: ink(), ...WIDGET_NUM }}>
						-37:25
					</Text>
					<View
						role="button"
						accessibilityLabel={`播放倍速 ${SPEEDS[speedIdx()]}`}
						onPress={() => speedIdx.set((speedIdx() + 1) % SPEEDS.length)}
						style={{
							paddingHorizontal: 12,
							height: 30,
							borderRadius: 999,
							backgroundColor: widgetTheme().isDark ? "rgba(255,255,255,0.16)" : "rgba(75,54,157,0.12)",
							alignItems: "center",
							justifyContent: "center",
							cursor: "pointer",
						}}
					>
						<Text style={{ fontSize: 13, fontWeight: "700", color: ink(), ...WIDGET_NUM }}>
							{SPEEDS[speedIdx()]}
						</Text>
					</View>
				</View>
			</View>
		</View>
	);
}
