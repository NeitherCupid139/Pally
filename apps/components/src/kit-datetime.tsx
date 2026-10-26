// 套件 · 日期时间族 —— Calendar / RangeCalendar / DateField / DatePicker /
// DateRangePicker / TimeField。
//
// 视觉规格：Calendar 对照 HeroUI v3 calendar.css——容器 252 宽；头部 = 两侧
// 24 圆导航钮（chevron 16 accent-soft-foreground、hover default、按 0.95、
// 到界禁用）+ flex-1 月份 14 medium；星期行 12 muted（short 三字母）；日期格
// 36 圆 14 medium——当日 accent-soft 底 accent-soft-foreground 字、选中 accent
// 底白字、选中+月外 default 底、月外 muted 半透明、min/max 禁用删除线 0.5、
// unavailable 0.5、按压 0.95；年选择器 = trigger（chevron 展开换 down）+
// 20 年三列滑窗覆盖层。其余（RangeCalendar 的区间 = 两端 accent 中段
// default-soft；字段 = 字段框 + 末位日历/时钟图标；Picker 浮层自绘）待各自
// 文档的 1:1 轮次。

import { Scroll, Text, View, signal, type JSX, type ViewStyle, type YNode } from "nsh";
import { Button } from "nsh/base";
import { shadow, space, text } from "./tokens";
import { Icon } from "./Icon";
import { DemoBlock, KitPopover, StyledButton, T, TShadow } from "./kit";
import { ButtonGroup } from "./kit-buttons";
import { FieldDescription } from "./kit-forms";

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

/** 2025-09：1 日是周一（偏移 1），共 30 天。 */
function CalendarGrid(props: {
	selected?: number;
	today?: number;
	range?: [number, number];
	onPick?: (day: number) => void;
}) {
	const offset = 1;
	const cells: Array<number | null> = [
		...Array.from({ length: offset }, () => null),
		...Array.from({ length: 30 }, (_, i) => i + 1),
	];
	const dayCell = (day: number) => {
		const isSelected = props.selected === day;
		const isToday = props.today === day;
		const inRange =
			props.range && day > props.range[0] && day < props.range[1];
		const isEndpoint = props.range && (day === props.range[0] || day === props.range[1]);
		return (
			<Button
				onPress={() => props.onPick?.(day)}
				accessibilityLabel={`September ${day}`}
				style={{
					width: 36,
					height: 36,
					alignItems: "center",
					justifyContent: "center",
					borderRadius: 999,
					backgroundColor: isSelected || isEndpoint ? T.accent : inRange ? T.defaultSoft : "transparent",
				}}
				hoverStyle={
					isSelected || isEndpoint
						? { backgroundColor: T.accent }
						: { backgroundColor: T.defaultBg }
				}
			>
				<If
					when={isToday && !isSelected}
					else={
						<Text
							style={{
								fontSize: text.sm.size,
								fontWeight: "500",
								color: isSelected || isEndpoint ? T.accentFg : T.foreground,
							}}
						>
							{String(day)}
						</Text>
					}
				>
					<View
						style={{
							width: 24,
							height: 24,
							borderRadius: 12,
							backgroundColor: T.defaultBg,
							alignItems: "center",
							justifyContent: "center",
						}}
					>
						<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.accentSoftFg }}>
							{String(day)}
						</Text>
					</View>
				</If>
			</Button>
		);
	};
	return (
		<View style={{ width: 252, gap: space.x1 }}>
			<View style={{ flexDirection: "row" }}>
				{WEEKDAYS.map((label) => (
					<View style={{ flex: 1, alignItems: "center", paddingBottom: space.x2 }}>
						<Text style={{ fontSize: text.xs.size, fontWeight: "500", color: T.muted }}>{label}</Text>
					</View>
				))}
			</View>
			<View style={{ flexDirection: "row", flexWrap: "wrap" }}>
				{cells.map((day) => (
					<View style={{ width: "14.28%", alignItems: "center" }}>
						<If when={day === null} else={day !== null ? dayCell(day) : null}>
							<View style={{ width: 36, height: 36 }} />
						</If>
					</View>
				))}
			</View>
		</View>
	);
}

