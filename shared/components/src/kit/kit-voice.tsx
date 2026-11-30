// kit-voice.tsx —— 语音助手卡与 iMessage 风格气泡原子（源自 transitions.dev Voice Assistant Card）。
//
// 按 Pally 的 NSH 技术栈与设计系统（T 响应式色板）适配，完整保留原动效参数：
// - 流式字幕：--stream-fade 350ms · cubic-bezier(0.22, 1, 0.36, 1)
// - 状态切换：--text-swap-dur 150ms · ease-in-out · translateY ±4px
// - 声波按钮：--wave-dur 900ms · scaleY 1 ↔ 0.35（5 根错相）· press scale 0.95 / 150ms
// - 气泡悬浮：--float-dur 4000ms · ease-in-out · translateY 0 → -3px → 0
// - 全量遵守 reduceMotion()（关闭循环与位移动效，直接落到终态）。

import {
	Canvas,
	Image,
	Shader,
	Text,
	View,
	colorScheme,
	createAnimatedValue,
	effect,
	reduceMotion,
	signal,
	type AnimatedValue,
	type Easing,
	type JSX,
	type TextStyle,
	type ViewStyle,
} from "nsgo";
import { shadersAvailable } from "../../../../stubs/nsgo-compat";
import { Speech, type SpeechSession } from "../../../../stubs/nsh-extra";
import { Button } from "nsgo/base";
import { Spinner, T } from "./kit";
import { Icons } from "../Icons";

// ---------------------------------------------------------------------------
// 动效常量（与 transitions.dev 规格逐项对齐）
// ---------------------------------------------------------------------------

export const STREAM_FADE_MS = 350;
export const STREAM_EASE: Easing = [0.22, 1, 0.36, 1];
export const TEXT_SWAP_MS = 150;
export const TEXT_SWAP_OFFSET = 4;
export const TEXT_SWAP_EASE: Easing = "easeInOut";
export const WAVE_DUR_MS = 900;
export const WAVE_MIN_SCALE = 0.35;
export const FLOAT_DUR_MS = 4000;
export const FLOAT_DISTANCE = 3;
export const PRESS_SCALE_MIC = 0.95;
export const PRESS_DUR_MS = 150;
export const EASE_SMOOTH_OUT: Easing = [0.22, 1, 0.36, 1];

export type VoicePhase = "idle" | "listening" | "thinking";

export const VOICE_CAPTIONS: Record<VoicePhase, string> = {
	idle: "点击说话",
	listening: "正在聆听…",
	thinking: "请稍候",
};

const DEMO_WORD_MS = 120;
const VOICE_STRENGTH = 0.6;
const STOP_FINALIZE_TIMEOUT_MS = 4000;

function speechErrorMessage(code: string | null | undefined): string | null {
	switch (code) {
		case "no-speech":
			return null;
		case "not-allowed":
			return "请在系统设置中允许 Pally 使用麦克风和语音识别";
		case "audio-capture":
			return "无法访问麦克风，请检查输入设备";
		case "network":
			return "语音识别暂时不可用，请检查网络连接";
		case "language-not-supported":
			return "当前系统语言暂不支持语音识别";
		case "unavailable":
			return "当前环境不支持语音识别";
		default:
			return "语音识别失败，请重试";
	}
}

// ---------------------------------------------------------------------------
// 主题令牌映射（--stage-* → Pally T 色板）
// ---------------------------------------------------------------------------

/** `--bubble: color-mix(in srgb, var(--stage-fg) 6% / 9%, var(--stage-surface))` */
export function voiceBubbleBg(): string {
	return colorScheme() === "dark" ? "#2B2B2B" : "#F1F1F2";
}

function vaBtnBg(): string {
	return colorScheme() === "dark" ? "rgba(255,255,255,0.10)" : "rgba(255,255,255,0.72)";
}

function vaBtnHoverBg(): string {
	return colorScheme() === "dark" ? "rgba(255,255,255,0.14)" : "rgba(255,255,255,0.88)";
}

