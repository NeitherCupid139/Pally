// CassettePlayer —— 磁带播放卡。
//
// 复刻自人工提供的 React 原型（cassette player，NASA 音源演示）：深色磁带壳
// （四角螺丝 + 噪点）+ 浅色纸质标签（Archive 11 / One Small Step / Side A /
// 200769 与三色条纹）+ 观察窗（双卷盘齿轮 + 此消彼长的磁带卷）+ 进度条与
// 时间读数 + 梯形按钮排（重绕 / 播放暂停 / 静音）。
//
// NSH（[nsh.dev](https://nsh.dev/)）TSX 适配：
// 1. 无音频环境：进度由内部 tick 定时器**模拟**推进（真实音频属宿主能力，不在
//    画廊演示范围），到带尾回卷继续（原型 loop 默认开）；读数如实是模拟值。
// 2. 原型的 SVG 卷盘与磁带卷：观察窗整体 `<Canvas>` 自绘；draw 读 `time()`
//    信号逐 tick 重绘（Canvas 的 draw 追踪信号，同 kit-stock）。
// 3. feTurbulence 噪点纹理：固定种子的 Canvas 撒点近似（重绘稳定）。
// 4. 磁带卷要裁进观察窗而 Canvas 无 clip()：复合路径 fill("evenodd") 反向
//    遮罩（窗外的部分盖回壳色）。
// 5. 梯形按钮排：clip-path 无 → Canvas 画梯形底，按钮叠上。
// 6. 进度条复用套件 Slider（规格与原型的 3px 细轨不同，套件统一）；图标用
//    套件 Icons（play / pause / rotate-ccw / volume-2 / volume-x）。

import {
	Canvas,
	Text,
	View,
	effect,
	reduceMotion,
	signal,
	type CanvasRenderingContext2D,
	type JSX,
	type ViewStyle,
} from "nsh";
import { Button } from "nsh/base";
import { Icons, type IconsName } from "../Icons";
import { Slider } from "./kit-controls";

const SECTION_BG = "#fafaf9";
const INK = "#25211d";
const SHELL_W = 530;
const SHELL_H = 335;
const LABEL_W = 440;
const LABEL_H = 223;
const WINDOW_W = 286;
const WINDOW_H = 76;
const REEL_R = 29.5;
const TAU = Math.PI * 2;
const EASE_OUT = "cubic-bezier(0.22, 1, 0.36, 1)";

/** 演示曲目长度（秒）；无真实音频，时长即模拟值。 */
const TRACK_DURATION = 90;
const TICK_MS = 60;
const MIN_REWIND_MS = 220;
const MAX_REWIND_MS = 1000;

const easeInOutCubic = (p: number) =>
	p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;

const formatTime = (seconds: number) => {
	if (!Number.isFinite(seconds)) return "0:00";
	const m = Math.floor(seconds / 60);
	const s = Math.floor(seconds % 60);
	return `${m}:${String(s).padStart(2, "0")}`;
};

/** 壳面噪点：固定种子撒点（feTurbulence 的近似，重绘稳定）。 */
function drawNoise(cx: CanvasRenderingContext2D, w: number, h: number) {
	let seed = 7;
	const rand = () => {
		seed = (seed * 16807) % 2147483647;
		return seed / 2147483647;
	};
	cx.clearRect(0, 0, w, h);
	for (let i = 0; i < 900; i += 1) {
		cx.fillStyle = rand() > 0.5 ? "rgba(255, 255, 255, 0.05)" : "rgba(0, 0, 0, 0.09)";
		cx.fillRect(rand() * w, rand() * h, 1.4, 1.4);
	}
}