/** 日历头部：两侧 24 方钮 + 居中月份。 */
function CalendarHeader(props: { title: string }) {
	return (
		<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 2, paddingBottom: space.x4 }}>
			<Button
				onPress={() => {}}
				accessibilityLabel="Previous month"
				style={{ width: 24, height: 24, alignItems: "center", justifyContent: "center" }}
				hoverStyle={{}}
			>
				<Icon name="chevron-left" size={16} color={T.muted} />
			</Button>
			<Text style={{ flex: 1, textAlign: "center", fontSize: text.sm.size, fontWeight: "500", color: T.foreground }}>
				{props.title}
			</Text>
			<Button
				onPress={() => {}}
				accessibilityLabel="Next month"
				style={{ width: 24, height: 24, alignItems: "center", justifyContent: "center" }}
				hoverStyle={{}}
			>
				<Icon name="chevron-right" size={16} color={T.muted} />
			</Button>
		</View>
	);
}

// ---------------------------------------------------------------------------
// Calendar（对照 HeroUI v3 calendar.css + calendar-year-picker.css）
// ---------------------------------------------------------------------------

/** 本地时区纯日期（m: 0-11）；Date 构造统一给正午 12 点，避开 DST 偏移。 */
type YMD = { y: number; m: number; d: number };

const CAL_MONTHS = [
	"January",
	"February",
	"March",
	"April",
	"May",
	"June",
	"July",
	"August",
	"September",
	"October",
	"November",
	"December",
];
/** 星期头（CalendarGrid 的 weekdayStyle 默认 "short"，源码确认）。 */
const CAL_WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const ymdKey = (v: YMD) =>
	`${v.y}-${String(v.m + 1).padStart(2, "0")}-${String(v.d).padStart(2, "0")}`;
const parseYmd = (iso: string): YMD => {
	const [y, m, d] = iso.split("-").map(Number);
	return { y, m: m - 1, d };
};
const todayYmd = (): YMD => {
	const now = new Date();
	return { y: now.getFullYear(), m: now.getMonth(), d: now.getDate() };
};
const addMonths = (v: YMD, n: number): YMD => {
	const next = new Date(v.y, v.m + n, 1, 12);
	return {
		y: next.getFullYear(),
		m: next.getMonth(),
		d: Math.min(v.d, daysInMonth(next.getFullYear(), next.getMonth())),
	};
};
const addDays = (v: YMD, n: number): YMD => {
	const next = new Date(v.y, v.m, v.d + n, 12);
	return { y: next.getFullYear(), m: next.getMonth(), d: next.getDate() };
};
const cmpYmd = (a: YMD, b: YMD) => a.y - b.y || a.m - b.m || a.d - b.d;
const daysInMonth = (y: number, m: number) => new Date(y, m + 1, 0).getDate();
const weekdayOf = (v: YMD) => new Date(v.y, v.m, v.d, 12).getDay();
const isWeekendYmd = (v: YMD) => {
	const w = weekdayOf(v);
	return w === 0 || w === 6;
};
const monthTitle = (v: YMD) => `${CAL_MONTHS[v.m]} ${v.y}`;

/** 日期格（.calendar__cell）：36 圆、14 medium。外月 / 当日 / min-max 禁用 /
 *  不可用在一次渲染内是**静态档**（换月整树重建），只有「选中」随信号变——
 *  走 If 双实例（body(selected) 两个分支各自纯静态样式），全程不做 style
 *  对象派生（nsh-reactivity 教训）。CSS 细节：选中+月外 = 后写的 outside
 *  规则赢（default 底 + muted 半透明）；按压 0.95；指示点 3×3 bottom 4、
 *  选中时换 accent-foreground。 */
function CalendarCell(props: {
	day: YMD;
	outside: boolean;
	today: boolean;
	/** min/max 挡下：status-disabled + 删除线、不可选。 */
	disabled: boolean;
	/** isDateUnavailable：status-disabled、不可选（无删除线）。 */
	unavailable: boolean;
	indicator: boolean;
	size: number;
	selected: () => boolean;
	onPick: (day: YMD) => void;
}) {
	const { day, outside, today, disabled, unavailable, indicator, size } = props;
	const dead = disabled || unavailable;
	const body = (selected: boolean) => {
		const bg = selected
			? outside
				? T.defaultBg
				: T.accent
			: today
				? T.accentSoft
				: "transparent";
		const fg =
			selected && !outside ? T.accentFg : today ? T.accentSoftFg : outside ? T.muted : T.foreground;
		return (
			<Button
				onPress={() => props.onPick(day)}
				disabled={dead}
				accessibilityLabel={ymdKey(day)}
				style={{
					width: size,
					height: size,
					alignItems: "center",
					justifyContent: "center",
					borderRadius: size / 2,
					backgroundColor: bg,
					opacity: outside ? 0.5 : 1,
					transitionProperty: "transform",
					transitionDuration: 250,
					transitionTimingFunction: "ease",
				}}
				disabledStyle={{ opacity: 0.5 }}
				hoverStyle={{
					backgroundColor: selected
						? outside
							? T.defaultBg
							: T.accentHover
						: today
							? T.accentSoftHover
							: T.defaultBg,
				}}
				activeStyle={{
					transform: [{ scale: 0.95 }],
					backgroundColor: selected ? T.accentHover : T.defaultBg,
				}}
			>
				<Text
					style={{
						fontSize: text.sm.size,
						fontWeight: "500",
						color: fg,
						textDecorationLine: disabled ? "line-through" : "none",
					}}
				>
					{String(day.d)}
				</Text>
				<If when={indicator}>
					<View
						style={{
							position: "absolute",
							bottom: 4,
							width: 3,
							height: 3,
							borderRadius: 1.5,
							backgroundColor: selected && !outside ? T.accentFg : T.muted,
						}}
					/>
				</If>
			</Button>
		);
	};
	return <If when={props.selected()} else={body(false)}>{body(true)}</If>;
}

