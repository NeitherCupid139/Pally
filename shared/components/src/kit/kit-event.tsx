// EventCard —— 活动卡：淡色地图头 + 日期牌 + 参会者手风琴 + 加入 / 拒绝
//（transitions.dev「Event Card With Attendees」的 NSH 复刻）。
//
// 移植到 Pally 的 NSH（[nsh.dev](https://nsh.dev/)）TSX 时，下面这些是仓库现状
// 决定的适配（与 `kit-stock.tsx` / `kit-focus.tsx` 同一条路径）：
// 1. 没有 SVG / DOM 动画：地图头改成 `<Canvas>` 静态自绘（地面 / 绿地 / 水 / 道路
//    + 黄色路线），整层 `opacity: .5` 做淡出；限位针仍是 View（红点 + 光晕 + 白环）。
// 2. 手风琴的高度动画在 NSH 里没有 `grid-template-rows: 0fr → 1fr`：用面板
//    `height` 切换 + `LayoutAnimation.configureNext`（250ms，宿面具名 easeInEaseOut，
//    这是与原曲线唯一的差异，同 C-74 / C-75 先例）；面板内容的 opacity 用动画值，
//    blur 用「清晰层 + 静态模糊层反向淡入」近似。
// 3. 头像组悬停：每位头像的位移 / 缩放写进 `transform` 过渡，入场 / 退场两条
//    曲线按 `.t-avatar` 的动态 timing 切换（in cubic-bezier(.22,1,.36,1) /
//    out cubic-bezier(.34,3.85,.64,1)），减少动态时不做变换。
// 4. Decline → Declined 保留「共同前后缀不动、只形变中间段」的做法：前缀 / 后缀
//    原地不动，中间段交叉淡化，宽度由 LayoutAnimation 补间（240ms）。
// 5. `--stage-*` 映射到 Pally 令牌（`EV_STAGE`）；日期红 / 地图配色是组件自身的
//    插图色（`EV_DATE_RED` / `MAP_*`），不随主题变。
// 6. 按钮按压沿用 NSH 原生按压态（`activeStyle`），缩放 .99 / 150ms。
//
// 原 CSS 的 `@motion` 契约（数值逐条落地在 `EV_MOTION` / `EV_EASE`）：
//  [Attendees expand] 250ms / cubic-bezier(.22,1,.36,1) / chevron 250ms
//  [Decline] 形变 180ms / 宽度 240ms / blur 2px / 颜色 150ms
//  [Avatar hover] lift -4px / 320ms / scale 1.05 / falloff .45
//  [Join call label] 150ms ease-in-out / 4px / blur 2px
//  [Directions hover] 350ms in / 350ms out / shift 2px / spread 8deg
//  [Button press] 150ms / cubic-bezier(.22,1,.36,1) / scale .99

import {
	Canvas,
	LayoutAnimation,
	Text,
	View,
	createAnimatedValue,
	effect,
	reduceMotion,
	signal,
	type CanvasRenderingContext2D,
	type TextStyle,
	type ViewStyle,
} from "nsh";
import { Button } from "nsh/base";
import { DemoBlock, T } from "./kit";
import { Icons } from "../Icons";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

// ---------------------------------------------------------------------------
// 动效常量：CSS 自定义属性逐一落地
// ---------------------------------------------------------------------------

type EventBezier = [number, number, number, number];

export const EV_EASE = {
	/** --acc-ease / --text-morph-ease / --ease-smooth-out / --avatar-ease-in */
	smoothOut: [0.22, 1, 0.36, 1] as EventBezier,
	/** --avatar-ease-out（回弹的超调曲线） */
	avatarOut: [0.34, 3.85, 0.64, 1] as EventBezier,
	/** --text-swap-ease（CSS ease-in-out） */
	easeInOut: [0.42, 0, 0.58, 1] as EventBezier,
} as const;

