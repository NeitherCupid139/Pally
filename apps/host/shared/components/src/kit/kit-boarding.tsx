// BoardingPass —— 纯白登机牌：状态徽标切换、时间数字回弹重排、Check in 进度（网页动效组件的 NSH 复刻）。
//
// 移植到 Pally 的 NSH（[nsh.dev](https://nsh.dev/)）TSX 时，下面这些是仓库现状决定的
// 适配（与 `kit-weather.tsx` / `kit-stock.tsx` / `kit-snapshot.tsx` 同一条路径）：
//  1. 没有 CSS / DOM：样式是内联 `ViewStyle`；一次性过渡换成
//     `createAnimatedValue().timing()`，持续旋转（spinner）用 `.keyframes()` 的原生
//     无限循环；按下 / 悬停走 `activeStyle` / `hoverStyle`；`prefers-reduced-motion`
//     走 NSH 的 `reduceMotion()`。
//  2. `filter` 不参与原生过渡：标签 morph 与图标交换的 blur 用「双层交叉淡入」近似，
//     时长与曲线不变（`--digit-blur` / `--text-swap-blur` 只保留 2px 的名义值）。
//     `width` 不能绑动画节点：CTA 的图标槽宽度与标签宽度交给宿主 `LayoutAnimation`
//     （300ms / 240ms 两段在原样式里是分开的；同一 tick 只能配一次，这里统一取
//     `--resize-dur` 300ms，具名曲线 `easeInEaseOut`）。
//  3. 票面上的纸张颗粒（`::before` 的 SVG turbulence）在 NSH 里没有等价的
//     `background-image`：保留纯白 surface + 1px 描边 + 柔和投影，不加假的纹理层。
//  4. `--stage-*` 映射到 Pally 令牌（`BP_STAGE`）；票面 chrome 由同一批令牌派生
//     （`BP`），On time / Delayed 用 success / warning soft 档，不另写一套绿 / 橙常量。
//  5. 图标用仓库已钉住的 lucide 子集：`plane` / `check` 都在 `icons-used.ts` 里。
//  6. 组件只做展示与本地状态（状态机 idle → loading → done 由组件自己走），
//     `onCheckIn` / `onToggleStatus` 交给调用方接真实业务。
//
// 原 CSS 的 `@motion` 契约（数值逐条落地在 `BP_MOTION` / `BP_EASE`）：
//   [Check in label] 180ms + resize 240ms / cubic-bezier(.22,1,.36,1) / blur 2px
//   [CTA icon] 交换 250ms / ease-in-out / start scale .25 / blur 2px；槽 resize 300ms /
//              cubic-bezier(.22,1,.36,1)；spinner 800ms / linear（reduced motion 1600ms）
//   [Delay update] 数字 500ms / cubic-bezier(.34,1.45,.64,1) / 8px / stagger 70ms /
//                  blur 2px / dir(0,1)；徽标文字 150ms / ease-in-out / 4px / blur 2px；
//                  颜色 250ms
//   [Button press] 150ms / cubic-bezier(.22,1,.36,1) / scale .99

import {
	LayoutAnimation,
	Text,
	View,
	createAnimatedValue,
	effect,
	reduceMotion,
	signal,
	type AnimatedNode,
	type TextStyle,
	type ViewStyle,
} from "nsgo";
import { Button } from "nsgo/base";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

// ---------------------------------------------------------------------------
// 动效常量
// ---------------------------------------------------------------------------

type BpBezier = [number, number, number, number];

export const BP_EASE = {
	/** cubic-bezier(0.22, 1, 0.36, 1) —— morph / resize / press */
	smoothOut: [0.22, 1, 0.36, 1] as BpBezier,
	/** CSS ease-in-out —— icon swap / badge swap */
	easeInOut: [0.42, 0, 0.58, 1] as BpBezier,
	/** cubic-bezier(0.34, 1.45, 0.64, 1) —— 数字回弹 */
	digit: [0.34, 1.45, 0.64, 1] as BpBezier,
} as const;

