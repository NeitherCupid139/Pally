// NowPlayingCard —— 正在播放黑胶唱机卡：可旋转搓盘的黑胶唱片、唱臂落针、
// 5 段确定性电平柱、滚动计时数字、橡皮筋进度条与实时转速读数
//（复刻自 Kokonut UI `liquid-glass-card` / `NowPlaying`）。
//
// NSH（[nsh.dev](https://nsh.dev/)）TSX 适配：
// 1. 唱片纹路、三种不对称唱片中标与唱臂：用 `<Canvas>` 矢量自绘，旋转直接在
//    画布坐标系内做，避免外层容器旋转干扰 `PanResponder` 手势坐标。
// 2. 物理引擎：完整保留 33⅓ rpm（200°/s）巡航、最大 2160°/s 拨盘甩转、
//    指数阻尼惯性滑行（COAST_TAU / SPIN_UP_TAU / SPIN_DOWN_TAU）、速度增益
//    搓盘与确定性 1D 噪声 5 段电平表；单条 `requestAnimationFrame` 循环在静止
//    时自动休眠，尊重 `reduceMotion()`。
// 3. 进度条橡皮筋拉伸：`PanResponder` 拖出两端时按指数阻尼伸长变细，松手按
//    超调曲线回弹；计时数字按个位对齐、逐位上下翻滚。
// 4. 播放控制图标（上一首 / 播放 / 暂停 / 下一首）：`<Canvas>` 实心绘制，
//    还原原组件 `fill="currentColor"` 视觉。

import {
	Canvas,
	PanResponder,
	Text,
	View,
	colorScheme,
	createAnimatedValue,
	effect,
	reduceMotion,
	signal,
	type CanvasRenderingContext2D,
	type TextStyle,
	type ViewStyle,
} from "nsgo";
import { Button } from "nsgo/base";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

// ---------------------------------------------------------------------------
// 数据与物理常量（与原组件一一对应）
// ---------------------------------------------------------------------------

export interface NowPlayingTrack {
	title: string;
	artist: string;
	/** 曲目时长（秒）。 */
	duration: number;
	/** 内置唱片中标图案（0 / 1 / 2）。 */
	artwork?: number;
}

const DEFAULT_TRACKS: NowPlayingTrack[] = [
	{ title: "Low Tide", artist: "Pale Harbor", duration: 192, artwork: 0 },
	{ title: "Static Bloom", artist: "Juniper Wire", duration: 167, artwork: 1 },
	{ title: "Night Signal", artist: "The Quiet Hours", duration: 245, artwork: 2 },
];

/** 33⅓ rpm = 200°/s，每 1.8s 转一圈。 */
const CRUISE = 200;
/** 拨盘最大角速度（6 圈/秒）。 */
const MAX_OMEGA = 2160;
const COAST_TAU = 0.45;
const SPIN_UP_TAU = 0.22;
const SPIN_DOWN_TAU = 0.2;
const SETTLE_EPSILON = 2;
const DEAD_ZONE = 10;
const VELOCITY_WINDOW_MS = 80;
const STALE_MOVE_MS = 60;
const HOLD_SETTLE_S = 0.05;

const BAR_COUNT = 5;
const BAR_REST = 0.14;
const BAR_DECAY_S = 0.3;
const BAR_ATTACK_S = 0.08;

const RUBBER_MAX = 18;
const RESTART_THRESHOLD = 3;
const MAX_DT = 0.05;
const ROLL_MS = 220;
const EASE_OUT: [number, number, number, number] = [0.23, 1, 0.32, 1];
const TONEARM_EASE: [number, number, number, number] = [0.77, 0, 0.175, 1];
const RUBBER_EASE: [number, number, number, number] = [0.34, 1.4, 0.64, 1];

const GROOVES = [28, 31, 34, 37, 40, 43, 46];
const DOT_GRID = Array.from({ length: 25 }, (_, i) => ({
	x: 26 + (i % 5) * 12,
	y: 26 + Math.floor(i / 5) * 12,
	lit: i === 8,
}));

const MONO_FONT = "Menlo";

function clamp(value: number, min: number, max: number): number {
	return Math.min(Math.max(value, min), max);
}

function damp(distance: number, max: number): number {
	return max * (1 - Math.exp(-distance / max));
}

function formatTime(seconds: number): string {
	const s = Math.max(0, Math.floor(seconds));
	return `${Math.floor(s / 60)}:${(s % 60).toString().padStart(2, "0")}`;
}

function hash(n: number): number {
	const s = Math.sin(n * 127.1) * 43758.5453;
	return s - Math.floor(s);
}

function noise(x: number): number {
	const i = Math.floor(x);
	const f = x - i;
	const u = f * f * (3 - 2 * f);
	return hash(i) * (1 - u) + hash(i + 1) * u;
}

function barLevel(index: number, t: number): number {
	return (
		0.6 * noise(t * 4.3 + index * 17.3) +
		0.4 * noise(t * 9.1 + index * 31.7 + 100)
	);
}

