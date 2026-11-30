// WeatherCard —— 天气卡：WGSL GPU 天空着色器 + SoftIcon 软糖风天气图标 + 统一 AnimatedNumber + 内置 Tabs。
//
// 视觉与动效设计：
// 1. 背景：GPU 可用时由单层原生 `<Shader>`（WGSL）实时渲染晴 / 多云 / 雨 / 雷阵雨四态大气光场、
//    体积云层、斜落雨丝与雷暴闪光，切换预报日时通过四个原生 `AnimatedValue` 权重平滑混合；
//    无 GPU（headless 测试等）自动降级为多层渐变兜底，`reduceMotion()` 开启时暂停着色器时钟。
// 2. 图标：全部采用 Pally 统一 `SoftIcon`（weather-sun / weather-cloud / weather-rain / weather-storm），
//    主图标放大并带柔光光晕与轻微呼吸悬浮，大卡 7 日列表行同步使用 SoftIcon。
// 3. 数字与对齐：主温度、高低温、实况指标全部接入通用 `AnimatedNumber` 组件（`tabular-nums` + 统一行高 +
//    同轴居中对齐），彻底消除前缀/数字/单位错位。
// 4. 分段切换：小卡多日态直接复用套件内置 `Tabs`（`kit-navigation.tsx`），保持全站交互与圆角胶囊风格一致。

import {
	LayoutAnimation,
	Shader,
	Text,
	View,
	createAnimatedValue,
	effect,
	reduceMotion,
	signal,
	type AnimatedNode,
	type AnimatedValue,
	type JSX,
	type TextStyle,
	type ViewStyle,
} from "nsgo";
import { shadersAvailable } from "../../../../stubs/nsgo-compat";
import { Button } from "nsgo/base";
import { Icons } from "../Icons";
import { T } from "./kit";
import { AnimatedNumber } from "./kit-animated-number";
import { Tabs } from "./kit-navigation";
import { SoftIcon, type SoftIconName } from "./kit-soft-icons";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

// ---------------------------------------------------------------------------
// 动效常量
// ---------------------------------------------------------------------------

type WxBezier = [number, number, number, number];

export const WX_EASE = {
	smoothOut: [0.22, 1, 0.36, 1] as WxBezier,
	easeInOut: [0.42, 0, 0.58, 1] as WxBezier,
	easeOut: [0, 0, 0.58, 1] as WxBezier,
	easeIn: [0.42, 0, 1, 1] as WxBezier,
	digit: [0.34, 1.45, 0.64, 1] as WxBezier,
} as const;

export const WX_MOTION = {
	tabsDur: 250,
	tabsEase: WX_EASE.smoothOut,
	iconSwapDur: 260,
	iconSwapEase: WX_EASE.smoothOut,
	iconSwapStartScale: 0.55,
	textSwapDur: 150,
	textSwapTranslateY: 4,
	textSwapBlur: 2,
	textSwapEase: WX_EASE.easeInOut,
	textMorphDur: 180,
	textMorphResizeDur: 240,
	textMorphBlur: 2,
	textMorphEase: WX_EASE.smoothOut,
	skyFadeDur: 680,
	skyFadeEase: WX_EASE.easeInOut,
	floatDur: 4200,
	floatDistance: 2.5,
	swayDur: 7200,
	pressScale: 0.99,
	pressDur: 150,
	pressEase: WX_EASE.smoothOut,
} as const;

// ---------------------------------------------------------------------------
// 主题与色彩映射
// ---------------------------------------------------------------------------

export const WX_STAGE = {
	bg: T.background,
	fg: T.foreground,
	muted: T.muted,
	border: T.border,
	surface: T.surface,
	accent: T.accent,
	onAccent: T.accentFg,
} as const;