/** 月网格（.calendar__grid）：7 列等宽、星期头 12 muted pb 8、首行日期 mt 4；
 *  weeksInMonth 固定周数（默认按月实际、首尾用相邻月补位）。 */
function CalendarMonth(props: {
	/** 该格渲染的月份锚点（访问器——换月整树重建）。 */
	month: () => YMD;
	selectedKeys: () => Set<string>;
	onPick: (day: YMD) => void;
	minValue?: YMD;
	maxValue?: YMD;
	unavailable?: (day: YMD) => boolean;
	weeksInMonth?: number;
	/** 事件指示点（Cell Indicators）。 */
	indicators?: (day: YMD) => boolean;
	cellSize?: number;
}) {
	const size = props.cellSize ?? 36;
	const today = todayYmd();
	const rows = () => {
		const month = props.month();
		const first = new Date(month.y, month.m, 1, 12).getDay();
		const weeks =
			props.weeksInMonth ?? Math.ceil((first + daysInMonth(month.y, month.m)) / 7);
		const start = addDays({ y: month.y, m: month.m, d: 1 }, -first);
		return Array.from({ length: weeks }, (_, w) =>
			Array.from({ length: 7 }, (_, i) => {
				const day = addDays(start, w * 7 + i);
				return {
					day,
					outside: day.m !== month.m,
					today: ymdKey(day) === ymdKey(today),
					disabled:
						(props.minValue !== undefined && cmpYmd(day, props.minValue) < 0) ||
						(props.maxValue !== undefined && cmpYmd(day, props.maxValue) > 0),
					unavailable: props.unavailable ? props.unavailable(day) : false,
					indicator: props.indicators ? props.indicators(day) : false,
				};
			}),
		);
	};
	return (
		<View style={{ alignSelf: "stretch" }}>
			<View style={{ flexDirection: "row" }}>
				{CAL_WEEKDAYS.map((label) => (
					<View style={{ flex: 1, alignItems: "center", paddingBottom: space.x2 }}>
						<Text style={{ fontSize: text.xs.size, fontWeight: "500", color: T.muted }}>
							{label}
						</Text>
					</View>
				))}
			</View>
			{rows().map((row, rowIndex) => (
				<View style={{ flexDirection: "row", marginTop: rowIndex === 0 ? space.x1 : 0 }}>
					{row.map((cell) => (
						<View style={{ flex: 1, alignItems: "center" }}>
							<CalendarCell
								day={cell.day}
								outside={cell.outside}
								today={cell.today}
								disabled={cell.disabled}
								unavailable={cell.unavailable}
								indicator={cell.indicator}
								size={size}
								selected={() => props.selectedKeys().has(ymdKey(cell.day))}
								onPick={props.onPick}
							/>
						</View>
					))}
				</View>
			))}
		</View>
	);
}

/** 导航钮（.calendar__nav-button）：24 圆、chevron 16 accent-soft-foreground、
 *  hover default、按压 0.95、min/max 到界禁用（status-disabled 0.5）。 */
