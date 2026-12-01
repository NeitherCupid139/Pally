// CalendarDayCard —— 日历日卡：周条滑动药丸、日程横向滑入、日期头交叉模糊、
// 彩色会议块与头像悬停（transitions.dev「Calendar Day Card」的 NSH 复刻）。
//
// 移植到 Pally 的 NSH（[nsh.dev](https://nsh.dev/)）TSX 时，下面这些是仓库现状
// 决定的适配（与 `kit-event.tsx` / `kit-focus.tsx` 同一条路径）：
// 1. 没有 CSS 的 `grid-area` 叠页与 `@property` 遮罩：日程页改为绝对叠放 +
//    每页一个 `opacity / transform` 过渡；页高由 `onLayout` 实测后取最大值，
//    和原 `grid` 的「卡片高度取最高一天」一致。
// 2. 原 `.t-page` 的 `filter: blur(3px)` 不参与原生过渡：每页画「清晰层 + 静态
//    模糊层」，用一个 0→1 的动画值在同一页内交叉淡入淡出；外层再叠整页淡出，
//    因此退场页先化开再消失、入场页由糊转清。
// 3. 周条药丸用每个 tab 的 `onLayout` 实测 `origin.x / width`，药丸只补间
//    `translateX` 与 `width`（250ms / cubic-bezier(.22,1,.36,1)）；首帧不播动画。
// 4. 日期头三段文字（星期 / 日期 / 场数）用交叉模糊换字：新字立即占位、旧字
//    模糊淡出，宽度交给 `LayoutAnimation`（总 200ms 淡化 / 240ms 宽度）。
// 5. 会议头像没有外链照片：改用首字母头像（同一批 avvvatars 色板），悬停抬起
//    -4px、指数衰减 .45、当前位缩放 1.05，进出场曲线与原组件一致。
// 6. `--stage-*` 映射到 Pally 令牌（`CD_STAGE`）；会议色板是组件插图色。
// 7. 按钮按压沿用 NSH 原生按压态（`activeStyle`），tab 缩放 .95 / 150ms。
//
// 原 CSS 的 `@motion` 契约（数值逐条落地在 `CD_MOTION` / `CD_EASE`）：
//  [Day switch] 250ms / cubic-bezier(.22,1,.36,1)（药丸 translateX + width）
//  [Schedule slide] 250ms / 8px / blur 3px / fade 250ms（同一条曲线）
//  [Date header] 200ms 交叉模糊 / 2px / ease-in-out；宽度 240ms
//  [Avatar hover] lift -4px / 320ms / 1.05 / falloff .45
//  [Button press] tab .95 / 其余 .99 / 150ms

import {
	LayoutAnimation,
	Text,
	View,
	createAnimatedValue,
	effect,
	reduceMotion,
	signal,
	colorScheme,
	type TextStyle,
	type ViewStyle,
} from "nsgo";
import { Button } from "nsgo/base";
import { DemoBlock, T, TShadow } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

// ---------------------------------------------------------------------------
// 动效常量：CSS 自定义属性逐一落地
// ---------------------------------------------------------------------------

type CalBezier = [number, number, number, number];

export const CD_EASE = {
	/** --tabs-ease / --page-slide-ease / --page-fade-ease / --text-soft-resize-ease */
	smoothOut: [0.22, 1, 0.36, 1] as CalBezier,
	/** --text-soft-ease（CSS ease-in-out） */
	easeInOut: [0.42, 0, 0.58, 1] as CalBezier,
	/** --avatar-ease-out（回弹的超调曲线） */
	avatarOut: [0.34, 3.85, 0.64, 1] as CalBezier,
} as const;

export const CD_MOTION = {
	tabsDur: 250,
	tabsEase: CD_EASE.smoothOut,
	slideDur: 250,
	slideDistance: 8,
	pageBlur: 3,
	fadeDur: 250,
	slideEase: CD_EASE.smoothOut,
	fadeEase: CD_EASE.smoothOut,
	textSoftDur: 200,
	textSoftBlur: 2,
	textSoftEase: CD_EASE.easeInOut,
	textSoftResizeDur: 240,
	textSoftResizeEase: CD_EASE.smoothOut,
	avatarLift: -4,
	avatarDur: 320,
	avatarScale: 1.05,
	avatarFalloff: 0.45,
	avatarEaseIn: CD_EASE.smoothOut,
	avatarEaseOut: CD_EASE.avatarOut,
	pressScale: 0.99,
	tabPressScale: 0.95,
	pressDur: 150,
	pressEase: CD_EASE.smoothOut,
} as const;

