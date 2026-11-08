// 套件 · 互动与动效 —— Carousel（轮播走马灯）/ Flashcard（翻转卡片）/
// Timer（倒计时器）/ Celebration（彩屑庆祝动效）。
//
// 对应 open-intelligent-ui 的交互原语：
// - Carousel：横向滚动卡片组，带步进箭头与指示圆点；
// - Flashcard：正面提问 / 背面解答翻转卡，两段式 3D 翻面（转到侧棱才换面，
//   文字永不镜像）；牌组模式内置上一张 / 下一张——换卡像真牌组，下一张整卡
//   从侧缘滑入盖住旧卡，不走翻转；
// - Timer：深色倒计时卡（卡面语言同 WeatherCard / StockCard），环形进度 + 播放 /
//   暂停 / 重置；
// - Celebration：Canvas 物理模拟彩屑迸发与飘落动效（画面中心迸发；粒子留在
//   普通数组里按 dt 积分，重绘只由一份 `frame` 信号扳机——不进 JSX 树）。

import { Canvas, Path2D, Scroll, Text, View, createAnimatedValue, effect, reduceMotion, signal, type CanvasRenderingContext2D, type DimensionValue, type JSX, type TextStyle, type ViewStyle } from "nsh";
import { Button } from "nsh/base";
import { space, text } from "./tokens";
import { DemoBlock, StyledButton, T, TShadow } from "./kit";
import { Icons, type IconsName } from "../Icons";

// ---------------------------------------------------------------------------
// Carousel（走马灯）
// ---------------------------------------------------------------------------

export interface CarouselProps<T = unknown> {
	items: T[];
	renderItem?: (item: T, index: number) => JSX.Element;
	itemWidth?: number;
	gap?: number;
	height?: number;
	showArrows?: boolean;
	showDots?: boolean;
	width?: number | DimensionValue;
}

export function Carousel<T = unknown>(props: CarouselProps<T>) {
	const activeIndex = signal(0);
	const count = () => props.items.length;
	const gap = () => props.gap ?? 12;

	const prev = () => {
		if (activeIndex() > 0) activeIndex.set(activeIndex() - 1);
	};
	const next = () => {
		if (activeIndex() < count() - 1) activeIndex.set(activeIndex() + 1);
	};

	const current = () => props.items[activeIndex()];
	const arrow = (dir: -1 | 1) => (
		<View
			role="button"
			onPress={dir < 0 ? prev : next}
			style={{
				width: 32,
				height: 32,
				borderRadius: 16,
				backgroundColor: T.surface,
				boxShadow: TShadow.surface,
				borderWidth: 1,
				borderColor: T.border,
				alignItems: "center",
				justifyContent: "center",
				opacity: dir < 0 ? (activeIndex() > 0 ? 1 : 0.35) : activeIndex() < count() - 1 ? 1 : 0.35,
			}}
		>
			<Icons name={dir < 0 ? "chevron-left" : "chevron-right"} size={16} color={T.foreground} />
		</View>
	);

	// 一次只呈现当前卡（多卡横排 + 横向 Scroll 在 NSH 里会因零宽而整片不渲染）。
	return (
		<View style={{ width: props.width ?? "100%", gap: space.x3 }}>
			<View style={{ flexDirection: "row", alignItems: "center", gap: space.x2, width: "100%" }}>
				<If when={props.showArrows !== false && count() > 1}>{arrow(-1)}</If>
				<View
					style={{
						flex: 1,
						minHeight: 140,
						borderRadius: 14,
						borderWidth: 1,
						borderColor: T.border,
						backgroundColor: T.surface,
					}}
				>
					{props.renderItem ? props.renderItem(current(), activeIndex()) : null}
				</View>
				<If when={props.showArrows !== false && count() > 1}>{arrow(1)}</If>
			</View>

			<If when={props.showDots !== false && count() > 1}>
				<View style={{ flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 6 }}>
					<Each of={props.items} key={(item, i) => i}>
						{(_, idx) => {
							const isCurrent = () => idx() === activeIndex();
							return (
								<View
									role="button"
									onPress={() => activeIndex.set(idx())}
									style={{
										width: isCurrent() ? 18 : 6,
										height: 6,
										borderRadius: 3,
										backgroundColor: isCurrent() ? T.accent : T.defaultHover,
									}}
								/>
							);
						}}
					</Each>
				</View>
			</If>
		</View>
	);
}

