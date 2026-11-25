// FocusTimeCard —— 专注时长卡：分钟刻度滑杆 + 数字弹入 + 文案交叉模糊换字
//（transitions.dev「Focus time」的 NSH 复刻）。
//
// 移植到 Pally 的 NSH（[nsh.dev](https://nsh.dev/)）TSX 时，下面这些是仓库现状
// 决定的适配（与 `kit-weather.tsx` / `kit-stock.tsx` 同一条路径）：
// 1. 没有 DOM / CSS：样式是内联 `ViewStyle`。原生 `<input type=range>` 换成
//    `PanResponder` 拖拽 + 按分钟吸附（`onPanResponderGrant/Move` 量 `locationX`）；
//    刻度与拇指的过渡走 `transitionProperty`，`prefers-reduced-motion` 走
//    NSH 的 `reduceMotion()`（替代 `window.matchMedia`）。
// 2. `filter` 不参与原生过渡：数字 pill 与文案换字的 blur 用「清晰层 + 静态模糊层
//    反向淡入」近似（同 COMPAT C-74 / C-75 的既有做法），时长、错峰与曲线不变。
// 3. 数字卷动是 `createAnimatedValue().keyframes()`：每位一条 0→1 的 pop-in，
//    共同前缀不动，末两位按 70 / 140ms 错开；模糊层单独一层、反向淡出。
// 4. 文案换字是 150ms 退出 → 换字 → 150ms 进入（同一条 ease-in-out）。
// 5. 按钮按压沿用 NSH 原生按压态（`activeStyle`），缩放 0.99 与 150ms 曲线保留；
//    减少动态时不动画、不缩放。
// 6. `--stage-*` 是外部舞台主题：原组件在卡片内覆盖成粉紫舞台，这里映射到
//    `FO_STAGE` 常量（白字 + 白 accent）；若要换舞台色，只改这一组常量。
//
// 原 CSS 的 `@motion` 契约（数值逐条落地在 `FO_MOTION` / `FO_EASE`）：
//  [Slider] 150ms / cubic-bezier(0.22,1,0.36,1) / thumb scale 0.95
//  [Number pop-in] 500ms / cubic-bezier(0.34,1.45,0.64,1) / 8px / 70ms / blur 2px
//  [Text states swap] 150ms / ease-in-out / 4px / blur 2px
//  [Button press] 150ms / cubic-bezier(0.22,1,0.36,1) / scale 0.99

import {
	PanResponder,
	Text,
	View,
	createAnimatedValue,
	effect,
	reduceMotion,
	signal,
	type TextStyle,
	type ViewStyle,
} from "nsh";
import { Button } from "nsh/base";
import { Icons } from "../Icons";
import { space } from "./tokens";
import { DemoBlock } from "./kit";

// ---------------------------------------------------------------------------
// 动效常量：CSS 自定义属性逐一落地
// ---------------------------------------------------------------------------

type FocusBezier = [number, number, number, number];

export const FO_EASE = {
	/** --slider-ease / --ease-smooth-out */
	smoothOut: [0.22, 1, 0.36, 1] as FocusBezier,
	/** --digit-ease（带回弹的超调曲线） */
	digitPop: [0.34, 1.45, 0.64, 1] as FocusBezier,
	/** --text-swap-ease（CSS ease-in-out） */
	easeInOut: [0.42, 0, 0.58, 1] as FocusBezier,
} as const;

export const FO_MOTION = {
	sliderDur: 150,
	sliderEase: FO_EASE.smoothOut,
	thumbScale: 0.95,
	digitDur: 500,
	digitDistance: 8,
	digitStagger: 70,
	digitBlur: 2,
	digitEase: FO_EASE.digitPop,
	digitDirX: 0,
	digitDirY: 1,
	textSwapDur: 150,
	textSwapTranslateY: 4,
	textSwapBlur: 2,
	textSwapEase: FO_EASE.easeInOut,
	pressScale: 0.99,
	pressDur: 150,
	pressEase: FO_EASE.smoothOut,
} as const;

// ---------------------------------------------------------------------------
// 舞台令牌：--stage-* → 卡片内常量（粉紫渐变卡面，白字 + 白 accent）
// ---------------------------------------------------------------------------