// ---------------------------------------------------------------------------
// 舞台令牌：--stage-* → Pally 令牌
// ---------------------------------------------------------------------------

export const CD_STAGE = {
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

const CD_CARD: ViewStyle = {
	width: 300,
	maxWidth: "100%",
	padding: 24,
	borderRadius: 24,
	backgroundColor: CD_STAGE.surface,
	boxShadow:
		"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
	flexDirection: "column",
	gap: 16,
};
const CD_TAB_H = 52;
const CD_TAB_RADIUS = 12;

/** `#rrggbb` + alpha。 */
function alpha(hex: string, a: number): string {
	const h = hex.replace("#", "");
	const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h.slice(0, 6);
	const n = parseInt(full, 16) || 0;
	return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

// ---------------------------------------------------------------------------
// 数据
// ---------------------------------------------------------------------------

export interface CalendarAttendee {
	initials: string;
	name: string;
	bg: string;
	fg: string;
}

const PEOPLE: Record<string, CalendarAttendee> = {
	MC: { initials: "MC", name: "Maya Chen", bg: "#D8E8F3", fg: "#222A54" },
	LP: { initials: "LP", name: "Leo Park", bg: "#E7F9F3", fg: "#216E55" },
	AR: { initials: "AR", name: "Ana Ruiz", bg: "#EBE6EF", fg: "#AB133E" },
	NB: { initials: "NB", name: "Nina Brooks", bg: "#F2FFD1", fg: "#526E0C" },
	PN: { initials: "PN", name: "Priya Nair", bg: "#FDEFE2", fg: "#C56511" },
	TH: { initials: "TH", name: "Tom Hale", bg: "#D8E8F3", fg: "#222A54" },
	JW: { initials: "JW", name: "Jade Wu", bg: "#E7F9F3", fg: "#216E55" },
	SO: { initials: "SO", name: "Sam Okafor", bg: "#EBE6EF", fg: "#AB133E" },
};

export interface CalendarMeeting {
	title: string;
	time: string;
	place: string;
	/** 会议色（色条与软底）。 */
	color: string;
	people?: CalendarAttendee[];
}

export interface CalendarDay {
	/** 周条上的短名（周一）。 */
	dow: string;
	/** 日期数字。 */
	num: number;
	/** 日期头的全名（星期四）。 */
	label: string;
	/** 日期头的日期文案（3 月 14 日）。 */
	dateLabel: string;
	meetings: CalendarMeeting[];
}

const BLUE = "#1C5FFB";
const VIOLET = "#B01CFB";
const ORANGE = "#EF8121";
const GREEN = "#1EBB26";
const RED = "#EC4A4A";

const DEFAULT_DAYS: CalendarDay[] = [
	{
		dow: "周一",
		num: 11,
		label: "星期一",
		dateLabel: "3 月 11 日",
		meetings: [
			{ title: "周会规划", time: "9:30 – 10:15", place: "2 号会议室", color: BLUE },
			{ title: "设计评审", time: "14:00 – 15:00", place: "工作室", color: VIOLET, people: [PEOPLE.MC, PEOPLE.SO] },
		],
	},
	{
		dow: "周二",
		num: 12,
		label: "星期二",
		dateLabel: "3 月 12 日",
		meetings: [
			{ title: "路线图评审", time: "10:00 – 11:00", place: "Zoom", color: ORANGE, people: [PEOPLE.LP, PEOPLE.AR, PEOPLE.NB] },
			{ title: "与 Priya 午餐", time: "13:30 – 14:30", place: "咖啡厅", color: GREEN, people: [PEOPLE.PN] },
			{ title: "招聘同步", time: "16:00 – 16:30", place: "4 号会议室", color: BLUE },
		],
	},
	{
		dow: "周三",
		num: 13,
		label: "星期三",
		dateLabel: "3 月 13 日",
		meetings: [
			{ title: "客户通话", time: "11:00 – 11:30", place: "Zoom", color: RED, people: [PEOPLE.TH, PEOPLE.JW] },
			{ title: "Sprint 演示", time: "15:00 – 16:00", place: "工作室", color: VIOLET },
		],
	},
	{
		dow: "周四",
		num: 14,
		label: "星期四",
		dateLabel: "3 月 14 日",
		meetings: [
			{ title: "站会", time: "9:00 – 9:15", place: "Zoom", color: BLUE },
			{ title: "产品评审", time: "11:30 – 12:30", place: "2 号会议室", color: VIOLET, people: [PEOPLE.JW, PEOPLE.LP, PEOPLE.TH] },
			{ title: "与 Maya 1:1", time: "16:00 – 16:30", place: "咖啡厅", color: GREEN, people: [PEOPLE.MC] },
		],
	},
	{
		dow: "周五",
		num: 15,
		label: "星期五",
		dateLabel: "3 月 15 日",
		meetings: [
			{ title: "复盘", time: "10:00 – 10:45", place: "工作室", color: ORANGE, people: [PEOPLE.AR, PEOPLE.SO, PEOPLE.NB] },
			{ title: "团队小酌", time: "15:30 – 16:30", place: "天台", color: GREEN },
		],
	},
];

// ---------------------------------------------------------------------------
// 日期头交叉模糊换字：新字立即占位、旧字模糊淡出，宽度交给 LayoutAnimation
// ---------------------------------------------------------------------------

function SoftText(props: {
	text: () => string;
	style: TextStyle;
	still: () => boolean;
}) {
	const shown = signal(props.text());
	const prev = signal("");
	const p = createAnimatedValue(1);
	let last = props.text();
	let timer: any;
	effect(() => {
		const next = props.text();
		if (next === last) return;
		const old = last;
		last = next;
		clearTimeout(timer);
		if (props.still()) {
			shown.set(next);
			prev.set("");
			p.set(1);
			return;
		}
		LayoutAnimation.configureNext({
			duration: CD_MOTION.textSoftResizeDur,
			update: { type: "easeInEaseOut" },
		});
		prev.set(old);
		shown.set(next);
		p.set(0);
		void p.timing(1, { duration: CD_MOTION.textSoftDur, easing: CD_MOTION.textSoftEase });
		timer = setTimeout(() => prev.set(""), CD_MOTION.textSoftResizeDur + 40);
	});
	effect(() => () => clearTimeout(timer));

	return (
		<View style={{ position: "relative" }}>
			<Text style={{ ...props.style, opacity: p }}>{shown()}</Text>
			<If when={!!prev() && !props.still()}>
				<View accessibilityElementsHidden style={{ position: "absolute", left: 0, top: 0 }}>
					<Text
						style={{
							...props.style,
							opacity: p.sub(1).mul(-1),
							filter: `blur(${CD_MOTION.textSoftBlur}px)`,
						}}
					>
						{prev()}
					</Text>
				</View>
			</If>
		</View>
	);
}

// ---------------------------------------------------------------------------
// 会议块：色条 + 标题 / 时间 + 头像组（悬停抬起）
// ---------------------------------------------------------------------------

function MeetingPeople(props: { people: CalendarAttendee[]; still: () => boolean; interactive: () => boolean }) {
	const active = signal<number | null>(null);
	const phase = signal<"in" | "out">("in");
	const shiftOf = (i: number) => {
		const a = active();
		if (a == null || props.still()) return 0;
		return CD_MOTION.avatarLift * Math.pow(CD_MOTION.avatarFalloff, Math.abs(i - a));
	};
	const scaleOf = (i: number) => (active() === i && !props.still() ? CD_MOTION.avatarScale : 1);

	return (
		<View
			role="group"
			accessibilityLabel="参会者"
			onMouseLeave={
				() => {
					if (!props.interactive()) return;
					phase.set("out");
					active.set(null);
				}
			}
			style={{ flexDirection: "row", alignItems: "center", flexShrink: 0 }}
		>
			{props.people.map((person, i) => (
				<View
					role="image"
					accessibilityLabel={person.name}
					onMouseEnter={
						() => {
							if (!props.interactive()) return;
							phase.set("in");
							active.set(i);
						}
					}
					style={{
						width: 24,
						height: 24,
						borderRadius: 12,
						marginLeft: i === 0 ? 0 : -6,
						zIndex: active() === i ? 2 : undefined,
						alignItems: "center",
						justifyContent: "center",
						backgroundColor: alpha(person.bg, 0.7),
						boxShadow: `inset 0 0 0 1px rgba(0,0,0,0.08)`,
						...(props.still()
							? {}
							: {
									transform: [{ translateY: shiftOf(i) }, { scale: scaleOf(i) }],
									transitionProperty: "transform",
									transitionDuration: CD_MOTION.avatarDur,
									transitionTimingFunction:
										phase() === "out"
											? "cubic-bezier(0.34, 3.85, 0.64, 1)"
											: "cubic-bezier(0.22, 1, 0.36, 1)",
								}),
					}}
				>
					<Text style={{ fontSize: 10, fontWeight: "500", lineHeight: 11, color: person.fg }}>
						{person.initials}
					</Text>
				</View>
			))}
		</View>
	);
}

function MeetingTile(props: {
	meeting: CalendarMeeting;
	still: () => boolean;
	interactive: () => boolean;
}) {
	const m = props.meeting;
	const tint = () => (colorScheme() === "dark" ? 0.14 : 0.07);
	return (
		<View
			style={{
				flexDirection: "row",
				alignItems: "center",
				gap: 12,
				paddingTop: 8,
				paddingBottom: 8,
				paddingLeft: 8,
				paddingRight: 12,
				borderRadius: 12,
				backgroundColor: alpha(m.color, tint()),
			}}
		>
			<View
				style={{
					width: 3,
					alignSelf: "stretch",
					borderRadius: 2,
					backgroundColor: m.color,
				}}
			/>
			<View style={{ flex: 1, minWidth: 0 }}>
				<Text
					style={{
						numberOfLines: 1,
						fontSize: 13,
						lineHeight: 20,
						fontWeight: "500",
						color: CD_STAGE.fg,
					}}
				>
					{m.title}
				</Text>
				<Text
					style={{
						numberOfLines: 1,
						fontSize: 12,
						lineHeight: 16,
						color: CD_STAGE.muted,
					}}
				>
					{`${m.time} · ${m.place}`}
				</Text>
			</View>
			<If when={(m.people?.length ?? 0) > 0}>
				<MeetingPeople people={m.people ?? []} still={props.still} interactive={props.interactive} />
			</If>
		</View>
	);
}

// ---------------------------------------------------------------------------
// 卡片
// ---------------------------------------------------------------------------

export interface CalendarDayCardProps {
	days?: CalendarDay[];
	/** 初始选中的天（默认周四）。 */
	defaultIndex?: number;
	onSelectDay?: (index: number, day: CalendarDay) => void;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
}

export function CalendarDayCard(props: CalendarDayCardProps) {
	const medium = isMediumWidget(props.size);
	const days = props.days ?? DEFAULT_DAYS;
	const still = () => reduceMotion();
	const active = signal(Math.min(days.length - 1, Math.max(0, props.defaultIndex ?? 3)));

	// 药丸位置：每个 tab 的 onLayout 实测（相对周条容器）。
	const rects = signal<{ x: number; w: number }[]>([]);
	const pillReady = signal(false);
	let readyScheduled = false;
	const onTabLayout = (index: number, x: number, w: number) => {
		rects.update((list) => {
			const next = list.slice();
			next[index] = { x, w };
			return next;
		});
		if (!readyScheduled && rects().filter(Boolean).length === days.length) {
			readyScheduled = true;
			requestAnimationFrame(() => pillReady.set(true));
		}
	};
	const pillRect = () => rects()[active()] ?? { x: 0, w: 0 };

	// 日程页：每页一组「整页可见度 / 清晰度」动画值，叠放后取最高页高。
	const heights = signal<number[]>([]);
	const vis = days.map((_, i) => createAnimatedValue(i === active() ? 1 : 0));
	const sharp = days.map((_, i) => createAnimatedValue(i === active() ? 1 : 0));
	const maxHeight = () => Math.max(0, ...heights());
	const onPageLayout = (index: number, h: number) => {
		heights.update((list) => {
			if (list[index] === h) return list;
			const next = list.slice();
			next[index] = h;
			return next;
		});
	};

	const selectDay = (index: number) => {
		if (index === active()) return;
		active.set(index);
		props.onSelectDay?.(index, days[index]);
		days.forEach((_, i) => {
			const target = i === index ? 1 : 0;
			if (still()) {
				vis[i].set(target);
				sharp[i].set(target);
			} else {
				void vis[i].timing(target, { duration: CD_MOTION.fadeDur, easing: CD_MOTION.fadeEase });
				void sharp[i].timing(target, { duration: CD_MOTION.slideDur, easing: CD_MOTION.slideEase });
			}
		});
	};

	const sideOf = (index: number) =>
		index === active() ? 0 : index < active() ? -CD_MOTION.slideDistance : CD_MOTION.slideDistance;

	const headerDay = () => days[active()]?.label ?? "";
	const headerDate = () => days[active()]?.dateLabel ?? "";
	const headerCount = () => `${days[active()]?.meetings.length ?? 0}`;

	const page = (day: CalendarDay, index: number, interactive: () => boolean) => (
		<View
			style={{
				position: "absolute",
				left: 0,
				right: 0,
				top: 0,
				opacity: vis[index],
				pointerEvents: index === active() ? "auto" : "none",
				...(still()
					? { transform: [{ translateX: sideOf(index) }] }
					: {
							transform: [{ translateX: sideOf(index) }],
							transitionProperty: "transform",
							transitionDuration: CD_MOTION.slideDur,
							transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
						}),
			}}
			onLayout={({ bounds }) => onPageLayout(index, bounds.size.height)}
		>
			<View style={{ opacity: sharp[index] }}>
				<View style={{ flexDirection: "column", gap: 8 }}>
					{day.meetings.map((mtg) => (
						<MeetingTile
							meeting={mtg}
							still={still}
							interactive={interactive}
						/>
					))}
				</View>
			</View>
			<If when={!still()}>
				<View
					accessibilityElementsHidden
					style={{
						position: "absolute",
						left: 0,
						right: 0,
						top: 0,
						opacity: sharp[index].sub(1).mul(-1),
						filter: `blur(${CD_MOTION.pageBlur}px)`,
						pointerEvents: "none",
					}}
				>
					<View style={{ flexDirection: "column", gap: 8 }}>
						{day.meetings.map((mtg) => (
							<MeetingTile meeting={mtg} still={still} interactive={() => false} />
						))}
					</View>
				</View>
			</If>
		</View>
	);

	const tabH = medium ? CD_TAB_H : 42;
	const dateMeta = (
		<View
			style={{
				flexDirection: "row",
				alignItems: "center",
				flexWrap: medium ? "wrap" : "nowrap",
				flexShrink: 0,
			}}
		>
			<SoftText
				text={headerDate}
				still={still}
				style={{ fontSize: 12, lineHeight: 16, color: CD_STAGE.muted }}
			/>
			<Text style={{ fontSize: 12, lineHeight: 16, color: CD_STAGE.muted }}> · </Text>
			<SoftText
				text={headerCount}
				still={still}
				style={{
					fontSize: 12,
					lineHeight: 16,
					color: CD_STAGE.muted,
					fontVariant: ["tabular-nums"],
				}}
			/>
			<Text style={{ fontSize: 12, lineHeight: 16, color: CD_STAGE.muted }}> 场会议</Text>
		</View>
	);

	const dateHead = (
		<View
			style={
				medium
					? { flexDirection: "column", gap: 2 }
					: {
							flexDirection: "row",
							alignItems: "center",
							justifyContent: "space-between",
							gap: 8,
						}
			}
		>
			<SoftText
				text={headerDay}
				still={still}
				style={{ fontSize: medium ? 28 : 20, lineHeight: medium ? 34 : 25, fontWeight: "500", color: CD_STAGE.fg }}
			/>
			{dateMeta}
		</View>
	);

	const weekStrip = (
		<View
			style={{
				position: "relative",
				flexDirection: "row",
				alignItems: "center",
				gap: 2,
				padding: 4,
				borderRadius: 14,
				backgroundColor: T.hoverTint,
			}}
		>
			<View
				style={{
					position: "absolute",
					top: 4,
					left: 0,
					height: tabH,
					width: pillRect().w,
					borderRadius: CD_TAB_RADIUS,
					backgroundColor: CD_STAGE.surface,
					boxShadow: TShadow.surface,
					transform: [{ translateX: pillRect().x }],
					zIndex: 0,
					pointerEvents: "none",
					...(still() || !pillReady()
						? {}
						: {
								transitionProperty: "transform",
								transitionDuration: CD_MOTION.tabsDur,
								transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
							}),
				}}
			/>
			<Each of={days} key={(d, i) => i}>
				{(day, idx) => {
					const selected = () => idx() === active();
					return (
						<View
							onLayout={({ bounds }) =>
								onTabLayout(idx(), bounds.origin.x, bounds.size.width)
							}
							style={{ flex: 1, minWidth: 0, zIndex: 1 }}
						>
							<Button
								onPress={() => selectDay(idx())}
								accessibilityLabel={`${day().label}，${day().dateLabel}`}
								selected={selected()}
								style={{
									width: "100%",
									height: tabH,
									borderRadius: CD_TAB_RADIUS,
									flexDirection: "column",
									alignItems: "center",
									justifyContent: "center",
									gap: 1,
									backgroundColor: "transparent",
									...(still()
										? {}
										: {
												transitionProperty: "transform, background-color",
												transitionDuration: CD_MOTION.pressDur,
												transitionTimingFunction:
													"cubic-bezier(0.22, 1, 0.36, 1)",
											}),
								}}
								hoverStyle={selected() ? undefined : { backgroundColor: T.hoverTint }}
								activeStyle={{
									transform: [{ scale: still() ? 1 : CD_MOTION.tabPressScale }],
								}}
								focusStyle={{
									boxShadow: `0 0 0 2px ${CD_STAGE.surface}, 0 0 0 4px ${CD_STAGE.accent}`,
								}}
							>
								<Text style={{ fontSize: 11, lineHeight: 14, color: CD_STAGE.muted }}>
									{day().dow}
								</Text>
								<Text
									style={{
										fontSize: medium ? 15 : 13.5,
										lineHeight: medium ? 20 : 17,
										color: CD_STAGE.fg,
										fontVariant: ["tabular-nums"],
									}}
								>
									{`${day().num}`}
								</Text>
							</Button>
						</View>
					);
				}}
			</Each>
		</View>
	);

	const scheduleStack = (
		<View style={{ position: "relative", flex: 1, minHeight: 0, height: maxHeight() || undefined }}>
			<Each of={days} key={(d, i) => i}>
				{(day, idx) => page(day(), idx(), () => idx() === active())}
			</Each>
		</View>
	);

	return (
		<View
			role="group"
			accessibilityLabel="日历"
			style={{
				...CD_CARD,
				...widgetFrameStyle(props.size, props.width),
				padding: medium ? 20 : 16,
				gap: medium ? 20 : 10,
				flexDirection: medium ? "row" : "column",
			}}
		>
			<If
				when={medium}
				else={
					<View style={{ flex: 1, minHeight: 0, gap: 10 }}>
						{dateHead}
						{weekStrip}
						{scheduleStack}
					</View>
				}
			>
				<View style={{ width: 236, flexShrink: 0, justifyContent: "space-between" }}>
					{dateHead}
					{weekStrip}
				</View>
				<View style={{ width: 1, backgroundColor: T.surfaceSeparator }} />
				<View style={{ flex: 1, minWidth: 0, minHeight: 0, justifyContent: "center" }}>
					{scheduleStack}
				</View>
			</If>
		</View>
	);
}

/** 画廊示例：同屏展示 small（300×300）与 medium（600×300）。 */
export function CalendarDayCardDemo() {
	return (
		<View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "flex-start", gap: 24 }}>
			<View style={{ gap: 8 }}>
				<Text style={{ fontSize: 11, fontWeight: "600", letterSpacing: 0.6, color: T.muted }}>Small · 300 × 300</Text>
				<CalendarDayCard size="small" />
			</View>
			<View style={{ gap: 8 }}>
				<Text style={{ fontSize: 11, fontWeight: "600", letterSpacing: 0.6, color: T.muted }}>Medium · 600 × 300</Text>
				<CalendarDayCard size="medium" />
			</View>
		</View>
	);
}