/** 观察窗：磁带卷（随进度左收右长）+ 双卷盘齿轮（角度 = 时间 × 300°）。 */
function drawWindow(cx: CanvasRenderingContext2D, t: number) {
	cx.clearRect(0, 0, WINDOW_W, WINDOW_H);
	const progress = Math.min(Math.max(t / TRACK_DURATION, 0), 1);
	const angle = (((t * 300) % 360) * Math.PI) / 180;
	const winX = 80;
	const winY = 9;
	const winW = 126;
	const winH = 58;

	// 窗外全是壳色，小窗底色先铺——磁带卷叠在底色上、裁剪进窗内才可见
	// （先画卷再铺窗底会把卷整个盖掉，观察窗就永远是静态色块）。
	cx.fillStyle = "#1b1a18";
	cx.fillRect(0, 0, WINDOW_W, WINDOW_H);
	cx.beginPath();
	cx.roundRect(winX, winY, winW, winH, 3);
	cx.fillStyle = "#393631";
	cx.fill();

	// 磁带卷：裁剪进小窗，随进度左收右长
	const spool = (centerX: number, r: number) => {
		const rings = Math.ceil(r / 2);
		for (let i = rings; i >= 1; i -= 1) {
			cx.beginPath();
			cx.arc(centerX, WINDOW_H / 2, i * 2, 0, TAU);
			cx.fillStyle = i % 2 === 0 ? "#171717" : "#050505";
			cx.fill();
		}
	};
	cx.save();
	cx.beginPath();
	cx.roundRect(winX, winY, winW, winH, 3);
	cx.clip();
	spool(winX + 15, 137 * (1 - 0.4 * progress));
	spool(winX + winW - 15, 137 * (0.6 + 0.4 * progress));
	cx.restore();

	// 顶缘高光（玻璃反光压在磁带卷上）
	cx.beginPath();
	cx.roundRect(winX, winY, winW, winH, 3);
	const sheen = cx.createLinearGradient(0, winY, 0, winY + winH * 0.45);
	sheen.addColorStop(0, "rgba(255, 255, 255, 0.1)");
	sheen.addColorStop(1, "rgba(255, 255, 255, 0)");
	cx.fillStyle = sheen;
	cx.fill();

	// 分隔条
	cx.fillStyle = "rgba(224, 215, 195, 0.28)";
	for (let i = 0; i < 5; i += 1) {
		cx.fillRect(winX + (winW * (2 * i + 1)) / 10 - 1, winY + winH * 0.29, 2, winH * 0.42);
	}

	// 小窗描边
	cx.lineWidth = 2;
	cx.strokeStyle = "#11100f";
	cx.beginPath();
	cx.roundRect(winX, winY, winW, winH, 3);
	cx.stroke();

	// 双卷盘齿轮（同一角度）
	const reel = (centerX: number) => {
		cx.save();
		cx.translate(centerX, WINDOW_H / 2);
		cx.rotate(angle);
		cx.beginPath();
		cx.arc(0, 0, REEL_R, 0, TAU);
		cx.fillStyle = "#fafaf9";
		cx.fill();
		for (let k = 0; k < 6; k += 1) {
			cx.save();
			cx.rotate((k * 60 * Math.PI) / 180);
			cx.beginPath();
			cx.roundRect(-4, -26.5, 8, 11.5, 2);
			cx.fillStyle = "#1b1a18";
			cx.fill();
			cx.lineWidth = 1.25;
			cx.lineJoin = "round";
			cx.strokeStyle = "#11100f";
			cx.stroke();
			cx.restore();
		}
		cx.restore();
		cx.beginPath();
		cx.arc(centerX, WINDOW_H / 2, REEL_R - 1.5, 0, TAU);
		cx.lineWidth = 3;
		cx.strokeStyle = "#1b1a18";
		cx.stroke();
	};
	reel(72);
	reel(214);
}

/** 梯形按钮排的底（原型的 clip-path polygon）。 */
function drawCluster(cx: CanvasRenderingContext2D, w: number, h: number) {
	cx.clearRect(0, 0, w, h);
	const inset = w * 0.13;
	cx.beginPath();
	cx.moveTo(inset, 0);
	cx.lineTo(w - inset, 0);
	cx.lineTo(w, h);
	cx.lineTo(0, h);
	cx.closePath();
	cx.fillStyle = "rgba(99, 99, 94, 0.2)";
	cx.fill();
}