function scrubGain(speed: number): number {
	const excess = Math.max(0, Math.abs(speed) - CRUISE) / CRUISE;
	return 1 + 1.5 * Math.pow(excess, 1.5);
}

function trackRate(omega: number): number {
	return (omega / CRUISE) * scrubGain(omega);
}

// ---------------------------------------------------------------------------
// 唱片与唱臂 Canvas 矢量绘制
// ---------------------------------------------------------------------------

function drawRoundedRect(
	cx: CanvasRenderingContext2D,
	x: number,
	y: number,
	w: number,
	h: number,
	r: number,
) {
	const rr = Math.min(r, w / 2, h / 2);
	cx.beginPath();
	cx.moveTo(x + rr, y);
	cx.lineTo(x + w - rr, y);
	cx.quadraticCurveTo(x + w, y, x + w, y + rr);
	cx.lineTo(x + w, y + h - rr);
	cx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
	cx.lineTo(x + rr, y + h);
	cx.quadraticCurveTo(x, y + h, x, y + h - rr);
	cx.lineTo(x, y + rr);
	cx.quadraticCurveTo(x, y, x + rr, y);
	cx.closePath();
}

function drawDisc(
	cx: CanvasRenderingContext2D,
	size: number,
	angleDeg: number,
	artwork: number,
	accent: string,
	dark: boolean,
) {
	cx.clearRect(0, 0, size, size);
	cx.save();
	const s = size / 100;
	cx.scale(s, s);
	cx.translate(50, 50);
	cx.rotate((angleDeg * Math.PI) / 180);
	cx.translate(-50, -50);

	// 唱片主体
	cx.beginPath();
	cx.arc(50, 50, 50, 0, Math.PI * 2);
	cx.fillStyle = dark ? "#000000" : "#18181b";
	cx.fill();

	// 纹路
	cx.strokeStyle = "rgba(255,255,255,0.08)";
	cx.lineWidth = 0.6;
	for (const r of GROOVES) {
		cx.beginPath();
		cx.arc(50, 50, r, 0, Math.PI * 2);
		cx.stroke();
	}

	// 外缘高光
	cx.strokeStyle = "rgba(255,255,255,0.16)";
	cx.lineWidth = 0.8;
	cx.beginPath();
	cx.arc(50, 50, 49, 0, Math.PI * 2);
	cx.stroke();

	// 中标底圆
	cx.beginPath();
	cx.arc(50, 50, 24, 0, Math.PI * 2);
	cx.fillStyle = "#f4f4f5";
	cx.fill();

	// 中标图案（裁切在 r=24 圆内）
	cx.save();
	cx.beginPath();
	cx.arc(50, 50, 24, 0, Math.PI * 2);
	cx.clip();
	cx.translate(26, 26);
	cx.scale(0.48, 0.48);

	const ink = "#18181b";
	if (artwork === 1) {
		// 右上 1/4 主题色扇形
		cx.beginPath();
		cx.moveTo(50, 50);
		cx.arc(50, 50, 42, -Math.PI / 2, 0);
		cx.closePath();
		cx.fillStyle = accent;
		cx.fill();

		// 左上 1/4 深色扇形
		cx.beginPath();
		cx.moveTo(50, 50);
		cx.arc(50, 50, 42, Math.PI, (3 * Math.PI) / 2);
		cx.closePath();
		cx.fillStyle = ink;
		cx.fill();

		cx.fillStyle = ink;
		drawRoundedRect(cx, 50, 62, 30, 6, 1);
		cx.fill();
		drawRoundedRect(cx, 50, 72, 20, 6, 1);
		cx.fill();
	} else if (artwork === 2) {
		for (const dot of DOT_GRID) {
			cx.beginPath();
			cx.arc(dot.x, dot.y, dot.lit ? 5.5 : 2.6, 0, Math.PI * 2);
			cx.fillStyle = dot.lit ? accent : ink;
			cx.fill();
		}
	} else {
		cx.beginPath();
		cx.arc(64, 36, 20, 0, Math.PI * 2);
		cx.fillStyle = accent;
		cx.fill();

		cx.fillStyle = ink;
		cx.fillRect(18, 60, 64, 5);
		cx.fillRect(18, 70, 52, 5);
		cx.fillRect(18, 80, 40, 5);
	}
	cx.restore();

	// 中心轴孔
	cx.beginPath();
	cx.arc(50, 50, 1.8, 0, Math.PI * 2);
	cx.fillStyle = dark ? "#18181b" : "#ffffff";
	cx.fill();

	cx.restore();
}