export const BP_MOTION = {
	textMorphDur: 180,
	textMorphResizeDur: 240,
	textMorphBlur: 2,
	textMorphEase: BP_EASE.smoothOut,
	iconSwapDur: 250,
	iconSwapBlur: 2,
	iconSwapStartScale: 0.25,
	iconSwapEase: BP_EASE.easeInOut,
	resizeDur: 300,
	resizeEase: BP_EASE.smoothOut,
	spinnerDur: 800,
	spinnerReducedDur: 1600,
	digitDur: 500,
	digitDistance: 8,
	digitStagger: 70,
	digitBlur: 2,
	digitEase: BP_EASE.digit,
	textSwapDur: 150,
	textSwapTranslateY: 4,
	textSwapBlur: 2,
	textSwapEase: BP_EASE.easeInOut,
	colorFadeDur: 250,
	pressScale: 0.99,
	pressDur: 150,
	pressEase: BP_EASE.smoothOut,
	/** loading 停留 1.6s 后进入 done。 */
	checkHold: 1600,
} as const;

// ---------------------------------------------------------------------------
// 主题映射：--stage-* → Pally 令牌
// ---------------------------------------------------------------------------

/** 原组件外部的七个舞台变量，映射到 `kit.tsx::T`。 */
export const BP_STAGE = {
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

function hexRgb(hex: string): [number, number, number] {
	const h = hex.replace("#", "");
	const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h.slice(0, 6);
	const n = parseInt(full, 16) || 0;
	return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function alpha(hex: string, a: number): string {
	const [r, g, b] = hexRgb(hex);
	return `rgba(${r}, ${g}, ${b}, ${a})`;
}

/** 票面配色（原 `--tk-*` 常量，全部由令牌派生）。 */
const BP = {
	surface: T.surface,
	fg: T.foreground,
	muted: T.muted,
	border: T.border,
	accent: T.accent,
	onAccent: T.accentFg,
	/** `--tk-divider: color-mix(stage-border 70%, transparent)` */
	divider: alpha(T.border, 0.7),
	/** `--tk-chip: rgba(0,0,0,.04)` */
	chip: alpha(T.foreground, 0.04),
	/** `--tk-chip-hover: rgba(0,0,0,.06)` */
	chipHover: alpha(T.foreground, 0.06),
	/** `--tk-ok-fill` / `--tk-ok-ink` → success soft 档 */
	okFill: T.successSoft,
	okInk: T.successSoftFg,
	/** `--tk-late-fill` / `--tk-late-ink` → warning soft 档 */
	lateFill: T.warningSoft,
	lateInk: T.warningSoftFg,
	/** `--tk-cta-shadow` */
	ctaShadow: "0 1px 2px 0 rgba(0,0,0,0.2)",
	/** 票卡投影 */
	cardShadow:
		"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
	/** 航线虚线与圆点 */
	line: alpha(T.muted, 0.45),
	dot: alpha(T.muted, 0.7),
} as const;

// ---------------------------------------------------------------------------
// 样式
// ---------------------------------------------------------------------------

const BP_CARD: ViewStyle = {
	position: "relative",
	width: 300,
	borderRadius: 24,
	backgroundColor: BP.surface,
	overflow: "hidden",
	boxShadow: BP.cardShadow,
};

const BP_TOP: ViewStyle = { paddingTop: 24, paddingHorizontal: 24, paddingBottom: 12 };
const BP_HEAD: ViewStyle = {
	flexDirection: "row",
	alignItems: "center",
	justifyContent: "space-between",
	gap: 12,
	marginBottom: 16,
};
const BP_FLIGHT: TextStyle = { fontSize: 12, lineHeight: 16, color: BP.muted, flex: 1, numberOfLines: 1 };
const BP_BADGE: ViewStyle = {
	flexDirection: "row",
	alignItems: "center",
	justifyContent: "center",
	height: 18,
	paddingHorizontal: 6,
	borderRadius: 50,
	transitionProperty: "background-color, color, box-shadow",
	transitionDuration: BP_MOTION.colorFadeDur,
	transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
	cursor: "pointer",
};
const BP_BADGE_TEXT: TextStyle = { fontSize: 11, lineHeight: 16, fontWeight: "500" };

const BP_ROUTE: ViewStyle = { flexDirection: "row", alignItems: "flex-start", gap: 8 };
const BP_END: ViewStyle = { flexDirection: "column", flex: "none" };
const BP_END_RIGHT: ViewStyle = { flexDirection: "column", flex: "none", alignItems: "flex-end" };
const BP_CODE: TextStyle = { fontSize: 40, lineHeight: 48, fontWeight: "500", color: BP.fg };
const BP_CITY: TextStyle = { fontSize: 12, lineHeight: 16, color: BP.muted, numberOfLines: 1 };
const BP_TIME: TextStyle = { marginTop: 8, fontSize: 13, lineHeight: 20, color: BP.fg };

const BP_PATH: ViewStyle = {
	flex: 1,
	minWidth: 0,
	flexDirection: "column",
	alignItems: "center",
	paddingTop: 16,
};
const BP_LINE: ViewStyle = { flexDirection: "row", alignItems: "center", gap: 4, width: "100%" };
const BP_DOT: ViewStyle = {
	width: 6,
	height: 6,
	borderRadius: 3,
	boxShadow: `inset 0 0 0 1.5px ${BP.dot}`,
};
const BP_DASH_ROW: ViewStyle = {
	flex: 1,
	flexDirection: "row",
	justifyContent: "space-between",
	alignItems: "center",
	overflow: "hidden",
};
const BP_DASH: ViewStyle = { width: 3, height: 1, backgroundColor: BP.line };
const BP_DUR: TextStyle = { marginTop: 8, fontSize: 12, lineHeight: 16, color: BP.muted, numberOfLines: 1 };

const BP_PERF: ViewStyle = { position: "relative", height: 24 };
const BP_NOTCH: ViewStyle = {
	position: "absolute",
	top: 2,
	width: 20,
	height: 20,
	borderRadius: 10,
	backgroundColor: BP_STAGE.bg,
	boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.04)",
};
const BP_PERF_ROW: ViewStyle = {
	position: "absolute",
	left: 20,
	right: 20,
	top: 12,
	flexDirection: "row",
	justifyContent: "space-between",
	overflow: "hidden",
};

const BP_BOTTOM: ViewStyle = { paddingTop: 12, paddingHorizontal: 24, paddingBottom: 24 };
const BP_GRID: ViewStyle = { flexDirection: "row", gap: 8 };
const BP_GRID_CELL: ViewStyle = { flex: 1, minWidth: 0, flexDirection: "column" };
const BP_DT: TextStyle = { fontSize: 12, lineHeight: 16, color: BP.muted };
const BP_DD: TextStyle = { fontSize: 13, lineHeight: 20, color: BP.fg, numberOfLines: 1 };
const BP_DIVIDER: ViewStyle = {
	height: 1,
	marginVertical: 16,
	backgroundImage: `linear-gradient(90deg, rgba(0,0,0,0), ${BP.divider} 20%, ${BP.divider} 80%, rgba(0,0,0,0))`,
};

const BP_PASS: ViewStyle = { flexDirection: "row", alignItems: "center", gap: 12 };
const BP_AVATAR: ViewStyle = {
	width: 32,
	height: 32,
	borderRadius: 16,
	alignItems: "center",
	justifyContent: "center",
	backgroundColor: "#D8E8F3",
	boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.02)",
};
const BP_AVATAR_TEXT: TextStyle = { fontSize: 13, lineHeight: 16, fontWeight: "500", color: "#222A54" };
const BP_PASS_TXT: ViewStyle = { flex: 1, minWidth: 0, flexDirection: "column" };
const BP_NAME: TextStyle = { fontSize: 13, lineHeight: 20, color: BP.fg, numberOfLines: 1 };
const BP_META: TextStyle = { fontSize: 12, lineHeight: 16, color: BP.muted, numberOfLines: 1 };