function CalendarNavButton(props: {
	direction: -1 | 1;
	disabled?: boolean;
	icon?: string;
	onPress: () => void;
}) {
	return (
		<Button
			onPress={props.onPress}
			disabled={props.disabled}
			accessibilityLabel={props.direction === -1 ? "Previous month" : "Next month"}
			style={{
				width: 24,
				height: 24,
				alignItems: "center",
				justifyContent: "center",
				borderRadius: 12,
				transitionProperty: "transform",
				transitionDuration: 250,
				transitionTimingFunction: "ease",
			}}
			disabledStyle={{ opacity: 0.5 }}
			hoverStyle={{ backgroundColor: T.defaultBg }}
			activeStyle={{ transform: [{ scale: 0.95 }] }}
		>
			<Icon
				name={props.icon ?? (props.direction === -1 ? "chevron-left" : "chevron-right")}
				size={16}
				color={T.accentSoftFg}
			/>
		</Button>
	);
}

/** 年格（.calendar-year-picker__year-cell）：h 32 圆、14 medium；选中 accent、
 *  hover default。 */
function CalendarYearCell(props: {
	year: number;
	selected: () => boolean;
	onPick: (year: number) => void;
}) {
	const body = (selected: boolean) => (
		<Button
			onPress={() => props.onPick(props.year)}
			accessibilityLabel={String(props.year)}
			style={{
				flex: 1,
				height: 32,
				alignItems: "center",
				justifyContent: "center",
				borderRadius: 16,
				backgroundColor: selected ? T.accent : "transparent",
			}}
			hoverStyle={{ backgroundColor: selected ? T.accentHover : T.defaultBg }}
		>
			<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: selected ? T.accentFg : T.foreground }}>
				{String(props.year)}
			</Text>
		</Button>
	);
	return <If when={props.selected()} else={body(false)}>{body(true)}</If>;
}

/** Calendar（对照 HeroUI v3）：w-63（252）容器；头 = [导航钮][flex-1 标题
 *  14 medium][导航钮]（px 0.5 pb 4）；年选择器 = trigger（flex-1 左对齐 +
 *  chevron 12 accent-soft-foreground，展开转 90°、标题换 accent-soft-foreground）
 *  + 20 年滑窗三列网格覆盖层（此间导航钮隐藏）。选中集合统一走 Set（单选至多
 *  一个、可再点取消）；受控传 selected/focused 访问器，否则内部信号。
 *  disabled 整体禁交互、readonly 只禁选择（翻页仍可用）。
 *  未做：Week/Day View（visibleDuration 滚动窗）、International（I18nProvider
 *  非公历体系——NSH Intl 限制），见演示末注。 */
