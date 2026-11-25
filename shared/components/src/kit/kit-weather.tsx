// WeatherCard —— 大天气卡：切预报日时天空 / 图标 / 温度 / 描述一起过渡（网页动效组件的 NSH 复刻）。
//
// 移植到 Pally 的 NSH（[nsh.dev](https://nsh.dev/)）TSX 时，下面这些是仓库现状
// 决定的适配，不是对原组件动效的简化：
// 1. 没有 CSS / DOM：AGENTS.md 铁律 3 / 7。原样式的每一条规则翻成内联
//   `ViewStyle`，类名只作索引；`@keyframes` 翻成 `createAnimatedValue().keyframes()`
//   的原生循环与 `.timing()`，`transition` 翻成绑定同一批动画值的样式。
// 2. `prefers-reduced-motion` 走 NSH 自己的 `reduceMotion()`（响应式），替代
//   `window.matchMedia`；开启时所有循环停在终态、切换直切、雨/闪电不渲染、
//   雨滴常显、按下不缩放——与原 CSS `@media (prefers-reduced-motion: reduce)`
//   的行为逐条对应。
// 3. `--stage-*` 是原组件外部舞台的主题变量。它们映射到 Pally 自己的令牌
//   （`WX_STAGE`，见下）；卡片上的半透明层由映射后的令牌派生，而不是再写
//   一份白色常量。天空渐变是天气自身的颜色，不属于主题，保留原值。
// 4. NSH 的 `filter` 不参与原生过渡（`transition_properties` 里是 0 位），
//   所以 blur 的渐变用「清晰层 + 模糊层交叉淡入」实现，曲线与时长不变；
//   `width` 也不能绑定动画节点，日名变形的宽度交给宿主 `LayoutAnimation`
//   （240ms；具名曲线只有 easeInEaseOut，时长保留）。这两处是 NSH 能力边界，
//   不是删掉的动效。
// 5. 图标用本仓库的 lucide 图标表（`Icons`），不内联 SVG：sun / cloud / zap
//   三个名字已在 `icons-used.ts`，rain 沿用原组件的做法（cloud + 三滴雨）。
// 6. 组件只渲染，不取数：`days` 由调用方给真实数据。任务结果里的
//   `weather` 指令由宿主的 `GET /v1/weather` 换成 `WeatherView`，再直接
//   交给本组件；画廊的示例数据只存在于 `apps/gallery`。
//
// 原 CSS 的 `@motion` 契约（数值逐条落地在 WX_MOTION）：
//  [Tabs sliding] 250ms / cubic-bezier(0.22,1,0.36,1)
//  [Weather icon swap] 250ms / ease-in-out / scale .25 / blur 2px
//  [Temperature pop-in] 500ms / cubic-bezier(0.34,1.45,0.64,1) / 8px / 70ms / 2px / dir(0,1)
//  [Condition swap] 150ms / ease-in-out / 4px / 2px
//  [Day morph] 180ms + resize 240ms / cubic-bezier(0.22,1,0.36,1) / 2px
//  [Sky backdrop] fade 700ms / ease-in-out；drift 16s / 18px；rain 800ms；flash 7s
//  [Icon idle] spin 30s；float 4s / 3px；drop 1100ms
//  [Tab press] scale .99 / 150ms / cubic-bezier(0.22,1,0.36,1)

import {
	LayoutAnimation,
	Text,
	View,
	createAnimatedValue,
	effect,
	reduceMotion,
	signal,
	type AnimatedNode,
	type AnimatedValue,
	type JSX,
	type Signal,
	type TextStyle,
	type ViewStyle,
} from "nsh";
import { Button } from "nsh/base";
import { Icons, type IconsName } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

// ---------------------------------------------------------------------------
// 动效常量：CSS 自定义属性逐一落地
// ---------------------------------------------------------------------------

/** 贝塞尔控制点：既是 NSH `Easing` 的一种，也给 width 补间做数值求值。 */
type WxBezier = [number, number, number, number];

/** CSS 的四条具名曲线换成等价的贝塞尔控制点，供 NSH 原生动画使用。 */
export const WX_EASE = {
	/** cubic-bezier(0.22, 1, 0.36, 1) —— --tabs-ease / --text-morph-ease / --ease-smooth-out */
	smoothOut: [0.22, 1, 0.36, 1] as WxBezier,
	/** CSS ease-in-out —— --icon-swap-ease / --text-swap-ease / --wx-sky-ease */
	easeInOut: [0.42, 0, 0.58, 1] as WxBezier,
	/** CSS ease-out（闪电周期） */
	easeOut: [0, 0, 0.58, 1] as WxBezier,
	/** CSS ease-in（雨滴） */
	easeIn: [0.42, 0, 1, 1] as WxBezier,
	/** cubic-bezier(0.34, 1.45, 0.64, 1) —— --digit-ease，y>1 是原样式的回弹 */
	digit: [0.34, 1.45, 0.64, 1] as WxBezier,
} as const;

export const WX_MOTION = {
	tabsDur: 250,
	tabsEase: WX_EASE.smoothOut,
	iconSwapDur: 250,
	iconSwapEase: WX_EASE.easeInOut,
	iconSwapStartScale: 0.25,
	iconSwapBlur: 2,
	digitDur: 500,
	digitDistance: 8,
	digitStagger: 70,
	digitBlur: 2,
	digitDirX: 0,
	digitDirY: 1,
	digitEase: WX_EASE.digit,
	textSwapDur: 150,
	textSwapTranslateY: 4,
	textSwapBlur: 2,
	textSwapEase: WX_EASE.easeInOut,
	textMorphDur: 180,
	textMorphResizeDur: 240,
	textMorphBlur: 2,
	textMorphEase: WX_EASE.smoothOut,
	skyFadeDur: 700,
	skyFadeEase: WX_EASE.easeInOut,
	driftDur: 16000,
	driftDistance: 18,
	rainDur: 800,
	flashDur: 7000,
	spinDur: 30000,
	floatDur: 4000,
	floatDistance: 3,
	dropDur: 1100,
	pressScale: 0.99,
	pressDur: 150,
	pressEase: WX_EASE.smoothOut,
} as const;