function alpha(hex: string, a: number): string {
	const h = hex.replace("#", "");
	const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h.slice(0, 6);
	const n = parseInt(full, 16) || 0;
	return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

const WX_INK_DARK = "#0b111d";

const WX = {
	fg: WX_STAGE.onAccent,
	muted: alpha(WX_STAGE.onAccent, 0.8),
	subtle: alpha(WX_STAGE.onAccent, 0.66),
	rainAccent: "#B6E4FF",
	tabBar: alpha(WX_INK_DARK, 0.24),
	tabPill: alpha(WX_STAGE.onAccent, 0.24),
	glass: alpha(WX_INK_DARK, 0.18),
	glassBorder: alpha(WX_STAGE.onAccent, 0.15),
	rowHover: alpha(WX_STAGE.onAccent, 0.1),
	rowSelected: alpha(WX_STAGE.onAccent, 0.22),
	rowSelectedShadow: `inset 0 1px 0 0 ${alpha(WX_STAGE.onAccent, 0.24)}, inset 0 0 0 1px ${alpha(WX_STAGE.onAccent, 0.16)}`,
	divider: alpha(WX_STAGE.onAccent, 0.16),
	barTrack: alpha(WX_INK_DARK, 0.26),
	shadow: `0 0 0 1px ${alpha(WX_INK_DARK, 0.08)}, 0 14px 36px -8px ${alpha(WX_INK_DARK, 0.22)}, 0 2px 6px 0 ${alpha(WX_INK_DARK, 0.08)}, inset 0 1px 0 0 ${alpha(WX_STAGE.onAccent, 0.26)}, inset 0 0 0 1px ${alpha(WX_STAGE.onAccent, 0.09)}`,
	focus: `0 0 0 2px ${WX_STAGE.accent}`,
} as const;

/** 无 GPU 兜底时的四片天空渐变（与 WGSL 主色盘保持一致）。 */
export const WX_SKY = {
	clear: { gradient: "linear-gradient(180deg, #165CC4 0%, #297CE0 54%, #499CF0 100%)" },
	cloudy: { gradient: "linear-gradient(180deg, #435B74 0%, #5D7791 56%, #7C95AC 100%)" },
	rain: { gradient: "linear-gradient(180deg, #2A3C4F 0%, #3E5369 56%, #536B82 100%)" },
	storm: { gradient: "linear-gradient(180deg, #1B2332 0%, #2C374A 56%, #414E62 100%)" },
} as const;

export type WxSky = keyof typeof WX_SKY;
export type WxIcon = "sun" | "cloud" | "rain" | "bolt";

const WX_SOFT_ICON: Record<WxIcon, SoftIconName> = {
	sun: "weather-sun",
	cloud: "weather-cloud",
	rain: "weather-rain",
	bolt: "weather-storm",
};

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

/** 实况（与 `WeatherDay` 同源围栏的 `current`；拿不到的数值是 null，不补数）。 */
export interface WeatherCurrent {
	temp: number | null;
	feels_like: number | null;
	humidity: number | null;
	wind_kph: number | null;
	/** WMO 天气代码。 */
	code: number | null;
	text: string;
}

const WX_SKY_ORDER: WxSky[] = ["clear", "cloudy", "rain", "storm"];
const WX_ICONS: WxIcon[] = ["sun", "cloud", "rain", "bolt"];

// ---------------------------------------------------------------------------
// WGSL GPU 天空着色器：大气散射 + 体积云层 + 斜落雨丝 + 远雷微光
// ---------------------------------------------------------------------------

const WEATHER_SKY_WGSL = /* wgsl */ `
struct Uniforms {
  clearW: f32,
  cloudyW: f32,
  rainW: f32,
  stormW: f32,
};

fn hash21(p: vec2f) -> f32 {
  let q = fract(p * vec2f(127.1, 311.7));
  let r = q + dot(q, q + 34.53);
  return fract(r.x * r.y);
}

fn vnoise(p: vec2f) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  let a = hash21(i + vec2f(0.0, 0.0));
  let b = hash21(i + vec2f(1.0, 0.0));
  let c = hash21(i + vec2f(0.0, 1.0));
  let d = hash21(i + vec2f(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

fn fbm(p_in: vec2f) -> f32 {
  var p = p_in;
  var v = 0.0;
  var amp = 0.54;
  for (var i = 0; i < 3; i = i + 1) {
    v = v + amp * vnoise(p);
    p = p * 2.03 + vec2f(11.3, 19.7);
    amp = amp * 0.48;
  }
  return v;
}

fn rainLayer(uv: vec2f, aspect: f32, t: f32, cols: f32, speed: f32, seed: f32) -> f32 {
  let p = vec2f(uv.x * aspect + uv.y * 0.16, uv.y);
  let gx = p.x * cols + seed * 7.3;
  let col = floor(gx);
  let fx = fract(gx) - 0.5;
  let rnd = hash21(vec2f(col, seed));
  let gy = p.y * (cols * 0.22) - t * (speed + rnd * 1.4) + rnd * 17.0;
  let row = floor(gy);
  let fy = fract(gy);
  let active = step(0.42, hash21(vec2f(col, row + seed * 3.1)));
  let width = 1.0 - smoothstep(0.015, 0.065, abs(fx - (rnd - 0.5) * 0.35));
  let lengthMask = smoothstep(0.05, 0.35, fy) * (1.0 - smoothstep(0.75, 1.0, fy));
  return active * width * lengthMask * (0.45 + 0.55 * rnd);
}

fn shade(uv: vec2f) -> vec4f {
  let t = nsh.time;
  let size = max(nsh.size, vec2f(300.0, 300.0));
  let aspect = size.x / size.y;
  let y = clamp(uv.y, 0.0, 1.0);

  let wClear = max(uniforms.clearW, 0.0);
  let wCloudy = max(uniforms.cloudyW, 0.0);
  let wRain = max(uniforms.rainW, 0.0);
  let wStorm = max(uniforms.stormW, 0.0);
  let wSum = max(wClear + wCloudy + wRain + wStorm, 0.0001);

  // 1. 晴天：钴蓝天顶 → 澄澈天蓝 + 右上暖金太阳大气散射 + 极轻高空卷云
  let clearTop = vec3f(0.085, 0.355, 0.785);
  let clearMid = vec3f(0.165, 0.500, 0.885);
  let clearBot = vec3f(0.325, 0.655, 0.955);
  var colClear = mix(clearTop, clearMid, smoothstep(0.0, 0.55, y));
  colClear = mix(colClear, clearBot, smoothstep(0.45, 1.0, y));
  let sunCenter = vec2f(0.82 * aspect, 0.20);
  let sunPos = vec2f(uv.x * aspect, uv.y);
  let sunDist = length(sunPos - sunCenter);
  let sunBreath = 0.94 + 0.06 * sin(t * 0.55);
  let sunHalo = exp(-sunDist * sunDist * 2.4) * 0.42 * sunBreath;
  let sunWarm = exp(-sunDist * sunDist * 0.65) * 0.22;
  let cirrus = fbm(vec2f(uv.x * aspect * 2.2 - t * 0.03, uv.y * 3.4 + 1.2));
  colClear = colClear + vec3f(1.0, 0.87, 0.58) * sunHalo + vec3f(0.60, 0.84, 1.0) * sunWarm;
  colClear = mix(colClear, vec3f(0.84, 0.93, 1.0), smoothstep(0.58, 0.88, cirrus) * 0.14 * (1.0 - y * 0.5));

  // 2. 多云：雅致蓝灰天幕 + 双层缓慢流动的柔和体积云
  let cloudyTop = vec3f(0.245, 0.350, 0.465);
  let cloudyBot = vec3f(0.485, 0.590, 0.690);
  var colCloudy = mix(cloudyTop, cloudyBot, smoothstep(0.0, 1.0, y));
  let cl1 = fbm(vec2f(uv.x * aspect * 1.9 - t * 0.045, uv.y * 2.5 + 0.4));
  let cl2 = fbm(vec2f(uv.x * aspect * 3.2 - t * 0.075 + 4.1, uv.y * 3.8 - 0.8));
  let cloudMask = smoothstep(0.36, 0.78, cl1 * 0.65 + cl2 * 0.35);
  let cloudLight = mix(vec3f(0.62, 0.71, 0.80), vec3f(0.92, 0.96, 1.0), smoothstep(0.2, 0.85, cl2));
  colCloudy = mix(colCloudy, cloudLight, cloudMask * 0.26);

  // 3. 雨天：冷峻深海蓝灰 + 低垂雨云 + 双层斜落细雨丝
  let rainTop = vec3f(0.155, 0.235, 0.330);
  let rainBot = vec3f(0.305, 0.405, 0.505);
  var colRain = mix(rainTop, rainBot, smoothstep(0.0, 1.0, y));
  let rainCloud = fbm(vec2f(uv.x * aspect * 2.3 - t * 0.06, uv.y * 2.8 + 2.1));
  colRain = mix(colRain, vec3f(0.44, 0.56, 0.68), smoothstep(0.42, 0.82, rainCloud) * 0.20);
  let r1 = rainLayer(uv, aspect, t, 22.0, 2.2, 1.0);
  let r2 = rainLayer(uv, aspect, t, 34.0, 3.1, 2.7);
  let rainStreaks = clamp(r1 * 0.28 + r2 * 0.16, 0.0, 0.42);
  colRain = colRain + vec3f(0.76, 0.89, 1.0) * rainStreaks;

  // 4. 雷阵雨：深邃靛青雷暴云 + 密集雨幕 + 周期性云后闪电辉光
  let stormTop = vec3f(0.095, 0.125, 0.190);
  let stormBot = vec3f(0.225, 0.275, 0.365);
  var colStorm = mix(stormTop, stormBot, smoothstep(0.0, 1.0, y));
  let stCloud = fbm(vec2f(uv.x * aspect * 2.5 - t * 0.08, uv.y * 2.6 + 5.3));
  colStorm = mix(colStorm, vec3f(0.34, 0.40, 0.52), smoothstep(0.38, 0.80, stCloud) * 0.24);
  let sr1 = rainLayer(uv, aspect, t, 26.0, 2.9, 4.2);
  let sr2 = rainLayer(uv, aspect, t, 40.0, 3.8, 7.9);
  colStorm = colStorm + vec3f(0.70, 0.82, 0.98) * clamp(sr1 * 0.30 + sr2 * 0.18, 0.0, 0.45);
  // 周期 6.8s 的双峰远雷闪光（柔和扩散在右上方云层后）
  let cycle = fract(t / 6.8);
  let pulse1 = exp(-pow((cycle - 0.84) / 0.014, 2.0));
  let pulse2 = exp(-pow((cycle - 0.885) / 0.020, 2.0)) * 0.72;
  let flashEnv = clamp(pulse1 + pulse2, 0.0, 1.0);
  let boltPos = vec2f(0.72 * aspect, 0.14);
  let boltGlow = exp(-pow(length(sunPos - boltPos) * 1.45, 2.0)) * (0.55 + 0.45 * stCloud);
  colStorm = colStorm + vec3f(0.80, 0.88, 1.0) * (flashEnv * boltGlow * 0.58);

  // 按四态动画权重混合
  var rgb = (colClear * wClear + colCloudy * wCloudy + colRain * wRain + colStorm * wStorm) / wSum;

  // 顶部柔光边缘 + 底部轻对比幕，确保前景白字与控件清晰锐利
  let topSheen = exp(-y * 8.5) * 0.055;
  let botScrim = smoothstep(0.56, 1.0, y) * 0.16;
  rgb = rgb + vec3f(1.0, 1.0, 1.0) * topSheen;
  rgb = mix(rgb, vec3f(0.04, 0.07, 0.12), botScrim);

  // 微量抖动消除 8-bit 渐变断层
  let dither = (hash21(uv * size) - 0.5) * (1.8 / 255.0);
  rgb = clamp(rgb + vec3f(dither, dither, dither), vec3f(0.0, 0.0, 0.0), vec3f(1.0, 1.0, 1.0));
  return vec4f(rgb, 1.0);
}
`;

// ---------------------------------------------------------------------------
// 样式：放大关键要素 + 统一对齐
// ---------------------------------------------------------------------------

const WX_CARD: ViewStyle = {
	position: "relative",
	width: 300,
	maxWidth: "100%",
	borderRadius: 24,
	overflow: "hidden",
	backgroundColor: "#165CC4",
	boxShadow: WX.shadow,
};

const WX_BG: ViewStyle = { position: "absolute", left: 0, right: 0, top: 0, bottom: 0 };
const WX_SKY_LAYER: ViewStyle = { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, overflow: "hidden" };
const WX_SCRIM: ViewStyle = {
	position: "absolute",
	left: 0,
	right: 0,
	top: 0,
	bottom: 0,
	backgroundImage: "linear-gradient(180deg, rgba(11,17,29,0) 56%, rgba(11,17,29,0.16) 100%)",
	pointerEvents: "none",
};

const WX_DAY: TextStyle = { fontSize: 13, lineHeight: 17, fontWeight: "500", color: WX.muted, numberOfLines: 1 };
const WX_COND: TextStyle = { fontSize: 15, lineHeight: 20, fontWeight: "600", color: WX.fg };
const WX_HL: TextStyle = { fontSize: 13.5, lineHeight: 18, fontWeight: "600", color: WX.muted, fontVariant: ["tabular-nums"] };

/** 温度区间条颜色：冷蓝 / 经典温感 / 暖橙。 */
function thermalGradient(lo: number, hi: number): string {
	if (hi <= 10) return "linear-gradient(90deg, #5AC8FA 0%, #99E6FF 100%)";
	if (lo >= 22) return "linear-gradient(90deg, #FFD60A 0%, #FF9500 100%)";
	return "linear-gradient(90deg, #64D2FF 0%, #FFD60A 60%, #FF9F0A 100%)";
}

interface WxLoop {
	v: AnimatedValue;
	rest: number;
	play: (v: AnimatedValue) => void;
}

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
	/** 实况（给了且有一项可显示就在卡片底部渲染磨砂实况区）。 */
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
	if (allDays.length === 0) {
		return (
			<View
				testID={props.testID}
				style={{
					...WX_CARD,
					...widgetFrameStyle(props.size, props.width),
					backgroundColor: T.surface,
					borderWidth: 1,
					borderColor: T.border,
					paddingHorizontal: 18,
					paddingVertical: 18,
					alignItems: "center",
					justifyContent: "center",
					gap: 10,
				}}
			>
				<SoftIcon name="weather-cloud" size={40} />
				<Text style={{ fontSize: 13.5, lineHeight: 18, color: T.muted, textAlign: "center" }}>
					{`${props.place}暂无预报`}
				</Text>
			</View>
		);
	}

	const compactCount =
		typeof props.compactDays === "number" && Number.isFinite(props.compactDays) && props.compactDays >= 1
			? Math.min(allDays.length, Math.round(props.compactDays))
			: Math.min(allDays.length, 5);
	const days = medium ? allDays : allDays.slice(0, compactCount);
	const tabbed = days.length > 1;

	const weekMin = Math.min(...days.map((d) => d.lo));
	const weekMax = Math.max(...days.map((d) => d.hi));
	const weekSpan = Math.max(1, weekMax - weekMin);
	const BAR_W = 60;

	const initial = Math.min(Math.max(props.initial ?? 0, 0), days.length - 1);
	const active = signal(initial);
	let current = initial;
	let still = reduceMotion();

	const formatMm = (mm: number): string => `${Math.round(mm * 10) / 10}`;

	const activePrecipBadge = (): string | null => {
		const d = days[active()];
		if (!d) return null;
		const hasProb = typeof d.precip_prob === "number" && Number.isFinite(d.precip_prob) && d.precip_prob > 0;
		const hasMm = typeof d.precip_mm === "number" && Number.isFinite(d.precip_mm) && d.precip_mm > 0;
		if (!hasProb && !hasMm) return null;
		if (hasProb && hasMm) return `${Math.round(d.precip_prob!)}% · ${formatMm(d.precip_mm!)}mm`;
		if (hasProb) return `降水 ${Math.round(d.precip_prob!)}%`;
		return `${formatMm(d.precip_mm!)}mm`;
	};

	interface MetricEntry {
		label: string;
		value: number;
		suffix: string;
		shortPrefix: string;
		rain?: boolean;
	}

	const metricItems = (): MetricEntry[] => {
		const items: MetricEntry[] = [];
		const cur = props.current;
		const d = days[active()];
		const hasProb = d && typeof d.precip_prob === "number" && Number.isFinite(d.precip_prob);
		const hasMm = d && typeof d.precip_mm === "number" && Number.isFinite(d.precip_mm) && d.precip_mm > 0;
		const rainyDay = !!(hasProb && d.precip_prob! > 0);

		if (cur?.feels_like !== null && cur?.feels_like !== undefined) {
			items.push({ label: "体感", value: Math.round(cur.feels_like), suffix: "°", shortPrefix: "体感 " });
		}
		if (cur?.humidity !== null && cur?.humidity !== undefined) {
			items.push({ label: "湿度", value: Math.round(cur.humidity), suffix: "%", shortPrefix: "湿度 " });
		}
		if (rainyDay) {
			items.push({
				label: "降水",
				value: Math.round(d.precip_prob!),
				suffix: "%",
				shortPrefix: "降水 ",
				rain: true,
			});
		} else if (cur?.wind_kph !== null && cur?.wind_kph !== undefined) {
			items.push({ label: "风速", value: Math.round(cur.wind_kph), suffix: "km/h", shortPrefix: "风 " });
		} else if (hasProb) {
			items.push({ label: "降水", value: Math.round(d.precip_prob!), suffix: "%", shortPrefix: "降水 " });
		}
		if (items.length < 3 && rainyDay && cur?.wind_kph !== null && cur?.wind_kph !== undefined) {
			items.push({ label: "风速", value: Math.round(cur.wind_kph), suffix: "km/h", shortPrefix: "风 " });
		}
		if (items.length < 3 && hasMm && !items.some((x) => x.label === "降水量")) {
			items.push({
				label: "降水量",
				value: Math.round(d!.precip_mm! * 10) / 10,
				suffix: "mm",
				shortPrefix: "降水量 ",
				rain: true,
			});
		}
		return items.slice(0, 3);
	};

	// -- 持续待机循环（柔和悬浮 / 太阳轻微摇曳） --
	const loops: WxLoop[] = [];
	const loop = (from: number, rest: number, play: (v: AnimatedValue) => void): AnimatedValue => {
		const v = createAnimatedValue(still ? rest : from);
		loops.push({ v, rest, play });
		return v;
	};
	const floatY = loop(-WX_MOTION.floatDistance, 0, (v) => {
		void v.keyframes([-WX_MOTION.floatDistance, WX_MOTION.floatDistance], {
			duration: WX_MOTION.floatDur,
			iterations: "infinite",
			direction: "alternate",
			easing: WX_EASE.easeInOut,
		});
	});
	const sunSway = loop(-3, 0, (v) => {
		void v.keyframes([-3, 3], {
			duration: WX_MOTION.swayDur,
			iterations: "infinite",
			direction: "alternate",
			easing: WX_EASE.easeInOut,
		});
	});

	// -- 四态天空权重（直接驱动 WGSL Shader uniforms，或降级渐变不透明度） --
	const skyWeights = WX_SKY_ORDER.map((key) => createAnimatedValue(days[initial].sky === key ? 1 : 0));
	const iconP = WX_ICONS.map((key) => createAnimatedValue(days[initial].icon === key ? 1 : 0));

	const condText = signal(days[initial].cond);
	const condP = createAnimatedValue(1);
	const condY = createAnimatedValue(0);
	let condTimer = 0;

	const dayCur = signal(days[initial].day);
	const dayPrev = signal("");
	const morphP = createAnimatedValue(1);
	let morphTimer = 0;

	effect(() => {
		const off = reduceMotion();
		still = off;
		for (const l of loops) {
			if (off) l.v.set(l.rest);
			else l.play(l.v);
		}
	});

	effect(() => {
		const i = active();
		if (i === current) return;
		current = i;
		const d = days[i];

		WX_SKY_ORDER.forEach((key, k) => {
			const target = d.sky === key ? 1 : 0;
			if (still) skyWeights[k].set(target);
			else void skyWeights[k].timing(target, { duration: WX_MOTION.skyFadeDur, easing: WX_MOTION.skyFadeEase });
		});
		WX_ICONS.forEach((key, k) => {
			const target = d.icon === key ? 1 : 0;
			if (still) iconP[k].set(target);
			else void iconP[k].timing(target, { duration: WX_MOTION.iconSwapDur, easing: WX_MOTION.iconSwapEase });
		});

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

	// -- 天空背景：WGSL GPU Shader（优先）+ 无 GPU 渐变兜底 --
	const skyBackdrop = (
		<View style={WX_BG} accessibilityElementsHidden>
			<If
				when={shadersAvailable()}
				else={
					<View style={WX_BG}>
						{WX_SKY_ORDER.map((key, k) => (
							<View
								style={{
									...WX_SKY_LAYER,
									backgroundImage: WX_SKY[key].gradient,
									opacity: skyWeights[k],
								}}
							/>
						))}
						<View style={WX_SCRIM} />
					</View>
				}
			>
				<Shader
					source={WEATHER_SKY_WGSL}
					paused={reduceMotion()}
					uniforms={{
						clearW: skyWeights[0],
						cloudyW: skyWeights[1],
						rainW: skyWeights[2],
						stormW: skyWeights[3],
					}}
					style={{ width: "100%", height: "100%" }}
				/>
			</If>
		</View>
	);

	// -- 放大版 SoftIcon 天气主图标 --
	const heroIconSize = medium ? 78 : 70;
	const iconLayer = (key: WxIcon, k: number) => {
		const p = iconP[k];
		const idleStyle: ViewStyle =
			key === "sun"
				? ({ rotate: sunSway, transform: [{ translateY: floatY }] } as any)
				: ({ transform: [{ translateY: floatY }] } as any);
		return (
			<View
				style={{
					position: "absolute",
					left: 0,
					right: 0,
					top: 0,
					bottom: 0,
					alignItems: "center",
					justifyContent: "center",
					opacity: p,
					transform: [{ scale: p.mul(1 - WX_MOTION.iconSwapStartScale).add(WX_MOTION.iconSwapStartScale) }],
				}}
			>
				<View style={{ width: heroIconSize, height: heroIconSize, alignItems: "center", justifyContent: "center", ...idleStyle }}>
					<SoftIcon name={WX_SOFT_ICON[key]} size={heroIconSize} />
				</View>
			</View>
		);
	};

	// -- 天气描述与日名 --
	const condition = (
		<View style={{ position: "relative", height: 20, flex: 1, minWidth: 0, justifyContent: "center" }}>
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

	const dayName = (
		<View style={{ position: "relative", height: 17, alignSelf: "flex-start" }}>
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

	// -- 磨砂实况 / 降水指标区（严格等宽对齐 + 统一 AnimatedNumber） --
	const renderMetricsContent = () => {
		const items = metricItems();
		if (items.length === 0) return <View />;

		if (!medium && tabbed) {
			return (
				<View
					style={{
						flexDirection: "row",
						alignItems: "center",
						justifyContent: items.length === 1 ? "flex-start" : "space-between",
						gap: 6,
						paddingHorizontal: 11,
						height: 30,
						borderRadius: 11,
						backgroundColor: WX.glass,
						borderWidth: 1,
						borderColor: WX.glassBorder,
					}}
				>
					{items.map((item, idx) => (
						<View style={{ flexDirection: "row", alignItems: "center", gap: 6, minWidth: 0 }}>
							<If when={idx > 0}>
								<View style={{ width: 2.5, height: 2.5, borderRadius: 2, backgroundColor: WX.subtle }} />
							</If>
							<AnimatedNumber
								value={item.value}
								variant="subtle"
								prefix={item.shortPrefix}
								suffix={item.suffix}
								align="center"
								style={{
									fontSize: 11.5,
									lineHeight: 15,
									fontWeight: "600",
									color: item.rain ? WX.rainAccent : WX.fg,
								}}
								prefixStyle={{
									fontSize: 11.5,
									lineHeight: 15,
									fontWeight: "500",
									color: item.rain ? WX.rainAccent : WX.muted,
								}}
							/>
						</View>
					))}
				</View>
			);
		}

		return (
			<View
				style={{
					flexDirection: "row",
					alignItems: "stretch",
					borderRadius: 14,
					backgroundColor: WX.glass,
					borderWidth: 1,
					borderColor: WX.glassBorder,
					paddingVertical: medium ? 9 : 11,
					paddingHorizontal: 6,
				}}
			>
				{items.map((item, idx) => (
					<View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "stretch" }}>
						<If when={idx > 0}>
							<View style={{ width: 1, marginVertical: 3, backgroundColor: WX.divider }} />
						</If>
						<View
							style={{
								flex: 1,
								minWidth: 0,
								alignItems: "center",
								justifyContent: "center",
								gap: 3,
								paddingHorizontal: 4,
							}}
						>
							<Text style={{ fontSize: 11, lineHeight: 14, fontWeight: "500", color: WX.subtle, numberOfLines: 1 }}>
								{item.label}
							</Text>
							<AnimatedNumber
								value={item.value}
								variant="subtle"
								suffix={item.suffix}
								align="center"
								style={{
									fontSize: medium ? 13.5 : 14.5,
									lineHeight: 18,
									fontWeight: "600",
									color: item.rain ? WX.rainAccent : WX.fg,
								}}
							/>
						</View>
					</View>
				))}
			</View>
		);
	};

	const metricsSection = (
		<If when={metricItems().length > 0}>
			<Each of={[active()]} key={(i) => i}>
				{() => renderMetricsContent()}
			</Each>
		</If>
	);

	// -- 高低温：同轴居中严格对齐 + AnimatedNumber subtle --
	const hlPair = (
		<View style={{ flexDirection: "row", alignItems: "center", gap: 9, flexShrink: 0 }}>
			<AnimatedNumber
				value={() => Math.round(days[active()].hi)}
				variant="subtle"
				prefix="高 "
				suffix="°"
				align="center"
				style={{ ...WX_HL, color: WX.fg }}
				prefixStyle={{ ...WX_HL, color: WX.subtle, fontWeight: "500" }}
			/>
			<AnimatedNumber
				value={() => Math.round(days[active()].lo)}
				variant="subtle"
				prefix="低 "
				suffix="°"
				align="center"
				style={{ ...WX_HL, color: WX.muted }}
				prefixStyle={{ ...WX_HL, color: WX.subtle, fontWeight: "500" }}
			/>
		</View>
	);

	const summaryBody = (
		<View
			style={{
				paddingHorizontal: medium ? 20 : 18,
				paddingTop: medium ? 18 : 16,
				paddingBottom: medium ? 18 : tabbed ? 6 : 16,
				flex: medium ? undefined : 1,
				width: medium ? 256 : undefined,
				flexShrink: 0,
				justifyContent: "space-between",
			}}
			role="group"
			accessibilityLabel={`${props.place} 天气预报`}
		>
			{/* 顶部：放大城市名 + 星期 + 降水徽标 */}
			<View style={{ flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 8 }}>
				<View style={{ flex: 1, minWidth: 0, gap: 2 }}>
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
						<Icons name="map-pin" size={14} color={WX.muted} weight={2.2} />
						<Text
							style={{
								fontSize: medium ? 19 : 18,
								lineHeight: 24,
								fontWeight: "700",
								letterSpacing: -0.3,
								color: WX.fg,
								numberOfLines: 1,
								flexShrink: 1,
							}}
						>
							{props.place}
						</Text>
					</View>
					<View style={{ height: 17, paddingLeft: 19 }}>{dayName}</View>
				</View>
				<If when={activePrecipBadge() !== null}>
					<View
						style={{
							paddingHorizontal: 9,
							paddingVertical: 3.5,
							borderRadius: 999,
							backgroundColor: alpha(WX.rainAccent, 0.18),
							borderWidth: 1,
							borderColor: alpha(WX.rainAccent, 0.3),
							flexShrink: 0,
						}}
					>
						<Text
							style={{
								fontSize: 11,
								lineHeight: 14,
								fontWeight: "600",
								color: WX.rainAccent,
								fontVariant: ["tabular-nums"],
							}}
						>
							{activePrecipBadge()}
						</Text>
					</View>
				</If>
			</View>

			{/* 中部：放大主温度（AnimatedNumber pop）+ 放大 SoftIcon 天气图标 */}
			<View
				style={{
					flexDirection: "row",
					alignItems: "center",
					justifyContent: "space-between",
					gap: 6,
				}}
			>
				<AnimatedNumber
					value={() => Math.round(days[active()].t)}
					variant="pop"
					suffix="°"
					align="flex-start"
					style={{
						fontSize: medium ? 66 : tabbed ? 58 : 64,
						lineHeight: medium ? 70 : tabbed ? 62 : 68,
						fontWeight: "400",
						letterSpacing: -2.5,
						color: WX.fg,
					}}
					suffixStyle={{
						fontSize: medium ? 38 : tabbed ? 34 : 38,
						lineHeight: medium ? 44 : tabbed ? 40 : 44,
						fontWeight: "300",
						color: alpha(WX.fg, 0.88),
						marginLeft: 1,
					}}
				/>
				<View
					style={{
						width: medium ? 84 : 74,
						height: medium ? 84 : 74,
						borderRadius: 999,
						backgroundImage: "radial-gradient(circle, rgba(255,255,255,0.18) 0%, rgba(255,255,255,0) 70%)",
						flex: "none",
						position: "relative",
					}}
				>
					{WX_ICONS.map((key, k) => iconLayer(key, k))}
				</View>
			</View>

			{/* 底部：天气状况 + 对齐的高低温 + 磨砂指标区 */}
			<View style={{ gap: medium ? 11 : tabbed ? 8 : 12 }}>
				<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
					{condition}
					{hlPair}
				</View>
				{metricsSection}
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
			{skyBackdrop}

			{summaryBody}

			<If
				when={medium}
				else={
					tabbed ? (
						<View style={{ paddingHorizontal: 14, paddingBottom: 12, paddingTop: 2 }}>
							<Tabs
								tone="dark"
								size="sm"
								width="100%"
								barColor={WX.tabBar}
								pillColor={WX.tabPill}
								tabs={days.map((d) => d.tab)}
								active={() => active()}
								onChange={select}
								label={`${props.place} 预报日期`}
							/>
						</View>
					) : <View />
				}
			>
				<View style={{ width: 1, marginVertical: 18, backgroundColor: WX.divider }} />
				<View
					style={{
						flex: 1,
						minWidth: 0,
						paddingHorizontal: 14,
						paddingVertical: 14,
						justifyContent: "center",
					}}
				>
					<View style={{ gap: days.length <= 5 ? 5 : 3 }}>
						{days.map((d, i) => {
							const selected = () => active() === i;
							const hasProb = typeof d.precip_prob === "number" && Number.isFinite(d.precip_prob) && d.precip_prob > 0;
							const probText = hasProb ? `${Math.round(d.precip_prob!)}%` : null;
							const rawLeft = Math.round(((d.lo - weekMin) / weekSpan) * BAR_W);
							const rawWidth = Math.max(10, Math.round(((d.hi - d.lo) / weekSpan) * BAR_W));
							const barLeft = Math.max(0, Math.min(rawLeft, BAR_W - rawWidth));
							return (
								<Button
									onPress={() => select(i)}
									accessibilityLabel={`${d.day} ${d.cond} ${Math.round(d.lo)}° 到 ${Math.round(d.hi)}°${probText ? `，降水概率 ${probText}` : ""}`}
									hoverStyle={{ backgroundColor: selected() ? WX.rowSelected : WX.rowHover }}
									activeStyle={still ? {} : { transform: [{ scale: 0.992 }] }}
									focusStyle={{ boxShadow: WX.focus }}
									style={{
										flexDirection: "row",
										alignItems: "center",
										gap: 7,
										paddingHorizontal: 10,
										paddingVertical: days.length <= 5 ? 7 : 5,
										borderRadius: 12,
										backgroundColor: selected() ? WX.rowSelected : "transparent",
										boxShadow: selected() ? WX.rowSelectedShadow : undefined,
										transitionProperty: "colors, transform",
										transitionDuration: WX_MOTION.pressDur,
										transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
									}}
								>
									<Text
										style={{
											width: 34,
											fontSize: 13.5,
											lineHeight: 18,
											fontWeight: selected() ? "700" : "500",
											color: WX.fg,
											numberOfLines: 1,
										}}
									>
										{d.tab}
									</Text>
									<View style={{ width: 22, height: 22, alignItems: "center", justifyContent: "center" }}>
										<SoftIcon name={WX_SOFT_ICON[d.icon]} size={20} />
									</View>
									<View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 5 }}>
										<Text
											style={{
												flexShrink: 1,
												fontSize: 13,
												lineHeight: 18,
												fontWeight: selected() ? "600" : "400",
												color: selected() ? WX.fg : WX.muted,
												numberOfLines: 1,
											}}
										>
											{d.cond}
										</Text>
										<If when={probText !== null}>
											<Text
												style={{
													fontSize: 11,
													lineHeight: 15,
													fontWeight: "600",
													color: WX.rainAccent,
													fontVariant: ["tabular-nums"],
													flexShrink: 0,
												}}
											>
												{probText}
											</Text>
										</If>
									</View>
									<Text
										style={{
											width: 32,
											textAlign: "right",
											fontSize: 13.5,
											lineHeight: 18,
											fontWeight: "500",
											color: WX.subtle,
											fontVariant: ["tabular-nums"],
										}}
									>
										{`${Math.round(d.lo)}°`}
									</Text>
									<View
										style={{
											width: BAR_W,
											height: 6,
											borderRadius: 999,
											backgroundColor: WX.barTrack,
											overflow: "hidden",
											position: "relative",
											flexShrink: 0,
										}}
									>
										<View
											style={{
												position: "absolute",
												top: 0,
												bottom: 0,
												left: barLeft,
												width: rawWidth,
												borderRadius: 999,
												backgroundImage: thermalGradient(d.lo, d.hi),
											}}
										/>
									</View>
									<Text
										style={{
											width: 32,
											textAlign: "right",
											fontSize: 13.5,
											lineHeight: 18,
											fontWeight: "600",
											color: WX.fg,
											fontVariant: ["tabular-nums"],
										}}
									>
										{`${Math.round(d.hi)}°`}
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
