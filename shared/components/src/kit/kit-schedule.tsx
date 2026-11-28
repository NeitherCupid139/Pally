// ScheduleCard —— 分组日程 / 排期列表原型卡（CalendarDayCard 视觉基因通用化）：
// 顶部大标题 + 浅灰槽内滑动白药丸分段切换 + 3px 左侧色条的 7% 柔底条目块。
//
// 通用动态原型组件，支持任意「多分组 / 多节点日程列表」场景派生：
// 行程安排（TripCard）、时间线（TimelineCard）、训练计划（WorkoutCard）、
// Cron 触发排期（CronCard）均作为薄适配层由此原型派生。

import { Scroll, Text, View, colorScheme, signal } from "nsh";
import { T } from "./kit";
import { Tabs } from "./kit-navigation";
import {
	WIDGET_NUM,
	isMediumWidget,
	widgetAlpha,
	widgetSurfaceStyle,
	type WidgetSizeInput,
} from "./kit-widget";

export interface ScheduleItem {
	/** 主标题（如「浅草寺」「俯身划船」「11-28 09:30」）。 */
	title: string;
	/** 副标题（时间、地点、备注等）。 */
	subtitle?: string;
	/** 右侧短徽章（如「4 × 12」「周六」「已完成」）。 */
	trailing?: string;
	/** 左侧 3px 色条与柔底语义色（#rrggbb）。 */
	color: string;
	/** 是否已完成（弱化显示）。 */
	done?: boolean;
}

export interface ScheduleGroup {
	/** 分段药丸短名（如「D1」「全部」「周四」）。 */
	tab: string;
	/** 分段药丸可选下方小字/数字（如「3」「14」）。 */
	tabSub?: string;
	/** 当前组的主标题（缺省用卡片 title）。 */
	heading?: string;
	/** 当前组的副标题（如「3 项安排 · 经典打卡」）。 */
	meta?: string;
	/** 条目列表。 */
	items: ScheduleItem[];
}

export interface ScheduleCardProps {
	/** 卡片主标题。 */
	title: string;
	/** 副标题/元信息。 */
	subtitle?: string;
	/** 分组列表（1 组时隐藏分段条，多组时渲染浅灰槽 + 浮起白药丸切换）。 */
	groups: ScheduleGroup[];
	/** 初始选中组下标（默认 0）。 */
	defaultIndex?: number;
	/** 底部备注。 */
	note?: string;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
	accessibilityLabel?: string;
}

export function ScheduleCard(props: ScheduleCardProps) {
	const medium = isMediumWidget(props.size);
	const groups = props.groups.length > 0 ? props.groups : [{ tab: "全部", items: [] }];
	const activeIdx = signal(Math.min(groups.length - 1, Math.max(0, props.defaultIndex ?? 0)));
	const current = () => groups[activeIdx() % groups.length] ?? groups[0]!;
	const tint = () => (colorScheme() === "dark" ? 0.14 : 0.07);
	const hasTabs = groups.length > 1;

	const headerBlock = (
		<View
			style={
				medium
					? { flexDirection: "column", gap: 3 }
					: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 8 }
			}
		>
			<Text
				style={{
					fontSize: medium ? 24 : 17,
					lineHeight: medium ? 30 : 22,
					fontWeight: "600",
					color: T.foreground,
					numberOfLines: 1,
					flexShrink: 1,
				}}
			>
				{current().heading ?? props.title}
			</Text>
			<Text
				style={{
					...WIDGET_NUM,
					fontSize: 11.5,
					lineHeight: 16,
					color: T.muted,
					numberOfLines: 1,
					flexShrink: 0,
				}}
			>
				{current().meta ?? props.subtitle ?? `${current().items.length} 项`}
			</Text>
		</View>
	);

	const tabLabels = groups.slice(0, 5).map((g) => (g.tabSub ? `${g.tab} · ${g.tabSub}` : g.tab));
	const tabStrip = (
		<If when={hasTabs}>
			<Tabs
				tabs={tabLabels}
				active={() => activeIdx()}
				onChange={(i) => activeIdx.set(i)}
				size="sm"
				width="100%"
				label={props.title}
			/>
		</If>
	);

	const itemList = (
		<Scroll scrollbar={false} style={{ flex: 1, minHeight: 0 }} contentStyle={{ gap: 7 }}>
			<If when={current().items.length === 0}>
				<View style={{ paddingVertical: 20, alignItems: "center" }}>
					<Text style={{ fontSize: 12, lineHeight: 16, color: T.muted }}>暂无安排</Text>
				</View>
			</If>
			{current().items.map((item) => (
				<View
					style={{
						flexDirection: "row",
						alignItems: "center",
						gap: 10,
						paddingVertical: 8,
						paddingLeft: 8,
						paddingRight: 12,
						borderRadius: 12,
						backgroundColor: item.done ? T.hoverTint : widgetAlpha(item.color, tint()),
					}}
				>
					<View
						style={{
							width: 3,
							alignSelf: "stretch",
							minHeight: 22,
							borderRadius: 2,
							backgroundColor: item.done ? T.separatorTertiary : item.color,
						}}
					/>
					<View style={{ flex: 1, minWidth: 0 }}>
						<Text
							style={{
								fontSize: 13,
								lineHeight: 18,
								fontWeight: "500",
								color: item.done ? T.muted : T.foreground,
								numberOfLines: 1,
							}}
						>
							{item.title}
						</Text>
						<If when={!!item.subtitle}>
							<Text style={{ ...WIDGET_NUM, fontSize: 11.5, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>
								{item.subtitle}
							</Text>
						</If>
					</View>
					<If when={!!item.trailing}>
						<Text
							style={{
								...WIDGET_NUM,
								fontSize: 12,
								lineHeight: 16,
								fontWeight: "600",
								color: item.done ? T.muted : item.color,
								flexShrink: 0,
							}}
						>
							{item.trailing}
						</Text>
					</If>
				</View>
			))}
		</Scroll>
	);

	return (
		<View
			testID={props.testID ?? "schedule-card"}
			role="group"
			accessibilityLabel={props.accessibilityLabel ?? props.title}
			style={{
				...widgetSurfaceStyle(props.size, props.width),
				padding: medium ? 20 : 16,
				flexDirection: medium ? "row" : "column",
				gap: medium ? 20 : 10,
			}}
		>
			<If
				when={medium}
				else={
					<View style={{ flex: 1, minHeight: 0, gap: 10 }}>
						{headerBlock}
						{tabStrip}
						{itemList}
					</View>
				}
			>
				{/* Medium 左栏（CalendarDayCard 同款 236px） */}
				<View style={{ width: 236, flexShrink: 0, justifyContent: "space-between" }}>
					{headerBlock}
					<View style={{ gap: 10 }}>
						{tabStrip}
						<If when={!!props.note}>
							<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 2 }}>
								{props.note}
							</Text>
						</If>
					</View>
				</View>

				<View style={{ width: 1, backgroundColor: T.surfaceSeparator }} />

				{/* Medium 右栏：带色条条目列表 */}
				<View style={{ flex: 1, minWidth: 0, minHeight: 0 }}>
					{itemList}
				</View>
			</If>
		</View>
	);
}