// ---------------------------------------------------------------------------
// Flashcard（翻转闪卡）
// ---------------------------------------------------------------------------

export interface FlashcardCard {
	front: string | JSX.Element;
	back: string | JSX.Element;
	tag?: string;
}

export interface FlashcardProps {
	/** 单卡模式：正面 / 背面内容。 */
	front?: string | JSX.Element;
	back?: string | JSX.Element;
	/** 牌组模式：给了 cards 就内置上一张 / 下一张切换（同 WeatherCard 的
	 * 单日 / 多日两档）。换卡不走翻面——像真牌组，下一张整卡从侧缘滑入盖住
	 * 旧卡；翻面只属于当前卡。 */
	cards?: FlashcardCard[];
	/** 牌组初始下标。 */
	initial?: number;
	/** 切到某张时回调。 */
	onChange?: (index: number) => void;
	tag?: string;
	hint?: string;
	counter?: string;
	flipped?: boolean | (() => boolean);
	onFlip?: () => void;
	width?: number | DimensionValue;
	height?: number;
}

// 动效契约：
//  [Flip]  两段式 3D 翻面：0 → ±90（150ms easeIn，转到侧棱）→ 侧棱换面 →
//          ∓90 → 0（200ms easeOut）；去背面与回正面方向相反，文字永不镜像。
//  [Deal]  换卡不走翻面——像真牌组：下一张整卡从右侧（上一张从左侧）滑入
//          盖住旧卡（260ms cubic-bezier(0.22,1,0.36,1)），旧卡被拖带 8px 回位。
const FC_FLIP_IN = 150;
const FC_FLIP_OUT = 200;
const FC_DEAL = 260;
const FC_DEAL_DRAG = 8;
const FC_DEAL_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

const FC_FRONT_TEXT: TextStyle = {
	fontSize: text.lg.size,
	fontWeight: "600",
	color: T.foreground,
	textAlign: "center",
	lineHeight: 26,
};
const FC_BACK_TEXT: TextStyle = {
	fontSize: text.base.size,
	color: T.foreground,
	textAlign: "center",
	lineHeight: 24,
};

