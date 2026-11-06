// CryptoChart —— transitions.dev Community 的 "Crypto Candle Chart" 复刻
// （https://transitions.dev/studio.html?id=cZuiBEY7Ogh）。
//
// 移植到 Pally 的 NSH（[nsh.dev](https://nsh.dev/)）TSX 时，下面这些是仓库现状决定的
// 适配（与 `kit-weather.tsx` 同一条路径），不是对原组件动效的简化：
//  1. 没有 CSS / DOM：样式是内联 `ViewStyle`，`transition` 换成
//     `createAnimatedValue().timing()` 与 `transitionProperty`（按下那一档）；
//     `prefers-reduced-motion` 走 NSH 的 `reduceMotion()`，替代 `window.matchMedia`。
//  2. 蜡烛的 `top` / `height` 过渡在 NSH 落不了地：`height` 不接受动画节点，`top` 只对
//     `position: "sticky"` 生效。图表改成 `<Canvas>` 逐帧自绘（仓库 `kit-lanyard.tsx`
//     已是这条路径）：每根蜡烛的 wick / body 由 `from` → `to` 两组几何按 morph 进度插值，
//     颜色走同一条 400ms 曲线。reduced motion 下几何直落、颜色按原样式的
//     `background-color 400ms linear` 保留。
//  3. `filter` 不参与原生过渡（`transition_properties` 里 0 位），`t-text-soft` 的交叉
//     模糊用「清晰字 + 模糊光晕 + 旧字」三层叠出来；宽度重排交给宿主 `LayoutAnimation`
//     （240ms；NSH 只有具名曲线，用 `easeInEaseOut`——这是唯一与
//     `--text-soft-resize-ease` 的差异，同 COMPAT C-74 的先例）。
//  4. 周期胶囊的 `width` 不绑动画节点，但四个 tab 是等宽（`flex: 1`），宽度恒定，
//     所以只补间 `translateX`，与原样式在等宽 tab 上的效果一致。
//  5. `--stage-*` 是外部舞台主题，映射到 Pally 令牌（`CC_STAGE`）。卡片自身的
//     `--cc-*` 深色盘由同一批令牌派生（`CC`）：底取 `foreground`（eclipse）、文字取
//     `accent-foreground`（snow）、涨跌取 `success` / `danger`。
//  6. 组件只渲染、不造数：周期、蜡烛、说明与逐根时间标签都由调用方给（同 WeatherCard），
//     画廊的示例数据只存在于 `apps/gallery/src/CryptoChartDemo.tsx`。
//
// 原 CSS 的 `@motion` 契约（数值逐条落地在 `CC_MOTION` / `CC_EASE`）：
//   [Chart morph] 400ms / cubic-bezier(0.22,1,0.36,1)
//   [Tabs sliding] 250ms / cubic-bezier(0.22,1,0.36,1)
//   [Value swap] 200ms / ease-in-out / blur 2px；resize 240ms / cubic-bezier(0.22,1,0.36,1)
//   [Button press] scale .99（tab .97）/ 150ms / cubic-bezier(0.22,1,0.36,1)
//   [Scrub focus] 150ms / cubic-bezier(0.22,1,0.36,1)

import {
	Canvas,
	LayoutAnimation,
	PanResponder,
	Text,
	View,
	createAnimatedValue,
	effect,
	reduceMotion,
	signal,
	type AnimatedNode,
	type AnimatedValue,
	type CanvasNumber,
	type CanvasRenderingContext2D,
	type Signal,
	type TextStyle,
	type ViewStyle,
} from "nsh";
import { Button } from "nsh/base";
import { T } from "./kit";

// ---------------------------------------------------------------------------
// 动效常量：CSS 自定义属性逐一落地
// ---------------------------------------------------------------------------

/** 贝塞尔控制点：NSH `Easing` 吃的四元组。 */
type CcBezier = [number, number, number, number];