function Screw(props: { x: number; y: number }) {
	return (
		<View
			aria-hidden
			style={{
				position: "absolute",
				left: props.x,
				top: props.y,
				width: 18,
				height: 18,
				borderRadius: 999,
				borderWidth: 1,
				borderColor: "#060606",
				backgroundColor: "#3a3a37",
				alignItems: "center",
				justifyContent: "center",
				boxShadow: "inset 0 1px 1px rgba(255, 255, 255, 0.26), 0 1px 1px rgba(0, 0, 0, 0.38)",
			}}
		>
			<View
				style={{
					position: "absolute",
					width: 11,
					height: 2.5,
					borderRadius: 999,
					backgroundColor: "#1d1d1b",
					transform: [{ rotate: "45deg" }],
				}}
			/>
			<View
				style={{
					position: "absolute",
					width: 11,
					height: 2.5,
					borderRadius: 999,
					backgroundColor: "#1d1d1b",
					transform: [{ rotate: "-45deg" }],
				}}
			/>
		</View>
	);
}

function RoundButton(props: {
	size: number;
	icon: IconsName;
	label: string;
	emphasized?: boolean;
	disabled?: boolean;
	onPress: () => void;
}) {
	return (
		<Button
			onPress={props.onPress}
			disabled={props.disabled}
			accessibilityLabel={props.label}
			style={{
				width: props.size,
				height: props.size,
				borderRadius: 999,
				borderWidth: 1,
				alignItems: "center",
				justifyContent: "center",
				backgroundColor: props.emphasized ? "#8d8d86" : "#63635e",
				borderColor: props.emphasized ? "rgba(188, 187, 181, 0.5)" : "#82827c",
				boxShadow: props.emphasized
					? "0 3px 8px rgba(0, 0, 0, 0.32), inset 0 1px 0 rgba(255, 255, 255, 0.25)"
					: "0 2px 5px rgba(0, 0, 0, 0.28), inset 0 1px 0 rgba(255, 255, 255, 0.2)",
				...(props.disabled ? { opacity: 0.45 } : {}),
				...(reduceMotion()
					? {}
					: {
							transitionProperty: "background-color, opacity, transform",
							transitionDuration: 150,
							transitionTimingFunction: "ease-out",
						}),
			}}
			hoverStyle={
				props.disabled
					? undefined
					: { backgroundColor: props.emphasized ? "#82827c" : "#7c7b74" }
			}
			activeStyle={{ transform: [{ scale: props.disabled ? 1 : 0.96 }] }}
		>
			<Icons name={props.icon} size={props.emphasized ? 18 : 16} color="#fdfdfc" />
		</Button>
	);
}