export function Flashcard(props: FlashcardProps) {
	const still = reduceMotion();
	const deck = props.cards && props.cards.length > 0 ? props.cards : null;
	// 滑牌位移按像素算，牌组模式的卡宽必须是数值；百分比宽回落到默认值。
	const W = typeof props.width === "number" ? props.width : 340;
	const index = signal(Math.min(Math.max(props.initial ?? 0, 0), (deck?.length ?? 1) - 1));

	// face = 当前卡亮出的面。rotY 只属于当前卡的翻面；slideX 是换卡时
	// 新卡从侧缘滑入的位移（旧卡按同一节点缩小比例被拖带）。
	const face = signal<"front" | "back">("front");
	const rotY = createAnimatedValue(0);
	const rotYDeg = rotY.interpolate({ inputRange: [-90, 0, 90], outputRange: ["-90deg", "0deg", "90deg"] });
	const slideX = createAnimatedValue(0);
	// 换卡瞬间被盖住的旧卡快照（下标 + 当时亮的面），新卡落位后移除。
	const exiting = signal<{ i: number; back: boolean } | null>(null);
	const busy = { current: false };
	let turnTimer = 0;
	let dealTimer = 0;

	const card = () =>
		deck
			? deck[Math.min(index(), deck.length - 1)]!
			: { front: props.front, back: props.back, tag: props.tag };

	/** 翻到目标面（只换当前卡的面，不动下标）。 */
	const turnTo = (to: "front" | "back") => {
		if (busy.current) return;
		if (to === face()) return;
		if (still) {
			face.set(to);
			return;
		}
		busy.current = true;
		const dir = to === "back" ? 1 : -1;
		void rotY.timing(dir * 90, { duration: FC_FLIP_IN, easing: "easeIn" });
		turnTimer = setTimeout(() => {
			face.set(to);
			rotY.set(-dir * 90);
			void rotY.timing(0, { duration: FC_FLIP_OUT, easing: "easeOut" });
			turnTimer = setTimeout(() => {
				busy.current = false;
			}, FC_FLIP_OUT + 20);
		}, FC_FLIP_IN + 10);
	};

	// 受控模式：外部 flipped 一变就转过去；内部模式由 toggle 直接转。
	const controlled = props.flipped !== undefined;
	effect(() => {
		if (!controlled) return;
		const v = typeof props.flipped === "function" ? props.flipped() : (props.flipped as boolean);
		turnTo(v ? "back" : "front");
	});
	effect(() => () => {
		clearTimeout(turnTimer);
		clearTimeout(dealTimer);
	});

	const toggle = () => {
		if (controlled) {
			props.onFlip?.();
			return;
		}
		turnTo(face() === "front" ? "back" : "front");
	};

	/** 换卡（到端点不动，箭头变暗同 Carousel）：旧卡快照留在原地，新卡滑入。 */
	const step = (delta: 1 | -1) => {
		if (!deck || busy.current) return;
		const next = index() + delta;
		if (next < 0 || next >= deck.length) return;
		busy.current = true;
		exiting.set({ i: index(), back: face() === "back" });
		index.set(next);
		face.set("front");
		if (still) {
			exiting.set(null);
			busy.current = false;
			return;
		}
		slideX.set(delta * W);
		void slideX.timing(0, { duration: FC_DEAL, easing: FC_DEAL_EASE });
		dealTimer = setTimeout(() => {
			exiting.set(null);
			slideX.set(0);
			busy.current = false;
		}, FC_DEAL + 30);
	};

	const flipped = () => face() === "back";
	const counterText = () => (deck ? `${index() + 1} / ${deck.length}` : props.counter ?? "");

	/** 卡面内容：一面的正文（字符串走打印样式，元素原样）。 */
	const faceContent = (c: { front?: string | JSX.Element; back?: string | JSX.Element }, back: boolean) =>
		back
			? typeof c.back === "string" ? <Text style={FC_BACK_TEXT}>{c.back}</Text> : (c.back as JSX.Element)
			: typeof c.front === "string" ? <Text style={FC_FRONT_TEXT}>{c.front}</Text> : (c.front as JSX.Element);

	const chrome = (back: boolean): ViewStyle => ({
		borderRadius: 20,
		borderWidth: 1.5,
		borderColor: back ? T.accent : T.border,
		backgroundColor: back ? "#fafcff" : T.surface,
		padding: space.x5,
		boxShadow: TShadow.overlay,
		justifyContent: "space-between",
		alignItems: "stretch",
	});

	const tagRow = (cTag: string | undefined, back: boolean, counter: string) => (
		<View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", width: "100%" }}>
			<View style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, backgroundColor: back ? T.accentSoft : T.defaultBg }}>
				<Text style={{ fontSize: text.xs.size, fontWeight: "600", color: back ? T.accentSoftFg : T.muted }}>
					{back ? "解答" : cTag ?? "问题"}
				</Text>
			</View>
			<If when={counter !== ""}>
				<Text style={{ fontSize: text.xs.size, color: T.muted }}>{counter}</Text>
			</If>
		</View>
	);

	const deckArrow = (dir: -1 | 1) => {
		const atEnd = dir < 0 ? index() === 0 : index() === deck!.length - 1;
		return (
			<View
				role="button"
				accessibilityLabel={dir < 0 ? "上一张" : "下一张"}
				onPress={() => step(dir)}
				style={{
					width: 26,
					height: 26,
					borderRadius: 13,
					alignItems: "center",
					justifyContent: "center",
					backgroundColor: "transparent",
					opacity: atEnd ? 0.35 : 1,
					transitionProperty: "opacity, background-color, transform",
					transitionDuration: 140,
				}}
				hoverStyle={{ backgroundColor: T.defaultHover }}
				activeStyle={{ transform: [{ scale: 0.9 }] }}
			>
				<Icons name={dir < 0 ? "chevron-left" : "chevron-right"} size={15} weight={2.2} color={T.foreground} />
			</View>
		);
	};

	const hintRow = (back: boolean, withArrows: boolean) => (
		<View style={{ flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 6, width: "100%" }}>
			<If when={withArrows}>{deckArrow(-1)}</If>
			<View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
				<Icons name="rotate-ccw" size={13} color={T.muted} />
				<Text style={{ fontSize: text.xs.size, color: T.muted }}>
					{back ? "点击翻回正面" : props.hint ?? "点击查看解答"}
				</Text>
			</View>
			<If when={withArrows}>{deckArrow(1)}</If>
		</View>
	);

	// 旧卡被拖带的位移：slideX 从 ±W 收回 0，旧卡按 8/W 比例反向挪一点回位。
	const exitX = slideX.mul(-FC_DEAL_DRAG / W);

	return (
		<View style={{ width: W, height: props.height ?? 210, position: "relative" }}>
			{/* 被盖住的旧卡（换卡期间存在）：整卡静态快照，不可交互。 */}
			<If when={!!exiting()}>
				{(() => {
					const e = exiting()!;
					const ec = deck![Math.min(e.i, deck!.length - 1)]!;
					return (
						<View
							accessibilityElementsHidden
							style={[
								chrome(e.back),
								{
									position: "absolute",
									left: 0,
									right: 0,
									top: 0,
									bottom: 0,
									transform: [{ translateX: exitX }],
								},
							]}
						>
							{tagRow(ec.tag, e.back, `${e.i + 1} / ${deck!.length}`)}
							<View style={{ flex: 1, justifyContent: "center", alignItems: "center", paddingHorizontal: space.x2 }}>
								{faceContent(ec, e.back)}
							</View>
							{hintRow(e.back, false)}
						</View>
					);
				})()}
			</If>

			{/* 当前卡：翻面（rotateY）与滑入（translateX）共用这一层。 */}
			<View
				style={[
					chrome(flipped()),
					{
						position: "absolute",
						left: 0,
						right: 0,
						top: 0,
						bottom: 0,
						transform: [{ perspective: 900 }, { rotateY: rotYDeg }, { translateX: slideX }],
					},
				]}
			>
				{/* 可按区（标签 + 正文）：翻面不含底栏，箭头点击不会带翻卡。 */}
				<View
					role="button"
					accessibilityLabel={flipped() ? "翻回正面" : "查看解答"}
					onPress={toggle}
					style={{ flex: 1, justifyContent: "space-between", alignItems: "stretch" }}
				>
					{tagRow(card().tag ?? props.tag, flipped(), counterText())}

					{/* 正中内容：按（卡下标 × 面）整体重建——换卡在滑入开始时换、
					    翻面在侧棱处换，永远不会看到镜像文字。 */}
					<View
						style={{
							flex: 1,
							justifyContent: "center",
							alignItems: "center",
							paddingHorizontal: space.x2,
						}}
					>
						<Each of={[index() * 2 + (flipped() ? 1 : 0)]} key={(g) => g}>
							{() => faceContent(card(), flipped())}
						</Each>
					</View>
				</View>

				{hintRow(flipped(), !!deck)}
			</View>
		</View>
	);
}