const BP_CTA: ViewStyle = {
	flex: "none",
	flexDirection: "row",
	alignItems: "center",
	height: 36,
	paddingRight: 12,
	borderRadius: 40,
	transitionProperty: "transform, background-color, color, box-shadow",
	transitionDuration: BP_MOTION.pressDur,
	transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
	cursor: "pointer",
};
const BP_CTA_TEXT: TextStyle = { fontSize: 13, lineHeight: 20, fontWeight: "500" };
const BP_CTA_ICON: ViewStyle = { height: 16, overflow: "hidden" };

const FOCUS_ON_CARD: ViewStyle = {
	boxShadow: `0 0 0 2px ${BP.surface}, 0 0 0 4px ${BP.accent}`,
};

const ROUTE_DASHES = Array.from({ length: 9 }, (_, i) => i);
const PERF_DASHES = Array.from({ length: 22 }, (_, i) => i);
const TIME_STYLE: TextStyle = { fontSize: 13, lineHeight: 20, color: BP.fg };

type CheckState = "idle" | "loading" | "done";

/** 航段（登机牌上的起 / 降机场）。 */
export interface BoardingStop {
	code: string;
	city: string;
	time: string;
}

/** 登机牌票面数据；画廊不传时用下面这张演示票。 */
export interface BoardingData {
	/** 航班号（TA 482）。 */
	flight: string;
	/** 日期文案（6月12日 周三）。 */
	date: string;
	from: BoardingStop;
	to: BoardingStop;
	/** 飞行时长（5h 20m）。 */
	duration: string;
	gate: string;
	seat: string;
	/** 登机时间。 */
	board: string;
	/** 登机区域。 */
	zone: string;
	passenger: { name: string; initials: string };
	/** 舱位（经济舱）。 */
	cabin: string;
	/** 延误时的时刻（未提供则沿用原时刻）。 */
	delayedTimes?: { dep: string; arr: string; boards: string };
	/** 初始状态。 */
	status?: "on-time" | "delayed";
}

