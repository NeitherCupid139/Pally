// 播客磁带机卡（PodcastCard）：
// 深梅紫哑光硬件机身 + 荧光薰衣草声波窗 + 超大倒计时数字 + 物理倍速与播放键。

import { Canvas, Text, View, signal, type JSX } from "nsgo";
import { Icons } from "../Icons";
import { WIDGET_NUM, WIDGET_SIZE, type WidgetSize } from "./kit-widget";

const SPEEDS = ["1x", "1.25x", "1.5x", "2x"] as const;

export function PodcastCard(props: { size?: WidgetSize; testID?: string } = {}): JSX.Element {
	const size = props.size ?? "small";
	const speedIdx = signal(0);
	const playing = signal(true);
	const dim = WIDGET_SIZE[size];

	const cassetteBg = (
		<Canvas
			style={{ position: "absolute", left: 0, top: 0, width: dim.width, height: dim.height }}
			draw={(ctx) => {
				const g = ctx.createLinearGradient(0, 0, dim.width * 0.6, dim.height);
				g.addColorStop(0, "#2B1E4C");
				g.addColorStop(0.55, "#1B1332");
				g.addColorStop(1, "#110B21");
				ctx.fillStyle = g;
				ctx.fillRect(0, 0, dim.width, dim.height);

				// 极细磁带机横向纹理线
				ctx.strokeStyle = "rgba(255,255,255,0.03)";
				ctx.lineWidth = 1;
				for (let y = 12; y < dim.height; y += 12) {
					ctx.beginPath();
					ctx.moveTo(0, y);
					ctx.lineTo(dim.width, y);
					ctx.stroke();
				}
			}}
		/>
	);

	const waveformWindow = (w: number, h: number) => (
		<Canvas
			style={{ width: w, height: h }}
			draw={(ctx) => {
				ctx.clearRect(0, 0, w, h);
				ctx.fillStyle = "#0E091B";
				ctx.beginPath();
				ctx.roundRect(0, 0, w, h, 14);
				ctx.fill();
				ctx.strokeStyle = "rgba(196,181,253,0.16)";
				ctx.lineWidth = 1;
				ctx.stroke();

				const heights = [14, 26, 38, 22, 34, 44, 28, 18, 40, 46, 26, 36, 42, 20, 30, 44, 28, 16, 32, 22, 36, 20];
				const count = w > 260 ? heights.length : 16;
				const pad = 14;
				const step = (w - pad * 2) / count;
				for (let i = 0; i < count; i++) {
					const bh = Math.min(h - 16, (heights[i] ?? 24) * (playing() ? 1 : 0.45));
					const played = i < Math.floor(count * 0.58);
					ctx.fillStyle = played ? "#C4B5FD" : "rgba(196,181,253,0.20)";
					ctx.beginPath();
					ctx.roundRect(pad + i * step + 2, h / 2 - bh / 2, Math.max(4, step - 5), bh, 2.5);
					ctx.fill();
				}
			}}
		/>
	);

	const shellStyle = {
		width: dim.width,
		height: dim.height,
		borderRadius: 34,
		backgroundColor: "#1B1332",
		overflow: "hidden" as const,
		boxShadow:
			"inset 0 1px 0 rgba(216,180,254,0.22), 0 0 0 1px rgba(196,181,253,0.12), 0 22px 48px -12px rgba(12,6,28,0.68)",
	};

	const mainDeck = (
		<View style={{ width: 300, height: 300, padding: 24, justifyContent: "space-between" }}>
			<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
				<View style={{ gap: 2, flex: 1, minWidth: 0, paddingRight: 10 }}>
					<Text style={{ fontSize: 19, lineHeight: 23, fontWeight: "700", color: "#FFFFFF", numberOfLines: 1 }}>
						Need Bad Wonder
					</Text>
					<Text style={{ fontSize: 12.5, fontWeight: "500", color: "rgba(216,180,254,0.62)", numberOfLines: 1 }}>
						Dressing · Ep. 42
					</Text>
				</View>
				<View
					role="button"
					accessibilityLabel={playing() ? "暂停播客" : "播放播客"}
					onPress={() => playing.set(!playing())}
					style={{
						width: 42,
						height: 42,
						borderRadius: 999,
						backgroundColor: "#C4B5FD",
						alignItems: "center",
						justifyContent: "center",
						cursor: "pointer",
					}}
				>
					<Icons name={playing() ? "pause" : "play"} size={17} color="#160E2B" />
				</View>
			</View>

			{waveformWindow(252, 74)}

			<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
				<Text
					style={{
						fontSize: 40,
						lineHeight: 42,
						fontWeight: "800",
						letterSpacing: -1.6,
						color: "#FFFFFF",
						...WIDGET_NUM,
					}}
				>
					-37:25
				</Text>
				<View
					role="button"
					accessibilityLabel={`播放倍速 ${SPEEDS[speedIdx()]}`}
					onPress={() => speedIdx.set((speedIdx() + 1) % SPEEDS.length)}
					style={{
						paddingHorizontal: 13,
						height: 32,
						borderRadius: 999,
						backgroundColor: "rgba(196,181,253,0.16)",
						borderWidth: 1,
						borderColor: "rgba(196,181,253,0.28)",
						alignItems: "center",
						justifyContent: "center",
						cursor: "pointer",
					}}
				>
					<Text style={{ fontSize: 13, fontWeight: "800", color: "#E9D5FF", ...WIDGET_NUM }}>
						{SPEEDS[speedIdx()]}
					</Text>
				</View>
			</View>
		</View>
	);

	if (size === "medium") {
		return (
			<View testID={props.testID ?? "podcast-card"} style={{ ...shellStyle, flexDirection: "row" }}>
				{cassetteBg}
				{mainDeck}
				<View style={{ width: 1, marginVertical: 24, backgroundColor: "rgba(196,181,253,0.14)" }} />
				<View style={{ flex: 1, padding: 24, justifyContent: "space-between" }}>
					<View style={{ gap: 6 }}>
						<Text style={{ fontSize: 11, fontWeight: "700", letterSpacing: 1.2, color: "rgba(216,180,254,0.55)", fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace" }}>
							CHAPTER 03 · 18:14
						</Text>
						<Text style={{ fontSize: 20, lineHeight: 25, fontWeight: "700", color: "#FFFFFF" }}>
							Why Physical Controls Feel Alive
						</Text>
						<Text style={{ fontSize: 13, lineHeight: 19, color: "rgba(233,213,255,0.68)" }}>
							On tactile feedback, hardware constraints, and designing software that feels like an instrument.
						</Text>
					</View>

					<View style={{ gap: 8 }}>
						<View style={{ height: 6, borderRadius: 999, backgroundColor: "rgba(196,181,253,0.16)", overflow: "hidden" }}>
							<View style={{ width: "58%", height: 6, borderRadius: 999, backgroundColor: "#C4B5FD" }} />
						</View>
						<View style={{ flexDirection: "row", justifyContent: "space-between" }}>
							<Text style={{ fontSize: 11.5, fontWeight: "600", color: "rgba(216,180,254,0.58)", ...WIDGET_NUM }}>24:10</Text>
							<Text style={{ fontSize: 11.5, fontWeight: "600", color: "rgba(216,180,254,0.58)", ...WIDGET_NUM }}>61:35</Text>
						</View>
					</View>
				</View>
			</View>
		);
	}

	return (
		<View testID={props.testID ?? "podcast-card"} style={shellStyle}>
			{cassetteBg}
			{mainDeck}
		</View>
	);
}