function drawTonearm(
	cx: CanvasRenderingContext2D,
	w: number,
	h: number,
	angleDeg: number,
	dark: boolean,
) {
	cx.clearRect(0, 0, w, h);
	cx.save();
	const sx = w / 40;
	const sy = h / 110;
	cx.scale(sx, sy);

	// 以唱臂转轴 (31, 11) 为圆心旋转
	cx.translate(31, 11);
	cx.rotate((angleDeg * Math.PI) / 180);
	cx.translate(-31, -11);

	// 底座外圈
	cx.beginPath();
	cx.arc(31, 11, 8, 0, Math.PI * 2);
	cx.fillStyle = dark ? "#3f3f46" : "#e4e4e7";
	cx.fill();
	cx.strokeStyle = dark ? "#52525b" : "#d4d4d8";
	cx.lineWidth = 1;
	cx.stroke();

	// 底座中心铆钉
	cx.beginPath();
	cx.arc(31, 11, 3, 0, Math.PI * 2);
	cx.fillStyle = "#a1a1aa";
	cx.fill();

	// 唱臂折线
	cx.beginPath();
	cx.moveTo(31, 11);
	cx.lineTo(31, 70);
	cx.lineTo(18, 92);
	cx.strokeStyle = dark ? "#71717a" : "#a1a1aa";
	cx.lineWidth = 2.5;
	cx.lineCap = "round";
	cx.lineJoin = "round";
	cx.stroke();

	// 唱头
	cx.save();
	cx.translate(16, 96);
	cx.rotate((32 * Math.PI) / 180);
	cx.translate(-16, -96);
	cx.fillStyle = dark ? "#d4d4d8" : "#52525b";
	drawRoundedRect(cx, 12.5, 90, 7, 12, 1.5);
	cx.fill();
	cx.restore();

	cx.restore();
}

// ---------------------------------------------------------------------------
// 实心播放控制图标（Canvas 还原 fill="currentColor"）
// ---------------------------------------------------------------------------

type ControlGlyph = "prev" | "play" | "pause" | "next";

function ControlIcon(props: { kind: ControlGlyph; size: number; color: string }) {
	return (
		<Canvas
			style={{ width: props.size, height: props.size }}
			draw={(cx) => {
				const s = props.size / 24;
				cx.clearRect(0, 0, props.size, props.size);
				cx.save();
				cx.scale(s, s);
				cx.fillStyle = props.color;
				cx.strokeStyle = props.color;
				cx.lineCap = "round";
				cx.lineJoin = "round";
				cx.lineWidth = 2;

				if (props.kind === "play") {
					cx.beginPath();
					cx.moveTo(7, 4.5);
					cx.lineTo(19.5, 12);
					cx.lineTo(7, 19.5);
					cx.closePath();
					cx.fill();
					cx.stroke();
				} else if (props.kind === "pause") {
					drawRoundedRect(cx, 6, 4.5, 4, 15, 1.2);
					cx.fill();
					drawRoundedRect(cx, 14, 4.5, 4, 15, 1.2);
					cx.fill();
				} else if (props.kind === "prev") {
					drawRoundedRect(cx, 4.5, 5, 2.2, 14, 1);
					cx.fill();
					cx.beginPath();
					cx.moveTo(19, 5.5);
					cx.lineTo(9.5, 12);
					cx.lineTo(19, 18.5);
					cx.closePath();
					cx.fill();
					cx.stroke();
				} else {
					drawRoundedRect(cx, 17.3, 5, 2.2, 14, 1);
					cx.fill();
					cx.beginPath();
					cx.moveTo(5, 5.5);
					cx.lineTo(14.5, 12);
					cx.lineTo(5, 18.5);
					cx.closePath();
					cx.fill();
					cx.stroke();
				}
				cx.restore();
			}}
		/>
	);
}

// ---------------------------------------------------------------------------
// 滚动时间数字（逐位上下滚入/滚出）
// ---------------------------------------------------------------------------

function RollDigit(props: {
	value: () => string;
	direction: () => 1 | -1;
	style: TextStyle;
	lineHeight: number;
	still: () => boolean;
}) {
	const current = signal(props.value());
	const prev = signal<string | null>(null);
	const dir = signal<1 | -1>(props.direction());
	const p = createAnimatedValue(1);
	let last = props.value();
	let timer: ReturnType<typeof setTimeout> | undefined;

	effect(() => {
		const next = props.value();
		if (next === last) return;
		const old = last;
		last = next;
		if (timer !== undefined) clearTimeout(timer);
		if (props.still()) {
			current.set(next);
			prev.set(null);
			p.set(1);
			return;
		}
		dir.set(props.direction());
		prev.set(old);
		current.set(next);
		p.set(0);
		void p.timing(1, { duration: ROLL_MS, easing: EASE_OUT });
		timer = setTimeout(() => prev.set(null), ROLL_MS + 30);
	});
	effect(() => () => {
		if (timer !== undefined) clearTimeout(timer);
	});

	const travel = () => props.lineHeight * 0.9 * dir();

	return (
		<View style={{ position: "relative", height: props.lineHeight, overflow: "hidden" }}>
			<Text
				style={{
					...props.style,
					opacity: p,
					transform: [{ translateY: p.sub(1).mul(-travel()) }],
				}}
			>
				{current()}
			</Text>
			<If when={prev() !== null && !props.still()}>
				<View accessibilityElementsHidden style={{ position: "absolute", left: 0, top: 0 }}>
					<Text
						style={{
							...props.style,
							opacity: p.sub(1).mul(-1),
							transform: [{ translateY: p.mul(-travel()) }],
						}}
					>
						{prev() ?? ""}
					</Text>
				</View>
			</If>
		</View>
	);
}