const BP_DEFAULT_DATA: BoardingData = {
	flight: "TA 482",
	date: "6月12日 周三",
	from: { code: "SFO", city: "旧金山", time: "08:45" },
	to: { code: "JFK", city: "纽约", time: "17:05" },
	duration: "5h 20m",
	gate: "B12",
	seat: "14A",
	board: "08:05",
	zone: "2",
	passenger: { name: "Maya Chen", initials: "MC" },
	cabin: "经济舱",
	delayedTimes: { dep: "09:25", arr: "17:45", boards: "08:45" },
};

function labelFor(state: CheckState): string {
	return state === "idle" ? "值机" : state === "loading" ? "正在值机" : "已值机";
}

// ---------------------------------------------------------------------------
// 数字 pop-in：只有变化的位重新进入（共同前缀原位不动）
// ---------------------------------------------------------------------------

function Digits(props: { value: () => string; style?: TextStyle }) {
	let prev: string | null = null;
	const chars = signal<string[]>([]);
	const same = signal(0);
	const gen = signal(0);

	let genSeq = 0;
	effect(() => {
		const v = props.value();
		if (prev === null) {
			prev = v;
			chars.set(v.split(""));
			same.set(v.length);
			gen.set(++genSeq);
			return;
		}
		if (prev === v) return;
		const old = prev;
		prev = v;
		let n = 0;
		while (n < old.length && n < v.length && old[n] === v[n]) n++;
		chars.set(v.split(""));
		same.set(n);
		gen.set(++genSeq);
	});

	return (
		<View style={{ flexDirection: "row", alignItems: "center" }}>
			<Each of={[gen()]} key={(g) => g}>
				{() => {
					const list = chars();
					const keep = same();
					const off = reduceMotion();
					return list.map((ch, i) => {
						const style = props.style ?? TIME_STYLE;
						if (i < keep || off) return <Text style={style}>{ch}</Text>;
						const p = createAnimatedValue(0);
						const fromEnd = list.length - 1 - i;
						const delay =
							fromEnd === 1
								? BP_MOTION.digitStagger
								: fromEnd === 0
									? BP_MOTION.digitStagger * 2
									: 0;
						void p.timing(1, {
							duration: BP_MOTION.digitDur,
							delay,
							easing: BP_MOTION.digitEase,
						});
						return (
							<View style={{ position: "relative" }}>
								<Text
									style={{
										...style,
										opacity: p,
										transform: [
											{ translateY: p.sub(1).mul(-BP_MOTION.digitDistance) },
										],
									}}
								>
									{ch}
								</Text>
							</View>
						);
					});
				}}
			</Each>
		</View>
	);
}