// ---------------------------------------------------------------------------
// 主题映射：--stage-* → Pally 令牌
// ---------------------------------------------------------------------------

/**
 * 原组件外部的七个舞台主题变量，映射到 `kit/kit.tsx::T`。
 * 卡片是深色天空，所以「前景」用 `--stage-on-accent` 那档（雪白），并由它
 * 派生半透明层；`--stage-fg` 只用来派生深色描边/阴影。
 */
export const WX_STAGE = {
	/** --stage-bg */
	bg: T.background,
	/** --stage-fg */
	fg: T.foreground,
	/** --stage-muted */
	muted: T.muted,
	/** --stage-border */
	border: T.border,
	/** --stage-surface */
	surface: T.surface,
	/** --stage-accent */
	accent: T.accent,
	/** --stage-on-accent */
	onAccent: T.accentFg,
} as const;

/** `#rrggbb` → `rgba(r, g, b, a)`；半透明层一律从映射后的令牌派生。 */
function alpha(hex: string, a: number): string {
	const h = hex.replace("#", "");
	const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h.slice(0, 6);
	const n = parseInt(full, 16) || 0;
	return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

/** 卡片 chrome 的配色（原 CSS 里写死的白/黑/黄，全部换成令牌派生）。 */
const WX = {
	/** `.wx { color: #fff }` */
	fg: WX_STAGE.onAccent,
	/** `--wx-muted: rgba(255,255,255,0.8)` */
	muted: alpha(WX_STAGE.onAccent, 0.8),
	/** `--wx-sun: #ffd75e` → 设计系统的 warning 黄 */
	sun: T.warning,
	/** `--tabs-text-muted: rgba(255,255,255,0.78)` */
	tabMuted: alpha(WX_STAGE.onAccent, 0.78),
	/** `--tabs-text-active: #ffffff` */
	tabActive: WX_STAGE.onAccent,
	/** `--tabs-bar-bg: rgba(0,0,0,0.16)` */
	tabBar: alpha(WX_STAGE.fg, 0.16),
	/** `--tabs-pill-bg: rgba(255,255,255,0.2)` */
	tabPill: alpha(WX_STAGE.surface, 0.2),
	/** `.wx` 的三层阴影 */
	shadow: `0 0 0 1px ${alpha(WX_STAGE.fg, 0.04)}, 0 8px 32px -4px ${alpha(WX_STAGE.fg, 0.14)}, 0 1px 3px 0 ${alpha(WX_STAGE.fg, 0.06)}`,
	/** `.t-tab:focus-visible { outline: 2px solid #fff }` → Pally 焦点环色 */
	focus: `0 0 0 2px ${WX_STAGE.accent}`,
} as const;

/** 四片天空：天气自身颜色，不是主题令牌。 */
export const WX_SKY = {
	clear: { gradient: "linear-gradient(180deg, #1f6fd1 0%, #2f7fdb 55%, #3b8ae0 100%)", blobs: ["glow", "cool"] },
	cloudy: { gradient: "linear-gradient(180deg, #4e6a85 0%, #7a91a8 100%)", blobs: ["cloud1", "cloud2"] },
	rain: { gradient: "linear-gradient(180deg, #3f5266 0%, #5f7388 100%)", blobs: ["mist"] },
	storm: { gradient: "linear-gradient(180deg, #323b47 0%, #56616e 100%)", blobs: ["storm"] },
} as const;

export type WxSky = keyof typeof WX_SKY;
export type WxIcon = "sun" | "cloud" | "rain" | "bolt";

/** 一天的预报。所有数字都必须来自真实工具结果，组件不造数。 */
export interface WeatherDay {
	/** 日名全称（Monday / 星期一）。 */
	day: string;
	/** 标签短名（Mon / 周一）。 */
	tab: string;
	icon: WxIcon;
	sky: WxSky;
	/** 天气描述。 */
	cond: string;
	/** 主显示温度。 */
	t: number;
	hi: number;
	lo: number;
	/** 降水概率（0–100，%；拿不到为 null/undefined，不编造）。 */
	precip_prob?: number | null;
	/** 预计降水量（mm；拿不到为 null/undefined，不编造）。 */
	precip_mm?: number | null;
}

/** 实况（与 `WeatherDay` 同源围栏的 `current`；拿不到的数值是 null，不补数）。
 * 组件只在至少有一项可显示时渲染实况条。 */
export interface WeatherCurrent {
	temp: number | null;
	feels_like: number | null;
	humidity: number | null;
	wind_kph: number | null;
	/** WMO 天气代码。 */
	code: number | null;
	text: string;
}

/** 稳定顺序：天空 / 图标各层的下标与动画值数组一一对应。 */
const WX_SKY_ORDER: WxSky[] = ["clear", "cloudy", "rain", "storm"];
const WX_ICONS: WxIcon[] = ["sun", "cloud", "rain", "bolt"];

// ---------------------------------------------------------------------------
// 样式：原 CSS 逐条翻成内联 ViewStyle
// ---------------------------------------------------------------------------

const WX_CARD: ViewStyle = {
	position: "relative",
	width: 300,
	maxWidth: "100%",
	borderRadius: 27,
	overflow: "hidden",
	backgroundColor: WX_STAGE.bg,
	boxShadow: WX.shadow,
};

const WX_BG: ViewStyle = { position: "absolute", left: 0, right: 0, top: 0, bottom: 0 };
const WX_SKY_LAYER: ViewStyle = { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, overflow: "hidden" };
const WX_BODY: ViewStyle = { paddingLeft: 24, paddingRight: 24, paddingTop: 24, paddingBottom: 0 };
const WX_TABS: ViewStyle = {
	position: "relative",
	flexDirection: "row",
	alignItems: "center",
	gap: 3,
	padding: 3,
	marginLeft: 12,
	marginRight: 12,
	marginTop: 16,
	marginBottom: 12,
	borderRadius: 15,
	backgroundColor: WX.tabBar,
};

const WX_PLACE: TextStyle = { fontSize: 16, lineHeight: 22, fontWeight: "500", color: WX.fg, numberOfLines: 1 };
const WX_DAY: TextStyle = { fontSize: 12, lineHeight: 16, color: WX.muted, numberOfLines: 1 };
const WX_TEMP: TextStyle = { fontSize: 60, lineHeight: 70, fontWeight: "500", color: WX.fg };
const WX_COND: TextStyle = { fontSize: 13, lineHeight: 20, color: WX.fg };
const WX_HL: TextStyle = { fontSize: 12, lineHeight: 16, color: WX.muted };
const WX_TAB_LABEL: TextStyle = { fontSize: 12, lineHeight: 16, fontWeight: "500", maxWidth: "100%", numberOfLines: 1 };

// ---------------------------------------------------------------------------
// 小工具
// ---------------------------------------------------------------------------

/** 一个持续循环：reduce motion 下停在 rest，切回时重新起循环。 */
interface WxLoop {
	v: AnimatedValue;
	rest: number;
	play: (v: AnimatedValue) => void;
}

/** 模糊层：`p` 从 0 → 1 时，模糊淡出、清晰淡入（NSH 的 filter 不能过渡）。 */
function WxBlurText(props: {
	value: () => string;
	p: AnimatedNode;
	blurred: boolean;
	style: TextStyle;
	transform?: ViewStyle["transform"];
}): JSX.Element {
	const fade = props.blurred ? props.p.sub(1).mul(-1) : props.p;
	return (
		<Text
			accessibilityElementsHidden={props.blurred}
			style={{
				...props.style,
				opacity: fade,
				...(props.transform ? { transform: props.transform } : {}),
				...(props.blurred ? { filter: `blur(${WX_MOTION.textSwapBlur}px)` } : {}),
			}}
		>
			{props.value()}
		</Text>
	);
}

// ---------------------------------------------------------------------------
// 组件
// ---------------------------------------------------------------------------

export function WeatherCard(props: {
	/** 城市名。 */
	place: string;
	/** 逐日预报（真实数据，通常为完整 7 天）。 */
	days: WeatherDay[];
	/** 小卡片展示的天数（问今天传 1，问多日传对应天数；大卡片始终展示全部 7 天）。 */
	compactDays?: number;
	/** 实况（给了且有一项可显示就在 H/L 下渲染实况条）。 */
	current?: WeatherCurrent;
	/** 初始选中的下标。 */
	initial?: number;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	/** 用户点某一天时回调。 */
	onSelect?: (index: number) => void;
	testID?: string;
}) {
	const medium = isMediumWidget(props.size);
	const allDays = props.days.slice(0, 7);
	// 没有逐日预报时给空态文案——此前渲染成一张纯空白卡（300pt 宽的空气）。
	if (allDays.length === 0) {
		return (
			<View
				testID={props.testID}
				style={{
					...WX_CARD,
					...widgetFrameStyle(props.size, props.width),
					paddingHorizontal: 16,
					paddingVertical: 18,
					alignItems: "center",
					justifyContent: "center",
					gap: 6,
				}}
			>
				<Icons name="cloudy" size={20} color={T.muted} />
				<Text style={{ fontSize: 13, lineHeight: 18, color: T.muted, textAlign: "center" }}>
					{`${props.place}暂无预报`}
				</Text>
			</View>
		);
	}
	// 小卡片按用户询问的天数过滤（问今天只显今天、问多天显多天）；大卡片始终展示全部 7 天。
	const compactCount =
		typeof props.compactDays === "number" && Number.isFinite(props.compactDays) && props.compactDays >= 1
			? Math.min(allDays.length, Math.round(props.compactDays))
			: Math.min(allDays.length, 5);
	const days = medium ? allDays : allDays.slice(0, compactCount);
	// 只有一天时没有可切换的内容，不渲染标签条。
	const tabbed = days.length > 1;

	// 实况行：体感 / 湿度 / 风（只拼拿到的字段，全空就不出条）。
	const currentLine = (): string | null => {
		const cur = props.current;
		if (!cur) return null;
		const parts: string[] = [];
		if (cur.feels_like !== null) parts.push(`体感 ${Math.round(cur.feels_like)}°`);
		if (cur.humidity !== null) parts.push(`湿度 ${Math.round(cur.humidity)}%`);
		if (cur.wind_kph !== null) parts.push(`风 ${Math.round(cur.wind_kph)} km/h`);
		return parts.length > 0 ? parts.join(" · ") : null;
	};

	// 降水行：按当前选中日展示降水概率与预计降水量（如「降水概率 0% · 预计降水量 0mm」）。
	const formatMm = (mm: number): string => `${Math.round(mm * 10) / 10}`;
	const precipLine = (): string | null => {
		const d = days[active()];
		if (!d) return null;
		const parts: string[] = [];
		if (typeof d.precip_prob === "number" && Number.isFinite(d.precip_prob)) {
			parts.push(`降水概率 ${Math.round(d.precip_prob)}%`);
		}
		if (typeof d.precip_mm === "number" && Number.isFinite(d.precip_mm)) {
			parts.push(`预计降水量 ${formatMm(d.precip_mm)}mm`);
		}
		return parts.length > 0 ? parts.join(" · ") : null;
	};

	const initial = Math.min(Math.max(props.initial ?? 0, 0), days.length - 1);
	const active = signal(initial);
	let current = initial;
	let still = reduceMotion();

	// -- 持续循环（drift / spin / float / flicker / rain / flash / drops） --
	const loops: WxLoop[] = [];
	const loop = (from: number, rest: number, play: (v: AnimatedValue) => void): AnimatedValue => {
		const v = createAnimatedValue(still ? rest : from);
		loops.push({ v, rest, play });
		return v;
	};
	const driftOpts = (duration: number, direction: "alternate" | "alternate-reverse") => (v: AnimatedValue) => {
		void v.keyframes([0, 1], {
			duration,
			iterations: "infinite",
			direction,
			easing: WX_EASE.easeInOut,
		});
	};
	interface Blob { size: [number, number]; pos: ViewStyle; gradient: string; duration: number; reverse: boolean }
	const blobs: Record<string, Blob> = {
		glow: {
			size: [240, 240], pos: { right: -110, bottom: -110 },
			gradient: "radial-gradient(circle, rgba(255,200,120,0.34), rgba(255,200,120,0) 65%)",
			duration: WX_MOTION.driftDur, reverse: false,
		},
		cool: {
			size: [280, 280], pos: { left: -130, top: 70 },
			gradient: "radial-gradient(circle, rgba(110,190,255,0.32), rgba(110,190,255,0) 68%)",
			duration: WX_MOTION.driftDur * 1.3, reverse: true,
		},
		cloud1: {
			size: [300, 170], pos: { left: -90, top: 110 },
			gradient: "radial-gradient(ellipse, rgba(255,255,255,0.2), rgba(255,255,255,0) 68%)",
			duration: WX_MOTION.driftDur, reverse: false,
		},
		cloud2: {
			size: [240, 150], pos: { right: -90, bottom: 30 },
			gradient: "radial-gradient(ellipse, rgba(255,255,255,0.16), rgba(255,255,255,0) 68%)",
			duration: WX_MOTION.driftDur * 1.25, reverse: true,
		},
		mist: {
			size: [320, 200], pos: { left: -60, bottom: -40 },
			gradient: "radial-gradient(ellipse, rgba(170,200,230,0.22), rgba(170,200,230,0) 68%)",
			duration: WX_MOTION.driftDur, reverse: false,
		},
		storm: {
			size: [300, 200], pos: { right: -100, top: 40 },
			gradient: "radial-gradient(ellipse, rgba(140,160,190,0.2), rgba(140,160,190,0) 68%)",
			duration: WX_MOTION.driftDur, reverse: false,
		},
	};
	const blobNames = Object.keys(blobs);
	const drift = blobNames.map((key) =>
		loop(0, 0, driftOpts(blobs[key].duration, blobs[key].reverse ? "alternate-reverse" : "alternate")),
	);
	/** wx-drift: translate(18px, -10.8px) scale(1.08)。 */
	const blobTransform = (v: AnimatedValue): ViewStyle["transform"] => [
		{ translateX: v.mul(WX_MOTION.driftDistance) },
		{ translateY: v.mul(WX_MOTION.driftDistance * -0.6) },
		{ scale: v.mul(0.08).add(1) },
	];

	/** 雨的共享相位：0→1 线性无限；每根按 --d 错相（CSS 负 delay 的等价）。 */
	const rainPhase = loop(0, 0, (v) => {
		void v.keyframes([0, 1], { duration: WX_MOTION.rainDur, iterations: "infinite", easing: "linear" });
	});
	const rainStreak = (i: number) => {
		const d = (i * 0.618) % 1;
		const p = rainPhase.add(d).mod(1);
		const x = Math.min((i * 37) % 100 + (i % 3) * 2, 112);
		const len = 12 + ((i * 7) % 10);
		return (
			<View
				style={{
					position: "absolute",
					top: -24,
					left: `${x}%`,
					width: 1.5,
					height: len,
					borderRadius: 1,
					backgroundImage: "linear-gradient(to bottom, rgba(255,255,255,0), rgba(255,255,255,0.42))",
					rotate: "8deg",
					transform: [{ translateX: p.mul(-50) }, { translateY: p.mul(380) }],
				}}
			/>
		);
	};

	/** 闪电：7s 一个周期，86%/88%/89%/91% 的四个尖峰。 */
	const flash = loop(0, 0, (v) => {
		void v.keyframes(
			[
				{ offset: 0, value: 0 }, { offset: 0.86, value: 0 },
				{ offset: 0.88, value: 0.4 }, { offset: 0.89, value: 0.08 },
				{ offset: 0.91, value: 0.3 }, { offset: 1, value: 0 },
			],
			{ duration: WX_MOTION.flashDur, iterations: "infinite", easing: WX_EASE.easeOut },
		);
	});

	/** 图标待机：sun 转 30s、cloud 上下浮 4s、bolt 6s 闪一下、三滴雨 1100ms。 */
	const spin = loop(0, 0, (v) => {
		void v.keyframes([0, 360], { duration: WX_MOTION.spinDur, iterations: "infinite", easing: "linear" });
	});
	const float = loop(-WX_MOTION.floatDistance, 0, (v) => {
		void v.keyframes([-WX_MOTION.floatDistance, WX_MOTION.floatDistance], {
			duration: WX_MOTION.floatDur, iterations: "infinite", direction: "alternate", easing: WX_EASE.easeInOut,
		});
	});
	const flickerOpacity = loop(1, 1, (v) => {
		void v.keyframes(
			[{ offset: 0, value: 1 }, { offset: 0.7, value: 1 }, { offset: 0.74, value: 0.55 },
				{ offset: 0.78, value: 1 }, { offset: 1, value: 1 }],
			{ duration: WX_MOTION.floatDur * 1.5, iterations: "infinite", easing: WX_EASE.easeInOut },
		);
	});
	const flickerScale = loop(1, 1, (v) => {
		void v.keyframes(
			[{ offset: 0, value: 1 }, { offset: 0.7, value: 1 }, { offset: 0.74, value: 0.97 },
				{ offset: 0.78, value: 1.02 }, { offset: 1, value: 1 }],
			{ duration: WX_MOTION.floatDur * 1.5, iterations: "infinite", easing: WX_EASE.easeInOut },
		);
	});
	const dropPhase = loop(0, 0, (v) => {
		void v.keyframes([0, 1], { duration: WX_MOTION.dropDur, iterations: "infinite", easing: "linear" });
	});
	const dropP = (i: number) => dropPhase.add(i * 0.35).mod(1);
	const dropOpacity = (i: number) =>
		dropP(i).interpolate({ inputRange: [0, 0.3, 1], outputRange: [0, 1, 0], easing: WX_EASE.easeIn });

	// -- 切换态 --
	const skyOpacity = WX_SKY_ORDER.map((key) => createAnimatedValue(days[initial].sky === key ? 1 : 0));
	const iconP = WX_ICONS.map((key) => createAnimatedValue(days[initial].icon === key ? 1 : 0));

	const tempText = signal(String(days[initial].t));
	const tempGen = signal(0);
	const tempSame = signal(0);
	const hiText = signal(String(days[initial].hi));
	const hiGen = signal(0);
	const hiSame = signal(0);
	const loText = signal(String(days[initial].lo));
	const loGen = signal(0);
	const loSame = signal(0);

	const condText = signal(days[initial].cond);
	const condP = createAnimatedValue(1);
	const condY = createAnimatedValue(0);
	let condTimer = 0;

	const dayCur = signal(days[initial].day);
	const dayPrev = signal("");
	const morphP = createAnimatedValue(1);
	let morphTimer = 0;

	const origins = days.map(() => signal<number | null>(null));
	const pillX = createAnimatedValue(0);
	const tone = days.map((_, i) => createAnimatedValue(i === initial ? 1 : 0));
	let pillMounted = false;

	/** 切换一组数字：算出共同前缀，重挂数字节点以触发逐位 pop-in。 */
	const setNumber = (text: Signal<string>, gen: Signal<number>, same: Signal<number>, next: number) => {
		const before = text();
		const after = String(next);
		if (before === after) return;
		let k = 0;
		while (k < before.length && k < after.length && before[k] === after[k]) k++;
		same.set(k);
		text.set(after);
		gen.set(gen() + 1);
	};

	// 唯一的 reduce-motion 订阅：开→停在终态，关→重起全部循环。
	effect(() => {
		const off = reduceMotion();
		still = off;
		for (const l of loops) {
			if (off) l.v.set(l.rest);
			else l.play(l.v);
		}
	});

	// 选中项变化：天空 / 图标 / 数字 / 文字 / 日名 / 胶囊 / 标签色 一起过渡。
	effect(() => {
		const i = active();
		const xs = origins.map((o) => o());
		const allMeasured = xs.every((x) => x !== null);
		if (allMeasured) {
			const x = xs[i]! - xs[0]!;
			if (!pillMounted) {
				pillX.set(x);
				pillMounted = true;
			} else if (still) pillX.set(x);
			else void pillX.timing(x, { duration: WX_MOTION.tabsDur, easing: WX_MOTION.tabsEase });
		}
		if (i === current) return;
		const previous = current;
		current = i;
		const d = days[i];

		WX_SKY_ORDER.forEach((key, k) => {
			const target = d.sky === key ? 1 : 0;
			if (still) skyOpacity[k].set(target);
			else void skyOpacity[k].timing(target, { duration: WX_MOTION.skyFadeDur, easing: WX_MOTION.skyFadeEase });
		});
		WX_ICONS.forEach((key, k) => {
			const target = d.icon === key ? 1 : 0;
			if (still) iconP[k].set(target);
			else void iconP[k].timing(target, { duration: WX_MOTION.iconSwapDur, easing: WX_MOTION.iconSwapEase });
		});
		[previous, i].forEach((k) => {
			const target = k === i ? 1 : 0;
			if (still) tone[k].set(target);
			else void tone[k].timing(target, { duration: WX_MOTION.tabsDur, easing: WX_MOTION.tabsEase });
		});

		setNumber(tempText, tempGen, tempSame, d.t);
		setNumber(hiText, hiGen, hiSame, d.hi);
		setNumber(loText, loGen, loSame, d.lo);

		// 天气描述：150ms 退出 → 换字 → 150ms 进入（同一条 ease-in-out）。
		clearTimeout(condTimer);
		if (still) {
			condText.set(d.cond);
			condP.set(1);
			condY.set(0);
		} else {
			void condP.timing(0, { duration: WX_MOTION.textSwapDur, easing: WX_MOTION.textSwapEase });
			void condY.timing(-WX_MOTION.textSwapTranslateY, { duration: WX_MOTION.textSwapDur, easing: WX_MOTION.textSwapEase });
			condTimer = setTimeout(() => {
				condText.set(d.cond);
				condP.set(0);
				condY.set(WX_MOTION.textSwapTranslateY);
				void condP.timing(1, { duration: WX_MOTION.textSwapDur, easing: WX_MOTION.textSwapEase });
				void condY.timing(0, { duration: WX_MOTION.textSwapDur, easing: WX_MOTION.textSwapEase });
			}, WX_MOTION.textSwapDur);
		}

		// 日名变形：180ms 交叉淡入 + 240ms 宽度重排，280ms 后收掉旧字。
		// NSH 的 width 不能绑动画节点，用 LayoutAnimation 让宿主重排；曲线只有
		// 具名档（easeInEaseOut），时长保留。
		clearTimeout(morphTimer);
		if (still) {
			dayPrev.set("");
			dayCur.set(d.day);
			morphP.set(1);
		} else {
			LayoutAnimation.configureNext({ duration: WX_MOTION.textMorphResizeDur, update: { type: "easeInEaseOut" } });
			dayPrev.set(dayCur());
			dayCur.set(d.day);
			morphP.set(0);
			void morphP.timing(1, { duration: WX_MOTION.textMorphDur, easing: WX_MOTION.textMorphEase });
			morphTimer = setTimeout(() => dayPrev.set(""), Math.max(WX_MOTION.textMorphDur, WX_MOTION.textMorphResizeDur) + 40);
		}
	});

	effect(() => () => {
		clearTimeout(condTimer);
		clearTimeout(morphTimer);
	});

	const select = (i: number) => {
		if (i === active()) return;
		active.set(i);
		props.onSelect?.(i);
	};

	// -- 天空层 --
	const skyLayer = (key: WxSky, k: number) => {
		const cfg = WX_SKY[key];
		return (
			<View style={{ ...WX_SKY_LAYER, backgroundImage: cfg.gradient, opacity: skyOpacity[k] }}>
				{cfg.blobs.map((name) => {
					const b = blobs[name];
					const idx = blobNames.indexOf(name);
					return (
						<View
							style={{
								position: "absolute",
								width: b.size[0],
								height: b.size[1],
								borderRadius: 9999,
								backgroundImage: b.gradient,
								...b.pos,
								transform: blobTransform(drift[idx]),
							}}
						/>
					);
				})}
				<If when={!still}>
					<View style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }}>
						{(key === "rain" || key === "storm") &&
							Array.from({ length: key === "rain" ? 14 : 20 }, (_, i) => rainStreak(i))}
						{key === "storm" && (
							<View
								style={{
									position: "absolute",
									left: 0, right: 0, top: 0, bottom: 0,
									backgroundImage: "radial-gradient(ellipse at 70% 0%, rgba(255,255,255,0.5), rgba(255,255,255,0) 70%)",
									opacity: flash,
								}}
							/>
						)}
					</View>
				</If>
			</View>
		);
	};

	// -- 大图标：清晰层 + 模糊层交叉淡入，scale .25 → 1 --
	const iconGlyph = (key: WxIcon, color: string) => (
		<Icons name={(key === "bolt" ? "zap" : key === "rain" ? "cloud" : key) as IconsName} size={48} color={color} weight={2.1} />
	);
	const iconLayer = (key: WxIcon, k: number) => {
		const p = iconP[k];
		const color = key === "sun" || key === "bolt" ? WX.sun : WX.fg;
		const idle: ViewStyle =
			key === "sun" ? { rotate: spin }
				: key === "bolt" ? { opacity: flickerOpacity, transform: [{ scale: flickerScale }] }
					: { transform: [{ translateY: float }] };
		const glyph = (blurred: boolean) => (
			<View
				style={{
					width: 48, height: 48, alignItems: "center", justifyContent: "center",
					...(blurred ? { filter: `blur(${WX_MOTION.iconSwapBlur}px)` } : {}),
				}}
			>
				<View style={{ width: 48, height: 48, alignItems: "center", justifyContent: "center", ...idle }}>
					{iconGlyph(key, color)}
					<If when={key === "rain"}>
						<View style={{ position: "absolute", left: 12, top: 46, width: 24, flexDirection: "row", justifyContent: "space-between" }}>
							{[0, 1, 2].map((i) => (
								<View
									style={{
										width: 2.5, height: 7, borderRadius: 2, backgroundColor: WX.fg,
										opacity: still ? 1 : dropOpacity(i),
										transform: [{ translateY: still ? 0 : dropP(i).mul(12).sub(2) }],
									}}
								/>
							))}
						</View>
					</If>
				</View>
			</View>
		);
		return (
			<View
				style={{
					position: "absolute", left: 0, right: 0, top: 0, bottom: 0,
					alignItems: "center", justifyContent: "center",
					opacity: p,
					transform: [{ scale: p.mul(1 - WX_MOTION.iconSwapStartScale).add(WX_MOTION.iconSwapStartScale) }],
				}}
			>
				{glyph(false)}
				<If when={!still}>
					<View accessibilityElementsHidden style={{ position: "absolute", opacity: p.sub(1).mul(-1) }}>{glyph(true)}</View>
				</If>
			</View>
		);
	};

	// -- 数字组：每位一条 pop-in，共同前缀跳过，末两位 70/140ms 错开 --
	const digitGroup = (txt: Signal<string>, gen: Signal<number>, same: Signal<number>, style: TextStyle) => (
		<Each of={[gen()]} key={(g) => g}>
			{() => {
				const str = txt();
				const off = still;
				const ps = str.split("").map((_, i) => {
					const p = createAnimatedValue(off || i < same() ? 1 : 0);
					if (!off && i >= same()) {
						const delay = i === str.length - 2 ? WX_MOTION.digitStagger
							: i === str.length - 1 ? WX_MOTION.digitStagger * 2 : 0;
						void p.keyframes([{ offset: 0, value: 0 }, { offset: 1, value: 1 }], {
							duration: WX_MOTION.digitDur,
							delay,
							easing: WX_MOTION.digitEase,
						});
					}
					return p;
				});
				const row = (blurred: boolean) => (
					<View style={{ flexDirection: "row" }}>
						{str.split("").map((ch, i) => (
							<Text
								style={{
									...style,
									opacity: blurred ? ps[i].sub(1).mul(-1) : ps[i],
									transform: [
										{ translateX: ps[i].sub(1).mul(-WX_MOTION.digitDistance * WX_MOTION.digitDirX) },
										{ translateY: ps[i].sub(1).mul(-WX_MOTION.digitDistance * WX_MOTION.digitDirY) },
									],
									...(blurred ? { filter: `blur(${WX_MOTION.digitBlur}px)` } : {}),
								}}
							>
								{ch}
							</Text>
						))}
					</View>
				);
				return (
					<View style={{ position: "relative" }}>
						{row(false)}
						<If when={!off}>
							<View accessibilityElementsHidden style={{ position: "absolute", left: 0, top: 0 }}>{row(true)}</View>
						</If>
					</View>
				);
			}}
		</Each>
	);

	// -- 天气描述：退出 / 进入各 150ms --
	const condition = (
		<View style={{ position: "relative", height: 20 }}>
			<View style={{ position: "absolute", left: 0, top: 0 }}>
				<WxBlurText value={condText} p={condP} blurred={false} style={WX_COND} transform={[{ translateY: condY }]} />
			</View>
			<If when={!still}>
				<View style={{ position: "absolute", left: 0, top: 0 }}>
					<WxBlurText value={condText} p={condP} blurred style={WX_COND} transform={[{ translateY: condY }]} />
				</View>
			</If>
		</View>
	);

	// -- 日名：旧字 / 新字交叉淡入（新字由模糊变清晰），宽度 240ms 重排 --
	const dayName = (
		<View style={{ position: "relative", height: 16, alignSelf: "flex-start" }}>
			{/* 在流里的是当前日名：它撑开容器宽度，LayoutAnimation 才能补间重排。 */}
			<Text style={{ ...WX_DAY, opacity: morphP }}>{dayCur()}</Text>
			<If when={!still}>
				<View accessibilityElementsHidden style={{ position: "absolute", left: 0, top: 0, opacity: morphP.sub(1).mul(-1) }}>
					<Text style={{ ...WX_DAY, filter: `blur(${WX_MOTION.textMorphBlur}px)` }}>{dayCur()}</Text>
				</View>
			</If>
			<View accessibilityElementsHidden style={{ position: "absolute", left: 0, top: 0, opacity: morphP.sub(1).mul(-1) }}>
				<Text style={{ ...WX_DAY, ...(still ? {} : { filter: `blur(${WX_MOTION.textMorphBlur}px)` }) }}>{dayPrev()}</Text>
			</View>
		</View>
	);

	// -- 标签胶囊与按钮 --
	const tabIcon = (d: WeatherDay, i: number) => {
		const name = (d.icon === "bolt" ? "zap" : d.icon === "rain" ? "cloud" : d.icon) as IconsName;
		// Icons 的 color 是静态字符串，两个字形交叉淡入等价于 CSS 的 color 过渡。
		return (
			<View style={{ width: 16, height: 16 }}>
				<View style={{ position: "absolute", left: 0, top: 0, opacity: tone[i].sub(1).mul(-1) }}>
					<Icons name={name} size={16} weight={2.25} color={WX.tabMuted} />
				</View>
				<View style={{ position: "absolute", left: 0, top: 0, opacity: tone[i] }}>
					<Icons name={name} size={16} weight={2.25} color={WX.tabActive} />
				</View>
			</View>
		);
	};
	// 胶囊挂在首个标签内（inset 0 + translateX，同 kit Tabs），与标签同一原点。
	// 挂在标签条上会差一个内边距：absolute 的 left 从 padding 盒算起，标签却从内容盒开始。
	const pill = (
		<View
			style={{
				position: "absolute",
				left: 0,
				right: 0,
				top: 0,
				bottom: 0,
				borderRadius: 12,
				backgroundColor: WX.tabPill,
				transform: [{ translateX: pillX }],
				pointerEvents: "none",
			}}
		/>
	);
	const tab = (d: WeatherDay, i: number) => (
		<View
			style={{ flex: 1, position: "relative" }}
			onLayout={({ bounds }) => {
				if (origins[i]() !== bounds.origin.x) origins[i].set(bounds.origin.x);
			}}
			onMouseEnter={() => {
				if (active() !== i && !still) void tone[i].timing(1, { duration: WX_MOTION.tabsDur, easing: WX_MOTION.tabsEase });
			}}
			onMouseLeave={() => {
				if (active() !== i && !still) void tone[i].timing(0, { duration: WX_MOTION.tabsDur, easing: WX_MOTION.tabsEase });
			}}
		>
			{i === 0 && pill}
			<Button
				onPress={() => select(i)}
				accessibilityLabel={`${d.day}，${d.cond}`}
				role="tab"
				selected={active() === i}
				focusStyle={{ boxShadow: WX.focus }}
				activeStyle={still ? {} : { transform: [{ scale: WX_MOTION.pressScale }] }}
				style={{
					height: 48,
					alignItems: "center",
					justifyContent: "center",
					gap: 2,
					borderRadius: 12,
					transitionProperty: "colors, transform",
					transitionDuration: WX_MOTION.pressDur,
					transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
				}}
			>
				{tabIcon(d, i)}
				<Text style={{ ...WX_TAB_LABEL, color: tone[i].interpolate({ inputRange: [0, 1], outputRange: [WX.tabMuted, WX.tabActive] }) }}>
					{d.tab}
				</Text>
			</Button>
		</View>
	);

	const summaryBody = (
		<View style={{ paddingHorizontal: medium ? 22 : 20, paddingTop: medium ? 20 : 18, paddingBottom: medium ? 20 : tabbed ? 0 : 18, flex: medium ? undefined : 1, width: medium ? 248 : undefined, flexShrink: 0, justifyContent: "space-between" }} role="group" accessibilityLabel={`${props.place} 天气预报`}>
			<View>
				<Text style={WX_PLACE}>{props.place}</Text>
				<View style={{ height: 16 }}>{dayName}</View>
				<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, marginTop: medium ? 12 : 6 }}>
					<View style={{ flex: 1, flexDirection: "row", alignItems: "baseline" }}>
						{digitGroup(tempText, tempGen, tempSame, { ...WX_TEMP, fontSize: medium ? 60 : 52, lineHeight: medium ? 68 : 60 })}
						<Text style={{ ...WX_TEMP, fontSize: medium ? 60 : 52, lineHeight: medium ? 68 : 60 }}>°</Text>
					</View>
					<View style={{ width: medium ? 64 : 54, height: medium ? 64 : 54, flex: "none" }}>
						{WX_ICONS.map((key, k) => iconLayer(key, k))}
					</View>
				</View>
			</View>
			<View style={{ gap: 2 }}>
				{condition}
				<View style={{ flexDirection: "row", alignItems: "baseline", gap: 2 }}>
					<Text style={WX_HL}>H:</Text>
					{digitGroup(hiText, hiGen, hiSame, WX_HL)}
					<Text style={WX_HL}>° L:</Text>
					{digitGroup(loText, loGen, loSame, WX_HL)}
					<Text style={WX_HL}>°</Text>
				</View>
				<If when={precipLine() !== null}>
					<Text style={{ ...WX_HL, marginTop: 1, numberOfLines: 1 }}>{precipLine()}</Text>
				</If>
				<If when={currentLine() !== null}>
					<Text style={{ ...WX_HL, marginTop: 1, numberOfLines: 1 }}>{currentLine()}</Text>
				</If>
			</View>
		</View>
	);

	return (
		<View
			testID={props.testID ?? "weather-card"}
			style={{
				...WX_CARD,
				...widgetFrameStyle(props.size, props.width),
				flexDirection: medium ? "row" : "column",
				justifyContent: medium ? undefined : "space-between",
			}}
		>
			<View style={WX_BG} accessibilityElementsHidden>
				{WX_SKY_ORDER.map((key, k) => skyLayer(key, k))}
			</View>

			{summaryBody}

			<If
				when={medium}
				else={
					tabbed ? (
						<View style={{ ...WX_TABS, marginTop: 10 }} role="tablist">
							{days.map((d, i) => tab(d, i))}
						</View>
					) : <View />
				}
			>
				<View style={{ width: 1, marginVertical: 16, backgroundColor: alpha(WX_STAGE.onAccent, 0.16) }} />
				<View style={{ flex: 1, minWidth: 0, paddingHorizontal: 16, paddingVertical: 14, justifyContent: "center" }}>
					<View style={{ gap: 4 }}>
						{days.map((d, i) => {
							const selected = () => active() === i;
							const iconName = (d.icon === "bolt" ? "zap" : d.icon === "rain" ? "cloud" : d.icon) as IconsName;
							const probText =
								typeof d.precip_prob === "number" && Number.isFinite(d.precip_prob)
									? `${Math.round(d.precip_prob)}%`
									: null;
							return (
								<Button
									onPress={() => select(i)}
									accessibilityLabel={`${d.day} ${d.cond} ${d.lo}° 到 ${d.hi}°${probText ? `，降水概率 ${probText}` : ""}`}
									style={{
										flexDirection: "row",
										alignItems: "center",
										gap: 8,
										paddingHorizontal: 10,
										paddingVertical: 5,
										borderRadius: 10,
										backgroundColor: selected() ? WX.tabPill : alpha(WX_STAGE.fg, 0.1),
									}}
								>
									<Text style={{ width: 34, fontSize: 12, lineHeight: 16, fontWeight: selected() ? "700" : "500", color: WX.fg }}>
										{d.tab}
									</Text>
									<Icons name={iconName} size={14} color={d.icon === "sun" || d.icon === "bolt" ? WX.sun : WX.fg} />
									<Text style={{ flex: 1, minWidth: 0, fontSize: 12, lineHeight: 16, color: WX.muted, numberOfLines: 1 }}>
										{d.cond}
									</Text>
									<If when={probText !== null}>
										<Text style={{ width: 32, textAlign: "right", fontSize: 11, lineHeight: 16, color: alpha(WX_STAGE.onAccent, 0.72), fontVariant: ["tabular-nums"] }}>
											{probText}
										</Text>
									</If>
									<Text style={{ fontSize: 12, lineHeight: 16, fontWeight: "600", color: WX.fg, fontVariant: ["tabular-nums"] }}>
										{`${Math.round(d.lo)}° / ${Math.round(d.hi)}°`}
									</Text>
								</Button>
							);
						})}
					</View>
				</View>
			</If>
		</View>
	);
}