export function CassettePlayer(props: { style?: ViewStyle }) {
	const time = signal(0); // 模拟播放头（秒）
	const playing = signal(false);
	const muted = signal(false);
	let tickTimer: ReturnType<typeof setTimeout> | undefined;
	let rewindTimer: ReturnType<typeof setTimeout> | undefined;

	const stopTicker = () => {
		if (tickTimer !== undefined) {
			clearTimeout(tickTimer);
			tickTimer = undefined;
		}
	};

	// 播放开关驱动 tick 定时器（effect 清理挂起定时器）
	effect(() => {
		if (!playing()) {
			stopTicker();
			return;
		}
		const tick = () => {
			const next = time() + TICK_MS / 1000;
			// loop 默认开：到带尾回卷继续
			time.set(next >= TRACK_DURATION ? next - TRACK_DURATION : next);
			tickTimer = setTimeout(tick, TICK_MS);
		};
		tickTimer = setTimeout(tick, TICK_MS);
		return () => stopTicker();
	});

	const cancelRewind = () => {
		if (rewindTimer !== undefined) {
			clearTimeout(rewindTimer);
			rewindTimer = undefined;
		}
	};

	// 卸载时清掉待触发的倒带链，避免对已卸载组件的 signal 落 set
	effect(() => () => cancelRewind());

	const togglePlayback = () => {
		cancelRewind();
		playing.set(!playing());
	};

	const restart = () => {
		const from = time();
		if (from <= 0) return;
		const wasPlaying = playing();
		cancelRewind();
		playing.set(false);
		const finish = () => {
			time.set(0);
			if (wasPlaying) playing.set(true);
		};
		if (reduceMotion()) {
			finish();
			return;
		}
		const durationMs =
			MIN_REWIND_MS + (MAX_REWIND_MS - MIN_REWIND_MS) * Math.min(from / TRACK_DURATION, 1);
		const steps = 14;
		let step = 0;
		const stepOnce = () => {
			step += 1;
			const eased = easeInOutCubic(step / steps);
			time.set(from * (1 - eased));
			if (step < steps) {
				rewindTimer = setTimeout(stepOnce, durationMs / steps);
				return;
			}
			rewindTimer = undefined;
			finish();
		};
		stepOnce();
	};

	const seek = (next: number | number[]) => {
		cancelRewind();
		const v = Array.isArray(next) ? next[0] : next;
		time.set(Math.min(Math.max(v, 0), TRACK_DURATION));
	};

	const toggleMute = () => {
		muted.set(!muted());
	};

	return (
		<View
			role="group"
			accessibilityLabel="One Small Step 磁带播放器"
			style={{
				width: SHELL_W + 64,
				alignSelf: "flex-start",
				alignItems: "center",
				borderRadius: 13,
				backgroundColor: SECTION_BG,
				paddingHorizontal: 32,
				paddingVertical: 36,
				...props.style,
			}}
		>
			{/* 磁带壳 */}
			<View
				style={{
					width: SHELL_W,
					height: SHELL_H,
					borderRadius: 18,
					borderWidth: 1,
					borderColor: "#050505",
					backgroundImage: "linear-gradient(165deg, #373735 0%, #20201f 52%, #0e0e0d 100%)",
					boxShadow:
						"0 28px 48px rgba(0, 0, 0, 0.24), 0 8px 16px rgba(0, 0, 0, 0.18), inset 0 2px 1px rgba(255, 255, 255, 0.2), inset 0 -3px 3px rgba(0, 0, 0, 0.74)",
				}}
			>
				{/* 内框 */}
				<View
					aria-hidden
					style={{
						position: "absolute",
						top: 6,
						left: 6,
						right: 6,
						bottom: 6,
						borderRadius: 13,
						borderWidth: 1,
						borderColor: "rgba(255, 255, 255, 0.12)",
						boxShadow: "inset 0 0 0 1px rgba(0, 0, 0, 0.62)",
					}}
				/>
				{/* 壳面噪点 */}
				<Canvas
					aria-hidden
					style={{ position: "absolute", top: 0, left: 0, width: SHELL_W, height: SHELL_H }}
					draw={(cx) => drawNoise(cx, SHELL_W, SHELL_H)}
				/>
				<Screw x={13} y={13} />
				<Screw x={SHELL_W - 31} y={13} />
				<Screw x={13} y={SHELL_H - 31} />
				<Screw x={SHELL_W - 31} y={SHELL_H - 31} />

				{/* 纸质标签 */}
				<View
					style={{
						position: "absolute",
						left: 45,
						top: 32,
						width: LABEL_W,
						height: LABEL_H,
						borderRadius: 9,
						backgroundColor: SECTION_BG,
						boxShadow: "inset 0 0 12px rgba(92, 74, 49, 0.12)",
					}}
				>
					{/* 外圈环（原型的 -inset-1 border-4） */}
					<View
						aria-hidden
						style={{
							position: "absolute",
							top: -5,
							left: -5,
							right: -5,
							bottom: -5,
							borderRadius: 13,
							borderWidth: 4,
							borderColor: "rgba(250, 250, 249, 0.5)",
						}}
					/>
					{/* 标签头部：档名 + 曲名 / Side A + 编号 */}
					<View style={{ flexDirection: "row", justifyContent: "space-between", marginHorizontal: 16, marginTop: 14 }}>
						<View style={{ gap: 6, flex: 1, minWidth: 0 }}>
							<Text style={{ fontSize: 10, lineHeight: 12, fontWeight: "700", color: "#55534e" }}>
								ARCHIVE 11
							</Text>
							<Text style={{ fontSize: 19, lineHeight: 22, fontWeight: "600", color: INK, numberOfLines: 1 }}>
								One Small Step
							</Text>
						</View>
						<View style={{ alignItems: "flex-end", gap: 6, marginLeft: 8 }}>
							<View style={{ backgroundColor: INK, borderRadius: 999, paddingHorizontal: 7, paddingVertical: 3 }}>
								<Text style={{ fontSize: 9, lineHeight: 11, fontWeight: "700", color: SECTION_BG }}>SIDE A</Text>
							</View>
							<Text style={{ fontSize: 9, lineHeight: 11, fontWeight: "700", color: "#a8a5a0" }}>200769</Text>
						</View>
					</View>

					{/* 条纹带 + 观察窗 */}
					<View style={{ position: "relative", marginTop: 12, height: WINDOW_H }}>
						<View style={{ position: "absolute", left: -4, right: -4, top: 16, height: 44, gap: 3 }}>
							<View style={{ flex: 1, backgroundColor: "#22c55e" }} />
							<View style={{ flex: 1, backgroundColor: "#14b8a6" }} />
							<View style={{ flex: 1, backgroundColor: "#3b82f6" }} />
						</View>
						<View
							style={{
								position: "absolute",
								left: 77,
								top: 0,
								width: WINDOW_W,
								height: WINDOW_H,
								borderRadius: 999,
								backgroundColor: "#1b1a18",
								boxShadow:
									"0 0 0 4px rgba(250, 250, 249, 0.5), inset 0 3px 8px rgba(0, 0, 0, 0.58)",
							}}
						>
							<Canvas
								aria-hidden
								style={{ width: WINDOW_W, height: WINDOW_H }}
								draw={(cx) => drawWindow(cx, time())}
							/>
						</View>
					</View>

					{/* 进度条与时间 */}
					<View style={{ position: "absolute", left: 16, right: 16, bottom: 12, gap: 4 }}>
						<Slider
							value={() => time()}
							onChange={seek}
							minValue={0}
							maxValue={TRACK_DURATION}
							step={0.1}
							extent={LABEL_W - 32}
						/>
						<View style={{ flexDirection: "row", justifyContent: "space-between" }}>
							<Text
								accessibilityLabel={formatTime(time())}
								style={{ fontSize: 12, lineHeight: 16, color: INK, fontVariant: ["tabular-nums"] }}
							>
								{formatTime(time())}
							</Text>
							<Text style={{ fontSize: 12, lineHeight: 16, color: INK, fontVariant: ["tabular-nums"] }}>
								{formatTime(TRACK_DURATION)}
							</Text>
						</View>
					</View>
				</View>

				{/* 梯形按钮排 */}
				<View
					style={{
						position: "absolute",
						left: 143,
						right: 143,
						bottom: 12,
						height: 54,
						alignItems: "center",
						justifyContent: "center",
						flexDirection: "row",
						gap: 10,
						paddingHorizontal: 29,
					}}
				>
					<Canvas
						aria-hidden
						style={{ position: "absolute", top: 0, left: 0, width: 244, height: 54, zIndex: 0, pointerEvents: "none" }}
						draw={(cx) => drawCluster(cx, 244, 54)}
					/>
					<View style={{ zIndex: 1, flexDirection: "row", gap: 10, alignItems: "center" }}>
						<RoundButton
							size={32}
							icon="rotate-ccw"
							label="Restart track"
							disabled={time() <= 0}
							onPress={restart}
						/>
						<RoundButton
							size={43}
							icon={playing() ? "pause" : "play"}
							label={playing() ? "Pause One Small Step" : "Play One Small Step"}
							emphasized
							onPress={togglePlayback}
						/>
						<RoundButton
							size={32}
							icon={muted() ? "volume-x" : "volume-2"}
							label={muted() ? "Unmute" : "Mute"}
							onPress={toggleMute}
						/>
					</View>
				</View>
			</View>

			{/* 如实标注：无音频环境 */}
			<Text style={{ marginTop: 10, fontSize: 12, lineHeight: 16, color: "#8a8a86" }}>
				演示为模拟播放：进度由演示内部推进，不出声。
			</Text>
		</View>
	);
}

/** 画廊示例：整卡自带交互，直接挂载。 */
export function CassetteDemo() {
	return <CassettePlayer />;
}