function Calendar(props: {
	defaultSelected?: string[];
	/** 受控选中（ISO 键集合访问器）；不传走内部信号。 */
	selected?: () => Set<string>;
	onSelect?: (keys: Set<string>) => void;
	multiple?: boolean;
	/** 受控月份锚点；不传走内部信号。 */
	focused?: () => YMD;
	onFocusChange?: (day: YMD) => void;
	minValue?: YMD;
	maxValue?: YMD;
	unavailable?: (day: YMD) => boolean;
	weeksInMonth?: number;
	/** 事件指示点（Cell Indicators，透传月网格）。 */
	indicators?: (day: YMD) => boolean;
	disabled?: boolean;
	readonly?: boolean;
	/** 年选择器（trigger + 年网格）。 */
	yearPicker?: boolean;
	/** 自定义导航图标（Custom Navigation Icons 的实心 Material chevron）。 */
	previousIcon?: string;
	nextIcon?: string;
	/** 容器样式覆盖（Custom Styles 的白卡边框档）。 */
	style?: ViewStyle;
	cellSize?: number;
}) {
	const internalSelected = signal<Set<string>>(new Set(props.defaultSelected ?? []));
	const selectedKeys = props.selected ?? internalSelected;
	const pick = (day: YMD) => {
		if (props.disabled || props.readonly) return;
		const key = ymdKey(day);
		let next: Set<string>;
		if (props.multiple) {
			next = new Set(selectedKeys());
			if (next.has(key)) next.delete(key);
			else next.add(key);
		} else {
			next = selectedKeys().has(key) ? new Set() : new Set([key]);
		}
		if (props.selected !== undefined) props.onSelect?.(next);
		else internalSelected.set(next);
	};
	const internalAnchor = signal<YMD>(
		props.defaultSelected?.length ? parseYmd(props.defaultSelected[0]) : todayYmd(),
	);
	const anchor = props.focused ?? internalAnchor;
	const setAnchor = (day: YMD) => {
		if (props.focused !== undefined) props.onFocusChange?.(day);
		else internalAnchor.set(day);
	};
	const yearOpen = signal(false);
	const prevDisabled = () => {
		if (props.minValue === undefined) return false;
		const m = anchor();
		return m.y * 12 + m.m <= props.minValue.y * 12 + props.minValue.m;
	};
	const nextDisabled = () => {
		if (props.maxValue === undefined) return false;
		const m = anchor();
		return m.y * 12 + m.m >= props.maxValue.y * 12 + props.maxValue.m;
	};
	/** 年格选中态走 CalendarYearCell 的 If 双实例；这里的格静态。 */
	const yearGrid = () => {
		const center = anchor().y;
		const years = Array.from({ length: 20 }, (_, i) => center - 10 + i);
		return (
			<View style={{ position: "absolute", left: 0, right: 0, top: 40, bottom: 0 }}>
				<Scroll style={{ width: "100%", height: "100%" }}>
					<View style={{ gap: space.x1, padding: space.x1 }}>
						{Array.from({ length: Math.ceil(years.length / 3) }, (_, r) => (
							<View style={{ flexDirection: "row", gap: space.x1 }}>
								{years.slice(r * 3, r * 3 + 3).map((year) => (
									<CalendarYearCell
										year={year}
										selected={() => anchor().y === year}
										onPick={(next) => {
											setAnchor({
												y: next,
												m: anchor().m,
												d: Math.min(anchor().d, daysInMonth(next, anchor().m)),
											});
											yearOpen.set(false);
										}}
									/>
								))}
							</View>
						))}
					</View>
				</Scroll>
			</View>
		);
	};
	const yearOpenNow = props.yearPicker === true && yearOpen();
	return (
		<View style={{ width: 252, position: "relative", alignSelf: "flex-start", ...props.style }}>
			<View
				style={{
					flexDirection: "row",
					alignItems: "center",
					justifyContent: "space-between",
					paddingHorizontal: 2,
					paddingBottom: space.x4,
				}}
			>
				<If
					when={!yearOpenNow}
					else={<View style={{ width: 24, height: 24 }} />}
				>
					<CalendarNavButton
						direction={-1}
						disabled={prevDisabled()}
						icon={props.previousIcon}
						onPress={() => setAnchor(addMonths(anchor(), -1))}
					/>
				</If>
				<If
					when={props.yearPicker !== true}
					else={
						<Button
							onPress={() => yearOpen.update((v) => !v)}
							accessibilityLabel="Toggle year picker"
							style={{
								flex: 1,
								flexDirection: "row",
								alignItems: "center",
								justifyContent: "flex-start",
								gap: space.x1,
								borderRadius: 8,
							}}
							hoverStyle={{}}
						>
							<If
								when={yearOpen()}
								else={
									<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.foreground }}>
										{monthTitle(anchor())}
									</Text>
								}
							>
								<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.accentSoftFg }}>
									{monthTitle(anchor())}
								</Text>
							</If>
							<If
								when={yearOpen()}
								else={<Icon name="chevron-right" size={12} color={T.accentSoftFg} />}
							>
								{/* CSS = chevron-right 转 90°（指向下）；直接换 down 档。 */}
								<Icon name="chevron-down" size={12} color={T.accentSoftFg} />
							</If>
						</Button>
					}
				>
					<Text
						style={{ flex: 1, textAlign: "center", fontSize: text.sm.size, fontWeight: "500", color: T.foreground }}
					>
						{monthTitle(anchor())}
					</Text>
				</If>
				<If
					when={!yearOpenNow}
					else={<View style={{ width: 24, height: 24 }} />}
				>
					<CalendarNavButton
						direction={1}
						disabled={nextDisabled()}
						icon={props.nextIcon}
						onPress={() => setAnchor(addMonths(anchor(), 1))}
					/>
				</If>
			</View>
			<If when={yearOpenNow} else={
				<CalendarMonth
					month={() => anchor()}
					selectedKeys={selectedKeys}
					onPick={pick}
					minValue={props.minValue}
					maxValue={props.maxValue}
					unavailable={props.unavailable}
					weeksInMonth={props.weeksInMonth}
					indicators={props.indicators}
					cellSize={props.cellSize}
				/>
			}>
				{yearGrid()}
			</If>
		</View>
	);
}

/** 描述行（文档的 Description text-center）。 */
const CalendarNote = (props: { children: string }) => (
	<FieldDescription>{props.children}</FieldDescription>
);