// ---------------------------------------------------------------------------
// Timer（倒计时器）
// ---------------------------------------------------------------------------

export interface TimerProps {
	seconds: number;
	label?: string;
	autoStart?: boolean;
	onFinish?: () => void;
	width?: number | DimensionValue;
}

/** `#rrggbb` → `rgba(r, g, b, a)`；深色卡面的半透明层从令牌派生。 */
function timerAlpha(hex: string, a: number): string {
	const h = hex.replace("#", "");
	const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h.slice(0, 6);
	const n = parseInt(full, 16) || 0;
	return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

/** 计时卡色板：固定深底盘（同 StockCard），文字取 snow，进度环取 accent。 */
const TM = {
	bg: "#18181b",
	fg: T.accentFg,
	track: timerAlpha(T.accentFg, 0.1),
	glow: `radial-gradient(circle at 80% 8%, ${timerAlpha(T.accent, 0.26)}, rgba(0,0,0,0) 62%)`,
	shadow: `0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.28), 0 1px 3px 0 rgba(0,0,0,0.24), inset 0 0 0 1px ${timerAlpha(T.accentFg, 0.06)}`,
	focus: `0 0 0 2px ${T.accent}`,
} as const;

const TIMER_RING = 176;
const TIMER_CARD: ViewStyle = {
	position: "relative",
	width: 300,
	maxWidth: "100%",
	padding: 24,
	borderRadius: 24,
	backgroundColor: TM.bg,
	overflow: "hidden",
	boxShadow: TM.shadow,
};
const TIMER_GLOW: ViewStyle = {
	position: "absolute",
	left: 0,
	right: 0,
	top: 0,
	height: 200,
	backgroundImage: TM.glow,
	pointerEvents: "none",
};
const TIMER_BODY: ViewStyle = { width: "100%", alignItems: "center", gap: 16 };
const TIMER_LABEL: TextStyle = {
	alignSelf: "flex-start",
	fontSize: 16,
	lineHeight: 22,
	fontWeight: "500",
	color: TM.fg,
	numberOfLines: 1,
};
const TIMER_TIME: TextStyle = {
	fontSize: 42,
	lineHeight: 50,
	fontWeight: "500",
	fontFamily: "monospace",
	fontVariant: ["tabular-nums"],
};
const TIMER_CONTROL: ViewStyle = {
	width: 48,
	height: 48,
	borderRadius: 24,
	alignItems: "center",
	justifyContent: "center",
	transitionProperty: "background-color, transform",
	transitionDuration: 140,
	transitionTimingFunction: "ease-out",
};

export function Timer(props: TimerProps) {
	const initial = props.seconds || 60;
	const timeLeft = signal(initial);
	const running = signal(props.autoStart ?? false);

	effect(() => {
		if (!running()) return;
		const timer = setInterval(() => {
			if (timeLeft() <= 1) {
				timeLeft.set(0);
				running.set(false);
				clearInterval(timer);
				props.onFinish?.();
			} else {
				timeLeft.set(timeLeft() - 1);
			}
		}, 1000);

		return () => clearInterval(timer);
	});

	const minutes = () => Math.floor(timeLeft() / 60);
	const seconds = () => timeLeft() % 60;
	const formatted = () =>
		`${String(minutes()).padStart(2, "0")}:${String(seconds()).padStart(2, "0")}`;

	const progress = () => (initial > 0 ? timeLeft() / initial : 0);
	const tone = () => (running() ? TM.fg : timeLeft() < 10 ? T.danger : TM.fg);

	const toggle = () => {
		if (timeLeft() === 0) {
			timeLeft.set(initial);
			running.set(true);
		} else {
			running.set(!running());
		}
	};

	return (
		<View
			role="group"
			accessibilityLabel={props.label ?? "倒计时器"}
			style={{ ...TIMER_CARD, width: props.width ?? 300 }}
		>
			<View style={TIMER_GLOW} accessibilityElementsHidden />

			<View style={TIMER_BODY}>
				<If when={Boolean(props.label)}>
					<Text style={TIMER_LABEL}>{props.label ?? ""}</Text>
				</If>

				{/* 环形进度与剩余时间 */}
				<View
					style={{
						width: TIMER_RING,
						height: TIMER_RING,
						position: "relative",
						alignItems: "center",
						justifyContent: "center",
					}}
				>
					<Canvas
						style={{
							position: "absolute",
							left: 0,
							top: 0,
							width: TIMER_RING,
							height: TIMER_RING,
						}}
						draw={(ctx) => {
							const w = ctx.canvas.width;
							const h = ctx.canvas.height;
							const cx = w / 2;
							const cy = h / 2;
							const r = cx - 10;

							ctx.clearRect(0, 0, w, h);

							// 背景底环
							ctx.strokeStyle = TM.track;
							ctx.lineWidth = 8;
							ctx.beginPath();
							ctx.arc(cx, cy, r, 0, Math.PI * 2);
							ctx.stroke();

							// 进度环：剩余时间越少越靠危险色
							const p = progress();
							if (p > 0) {
								ctx.strokeStyle = p < 0.2 ? T.danger : T.accent;
								ctx.lineWidth = 8;
								ctx.lineCap = "round";
								ctx.beginPath();
								ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + p * Math.PI * 2, false);
								ctx.stroke();
							}
						}}
					/>

					<View style={{ alignItems: "center", gap: 2 }}>
						<Text style={{ ...TIMER_TIME, color: tone() }}>{formatted()}</Text>
					</View>
				</View>

				{/* 控制纽：主操作实心，重置半透明 */}
				<View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
					<Button
						onPress={toggle}
						accessibilityLabel={running() ? "暂停" : timeLeft() === 0 ? "重新开始" : "开始"}
						focusStyle={{ boxShadow: TM.focus }}
						style={{ ...TIMER_CONTROL, backgroundColor: T.accent }}
						hoverStyle={{ backgroundColor: T.accentHover }}
						activeStyle={{ transform: [{ scale: 0.96 }] }}
					>
						<Icons
							name={running() ? "pause" : "play"}
							size={20}
							color={T.accentFg}
							weight={2.25}
						/>
					</Button>
					<Button
						onPress={() => {
							running.set(false);
							timeLeft.set(initial);
						}}
						accessibilityLabel="重置"
						focusStyle={{ boxShadow: TM.focus }}
						style={{
							...TIMER_CONTROL,
							backgroundColor: timerAlpha(T.accentFg, 0.1),
							boxShadow: `inset 0 0 0 1px ${timerAlpha(T.accentFg, 0.08)}`,
						}}
						hoverStyle={{ backgroundColor: timerAlpha(T.accentFg, 0.16) }}
						activeStyle={{ transform: [{ scale: 0.96 }] }}
					>
						<Icons name="rotate-ccw" size={20} color={TM.fg} weight={2.25} />
					</Button>
				</View>
			</View>
		</View>
	);
}

