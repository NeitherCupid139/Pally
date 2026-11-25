// MeetingCard —— 会议纪要卡：要点 + 行动项 + 出席人。
//
// 数据由调用方给（任务结果里的 ```meeting 围栏，见 `shared/ui/src/card-directive.ts`）：
// 纪要就是模型自己整理的回答（生成型内容，同翻译先例），组件只排版，
// 不核对结论、不代替任务系统跟踪行动项。
//
// 三档设计（画廊并排比对，`variant` 1 = 默认）：
//   1 深色纪要：固定深色卡，蓝色序号 + 行动项清单；
//   2 纸面会议记录：浅色纸面、短横线要点、负责人墨色方块；
//   3 编号笔记：大号编号列 + 发丝线，行动项收在一条浅色带里。

import { Text, View, type TextStyle, type ViewStyle } from "nsh";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

export type MeetingVariant = 1 | 2 | 3;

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
	/** 设计档：1 深色纪要（默认）/ 2 纸面会议记录 / 3 编号笔记。 */
	variant?: MeetingVariant;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

const POINT: TextStyle = {
	fontSize: 13,
	lineHeight: 19,
	color: T.foreground,
};

const SHADOW =
	"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)";
const DARK_SHADOW =
	"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.28), 0 1px 3px 0 rgba(0,0,0,0.22), inset 0 0 0 1px rgba(255,255,255,0.06)";
const MONO = "ui-monospace, SFMono-Regular, Menlo, monospace";
const INK = "#18181b";
const INK_FG = "#fafafa";
const INK_MUTED = "rgba(250,250,250,0.55)";
const INK_FAINT = "rgba(250,250,250,0.32)";
const INK_LINE = "rgba(250,250,250,0.10)";
const INK_ACCENT = "#5b9dff";
const INK_DONE = "#3ddc84";

/** 出席人首字母（一位汉字 / 一个字母）。 */
function initialOf(name: string): string {
	return name.trim().slice(0, 1) || "?";
}