function CalendarDemo() {
	const today = todayYmd();
	// Controlled：value + focusedDate 双受控（初始锚点 2025-12-25，同文档）。
	const controlled = signal<Set<string>>(new Set());
	const controlledAnchor = signal<YMD>(parseYmd("2025-12-25"));
	// Multiple Selection。
	const multi = signal<Set<string>>(new Set());
	// Focused Value。
	const focusedAnchor = signal<YMD>(parseYmd("2025-06-15"));
	// Multiple Months：共享一个锚点，右格取 +1 月。
	const dualAnchor = signal<YMD>(todayYmd());
	// Real-World Example。
	const booking = signal<Set<string>>(new Set());
	const bookedDates = [5, 6, 12, 13, 14, 20];
	const bookingPicked = () => Array.from(booking())[0];
	return (
		<View style={{ gap: space.x5, alignItems: "flex-start" }}>
			<DemoBlock title="Usage">
				<Calendar />
			</DemoBlock>
			<DemoBlock title="Disabled">
				<View style={{ gap: space.x4, alignItems: "center" }}>
					<Calendar disabled defaultSelected={[ymdKey(today)]} />
					<CalendarNote>Calendar is disabled</CalendarNote>
				</View>
			</DemoBlock>
			<DemoBlock title="Read Only">
				<View style={{ gap: space.x4, alignItems: "center" }}>
					<Calendar readonly defaultSelected={[ymdKey(today)]} />
					<CalendarNote>Calendar is read-only</CalendarNote>
				</View>
			</DemoBlock>
			<DemoBlock title="Default Value">
				<Calendar defaultSelected={["2025-02-14"]} />
			</DemoBlock>
			<DemoBlock title="Year Picker">
				<Calendar yearPicker />
			</DemoBlock>
			<DemoBlock title="Controlled">
				<View style={{ gap: space.x4, alignItems: "center" }}>
					<ButtonGroup
						stretch
						variant={2}
						size="sm"
						items={[
							{
								label: "Today",
								onPress: () => {
									controlled.set(new Set([ymdKey(today)]));
									controlledAnchor.set(today);
								},
							},
							{
								label: "Week",
								onPress: () => {
									const weekStart = addDays(today, -weekdayOf(today));
									controlled.set(new Set([ymdKey(weekStart)]));
									controlledAnchor.set(weekStart);
								},
							},
							{
								label: "Month",
								onPress: () => {
									const monthStart = { y: today.y, m: today.m, d: 1 };
									controlled.set(new Set([ymdKey(monthStart)]));
									controlledAnchor.set(monthStart);
								},
							},
						]}
					/>
					<Calendar
						selected={() => controlled()}
						onSelect={(next) => controlled.set(next)}
						focused={() => controlledAnchor()}
						onFocusChange={(day) => controlledAnchor.set(day)}
					/>
					<CalendarNote>
						{`Selected date: ${Array.from(controlled())[0] ?? "(none)"}`}
					</CalendarNote>
					<View style={{ flexDirection: "row", gap: space.x2 }}>
						<StyledButton
							size="sm"
							variant={1}
							label="Set Today"
							onPress={() => controlled.set(new Set([ymdKey(today)]))}
						/>
						<StyledButton
							size="sm"
							variant={1}
							label="Set Christmas"
							onPress={() => controlled.set(new Set(["2025-12-25"]))}
						/>
						<StyledButton size="sm" variant={2} label="Clear" onPress={() => controlled.set(new Set())} />
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="Min and Max Dates">
				<View style={{ gap: space.x4, alignItems: "center" }}>
					<Calendar minValue={today} maxValue={addMonths(today, 3)} />
					<CalendarNote>{`Select a date between today and ${ymdKey(addMonths(today, 3))}`}</CalendarNote>
				</View>
			</DemoBlock>
			<DemoBlock title="Unavailable Dates">
				<View style={{ gap: space.x4, alignItems: "center" }}>
					<Calendar unavailable={isWeekendYmd} />
					<CalendarNote>Weekends are unavailable</CalendarNote>
				</View>
			</DemoBlock>
			<DemoBlock title="Weeks in Month">
				<View style={{ gap: space.x4, alignItems: "center" }}>
					<Calendar weeksInMonth={6} />
					<CalendarNote>Always shows 6 weeks per month to avoid layout shift when navigating</CalendarNote>
				</View>
			</DemoBlock>
			<DemoBlock title="Multiple Selection">
				<View style={{ gap: space.x4, alignItems: "center" }}>
					<Calendar
						multiple
						selected={() => multi()}
						onSelect={(next) => multi.set(next)}
					/>
					<CalendarNote>
						{multi().size > 0 ? `${multi().size} date(s) selected` : "Select multiple dates"}
					</CalendarNote>
				</View>
			</DemoBlock>
			<DemoBlock title="Focused Value">
				<View style={{ gap: space.x4, alignItems: "center" }}>
					<Calendar
						focused={() => focusedAnchor()}
						onFocusChange={(day) => focusedAnchor.set(day)}
					/>
					<CalendarNote>{`Focused: ${ymdKey(focusedAnchor())}`}</CalendarNote>
					<View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: space.x2 }}>
						<StyledButton size="sm" variant={1} label="Go to Jan" onPress={() => focusedAnchor.set(parseYmd("2025-01-01"))} />
						<StyledButton size="sm" variant={1} label="Go to Jun" onPress={() => focusedAnchor.set(parseYmd("2025-06-15"))} />
						<StyledButton size="sm" variant={1} label="Go to Christmas" onPress={() => focusedAnchor.set(parseYmd("2025-12-25"))} />
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="Cell Indicators">
				<Calendar
					indicators={(day) => ymdKey(day) === ymdKey(today) || [3, 7, 12, 15, 21, 28].includes(day.d)}
				/>
			</DemoBlock>
			<DemoBlock title="Custom Navigation Icons">
				<Calendar previousIcon="chevron-left-solid" nextIcon="chevron-right-solid" />
			</DemoBlock>
			<DemoBlock title="Multiple Months">
				<View style={{ flexDirection: "row", gap: space.x8, alignItems: "flex-start" }}>
					{[0, 1].map((offset) => (
						<View style={{ gap: space.x4, width: 252 }}>
							<View
								style={{
									flexDirection: "row",
									alignItems: "center",
									justifyContent: "space-between",
									paddingHorizontal: 2,
								}}
							>
								<If when={offset === 0} else={<View style={{ width: 24, height: 24 }} />}>
									<CalendarNavButton
										direction={-1}
										onPress={() => dualAnchor.set(addMonths(dualAnchor(), -1))}
									/>
								</If>
								<Text
									style={{ flex: 1, textAlign: "center", fontSize: text.sm.size, fontWeight: "500", color: T.foreground }}
								>
									{monthTitle(addMonths(dualAnchor(), offset))}
								</Text>
								<If when={offset === 1} else={<View style={{ width: 24, height: 24 }} />}>
									<CalendarNavButton
										direction={1}
										onPress={() => dualAnchor.set(addMonths(dualAnchor(), 1))}
									/>
								</If>
							</View>
							<CalendarMonth
								month={() => addMonths(dualAnchor(), offset)}
								selectedKeys={() => booking()}
								onPick={(day) =>
									booking.update((prev) =>
										prev.has(ymdKey(day)) ? new Set() : new Set([ymdKey(day)]),
									)
								}
							/>
						</View>
					))}
				</View>
			</DemoBlock>
			<DemoBlock title="Real-World Example">
				<View style={{ gap: space.x4, alignItems: "center" }}>
					<Calendar
						minValue={today}
						unavailable={(day) => isWeekendYmd(day) || bookedDates.includes(day.d)}
						indicators={(day) => bookedDates.includes(day.d) && !isWeekendYmd(day)}
						selected={() => booking()}
						onSelect={(next) => booking.set(next)}
					/>
					<View style={{ flexDirection: "row", alignItems: "center", gap: space.x4 }}>
						<View style={{ flexDirection: "row", alignItems: "center", gap: space.x1 }}>
							<View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: T.muted }} />
							<Text style={{ fontSize: text.xs.size, color: T.muted }}>Has bookings</Text>
						</View>
						<View style={{ flexDirection: "row", alignItems: "center", gap: space.x1 }}>
							<View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: T.defaultBg }} />
							<Text style={{ fontSize: text.xs.size, color: T.muted }}>Weekend/Unavailable</Text>
						</View>
					</View>
					<If when={bookingPicked() !== undefined}>
						<StyledButton size="sm" label={`Book ${bookingPicked()}`} />
					</If>
				</View>
			</DemoBlock>
			<DemoBlock title="Custom Styles">
				{/* Tailwind 定制档：w-63 + rounded-2xl(16) border-border/80 白卡
				    p-3 + shadow-sm + ring-accent/5；其余状态样式与默认档一致。 */}
				<Calendar
					cellSize={32}
					style={{
						borderWidth: 1,
						borderColor: "rgba(222,222,224,0.8)",
						borderRadius: 16,
						backgroundColor: T.surface,
						padding: space.x3,
						boxShadow: `${shadow.sm}, 0 0 0 1px rgba(4,133,247,0.05)`,
					}}
				/>
			</DemoBlock>
			<Text style={{ fontSize: text.xs.size, color: T.muted }}>
				Week View / Day View（visibleDuration 的周/日滚动窗）与 International
				Calendars（I18nProvider 非公历体系）未做——NSH 缺少对应的滚动窗布局与
				Intl 历法支持。
			</Text>
		</View>
	);
}