// ---------------------------------------------------------------------------
// Celebration（庆祝彩屑粒子动效）
// ---------------------------------------------------------------------------

interface ConfettiParticle {
	x: number;
	y: number;
	vx: number;
	vy: number;
	size: number;
	color: string;
	rotation: number;
	vRot: number;
	shape: "rect" | "circle";
}

export interface CelebrationProps {
	active?: boolean | (() => boolean);
	count?: number;
	height?: number;
	width?: number | DimensionValue;
}

export function Celebration(props: CelebrationProps) {
	const height = () => props.height ?? 160;
	const count = () => props.count ?? 50;

	const colors = ["#0285ff", "#17a34a", "#eab308", "#f97316", "#a855f7", "#ec4899", "#22d3ee"];

	/* 粒子留在普通数组里逐帧积分：不进 signal、不进 JSX 树。之前每 30ms
	   `particles.set(新数组)` 会连同整棵演示树一起重渲染，是卡顿的主因；
	   现在重绘只由下面的 `frame` 信号扳机。 */
	let particles: ConfettiParticle[] = [];
	/** 画布实测尺寸：draw 里写、迸发时读——位置按画布中心算，不写死像素。 */
	const box = { w: 0, h: 0 };
	const frame = signal(0);
	let last = 0;
	let timer = 0;

	/** 停表并清空粒子（结束时多踢一帧，把画布抹干净）。 */
	const stop = () => {
		if (timer) clearInterval(timer);
		timer = 0;
		last = 0;
		particles = [];
		frame.update((n) => n + 1);
	};

	/** 从可视区偏下的中心迸发，左右对称散开。 */
	const spawn = () => {
		const cx = (box.w || 320) / 2;
		const cy = (box.h || height()) * 0.62;
		particles = Array.from({ length: count() }, () => ({
			x: cx + (Math.random() - 0.5) * 24,
			y: cy + (Math.random() - 0.5) * 8,
			vx: (Math.random() - 0.5) * 11,
			vy: -(Math.random() * 6 + 4),
			size: Math.random() * 5 + 4,
			color: colors[Math.floor(Math.random() * colors.length)],
			rotation: Math.random() * Math.PI * 2,
			vRot: (Math.random() - 0.5) * 0.24,
			shape: Math.random() > 0.4 ? "rect" : "circle",
		}));
	};

	const burst = () => {
		spawn();
		frame.update((n) => n + 1);
		if (timer) clearInterval(timer);
		last = 0;

		/* 16ms 一帧、按真实 dt 积分：定时器抖动不改速度，慢帧也不会穿地。 */
		timer = setInterval(() => {
			const now = performance.now();
			const dt = last ? Math.min(2.5, Math.max(0.2, (now - last) / 16.67)) : 1;
			last = now;

			const limit = (box.h || height()) + 24;
			let alive = false;
			for (const p of particles) {
				p.vy += 0.25 * dt; // 重力加速度
				p.vx *= Math.pow(0.986, dt); // 空气阻力
				p.x += p.vx * dt;
				p.y += p.vy * dt;
				p.rotation += p.vRot * dt;
				if (p.y < limit) alive = true;
			}

			if (!alive) {
				stop();
				return;
			}
			frame.update((n) => n + 1);
		}, 16);
	};

	// 初始或 props 激活时触发
	effect(() => {
		const act = typeof props.active === "function" ? props.active() : props.active;
		if (act) burst();
	});

	// 卸载停表（重播时 burst 自己会先清上一轮）
	effect(() => () => {
		if (timer) clearInterval(timer);
		timer = 0;
	});

	return (
		<View
			style={{
				width: props.width ?? "100%",
				height: height(),
				position: "relative",
				borderRadius: 16,
				backgroundColor: "transparent",
				overflow: "hidden",
			}}
		>
			<Canvas
				style={{
					position: "absolute",
					left: 0,
					top: 0,
					width: "100%",
					height: height(),
				}}
				draw={(ctx) => {
					const w = ctx.canvas.width;
					const h = ctx.canvas.height;
					// 画布实测尺寸留给迸发用；`frame()` 是逐帧重绘的扳机。
					box.w = w;
					box.h = h;
					frame();
					ctx.clearRect(0, 0, w, h);

					for (const p of particles) {
						ctx.save();
						ctx.translate(p.x, p.y);
						ctx.rotate(p.rotation);
						ctx.fillStyle = p.color;

						if (p.shape === "rect") {
							ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 1.5);
						} else {
							ctx.beginPath();
							ctx.arc(0, 0, p.size / 2, 0, Math.PI * 2);
							ctx.fill();
						}
						ctx.restore();
					}
				}}
			/>

			{/* 触发演示按钮 */}
			<View
				style={{
					position: "absolute",
					bottom: 12,
					left: 0,
					right: 0,
					alignItems: "center",
				}}
			>
				<StyledButton
					label="点燃庆祝动效 🎉"
					variant={0}
					size="sm"
					onPress={burst}
				/>
			</View>
		</View>
	);
}