// ---------------------------------------------------------------------------
// 组件
// ---------------------------------------------------------------------------

export function BoardingPass(props: {
	/** 票面数据；缺省用画廊演示票。 */
	data?: BoardingData;
	/** 初始状态。 */
	initialState?: CheckState;
	/** 起飞延误状态（受控可选：不传则组件自己切）。 */
	delayed?: boolean;
	onToggleStatus?: (delayed: boolean) => void;
	/** loading 结束、进入 done 时回调。 */
	onCheckIn?: () => void;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}) {
	const medium = isMediumWidget(props.size);
	const d = props.data ?? BP_DEFAULT_DATA;
	const initial = props.initialState ?? "idle";
	const state = signal<CheckState>(initial);
	const internalDelayed = signal(d.status === "delayed");
	const delayed = () => props.delayed ?? internalDelayed();

	// -- 徽标文字：150ms 退出（上移 4px / blur），换字后从下 4px 进入。
	const badgeText = signal(delayed() ? "延误" : "准点");
	const badgeP = createAnimatedValue(1);
	const badgeY = createAnimatedValue(0);
	let badgeTimer = 0;

	// -- CTA 标签：共同前后缀原位，只有差异段交叉淡入 / 淡出。
	const labPrefix = signal("值机");
	const labSuffix = signal("");
	const labOld = signal("");
	const labNew = signal("");
	const labGen = signal(0);
	const labP = createAnimatedValue(1);
	let labPrev = labelFor(initial);
	let labTimer = 0;

	// -- CTA 图标：spinner ↔ check，250ms ease-in-out，起始 scale .25。
	const iconVisible = createAnimatedValue(initial === "idle" ? 0 : 1);
	const iconDone = createAnimatedValue(initial === "done" ? 1 : 0);
	const spin = createAnimatedValue(0);

	const checkTimer = { id: 0 };

	const still = () => reduceMotion();
	const press = (scale: number): ViewStyle | undefined =>
		still() ? undefined : { transform: [{ scale }] };

	// spinner：800ms 线性无限；reduced motion 放慢到 1600ms（原 CSS 同款）。
	effect(() => {
		const off = reduceMotion();
		spin.set(0);
		void spin.keyframes([0, 360], {
			duration: off ? BP_MOTION.spinnerReducedDur : BP_MOTION.spinnerDur,
			iterations: "infinite",
			easing: "linear",
		});
	});

	effect(() => {
		const s = state();
		const off = still();
		const visible = s === "idle" ? 0 : 1;
		const done = s === "done" ? 1 : 0;
		if (off) {
			iconVisible.set(visible);
			iconDone.set(done);
		} else {
			void iconVisible.timing(visible, {
				duration: BP_MOTION.iconSwapDur,
				easing: BP_MOTION.iconSwapEase,
			});
			void iconDone.timing(done, {
				duration: BP_MOTION.iconSwapDur,
				easing: BP_MOTION.iconSwapEase,
			});
		}
	});

	effect(() => () => {
		clearTimeout(badgeTimer);
		clearTimeout(labTimer);
		clearTimeout(checkTimer.id);
	});

	// -- 徽标交换
	const swapBadge = (next: string) => {
		if (still()) {
			badgeText.set(next);
			return;
		}
		clearTimeout(badgeTimer);
		void badgeP.timing(0, { duration: BP_MOTION.textSwapDur, easing: BP_MOTION.textSwapEase });
		void badgeY.timing(-BP_MOTION.textSwapTranslateY, {
			duration: BP_MOTION.textSwapDur,
			easing: BP_MOTION.textSwapEase,
		});
		badgeTimer = setTimeout(() => {
			badgeText.set(next);
			badgeY.set(BP_MOTION.textSwapTranslateY);
			badgeP.set(0);
			void badgeP.timing(1, { duration: BP_MOTION.textSwapDur, easing: BP_MOTION.textSwapEase });
			void badgeY.timing(0, { duration: BP_MOTION.textSwapDur, easing: BP_MOTION.textSwapEase });
		}, BP_MOTION.textSwapDur);
	};

	const toggleStatus = () => {
		const next = !delayed();
		if (props.delayed === undefined) internalDelayed.set(next);
		props.onToggleStatus?.(next);
		swapBadge(next ? "延误" : "准点");
	};

	// -- CTA 标签 morph
	const morphLabel = (next: string) => {
		if (labPrev === next) return;
		const prev = labPrev;
		labPrev = next;
		let a = 0;
		while (a < prev.length && a < next.length && prev[a] === next[a]) a++;
		let b = 0;
		while (b < prev.length - a && b < next.length - a && prev[prev.length - 1 - b] === next[next.length - 1 - b]) b++;
		clearTimeout(labTimer);
		labPrefix.set(next.slice(0, a));
		labSuffix.set(next.slice(next.length - b));
		if (still()) {
			labOld.set("");
			labNew.set("");
			return;
		}
		labOld.set(prev.slice(a, prev.length - b));
		labNew.set(next.slice(a, next.length - b));
		labGen.set(labGen() + 1);
		labP.set(0);
		void labP.timing(1, { duration: BP_MOTION.textMorphDur, easing: BP_MOTION.textMorphEase });
		labTimer = setTimeout(() => {
			labOld.set("");
			labNew.set("");
		}, BP_MOTION.textMorphDur + 40);
	};

	const applyState = (next: CheckState) => {
		if (!still()) {
			LayoutAnimation.configureNext({
				duration: BP_MOTION.resizeDur,
				update: { type: "easeInEaseOut" },
			});
		}
		state.set(next);
		morphLabel(labelFor(next));
	};

	const onCta = () => {
		if (state() === "loading") return;
		if (state() === "done") {
			applyState("idle");
			return;
		}
		applyState("loading");
		checkTimer.id = setTimeout(() => {
			applyState("done");
			props.onCheckIn?.();
		}, BP_MOTION.checkHold);
	};

	// -- 时间（Delayed 时三处一起换）
	const dep = () => (delayed() ? (d.delayedTimes?.dep ?? d.from.time) : d.from.time);
	const arr = () => (delayed() ? (d.delayedTimes?.arr ?? d.to.time) : d.to.time);
	const boards = () => (delayed() ? (d.delayedTimes?.boards ?? d.board) : d.board);

	const badgeFill = delayed() ? BP.lateFill : BP.okFill;
	const badgeInk = delayed() ? BP.lateInk : BP.okInk;
	const ctaFg = () => (state() === "done" ? BP.fg : BP.onAccent);

	const spinnerLayer = (p: AnimatedNode) => (
		<View
			style={{
				width: 16,
				height: 16,
				alignItems: "center",
				justifyContent: "center",
				opacity: p,
				transform: [{ scale: p.mul(1 - BP_MOTION.iconSwapStartScale).add(BP_MOTION.iconSwapStartScale) }],
			}}
		>
			<View
				style={{
					width: 14,
					height: 14,
					borderRadius: 7,
					borderWidth: 2,
					borderColor: alpha(BP.onAccent, 0.35),
					borderTopColor: BP.onAccent,
					transform: [{ rotate: spin }],
				}}
			/>
		</View>
	);

	const checkLayer = (p: AnimatedNode) => (
		<View
			style={{
				position: "absolute",
				left: 0,
				top: 0,
				width: 16,
				height: 16,
				alignItems: "center",
				justifyContent: "center",
				opacity: p,
				transform: [{ scale: p.mul(1 - BP_MOTION.iconSwapStartScale).add(BP_MOTION.iconSwapStartScale) }],
			}}
		>
			<Icons name="check" size={16} color={BP.fg} weight={3} />
		</View>
	);

	return (
		<View
			testID={props.testID ?? "boarding-pass"}
			role="group"
			accessibilityLabel={`登机牌，${d.from.city}到${d.to.city}`}
			style={{
				...BP_CARD,
				...widgetFrameStyle(props.size, props.width),
				flexDirection: medium ? "row" : "column",
				justifyContent: "space-between",
			}}
		>
			<View style={{ ...BP_TOP, flex: medium ? 1 : undefined, justifyContent: medium ? "space-between" : undefined, paddingVertical: medium ? 20 : 12, paddingHorizontal: medium ? 22 : 18 }}>
				<View style={BP_HEAD}>
					<Text style={BP_FLIGHT}>{`${d.flight} · ${d.date}`}</Text>
					<Button
						onPress={toggleStatus}
						accessibilityLabel={`${delayed() ? "延误" : "准点"}，切换航班状态`}
						style={{
							...BP_BADGE,
							backgroundColor: badgeFill,
							boxShadow: `0 1px 3px rgba(0,0,0,0.04), inset 0 0 0 1px ${alpha(badgeInk, 0.14)}, inset 0 -1px 0 0 ${alpha(badgeInk, 0.1)}`,
						}}
						activeStyle={press(BP_MOTION.pressScale)}
						focusStyle={FOCUS_ON_CARD}
					>
						<Text
							style={{
								...BP_BADGE_TEXT,
								color: badgeInk,
								opacity: badgeP,
								transform: [{ translateY: badgeY }],
							}}
						>
							{badgeText()}
						</Text>
					</Button>
				</View>

				<View style={BP_ROUTE}>
					<View style={BP_END}>
						<Text style={BP_CODE}>{d.from.code}</Text>
						<Text style={BP_CITY}>{d.from.city}</Text>
						<View style={{ marginTop: 8 }}>
							<Digits value={dep} style={TIME_STYLE} />
						</View>
					</View>

					<View style={BP_PATH} accessibilityElementsHidden>
						<View style={BP_LINE}>
							<View style={BP_DOT} />
							<View style={BP_DASH_ROW}>
								<Each of={ROUTE_DASHES} key={(i) => i}>
									{() => <View style={BP_DASH} />}
								</Each>
							</View>
							<Icons name="plane" size={16} color={BP.muted} weight={2.25} />
							<View style={BP_DASH_ROW}>
								<Each of={ROUTE_DASHES} key={(i) => i}>
									{() => <View style={BP_DASH} />}
								</Each>
							</View>
							<View style={BP_DOT} />
						</View>
						<Text style={BP_DUR}>{d.duration}</Text>
					</View>

					<View style={BP_END_RIGHT}>
						<Text style={BP_CODE}>{d.to.code}</Text>
						<Text style={BP_CITY}>{d.to.city}</Text>
						<View style={{ marginTop: 8 }}>
							<Digits value={arr} style={TIME_STYLE} />
						</View>
					</View>
				</View>
			</View>

			<If
				when={medium}
				else={
					<View style={{ ...BP_PERF, height: 12 }} accessibilityElementsHidden>
						<View style={{ ...BP_NOTCH, left: -10 }} />
						<View style={BP_PERF_ROW}>
							<Each of={PERF_DASHES} key={(i) => i}>
								{() => <View style={{ width: 4, height: 1, backgroundColor: BP.border }} />}
							</Each>
						</View>
						<View style={{ ...BP_NOTCH, right: -10 }} />
					</View>
				}
			>
				<View style={{ width: 1, marginVertical: 18, backgroundColor: BP.border }} />
			</If>

			<View style={{ ...BP_BOTTOM, width: medium ? 264 : undefined, flexShrink: 0, justifyContent: "space-between", paddingVertical: medium ? 20 : 12, paddingHorizontal: medium ? 22 : 18 }}>
				<View style={BP_GRID}>
					<View style={BP_GRID_CELL}>
						<Text style={BP_DT}>登机口</Text>
						<Text style={BP_DD}>{d.gate}</Text>
					</View>
					<View style={BP_GRID_CELL}>
						<Text style={BP_DT}>座位</Text>
						<Text style={BP_DD}>{d.seat}</Text>
					</View>
					<View style={BP_GRID_CELL}>
						<Text style={BP_DT}>登机</Text>
						<Digits value={boards} style={BP_DD} />
					</View>
					<View style={BP_GRID_CELL}>
						<Text style={BP_DT}>区域</Text>
						<Text style={BP_DD}>{d.zone}</Text>
					</View>
				</View>

				<View style={BP_DIVIDER} />

				<View style={BP_PASS}>
					<View style={BP_AVATAR} accessibilityLabel={d.passenger.name}>
						<Text style={BP_AVATAR_TEXT}>{d.passenger.initials}</Text>
					</View>
					<View style={BP_PASS_TXT}>
						<Text style={BP_NAME}>{d.passenger.name}</Text>
						<Text style={BP_META}>{d.cabin}</Text>
					</View>

					<Button
						onPress={onCta}
						accessibilityLabel={state() === "idle" ? "开始值机" : labelFor(state())}
						style={{
							...BP_CTA,
							paddingLeft: state() === "idle" ? 12 : 10,
							backgroundColor: state() === "done" ? BP.chip : BP.accent,
							boxShadow: state() === "done" ? "none" : BP.ctaShadow,
						}}
						hoverStyle={
							state() === "done"
								? { backgroundColor: BP.chipHover }
								: state() === "idle"
									? { backgroundColor: T.accentHover }
									: {}
						}
						activeStyle={press(BP_MOTION.pressScale)}
						focusStyle={FOCUS_ON_CARD}
					>
						<View
							style={{
								...BP_CTA_ICON,
								width: state() === "idle" ? 0 : 16,
								marginRight: state() === "idle" ? 0 : 6,
								opacity: iconVisible,
							}}
						>
							{spinnerLayer(iconVisible.sub(1).mul(-1))}
							{checkLayer(iconDone)}
						</View>
						<View style={{ flexDirection: "row", alignItems: "baseline" }}>
							<Text style={{ ...BP_CTA_TEXT, color: ctaFg() }}>{labPrefix()}</Text>
							<If when={labOld() !== "" || labNew() !== ""}>
								<View style={{ position: "relative" }}>
									<Each of={[labGen()]} key={(g) => g}>
										{() => (
											<View>
												<Text style={{ ...BP_CTA_TEXT, color: ctaFg(), opacity: labP }}>
													{labNew()}
												</Text>
												<View style={{ position: "absolute", left: 0, top: 0 }}>
													<Text
														style={{
															...BP_CTA_TEXT,
															color: ctaFg(),
															opacity: labP.sub(1).mul(-1),
														}}
													>
														{labOld()}
													</Text>
												</View>
											</View>
										)}
									</Each>
								</View>
							</If>
							<Text style={{ ...BP_CTA_TEXT, color: ctaFg() }}>{labSuffix()}</Text>
						</View>
					</Button>
				</View>
			</View>
		</View>
	);
}