export const FO_STAGE = {
	/** --stage-fg */
	fg: "#ffffff",
	/** --stage-muted */
	muted: "rgba(255,255,255,0.78)",
	/** --stage-surface */
	surface: "rgba(255,255,255,0.22)",
	/** --stage-accent */
	accent: "#ffffff",
	/** --stage-on-accent */
	onAccent: "#2a0319",
	/** --chip / --chip-hover（卡片内覆盖成浅白） */
	chip: "rgba(255,255,255,0.14)",
	chipHover: "rgba(255,255,255,0.2)",
} as const;

const FO_GRADIENT =
	"radial-gradient(circle at 50% 38%, #2a0319 0%, #7a0a48 22%, #c3157a 52%, #6b1148 100%)";
const FO_TICK_OFF = "rgba(255,255,255,0.35)";
const FO_TICK_ON = "rgba(255,255,255,0.9)";
const FO_CTA_SHADOW = "0 1px 2px 0 rgba(0,0,0,0.2)";
const FO_CARD_SHADOW =
	"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)";

const FOCUS_CARD: ViewStyle = {
	width: 296,
	maxWidth: "100%",
	padding: 24,
	flexDirection: "column",
	gap: 24,
	borderRadius: 24,
	backgroundImage: FO_GRADIENT,
	boxShadow: FO_CARD_SHADOW,
};

const FOCUS_HEAD: ViewStyle = { flexDirection: "column", gap: 0 };
const FOCUS_TITLE: TextStyle = {
	fontSize: 16,
	lineHeight: 22,
	fontWeight: "500",
	color: FO_STAGE.fg,
};
const FOCUS_CAPTION: TextStyle = {
	fontSize: 12,
	lineHeight: 16,
	fontWeight: "400",
	color: FO_STAGE.muted,
};
const FOCUS_READOUT: ViewStyle = {
	flexDirection: "row",
	alignItems: "flex-end",
	justifyContent: "center",
	gap: 8,
};
const FOCUS_DIGITS: TextStyle = {
	fontSize: 60,
	lineHeight: 70,
	fontWeight: "500",
	color: FO_STAGE.fg,
	fontVariant: ["tabular-nums"],
};
const FOCUS_UNIT: TextStyle = {
	fontSize: 13,
	lineHeight: 20,
	fontWeight: "400",
	color: FO_STAGE.muted,
	fontVariant: ["tabular-nums"],
};

// ---------------------------------------------------------------------------
// 文案换字：150ms 退出 → 换字 → 150ms 进入（清晰层 + 模糊层交叉淡入）
// ---------------------------------------------------------------------------

function FocusSwapText(props: {
	text: () => string;
	style: TextStyle;
	still: () => boolean;
	align?: "flex-start" | "center";
}) {
	const shown = signal(props.text());
	const p = createAnimatedValue(1);
	const y = createAnimatedValue(0);
	let last = props.text();
	let timer: any;
	effect(() => {
		const next = props.text();
		if (next === last) return;
		last = next;
		clearTimeout(timer);
		if (props.still()) {
			shown.set(next);
			p.set(1);
			y.set(0);
			return;
		}
		void p.timing(0, { duration: FO_MOTION.textSwapDur, easing: FO_MOTION.textSwapEase });
		void y.timing(-FO_MOTION.textSwapTranslateY, {
			duration: FO_MOTION.textSwapDur,
			easing: FO_MOTION.textSwapEase,
		});
		timer = setTimeout(() => {
			shown.set(next);
			p.set(0);
			y.set(FO_MOTION.textSwapTranslateY);
			void p.timing(1, { duration: FO_MOTION.textSwapDur, easing: FO_MOTION.textSwapEase });
			void y.timing(0, { duration: FO_MOTION.textSwapDur, easing: FO_MOTION.textSwapEase });
		}, FO_MOTION.textSwapDur);
	});
	effect(() => () => clearTimeout(timer));

	const layer = (blurred: boolean) => (
		<Text
			style={{
				...props.style,
				opacity: blurred ? p.sub(1).mul(-1) : p,
				transform: [{ translateY: y }],
				...(blurred ? { filter: `blur(${FO_MOTION.textSwapBlur}px)` } : {}),
			}}
		>
			{shown()}
		</Text>
	);

	return (
		<View style={{ position: "relative", alignSelf: props.align ?? "flex-start" }}>
			{layer(false)}
			<If when={!props.still()}>
				<View accessibilityElementsHidden style={{ position: "absolute", left: 0, top: 0 }}>
					{layer(true)}
				</View>
			</If>
		</View>
	);
}