// ---------------------------------------------------------------------------
// 演示组件
// ---------------------------------------------------------------------------

export function CarouselDemo() {
	const sampleCards = [
		{
			title: "里斯本热罗尼莫斯修道院",
			tag: "文化遗产",
			desc: "曼努埃尔式建筑杰作，1498 年达伽马出航前曾在此祈祷。",
		},
		{
			title: "贝伦塔水上要塞",
			tag: "地标",
			desc: "矗立在特茹河口的防御堡垒，是大航海时代航海家的出发点。",
		},
		{
			title: "圣胡斯塔升降机",
			tag: "观景点",
			desc: "新哥特式铸铁塔楼，顶部露台可 360 度俯瞰庞巴尔下城与罗西奥广场。",
		},
	];

	return (
		<DemoBlock title="走马灯">
			<Carousel
				items={sampleCards}
				itemWidth={260}
				height={140}
				renderItem={(item) => (
					<View style={{ padding: space.x3, gap: space.x2 }}>
						<View
							style={{
								paddingHorizontal: 6,
								paddingVertical: 2,
								borderRadius: 4,
								backgroundColor: T.accentSoft,
								alignSelf: "flex-start",
							}}
						>
							<Text style={{ fontSize: text.xs.size, color: T.accentSoftFg, fontWeight: "600" }}>
								{item.tag}
							</Text>
						</View>
						<Text style={{ alignSelf: "flex-start", fontSize: text.sm.size, fontWeight: "600", color: T.foreground }}>
							{item.title}
						</Text>
						<Text style={{ alignSelf: "flex-start", fontSize: text.xs.size, color: T.muted }}>
							{item.desc}
						</Text>
					</View>
				)}
			/>
		</DemoBlock>
	);
}

