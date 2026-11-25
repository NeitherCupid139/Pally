// HeartRateCard —— 心率卡：实时心电波形扫过网格、bpm 逐位弹入、区间菜单
//（transitions.dev「Heart Rate Monitor」的 NSH 复刻）。
//
// 移植到 Pally 的 NSH（[nsh.dev](https://nsh.dev/)）TSX 时，下面这些是仓库现状
// 决定的适配（与 `kit-focus.tsx` / `kit-stock.tsx` 同一条路径）：
// 1. 没有 DOM / SVG 动画：心电图改成 `<Canvas>` 逐帧自绘（同 `kit-stock.tsx`），
//    网格与波形按 260×80 逻辑坐标画；扫掠用 `setLineDash` + 一个 30→-100 的
//    `createAnimatedValue().keyframes()`（线性无限循环），宿主逐帧重放、不跑 JS。
// 2. `filter` 不参与原生过渡：bpm 数字的 blur 用「清晰层 + 静态模糊层反向淡入」
//    近似（同 C-74 / C-75），时长、错峰与曲线不变。
// 3. 下拉菜单用套件 `KitPopover`（层 1 Overlay，点外部 / ESC 收起），内容层自己
//    做 250ms 打开（scale .97 → 1）与 150ms 收起（scale → .99）的缩放 + 淡出；
//    原 CSS 的 pointer-events 档在关闭动画期间同步关掉。
// 4. 按钮按压沿用 NSH 原生按压态（`activeStyle`），缩放 0.95 与 150ms 曲线保留；
//    减少动态时不动画、不缩放。
// 5. `--stage-*` 映射到 Pally 令牌（`HR_STAGE`）：卡片拿 `surface`、文字拿
//    `foreground` / `muted`、网格拿 `border`、焦点环拿 `accent`；心跳色是组件
//    自身的 `--pulse`，保留 `#EC4A4A`。
//
// 原 CSS 的 `@motion` 契约（数值逐条落地在 `HR_MOTION` / `HR_EASE`）：
//  [Menu open] 250ms / cubic-bezier(.22,1,.36,1) / scale .97
//  [Menu close] 150ms / cubic-bezier(.22,1,.36,1) / scale .99
//  [Number pop-in] 500ms / cubic-bezier(.34,1.45,.64,1) / 8px / 70ms / blur 2px
//  [ECG sweep] 2.4s（静息）/ 1.4s（活动）/ linear
//  [Button press] 150ms / cubic-bezier(.22,1,.36,1) / scale .95

import {
	Canvas,
	Path2D,
	Text,
	View,
	createAnimatedValue,
	effect,
	reduceMotion,
	signal,
	type AnimatedValue,
	type CanvasRenderingContext2D,
	type TextStyle,
	type ViewRef,
	type ViewStyle,
} from "nsh";
import { Button } from "nsh/base";
import { DemoBlock, KitPopover, T } from "./kit";
import { Icons } from "../Icons";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

// ---------------------------------------------------------------------------
// 动效常量：CSS 自定义属性逐一落地
// ---------------------------------------------------------------------------

type HeartBezier = [number, number, number, number];

export const HR_EASE = {
	/** --dropdown-ease / --ease-smooth-out */
	smoothOut: [0.22, 1, 0.36, 1] as HeartBezier,
	/** --digit-ease（带回弹的超调曲线） */
	digitPop: [0.34, 1.45, 0.64, 1] as HeartBezier,
	/** --ease-linear */
	linear: "linear" as const,
} as const;

export const HR_MOTION = {
	menuOpenDur: 250,
	menuCloseDur: 150,
	menuPreScale: 0.97,
	menuClosingScale: 0.99,
	menuEase: HR_EASE.smoothOut,
	digitDur: 500,
	digitDistance: 8,
	digitStagger: 70,
	digitBlur: 2,
	digitEase: HR_EASE.digitPop,
	digitDirX: 0,
	digitDirY: 1,
	/** [ECG sweep] 时长（静息 / 活动）。 */
	ecgRestingMs: 2400,
	ecgActiveMs: 1400,
	/** 扫掠的虚线 / 间隔，按路径总长的比例（原 SVG 用 `pathLength="100"`）。 */
	ecgDash: [0.3, 1] as [number, number],
	ecgFrom: 0.3,
	ecgTo: -1,
	pressScale: 0.95,
	pressDur: 150,
	pressEase: HR_EASE.smoothOut,
} as const;