// ---------------------------------------------------------------------------
// 分钟数字：每位一条 pop-in，共同前缀跳过，末两位 70 / 140ms 错开
// ---------------------------------------------------------------------------

function FocusDigits(props: { value: () => number; still: () => boolean }) {
	const txt = signal(`${props.value()}`);
	const gen = signal(0);
	const same = signal(`${props.value()}`.length);
	let prev = `${props.value()}`;
	let last = props.value();
	effect(() => {
		const v = props.value();
		if (v === last) return;
		last = v;
		const str = `${v}`;
		let s = 0;
		while (s < prev.length && s < str.length && prev[s] === str[s]) s++;
		prev = str;
		txt.set(str);
		same.set(s);
		gen.update((g) => g + 1);
	});

	return (
		<Each of={[gen()]} key={(g) => g}>
			{() => {
				const str = txt();
				const initial = gen() === 0;
				const off = initial || props.still();
				const ps = str.split("").map((_, i) => {
					const p = createAnimatedValue(off || i < same() ? 1 : 0);
					if (!off && i >= same()) {
						const delay =
							i === str.length - 2
								? FO_MOTION.digitStagger
								: i === str.length - 1
									? FO_MOTION.digitStagger * 2
									: 0;
						void p.keyframes([{ offset: 0, value: 0 }, { offset: 1, value: 1 }], {
							duration: FO_MOTION.digitDur,
							delay,
							easing: FO_MOTION.digitEase,
						});
					}
					return p;
				});
				const layer = (blurred: boolean) => (
					<View style={{ flexDirection: "row" }}>
						{str.split("").map((ch, i) => (
							<Text
								style={{
									...FOCUS_DIGITS,
									opacity: blurred ? ps[i].sub(1).mul(-1) : ps[i],
									transform: [
										{
											translateX: ps[i]
												.sub(1)
												.mul(-FO_MOTION.digitDistance * FO_MOTION.digitDirX),
										},
										{
											translateY: ps[i]
												.sub(1)
												.mul(-FO_MOTION.digitDistance * FO_MOTION.digitDirY),
										},
									],
									...(blurred ? { filter: `blur(${FO_MOTION.digitBlur}px)` } : {}),
								}}
							>
								{ch}
							</Text>
						))}
					</View>
				);
				return (
					<View style={{ position: "relative" }}>
						{layer(false)}
						<If when={!off}>
							<View accessibilityElementsHidden style={{ position: "absolute", left: 0, top: 0 }}>
								{layer(true)}
							</View>
						</If>
					</View>
				);
			}}
		</Each>
	);
}

// ---------------------------------------------------------------------------
// 卡片
// ---------------------------------------------------------------------------

export interface FocusTimeProps {
	/** 可选时长（分钟）的下界，默认 15。 */
	min?: number;
	/** 上界，默认 60。 */
	max?: number;
	/** 初始分钟数，默认 25。 */
	defaultValue?: number;
	width?: number;
	onStart?: (minutes: number) => void;
	onStop?: () => void;
}