function RollingTime(props: {
	seconds: () => number;
	direction: () => 1 | -1;
	style: TextStyle;
	lineHeight: number;
	still: () => boolean;
}) {
	const formatted = () => formatTime(props.seconds());
	const slotCount = () => formatted().length;
	const charAtFromRight = (slot: number) => {
		const s = formatted();
		return s[s.length - 1 - slot] ?? "0";
	};

	return (
		<View style={{ flexDirection: "row-reverse", alignItems: "center" }}>
			<Each of={Array.from({ length: slotCount() }, (_, i) => i)} key={(slot) => slot}>
				{(slot) => (
					<If
						when={charAtFromRight(slot()) === ":"}
						else={
							<RollDigit
								value={() => charAtFromRight(slot())}
								direction={props.direction}
								style={props.style}
								lineHeight={props.lineHeight}
								still={props.still}
							/>
						}
					>
						<Text style={props.style}>:</Text>
					</If>
				)}
			</Each>
		</View>
	);
}

// ---------------------------------------------------------------------------
// 物理引擎状态
// ---------------------------------------------------------------------------

interface Engine {
	angle: number;
	omega: number;
	time: number;
	duration: number;
	playing: boolean;
	held: boolean;
	barDrag: boolean;
	env: number;
	scrubOmega: number;
	pointerAngle: number;
	lastMoveAt: number;
	samples: { t: number; a: number }[];
}

// ---------------------------------------------------------------------------
// 主组件：NowPlayingCard
// ---------------------------------------------------------------------------

export interface NowPlayingProps {
	tracks?: NowPlayingTrack[];
	/** 初始曲目索引。 */
	defaultTrack?: number;
	/** 挂载时自动播放（默认 true）。 */
	autoPlay?: boolean;
	/** 主题强调色：电平柱、进度条与唱片中标主色（默认 #f97316）。 */
	accent?: string;
	/** 启用液态玻璃质感边框与高光（默认 false）。 */
	glassEffect?: boolean;
	/** 卡片尺寸：不传时按原版 360px 比例呈现；传入 small（300×300）/ medium（600×300）对齐卡片尺寸体系。 */
	size?: WidgetSizeInput;
	width?: number;
	onTrackChange?: (index: number) => void;
}