function RangeCalendarDemo() {
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				<View style={{ width: 252 }}>
					<CalendarHeader title="September 2025" />
					<CalendarGrid today={4} range={[8, 14]} />
				</View>
			</DemoBlock>
		</View>
	);
}

// ---------------------------------------------------------------------------
// DateField / DatePicker / DateRangePicker / TimeField
// ---------------------------------------------------------------------------

/** 字段框 + 末位图标的触发器形态。 */
function FieldTrigger(props: {
	value: string;
	icon: string;
	onPress?: () => void;
	width?: number;
	placeholder?: boolean;
}) {
	return (
		<Button
			onPress={() => props.onPress?.()}
			accessibilityLabel={props.icon}
			style={{
				flexDirection: "row",
				alignItems: "center",
				gap: space.x2,
				height: 36,
				width: props.width ?? 200,
				paddingHorizontal: space.x3,
				borderRadius: 12,
				backgroundColor: T.surface,
				boxShadow: TShadow.field,
			}}
			hoverStyle={{ backgroundColor: "#fafafa" }}
		>
			<Text
				style={{
					flex: 1,
					fontSize: text.sm.size,
					color: props.placeholder ? T.muted : T.foreground,
				}}
			>
				{props.value}
			</Text>
			<Icon name={props.icon} size={16} color={T.muted} />
		</Button>
	);
}

