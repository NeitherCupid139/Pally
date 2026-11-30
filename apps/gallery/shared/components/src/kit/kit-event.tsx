// EventCard —— 活动卡：淡色地图头 + 日期牌 + 参会者头像悬停 + 加入 / 拒绝
//（transitions.dev「Event Card With Attendees」的 NSH 复刻与双尺寸精修）。
//
// 动效契约（数值逐条落地在 `EV_MOTION` / `EV_EASE`）：
//  [Decline] 形变 180ms / 宽度 240ms / blur 2px / 颜色 150ms
//  [Avatar hover] lift -4px / 320ms / scale 1.05 / falloff .45
//  [Join call label] 150ms ease-in-out / 4px / blur 2px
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
} from "nsgo";
import { Button } from "nsgo/base";
import { T } from "./kit";
import { Icons } from "../Icons";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

// ---------------------------------------------------------------------------
// 动效常量：CSS 自定义属性逐一落地
// ---------------------------------------------------------------------------

type EventBezier = [number, number, number, number];

export const EV_EASE = {
	/** --text-morph-ease / --ease-smooth-out / --avatar-ease-in */
	smoothOut: [0.22, 1, 0.36, 1] as EventBezier,
	/** --avatar-ease-out（回弹的超调曲线） */
	avatarOut: [0.34, 3.85, 0.64, 1] as EventBezier,
	/** --text-swap-ease（CSS ease-in-out） */
	easeInOut: [0.42, 0, 0.58, 1] as EventBezier,
} as const;