export function NowPlayingCard(props: NowPlayingProps) {
	const list = props.tracks && props.tracks.length > 0 ? props.tracks : DEFAULT_TRACKS;
	const initialIdx = clamp(props.defaultTrack ?? 0, 0, list.length - 1);
	const initialPlaying = props.autoPlay ?? true;
	const accent = props.accent ?? "#f97316";
	const still = () => reduceMotion();
	const dark = () => colorScheme() === "dark";

	const hasWidgetSize = props.size !== undefined;
	const medium = hasWidgetSize && isMediumWidget(props.size);
	const compact = hasWidgetSize && !medium;

	const trackIndex = signal(initialIdx);
	const playing = signal(initialPlaying);
	const angle = signal(0);
	const progress = signal(0);
	const clockSec = signal(0);
	const clockDir = signal<1 | -1>(1);
	const rpmText = signal(initialPlaying ? "33⅓ rpm" : "0 rpm");
	const barLevels = signal<number[]>(Array.from({ length: BAR_COUNT }, () => BAR_REST));

	// 唱臂落针角度：11°（播放）↔ -8°（暂停），用插值步进平滑驱动 Canvas 重绘
	const armDeg = signal(initialPlaying ? 11 : -8);
	let armStart = initialPlaying ? 11 : -8;
	let armTarget = initialPlaying ? 11 : -8;
	let armStartTime = 0;
	let armAnimating = false;

	const triggerArm = (down: boolean) => {
		const target = down ? 11 : -8;
		if (still()) {
			armDeg.set(target);
			armAnimating = false;
			return;
		}
		armStart = armDeg();
		armTarget = target;
		armStartTime = performance.now();
		armAnimating = true;
	};

	// 进度条橡皮筋拉伸状态
	const railWidth = signal(240);
	const railScaleX = signal(1);
	const railScaleY = signal(1);
	const railOriginShift = signal(0);
	const railRebounding = signal(false);

	const currentTrack = () => list[trackIndex()] ?? DEFAULT_TRACKS[0];

	const eng: Engine = {
		angle: 0,
		omega: initialPlaying ? CRUISE : 0,
		time: 0,
		duration: list[initialIdx]?.duration ?? DEFAULT_TRACKS[0].duration,
		playing: initialPlaying,
		held: false,
		barDrag: false,
		env: initialPlaying ? 1 : 0,
		scrubOmega: 0,
		pointerAngle: 0,
		lastMoveAt: 0,
		samples: [],
	};

	let rafId = 0;
	let lastTs = 0;
	let disposed = false;

	const computeRpmLabel = () => {
		if (eng.held) return `${Math.round(eng.scrubOmega / 6)} rpm`;
		if (eng.omega === CRUISE) return "33⅓ rpm";
		return `${Math.round(eng.omega / 6)} rpm`;
	};

	const paintState = () => {
		angle.set(eng.angle % 360);
		const p = eng.duration > 0 ? clamp(eng.time / eng.duration, 0, 1) : 0;
		progress.set(p);
		const s = Math.floor(eng.time);
		if (s !== clockSec()) {
			clockDir.set(s > clockSec() ? 1 : -1);
			clockSec.set(s);
		}
		const label = computeRpmLabel();
		if (label !== rpmText()) rpmText.set(label);
	};

	const loadTrack = (index: number) => {
		const nextIdx = ((index % list.length) + list.length) % list.length;
		eng.time = 0;
		eng.duration = list[nextIdx]?.duration ?? 1;
		trackIndex.set(nextIdx);
		clockDir.set(1);
		clockSec.set(0);
		props.onTrackChange?.(nextIdx);
		wake();
	};

	const isAwake = () =>
		eng.playing || eng.held || eng.barDrag || eng.omega !== 0 || eng.env > 0 || armAnimating;

	// cubic-bezier(0.77, 0, 0.175, 1) 近似（easeInOutQuart）
	const easeTonearm = (u: number) =>
		u < 0.5 ? 8 * u * u * u * u : 1 - Math.pow(-2 * u + 2, 4) / 2;

	const tick = (now: number) => {
		if (disposed) return;
		const dt = lastTs ? Math.min((now - lastTs) / 1000, MAX_DT) : 0;
		lastTs = now;
		const reduced = still();

		if (eng.held) {
			eng.scrubOmega *= Math.exp(-dt / HOLD_SETTLE_S);
		} else if (!eng.barDrag) {
			const target = eng.playing ? CRUISE : 0;
			if (reduced) {
				eng.omega = target;
				eng.time += eng.playing ? dt : 0;
			} else {
				let tau = SPIN_UP_TAU;
				if (Math.abs(eng.omega) > Math.abs(target)) {
					tau = eng.playing ? COAST_TAU : SPIN_DOWN_TAU;
				}
				eng.omega = target + (eng.omega - target) * Math.exp(-dt / tau);
				if (Math.abs(eng.omega - target) < SETTLE_EPSILON) eng.omega = target;
				eng.angle += eng.omega * dt;
				eng.time += trackRate(eng.omega) * dt;
			}
		}

		if (eng.time >= eng.duration) {
			if (eng.playing && !eng.held && !eng.barDrag) {
				loadTrack(trackIndex() + 1);
				return;
			}
			eng.time = eng.duration;
		}
		if (eng.time < 0) eng.time = 0;

		// 电平表包络与 5 柱高度
		const meterTarget = eng.held
			? clamp(Math.abs(eng.scrubOmega) / CRUISE, 0, 1)
			: clamp(Math.abs(eng.omega) / CRUISE, 0, 1);
		if (reduced) {
			eng.env = eng.playing ? 1 : 0;
		} else if (meterTarget > eng.env) {
			eng.env = Math.min(meterTarget, eng.env + dt / BAR_ATTACK_S);
		} else {
			eng.env = Math.max(meterTarget, eng.env - dt / BAR_DECAY_S);
		}
		const t = reduced ? 0.37 : eng.time;
		barLevels.set(
			Array.from({ length: BAR_COUNT }, (_, i) => BAR_REST + (1 - BAR_REST) * barLevel(i, t) * eng.env),
		);

		// 唱臂插值
		if (armAnimating) {
			const u = clamp((now - armStartTime) / 500, 0, 1);
			armDeg.set(armStart + (armTarget - armStart) * easeTonearm(u));
			if (u >= 1) armAnimating = false;
		}

		paintState();

		if (isAwake()) {
			rafId = requestAnimationFrame(tick);
		} else {
			rafId = 0;
			lastTs = 0;
		}
	};

	const wake = () => {
		paintState();
		if (rafId === 0 && !disposed) {
			lastTs = 0;
			rafId = requestAnimationFrame(tick);
		}
	};

	effect(() => {
		wake();
		return () => {
			disposed = true;
			if (rafId !== 0) {
				cancelAnimationFrame(rafId);
				rafId = 0;
			}
		};
	});

	// 播放控制
	const togglePlay = () => {
		const nextPlaying = !eng.playing;
		if (nextPlaying && eng.time >= eng.duration) {
			eng.time = 0;
		}
		eng.playing = nextPlaying;
		playing.set(nextPlaying);
		triggerArm(nextPlaying);
		wake();
	};

	const previous = () => {
		if (eng.time > RESTART_THRESHOLD) {
			eng.time = 0;
			wake();
			return;
		}
		loadTrack(trackIndex() - 1);
	};

	const next = () => loadTrack(trackIndex() + 1);

	// 唱片尺寸与搓盘手势
	const discSize = medium ? 168 : compact ? 102 : 124;
	const armH = Math.round(discSize * 0.8);
	const armW = Math.round((armH * 40) / 110);

	let discStartLocalX = 0;
	let discStartLocalY = 0;

	const discResponder = PanResponder.create({
		onStartShouldSetPanResponder: () => true,
		onMoveShouldSetPanResponder: () => true,
		onPanResponderGrant: (e) => {
			const half = discSize / 2;
			discStartLocalX = e.locationX;
			discStartLocalY = e.locationY;
			eng.held = true;
			eng.omega = 0;
			eng.scrubOmega = 0;
			eng.pointerAngle = (Math.atan2(discStartLocalY - half, discStartLocalX - half) * 180) / Math.PI;
			eng.lastMoveAt = performance.now();
			eng.samples = [{ t: eng.lastMoveAt, a: eng.angle }];
			wake();
		},
		onPanResponderMove: (_e, g) => {
			if (!eng.held) return;
			const half = discSize / 2;
			const dx = discStartLocalX + g.dx - half;
			const dy = discStartLocalY + g.dy - half;
			const dist = Math.hypot(dx, dy);
			const nextAngle = (Math.atan2(dy, dx) * 180) / Math.PI;
			if (dist < DEAD_ZONE) {
				eng.pointerAngle = nextAngle;
				return;
			}
			let delta = nextAngle - eng.pointerAngle;
			delta -= Math.round(delta / 360) * 360;
			eng.pointerAngle = nextAngle;

			const now = performance.now();
			const dt = Math.max(now - eng.lastMoveAt, 1) / 1000;
			eng.lastMoveAt = now;
			const instant = clamp(delta / dt, -MAX_OMEGA, MAX_OMEGA);
			eng.scrubOmega += (instant - eng.scrubOmega) * 0.35;

			eng.angle += delta;
			eng.time = clamp(eng.time + (delta / CRUISE) * scrubGain(eng.scrubOmega), 0, eng.duration);
			eng.samples.push({ t: now, a: eng.angle });
			while (eng.samples.length > 2 && now - (eng.samples[0]?.t ?? now) > VELOCITY_WINDOW_MS) {
				eng.samples.shift();
			}
			paintState();
		},
		onPanResponderRelease: () => {
			if (!eng.held) return;
			eng.held = false;
			const now = performance.now();
			const first = eng.samples[0];
			let velocity = 0;
			if (first && now - eng.lastMoveAt < STALE_MOVE_MS && now > first.t) {
				velocity = ((eng.angle - first.a) / (now - first.t)) * 1000;
			}
			eng.omega = still() ? 0 : clamp(velocity, -MAX_OMEGA, MAX_OMEGA);
			eng.scrubOmega = 0;
			wake();
		},
		onPanResponderTerminate: () => {
			if (!eng.held) return;
			eng.held = false;
			eng.omega = 0;
			eng.scrubOmega = 0;
			wake();
		},
	});

	// 进度条拖拽与橡皮筋超拉
	let barStartLocalX = 0;
	const seekAt = (localX: number) => {
		const w = Math.max(1, railWidth());
		eng.time = clamp(localX / w, 0, 1) * eng.duration;
		let over = 0;
		if (localX < 0) over = -damp(-localX, RUBBER_MAX);
		else if (localX > w) over = damp(localX - w, RUBBER_MAX);

		const stretch = 1 + Math.abs(over) / w;
		const thin = 1 - (0.35 * Math.abs(over)) / RUBBER_MAX;
		railRebounding.set(false);
		railScaleX.set(over === 0 ? 1 : stretch);
		railScaleY.set(over === 0 ? 1 : thin);
		// NSH transform 默认以中心为原点：平移半个伸长量等效于左/右锚点拉伸
		railOriginShift.set(over === 0 ? 0 : over * 0.5);
		wake();
	};

	const barResponder = PanResponder.create({
		onStartShouldSetPanResponder: () => true,
		onMoveShouldSetPanResponder: () => true,
		onPanResponderGrant: (e) => {
			barStartLocalX = e.locationX;
			eng.barDrag = true;
			seekAt(barStartLocalX);
		},
		onPanResponderMove: (_e, g) => {
			if (!eng.barDrag) return;
			seekAt(barStartLocalX + g.dx);
		},
		onPanResponderRelease: () => {
			if (!eng.barDrag) return;
			eng.barDrag = false;
			railRebounding.set(true);
			railScaleX.set(1);
			railScaleY.set(1);
			railOriginShift.set(0);
			wake();
		},
		onPanResponderTerminate: () => {
			if (!eng.barDrag) return;
			eng.barDrag = false;
			railRebounding.set(true);
			railScaleX.set(1);
			railScaleY.set(1);
			railOriginShift.set(0);
			wake();
		},
	});

	// 配色随浅深外观响应
	const cardBg = () =>
		props.glassEffect
			? dark()
				? "rgba(24,24,27,0.58)"
				: "rgba(255,255,255,0.58)"
			: T.surface;
	const cardShadow = () =>
		props.glassEffect
			? dark()
				? "0 0 8px rgba(0,0,0,0.06), 0 4px 16px rgba(0,0,0,0.22), inset 1px 1px 1px rgba(255,255,255,0.28), inset -1px -1px 1px rgba(255,255,255,0.12)"
				: "0 0 6px rgba(0,0,0,0.03), 0 4px 16px rgba(0,0,0,0.08), inset 1px 1px 1px rgba(255,255,255,0.85), inset -1px -1px 1px rgba(0,0,0,0.06)"
			: "0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)";
	const iconFg = () => (dark() ? "#a1a1aa" : "#52525b");
	const iconHoverBg = () => (dark() ? "#27272a" : "#f4f4f5");
	const iconActiveBg = () => (dark() ? "#3f3f46" : "#e4e4e7");
	const playBg = () => (dark() ? "#f4f4f5" : "#18181b");
	const playHoverBg = () => (dark() ? "#ffffff" : "#3f3f46");
	const playActiveBg = () => (dark() ? "#d4d4d8" : "#52525b");
	const playFg = () => (dark() ? "#18181b" : "#ffffff");
	const railBg = () => (dark() ? "#27272a" : "#e4e4e7");

	// 唱片 + 唱臂组合
	const turntable = (
		<View
			style={{
				position: "relative",
				width: discSize,
				height: discSize,
				flexShrink: 0,
			}}
		>
			<View
				{...discResponder.panHandlers}
				accessibilityLabel="黑胶唱片，拖动旋转搓盘"
				style={{
					width: discSize,
					height: discSize,
					borderRadius: discSize / 2,
					boxShadow: "0 6px 16px -6px rgba(0,0,0,0.45)",
					cursor: "grab",
				}}
			>
				<Canvas
					style={{ width: discSize, height: discSize }}
					draw={(cx) =>
						drawDisc(
							cx,
							discSize,
							angle(),
							currentTrack().artwork ?? trackIndex() % 3,
							accent,
							dark(),
						)
					}
				/>
			</View>
			<View
				accessibilityElementsHidden
				style={{
					position: "absolute",
					top: -4,
					right: -Math.round(armW * 0.42),
					width: armW,
					height: armH,
					pointerEvents: "none",
				}}
			>
				<Canvas
					style={{ width: armW, height: armH }}
					draw={(cx) => drawTonearm(cx, armW, armH, armDeg(), dark())}
				/>
			</View>
		</View>
	);

	// 曲目信息 + 5 段电平表 + RPM 读数
	const trackInfo = (
		<View style={{ flex: 1, minWidth: 0, justifyContent: "center" }}>
			<View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
				<View
					accessibilityElementsHidden
					style={{ flexDirection: "row", alignItems: "flex-end", height: 14, gap: 2 }}
				>
					{Array.from({ length: BAR_COUNT }, (_, i) => (
						<View
							style={{
								width: 3,
								height: Math.max(2, Math.round(14 * (barLevels()[i] ?? BAR_REST))),
								borderRadius: 1,
								backgroundColor: accent,
							}}
						/>
					))}
				</View>
				<Text
					style={{
						fontSize: 11,
						lineHeight: 14,
						fontWeight: "500",
						letterSpacing: 0.8,
						color: T.muted,
					}}
				>
					NOW PLAYING
				</Text>
			</View>

			<Text
				style={{
					marginTop: compact ? 6 : 8,
					fontSize: compact ? 15 : 16,
					lineHeight: compact ? 20 : 22,
					fontWeight: "600",
					color: T.foreground,
					numberOfLines: 1,
				}}
			>
				{currentTrack().title}
			</Text>
			<Text
				style={{
					fontSize: compact ? 13 : 14,
					lineHeight: compact ? 18 : 20,
					color: T.muted,
					numberOfLines: 1,
				}}
			>
				{currentTrack().artist}
			</Text>
			<Text
				style={{
					marginTop: compact ? 4 : 8,
					fontFamily: MONO_FONT,
					fontSize: 11,
					lineHeight: 14,
					color: T.muted,
					fontVariant: ["tabular-nums"],
				}}
			>
				{rpmText()}
			</Text>
		</View>
	);

	const timeStyle: TextStyle = {
		fontSize: 12,
		lineHeight: 16,
		fontWeight: "500",
		color: T.muted,
		fontVariant: ["tabular-nums"],
	};

	// 进度条 + 滚动时间
	const scrubber = (
		<View style={{ gap: 6 }}>
			<View
				{...barResponder.panHandlers}
				role="slider"
				accessibilityLabel="播放进度"
				style={{
					paddingVertical: 8,
					marginVertical: -6,
					cursor: "pointer",
				}}
			>
				<View
					onLayout={({ bounds }) => {
						if (bounds.size.width > 0 && bounds.size.width !== railWidth()) {
							railWidth.set(bounds.size.width);
						}
					}}
					style={{ height: 6 }}
				>
					<View
						style={{
							height: 6,
							borderRadius: 999,
							overflow: "hidden",
							backgroundColor: railBg(),
							transform: [
								{ translateX: railOriginShift() },
								{ scaleX: railScaleX() },
								{ scaleY: railScaleY() },
							],
							...(railRebounding() && !still()
								? {
										transitionProperty: "transform",
										transitionDuration: 450,
										transitionTimingFunction: `cubic-bezier(${RUBBER_EASE.join(",")})`,
									}
								: {}),
						}}
					>
						<View
							style={{
								height: 6,
								width: `${(progress() * 100).toFixed(2)}%`,
								borderRadius: 999,
								backgroundColor: accent,
							}}
						/>
					</View>
				</View>
			</View>
			<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
				<RollingTime
					seconds={clockSec}
					direction={clockDir}
					style={timeStyle}
					lineHeight={16}
					still={still}
				/>
				<Text style={timeStyle}>{formatTime(currentTrack().duration)}</Text>
			</View>
		</View>
	);

	// 播放控制按钮组
	const iconBtnSize = compact ? 36 : 40;
	const playBtnSize = compact ? 44 : 48;
	const controls = (
		<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 12 }}>
			<Button
				onPress={previous}
				accessibilityLabel="上一首"
				style={{
					width: iconBtnSize,
					height: iconBtnSize,
					borderRadius: iconBtnSize / 2,
					alignItems: "center",
					justifyContent: "center",
					backgroundColor: "transparent",
				}}
				hoverStyle={{ backgroundColor: iconHoverBg() }}
				activeStyle={{ backgroundColor: iconActiveBg() }}
			>
				<ControlIcon kind="prev" size={18} color={iconFg()} />
			</Button>
			<Button
				onPress={togglePlay}
				accessibilityLabel={playing() ? "暂停" : "播放"}
				style={{
					width: playBtnSize,
					height: playBtnSize,
					borderRadius: playBtnSize / 2,
					alignItems: "center",
					justifyContent: "center",
					backgroundColor: playBg(),
				}}
				hoverStyle={{ backgroundColor: playHoverBg() }}
				activeStyle={{ backgroundColor: playActiveBg() }}
			>
				<View style={{ transform: [{ translateX: playing() ? 0 : 1 }] }}>
					<ControlIcon kind={playing() ? "pause" : "play"} size={20} color={playFg()} />
				</View>
			</Button>
			<Button
				onPress={next}
				accessibilityLabel="下一首"
				style={{
					width: iconBtnSize,
					height: iconBtnSize,
					borderRadius: iconBtnSize / 2,
					alignItems: "center",
					justifyContent: "center",
					backgroundColor: "transparent",
				}}
				hoverStyle={{ backgroundColor: iconHoverBg() }}
				activeStyle={{ backgroundColor: iconActiveBg() }}
			>
				<ControlIcon kind="next" size={18} color={iconFg()} />
			</Button>
		</View>
	);

	const frameStyle: ViewStyle = hasWidgetSize
		? widgetFrameStyle(props.size, props.width)
		: { width: props.width ?? 360, maxWidth: "100%", overflow: "hidden" };

	return (
		<View
			role="group"
			accessibilityLabel={`正在播放：${currentTrack().title}，${currentTrack().artist}`}
			style={{
				...frameStyle,
				borderRadius: 24,
				borderWidth: 1,
				borderColor: T.border,
				backgroundColor: cardBg(),
				boxShadow: cardShadow(),
				padding: medium ? 24 : compact ? 16 : 20,
				flexDirection: medium ? "row" : "column",
				alignItems: medium ? "center" : "stretch",
				justifyContent: medium ? undefined : "space-between",
				gap: medium ? 28 : compact ? 10 : 16,
			}}
		>
			<If
				when={medium}
				else={
					<View style={{ flex: 1, justifyContent: "space-between", gap: compact ? 12 : 18 }}>
						<View style={{ flexDirection: "row", alignItems: "center", gap: compact ? 14 : 20 }}>
							{turntable}
							{trackInfo}
						</View>
						<View style={{ gap: compact ? 8 : 12 }}>
							{scrubber}
							{controls}
						</View>
					</View>
				}
			>
				<View style={{ paddingRight: 10 }}>{turntable}</View>
				<View style={{ flex: 1, minWidth: 0, height: "100%", justifyContent: "space-between" }}>
					{trackInfo}
					<View style={{ gap: 14 }}>
						{scrubber}
						{controls}
					</View>
				</View>
			</If>
		</View>
	);
}

/** 画廊示例：同屏展示 small（300×300）与 medium（600×300）。 */
export function NowPlayingDemo() {
	return (
		<View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "flex-start", gap: 24 }}>
			<View style={{ gap: 8 }}>
				<Text style={{ fontSize: 11, fontWeight: "600", letterSpacing: 0.6, color: T.muted }}>
					Small · 300 × 300
				</Text>
				<NowPlayingCard size="small" />
			</View>
			<View style={{ gap: 8 }}>
				<Text style={{ fontSize: 11, fontWeight: "600", letterSpacing: 0.6, color: T.muted }}>
					Medium · 600 × 300
				</Text>
				<NowPlayingCard size="medium" />
			</View>
		</View>
	);
}