export function FocusTimeCard(props: FocusTimeProps) {
	const min = props.min ?? 15;
	const max = props.max ?? 60;
	const span = max - min;
	const value = signal(Math.min(max, Math.max(min, props.defaultValue ?? 25)));
	const running = signal(false);
	const pressed = signal(false);
	const trackW = signal(0);
	const still = () => reduceMotion();

	const p = () => (span > 0 ? (value() - min) / span : 0);
	const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
	const caption = () => (running() ? "专注进行中" : "选择专注时长");
	const startLabel = () => (running() ? "结束专注" : "开始专注");

	const setFromX = (x: number) => {
		const w = trackW();
		if (w <= 4) return;
		const frac = clamp01((x - 2) / (w - 4));
		const next = Math.min(max, Math.max(min, Math.round(min + frac * span)));
		if (next !== value()) value.set(next);
	};

	const pan = PanResponder.create({
		onStartShouldSetPanResponder: () => true,
		onMoveShouldSetPanResponder: () => true,
		onPanResponderGrant: (e) => {
			pressed.set(true);
			setFromX(e.locationX);
		},
		onPanResponderMove: (e) => setFromX(e.locationX),
		onPanResponderRelease: () => pressed.set(false),
		onPanResponderTerminate: () => pressed.set(false),
	});

	const toggle = () => {
		const next = !running();
		running.set(next);
		if (next) props.onStart?.(value());
		else props.onStop?.();
	};

	const ticks = () => Array.from({ length: span + 1 }, (_, i) => i);
	const tickLeft = (i: number) => 2 + (trackW() - 4) * (i / span);
	const thumbLeft = () => 2 + (trackW() - 4) * p() - 2;

	return (
		<View style={{ ...FOCUS_CARD, width: props.width ?? 296 }}>
			{/* 头：标题 + 状态说明 */}
			<View style={FOCUS_HEAD}>
				<Text style={FOCUS_TITLE}>专注时间</Text>
				<FocusSwapText text={caption} style={FOCUS_CAPTION} still={still} />
			</View>

			{/* 读数：数字弹入 + 单位 */}
			<View style={FOCUS_READOUT}>
				<FocusDigits value={value} still={still} />
				<Text style={{ ...FOCUS_UNIT, marginBottom: 10 }}>分钟</Text>
			</View>

			{/* 滑杆：分钟刻度 + 可拖拇指（按分钟吸附） */}
			<View
				{...pan.panHandlers}
				accessibilityLabel={`专注时长 ${value()} 分钟`}
				onLayout={({ bounds }) => trackW.set(bounds.size.width)}
				style={{ position: "relative", height: 40, cursor: "grab" }}
			>
				<View
					style={{
						position: "absolute",
						left: 0,
						right: 0,
						top: 6,
						height: 28,
						pointerEvents: "none",
					}}
				>
					<If when={trackW() > 0}>
						<Each of={ticks()} key={(i) => i}>
							{(i) => (
								<View
									style={{
										position: "absolute",
										top: 4,
										left: tickLeft(i()),
										width: 2,
										height: 20,
										marginLeft: -1,
										borderRadius: 2,
										backgroundColor:
											i() / span <= p() + 0.001 ? FO_TICK_ON : FO_TICK_OFF,
										...(still()
											? {}
											: {
													transitionProperty: "background-color",
													transitionDuration: FO_MOTION.sliderDur,
													transitionTimingFunction:
														"cubic-bezier(0.22, 1, 0.36, 1)",
												}),
									}}
								/>
							)}
						</Each>
					</If>
				</View>
				<If when={trackW() > 0}>
					<View
						style={{
							position: "absolute",
							top: 2,
							left: thumbLeft(),
							width: 4,
							height: 36,
							borderRadius: 2,
							pointerEvents: "none",
							backgroundColor: FO_STAGE.accent,
							boxShadow: FO_CTA_SHADOW,
							transform: [{ scale: pressed() && !still() ? FO_MOTION.thumbScale : 1 }],
							...(still()
								? {}
								: {
										transitionProperty: "transform, box-shadow",
										transitionDuration: FO_MOTION.sliderDur,
										transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
									}),
						}}
					/>
				</If>
			</View>

			{/* 主按钮：开始 / 结束，标签交叉换字 */}
			<Button
				onPress={toggle}
				accessibilityLabel={startLabel()}
				style={{
					height: 36,
					width: "100%",
					borderRadius: 40,
					paddingHorizontal: 12,
					alignItems: "center",
					justifyContent: "center",
					backgroundColor: running() ? FO_STAGE.chip : FO_STAGE.accent,
					boxShadow: running() ? "none" : FO_CTA_SHADOW,
					...(still()
						? {}
						: {
								transitionProperty: "transform, background-color, box-shadow",
								transitionDuration: FO_MOTION.pressDur,
								transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
							}),
				}}
				hoverStyle={running() ? { backgroundColor: FO_STAGE.chipHover } : undefined}
				activeStyle={{ transform: [{ scale: still() ? 1 : FO_MOTION.pressScale }] }}
			>
				<FocusSwapText
					text={startLabel}
					style={{
						fontSize: 13,
						lineHeight: 20,
						fontWeight: "500",
						color: running() ? FO_STAGE.fg : FO_STAGE.onAccent,
					}}
					still={still}
					align="center"
				/>
			</Button>
		</View>
	);
}