function vaBtnShadow(): string {
	return colorScheme() === "dark"
		? "0 1px 1px 0 rgba(0,0,0,0.24), inset 0 0 0 1px rgba(255,255,255,0.06), inset 0 1px 0 0 rgba(255,255,255,0.08)"
		: "0 1px 3px 0 rgba(0,0,0,0.04), inset 0 0 0 1px rgba(0,0,0,0.08), inset 0 -1px 0 0 rgba(0,0,0,0.08)";
}

export function vaCardShadow(): string {
	return colorScheme() === "dark"
		? "0 0 0 1px rgba(255,255,255,0.06), 0 8px 32px -4px rgba(0,0,0,0.45), 0 1px 3px 0 rgba(0,0,0,0.3)"
		: "0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)";
}

function vaFocusShadow(): string {
	return `${vaBtnShadow()}, 0 0 0 2px ${T.surface}, 0 0 0 4px ${T.accent}`;
}

// ---------------------------------------------------------------------------
// 1. iMessage 风格气泡尾巴 + 轻浮容器
// ---------------------------------------------------------------------------

/** 与 borderRadius: 18 气泡无缝贴合的 iMessage 弧尾：外侧沿气泡左壁切出，
 *  底缘收进气泡圆角内部，避免底部直角台阶。 */
const BUBBLE_TAIL_PATH =
	"M 6 2 L 6 6.5 C 6 13.2 3.8 17.4 0.5 19.0 C 0.17 19.33 0.47 19.6 1.4 19.8 C 6.5 19.8 10.5 18.6 13.8 15.8 L 14 2 Z";
const BUBBLE_TAIL_CACHE = new Map<string, string>();