export const EV_MOTION = {
	accExpand: 250,
	accCollapse: 250,
	accChevron: 250,
	accEase: EV_EASE.smoothOut,
	morphDur: 180,
	morphResizeDur: 240,
	morphBlur: 2,
	morphEase: EV_EASE.smoothOut,
	declineDur: 150,
	avatarLift: -4,
	avatarDur: 320,
	avatarScale: 1.05,
	avatarFalloff: 0.45,
	avatarEaseIn: EV_EASE.smoothOut,
	avatarEaseOut: EV_EASE.avatarOut,
	textSwapDur: 150,
	textSwapY: 4,
	textSwapBlur: 2,
	textSwapEase: EV_EASE.easeInOut,
	learnShift: 2,
	learnSpread: 8,
	learnIn: 350,
	learnOut: 350,
	learnEase: EV_EASE.smoothOut,
	pressScale: 0.99,
	pressDur: 150,
	pressEase: EV_EASE.smoothOut,
} as const;

// ---------------------------------------------------------------------------
// 舞台令牌：--stage-* → Pally 令牌；插图色固定
// ---------------------------------------------------------------------------

export const EV_STAGE = {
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

/** --date-red / --pulse：日期牌与地图限位针。 */
export const EV_DATE_RED = "#EC4A4A";

const EV_CARD_SHADOW =
	"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)";
const EV_MATERIAL_SHADOW =
	"0 4px 42px rgba(0,0,0,0.06), 0 2px 6px rgba(0,0,0,0.05), 0 0 0 1px rgba(0,0,0,0.06)";
const EV_CTA_SHADOW = "0 1px 2px 0 rgba(0,0,0,0.2)";

const EV_CARD: ViewStyle = {
	width: 300,
	maxWidth: "100%",
	borderRadius: 24,
	backgroundColor: EV_STAGE.surface,
	boxShadow: EV_CARD_SHADOW,
	overflow: "hidden",
};
const EV_BODY: ViewStyle = { position: "relative", paddingHorizontal: 24, paddingBottom: 24 };

/** `#rrggbb` + alpha。 */
function alpha(hex: string, a: number): string {
	const h = hex.replace("#", "");
	const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h.slice(0, 6);
	const n = parseInt(full, 16) || 0;
	return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

const EV_DIVIDER = `linear-gradient(90deg, transparent, ${alpha(EV_STAGE.border, 0.7)} 20%, ${alpha(EV_STAGE.border, 0.7)} 80%, transparent)`;

// ---------------------------------------------------------------------------
// 地图头：300 × 104 的静态插图（淡出 .5）
// ---------------------------------------------------------------------------

const MAP_W = 300;
const MAP_H = 104;

function mapLine(cx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, w: number) {
	cx.beginPath();
	cx.moveTo(x1, y1);
	cx.lineTo(x2, y2);
	cx.lineWidth = w;
	cx.stroke();
}

function drawMap(cx: CanvasRenderingContext2D) {
	cx.fillStyle = "#e7e5de";
	cx.fillRect(0, 0, MAP_W, MAP_H);

	// 绿地
	cx.fillStyle = "#cde0c0";
	cx.beginPath();
	cx.moveTo(0, 0);
	cx.lineTo(96, 0);
	cx.lineTo(96, 46);
	cx.quadraticCurveTo(62, 62, 0, 56);
	cx.closePath();
	cx.fill();
	cx.beginPath();
	cx.moveTo(246, 0);
	cx.lineTo(300, 0);
	cx.lineTo(300, 30);
	cx.quadraticCurveTo(272, 36, 246, 22);
	cx.closePath();
	cx.fill();

	// 水面
	cx.fillStyle = "#b8d2e6";
	cx.beginPath();
	cx.moveTo(206, 104);
	cx.quadraticCurveTo(224, 72, 300, 64);
	cx.lineTo(300, 104);
	cx.closePath();
	cx.fill();

	// 道路
	cx.strokeStyle = "#ffffff";
	cx.lineCap = "round";
	mapLine(cx, -10, 20, 310, 20, 4);
	mapLine(cx, 120, -10, 120, 114, 4);
	mapLine(cx, 228, -10, 228, 114, 3);
	mapLine(cx, 40, -10, 40, 114, 3);
	mapLine(cx, -10, 64, 310, 64, 3);
	mapLine(cx, 178, 20, 178, 64, 2.5);
	mapLine(cx, 80, 64, 80, 114, 2.5);
	mapLine(cx, -10, 92, 310, 34, 7);

	// 路线
	cx.strokeStyle = "#f2cf78";
	mapLine(cx, -10, 96, 310, 38, 2);
}

// ---------------------------------------------------------------------------
// 文案换字（Join call）：150ms 退出 → 换字 → 150ms 进入
// ---------------------------------------------------------------------------

function EventSwapText(props: {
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
		void p.timing(0, { duration: EV_MOTION.textSwapDur, easing: EV_MOTION.textSwapEase });
		void y.timing(-EV_MOTION.textSwapY, {
			duration: EV_MOTION.textSwapDur,
			easing: EV_MOTION.textSwapEase,
		});
		timer = setTimeout(() => {
			shown.set(next);
			p.set(0);
			y.set(EV_MOTION.textSwapY);
			void p.timing(1, { duration: EV_MOTION.textSwapDur, easing: EV_MOTION.textSwapEase });
			void y.timing(0, { duration: EV_MOTION.textSwapDur, easing: EV_MOTION.textSwapEase });
		}, EV_MOTION.textSwapDur);
	});
	effect(() => () => clearTimeout(timer));

	const layer = (blurred: boolean) => (
		<Text
			style={{
				...props.style,
				opacity: blurred ? p.sub(1).mul(-1) : p,
				transform: [{ translateY: y }],
				...(blurred ? { filter: `blur(${EV_MOTION.textSwapBlur}px)` } : {}),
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
// Decline ↔ Declined：共同前 / 后缀不动，只形变中间段
// ---------------------------------------------------------------------------

function MorphText(props: { text: () => string; style: TextStyle; still: () => boolean }) {
	const prefix = signal("");
	const suffix = signal(props.text());
	const newMid = signal("");
	const oldMid = signal("");
	const p = createAnimatedValue(1);
	let last = props.text();
	let timer: any;

	effect(() => {
		const next = props.text();
		if (next === last) return;
		const prev = last;
		last = next;
		clearTimeout(timer);

		let a = 0;
		while (a < prev.length && a < next.length && prev[a] === next[a]) a++;
		let b = 0;
		while (
			b < prev.length - a &&
			b < next.length - a &&
			prev[prev.length - 1 - b] === next[next.length - 1 - b]
		) {
			b++;
		}
		const oldMiddle = prev.slice(a, prev.length - b);
		const newMiddle = next.slice(a, next.length - b);

		if (props.still()) {
			prefix.set(next.slice(0, a));
			suffix.set(next.slice(a + newMiddle.length));
			newMid.set(newMiddle);
			oldMid.set("");
			p.set(1);
			return;
		}

		LayoutAnimation.configureNext({ duration: EV_MOTION.morphResizeDur, update: { type: "easeInEaseOut" } });
		prefix.set(next.slice(0, a));
		suffix.set(next.slice(a + newMiddle.length));
		oldMid.set(oldMiddle);
		newMid.set(newMiddle);
		p.set(0);
		void p.timing(1, { duration: EV_MOTION.morphDur, easing: EV_MOTION.morphEase });
		timer = setTimeout(() => oldMid.set(""), EV_MOTION.morphDur + 40);
	});
	effect(() => () => clearTimeout(timer));

	return (
		<View style={{ flexDirection: "row", alignItems: "baseline" }}>
			<Text style={props.style}>{prefix()}</Text>
			<View style={{ position: "relative" }}>
				<Text style={{ ...props.style, opacity: p }}>{newMid()}</Text>
				<If when={!!oldMid() && !props.still()}>
					<View accessibilityElementsHidden style={{ position: "absolute", left: 0, top: 0 }}>
						<Text
							style={{
								...props.style,
								opacity: p.sub(1).mul(-1),
								filter: `blur(${EV_MOTION.morphBlur}px)`,
							}}
						>
							{oldMid()}
						</Text>
					</View>
				</If>
			</View>
			<Text style={props.style}>{suffix()}</Text>
		</View>
	);
}

// ---------------------------------------------------------------------------
// Directions 的 V 形箭头：悬停时外移 2px、两臂各张开 8°
// ---------------------------------------------------------------------------

function LearnChevron(props: { color: string; hovered: () => boolean; still: () => boolean }) {
	const arm: ViewStyle = {
		position: "absolute",
		width: 6,
		height: 1.5,
		borderRadius: 1,
		backgroundColor: props.color,
		...(props.still()
			? {}
			: {
					transitionProperty: "transform",
					transitionDuration: EV_MOTION.learnOut,
					transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
				}),
	};
	return (
		<View
			style={{
				width: 16,
				height: 16,
				transform: [{ translateX: props.hovered() ? EV_MOTION.learnShift : 0 }],
				...(props.still()
					? {}
					: {
							transitionProperty: "transform",
							transitionDuration: EV_MOTION.learnOut,
							transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
						}),
			}}
		>
			<View
				style={{
					...arm,
					left: 5,
					top: 5.1,
					transformOrigin: "100% 50%",
					transform: [{ rotate: `${45 + (props.hovered() ? EV_MOTION.learnSpread : 0)}deg` }],
				}}
			/>
			<View
				style={{
					...arm,
					left: 5,
					top: 9.4,
					transformOrigin: "0% 50%",
					transform: [{ rotate: `${-45 - (props.hovered() ? EV_MOTION.learnSpread : 0)}deg` }],
				}}
			/>
		</View>
	);
}

// ---------------------------------------------------------------------------
// 卡片
// ---------------------------------------------------------------------------

export interface EventAttendee {
	initials: string;
	name: string;
	bg: string;
	fg: string;
}

const DEFAULT_ATTENDEES: EventAttendee[] = [
	{ initials: "MC", name: "Maya Chen", bg: "#D8E8F3", fg: "#222A54" },
	{ initials: "LP", name: "Leo Park", bg: "#E7F9F3", fg: "#216E55" },
	{ initials: "AR", name: "Ava Ruiz", bg: "#EBE6EF", fg: "#AB133E" },
	{ initials: "NK", name: "Noah Kim", bg: "#F2FFD1", fg: "#526E0C" },
	{ initials: "IH", name: "Iris Hale", bg: "#FDEFE2", fg: "#C56511" },
];

export interface EventCardProps {
	day?: string;
	date?: number;
	title?: string;
	time?: string;
	place?: string;
	attendees?: EventAttendee[];
	directionsLabel?: string;
	joinLabel?: string;
	connectingLabel?: string;
	declineLabel?: string;
	declinedLabel?: string;
	onDirections?: () => void;
	onJoin?: () => void;
	onDeclineChange?: (declined: boolean) => void;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
}

export function EventCard(props: EventCardProps) {
	const medium = isMediumWidget(props.size);
	const attendees = props.attendees ?? DEFAULT_ATTENDEES;
	const still = () => reduceMotion();

	const peopleOpen = signal(false);
	const peopleP = createAnimatedValue(0);
	const active = signal<number | null>(null);
	const phase = signal<"in" | "out">("in");

	const joinBusy = signal(false);
	const joinText = signal(props.joinLabel ?? "加入通话");
	const declined = signal(false);

	const learnHover = signal(false);
	let joinTimer: any;
	let joinFreeTimer: any;

	effect(() => () => {
		clearTimeout(joinTimer);
		clearTimeout(joinFreeTimer);
	});

	const togglePeople = () => {
		const next = !peopleOpen();
		if (!still()) {
			LayoutAnimation.configureNext({
				duration: next ? EV_MOTION.accExpand : EV_MOTION.accCollapse,
				update: { type: "easeInEaseOut" },
			});
		}
		peopleOpen.set(next);
		if (still()) peopleP.set(next ? 1 : 0);
		else {
			void peopleP.timing(next ? 1 : 0, {
				duration: next ? EV_MOTION.accExpand : EV_MOTION.accCollapse,
				easing: EV_MOTION.accEase,
			});
		}
	};

	const shiftOf = (i: number) => {
		const a = active();
		if (a == null || still()) return 0;
		return EV_MOTION.avatarLift * Math.pow(EV_MOTION.avatarFalloff, Math.abs(i - a));
	};
	const scaleOf = (i: number) => (active() === i && !still() ? EV_MOTION.avatarScale : 1);

	const avatar = (person: EventAttendee, i: number, hoverable: boolean) => (
		<View
			role="image"
			accessibilityLabel={person.name}
			onMouseEnter={
				hoverable
					? () => {
							phase.set("in");
							active.set(i);
						}
					: undefined
			}
			style={{
				position: "relative",
				width: 28,
				height: 28,
				borderRadius: 14,
				marginLeft: i === 0 ? 0 : -6,
				zIndex: active() === i ? 2 : undefined,
				alignItems: "center",
				justifyContent: "center",
				backgroundColor: alpha(person.bg, 0.7),
				boxShadow: `0 0 0 2px ${EV_STAGE.surface}, inset 0 0 0 1px rgba(0,0,0,0.02)`,
				...(still()
					? {}
					: {
							transform: [{ translateY: shiftOf(i) }, { scale: scaleOf(i) }],
							transitionProperty: "transform",
							transitionDuration: EV_MOTION.avatarDur,
							transitionTimingFunction:
								phase() === "out"
									? "cubic-bezier(0.34, 3.85, 0.64, 1)"
									: "cubic-bezier(0.22, 1, 0.36, 1)",
						}),
			}}
		>
			<Text style={{ fontSize: 11, fontWeight: "500", lineHeight: 12, color: person.fg }}>
				{person.initials}
			</Text>
		</View>
	);

	const peopleRow = (hoverable: boolean) => (
		<View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8, paddingBottom: 4 }}>
			<View
				onMouseLeave={
					hoverable
						? () => {
								phase.set("out");
								active.set(null);
							}
						: undefined
				}
				style={{ flexDirection: "row", flexShrink: 0, paddingLeft: 2 }}
			>
				{attendees.map((person, i) => avatar(person, i, hoverable))}
			</View>
			<Text
				style={{
					numberOfLines: 1,
					flex: 1,
					minWidth: 0,
					fontSize: 12,
					lineHeight: 16,
					color: EV_STAGE.muted,
				}}
			>
				{`${attendees[0]?.name.split(" ")[0] ?? ""}、${attendees[1]?.name.split(" ")[0] ?? ""} 等 ${attendees.length} 人`}
			</Text>
		</View>
	);

	const startJoin = () => {
		if (joinBusy()) return;
		joinBusy.set(true);
		joinText.set(props.connectingLabel ?? "正在连接…");
		props.onJoin?.();
		clearTimeout(joinTimer);
		clearTimeout(joinFreeTimer);
		joinTimer = setTimeout(() => {
			joinText.set(props.joinLabel ?? "加入通话");
			joinFreeTimer = setTimeout(() => joinBusy.set(false), EV_MOTION.textSwapDur);
		}, 1800);
	};

	const toggleDecline = () => {
		const next = !declined();
		declined.set(next);
		props.onDeclineChange?.(next);
	};

	const mapBanner = (
		<View style={{ position: "relative", height: medium ? 96 : 62, overflow: "hidden" }} accessibilityElementsHidden>
			<View style={{ opacity: 0.5 }}>
				<Canvas
					style={{ width: "100%", height: medium ? 96 : 62 }}
					draw={(cx, box) => {
						cx.save();
						cx.scale(box.width / MAP_W, (medium ? 96 : 62) / MAP_H);
						drawMap(cx);
						cx.restore();
					}}
				/>
			</View>
			<View
				style={{
					position: "absolute",
					left: "50%",
					top: "42%",
					width: 12,
					height: 12,
					marginLeft: -6,
					marginTop: -6,
				}}
			>
				<View
					style={{
						position: "absolute",
						left: -12,
						top: -12,
						width: 36,
						height: 36,
						borderRadius: 18,
						backgroundColor: alpha(EV_DATE_RED, 0.16),
					}}
				/>
				<View
					style={{
						position: "absolute",
						left: 0,
						top: 0,
						width: 12,
						height: 12,
						borderRadius: 6,
						backgroundColor: EV_DATE_RED,
						boxShadow: `0 0 0 3px ${EV_STAGE.surface}, 0 2px 6px rgba(0,0,0,0.2)`,
					}}
				/>
			</View>
		</View>
	);

	const datePlate = (
		<View
			accessibilityLabel={`${props.date ?? 14} 日，${props.day ?? "周四"}`}
			style={{
				marginTop: medium ? -24 : -20,
				width: medium ? 48 : 42,
				height: medium ? 48 : 42,
				borderRadius: 11,
				backgroundColor: EV_STAGE.surface,
				boxShadow: EV_MATERIAL_SHADOW,
				alignItems: "center",
				justifyContent: "center",
			}}
		>
			<Text style={{ fontSize: 10.5, lineHeight: 13, color: EV_DATE_RED }}>{props.day ?? "周四"}</Text>
			<Text
				style={{
					fontSize: medium ? 22 : 19,
					lineHeight: medium ? 26 : 22,
					marginTop: -2,
					color: EV_STAGE.fg,
					fontVariant: ["tabular-nums"],
				}}
			>
				{`${props.date ?? 14}`}
			</Text>
		</View>
	);

	const metaBlock = (
		<View style={{ marginTop: medium ? 8 : 6, flexDirection: "column", gap: 3 }}>
			<View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
				<Icons name="clock" size={14} color={EV_STAGE.muted} />
				<Text
					style={{
						numberOfLines: 1,
						flex: 1,
						minWidth: 0,
						fontSize: 12,
						lineHeight: 17,
						color: EV_STAGE.muted,
					}}
				>
					{props.time ?? "14:00 – 15:00 · Google Meet"}
				</Text>
			</View>
			<View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
				<Icons name="map-pin" size={14} color={EV_STAGE.muted} />
				<Text
					style={{
						numberOfLines: 1,
						flex: 1,
						minWidth: 0,
						fontSize: 12,
						lineHeight: 17,
						color: EV_STAGE.muted,
					}}
				>
					{props.place ?? "市场街 210 号 4 号工作室"}
				</Text>
				<View
					role="button"
					accessibilityLabel={props.directionsLabel ?? "路线"}
					onPress={() => props.onDirections?.()}
					onMouseEnter={() => learnHover.set(true)}
					onMouseLeave={() => learnHover.set(false)}
					style={{
						flexShrink: 0,
						flexDirection: "row",
						alignItems: "center",
						gap: 2,
						paddingVertical: 1,
						cursor: "pointer",
					}}
				>
					<Text
						style={{
							fontSize: 12,
							lineHeight: 17,
							fontWeight: "500",
							color: EV_STAGE.accent,
						}}
					>
						{props.directionsLabel ?? "路线"}
					</Text>
					<LearnChevron color={EV_STAGE.accent} hovered={learnHover} still={still} />
				</View>
			</View>
		</View>
	);

	const actionsRow = (
		<View style={{ flexDirection: "row", gap: 8, marginTop: medium ? 0 : 8 }}>
			<Button
				onPress={startJoin}
				accessibilityLabel={joinText()}
				style={{
					flex: 1,
					minWidth: 0,
					height: medium ? 36 : 32,
					borderRadius: 40,
					paddingHorizontal: 12,
					flexDirection: "row",
					alignItems: "center",
					justifyContent: "center",
					gap: 6,
					backgroundColor: EV_STAGE.accent,
					boxShadow: EV_CTA_SHADOW,
					...(still()
						? {}
						: {
								transitionProperty: "transform, background-color",
								transitionDuration: EV_MOTION.pressDur,
								transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
							}),
				}}
				hoverStyle={{ backgroundColor: T.accentHover }}
				activeStyle={{ transform: [{ scale: still() ? 1 : EV_MOTION.pressScale }] }}
			>
				<Icons name="play" size={14} color={EV_STAGE.onAccent} />
				<EventSwapText
					text={joinText}
					still={still}
					style={{
						fontSize: 12.5,
						lineHeight: 18,
						fontWeight: "500",
						color: EV_STAGE.onAccent,
					}}
					align="center"
				/>
			</Button>
			<Button
				onPress={toggleDecline}
				accessibilityLabel={declined() ? "已拒绝，点击撤销" : "拒绝"}
				style={{
					flexShrink: 0,
					height: medium ? 36 : 32,
					borderRadius: 40,
					paddingHorizontal: 12,
					flexDirection: "row",
					alignItems: "center",
					justifyContent: "center",
					backgroundColor: declined() ? T.dangerSoft : T.hoverTint,
					...(still()
						? {}
						: {
								transitionProperty: "transform, background-color",
								transitionDuration: EV_MOTION.declineDur,
								transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
							}),
				}}
				hoverStyle={{
					backgroundColor: declined() ? T.dangerSoftHover : T.surfaceSeparator,
				}}
				activeStyle={{ transform: [{ scale: still() ? 1 : EV_MOTION.pressScale }] }}
			>
				<MorphText
					text={() => (declined() ? props.declinedLabel ?? "已拒绝" : props.declineLabel ?? "拒绝")}
					still={still}
					style={{
						fontSize: 12.5,
						lineHeight: 18,
						fontWeight: "500",
						color: declined() ? T.dangerSoftFg : EV_STAGE.fg,
					}}
				/>
			</Button>
		</View>
	);

	return (
		<View
			style={{
				...EV_CARD,
				...widgetFrameStyle(props.size, props.width),
				flexDirection: medium ? "row" : "column",
			}}
			role="group"
			accessibilityLabel={props.title ?? "活动"}
		>
			<If
				when={medium}
				else={
					<View style={{ flex: 1, justifyContent: "space-between" }}>
						<View>
							{mapBanner}
							<View style={{ paddingHorizontal: 18, paddingBottom: 14 }}>
								{datePlate}
								<Text
									style={{
										marginTop: 8,
										fontSize: 20,
										lineHeight: 25,
										fontWeight: "600",
										color: EV_STAGE.fg,
										numberOfLines: 1,
									}}
								>
									{props.title ?? "发布评审"}
								</Text>
								{metaBlock}
								<View style={{ height: 1, marginTop: 8, marginBottom: 4, backgroundImage: EV_DIVIDER }} />
								<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 2 }}>
									<Text style={{ fontSize: 12, lineHeight: 16, color: EV_STAGE.muted }}>
										{`参会者 · ${attendees.length} 人参加`}
									</Text>
									<View style={{ flexDirection: "row" }}>
										{attendees.slice(0, 3).map((person, i) => avatar(person, i, false))}
									</View>
								</View>
								{actionsRow}
							</View>
						</View>
					</View>
				}
			>
				<View style={{ width: 280, flexShrink: 0 }}>
					{mapBanner}
					<View style={{ paddingHorizontal: 20, paddingBottom: 18, flex: 1, justifyContent: "space-between" }}>
						<View>
							{datePlate}
							<Text
								style={{
									marginTop: 10,
									fontSize: 24,
									lineHeight: 30,
									fontWeight: "600",
									color: EV_STAGE.fg,
									numberOfLines: 1,
								}}
							>
								{props.title ?? "发布评审"}
							</Text>
							{metaBlock}
						</View>
					</View>
				</View>
				<View style={{ width: 1, marginVertical: 20, backgroundColor: T.surfaceSeparator }} />
				<View style={{ flex: 1, minWidth: 0, padding: 20, justifyContent: "space-between" }}>
					<View style={{ gap: 8 }}>
						<Button
							onPress={togglePeople}
							accessibilityLabel={peopleOpen() ? "收起参会者" : "展开参会者"}
							selected={peopleOpen()}
							style={{
								marginHorizontal: -8,
								paddingHorizontal: 8,
								paddingVertical: 6,
								borderRadius: 10,
								flexDirection: "row",
								alignItems: "center",
								gap: 8,
							}}
							hoverStyle={{ backgroundColor: T.hoverTint }}
						>
							<Text style={{ flex: 1, minWidth: 0, fontSize: 13, lineHeight: 20, fontWeight: "600", color: EV_STAGE.fg }}>
								参会者
							</Text>
							<Text style={{ fontSize: 12, lineHeight: 16, color: EV_STAGE.muted, fontVariant: ["tabular-nums"] }}>
								{`${attendees.length} 人参加`}
							</Text>
						</Button>
						{peopleRow(true)}
						<View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 4 }}>
							{attendees.map((person) => (
								<View
									style={{
										paddingHorizontal: 9,
										paddingVertical: 4,
										borderRadius: 999,
										backgroundColor: alpha(person.bg, 0.55),
									}}
								>
									<Text style={{ fontSize: 11.5, lineHeight: 15, fontWeight: "500", color: person.fg }}>
										{person.name}
									</Text>
								</View>
							))}
						</View>
					</View>
					{actionsRow}
				</View>
			</If>
		</View>
	);
}

/** 画廊示例：同屏展示 small（300×300）与 medium（600×300）。 */
export function EventCardDemo() {
	return (
		<View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "flex-start", gap: 24 }}>
			<View style={{ gap: 8 }}>
				<Text style={{ fontSize: 11, fontWeight: "600", letterSpacing: 0.6, color: T.muted }}>Small · 300 × 300</Text>
				<EventCard size="small" />
			</View>
			<View style={{ gap: 8 }}>
				<Text style={{ fontSize: 11, fontWeight: "600", letterSpacing: 0.6, color: T.muted }}>Medium · 600 × 300</Text>
				<EventCard size="medium" />
			</View>
		</View>
	);
}