export const CC_EASE = {
	/** cubic-bezier(0.22, 1, 0.36, 1) —— --chart-morph-ease / --tabs-ease /
	 *  --text-soft-resize-ease / --ease-smooth-out */
	smoothOut: [0.22, 1, 0.36, 1] as CcBezier,
	/** CSS ease-in-out —— --text-soft-ease */
	easeInOut: [0.42, 0, 0.58, 1] as CcBezier,
} as const;

export const CC_MOTION = {
	/** [Chart morph] 蜡烛几何与颜色 */
	morphDur: 400,
	morphEase: CC_EASE.smoothOut,
	/** [Tabs sliding] 周期胶囊 */
	tabsDur: 250,
	tabsEase: CC_EASE.smoothOut,
	/** [Value swap] 涨跌幅与说明文字 */
	softDur: 200,
	softBlur: 2,
	softEase: CC_EASE.easeInOut,
	softResizeDur: 240,
	softResizeEase: CC_EASE.smoothOut,
	/** [Button press] 周期 tab（--press-scale 在 .t-tab 上是 .97） */
	pressScale: 0.99,
	tabPressScale: 0.97,
	pressDur: 150,
	pressEase: CC_EASE.smoothOut,
	/** [Scrub focus] 十字线与蜡烛变暗 */
	quickDur: 150,
} as const;

// ---------------------------------------------------------------------------
// 主题映射：--stage-* → Pally 令牌
// ---------------------------------------------------------------------------

