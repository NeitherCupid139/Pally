// 套件 · 日期时间族 —— Calendar / RangeCalendar / DateField / DatePicker /
// DateRangePicker / TimeField。
//
// 视觉规格：日历容器 252 宽；头部 = 两侧 24 方钮 + 居中月份 14 medium；
// 星期行 12 muted；日期格 36 圆、14 medium——月外 muted、当日 default 底胶囊
// （accent-soft-foreground 字）、选中 accent 底白字；区间 = 两端 accent、
// 中段 default-soft。字段 = 字段框 + 末位日历/时钟图标。Picker 的浮层为自绘。

import { Text, View, signal, type JSX } from "nsh";
import { Button } from "nsh/base";
import { space, text } from "./tokens";
import { Icon } from "./Icon";
import { DemoBlock, StyledButton, T, TShadow } from "./kit";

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

function CalendarDemo() {
	const picked = signal(18);
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				<View style={{ width: 252 }}>
					<CalendarHeader title="September 2025" />
					<CalendarGrid today={4} selected={picked()} onPick={(day) => picked.set(day)} />
				</View>
			</DemoBlock>
			<DemoBlock title="Controlled">
				<View style={{ gap: space.x2, width: 252 }}>
					<CalendarHeader title="September 2025" />
					<CalendarGrid today={4} selected={picked()} onPick={(day) => picked.set(day)} />
					<Text style={{ fontSize: text.sm.size, color: T.muted }}>
						{`Selected date: September ${picked()}, 2025`}
					</Text>
				</View>
			</DemoBlock>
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
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				<View style={{ position: "relative", alignSelf: "flex-start" }}>
					<FieldTrigger
						value="18/09/2025"
						icon="calendar"
						onPress={() => open.update((v) => !v)}
					/>
					<If when={open()}>
						<View style={{ position: "absolute", top: 42, left: 0, zIndex: 10 }}>
							<DatePickerBody />
						</View>
					</If>
				</View>
			</DemoBlock>
			<DemoBlock title="Static Calendar">
				<DatePickerBody />
			</DemoBlock>
		</View>
	);
}

function DateRangePickerDemo() {
	const open = signal(false);
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				<View style={{ position: "relative", alignSelf: "flex-start" }}>
					<FieldTrigger
						value="08/09/2025 – 14/09/2025"
						icon="calendar"
						width={280}
						onPress={() => open.update((v) => !v)}
					/>
					<If when={open()}>
						<View style={{ position: "absolute", top: 42, left: 0, zIndex: 10 }}>
							<DatePickerBody />
						</View>
					</If>
				</View>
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
