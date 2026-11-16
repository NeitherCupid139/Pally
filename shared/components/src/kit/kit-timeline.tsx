// TimelineCard —— 时间线卡：里程碑 / 计划 / 流程的竖向节点列表。
//
// 数据由调用方给（任务结果里的 ```timeline 围栏，见 `shared/ui/src/card-directive.ts`）：
// 时间线就是模型自己给出的编排（生成型内容，同行程先例），组件只排版，
// 不校验日期语义、不推算「还剩几天」。

import { Scroll, Text, View, type TextStyle, type ViewStyle } from "nsh";
import { Icons } from "../Icons";
import { T } from "./kit";

/** 时间线节点：date 是展示文本（「11-20」「Q1」「第 3 周」都行），done 只写
 * 已经确认完成的节点。 */
export interface TimelineStep {
	date: string;
	label: string;
	desc?: string;
	done?: boolean;
}

export interface TimelineCardProps {
	title: string;
	/** 节点按时间顺序，2–12 个（解析层保证）。 */
	items: TimelineStep[];
	/** 脚注备注（编排口径等）。 */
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

const STEP_DATE: TextStyle = {
	fontSize: 11.5,
	lineHeight: 16,
	fontWeight: "600",
	fontVariant: ["tabular-nums"],
};

const STEP_LABEL: TextStyle = {
	fontSize: 14,
	lineHeight: 19,
	fontWeight: "600",
};

export function TimelineCard(props: TimelineCardProps) {
	return (
		<View
			testID={props.testID ?? "timeline-card"}
			role="group"
			accessibilityLabel={`时间线 ${props.title}，${props.items.length} 个节点`}
			style={{
				...CARD,
				width: props.width ?? 336,
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：标题 + 节点数角标 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="milestone" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.title}
					</Text>
				</View>
				<View style={{ paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999, backgroundColor: T.surfaceSecondary, flexShrink: 0 }}>
					<Text style={{ fontSize: 11, lineHeight: 15, fontWeight: "600", fontVariant: ["tabular-nums"], numberOfLines: 1, color: T.muted }}>
						{`${props.items.filter((s) => s.done).length}/${props.items.length}`}
					</Text>
				</View>
			</View>

			{/* 节点：左列圆点 + 连接线，右列 date / label / desc */}
			<Scroll scrollbar={false} style={{ maxHeight: 244 }} contentStyle={{ paddingHorizontal: 16, paddingTop: 10, paddingBottom: 4 }}>
				{props.items.map((step, index) => {
					const done = !!step.done;
					const last = index === props.items.length - 1;
					return (
						<View style={{ flexDirection: "row", gap: 12 }}>
							{/* 轨道列：圆点 + 到下一个节点的连线 */}
							<View style={{ alignItems: "center", width: 18, flexShrink: 0 }}>
								<View
									style={{
										width: 18,
										height: 18,
										borderRadius: 999,
										alignItems: "center",
										justifyContent: "center",
										backgroundColor: done ? T.accent : T.surface,
										borderWidth: done ? 0 : 2,
										borderColor: T.separatorTertiary,
									}}
								>
									<If when={done}>
										<Icons name="check" size={11} color={T.accentFg} weight={3} />
									</If>
								</View>
								<If when={!last}>
									<View style={{ width: 2, flex: 1, minHeight: 14, backgroundColor: T.surfaceSeparator }} />
								</If>
							</View>
							{/* 内容列 */}
							<View style={{ flex: 1, minWidth: 0, paddingBottom: last ? 6 : 14 }}>
								<Text style={{ ...STEP_DATE, color: T.muted }}>{step.date}</Text>
								<Text style={{ ...STEP_LABEL, color: done ? T.muted : T.foreground, paddingTop: 1 }}>{step.label}</Text>
								<If when={!!step.desc}>
									<Text style={{ fontSize: 12, lineHeight: 17, color: T.muted, paddingTop: 2 }}>{step.desc}</Text>
								</If>
							</View>
						</View>
					);
				})}
			</Scroll>

			{/* 脚注 */}
			<If when={!!props.note}>
				<View style={{ paddingHorizontal: 16, paddingBottom: 16 }}>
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