/** 原组件外部的七个舞台变量，映射到 `kit.tsx::T`（HeroUI light 档）。 */
export const CC_STAGE = {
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

/** `#rrggbb` → `rgba(r, g, b, a)`。 */
function alpha(hex: string, a: number): string {
	const [r, g, b] = hexRgb(hex);
	return `rgba(${r}, ${g}, ${b}, ${a})`;
}

/** `#rrggbb` → `[r, g, b]`。 */
function hexRgb(hex: string): [number, number, number] {
	const h = hex.replace("#", "");
	const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h.slice(0, 6);
	const n = parseInt(full, 16) || 0;
	return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** 两个十六进制色按 `t` 混合（"color-mix(in srgb, …)" 的等价）。 */
function mix(a: string, b: string, t: number): string {
	const [ar, ag, ab] = hexRgb(a);
	const [br, bg, bb] = hexRgb(b);
	const c = (x: number, y: number) => Math.round(x + (y - x) * t);
	return `#${[c(ar, br), c(ag, bg), c(ab, bb)].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

/** 蜡烛色：成功 / 危险两档（原 `--cc-up` / `--cc-down`）。 */
const CANDLE_UP = T.success;
const CANDLE_DOWN = T.danger;

/** 卡片 chrome 的配色（原 CSS 的 --cc-* 深色盘，全部换成令牌派生）。 */
const CC = {
	/** `--cc-bg: #161616` → Pally 最深的表面（eclipse） */
	bg: T.foreground,
	/** `--cc-fg: #f2f2f2` → snow */
	fg: T.accentFg,
	/** `--cc-muted: rgba(202,202,202,.7)` */
	muted: alpha(T.accentFg, 0.7),
	/** `--cc-divider: rgba(255,255,255,.06)` */
	divider: alpha(T.accentFg, 0.06),
	/** `.cc-chart { background: rgba(0,0,0,.02) }` 在深底上的等价 */
	chartBg: alpha(T.accentFg, 0.03),
	/** `--tabs-bar-bg: rgba(255,255,255,.07)` */
	tabsBar: alpha(T.accentFg, 0.07),
	/** `--tabs-pill-bg: rgba(255,255,255,.12)` */
	tabsPill: alpha(T.accentFg, 0.12),
	/** `--tabs-text-muted: rgba(202,202,202,.7)` */
	tabsMuted: alpha(T.accentFg, 0.7),
	/** 卡片阴影（原样式的四层，深底上把黑色阴影加重一档） */
	shadow: `0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.28), 0 1px 3px 0 rgba(0,0,0,0.24), inset 0 0 0 1px ${alpha(T.accentFg, 0.06)}`,
} as const;

/** 涨跌徽标的填充 / 文字（`--fill` / `--ink` 的令牌版）。 */
const BADGE_FILL = [alpha(T.success, 0.15), alpha(T.danger, 0.15)] as const;
const BADGE_INK = [T.success, mix(T.danger, T.accentFg, 0.35)] as const;

// ---------------------------------------------------------------------------
// 数据与几何
// ---------------------------------------------------------------------------

/** 一根蜡烛：开 / 收 / 高 / 低。 */
export interface CcCandle {
	o: number;
	c: number;
	h: number;
	l: number;
}

/** 一个周期的数据。 */
export interface CcPeriod {
	/** tab 文案，也是周期键（1H / 1D / 1W / 1M）。 */
	key: string;
	/** 未擦洗时的说明（Past day…）。 */
	caption: string;
	/** 涨跌幅的**比例**（0.024 = +2.40%）。 */
	change: number;
	/** 蜡烛，按时间正序。 */
	candles: CcCandle[];
	/** 擦洗时逐根的时间标签；缺省用 caption。 */
	labels?: string[];
}

/** 图表高度（原 `.cc-chart { height: 120px }`）。 */
const CC_CHART_H = 120;
/** 上下留白（原 `PAD = 6`）。 */
const CC_PAD = 6;
/** 蜡烛实体宽度（原 `.cc-body { width: 6px }`）。 */
const CC_BODY_W = 6;

interface CandleGeom {
	/** 蜡烛左缘（图表坐标）。 */
	x: number;
	wickTop: number;
	wickH: number;
	bodyTop: number;
	bodyH: number;
	/** 0 = 涨、1 = 跌（颜色插值用）。 */
	tone: number;
}

/** 一个周期的蜡烛 → 像素几何。 */
function geomOf(period: CcPeriod, w: number): CandleGeom[] {
	const n = period.candles.length;
	if (n === 0 || w <= 0) return [];
	let max = -Infinity;
	let min = Infinity;
	for (const k of period.candles) {
		if (k.h > max) max = k.h;
		if (k.l < min) min = k.l;
	}
	const span = max - min || 1;
	const y = (v: number) => CC_PAD + ((max - v) / span) * (CC_CHART_H - CC_PAD * 2);
	const step = w / n;
	return period.candles.map((k, i) => {
		const top = y(Math.max(k.o, k.c));
		const bottom = y(Math.min(k.o, k.c));
		return {
			x: i * step + (step - CC_BODY_W) / 2,
			wickTop: y(k.h),
			wickH: Math.max(1, y(k.l) - y(k.h)),
			bodyTop: top,
			bodyH: Math.max(2, bottom - top),
			tone: k.c >= k.o ? 0 : 1,
		};
	});
}

// ---------------------------------------------------------------------------
// 内部小件
// ---------------------------------------------------------------------------

const money = (n: number): string => {
	const fixed = Math.abs(n).toFixed(2);
	const dot = fixed.indexOf(".");
	const int = fixed.slice(0, dot);
	const frac = fixed.slice(dot + 1);
	let grouped = "";
	for (let i = 0; i < int.length; i++) {
		if (i > 0 && (int.length - i) % 3 === 0) grouped += ",";
		grouped += int[i];
	}
	return `${n < 0 ? "−" : ""}$${grouped}.${frac}`;
};

const changeText = (ratio: number): string =>
	`${ratio >= 0 ? "+" : "−"}${Math.abs(ratio * 100).toFixed(2)}%`;

/** 0 = 涨、1 = 跌（徽标 `data-tone`）。 */
const toneOf = (ratio: number): number => (ratio >= 0 ? 0 : 1);

interface CcSwap {
	cur: Signal<string>;
	prev: Signal<string>;
	p: AnimatedValue;
	/** 交叉模糊换字（原 `softSwap`）。 */
	swap: (next: string) => void;
	/** 指针擦洗时直接换（原 `setInstant`）。 */
	instant: (next: string) => void;
	dispose: () => void;
}

/** `t-text-soft` 的状态机：旧字退出、新字进入，容器宽度交给 LayoutAnimation。 */
function makeSoftSwap(initial: string): CcSwap {
	const cur = signal(initial);
	const prev = signal("");
	const p = createAnimatedValue(1);
	let timer = 0;
	const settle = () => {
		timer = setTimeout(
			() => prev.set(""),
			Math.max(CC_MOTION.softDur, CC_MOTION.softResizeDur) + 40,
		);
	};
	const instant = (next: string) => {
		clearTimeout(timer);
		prev.set("");
		cur.set(next);
		p.set(1);
	};
	const swap = (next: string) => {
		if (cur() === next) return;
		clearTimeout(timer);
		if (reduceMotion()) {
			instant(next);
			return;
		}
		// 容器宽度 240ms 重排：NSH 的 width 不能绑动画节点，交给宿主补间。
		LayoutAnimation.configureNext({
			duration: CC_MOTION.softResizeDur,
			update: { type: "easeInEaseOut" },
		});
		prev.set(cur());
		cur.set(next);
		p.set(0);
		void p.timing(1, { duration: CC_MOTION.softDur, easing: CC_MOTION.softEase });
		settle();
	};
	const dispose = () => clearTimeout(timer);
	return { cur, prev, p, swap, instant, dispose };
}

/**
 * `t-text-soft` 的渲染：新字在流里撑开宽度；旧字绝对定位淡出；模糊光晕在新字
 * 后面按 `p·(1-p)` 的峰值出现——`filter` 不能过渡，这是交叉模糊的等价画法。
 */
function CcSoftText(props: { swap: CcSwap; style: TextStyle; testID?: string }) {
	const { cur, prev, p } = props.swap;
	const oldFade = p.sub(1).mul(-1);
	const halo = p.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, 0.35, 0] });
	return (
		<View style={{ position: "relative" }} testID={props.testID}>
			<View
				accessibilityElementsHidden
				style={{ position: "absolute", left: 0, top: 0, opacity: halo }}
			>
				<Text style={{ ...props.style, filter: `blur(${CC_MOTION.softBlur}px)` }}>{cur()}</Text>
			</View>
			<Text style={{ ...props.style, opacity: p }}>{cur()}</Text>
			<If when={prev() !== ""}>
				<View
					accessibilityElementsHidden
					style={{ position: "absolute", left: 0, top: 0, opacity: oldFade }}
				>
					<Text style={props.style}>{prev()}</Text>
				</View>
			</If>
		</View>
	);
}