export function MeetingCard(props: MeetingCardProps) {
	const actions = props.actions ?? [];
	const attendees = props.attendees ?? [];
	const variant = props.variant ?? 1;
	const frame = widgetFrameStyle(props.size, props.width);
	const accessibility = `纪要 ${props.title}，${props.points.length} 条要点，${actions.length} 条行动项`;

	if (variant === 2) {
		return (
			<View
				testID={props.testID ?? "meeting-card"}
				role="group"
				accessibilityLabel={accessibility}
				style={{
					...frame,
					padding: 24,
					borderRadius: 24,
					backgroundColor: T.surface,
					boxShadow: SHADOW,
				}}
			>
				<View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
					<Text style={{ fontFamily: MONO, fontSize: 9, lineHeight: 13, fontWeight: "600", letterSpacing: 1.4, color: T.muted }}>
						MEETING NOTES
					</Text>
					<View style={{ flex: 1 }} />
					<If when={!!props.date}>
						<Text style={{ fontFamily: MONO, fontSize: 9.5, lineHeight: 14, color: T.muted }}>{props.date}</Text>
					</If>
				</View>

				<Text style={{ fontSize: 19, lineHeight: 25, fontWeight: "600", letterSpacing: -0.3, color: T.foreground, paddingTop: 8, numberOfLines: 2 }}>
					{props.title}
				</Text>

				<If when={attendees.length > 0}>
					<View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingTop: 10 }}>
						<View style={{ flexDirection: "row", gap: 3 }}>
							{attendees.slice(0, 5).map((name) => (
								<View
									style={{
										width: 20,
										height: 20,
										borderRadius: 10,
										backgroundColor: T.surfaceSecondary,
										alignItems: "center",
										justifyContent: "center",
									}}
								>
									<Text style={{ fontSize: 9, lineHeight: 12, fontWeight: "600", color: T.foreground }}>{initialOf(name)}</Text>
								</View>
							))}
						</View>
						<Text style={{ fontSize: 10.5, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 1 }}>
							{attendees.join("、")}
						</Text>
					</View>
				</If>

				<View style={{ height: 1, marginTop: 16, marginBottom: 4, backgroundColor: T.surfaceSeparator }} />
				<View>
					{props.points.map((point) => (
						<View style={{ flexDirection: "row", gap: 9, paddingVertical: 6 }}>
							<Text style={{ fontSize: 12, lineHeight: 19, color: T.separatorTertiary }}>—</Text>
							<Text style={{ ...POINT, flex: 1, minWidth: 0 }}>{point}</Text>
						</View>
					))}
				</View>

				<If when={actions.length > 0}>
					<View style={{ height: 1, marginTop: 14, marginBottom: 6, backgroundColor: T.surfaceSeparator }} />
					{actions.map((action) => (
						<View style={{ flexDirection: "row", alignItems: "flex-start", gap: 9, paddingVertical: 6 }}>
							<View style={{ width: 18, height: 18, borderRadius: 5, backgroundColor: T.foreground, alignItems: "center", justifyContent: "center", marginTop: 1 }}>
								<Text style={{ fontSize: 9, lineHeight: 12, fontWeight: "700", color: T.accentFg }}>{initialOf(action.owner ?? "·")}</Text>
							</View>
							<View style={{ flex: 1, minWidth: 0 }}>
								<Text style={{ ...POINT, fontWeight: "600", numberOfLines: 2 }}>{action.text}</Text>
								<If when={!!action.owner || !!action.due}>
									<Text style={{ fontSize: 10.5, lineHeight: 14, color: T.muted, paddingTop: 1, numberOfLines: 1 }}>
										{[action.owner, action.due].filter(Boolean).join(" · ")}
									</Text>
								</If>
							</View>
						</View>
					))}
				</If>

				<If when={!!props.note}>
					<Text style={{ fontSize: 10, lineHeight: 14, color: T.muted, paddingTop: 10, numberOfLines: 2 }}>{props.note}</Text>
				</If>
			</View>
		);
	}

	if (variant === 3) {
		return (
			<View
				testID={props.testID ?? "meeting-card"}
				role="group"
				accessibilityLabel={accessibility}
				style={{
					...frame,
					padding: 24,
					borderRadius: 24,
					backgroundColor: T.surface,
					boxShadow: SHADOW,
				}}
			>
				<View style={{ flexDirection: "row", alignItems: "baseline", gap: 8 }}>
					<Text style={{ flex: 1, minWidth: 0, fontSize: 16, lineHeight: 22, fontWeight: "600", color: T.foreground, numberOfLines: 1 }}>
						{props.title}
					</Text>
					<If when={!!props.date}>
						<Text style={{ fontFamily: MONO, fontSize: 9.5, lineHeight: 14, color: T.muted, flexShrink: 0 }}>{props.date}</Text>
					</If>
				</View>
				<If when={attendees.length > 0}>
					<Text style={{ fontSize: 10.5, lineHeight: 15, color: T.muted, paddingTop: 2, numberOfLines: 1 }}>
						{`出席 ${attendees.length} 人 · ${attendees.slice(0, 3).join("、")}${attendees.length > 3 ? " 等" : ""}`}
					</Text>
				</If>

				<View style={{ marginTop: 6 }}>
					{props.points.map((point, index) => (
						<View
							style={{
								flexDirection: "row",
								alignItems: "flex-start",
								gap: 12,
								paddingVertical: 11,
								borderBottomWidth: 1,
								borderBottomColor: T.surfaceSeparator,
							}}
						>
							<Text
								style={{
									fontFamily: MONO,
									width: 26,
									fontSize: 11,
									lineHeight: 19,
									color: T.separatorTertiary,
									flexShrink: 0,
								}}
							>
								{`${index + 1}`.padStart(2, "0")}
							</Text>
							<Text style={{ ...POINT, flex: 1, minWidth: 0 }}>{point}</Text>
						</View>
					))}
				</View>

				<If when={actions.length > 0}>
					<View style={{ marginTop: 14, padding: 12, borderRadius: 14, backgroundColor: T.hoverTint, gap: 9 }}>
						<Text style={{ fontSize: 9, lineHeight: 13, fontWeight: "600", letterSpacing: 1.2, color: T.muted }}>行动项</Text>
						{actions.map((action) => (
							<View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
								<Icons name="circle-check" size={13} color={T.successSoftFg} style={{ marginTop: 2 }} />
								<View style={{ flex: 1, minWidth: 0 }}>
									<Text style={{ fontSize: 12.5, lineHeight: 17, fontWeight: "600", color: T.foreground, numberOfLines: 2 }}>
										{action.text}
									</Text>
									<If when={!!action.owner || !!action.due}>
										<Text style={{ fontSize: 10, lineHeight: 14, color: T.muted, paddingTop: 1, numberOfLines: 1 }}>
											{[action.owner, action.due].filter(Boolean).join(" · ")}
										</Text>
									</If>
								</View>
							</View>
						))}
					</View>
				</If>

				<If when={!!props.note}>
					<Text style={{ fontSize: 10, lineHeight: 14, color: T.muted, paddingTop: 10, numberOfLines: 2 }}>{props.note}</Text>
				</If>
			</View>
		);
	}

	// 1 · 深色纪要
	return (
		<View
			testID={props.testID ?? "meeting-card"}
			role="group"
			accessibilityLabel={accessibility}
			style={{
				...frame,
				padding: 24,
				borderRadius: 24,
				backgroundColor: INK,
				boxShadow: DARK_SHADOW,
			}}
		>
			<View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
				<Text style={{ fontSize: 9, lineHeight: 13, fontWeight: "600", letterSpacing: 1.6, color: INK_MUTED }}>纪要</Text>
				<View style={{ flex: 1 }} />
				<If when={!!props.date}>
					<Text style={{ fontFamily: MONO, fontSize: 9.5, lineHeight: 14, color: INK_FAINT }}>{props.date}</Text>
				</If>
			</View>
			<Text style={{ fontSize: 17, lineHeight: 23, fontWeight: "600", color: INK_FG, paddingTop: 8, numberOfLines: 2 }}>
				{props.title}
			</Text>
			<If when={attendees.length > 0}>
				<View style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingTop: 8 }}>
					<View style={{ flexDirection: "row", gap: 3 }}>
						{attendees.slice(0, 5).map((name) => (
							<View style={{ width: 19, height: 19, borderRadius: 10, backgroundColor: "rgba(250,250,250,0.09)", alignItems: "center", justifyContent: "center" }}>
								<Text style={{ fontSize: 8.5, lineHeight: 12, fontWeight: "600", color: INK_FG }}>{initialOf(name)}</Text>
							</View>
						))}
					</View>
					<Text style={{ fontSize: 10, lineHeight: 14, color: INK_MUTED, flex: 1, minWidth: 0, numberOfLines: 1 }}>
						{`${attendees.length} 位出席`}
					</Text>
				</View>
			</If>

			<View style={{ height: 1, marginTop: 16, marginBottom: 4, backgroundColor: INK_LINE }} />
			{props.points.map((point, index) => (
				<View style={{ flexDirection: "row", gap: 10, paddingVertical: 7 }}>
					<Text style={{ fontFamily: MONO, width: 16, fontSize: 9.5, lineHeight: 19, color: INK_ACCENT, flexShrink: 0 }}>
						{`${index + 1}`.padStart(2, "0")}
					</Text>
					<Text style={{ fontSize: 13, lineHeight: 19, color: "rgba(250,250,250,0.88)", flex: 1, minWidth: 0 }}>{point}</Text>
				</View>
			))}

			<If when={actions.length > 0}>
				<View style={{ height: 1, marginTop: 10, marginBottom: 10, backgroundColor: INK_LINE }} />
				<Text style={{ fontSize: 9, lineHeight: 13, fontWeight: "600", letterSpacing: 1.3, color: INK_FAINT }}>
					{`行动项 · ${actions.length}`}
				</Text>
				{actions.map((action) => (
					<View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8, paddingTop: 8 }}>
						<Icons name="circle-check" size={12} color={INK_DONE} style={{ marginTop: 2 }} />
						<Text style={{ flex: 1, minWidth: 0, fontSize: 12, lineHeight: 17, fontWeight: "500", color: INK_FG, numberOfLines: 2 }}>
							{action.text}
						</Text>
						<Text style={{ fontSize: 9.5, lineHeight: 17, color: INK_MUTED, flexShrink: 0, numberOfLines: 1 }}>
							{[action.owner, action.due].filter(Boolean).join(" · ")}
						</Text>
					</View>
				))}
			</If>

			<If when={!!props.note}>
				<View style={{ height: 1, marginTop: 14, marginBottom: 10, backgroundColor: INK_LINE }} />
				<Text style={{ fontSize: 9.5, lineHeight: 14, color: INK_MUTED, numberOfLines: 2 }}>{props.note}</Text>
			</If>
		</View>
	);
}