export const EV_MOTION = {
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
	"0 4px 20px rgba(0,0,0,0.08), 0 1px 4px rgba(0,0,0,0.06), 0 0 0 1px rgba(0,0,0,0.05)";
const EV_CTA_SHADOW = "0 1px 2px 0 rgba(0,0,0,0.18)";

const EV_CARD: ViewStyle = {
	width: 300,
	maxWidth: "100%",
	borderRadius: 24,
	backgroundColor: EV_STAGE.surface,
	boxShadow: EV_CARD_SHADOW,
	overflow: "hidden",
};

/** `#rrggbb` + alpha。 */
function alpha(hex: string, a: number): string {
	const h = hex.replace("#", "");
	const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h.slice(0, 6);
	const n = parseInt(full, 16) || 0;
	return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

// ---------------------------------------------------------------------------
// 地图头：300 × 104 的极简淡色地图底纹（无多余路线，底部柔和淡入卡面）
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

	// 道路网
	cx.strokeStyle = "#ffffff";
	cx.lineCap = "round";
	mapLine(cx, -10, 20, 310, 20, 4);
	mapLine(cx, 120, -10, 120, 114, 4);
	mapLine(cx, 228, -10, 228, 114, 3);
	mapLine(cx, 40, -10, 40, 114, 3);
	mapLine(cx, -10, 64, 310, 64, 3);
	mapLine(cx, 178, 20, 178, 64, 2.5);
	mapLine(cx, 80, 64, 80, 114, 2.5);
	mapLine(cx, -10, 92, 310, 34, 6);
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
	/** 保留兼容字段（卡片内不再显示多余的路线入口）。 */
	directionsLabel?: string;
	joinLabel?: string;
	connectingLabel?: string;
	declineLabel?: string;
	declinedLabel?: string;
	/** 保留兼容字段。 */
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

	const active = signal<number | null>(null);
	const phase = signal<"in" | "out">("in");

	const joinBusy = signal(false);
	const joinText = signal(props.joinLabel ?? "加入通话");
	const declined = signal(false);

	let joinTimer: any;
	let joinFreeTimer: any;

	effect(() => () => {
		clearTimeout(joinTimer);
		clearTimeout(joinFreeTimer);
	});

	const shiftOf = (i: number) => {
		const a = active();
		if (a == null || still()) return 0;
		return EV_MOTION.avatarLift * Math.pow(EV_MOTION.avatarFalloff, Math.abs(i - a));
	};
	const scaleOf = (i: number) => (active() === i && !still() ? EV_MOTION.avatarScale : 1);

	const avatar = (person: EventAttendee, i: number, hoverable: boolean, size = 28) => (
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
				width: size,
				height: size,
				borderRadius: size / 2,
				marginLeft: i === 0 ? 0 : -6,
				zIndex: active() === i ? 2 : undefined,
				alignItems: "center",
				justifyContent: "center",
				backgroundColor: alpha(person.bg, 0.85),
				boxShadow: `0 0 0 2px ${EV_STAGE.surface}, inset 0 0 0 1px rgba(0,0,0,0.03)`,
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
			<Text style={{ fontSize: size <= 24 ? 10 : 11, fontWeight: "600", lineHeight: 12, color: person.fg }}>
				{person.initials}
			</Text>
		</View>
	);

	const peopleRow = (hoverable: boolean) => (
		<View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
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
			<If when={attendees.length > 0}>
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
					{attendees.length >= 2
						? `${attendees[0]!.name.split(" ")[0]}、${attendees[1]!.name.split(" ")[0]} 等 ${attendees.length} 人`
						: `${attendees[0]!.name}`}
				</Text>
			</If>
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

	const bannerHeight = medium ? 104 : 68;
	const mapBanner = (
		<View style={{ position: "relative", height: bannerHeight, overflow: "hidden" }} accessibilityElementsHidden>
			<View style={{ opacity: 0.52 }}>
				<Canvas
					style={{ width: "100%", height: bannerHeight }}
					draw={(cx, box) => {
						cx.save();
						cx.scale(box.width / MAP_W, bannerHeight / MAP_H);
						drawMap(cx);
						cx.restore();
					}}
				/>
			</View>
			{/* 底边柔和淡入卡面，消除硬切缝 */}
			<View
				style={{
					position: "absolute",
					left: 0,
					right: 0,
					bottom: 0,
					height: 24,
					backgroundImage: `linear-gradient(to bottom, transparent, ${EV_STAGE.surface})`,
					pointerEvents: "none",
				}}
			/>
			<View
				style={{
					position: "absolute",
					left: "56%",
					top: "44%",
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
				marginTop: medium ? -26 : -24,
				width: medium ? 48 : 44,
				height: medium ? 48 : 44,
				borderRadius: 12,
				backgroundColor: EV_STAGE.surface,
				boxShadow: EV_MATERIAL_SHADOW,
				alignItems: "center",
				justifyContent: "center",
				flexShrink: 0,
			}}
		>
			<Text style={{ fontSize: 10.5, fontWeight: "600", lineHeight: 13, color: EV_DATE_RED }}>
				{props.day ?? "周四"}
			</Text>
			<Text
				style={{
					fontSize: medium ? 22 : 19,
					fontWeight: "600",
					lineHeight: medium ? 25 : 22,
					marginTop: -1,
					color: EV_STAGE.fg,
					fontVariant: ["tabular-nums"],
				}}
			>
				{`${props.date ?? 14}`}
			</Text>
		</View>
	);

	const metaBlock = (
		<View style={{ marginTop: medium ? 10 : 8, flexDirection: "column", gap: 5 }}>
			<View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
				<Icons name="clock" size={13.5} color={EV_STAGE.muted} />
				<Text
					style={{
						numberOfLines: 1,
						flex: 1,
						minWidth: 0,
						fontSize: 12.5,
						lineHeight: 17,
						color: EV_STAGE.muted,
					}}
				>
					{props.time ?? "14:00 – 15:00 · Google Meet"}
				</Text>
			</View>
			<View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
				<Icons name="map-pin" size={13.5} color={EV_STAGE.muted} />
				<Text
					style={{
						numberOfLines: 1,
						flex: 1,
						minWidth: 0,
						fontSize: 12.5,
						lineHeight: 17,
						color: EV_STAGE.muted,
					}}
				>
					{props.place ?? "市场街 210 号 4 号工作室"}
				</Text>
			</View>
		</View>
	);

	const actionsRow = (
		<View style={{ flexDirection: "row", gap: 8 }}>
			<Button
				onPress={startJoin}
				accessibilityLabel={joinText()}
				style={{
					flex: 1,
					minWidth: 0,
					height: 36,
					borderRadius: 999,
					paddingHorizontal: 14,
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
				<Icons name="play" size={13.5} color={EV_STAGE.onAccent} />
				<EventSwapText
					text={joinText}
					still={still}
					style={{
						fontSize: 13,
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
					height: 36,
					borderRadius: 999,
					paddingHorizontal: 14,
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
						fontSize: 13,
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
					<View style={{ flex: 1, flexDirection: "column" }}>
						{mapBanner}
						<View
							style={{
								flex: 1,
								paddingHorizontal: 18,
								paddingBottom: 16,
								justifyContent: "space-between",
							}}
						>
							<View>
								{/* 顶行：左侧日期牌浮于地图底缘，右侧紧凑叠放参会者头像 */}
								<View
									style={{
										flexDirection: "row",
										alignItems: "flex-end",
										justifyContent: "space-between",
										gap: 10,
									}}
								>
									{datePlate}
									<If when={attendees.length > 0}>
										<View style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingBottom: 2 }}>
											<View style={{ flexDirection: "row" }}>
												{attendees.slice(0, 3).map((person, i) => avatar(person, i, false, 24))}
											</View>
											<Text style={{ fontSize: 11.5, lineHeight: 15, color: EV_STAGE.muted, fontVariant: ["tabular-nums"] }}>
												{`${attendees.length} 人`}
											</Text>
										</View>
									</If>
								</View>

								<Text
									style={{
										marginTop: 10,
										fontSize: 19,
										lineHeight: 24,
										fontWeight: "600",
										color: EV_STAGE.fg,
										numberOfLines: 1,
									}}
								>
									{props.title ?? "发布评审"}
								</Text>
								{metaBlock}
							</View>

							{/* 按钮组稳固锚定在 300×300 小卡底部 */}
							{actionsRow}
						</View>
					</View>
				}
			>
				<View style={{ width: 280, flexShrink: 0, flexDirection: "column" }}>
					{mapBanner}
					<View style={{ paddingHorizontal: 20, paddingBottom: 20, flex: 1 }}>
						{datePlate}
						<Text
							style={{
								marginTop: 12,
								fontSize: 22,
								lineHeight: 28,
								fontWeight: "600",
								color: EV_STAGE.fg,
								numberOfLines: 2,
							}}
						>
							{props.title ?? "发布评审"}
						</Text>
						{metaBlock}
					</View>
				</View>
				<View style={{ width: 1, marginVertical: 20, backgroundColor: T.surfaceSeparator }} />
				<View style={{ flex: 1, minWidth: 0, padding: 20, justifyContent: "space-between" }}>
					<View style={{ gap: 12 }}>
						<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
							<Text style={{ fontSize: 13, lineHeight: 18, fontWeight: "600", color: EV_STAGE.fg }}>
								参会者
							</Text>
							<Text style={{ fontSize: 12, lineHeight: 16, color: EV_STAGE.muted, fontVariant: ["tabular-nums"] }}>
								{`${attendees.length} 人参加`}
							</Text>
						</View>
						{peopleRow(true)}
						<If when={attendees.length > 0}>
							<View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
								{attendees.map((person) => (
									<View
										style={{
											paddingHorizontal: 10,
											paddingVertical: 4,
											borderRadius: 999,
											backgroundColor: alpha(person.bg, 0.6),
										}}
									>
										<Text style={{ fontSize: 11.5, lineHeight: 15, fontWeight: "500", color: person.fg }}>
											{person.name}
										</Text>
									</View>
								))}
							</View>
						</If>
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
