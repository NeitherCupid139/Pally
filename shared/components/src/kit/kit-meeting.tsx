// MeetingCard —— 会议纪要卡：要点 + 行动项 + 出席人。
//
// 数据由调用方给（任务结果里的 ```meeting 围栏，见 `shared/ui/src/card-directive.ts`）：
// 纪要就是模型自己整理的回答（生成型内容，同翻译先例），组件只排版，
// 不核对结论、不代替任务系统跟踪行动项。

import { Text, View, type TextStyle, type ViewStyle } from "nsh";
import { Icons } from "../Icons";
import { T } from "./kit";

/** 一条行动项：text 必填，负责人 / 截止可选。 */
export interface MeetingAction {
	text: string;
	owner?: string;
	due?: string;
}

export interface MeetingCardProps {
	title: string;
	/** 会议时间（「11-17 14:00」；缺省不显示）。 */
	date?: string;
	/** 出席人名单（缺省不显示）。 */
	attendees?: string[];
	/** 要点（结论 / 决定），1–12 条。 */
	points: string[];
	/** 行动项（0–10 条）。 */
	actions?: MeetingAction[];
	/** 脚注备注。 */
	note?: string;
	width?: number;
	testID?: string;
}

const CARD: ViewStyle = {
	width: 336,
	maxWidth: "100%",
	borderRadius: 24,
	overflow: "hidden",
};

const POINT: TextStyle = {
	fontSize: 13,
	lineHeight: 19,
	color: T.foreground,
};

export function MeetingCard(props: MeetingCardProps) {
	const actions = props.actions ?? [];
	const attendees = props.attendees ?? [];
	return (
		<View
			testID={props.testID ?? "meeting-card"}
			role="group"
			accessibilityLabel={`纪要 ${props.title}，${props.points.length} 条要点，${actions.length} 条行动项`}
			style={{
				...CARD,
				width: props.width ?? 336,
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：标题 + 时间角标 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="clipboard-list" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.title}
					</Text>
					<If when={attendees.length > 0}>
						<Text style={{ fontSize: 11.5, lineHeight: 16, numberOfLines: 1, color: T.muted }}>
							{`出席：${attendees.join("、")}`}
						</Text>
					</If>
				</View>
				<If when={!!props.date}>
					<View style={{ paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999, backgroundColor: T.surfaceSecondary, flexShrink: 0 }}>
						<Text style={{ fontSize: 11, lineHeight: 15, fontWeight: "600", fontVariant: ["tabular-nums"], numberOfLines: 1, color: T.muted }}>
							{props.date}
						</Text>
					</View>
				</If>
			</View>

			{/* 要点 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 10, gap: 7 }}>
				{props.points.map((point, index) => (
					<View style={{ flexDirection: "row", gap: 8, alignItems: "flex-start" }}>
						<View style={{ width: 5, height: 5, borderRadius: 999, backgroundColor: T.accent, marginTop: 7, flexShrink: 0 }} />
						<Text style={{ ...POINT, flex: 1, minWidth: 0 }}>{point}</Text>
					</View>
				))}
			</View>

			{/* 行动项 */}
			<If when={actions.length > 0}>
				<View style={{ marginHorizontal: 16, marginTop: 12, borderRadius: 14, backgroundColor: T.surfaceSecondary, paddingVertical: 4 }}>
					{actions.map((action, index) => (
						<View style={{ paddingHorizontal: 12, paddingVertical: 7, gap: 2 }}>
							<View style={{ flexDirection: "row", gap: 8, alignItems: "flex-start" }}>
								<Icons name="circle-check" size={13} color={T.successSoftFg} style={{ marginTop: 3 }} />
								<Text style={{ ...POINT, flex: 1, minWidth: 0, fontWeight: "600" }}>{action.text}</Text>
							</View>
							<If when={!!action.owner || !!action.due}>
								<Text style={{ fontSize: 11.5, lineHeight: 16, color: T.muted, paddingLeft: 21, numberOfLines: 1 }}>
									{[action.owner, action.due].filter(Boolean).join(" · ")}
								</Text>
							</If>
							<If when={index < actions.length - 1}>
								<View style={{ height: 1, backgroundColor: T.surfaceSeparator, marginLeft: 21 }} />
							</If>
						</View>
					))}
				</View>
			</If>

			{/* 脚注 */}
			<If when={!!props.note}>
				<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
					<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
						<Icons name="info" size={11} color={T.muted} />
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0 }}>{props.note}</Text>
					</View>
				</View>
			</If>
		</View>
	);
}
