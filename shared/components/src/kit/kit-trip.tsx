// TripCard —— 行程卡：按天切换的安排 + 贴士。
//
// 数据由调用方给（任务结果里的 ```trip 围栏，见 `shared/ui/src/card-directive.ts`）：
// 行程就是模型自己给出的规划（生成型内容，同食谱先例），组件只排版，不改安排、不补地点。

import { Scroll, Text, View, signal, type TextStyle, type ViewStyle } from "nsh";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

export interface TripItem {
	/** 时间 / 时段（「09:00」「上午」；缺省不显示）。 */
	time?: string;
	/** 去哪儿 / 做什么。 */
	name: string;
	/** 地点补充（「台东区」；缺省不显示）。 */
	place?: string;
	/** 备注（「早去避开人流」；缺省不显示）。 */
	note?: string;
}

export interface TripDay {
	/** 天标签（「D1」「Day 1」），切换胶囊的文字。 */
	label: string;
	/** 当天主题（「经典打卡」；缺省不显示）。 */
	title?: string;
	items: TripItem[];
}

export interface TripCardProps {
	title: string;
	meta?: { days?: string; budget?: string; season?: string };
	days: TripDay[];
	/** 贴士（缺省不显示）。 */
	tips?: string[];
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

const CARD: ViewStyle = {
	width: 336,
	maxWidth: "100%",
	borderRadius: 24,
	overflow: "hidden",
};

const TIME: TextStyle = {
	fontSize: 11.5,
	lineHeight: 16,
	fontWeight: "600",
	fontVariant: ["tabular-nums"],
};

const NAME: TextStyle = {
	fontSize: 13.5,
	lineHeight: 19,
	fontWeight: "600",
};

const SUB: TextStyle = {
	fontSize: 11.5,
	lineHeight: 16,
};

/** 切换胶囊的按压反馈（reduced-motion 由宿主自行裁掉）。 */
const MOTION: ViewStyle = {};

export function TripCard(props: TripCardProps) {
	// 默认看第一天；天数超出（不该发生，解析层已限 7 天）时夹住。
	const dayIndex = signal(0);
	const day = () => props.days[Math.min(dayIndex(), props.days.length - 1)] ?? props.days[0];

	return (
		<View
			testID={props.testID ?? "trip-card"}
			role="group"
			accessibilityLabel={`行程 ${props.title}，共 ${props.days.length} 天`}
			style={{
				...CARD,
				...widgetFrameStyle(props.size, props.width),
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：标题 + meta 徽章 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 12 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="plane" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.title}
					</Text>
					<If when={!!props.meta && (props.meta.days || props.meta.budget || props.meta.season)}>
						<Text style={{ ...SUB, color: T.muted, numberOfLines: 1, paddingTop: 1 }}>
							{[props.meta?.days, props.meta?.budget, props.meta?.season].filter(Boolean).join(" · ")}
						</Text>
					</If>
				</View>
			</View>

			{/* 天胶囊：横滚，多天不挤 */}
			<View style={{ paddingLeft: 16, paddingBottom: 10 }}>
				<Scroll scrollbar={false} horizontal contentStyle={{ gap: 6, paddingRight: 16 }}>
					{props.days.map((d, index) => {
						const active = index === Math.min(dayIndex(), props.days.length - 1);
						return (
							<View
								role="button"
								accessibilityLabel={`查看${d.label}`}
								onPress={() => dayIndex.set(index)}
								style={{
									paddingHorizontal: 11,
									paddingVertical: 5,
									borderRadius: 999,
									backgroundColor: active ? T.accentSoft : T.surfaceSecondary,
									flexShrink: 0,
									...MOTION,
								}}
								activeStyle={{ transform: [{ scale: 0.96 }] }}
							>
								<Text
									style={{
										fontSize: 11.5,
										lineHeight: 16,
										fontWeight: "600",
										numberOfLines: 1,
										color: active ? T.accentSoftFg : T.muted,
									}}
								>
									{d.label}
								</Text>
							</View>
						);
					})}
				</Scroll>
			</View>

			{/* 当天主题 */}
			<If when={!!day().title}>
				<View style={{ paddingHorizontal: 16, paddingBottom: 6 }}>
					<Text style={{ fontSize: 13, lineHeight: 18, fontWeight: "600", color: T.foreground , numberOfLines: 1}}>
						{day().title}
					</Text>
				</View>
			</If>

			{/* 当天安排：时间轴（长安排滚动封顶） */}
			<Scroll scrollbar={false} style={{ maxHeight: 240 }} contentStyle={{ paddingHorizontal: 16, paddingBottom: 6 }}>
				{day().items.map((item, index) => (
					<View style={{ flexDirection: "row", gap: 10 }}>
						{/* 时间列：有时间显示时间，没时间补一个点；竖线只在非末行画 */}
						<View style={{ alignItems: "center", flexShrink: 0, width: 34 }}>
							<Text style={{ ...TIME, color: item.time ? T.accentSoftFg : T.muted, numberOfLines: 1, paddingTop: 2, textAlign: "right" }}>
								{item.time ?? "·"}
							</Text>
							<If when={index < day().items.length - 1}>
								<View style={{ width: 1.5, flex: 1, minHeight: 12, marginTop: 3, marginBottom: 3, borderRadius: 2, backgroundColor: T.surfaceSeparator }} />
							</If>
						</View>
						<View style={{ flex: 1, minWidth: 0, paddingBottom: index < day().items.length - 1 ? 12 : 0 }}>
							<Text style={{ ...NAME, color: T.foreground , numberOfLines: 2}}>
								{item.name}
							</Text>
							<If when={!!item.place}>
								<View style={{ flexDirection: "row", alignItems: "center", gap: 3, paddingTop: 1 }}>
									<Icons name="map-pin" size={11} color={T.muted} />
									<Text style={{ ...SUB, color: T.muted, numberOfLines: 1, flexShrink: 1 }}>{item.place}</Text>
								</View>
							</If>
							<If when={!!item.note}>
								<Text style={{ ...SUB, color: T.muted, paddingTop: 1 }}>{item.note}</Text>
							</If>
						</View>
					</View>
				))}
			</Scroll>

			{/* 贴士 */}
			<If when={(props.tips?.length ?? 0) > 0}>
				<View style={{ paddingHorizontal: 16, paddingTop: 6, paddingBottom: 16 }}>
					<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
					<View style={{ gap: 6 }}>
						{props.tips!.map((tip, index) => (
							<View style={{ flexDirection: "row", gap: 8, alignItems: "flex-start" }}>
								<Icons name="sparkles" size={12} color={T.warningSoftFg} />
								<Text style={{ ...SUB, color: T.muted, flex: 1, minWidth: 0 }}>{tip}</Text>
							</View>
						))}
					</View>
				</View>
			</If>
			<If when={!props.tips?.length}>
				<View style={{ height: 12 }} />
			</If>
		</View>
	);
}