/** Canvas 参数：数字，或原生动画节点（节点由平台逐帧求值）。 */
type CcNum = number | AnimatedNode;

const addNum = (a: CcNum, b: CcNum): CcNum =>
	typeof a === "number" ? (typeof b === "number" ? a + b : b.add(a)) : a.add(b);
const subNum = (a: CcNum, b: CcNum): CcNum =>
	typeof b === "number"
		? typeof a === "number"
			? a - b
			: a.sub(b)
		: typeof a === "number"
			? b.mul(-1).add(a)
			: a.sub(b);

/** 圆角矩形（Canvas 的 `Path2D` 没有 roundRect，按 kit-charts 的画法拼弧）。
 *  `x` / `y` / `h` 可以是动画节点，几何随 morph 逐帧重放。 */
function roundedRect(
	ctx: CanvasRenderingContext2D,
	x: CcNum,
	y: CcNum,
	w: number,
	h: CcNum,
	r: number,
) {
	const right = addNum(x, w);
	const bottom = addNum(y, h);
	ctx.beginPath();
	ctx.moveTo(addNum(x, r), y);
	ctx.lineTo(subNum(right, r), y);
	ctx.quadraticCurveTo(right, y, right, addNum(y, r));
	ctx.lineTo(right, subNum(bottom, r));
	ctx.quadraticCurveTo(right, bottom, subNum(right, r), bottom);
	ctx.lineTo(addNum(x, r), bottom);
	ctx.quadraticCurveTo(x, bottom, x, subNum(bottom, r));
	ctx.lineTo(x, addNum(y, r));
	ctx.quadraticCurveTo(x, y, addNum(x, r), y);
	ctx.closePath();
	ctx.fill();
}