// ---------------------------------------------------------------------------
// 舞台令牌：--stage-* → Pally 令牌
// ---------------------------------------------------------------------------

export const HR_STAGE = {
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

/** --pulse（心跳波形；不随主题变）。 */
export const HR_PULSE = "#EC4A4A";

const HR_CARD_SHADOW =
	"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)";
const HR_BTN_SHADOW =
	"0 1px 3px 0 rgba(0,0,0,0.04), inset 0 0 0 1px rgba(0,0,0,0.08), inset 0 -1px 0 0 rgba(0,0,0,0.08)";
const HR_MENU_SHADOW =
	"0 4px 42px rgba(0,0,0,0.06), 0 2px 6px rgba(0,0,0,0.05), 0 0 0 1px rgba(0,0,0,0.06)";

const HR_CARD: ViewStyle = {
	width: 300,
	maxWidth: "100%",
	paddingTop: 16,
	paddingHorizontal: 16,
	paddingBottom: 24,
	borderRadius: 24,
	backgroundColor: HR_STAGE.surface,
	boxShadow: HR_CARD_SHADOW,
};
const HR_TOP: ViewStyle = {
	flexDirection: "row",
	alignItems: "center",
	justifyContent: "space-between",
};
const HR_TITLE: TextStyle = {
	flex: 1,
	textAlign: "center",
	fontSize: 13,
	lineHeight: 20,
	color: HR_STAGE.muted,
};
const HR_BTN: ViewStyle = {
	width: 32,
	height: 32,
	borderRadius: 16,
	alignItems: "center",
	justifyContent: "center",
	backgroundColor: HR_STAGE.surface,
	boxShadow: HR_BTN_SHADOW,
};
const HR_NUM: ViewStyle = {
	flexDirection: "row",
	alignItems: "flex-end",
	justifyContent: "center",
	gap: 8,
	marginTop: 16,
	marginBottom: 8,
};
const HR_DIGITS: TextStyle = {
	fontSize: 60,
	lineHeight: 70,
	fontWeight: "500",
	color: HR_STAGE.fg,
	fontVariant: ["tabular-nums"],
};
const HR_UNIT: TextStyle = {
	fontSize: 16,
	lineHeight: 22,
	color: HR_STAGE.muted,
	marginBottom: 10,
};
const HR_CHART_BOX: ViewStyle = {
	borderRadius: 12,
	backgroundColor: T.hoverTint,
	paddingVertical: 8,
	overflow: "hidden",
};
const HR_SECTION: ViewStyle = { marginTop: 16, paddingHorizontal: 8 };

const CHART_W = 260;
const CHART_H = 80;
/** 原 SVG 的折线（M / H / L）；Canvas 里统一按折线段画，并据此算路径总长。 */
const ECG_POINTS: [number, number][] = [
	[0, 40], [40, 40], [46, 40], [52, 12], [58, 62], [64, 40], [70, 44], [76, 40],
	[120, 40], [126, 40], [132, 12], [138, 62], [144, 40], [150, 44], [156, 40],
	[200, 40], [206, 40], [212, 12], [218, 62], [224, 40], [230, 44], [236, 40],
	[260, 40],
];
const ECG_PATH = ECG_POINTS.map(([x, y], i) => `${i === 0 ? "M" : "L"}${x} ${y}`).join(" ");
/** 折线总长（原 `pathLength=100` 的归一化基准）。 */
const ECG_LEN = ECG_POINTS.reduce((sum, p, i) => {
	if (i === 0) return sum;
	const [x0, y0] = ECG_POINTS[i - 1];
	return sum + Math.hypot(p[0] - x0, p[1] - y0);
}, 0);

// ---------------------------------------------------------------------------
// bpm 数字：每位一条 pop-in，共同前缀跳过，末两位 70 / 140ms 错开
// ---------------------------------------------------------------------------

function BpmDigits(props: { value: () => number; still: () => boolean }) {
	const txt = signal(`${props.value()}`);
	const gen = signal(0);
	const same = signal(0);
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
				const off = props.still();
				const ps = str.split("").map((_, i) => {
					const p = createAnimatedValue(off || i < same() ? 1 : 0);
					if (!off && i >= same()) {
						const delay =
							i === str.length - 2
								? HR_MOTION.digitStagger
								: i === str.length - 1
									? HR_MOTION.digitStagger * 2
									: 0;
						void p.keyframes([{ offset: 0, value: 0 }, { offset: 1, value: 1 }], {
							duration: HR_MOTION.digitDur,
							delay,
							easing: HR_MOTION.digitEase,
						});
					}
					return p;
				});
				const layer = (blurred: boolean) => (
					<View style={{ flexDirection: "row" }}>
						{str.split("").map((ch, i) => (
							<Text
								style={{
									...HR_DIGITS,
									opacity: blurred ? ps[i].sub(1).mul(-1) : ps[i],
									transform: [
										{
											translateX: ps[i]
												.sub(1)
												.mul(-HR_MOTION.digitDistance * HR_MOTION.digitDirX),
										},
										{
											translateY: ps[i]
												.sub(1)
												.mul(-HR_MOTION.digitDistance * HR_MOTION.digitDirY),
										},
									],
									...(blurred ? { filter: `blur(${HR_MOTION.digitBlur}px)` } : {}),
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
// 心电网格 + 扫掠波形
// ---------------------------------------------------------------------------

function drawGrid(cx: CanvasRenderingContext2D, w: number, h: number) {
	cx.lineWidth = 1;
	cx.strokeStyle = HR_STAGE.border;
	const cols = w > 280 ? 12 : 10;
	const rows = h > 120 ? 6 : 4;
	for (let i = 1; i < cols; i++) {
		cx.beginPath();
		cx.moveTo((i * w) / cols, 0);
		cx.lineTo((i * w) / cols, h);
		cx.stroke();
	}
	for (let j = 1; j < rows; j++) {
		cx.beginPath();
		cx.moveTo(0, (j * h) / rows);
		cx.lineTo(w, (j * h) / rows);
		cx.stroke();
	}
}

function drawTrail(cx: CanvasRenderingContext2D, dash: AnimatedValue | null, w: number, h: number) {
	cx.save();
	cx.scale(w / CHART_W, h / CHART_H);
	const path = new Path2D(ECG_PATH);
	cx.lineWidth = 2;
	cx.lineCap = "round";
	cx.lineJoin = "round";
	cx.strokeStyle = HR_PULSE;
	if (dash) {
		cx.setLineDash([
			ECG_LEN * HR_MOTION.ecgDash[0],
			ECG_LEN * HR_MOTION.ecgDash[1],
		]);
		cx.lineDashOffset = dash;
	} else {
		cx.setLineDash([]);
	}
	cx.stroke(path);
	cx.restore();
}

// ---------------------------------------------------------------------------
// 卡片
// ---------------------------------------------------------------------------

export type HeartRange = "resting" | "active";

export interface HeartRateCardProps {
	onBack?: () => void;
	/** 初始区间（默认静息）。 */
	initialMode?: HeartRange;
	/** 初始 bpm（默认 72，落在静息区间）。 */
	defaultBpm?: number;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
}

const RANGES: Record<HeartRange, [number, number]> = {
	resting: [64, 82],
	active: [105, 128],
};

export function HeartRateCard(props: HeartRateCardProps) {
	const mode = signal<HeartRange>(props.initialMode ?? "resting");
	const bpm = signal(props.defaultBpm ?? 72);
	const ecgGen = signal(0);
	const menuMounted = signal(false);
	const menuClosing = signal(false);
	const menuP = createAnimatedValue(0);
	const menuAnchor = signal<ViewRef | null>(null);
	const still = () => reduceMotion();
	let closeTimer: any;

	const range = () => RANGES[mode()];
	const tick = () => {
		const [lo, hi] = range();
		let n = lo + Math.floor(Math.random() * (hi - lo));
		if (n === bpm()) n++;
		bpm.set(n);
	};

	// 3.2s 一次自动读数；区间切换时立即补一次（效果随 mode 重建）。
	effect(() => {
		void mode();
		const timer = setInterval(tick, 3200);
		return () => clearInterval(timer);
	});
	effect(() => () => clearTimeout(closeTimer));

	const pick = (next: HeartRange) => {
		if (next !== mode()) {
			mode.set(next);
			ecgGen.update((g) => g + 1);
		}
		tick();
		closeMenu();
	};

	const openMenu = () => {
		clearTimeout(closeTimer);
		menuClosing.set(false);
		menuMounted.set(true);
		if (still()) {
			menuP.set(1);
			return;
		}
		menuP.set(0);
		void menuP.timing(1, { duration: HR_MOTION.menuOpenDur, easing: HR_MOTION.menuEase });
	};
	const closeMenu = () => {
		if (!menuMounted()) return;
		clearTimeout(closeTimer);
		menuClosing.set(true);
		if (still()) {
			menuP.set(0);
			menuMounted.set(false);
			menuClosing.set(false);
			return;
		}
		void menuP.timing(0, { duration: HR_MOTION.menuCloseDur, easing: HR_MOTION.menuEase });
		closeTimer = setTimeout(() => {
			menuMounted.set(false);
			menuClosing.set(false);
		}, HR_MOTION.menuCloseDur);
	};

	/** 圆形图标钮：按压 0.95 / 150ms，减少动态时不缩放。 */
	const iconBtn = (icon: "chevron-left" | "ellipsis", label: string, onPress: () => void, expanded?: boolean) => (
		<Button
			onPress={onPress}
			accessibilityLabel={label}
			selected={expanded}
			style={{
				...HR_BTN,
				...(still()
					? {}
					: {
							transitionProperty: "transform",
							transitionDuration: HR_MOTION.pressDur,
							transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
						}),
			}}
			activeStyle={{ transform: [{ scale: still() ? 1 : HR_MOTION.pressScale }] }}
			focusStyle={{ boxShadow: `0 0 0 2px ${HR_STAGE.surface}, 0 0 0 4px ${HR_STAGE.accent}` }}
		>
			<Icons name={icon} size={16} color={HR_STAGE.fg} />
		</Button>
	);

	const menuItem = (next: HeartRange, label: string) => (
		<Button
			onPress={() => pick(next)}
			accessibilityLabel={label}
			style={{
				width: "100%",
				height: 32,
				paddingHorizontal: 8,
				borderRadius: 8,
				alignItems: "center",
				flexDirection: "row",
				...(still()
					? {}
					: {
							transitionProperty: "background-color",
							transitionDuration: HR_MOTION.pressDur,
							transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
						}),
			}}
			hoverStyle={{ backgroundColor: T.hoverTint }}
		>
			<Text style={{ flex: 1, textAlign: "left", fontSize: 13, lineHeight: 20, color: HR_STAGE.fg }}>
				{label}
			</Text>
		</Button>
	);

	const medium = isMediumWidget(props.size);
	const ecgW = medium ? 316 : 260;
	const ecgH = medium ? 228 : 66;

	const ecg = () => (
		<Each of={[ecgGen()]} key={(g) => g}>
			{() => {
				const dur = mode() === "active" ? HR_MOTION.ecgActiveMs : HR_MOTION.ecgRestingMs;
				const from = ECG_LEN * HR_MOTION.ecgFrom;
				const to = ECG_LEN * HR_MOTION.ecgTo;
				const dash = createAnimatedValue(from);
				if (!still()) {
					void dash.keyframes([from, to], {
						duration: dur,
						iterations: "infinite",
						easing: HR_EASE.linear,
					});
				}
				return (
					<Canvas
						style={{ width: ecgW, height: ecgH, alignSelf: "center" }}
						draw={(cx) => {
							cx.clearRect(0, 0, ecgW, ecgH);
							drawGrid(cx, ecgW, ecgH);
							drawTrail(cx, still() ? null : dash, ecgW, ecgH);
						}}
					/>
				);
			}}
		</Each>
	);

	const topBar = (
		<View style={HR_TOP}>
			{iconBtn("chevron-left", "返回", () => props.onBack?.())}
			<Text style={HR_TITLE}>心率</Text>
			<View
				ref={(node) => menuAnchor.set(node)}
				style={{ position: "relative" }}
			>
				{iconBtn(
					"ellipsis",
					menuMounted() ? "收起心率区间菜单" : "心率区间菜单",
					() => (menuMounted() ? closeMenu() : openMenu()),
					menuMounted(),
				)}
			</View>
		</View>
	);

	const bpmBlock = (
		<View style={{ ...HR_NUM, marginTop: medium ? 8 : 4, marginBottom: medium ? 8 : 2, justifyContent: medium ? "flex-start" : "center" }}>
			<BpmDigits value={bpm} still={still} />
			<Text style={HR_UNIT}>bpm</Text>
		</View>
	);

	const statsBlock = (
		<View style={{ marginTop: medium ? 0 : 4, paddingHorizontal: medium ? 0 : 4 }}>
			<Text style={{ fontSize: 13, lineHeight: 18, fontWeight: "500", marginBottom: 4, color: HR_STAGE.fg }}>
				核心强度
			</Text>
			<View style={{ flexDirection: "row", gap: 8 }}>
				{[
					["当前", "1.6"],
					["平均", "2.2"],
					["最大", "4.2"],
				].map(([cap, val]) => (
					<View style={{ flex: 1, minWidth: 0, gap: 0 }}>
						<Text style={{ fontSize: 11, lineHeight: 14, color: HR_STAGE.muted }}>{cap}</Text>
						<View style={{ flexDirection: "row", alignItems: "flex-end", gap: 3 }}>
							<Text
								style={{
									fontSize: 13,
									lineHeight: 18,
									fontWeight: "600",
									color: HR_STAGE.fg,
									fontVariant: ["tabular-nums"],
								}}
							>
								{val}
							</Text>
							<Text style={{ fontSize: 10.5, lineHeight: 17, color: HR_STAGE.muted }}>
								秒/次
							</Text>
						</View>
					</View>
				))}
			</View>
		</View>
	);

	return (
		<View
			style={{
				...HR_CARD,
				...widgetFrameStyle(props.size, props.width),
				paddingTop: medium ? 18 : 14,
				paddingHorizontal: medium ? 20 : 16,
				paddingBottom: medium ? 18 : 14,
				flexDirection: medium ? "row" : "column",
				gap: medium ? 20 : 0,
				justifyContent: medium ? undefined : "space-between",
			}}
			role="group"
			accessibilityLabel="心率"
		>
			<If
				when={medium}
				else={
					<View style={{ flex: 1, justifyContent: "space-between" }}>
						{topBar}
						{bpmBlock}
						<View style={{ ...HR_CHART_BOX, paddingVertical: 4 }} accessibilityElementsHidden>
							{ecg()}
						</View>
						{statsBlock}
					</View>
				}
			>
				<View style={{ width: 224, flexShrink: 0, justifyContent: "space-between" }}>
					{topBar}
					{bpmBlock}
					{statsBlock}
				</View>
				<View
					style={{
						...HR_CHART_BOX,
						flex: 1,
						minWidth: 0,
						borderRadius: 16,
						alignItems: "center",
						justifyContent: "center",
					}}
					accessibilityElementsHidden
				>
					{ecg()}
				</View>
			</If>

			{/* 区间菜单：Overlay 承载（点外部 / ESC 收起），内容层自己做开合缩放 */}
			<KitPopover
				open={menuMounted}
				anchor={menuAnchor}
				width={120}
				placement="bottom"
				align="end"
				offset={6}
				onClose={closeMenu}
			>
				<View
					style={{
						width: 120,
						padding: 6,
						borderRadius: 12,
						backgroundColor: HR_STAGE.surface,
						boxShadow: HR_MENU_SHADOW,
						transformOrigin: "100% 0%",
						opacity: menuP,
						transform: [
							{
								scale: menuClosing()
									? menuP.mul(1 - HR_MOTION.menuClosingScale).add(HR_MOTION.menuClosingScale)
									: menuP
											.mul(1 - HR_MOTION.menuPreScale)
											.add(HR_MOTION.menuPreScale),
							},
						],
						pointerEvents: menuClosing() ? "none" : "auto",
					}}
				>
					{menuItem("resting", "静息")}
					{menuItem("active", "活动")}
				</View>
			</KitPopover>
		</View>
	);
}

/** 画廊示例：同屏展示 small（300×300）与 medium（600×300）。 */
export function HeartRateCardDemo() {
	return (
		<View style={{ flexDirection: "row", flexWrap: "wrap", gap: 24, alignItems: "flex-start" }}>
			<View style={{ gap: 8 }}>
				<Text style={{ fontSize: 11, fontWeight: "600", letterSpacing: 0.6, color: T.muted }}>Small · 300 × 300</Text>
				<HeartRateCard size="small" />
			</View>
			<View style={{ gap: 8 }}>
				<Text style={{ fontSize: 11, fontWeight: "600", letterSpacing: 0.6, color: T.muted }}>Medium · 600 × 300</Text>
				<HeartRateCard size="medium" />
			</View>
		</View>
	);
}