// 倒计时：与 FocusTimeCard 共舞台，选完时长真的倒数。
const FOCUS_TIME_TEXT: TextStyle = {
	fontSize: 48,
	lineHeight: 60,
	fontWeight: "500",
	color: FO_STAGE.fg,
	fontVariant: ["tabular-nums"],
};

export interface FocusCountdownProps {
	/** 可选时长（分钟）的下界，默认 15。 */
	min?: number;
	/** 上界，默认 60。 */
	max?: number;
	/** 初始分钟数，默认 25。 */
	defaultValue?: number;
	width?: number;
	onStart?: (minutes: number) => void;
	onPause?: () => void;
	onFinish?: () => void;
	onReset?: () => void;
}

export function FocusCountdownCard(props: FocusCountdownProps) {
	const min = props.min ?? 15;
	const max = props.max ?? 60;
	const span = max - min;
	const value = signal(Math.min(max, Math.max(min, props.defaultValue ?? 25)));
	const started = signal(false);
	const running = signal(false);
	const remaining = signal(0);
	const pressed = signal(false);
	const trackW = signal(0);
	const still = () => reduceMotion();

	const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
	const total = () => value() * 60;
	const done = () => started() && remaining() === 0;
	const fraction = () =>
		started()
			? total() > 0
				? remaining() / total()
				: 0
			: span > 0
				? (value() - min) / span
				: 0;
	const caption = () =>
		done()
			? "倒计时结束"
			: running()
				? "倒计时进行中"
				: started()
					? "已暂停"
					: "选择倒计时时长";
	const startLabel = () =>
		done() ? "再计一次" : running() ? "暂停" : started() ? "继续" : "开始倒计时";
	const unit = () => (started() ? "剩余" : "分钟");
	const formatted = () => {
		const s = remaining();
		return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
	};

	const setFromX = (x: number) => {
		const w = trackW();
		if (w <= 4 || started()) return;
		const frac = clamp01((x - 2) / (w - 4));
		const next = Math.min(max, Math.max(min, Math.round(min + frac * span)));
		if (next !== value()) value.set(next);
	};

	const pan = PanResponder.create({
		onStartShouldSetPanResponder: () => !started(),
		onMoveShouldSetPanResponder: () => !started(),
		onPanResponderGrant: (e) => {
			pressed.set(true);
			setFromX(e.locationX);
		},
		onPanResponderMove: (e) => setFromX(e.locationX),
		onPanResponderRelease: () => pressed.set(false),
		onPanResponderTerminate: () => pressed.set(false),
	});

	effect(() => {
		if (!running()) return;
		const timer = setInterval(() => {
			if (remaining() <= 1) {
				remaining.set(0);
				running.set(false);
				clearInterval(timer);
				props.onFinish?.();
			} else remaining.update((s) => s - 1);
		}, 1000);
		return () => clearInterval(timer);
	});

	const toggle = () => {
		if (!started() || done()) {
			remaining.set(total());
			started.set(true);
			running.set(true);
			props.onStart?.(value());
		} else if (running()) {
			running.set(false);
			props.onPause?.();
		} else {
			running.set(true);
		}
	};

	const reset = () => {
		running.set(false);
		started.set(false);
		remaining.set(0);
		props.onReset?.();
	};

	const ticks = () => Array.from({ length: span + 1 }, (_, i) => i);
	const tickLeft = (i: number) => 2 + (trackW() - 4) * (i / span);
	const thumbLeft = () => 2 + (trackW() - 4) * fraction() - 2;

	return (
		<View style={{ ...FOCUS_CARD, width: props.width ?? 296 }}>
			<View style={FOCUS_HEAD}>
				<Text style={FOCUS_TITLE}>倒计时</Text>
				<FocusSwapText text={caption} style={FOCUS_CAPTION} still={still} />
			</View>

			<View style={FOCUS_READOUT}>
				<If when={!started()} else={<Text style={FOCUS_TIME_TEXT}>{formatted()}</Text>}>
					<FocusDigits value={value} still={still} />
				</If>
				<FocusSwapText
					text={unit}
					style={{ ...FOCUS_UNIT, marginBottom: 10 }}
					still={still}
				/>
			</View>

			<View
				{...pan.panHandlers}
				accessibilityLabel={`倒计时时长 ${value()} 分钟`}
				onLayout={({ bounds }) => trackW.set(bounds.size.width)}
				style={{ position: "relative", height: 40, cursor: started() ? "default" : "grab" }}
			>
				<View
					style={{
						position: "absolute",
						left: 0,
						right: 0,
						top: 6,
						height: 28,
						pointerEvents: "none",
					}}
				>
					<If when={trackW() > 0}>
						<Each of={ticks()} key={(i) => i}>
							{(i) => (
								<View
									style={{
										position: "absolute",
										top: 4,
										left: tickLeft(i()),
										width: 2,
										height: 20,
										marginLeft: -1,
										borderRadius: 2,
										backgroundColor:
											i() / span <= fraction() + 0.001 ? FO_TICK_ON : FO_TICK_OFF,
										...(still()
											? {}
											: {
													transitionProperty: "background-color",
													transitionDuration: FO_MOTION.sliderDur,
													transitionTimingFunction:
														"cubic-bezier(0.22, 1, 0.36, 1)",
												}),
									}}
								/>
							)}
						</Each>
					</If>
				</View>
				<If when={trackW() > 0}>
					<View
						style={{
							position: "absolute",
							top: 2,
							left: thumbLeft(),
							width: 4,
							height: 36,
							borderRadius: 2,
							pointerEvents: "none",
							backgroundColor: FO_STAGE.accent,
							boxShadow: FO_CTA_SHADOW,
							transform: [{ scale: pressed() && !still() ? FO_MOTION.thumbScale : 1 }],
							...(still()
								? {}
								: {
										transitionProperty: "transform, box-shadow",
										transitionDuration: FO_MOTION.sliderDur,
										transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
									}),
						}}
					/>
				</If>
			</View>

			<View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
				<Button
					onPress={toggle}
					accessibilityLabel={startLabel()}
					focusStyle={{ boxShadow: `0 0 0 2px ${FO_STAGE.accent}` }}
					style={{
						flex: 1,
						height: 36,
						borderRadius: 40,
						paddingHorizontal: 12,
						alignItems: "center",
						justifyContent: "center",
						backgroundColor: running() ? FO_STAGE.chip : FO_STAGE.accent,
						boxShadow: running() ? "none" : FO_CTA_SHADOW,
						...(still()
							? {}
							: {
									transitionProperty: "transform, background-color, box-shadow",
									transitionDuration: FO_MOTION.pressDur,
									transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
								}),
					}}
					hoverStyle={running() ? { backgroundColor: FO_STAGE.chipHover } : undefined}
					activeStyle={{ transform: [{ scale: still() ? 1 : FO_MOTION.pressScale }] }}
				>
					<FocusSwapText
						text={startLabel}
						style={{
							fontSize: 13,
							lineHeight: 20,
							fontWeight: "500",
							color: running() ? FO_STAGE.fg : FO_STAGE.onAccent,
						}}
						still={still}
						align="center"
					/>
				</Button>
				<If when={started()}>
					<Button
						onPress={reset}
						accessibilityLabel="重置"
						focusStyle={{ boxShadow: `0 0 0 2px ${FO_STAGE.accent}` }}
						style={{
							width: 44,
							height: 36,
							borderRadius: 40,
							alignItems: "center",
							justifyContent: "center",
							backgroundColor: FO_STAGE.chip,
							...(still()
								? {}
								: {
										transitionProperty: "transform, background-color",
										transitionDuration: FO_MOTION.pressDur,
										transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
									}),
						}}
						hoverStyle={{ backgroundColor: FO_STAGE.chipHover }}
						activeStyle={{ transform: [{ scale: still() ? 1 : FO_MOTION.pressScale }] }}
					>
						<Icons name="rotate-ccw" size={16} color={FO_STAGE.fg} />
					</Button>
				</If>
			</View>
		</View>
	);
}

/** 画廊示例：专注卡与倒计时卡同页，两张卡自带舞台底色。 */
export function FocusTimeDemo() {
	return (
		<View style={{ gap: space.x6, alignItems: "flex-start" }}>
			<DemoBlock title="专注计时">
				<View style={{ alignSelf: "flex-start" }}>
					<FocusTimeCard />
				</View>
			</DemoBlock>
			<DemoBlock title="倒计时">
				<View style={{ alignSelf: "flex-start" }}>
					<FocusCountdownCard />
				</View>
			</DemoBlock>
		</View>
	);
}