// ---------------------------------------------------------------------------
// 样式
// ---------------------------------------------------------------------------

const CC_CARD: ViewStyle = {
	width: 300,
	maxWidth: "100%",
	padding: 24,
	borderRadius: 24,
	backgroundColor: CC.bg,
	gap: 16,
	boxShadow: CC.shadow,
};

const CC_HEAD: ViewStyle = { flexDirection: "row", alignItems: "flex-start", gap: 12 };
const CC_ID: ViewStyle = { flex: 1, minWidth: 0 };
const CC_NAME: TextStyle = { fontSize: 16, lineHeight: 22, fontWeight: "500", color: CC.fg };
const CC_PAIR: TextStyle = { fontSize: 12, lineHeight: 16, color: CC.muted };
const CC_BADGE: ViewStyle = {
	flex: "none",
	height: 18,
	paddingHorizontal: 6,
	borderRadius: 50,
	marginTop: 2,
	alignItems: "center",
	justifyContent: "center",
	boxShadow: `0 1px 3px rgba(0,0,0,0.04), inset 0 0 0 1px ${alpha(T.accentFg, 0.1)}, inset 0 -1px 0 0 ${alpha(T.accentFg, 0.08)}`,
};
const CC_BADGE_TEXT: TextStyle = {
	fontSize: 11,
	lineHeight: 16,
	fontWeight: "500",
	fontVariant: ["tabular-nums"],
};
const CC_PRICE_BLOCK: ViewStyle = { gap: 0 };
const CC_PRICE: TextStyle = {
	fontSize: 28,
	lineHeight: 34,
	fontWeight: "500",
	color: CC.fg,
	fontVariant: ["tabular-nums"],
};
const CC_CAPTION: TextStyle = {
	fontSize: 12,
	lineHeight: 16,
	color: CC.muted,
	fontVariant: ["tabular-nums"],
};
const CC_CHART: ViewStyle = {
	position: "relative",
	height: CC_CHART_H,
	borderRadius: 12,
	backgroundColor: CC.chartBg,
	overflow: "hidden",
	cursor: "crosshair",
};
const CC_TABS: ViewStyle = {
	position: "relative",
	flexDirection: "row",
	alignItems: "center",
	gap: 3,
	padding: 3,
	borderRadius: 48,
	backgroundColor: CC.tabsBar,
};
const CC_TAB: ViewStyle = {
	height: 30,
	paddingHorizontal: 12,
	paddingVertical: 4,
	borderRadius: 48,
	alignItems: "center",
	justifyContent: "center",
	zIndex: 1,
	transitionProperty: "transform",
	transitionDuration: CC_MOTION.pressDur,
	transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
};
const CC_TAB_TEXT: TextStyle = {
	fontSize: 13,
	lineHeight: 20,
	fontWeight: "500",
};

// ---------------------------------------------------------------------------
// 组件
// ---------------------------------------------------------------------------