/** 演示用的一副牌（五张），计数由组件按真实下标生成。 */
const FLASHCARD_DECK: FlashcardCard[] = [
	{
		tag: "宏观经济学",
		front: "什么是 GDP 中的消费支出？",
		back: "个人和家庭在耐用品、非耐用品以及服务上的支出总和，通常占现代经济体产出的大部分。",
	},
	{
		tag: "物理学",
		front: "为什么天空是蓝色的？",
		back: "瑞利散射：波长越短散射越强，蓝光被大气分子散射到四面八方，进入眼睛的蓝光远多于其他颜色。",
	},
	{
		tag: "天文学",
		front: "光年衡量的是什么？",
		back: "距离——光在真空中走一年的路程，约 9.46 万亿公里，不是时间。",
	},
	{
		tag: "计算机",
		front: "TCP 和 UDP 最核心的区别？",
		back: "TCP 面向连接、可靠有序、有拥塞控制；UDP 无连接、不保证送达，换来更低的延迟与开销。",
	},
	{
		tag: "语言学",
		front: "Hurricane 一词源自哪里？",
		back: "来自 Taíno 语的 Hurakán——加勒比原住民对风暴之神的称呼，经西班牙语进入英语。",
	},
];

export function FlashcardDemo() {
	const picked = signal(0);
	return (
		<DemoBlock title="翻转闪卡">
			<View style={{ gap: space.x4, alignSelf: "flex-start" }}>
				<Flashcard cards={FLASHCARD_DECK} initial={0} onChange={(i) => picked.set(i)} width={380} height={230} />
				<Text style={{ fontSize: text.sm.size, color: T.muted }}>
					{`当前第 ${picked() + 1} 张（共 ${FLASHCARD_DECK.length} 张）· 点卡面翻面，箭头换卡`}
				</Text>
			</View>
		</DemoBlock>
	);
}

export function TimerDemo() {
	return (
		<DemoBlock title="倒计时器">
			<Timer seconds={180} label="意面烹饪计时器" />
		</DemoBlock>
	);
}

export function CelebrationDemo() {
	return (
		<DemoBlock title="庆祝彩屑">
			<Celebration height={160} />
		</DemoBlock>
	);
}

export function InteractiveDemo() {
	return (
		<View style={{ gap: space.x6, width: "100%" }}>
			<CarouselDemo />
			<FlashcardDemo />
			<TimerDemo />
			<CelebrationDemo />
		</View>
	);
}
