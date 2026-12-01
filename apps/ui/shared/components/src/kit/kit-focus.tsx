// FocusTimeCard / FocusCountdownCard —— 纯白精密专注计时卡（TimerCard）：
// 彻底移除粉紫大渐变底色，统一由 MetricCard（variant = "timer"）纯白拟物原语派生，支持 small / medium 双尺寸。

import { View } from "nsgo";
import { MetricCard } from "./kit-metric";
import { T } from "./kit";
import { type WidgetSizeInput } from "./kit-widget";

type FocusBezier = [number, number, number, number];

export const FO_EASE = {
	smoothOut: [0.22, 1, 0.36, 1] as FocusBezier,
	digitPop: [0.34, 1.45, 0.64, 1] as FocusBezier,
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

export const FO_STAGE = {
	fg: T.foreground,
	muted: T.muted,
	surface: T.surface,
	accent: T.accent,
	onAccent: T.accentFg,
	chip: T.hoverTint,
	chipHover: T.defaultBg,
} as const;

export interface FocusTimeProps {
	min?: number;
	max?: number;
	defaultValue?: number;
	size?: WidgetSizeInput;
	width?: number;
	onStart?: (minutes: number) => void;
	onStop?: () => void;
}

export function FocusTimeCard(props: FocusTimeProps) {
	return (
		<MetricCard
			variant="timer"
			title="专注时长"
			subtitle="拖动刻度或点选预设开始专注"
			minutes={props.defaultValue ?? 25}
			minMinutes={props.min ?? 5}
			maxMinutes={props.max ?? 90}
			size={props.size}
			width={props.width}
			testID="focus-time-card"
		/>
	);
}

export interface FocusCountdownProps {
	min?: number;
	max?: number;
	defaultValue?: number;
	size?: WidgetSizeInput;
	width?: number;
	onStart?: (minutes: number) => void;
	onPause?: () => void;
	onFinish?: () => void;
	onReset?: () => void;
}

export function FocusCountdownCard(props: FocusCountdownProps) {
	return (
		<MetricCard
			variant="timer"
			title="专注倒计时"
			subtitle="纯白精密刻度滑杆 · 专注计时"
			minutes={props.defaultValue ?? 25}
			minMinutes={props.min ?? 5}
			maxMinutes={props.max ?? 90}
			size={props.size}
			width={props.width}
			testID="focus-countdown-card"
		/>
	);
}

/** 画廊示例：同屏展示纯白拟物 Small / Medium 专注倒计时卡。 */
export function FocusTimeDemo() {
	return (
		<View style={{ gap: 20, alignItems: "flex-start" }}>
			<FocusCountdownCard size="small" />
			<FocusCountdownCard size="medium" />
		</View>
	);
}