export function CryptoChart(props: {
	/** 资产名（Nova）。 */
	name: string;
	/** 交易对（NVA / USD）。 */
	pair: string;
	/** 未擦洗时的大价格。 */
	price: number;
	/** 四个周期的数据。 */
	periods: CcPeriod[];
	/** 初始周期键；缺省优先 1D，再退回第一项。 */
	initial?: string;
	/** 用户切周期时回调。 */
	onPeriodChange?: (key: string) => void;
	testID?: string;
}) {
	const periods = props.periods;
	if (periods.length === 0) return <View testID={props.testID} style={CC_CARD} />;

	const periodOf = (key: string): CcPeriod => periods.find((p) => p.key === key) ?? periods[0];
	const initialKey = props.initial && periods.some((p) => p.key === props.initial)
		? props.initial
		: (periods.find((p) => p.key === "1D") ?? periods[0]).key;
	const initial = periodOf(initialKey);

	const activeKey = signal(initialKey);
	const hoverIdx = signal(-1);
	const hoveredTab = signal<string | null>(null);
	const chartW = signal(0);
	// 几何是对 Canvas 录制时烘进绘制指令的，换周期后要 bump 一次让 draw 重录。
	const geomVersion = signal(0);
	const shownPrice = signal(money(props.price));
	const caption = makeSoftSwap(initial.caption);
	const change = makeSoftSwap(changeText(initial.change));
	const toneP = createAnimatedValue(toneOf(initial.change));
	const morph = createAnimatedValue(1);
	const colorP = createAnimatedValue(1);
	const dim = createAnimatedValue(0);
	const tones = periods.map((p) => createAnimatedValue(p.key === initialKey ? 1 : 0));
	const origins = periods.map(() => signal<number | null>(null));
	const tabW = signal(0);
	const pillX = createAnimatedValue(0);
	let pillMounted = false;

	let fromGeom: CandleGeom[] = [];
	let toGeom: CandleGeom[] = [];
	let lastKey = initialKey;
	let lastW = 0;

	// 周期切换 / 首次测量 / 宽度变化：几何、蜡烛颜色、徽标色与两处换字。
	effect(() => {
		const key = activeKey();
		const w = chartW();
		if (w <= 0) return;
		const next = geomOf(periodOf(key), w);
		const keyChanged = key !== lastKey;
		const widthChanged = w !== lastW;
		if (!keyChanged && !widthChanged) return;

		if (!keyChanged || lastW === 0) {
			// 首次测量或窗口宽度变化：直接落位，不做 morph（原 `.is-static` 的等价）。
			fromGeom = next;
			toGeom = next;
			morph.set(1);
			colorP.set(1);
		} else {
			// 连着切周期时从上一段的目标接上，避免跳帧。
			fromGeom = toGeom;
			toGeom = next;
			const still = reduceMotion();
			morph.set(0);
			colorP.set(0);
			void morph.timing(1, { duration: CC_MOTION.morphDur, easing: CC_MOTION.morphEase });
			// 原样式的 reduced-motion 分支：几何直落，颜色保留 400ms 线性。
			void colorP.timing(1, {
				duration: CC_MOTION.morphDur,
				easing: still ? "linear" : CC_MOTION.morphEase,
			});
		}
		lastKey = key;
		lastW = w;
		geomVersion.set(geomVersion() + 1);

		if (!keyChanged) return;
		const period = periodOf(key);
		const target = toneOf(period.change);
		if (reduceMotion()) toneP.set(target);
		else void toneP.timing(target, { duration: CC_MOTION.softDur, easing: CC_MOTION.softEase });
		change.swap(changeText(period.change));
		caption.swap(period.caption);
	});

	// tab 文字色：选中 / 悬停走 250ms 的颜色枕木，不占用按下的 150ms。
	effect(() => {
		const key = activeKey();
		const hot = hoveredTab();
		const still = reduceMotion();
		periods.forEach((p, i) => {
			const target = p.key === key || hot === p.key ? 1 : 0;
			if (still) tones[i].set(target);
			else void tones[i].timing(target, { duration: CC_MOTION.tabsDur, easing: CC_MOTION.tabsEase });
		});
	});

	// 周期胶囊：等宽 tab 只需补间 translateX。
	effect(() => {
		const key = activeKey();
		const w = tabW();
		const xs = origins.map((o) => o());
		if (w <= 0 || xs.some((x) => x === null)) return;
		const i = Math.max(0, periods.findIndex((p) => p.key === key));
		const first = xs[0];
		const here = xs[i];
		if (first === null || here === null) return;
		const x = here - first;
		if (!pillMounted) {
			pillX.set(x);
			pillMounted = true;
			return;
		}
		if (reduceMotion()) pillX.set(x);
		else void pillX.timing(x, { duration: CC_MOTION.tabsDur, easing: CC_MOTION.tabsEase });
	});

	effect(() => () => {
		caption.dispose();
		change.dispose();
	});

	const candleCount = () => periodOf(activeKey()).candles.length;

	const hitIndex = (x: number): number => {
		const w = chartW();
		const n = candleCount();
		if (w <= 0 || n === 0) return -1;
		return Math.max(0, Math.min(n - 1, Math.floor((x / w) * n)));
	};

	const scrubTo = (x: number) => {
		const i = hitIndex(x);
		if (i < 0) return;
		const prev = hoverIdx();
		hoverIdx.set(i);
		// 原示例只在换到另一根时改读数：同一根上来回移动不动文字。
		if (prev !== i) {
			const p = periodOf(activeKey());
			shownPrice.set(money(p.candles[i].c));
			caption.instant(p.labels?.[i] ?? p.caption);
		}
		if (reduceMotion()) dim.set(1);
		else void dim.timing(1, { duration: CC_MOTION.quickDur, easing: CC_MOTION.pressEase });
	};

	const release = () => {
		if (hoverIdx() < 0) return;
		hoverIdx.set(-1);
		const p = periodOf(activeKey());
		shownPrice.set(money(props.price));
		caption.instant(p.caption);
		if (reduceMotion()) dim.set(0);
		else void dim.timing(0, { duration: CC_MOTION.quickDur, easing: CC_MOTION.pressEase });
	};

	const select = (key: string) => {
		if (key === activeKey()) return;
		if (hoverIdx() >= 0) {
			hoverIdx.set(-1);
			shownPrice.set(money(props.price));
			if (reduceMotion()) dim.set(0);
			else void dim.timing(0, { duration: CC_MOTION.quickDur, easing: CC_MOTION.pressEase });
		}
		activeKey.set(key);
		props.onPeriodChange?.(key);
	};

	// 触摸：按下与拖动都擦洗（locationX 是图表内坐标）。
	const pan = PanResponder.create({
		onStartShouldSetPanResponder: () => true,
		onMoveShouldSetPanResponder: () => true,
		onPanResponderGrant: (e) => scrubTo(e.locationX),
		onPanResponderMove: (e) => scrubTo(e.locationX),
		onPanResponderRelease: () => release(),
		onPanResponderTerminate: () => release(),
	});

	// 蜡烛：Canvas 逐帧重绘，读动画值即原生重放（同 kit-lanyard 的挂绳）。
	const draw = (ctx: CanvasRenderingContext2D) => {
		const w = chartW();
		// 读一次版本信号：几何变了要重录，否则重放的还是旧系数。
		if (geomVersion() < 0 || w <= 0) return;
		const h = CC_CHART_H;
		ctx.clearRect(0, 0, w, h);

		// 三条网格：左右两端透明（原 `.cc-grid` 的 linear-gradient）。
		const grad = ctx.createLinearGradient(0, 0, w, 0);
		grad.addColorStop(0, "rgba(255,255,255,0)");
		grad.addColorStop(0.2, CC.divider);
		grad.addColorStop(0.8, CC.divider);
		grad.addColorStop(1, "rgba(255,255,255,0)");
		ctx.strokeStyle = grad;
		ctx.lineWidth = 1;
		for (const y of [0.5, h / 2, h - 0.5]) {
			ctx.beginPath();
			ctx.moveTo(0, y);
			ctx.lineTo(w, y);
			ctx.stroke();
		}

		// 动画节点直接进 Canvas 参数：平台逐帧重放，不跑 JS。
		const p = morph;
		const n = Math.min(fromGeom.length, toGeom.length);
		const active = hoverIdx();
		for (let i = 0; i < n; i++) {
			const a = fromGeom[i];
			const b = toGeom[i];
			const x = p.mul(b.x - a.x).add(a.x);
			ctx.globalAlpha = active < 0 || active === i ? 1 : dim.mul(-0.6).add(1);
			ctx.fillStyle = colorP.interpolate({
				inputRange: [0, 1],
				outputRange: [
					a.tone > 0.5 ? CANDLE_DOWN : CANDLE_UP,
					b.tone > 0.5 ? CANDLE_DOWN : CANDLE_UP,
				],
			});
			ctx.fillRect(
				x.add(3),
				p.mul(b.wickTop - a.wickTop).add(a.wickTop),
				1,
				p.mul(b.wickH - a.wickH).add(a.wickH),
			);
			roundedRect(
				ctx,
				x,
				p.mul(b.bodyTop - a.bodyTop).add(a.bodyTop),
				CC_BODY_W,
				p.mul(b.bodyH - a.bodyH).add(a.bodyH),
				2,
			);
		}
		ctx.globalAlpha = 1;
		if (active >= 0) {
			const step = w / Math.max(1, n);
			ctx.globalAlpha = dim.mul(0.18);
			ctx.fillStyle = CC.fg;
			ctx.fillRect(active * step + step / 2 - 0.5, -4, 1, h + 8);
			ctx.globalAlpha = 1;
		}
	};

	const badgeFill = toneP.interpolate({
		inputRange: [0, 1],
		outputRange: [BADGE_FILL[0], BADGE_FILL[1]],
	});
	const badgeInk = toneP.interpolate({
		inputRange: [0, 1],
		outputRange: [BADGE_INK[0], BADGE_INK[1]],
	});

	return (
		<View
			testID={props.testID ?? "crypto-chart"}
			role="group"
			accessibilityLabel={`${props.name} 价格图表`}
			style={CC_CARD}
		>
			<View style={CC_HEAD}>
				<View style={CC_ID}>
					<Text style={CC_NAME}>{props.name}</Text>
					<Text style={CC_PAIR}>{props.pair}</Text>
				</View>
				<View style={{ ...CC_BADGE, backgroundColor: badgeFill }}>
					<CcSoftText
						swap={change}
						style={{ ...CC_BADGE_TEXT, color: badgeInk }}
						testID="crypto-change"
					/>
				</View>
			</View>

			<View style={CC_PRICE_BLOCK}>
				<Text style={CC_PRICE} testID="crypto-price">
					{shownPrice()}
				</Text>
				<CcSoftText swap={caption} style={CC_CAPTION} testID="crypto-caption" />
			</View>

			<View
				style={CC_CHART}
				accessibilityElementsHidden
				onLayout={({ bounds }) => {
					if (chartW() !== bounds.size.width) chartW.set(bounds.size.width);
				}}
				onMouseMove={(e) => scrubTo(e.position.x)}
				onMouseLeave={() => release()}
				{...pan.panHandlers}
			>
				<Canvas style={{ width: "100%", height: CC_CHART_H }} draw={draw} />
			</View>

			<View style={CC_TABS} role="tablist" accessibilityLabel="周期">
				<View
					style={{
						position: "absolute",
						left: 0,
						top: 3,
						height: 30,
						width: tabW(),
						borderRadius: 48,
						backgroundColor: CC.tabsPill,
						boxShadow: `inset 0 1px 0 0 ${alpha(T.accentFg, 0.06)}`,
						transform: [{ translateX: pillX }],
						pointerEvents: "none",
					}}
				/>
				{periods.map((p, i) => (
					<View
						style={{ flex: 1 }}
						onMouseEnter={() => hoveredTab.set(p.key)}
						onMouseLeave={() => {
							if (hoveredTab() === p.key) hoveredTab.set(null);
						}}
					>
						<Button
							role="tab"
							selected={activeKey() === p.key}
							onPress={() => select(p.key)}
							accessibilityLabel={p.key}
							focusStyle={{ boxShadow: `0 0 0 2px ${CC.bg}, 0 0 0 4px ${CC.fg}` }}
							activeStyle={{ transform: [{ scale: CC_MOTION.tabPressScale }] }}
							onLayout={({ bounds }) => {
								if (origins[i]() !== bounds.origin.x) origins[i].set(bounds.origin.x);
								if (tabW() !== bounds.size.width) tabW.set(bounds.size.width);
							}}
							style={CC_TAB}
						>
							<Text
								style={{
									...CC_TAB_TEXT,
									color: tones[i].interpolate({
										inputRange: [0, 1],
										outputRange: [CC.tabsMuted, CC.fg],
									}),
								}}
							>
								{p.key}
							</Text>
						</Button>
					</View>
				))}
			</View>
		</View>
	);
}
