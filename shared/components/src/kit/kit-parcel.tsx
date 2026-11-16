// ParcelCard —— 快递卡：承运商 / 运单号 / 当前状态 / 预计送达 + 物流时间轴。
//
// 数据由调用方给（任务结果里的 ```parcel 围栏，见 `shared/ui/src/card-directive.ts`）：
// 组件只渲染，不取数、不编造轨迹。事件**最新在前**，第一条高亮为当前进度；
// 颜色走 kit 令牌，深浅色一起翻。

import { Scroll, Text, View, type TextStyle, type ViewStyle } from "nsh";
import { Icons } from "../Icons";
import { T } from "./kit";

/** 一条物流更新（时间 / 描述 / 可选地点）。 */
export interface ParcelEvent {
	/** 承运商给的时间（「11 月 16 日 09:12」）。 */
	time: string;
	/** 这一条发生了什么。 */
	text: string;
	/** 可选地点（转运中心 / 城市）。 */
	place?: string;
}

export interface ParcelCardProps {
	/** 承运商（顺丰速运 / 京东物流 / USPS…）。 */
	carrier: string;
	/** 运单号。 */
	tracking: string;
	/** 当前状态文案（运输中 / 派送中 / 已签收…）。 */
	status: string;
	/** 物流更新，最新在前；至少一条。 */
	events: ParcelEvent[];
	/** 预计送达（「明天 18:00 前」）。 */
	eta?: string;
	/** 寄件地。 */
	from?: string;
	/** 收件地。 */
	to?: string;
	width?: number;
	testID?: string;
}

const CARD: ViewStyle = {
	width: 336,
	maxWidth: "100%",
	borderRadius: 24,
	overflow: "hidden",
};

const HEADER: ViewStyle = {
	flexDirection: "row",
	alignItems: "center",
	gap: 10,
	paddingHorizontal: 16,
	paddingTop: 16,
	paddingBottom: 12,
};

const ICON_TILE: ViewStyle = {
	width: 34,
	height: 34,
	borderRadius: 11,
	alignItems: "center",
	justifyContent: "center",
};

const CARRIER: TextStyle = {
	fontSize: 15,
	lineHeight: 20,
	fontWeight: "600",
	numberOfLines: 1,
};

const TRACKING: TextStyle = {
	fontSize: 11.5,
	lineHeight: 16,
	numberOfLines: 1,
	fontVariant: ["tabular-nums"],
	letterSpacing: 0.2,
};

const STATUS_CHIP: ViewStyle = {
	paddingHorizontal: 9,
	paddingVertical: 4,
	borderRadius: 999,
	flexShrink: 0,
	/** 状态是模型给的短文案：给一个上限，异常长文本只截断胶囊，不挤掉承运商。 */
	maxWidth: 120,
};

const STATUS_TEXT: TextStyle = {
	fontSize: 11,
	lineHeight: 15,
	fontWeight: "600",
	numberOfLines: 1,
};

const METER: TextStyle = {
	fontSize: 12,
	lineHeight: 17,
	fontWeight: "500",
	flexShrink: 1,
	numberOfLines: 1,
};

const ROUTE: ViewStyle = {
	flexDirection: "row",
	alignItems: "center",
	gap: 8,
	marginHorizontal: 16,
	paddingHorizontal: 12,
	paddingVertical: 10,
	borderRadius: 14,
};

const ROUTE_PLACE: TextStyle = {
	flex: 1,
	minWidth: 0,
	fontSize: 12.5,
	lineHeight: 18,
	numberOfLines: 1,
};

const SECTION: TextStyle = {
	fontSize: 11,
	lineHeight: 15,
	fontWeight: "600",
	letterSpacing: 0.4,
};

export function ParcelCard(props: ParcelCardProps) {
	const events = props.events;

	return (
		<View
			testID={props.testID ?? "parcel-card"}
			role="group"
			accessibilityLabel={`快递 ${props.carrier} ${props.tracking} ${props.status}`}
			style={{
				...CARD,
				width: props.width ?? 336,
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			<View style={HEADER}>
				<View style={{ ...ICON_TILE, backgroundColor: T.accentSoft }}>
					<Icons name="box" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ ...CARRIER, color: T.foreground }}>{props.carrier}</Text>
					<Text style={{ ...TRACKING, color: T.muted }}>{props.tracking}</Text>
				</View>
				<View style={{ ...STATUS_CHIP, backgroundColor: T.accentSoft }}>
					<Text style={{ ...STATUS_TEXT, color: T.accentSoftFg }}>{props.status}</Text>
				</View>
			</View>

			<If when={!!props.from && !!props.to}>
				<View style={{ ...ROUTE, backgroundColor: T.surfaceSecondary }}>
					<Icons name="map-pin" size={13} color={T.muted} />
					<Text style={{ ...ROUTE_PLACE, color: T.foreground }}>{props.from}</Text>
					<Icons name="arrow-right" size={12} color={T.muted} />
					<Text style={{ ...ROUTE_PLACE, color: T.foreground }}>{props.to}</Text>
				</View>
			</If>

			<If when={!!props.eta}>
				<View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginHorizontal: 16, marginTop: 12 }}>
					<Icons name="clock" size={13} color={T.muted} />
					<Text style={{ fontSize: 12, lineHeight: 17, color: T.muted }}>预计送达</Text>
					<Text style={{ ...METER, color: T.foreground }}>{props.eta}</Text>
				</View>
			</If>

			<View style={{ height: 1, marginHorizontal: 16, marginTop: 14, backgroundColor: T.surfaceSeparator }} />

			<View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
				<Text style={{ ...SECTION, color: T.muted }}>物流更新</Text>
			</View>

			<If when={events.length === 0}>
				<Text style={{ paddingHorizontal: 16, paddingTop: 10, paddingBottom: 16, fontSize: 12.5, lineHeight: 18, color: T.muted }}>
					暂无物流更新
				</Text>
			</If>

			<If when={events.length > 0}>
			<Scroll scrollbar={false} style={{ maxHeight: 236 }} contentStyle={{ paddingHorizontal: 16, paddingTop: 10, paddingBottom: 16 }}>
				{events.map((event, index) => {
					const current = index === 0;
					const last = index === events.length - 1;
					return (
						<View style={{ flexDirection: "row", gap: 10 }}>
							<View style={{ width: 12, alignItems: "center" }}>
								<View
									style={{
										width: current ? 9 : 7,
										height: current ? 9 : 7,
										borderRadius: 999,
										marginTop: 4,
										backgroundColor: current ? T.accent : T.separatorTertiary,
									}}
								/>
								<If when={!last}>
									<View style={{ width: 1, flex: 1, marginTop: 3, backgroundColor: T.surfaceSeparator }} />
								</If>
							</View>
							<View style={{ flex: 1, minWidth: 0, paddingBottom: last ? 0 : 14 }}>
								<Text
									style={{
										fontSize: 11.5,
										lineHeight: 16,
										fontVariant: ["tabular-nums"],
										numberOfLines: 1,
										color: current ? T.accentSoftFg : T.muted,
									}}
								>
									{event.time}
								</Text>
								<Text
									style={{
										fontSize: 13.5,
										lineHeight: 19,
										fontWeight: current ? "600" : "400",
										color: T.foreground,
									}}
								>
									{event.text}
								</Text>
								<If when={!!event.place}>
									<Text style={{ fontSize: 11.5, lineHeight: 16, color: T.muted }}>{event.place}</Text>
								</If>
							</View>
						</View>
					);
				})}
			</Scroll>
			</If>
		</View>
	);
}