function DatePickerBody(): JSX.Element {
	return (
		<View
			style={{
				width: 292,
				padding: space.x4,
				borderRadius: 24,
				backgroundColor: T.surface,
				boxShadow: TShadow.overlay,
			}}
		>
			<CalendarHeader title="September 2025" />
			<CalendarGrid today={4} selected={18} />
		</View>
	);
}

function DateFieldDemo() {
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				<FieldTrigger value="dd/mm/yyyy" icon="calendar" placeholder />
			</DemoBlock>
			<DemoBlock title="With Value">
				<FieldTrigger value="18/09/2025" icon="calendar" />
			</DemoBlock>
		</View>
	);
}

function DatePickerDemo() {
	const open = signal(false);
	const anchorNode = signal<YNode | null>(null);
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				{/* 包壳 View 兼作 Overlay 锚点（ref 存信号）；点外部 / ESC / 再按
				    触发器都收起。 */}
				<View ref={(node) => anchorNode.set(node)} style={{ alignSelf: "flex-start" }}>
					<FieldTrigger
						value="18/09/2025"
						icon="calendar"
						onPress={() => open.update((v) => !v)}
					/>
				</View>
				<KitPopover open={open} anchor={anchorNode} onClose={() => open.set(false)}>
					<DatePickerBody />
				</KitPopover>
			</DemoBlock>
			<DemoBlock title="Static Calendar">
				<DatePickerBody />
			</DemoBlock>
		</View>
	);
}

function DateRangePickerDemo() {
	const open = signal(false);
	const anchorNode = signal<YNode | null>(null);
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				<View ref={(node) => anchorNode.set(node)} style={{ alignSelf: "flex-start" }}>
					<FieldTrigger
						value="08/09/2025 – 14/09/2025"
						icon="calendar"
						width={280}
						onPress={() => open.update((v) => !v)}
					/>
				</View>
				<KitPopover open={open} anchor={anchorNode} onClose={() => open.set(false)}>
					<DatePickerBody />
				</KitPopover>
			</DemoBlock>
			<DemoBlock title="With Label">
				<View style={{ gap: space.x1 }}>
					<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.foreground }}>
						Date range
					</Text>
					<FieldTrigger value="08/09/2025 – 14/09/2025" icon="calendar" width={280} />
				</View>
			</DemoBlock>
		</View>
	);
}

function TimeFieldDemo() {
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				<FieldTrigger value="--:--" icon="clock" width={140} placeholder />
			</DemoBlock>
			<DemoBlock title="With Value">
				<FieldTrigger value="09:45" icon="clock" width={140} />
			</DemoBlock>
		</View>
	);
}

export {
	CalendarDemo,
	DateFieldDemo,
	DatePickerDemo,
	DateRangePickerDemo,
	RangeCalendarDemo,
	TimeFieldDemo,
};