/** 同一颜色/方向只生成一次 data URL：80 条消息共享两张图，不再每条一个离屏 Canvas。 */
function bubbleTailSrc(color: string, isLeft: boolean): string {
	const key = `${isLeft ? "l" : "r"}:${color}`;
	const cached = BUBBLE_TAIL_CACHE.get(key);
	if (cached) return cached;
	const fill = color.replace(/["'<>]/g, "");
	const transform = isLeft ? "" : ' transform="translate(16 0) scale(-1 1)"';
	const svg =
		`<svg xmlns="http://www.w3.org/2000/svg" width="16" height="20" viewBox="0 0 16 20">` +
		`<path d="${BUBBLE_TAIL_PATH}" fill="${fill}"${transform}/></svg>`;
	const src = `data:image/svg+xml,${encodeURIComponent(svg)}`;
	BUBBLE_TAIL_CACHE.set(key, src);
	return src;
}

/**
 * iMessage 风格弧形尾巴：静态 SVG 资源按颜色缓存，挂在气泡外层兄弟位，
 * 不再为每条消息创建独立 Canvas 纹理。
 */
export function BubbleTail(props: {
	side: "left" | "right";
	color: () => string;
}) {
	const isLeft = props.side === "left";
	return (
		<Image
			accessibilityElementsHidden
			src={bubbleTailSrc(props.color(), isLeft)}
			style={{
				position: "absolute",
				bottom: 0,
				...(isLeft ? { left: -6 } : { right: -6 }),
				width: 16,
				height: 20,
				pointerEvents: "none",
			}}
		/>
	);
}

/**
 * 气泡轻浮容器（`va-float`：4000ms ease-in-out 往返 -3px；reduceMotion 下静止）。
 */
export function FloatingBubbleRow(props: {
	floating?: boolean;
	style?: ViewStyle;
	children: JSX.Element | JSX.Element[];
}) {
	const y = createAnimatedValue(0);
	const shouldFloat = props.floating !== false && !reduceMotion();
	if (shouldFloat) {
		void y.keyframes([0, -FLOAT_DISTANCE, 0], {
			duration: FLOAT_DUR_MS,
			iterations: "infinite",
			easing: "easeInOut",
		});
	}
	return (
		<View
			style={[
				{ transform: [{ translateY: y }] },
				props.style,
			]}
		>
			{props.children}
		</View>
	);
}

// ---------------------------------------------------------------------------
// 2. VoiceBeam —— 从卡片底部升起的多色语音光晕（WGSL GPU Shader + Canvas 兜底）
// ---------------------------------------------------------------------------

const VOICE_BEAM_WGSL = /* wgsl */ `
struct Uniforms {
  level: f32,
  processing: f32,
  dark: f32,
};

fn bell(x: f32, center: f32, width: f32) -> f32 {
  let d = (x - center) / width;
  return exp(-0.5 * d * d);
}

fn shade(uv: vec2f) -> vec4f {
  let t = nsh.time;
  let lvl = clamp(uniforms.level, 0.0, 1.0);
  let proc = clamp(uniforms.processing, 0.0, 1.0);
  let isDark = uniforms.dark;

  // uv.y = 1.0 在底部，0.0 在顶部
  let fromBottom = 1.0 - uv.y;

  // 水平波动：说话时随电平起伏，思考时呈缓慢流光
  let speed = mix(1.45, 2.35, proc);
  let wave1 = sin(uv.x * 5.2 + t * speed) * 0.045;
  let wave2 = sin(uv.x * 9.5 - t * (speed * 0.72)) * 0.025;
  let reach = 0.14 + lvl * 0.56 + proc * 0.22 + (wave1 + wave2) * (0.4 + lvl * 0.9 + proc * 0.5);

  // 底部垂直衰减：贴底最亮，向上柔和消散
  let vertical = exp(-pow(max(fromBottom, 0.0) / max(reach, 0.05), 1.55));
  let edgeFade = smoothstep(0.0, 0.12, uv.x) * smoothstep(1.0, 0.88, uv.x);
  let bottomCore = exp(-fromBottom * 11.0);

  // 三团横向漂移的光带（蓝 / 紫 / 青粉）
  let driftA = 0.28 + 0.16 * sin(t * 0.85);
  let driftB = 0.52 + 0.18 * cos(t * 0.68 + 1.1);
  let driftC = 0.74 + 0.14 * sin(t * 0.95 + 2.4);

  let wA = bell(uv.x, driftA, 0.32);
  let wB = bell(uv.x, driftB, 0.30);
  let wC = bell(uv.x, driftC, 0.32);
  let wSum = max(wA + wB + wC, 0.001);

  let colBlue = vec3f(0.02, 0.52, 0.97);
  let colViolet = vec3f(0.55, 0.36, 0.96);
  let colCyan = vec3f(0.22, 0.74, 0.97);
  let colPink = vec3f(0.93, 0.34, 0.64);

  let baseHue = (colBlue * wA + colViolet * wB + mix(colCyan, colPink, 0.45 + 0.45 * sin(t * 0.6)) * wC) / wSum;
  // 思考态偏向冷蓝紫流光
  let procHue = mix(colBlue, colViolet, 0.5 + 0.5 * sin(uv.x * 4.0 - t * 2.2));
  let rgb = mix(baseHue, procHue, proc * 0.65);

  let intensity = (0.10 + lvl * 0.52 + proc * 0.28) * mix(0.88, 1.12, isDark);
  let alpha = clamp((vertical * (0.55 + 0.45 * edgeFade) + bottomCore * 0.35) * intensity, 0.0, 0.78);

  return vec4f(rgb, alpha);
}
`;

/**
 * 语音光晕容器：从卡片底部升起的多色发光层（类似 voice-glow 的 VoiceBeam）。
 * - GPU 可用时使用原生 `<Shader>`（WGSL），由 `level` / `processing` 动画值驱动；
 * - 无 GPU（如 headless 测试）自动降级为 `<Canvas>` 底部柔光渐变；
 * - `reduceMotion()` 开启时暂停时间波动，保持静谧光晕。
 */
export function VoiceBeam(props: {
	/** 当前音量电平（0.06..1，原生 AnimatedValue）。 */
	level: AnimatedValue;
	/** 是否处于思考/处理态（0..1，原生 AnimatedValue）。 */
	processing: AnimatedValue;
	/** 激活态控制整体显隐（0..1，原生 AnimatedValue）。 */
	active?: AnimatedValue;
	/** 暂停着色器时钟（未录音时零 GPU 开销）。 */
	paused?: () => boolean;
	radius?: number;
	style?: ViewStyle;
	children?: JSX.Element | JSX.Element[];
}) {
	const radius = props.radius ?? 24;
	const dark = () => (colorScheme() === "dark" ? 1 : 0);
	const paused = () => reduceMotion() || !!props.paused?.();

	return (
		<View
			style={[
				{
					position: "relative",
					borderRadius: radius,
					overflow: "hidden",
					backgroundColor: T.surface,
				},
				props.style,
			]}
		>
			{/* 底部升起的光晕层（纯装饰，不截断点击） */}
			<View
				accessibilityElementsHidden
				style={{
					position: "absolute",
					top: 0,
					right: 0,
					bottom: 0,
					left: 0,
					pointerEvents: "none",
					opacity: props.active ?? 1,
				}}
			>
				<If
					when={shadersAvailable()}
					else={
						<Canvas
							style={{ width: "100%", height: "100%" }}
							draw={(cx, size) => {
								const w = size.width;
								const h = size.height;
								if (w <= 0 || h <= 0) return;
								cx.clearRect(0, 0, w, h);
								const grad = cx.createLinearGradient(0, h, 0, h * 0.25);
								grad.addColorStop(0, "rgba(4,133,247,0.34)");
								grad.addColorStop(0.45, "rgba(139,92,246,0.18)");
								grad.addColorStop(1, "rgba(56,189,248,0)");
								cx.fillStyle = grad;
								cx.fillRect(0, 0, w, h);
							}}
						/>
					}
				>
					<Shader
						source={VOICE_BEAM_WGSL}
						paused={paused()}
						uniforms={{
							level: props.level,
							processing: props.processing,
							dark: dark(),
						}}
						style={{ width: "100%", height: "100%" }}
					/>
				</If>
			</View>
			<View style={{ position: "relative", zIndex: 2 }}>{props.children}</View>
		</View>
	);
}

// ---------------------------------------------------------------------------
// 3. SwapText —— 状态文案上下淡入淡出切换（150ms ease-in-out · ±4px）
// ---------------------------------------------------------------------------

export function SwapText(props: {
	value: () => string;
	style?: TextStyle;
}) {
	const shown = signal(props.value());
	const opacity = createAnimatedValue(1);
	const translateY = createAnimatedValue(0);
	let timer: ReturnType<typeof setTimeout> | null = null;

	effect(() => {
		const next = props.value();
		if (next === shown()) return;
		if (timer !== null) {
			clearTimeout(timer);
			timer = null;
		}
		if (reduceMotion()) {
			shown.set(next);
			opacity.set(1);
			translateY.set(0);
			return;
		}
		void opacity.timing(0, { duration: TEXT_SWAP_MS, easing: TEXT_SWAP_EASE });
		void translateY.timing(-TEXT_SWAP_OFFSET, { duration: TEXT_SWAP_MS, easing: TEXT_SWAP_EASE });
		timer = setTimeout(() => {
			timer = null;
			shown.set(next);
			translateY.set(TEXT_SWAP_OFFSET);
			opacity.set(0);
			void opacity.timing(1, { duration: TEXT_SWAP_MS, easing: TEXT_SWAP_EASE });
			void translateY.timing(0, { duration: TEXT_SWAP_MS, easing: TEXT_SWAP_EASE });
		}, TEXT_SWAP_MS);
		return () => {
			if (timer !== null) {
				clearTimeout(timer);
				timer = null;
			}
		};
	});

	return (
		<View
			style={{
				opacity,
				transform: [{ translateY }],
			}}
		>
			<Text
				style={[
					{
						fontSize: 12,
						lineHeight: 16,
						color: T.muted,
					},
					props.style,
				]}
			>
				{shown()}
			</Text>
		</View>
	);
}

// ---------------------------------------------------------------------------
// 4. StreamWord —— 逐字淡入（350ms · cubic-bezier(0.22, 1, 0.36, 1)）
// ---------------------------------------------------------------------------

export function StreamWord(props: {
	text: string;
	visible: () => boolean;
	style?: TextStyle;
}) {
	const opacity = createAnimatedValue(props.visible() ? 1 : 0);
	const translateY = createAnimatedValue(props.visible() ? 0 : 2);

	effect(() => {
		const vis = props.visible();
		if (reduceMotion()) {
			opacity.set(vis ? 1 : 0);
			translateY.set(0);
			return;
		}
		if (vis) {
			void opacity.timing(1, { duration: STREAM_FADE_MS, easing: STREAM_EASE });
			void translateY.timing(0, { duration: STREAM_FADE_MS, easing: STREAM_EASE });
		} else {
			opacity.set(0);
			translateY.set(2);
		}
	});

	return (
		<View style={{ opacity, transform: [{ translateY }] }}>
			<Text
				style={[
					{
						fontSize: 14,
						lineHeight: 20,
						color: T.foreground,
					},
					props.style,
				]}
			>
				{props.text}
			</Text>
		</View>
	);
}

// ---------------------------------------------------------------------------
// 5. VoiceMicButton —— 5 根声波条语音按钮（900ms 错相 · press 0.95 / 150ms）
// ---------------------------------------------------------------------------

const WAVE_HEIGHTS = [6, 12, 18, 12, 6] as const;
// 原 CSS 负延迟 (-0, -0.3, -0.6, -0.15, -0.45) * 900ms 映射为等效正相位错开
const WAVE_DELAYS = [0, 270, 540, 135, 405] as const;

export function VoiceMicButton(props: {
	live: () => boolean;
	/** 正在识别/收尾阶段：用加载旋转动画替代声波条，不显示文字提示。 */
	loading?: () => boolean;
	label: () => string;
	onPress: () => void;
	size?: number;
}) {
	const size = props.size ?? 48;
	const scaleRatio = size / 48;
	const isLoading = () => !!props.loading?.();
	const bars = WAVE_HEIGHTS.map((h, idx) => ({
		h: Math.max(4, Math.round(h * scaleRatio)),
		delay: WAVE_DELAYS[idx],
		scaleY: createAnimatedValue(1),
	}));

	effect(() => {
		const isLive = props.live() && !isLoading();
		const still = reduceMotion();
		for (const bar of bars) {
			if (isLive && !still) {
				void bar.scaleY.keyframes([1, WAVE_MIN_SCALE, 1], {
					duration: WAVE_DUR_MS,
					delay: bar.delay,
					iterations: "infinite",
					easing: "easeInOut",
				});
			} else {
				void bar.scaleY.timing(1, { duration: 150, easing: EASE_SMOOTH_OUT });
			}
		}
	});

	return (
		<Button
			accessibilityLabel={props.label()}
			onPress={() => {
				if (isLoading()) return;
				props.onPress();
			}}
			style={{
				width: size,
				height: size,
				borderRadius: size / 2,
				alignItems: "center",
				justifyContent: "center",
				backgroundColor: vaBtnBg(),
				boxShadow: vaBtnShadow(),
				transitionProperty: "transform, background-color, box-shadow",
				transitionDuration: reduceMotion() ? 0 : PRESS_DUR_MS,
				transitionTimingFunction: "ease-out",
			}}
			hoverStyle={isLoading() ? {} : { backgroundColor: vaBtnHoverBg() }}
			activeStyle={
				reduceMotion() || isLoading()
					? {}
					: { transform: [{ scale: PRESS_SCALE_MIC }] }
			}
			focusStyle={{ boxShadow: vaFocusShadow() }}
		>
			<If
				when={isLoading()}
				else={
					<View
						accessibilityElementsHidden
						style={{
							flexDirection: "row",
							alignItems: "center",
							justifyContent: "center",
							gap: 2,
							height: Math.round(20 * scaleRatio),
						}}
					>
						{bars.map((bar) => (
							<View
								style={{
									width: 2,
									height: bar.h,
									borderRadius: 1,
									backgroundColor: props.live() ? T.accent : T.foreground,
									transform: [{ scaleY: bar.scaleY }],
								}}
							/>
						))}
					</View>
				}
			>
				<Spinner size={Math.max(14, Math.round(20 * scaleRatio))} color={T.accent} />
			</If>
		</Button>
	);
}

// ---------------------------------------------------------------------------
// 6. VoiceRecorderPanel —— 嵌入聊天底栏的点击录音面板（真实 Speech + 动效演示兜底）
// ---------------------------------------------------------------------------

/** 将连续转写文本切分成可逐字/逐词淡入的片段（中文按字、英文按词）。 */
export function tokenizeTranscript(text: string): string[] {
	const trimmed = text.trim();
	if (!trimmed) return [];
	const out: string[] = [];
	const re = /[\u4e00-\u9fff]|[^\u4e00-\u9fff\s]+/g;
	let m: RegExpExecArray | null;
	while ((m = re.exec(trimmed)) !== null) {
		out.push(m[0]);
	}
	return out;
}

export interface VoiceController {
	phase: () => VoicePhase;
	active: () => boolean;
	live: () => boolean;
	caption: () => string;
	tokens: () => string[];
	revealedCount: () => number;
	demoMode: () => boolean;
	error: () => string | null;
	clearError: () => void;
	level: AnimatedValue;
	processing: AnimatedValue;
	beamOpacity: AnimatedValue;
	start: () => void;
	tapMic: () => void;
	cancel: () => void;
	dispose: () => void;
}

/** 语音输入状态机（供内联输入框与独立录音卡共用：正常会话始终走真实原生 Speech 识别；仅在显式传入 `demoText` 的新手引导里演示）。 */
export function createVoiceController(options: {
	demoText?: () => string | null;
	onComplete: (text: string) => void;
	onCancel?: () => void;
}): VoiceController {
	const phase = signal<VoicePhase>("idle");
	const tokens = signal<string[]>([]);
	const revealedCount = signal(0);
	const demoMode = signal(false);
	const error = signal<string | null>(null);
	const level = createAnimatedValue(0.06);
	const processing = createAnimatedValue(0);
	const beamOpacity = createAnimatedValue(0);

	let session: SpeechSession | null = null;
	let latestTranscript = "";
	let timers: ReturnType<typeof setTimeout>[] = [];
	let errorTimer: ReturnType<typeof setTimeout> | null = null;
	let levelInterval: ReturnType<typeof setInterval> | null = null;
	let mounted = true;

	const clearError = () => {
		if (errorTimer !== null) {
			clearTimeout(errorTimer);
			errorTimer = null;
		}
		error.set(null);
	};

	const reportError = (msg: string | null) => {
		clearError();
		if (!msg || !mounted) return;
		error.set(msg);
		errorTimer = setTimeout(() => {
			errorTimer = null;
			if (mounted) error.set(null);
		}, 4500);
	};

	const clearTimers = () => {
		for (const t of timers) clearTimeout(t);
		timers = [];
		if (levelInterval !== null) {
			clearInterval(levelInterval);
			levelInterval = null;
		}
	};

	const disposeSession = (s: SpeechSession | null, abort: boolean) => {
		if (!s) return;
		try {
			if (abort) s.abort();
		} catch {
			// 已结束的会话忽略
		}
		try {
			s.dispose();
		} catch {
			// 忽略释放错误
		}
	};

	const abortActiveSession = () => {
		const s = session;
		session = null;
		disposeSession(s, true);
	};

	const later = (fn: () => void, ms: number) => {
		timers.push(
			setTimeout(() => {
				if (mounted) fn();
			}, ms),
		);
	};

	const resetBeam = () => {
		void processing.timing(0, { duration: 220, easing: EASE_SMOOTH_OUT });
		void level.timing(0.06, { duration: 220, easing: EASE_SMOOTH_OUT });
		void beamOpacity.timing(0, { duration: 220, easing: EASE_SMOOTH_OUT });
	};

	const finishIdle = (finalText?: string) => {
		clearTimers();
		resetBeam();
		phase.set("idle");
		tokens.set([]);
		revealedCount.set(0);
		latestTranscript = "";
		const trimmed = finalText?.trim() ?? "";
		if (trimmed) options.onComplete(trimmed);
	};

	const startLevelPulse = () => {
		if (reduceMotion()) {
			level.set(0.42);
			return;
		}
		if (levelInterval !== null) clearInterval(levelInterval);
		const tick = () => {
			const t = Date.now();
			const v =
				0.55 +
				Math.sin(t / 150) * 0.22 +
				Math.sin(t / 61) * 0.12 +
				Math.sin(t / 37) * 0.08;
			const next = Math.max(0.06, Math.min(1, v)) * VOICE_STRENGTH;
			void level.timing(next, { duration: 95, easing: "linear" });
		};
		tick();
		levelInterval = setInterval(tick, 90);
	};

	const enterThinking = () => {
		clearTimers();
		phase.set("thinking");
		void level.timing(0.14, { duration: 240, easing: EASE_SMOOTH_OUT });
		void processing.timing(1, { duration: 260, easing: EASE_SMOOTH_OUT });
	};

	const finishThinking = (finalText: string) => {
		enterThinking();
		later(() => {
			finishIdle(finalText);
		}, reduceMotion() ? 220 : 650);
	};

	const startDemo = (customText: string) => {
		const words = tokenizeTranscript(customText);
		const fullText = customText;
		demoMode.set(true);
		clearTimers();
		tokens.set(words);
		revealedCount.set(0);
		phase.set("listening");
		void beamOpacity.timing(1, { duration: 220, easing: EASE_SMOOTH_OUT });
		void processing.timing(0, { duration: 180, easing: EASE_SMOOTH_OUT });
		startLevelPulse();
		if (reduceMotion()) {
			revealedCount.set(words.length);
			later(() => finishThinking(fullText), 180);
			return;
		}
		words.forEach((_, i) => {
			later(() => revealedCount.set(i + 1), 240 + i * DEMO_WORD_MS);
		});
		later(
			() => finishThinking(fullText),
			240 + words.length * DEMO_WORD_MS + 360,
		);
	};

	const start = () => {
		clearError();
		clearTimers();
		abortActiveSession();
		tokens.set([]);
		revealedCount.set(0);
		latestTranscript = "";
		demoMode.set(false);
		const scripted = options.demoText?.()?.trim();
		if (scripted) {
			startDemo(scripted);
			return;
		}
		phase.set("listening");
		void beamOpacity.timing(1, { duration: 220, easing: EASE_SMOOTH_OUT });
		void processing.timing(0, { duration: 180, easing: EASE_SMOOTH_OUT });
		startLevelPulse();

		// 正式会话始终走 NSH 原生系统 Speech 识别，不再回落到模拟文本。
		void Speech.available()
			.then((ok) => {
				if (!mounted || phase() !== "listening") return;
				if (!ok) {
					finishIdle();
					reportError(speechErrorMessage("unavailable"));
					return;
				}
				try {
					const s = Speech.start({ interim: true });
					session = s;
					s.on("result", (res) => {
						if (!mounted || session !== s) return;
						latestTranscript = res.text;
						const nextTokens = tokenizeTranscript(res.text);
						tokens.set(nextTokens);
						revealedCount.set(nextTokens.length);
					});
					s.on("end", (end) => {
						const isCurrent = session === s;
						if (isCurrent) session = null;
						disposeSession(s, false);
						if (!mounted || !isCurrent) return;
						const finalText = (end.text || latestTranscript).trim();
						if (end.error && !finalText) {
							finishIdle();
							reportError(speechErrorMessage(end.error));
							return;
						}
						finishIdle(finalText);
					});
				} catch (err) {
					finishIdle();
					const code = (err as { code?: string } | null)?.code;
					reportError(
						code === "ERR_ACCESS_DENIED"
							? "应用未授予语音识别能力"
							: speechErrorMessage("failed"),
					);
				}
			})
			.catch(() => {
				if (mounted && phase() === "listening") {
					finishIdle();
					reportError(speechErrorMessage("unavailable"));
				}
			});
	};

	const tapMic = () => {
		if (phase() === "listening") {
			if (session) {
				// 停止收音并切到识别加载态；保留 session 等待原生最终 result 与 end 事件后再释放。
				const activeSession = session;
				enterThinking();
				try {
					activeSession.stop();
				} catch {
					session = null;
					disposeSession(activeSession, false);
					finishIdle(latestTranscript);
					return;
				}
				later(() => {
					if (session === activeSession && phase() === "thinking") {
						session = null;
						disposeSession(activeSession, true);
						finishIdle(latestTranscript);
					}
				}, STOP_FINALIZE_TIMEOUT_MS);
			} else if (demoMode()) {
				clearTimers();
				revealedCount.set(tokens().length);
				finishThinking(tokens().join(""));
			} else {
				// 仍在等待 Speech.available() 返回时再次点击：直接取消回常态。
				finishIdle();
			}
		} else if (phase() === "idle") {
			start();
		}
	};

	const cancel = () => {
		clearError();
		clearTimers();
		abortActiveSession();
		finishIdle();
		options.onCancel?.();
	};

	const dispose = () => {
		mounted = false;
		clearError();
		clearTimers();
		abortActiveSession();
	};

	return {
		phase,
		active: () => phase() !== "idle",
		live: () => phase() === "listening",
		caption: () => VOICE_CAPTIONS[phase()],
		tokens,
		revealedCount,
		demoMode,
		error,
		clearError,
		level,
		processing,
		beamOpacity,
		start,
		tapMic,
		cancel,
		dispose,
	};
}

export function VoiceRecorderPanel(props: {
	botName: () => string;
	/** 录音完成并拿到转写结果：写入输入框或直发。 */
	onComplete: (text: string) => void;
	/** 关闭录音面板回到文字输入。 */
	onClose: () => void;
	/** 自动开始聆听（点麦克风按钮进来时为 true）。 */
	autoStart?: boolean;
	/** 预设演示文本（新手引导语音体验用）：非空时跳过麦克风权限直接逐字生成该文本。 */
	demoText?: () => string | null;
}) {
	const ctrl = createVoiceController({
		demoText: props.demoText,
		onComplete: props.onComplete,
		onCancel: props.onClose,
	});
	effect(() => {
		if (props.autoStart !== false) ctrl.start();
		return () => ctrl.dispose();
	});
	const phase = ctrl.phase;
	const tokens = ctrl.tokens;
	const revealedCount = ctrl.revealedCount;
	const demoMode = ctrl.demoMode;
	const level = ctrl.level;
	const proc = ctrl.processing;
	const live = ctrl.live;
	const onTapMic = ctrl.tapMic;
	const onCancel = ctrl.cancel;

	return (
		<VoiceBeam
			level={level}
			processing={proc}
			radius={24}
			style={{
				borderWidth: 1,
				borderColor: colorScheme() === "dark" ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.07)",
				boxShadow: vaCardShadow(),
			}}
		>
			<View style={{ paddingHorizontal: 18, paddingTop: 14, paddingBottom: 18, gap: 14 }}>
				{/* 顶行：助理名 + 关闭按钮 */}
				<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
					<View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
						<View
							style={{
								width: 7,
								height: 7,
								borderRadius: 999,
								backgroundColor: live() ? T.accent : phase() === "thinking" ? T.warning : T.muted,
							}}
						/>
						<Text style={{ fontSize: 13, fontWeight: "600", color: T.foreground }}>
							{`语音输入 · ${props.botName()}`}
						</Text>
						<If when={demoMode()}>
							<Text style={{ fontSize: 11, color: T.muted }}>{"演示模式"}</Text>
						</If>
					</View>
					<Button
						accessibilityLabel="取消语音输入"
						onPress={onCancel}
						style={{
							width: 26,
							height: 26,
							borderRadius: 13,
							alignItems: "center",
							justifyContent: "center",
							backgroundColor: "transparent",
						}}
						hoverStyle={{ backgroundColor: T.hoverTint }}
					>
						<Icons name="x" size={14} color={T.muted} />
					</Button>
				</View>

				{/* 逐字流式转写区 */}
				<View style={{ minHeight: 42, justifyContent: "center" }}>
					<If
						when={tokens().length > 0}
						else={
							<Text style={{ fontSize: 14, lineHeight: 20, color: T.muted, textAlign: "center" }}>
								{live() ? "请开始说话…" : "点击下方按钮重新录制"}
							</Text>
						}
					>
						<View
							style={{
								flexDirection: "row",
								flexWrap: "wrap",
								justifyContent: "flex-end",
								paddingLeft: 24,
							}}
						>
							<Each of={tokens()} key={(w, i) => `${i}:${w}`}>
								{(w, i) => (
									<StreamWord
										text={/^[\u4e00-\u9fff]$/.test(w()) ? w() : `${w()} `}
										visible={() => i() < revealedCount()}
									/>
								)}
							</Each>
						</View>
					</If>
				</View>

				{/* 底部：5 根声波条圆按钮（识别中切加载动画） */}
				<View style={{ alignItems: "center", gap: 10 }}>
					<VoiceMicButton
						live={live}
						loading={() => phase() === "thinking"}
						label={() => (phase() === "thinking" ? "正在识别" : live() ? "停止录音" : "开始说话")}
						onPress={onTapMic}
						size={48}
					/>
				</View>
			</View>
		</VoiceBeam>
	);
}
